import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import path from 'node:path';
import type {
  SyncProjectConfig,
  ValidationCheckConfig,
  ValidationCheckResult,
  ValidationRunSnapshot,
} from '../types';
import { SyncHttpError } from '../types';

export const DEFAULT_VALIDATION_TIMEOUT_MS = 120_000;
export const MAX_VALIDATION_TIMEOUT_MS = 300_000;
export const MAX_VALIDATION_OUTPUT_BYTES = 32 * 1024; // 32 KiB tail

const VALIDATOR_STATE_SYMBOL = Symbol.for('github-sync.validator-state.v1');
const ANSI_ESCAPE_RE = new RegExp('\\x1b\\[[0-9;?]*[ -/]*[@-~]', 'g');

const STRIPPED_CHILD_ENV_KEYS = new Set([
  // Server-only credentials and secrets
  'GITHUB_TOKEN',
  'GEMINI_API_KEY',
  'GOOGLE_API_KEY',
  'API_KEY',
  'FIREBASE_PRIVATE_KEY',
  'FIREBASE_ADMIN_PRIVATE_KEY',
  'FIREBASE_SERVICE_ACCOUNT',
  'FIREBASE_SERVICE_ACCOUNT_KEY',
  'GOOGLE_APPLICATION_CREDENTIALS',
  'DATABASE_URL',
  // Next.js dev-server runtime internals that must not leak into child builds/checks
  'NEXT_RUNTIME',
  'NEXT_PHASE',
  '__NEXT_PROCESSED_ENV',
  '__NEXT_PRIVATE_STANDALONE_CONFIG',
  '__NEXT_PRIVATE_ORIGIN',
  '__NEXT_PRIVATE_RENDER_WORKER',
  '__NEXT_PRIVATE_PREBUNDLED_REACT',
]);

interface ValidationRunRecord {
  snapshot: ValidationRunSnapshot;
  inFlight: boolean;
  cancelled: boolean;
  cancelActiveChild: (() => void) | null;
  donePromise: Promise<void>;
}

interface ValidatorGlobalState {
  runsByRoot: Map<string, ValidationRunRecord>;
  passedByRoot: Map<string, Map<string, { fingerprint: string; ranAtIso: string }>>;
}

function getValidatorState(): ValidatorGlobalState {
  const holder = globalThis as typeof globalThis & {
    [VALIDATOR_STATE_SYMBOL]?: ValidatorGlobalState;
  };
  if (!holder[VALIDATOR_STATE_SYMBOL]) {
    holder[VALIDATOR_STATE_SYMBOL] = {
      runsByRoot: new Map(),
      passedByRoot: new Map(),
    };
  }
  return holder[VALIDATOR_STATE_SYMBOL];
}

function cloneSnapshot(snapshot: ValidationRunSnapshot): ValidationRunSnapshot {
  return {
    ...snapshot,
    checkIds: [...snapshot.checkIds],
    results: snapshot.results.map((r) => ({ ...r })),
  };
}

function assertDevelopmentEnv(env: Record<string, string | undefined>): void {
  if (env.NODE_ENV === 'production') {
    throw new SyncHttpError(
      403,
      'Execução de validações pré-envio é permitida apenas em ambiente de desenvolvimento.',
    );
  }
}

function resolveSelectedChecks(
  config: SyncProjectConfig | undefined,
  checkIds: string[],
): ValidationCheckConfig[] {
  const allowlist = config?.validationChecks ?? [];
  if (allowlist.length === 0) {
    throw new SyncHttpError(
      400,
      'Nenhuma verificação de validação configurada para este projeto.',
    );
  }
  if (!Array.isArray(checkIds) || checkIds.length === 0) {
    throw new SyncHttpError(
      400,
      'Selecione ao menos uma verificação para executar.',
    );
  }

  const byId = new Map(allowlist.map((c) => [c.id, c]));
  const uniqueIds = Array.from(new Set(checkIds));
  const selectedChecks: ValidationCheckConfig[] = [];
  for (const id of uniqueIds) {
    if (typeof id !== 'string' || !byId.has(id)) {
      throw new SyncHttpError(
        400,
        `Verificação não permitida ou desconhecida: "${String(id)}".`,
      );
    }
    const found = byId.get(id);
    if (found) selectedChecks.push(found);
  }
  return selectedChecks;
}

function mergeMaxOldSpaceSize(existing: string | undefined, limitMb: number): string {
  const safeMb = Math.max(128, Math.min(16_384, Math.floor(limitMb)));
  const stripped = (existing ?? '')
    .replace(/--max-old-space-size(?:=|\s+)\d+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return stripped
    ? `${stripped} --max-old-space-size=${safeMb}`
    : `--max-old-space-size=${safeMb}`;
}

function buildSanitizedChildEnv(
  sourceEnv: Record<string, string | undefined>,
  checkOverrides?: Record<string, string | null>,
  maxOldSpaceSizeMb?: number,
): NodeJS.ProcessEnv {
  const clean: Record<string, string> = {};
  for (const [key, value] of Object.entries(sourceEnv)) {
    if (value === undefined) continue;
    if (STRIPPED_CHILD_ENV_KEYS.has(key)) continue;
    clean[key] = value;
  }
  clean.CI = clean.CI ?? 'true';
  clean.NO_COLOR = '1';
  clean.FORCE_COLOR = '0';

  if (checkOverrides) {
    for (const [key, value] of Object.entries(checkOverrides)) {
      if (value === null) {
        delete clean[key];
      } else {
        clean[key] = value;
      }
    }
  }
  if (typeof maxOldSpaceSizeMb === 'number' && Number.isFinite(maxOldSpaceSizeMb)) {
    clean.NODE_OPTIONS = mergeMaxOldSpaceSize(clean.NODE_OPTIONS, maxOldSpaceSizeMb);
  }
  return clean as NodeJS.ProcessEnv;
}

function killChildProcessTree(child: ChildProcess, signal: NodeJS.Signals): void {
  if (child.pid && process.platform !== 'win32') {
    try {
      process.kill(-child.pid, signal);
      return;
    } catch {
      // Fallback to killing the direct child if process group already exited
    }
  }
  try {
    child.kill(signal);
  } catch {
    // Ignore already-exited child
  }
}

function runSingleCheck(
  check: ValidationCheckConfig,
  rootDir: string,
  childEnv: NodeJS.ProcessEnv,
  workspaceFingerprint: string,
  onRegisterCancel?: (cancelFn: () => void) => void,
): Promise<ValidationCheckResult> {
  const startedAt = Date.now();
  const timeoutMs = Math.min(
    MAX_VALIDATION_TIMEOUT_MS,
    Math.max(100, check.timeoutMs ?? DEFAULT_VALIDATION_TIMEOUT_MS),
  );

  return new Promise((resolve) => {
    let chunks: Buffer[] = [];
    let totalBytes = 0;
    let truncated = false;
    let settled = false;
    let timedOut = false;
    let cancelled = false;
    let killTimer: NodeJS.Timeout | undefined;
    let timeoutTimer: NodeJS.Timeout | undefined;

    const appendOutput = (chunk: Buffer) => {
      totalBytes += chunk.length;
      chunks.push(chunk);
      if (totalBytes > MAX_VALIDATION_OUTPUT_BYTES * 2) {
        const merged = Buffer.concat(chunks);
        const tail = merged.subarray(merged.length - MAX_VALIDATION_OUTPUT_BYTES);
        chunks = [tail];
        totalBytes = tail.length;
        truncated = true;
      } else if (totalBytes > MAX_VALIDATION_OUTPUT_BYTES) {
        truncated = true;
      }
    };

    const finalize = (
      status: ValidationCheckResult['status'],
      exitCode: number | null,
      extraError?: string,
    ) => {
      if (settled) return;
      settled = true;
      if (timeoutTimer) clearTimeout(timeoutTimer);
      if (killTimer) clearTimeout(killTimer);

      let merged = chunks.length > 0 ? Buffer.concat(chunks) : Buffer.alloc(0);
      if (merged.length > MAX_VALIDATION_OUTPUT_BYTES) {
        merged = merged.subarray(merged.length - MAX_VALIDATION_OUTPUT_BYTES);
        truncated = true;
      }
      let output = merged.toString('utf8').replace(ANSI_ESCAPE_RE, '');
      if (extraError) {
        output = output ? `${output}\n${extraError}` : extraError;
      }
      resolve({
        id: check.id,
        label: check.label,
        status,
        exitCode,
        durationMs: Date.now() - startedAt,
        output,
        truncated,
        ranAtIso: new Date().toISOString(),
        workspaceFingerprint,
      });
    };

    let child: ChildProcess;
    try {
      child = spawn(check.command, check.args, {
        cwd: rootDir,
        shell: false,
        detached: process.platform !== 'win32',
        env: childEnv,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (err) {
      finalize(
        'error',
        null,
        err instanceof Error ? err.message : 'Falha ao iniciar processo de validação.',
      );
      return;
    }

    const terminateChild = () => {
      if (settled) return;
      killChildProcessTree(child, 'SIGTERM');
      if (!killTimer) {
        killTimer = setTimeout(() => {
          killChildProcessTree(child, 'SIGKILL');
        }, 2000);
        killTimer.unref?.();
      }
    };

    onRegisterCancel?.(() => {
      if (settled || cancelled) return;
      cancelled = true;
      terminateChild();
    });

    child.stdout?.on('data', (buf: Buffer) => appendOutput(buf));
    child.stderr?.on('data', (buf: Buffer) => appendOutput(buf));

    timeoutTimer = setTimeout(() => {
      timedOut = true;
      terminateChild();
    }, timeoutMs);
    timeoutTimer.unref?.();

    child.on('error', (err) => {
      finalize('error', null, err.message);
    });

    child.on('close', (code) => {
      if (cancelled) {
        finalize('cancelled', code, 'Execução cancelada pelo usuário.');
        return;
      }
      if (timedOut) {
        finalize('timeout', code, `Tempo limite excedido (${timeoutMs} ms).`);
        return;
      }
      if (code === 0) {
        finalize('passed', 0);
      } else {
        finalize('failed', code);
      }
    });
  });
}

function recordPassedCheck(
  resolvedRoot: string,
  checkId: string,
  res: ValidationCheckResult,
  workspaceFingerprint: string,
): void {
  const { passedByRoot } = getValidatorState();
  let map = passedByRoot.get(resolvedRoot);
  if (!map) {
    map = new Map();
    passedByRoot.set(resolvedRoot, map);
  }
  if (res.status === 'passed') {
    map.set(checkId, {
      fingerprint: workspaceFingerprint,
      ranAtIso: res.ranAtIso,
    });
  } else {
    map.delete(checkId);
  }
}

function createRunRecord(
  resolvedRoot: string,
  env: Record<string, string | undefined>,
  selectedChecks: ValidationCheckConfig[],
  computeFingerprint: () => Promise<string>,
): ValidationRunRecord {
  const { runsByRoot } = getValidatorState();
  const existing = runsByRoot.get(resolvedRoot);
  if (existing?.inFlight) {
    throw new SyncHttpError(
      409,
      'Uma execução de validação já está em andamento neste workspace. Aguarde a conclusão.',
      'VALIDATION_BUSY',
    );
  }

  const snapshot: ValidationRunSnapshot = {
    runId: crypto.randomUUID(),
    status: 'running',
    startedAtIso: new Date().toISOString(),
    finishedAtIso: null,
    workspaceFingerprint: null,
    checkIds: selectedChecks.map((c) => c.id),
    currentCheckId: null,
    results: [],
    error: null,
  };

  let resolveDone!: () => void;
  const donePromise = new Promise<void>((resolve) => {
    resolveDone = resolve;
  });

  const record: ValidationRunRecord = {
    snapshot,
    inFlight: true,
    cancelled: false,
    cancelActiveChild: null,
    donePromise,
  };

  runsByRoot.set(resolvedRoot, record);

  void (async () => {
    try {
      const workspaceFingerprint = await computeFingerprint();
      if (record.cancelled) {
        snapshot.status = 'cancelled';
        snapshot.finishedAtIso = snapshot.finishedAtIso ?? new Date().toISOString();
        snapshot.currentCheckId = null;
        return;
      }
      snapshot.workspaceFingerprint = workspaceFingerprint;

      for (const check of selectedChecks) {
        if (record.cancelled) break;
        snapshot.currentCheckId = check.id;
        const childEnv = buildSanitizedChildEnv(env, check.env, check.maxOldSpaceSizeMb);
        const res = await runSingleCheck(
          check,
          resolvedRoot,
          childEnv,
          workspaceFingerprint,
          (cancelFn) => {
            record.cancelActiveChild = cancelFn;
          },
        );
        record.cancelActiveChild = null;
        snapshot.results.push(res);
        recordPassedCheck(resolvedRoot, check.id, res, workspaceFingerprint);
        if (record.cancelled) break;
      }

      snapshot.currentCheckId = null;
      snapshot.status = record.cancelled ? 'cancelled' : 'completed';
      snapshot.finishedAtIso = snapshot.finishedAtIso ?? new Date().toISOString();
    } catch (err) {
      snapshot.currentCheckId = null;
      snapshot.status = record.cancelled ? 'cancelled' : 'error';
      snapshot.finishedAtIso = snapshot.finishedAtIso ?? new Date().toISOString();
      if (!record.cancelled) {
        snapshot.error =
          err instanceof SyncHttpError
            ? err.message
            : 'Falha inesperada ao preparar a validação do workspace.';
      }
    } finally {
      record.cancelActiveChild = null;
      record.inFlight = false;
      resolveDone();
    }
  })();

  return record;
}

export function startValidationRun(params: {
  rootDir: string;
  env: Record<string, string | undefined>;
  config?: SyncProjectConfig;
  checkIds: string[];
  computeFingerprint: () => Promise<string>;
}): ValidationRunSnapshot {
  assertDevelopmentEnv(params.env);
  const selectedChecks = resolveSelectedChecks(params.config, params.checkIds);
  const resolvedRoot = path.resolve(params.rootDir);
  const record = createRunRecord(
    resolvedRoot,
    params.env,
    selectedChecks,
    params.computeFingerprint,
  );
  return cloneSnapshot(record.snapshot);
}

export function getValidationRunStatus(params: {
  rootDir: string;
  env: Record<string, string | undefined>;
}): ValidationRunSnapshot | null {
  assertDevelopmentEnv(params.env);
  const { runsByRoot } = getValidatorState();
  const record = runsByRoot.get(path.resolve(params.rootDir));
  return record ? cloneSnapshot(record.snapshot) : null;
}

export async function cancelValidationRun(params: {
  rootDir: string;
  env: Record<string, string | undefined>;
}): Promise<ValidationRunSnapshot | null> {
  assertDevelopmentEnv(params.env);
  const { runsByRoot } = getValidatorState();
  const record = runsByRoot.get(path.resolve(params.rootDir));
  if (!record) return null;

  if (record.inFlight) {
    record.cancelled = true;
    record.snapshot.status = 'cancelled';
    record.snapshot.currentCheckId = null;
    record.snapshot.finishedAtIso = new Date().toISOString();
    record.cancelActiveChild?.();

    await Promise.race([
      record.donePromise,
      new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 600);
        timer.unref?.();
      }),
    ]);
  }
  return cloneSnapshot(record.snapshot);
}

export async function runValidationChecks(params: {
  rootDir: string;
  env: Record<string, string | undefined>;
  config?: SyncProjectConfig;
  checkIds: string[];
  workspaceFingerprint: string;
}): Promise<ValidationCheckResult[]> {
  assertDevelopmentEnv(params.env);
  const selectedChecks = resolveSelectedChecks(params.config, params.checkIds);
  const resolvedRoot = path.resolve(params.rootDir);
  const record = createRunRecord(
    resolvedRoot,
    params.env,
    selectedChecks,
    async () => params.workspaceFingerprint,
  );
  await record.donePromise;
  return record.snapshot.results.map((r) => ({ ...r }));
}

export function getMissingRequiredValidations(
  rootDir: string,
  config: SyncProjectConfig | undefined,
  currentFingerprint: string,
): string[] {
  const required = (config?.validationChecks ?? []).filter((c) => !c.optional);
  if (required.length === 0) return [];
  const passed = getValidatorState().passedByRoot.get(path.resolve(rootDir));
  const missing: string[] = [];
  for (const check of required) {
    const record = passed?.get(check.id);
    if (!record || record.fingerprint !== currentFingerprint) {
      missing.push(check.label);
    }
  }
  return missing;
}

export function clearValidationHistory(): void {
  const { passedByRoot, runsByRoot } = getValidatorState();
  passedByRoot.clear();
  for (const [root, record] of runsByRoot.entries()) {
    if (record.inFlight) {
      record.cancelled = true;
      record.cancelActiveChild?.();
    } else {
      runsByRoot.delete(root);
    }
  }
}
