'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Anchor,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Compass,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FolderGit2,
  GitBranch,
  GitCommitHorizontal,
  GitPullRequest,
  History,
  KeyRound,
  Lock,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Unlock,
} from 'lucide-react';
import { generateGitHubSyncSuggestion } from '../core/suggestion';
import { buildAgentSyncPrompt } from '../core/agentPrompt';
import type {
  AdoptAnchorResponse,
  BackupsListResponse,
  BackupSnapshotMeta,
  ConflictResolution,
  DiffEntry,
  FileLockEntry,
  FilePolicyAction,
  LocalVersionAnchor,
  LocksListResponse,
  RollbackResponse,
  SyncDiffResponse,
  SyncDirection,
  SyncMode,
  SyncPublishResponse,
  SyncPullResponse,
  SyncStatusResponse,
  ThreeWayRelation,
  ValidationCheckResult,
} from '../types';
import { BackupsPanel } from './BackupsPanel';
import { FileDiffModal, formatBytesCompact } from './FileDiffModal';
import { LocksPanel } from './LocksPanel';
import { ValidationStrip } from './ValidationStrip';
import {
  GitHubSyncTour,
  type GitHubSyncTourStep,
  hasSeenGitHubSyncTour,
  markGitHubSyncTourSeen,
} from './GitHubSyncTour';

export interface GitHubSyncPanelProps {
  apiBaseUrl?: string;
  getAuthHeaders: () => Promise<Record<string, string>>;
  currentActorEmail: string;
  title?: string;
}

type SubView = 'compare' | 'backups' | 'locks';
type FilterKey =
  | 'all'
  | 'local-only'
  | 'remote-only'
  | 'auto-mergeable'
  | 'conflict'
  | 'added'
  | 'modified'
  | 'deleted'
  | 'policy';

const COMMIT_PREFIXES = ['feat:', 'fix:', 'refactor:', 'docs:', 'test:', 'chore:'] as const;

const FIREBASE_CHECKLIST_FILES = new Set([
  'firestore.rules',
  'storage.rules',
  'firestore.indexes.json',
  'firebase-blueprint.json',
]);

const DEFAULT_PULL_PROTECTED_FILES = new Set([
  'firebase-applet-config.json',
  'firebase_applet_config.xml',
]);

const DEPENDENCY_MANIFEST_FILES = new Set([
  'package.json',
  'bun.lock',
  'bun.lockb',
  'package-lock.json',
  'pnpm-lock.yaml',
  'yarn.lock',
]);

function isPullProtectedEntry(entry: DiffEntry): boolean {
  if (entry.policy?.action === 'protect-pull') return true;
  return DEFAULT_PULL_PROTECTED_FILES.has(
    entry.path.replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase(),
  );
}

function getAllEntries(diff: SyncDiffResponse): DiffEntry[] {
  if (Array.isArray(diff.entries) && diff.entries.length > 0) {
    return diff.entries;
  }
  return [...diff.added, ...diff.modified, ...diff.deleted].sort((a, b) =>
    a.path.localeCompare(b.path),
  );
}

function isForeignLock(entry: DiffEntry, actorEmail: string): boolean {
  if (!entry.lock) return false;
  return entry.lock.owner.trim().toLowerCase() !== actorEmail.trim().toLowerCase();
}

function detectRevertedPulledPaths(
  pullRes: SyncPullResponse,
  diffPayload: SyncDiffResponse | null,
): string[] {
  const reverted = new Set<string>(pullRes.integrityCheck?.revertedPaths ?? []);
  const expectedMap = pullRes.integrityCheck?.expectedShaByPath;
  if (!expectedMap || !diffPayload) {
    return Array.from(reverted).sort((a, b) => a.localeCompare(b));
  }

  const diffByPath = new Map<string, DiffEntry>();
  for (const entry of getAllEntries(diffPayload)) {
    diffByPath.set(entry.path, entry);
  }

  for (const [relPath, expectedSha] of Object.entries(expectedMap)) {
    const entry = diffByPath.get(relPath);
    if (!entry) continue;
    if (expectedSha === null) {
      if (entry.localSha1) reverted.add(relPath);
      continue;
    }
    if (!entry.localSha1 || entry.localSha1.toLowerCase() !== expectedSha.toLowerCase()) {
      reverted.add(relPath);
    }
  }

  return Array.from(reverted).sort((a, b) => a.localeCompare(b));
}

function computeSafeDefaultSelection(
  diff: SyncDiffResponse,
  direction: SyncDirection,
  actorEmail: string,
): Set<string> {
  const entries = getAllEntries(diff);
  const selected = new Set<string>();
  const isThreeWay = diff.diffMode === '3-way';

  for (const entry of entries) {
    if (isPullProtectedEntry(entry)) continue;
    if (entry.eolOnlyDiff) continue;
    if (entry.policy?.envOnlyDiff) continue;
    if (direction === 'push') {
      if (isForeignLock(entry, actorEmail)) continue;
      if (entry.policy?.action === 'manual-review') continue;
      if (isThreeWay) {
        // Safe 3-way default: never auto-select remote deletions ("Ausente aqui (no GitHub)")
        if (entry.relation === 'local-only' && entry.status !== 'deleted') {
          selected.add(entry.path);
        }
      } else {
        // Safe 2-way default: never auto-select remote deletions
        if (entry.status === 'added' || entry.status === 'modified') {
          selected.add(entry.path);
        }
      }
    } else {
      if (isThreeWay) {
        if (
          (entry.relation === 'remote-only' || entry.relation === 'auto-mergeable') &&
          !entry.regressionWarning
        ) {
          selected.add(entry.path);
        }
      } else {
        // Safe 2-way default: only auto-select missing remote files (status === 'deleted')
        if (entry.status === 'deleted') {
          selected.add(entry.path);
        }
      }
    }
  }
  return selected;
}

function relationLabel(entry: DiffEntry, isThreeWay: boolean): { text: string; tone: string } {
  if (isThreeWay && entry.relation) {
    if (entry.relation === 'local-only') {
      if (entry.status === 'deleted') {
        return { text: 'Ausente aqui (no GitHub)', tone: 'text-[var(--gs-warn,#fbbf24)]' };
      }
      if (entry.status === 'added') {
        return { text: 'Só local · Novo', tone: 'text-[var(--gs-ok,#34d399)]' };
      }
      return { text: 'Só local · Modificado', tone: 'text-[var(--gs-ok,#34d399)]' };
    }
    if (entry.relation === 'remote-only') {
      if (entry.status === 'deleted') {
        return { text: 'Só remoto · Novo', tone: 'text-[var(--gs-info,#60a5fa)]' };
      }
      if (entry.status === 'added') {
        return { text: 'Removido no GitHub', tone: 'text-[var(--gs-warn,#fbbf24)]' };
      }
      return { text: 'Só remoto · Modificado', tone: 'text-[var(--gs-info,#60a5fa)]' };
    }
    const map: Record<ThreeWayRelation, { text: string; tone: string }> = {
      'local-only': { text: 'Só local', tone: 'text-[var(--gs-ok,#34d399)]' },
      'remote-only': { text: 'Só remoto', tone: 'text-[var(--gs-info,#60a5fa)]' },
      'auto-mergeable': { text: 'Mesclável', tone: 'text-[var(--gs-ok,#34d399)]' },
      conflict: { text: 'Conflito', tone: 'text-[var(--gs-danger,#f87171)]' },
      converged: { text: 'Convergente', tone: 'text-[var(--gs-muted,#9ca3af)]' },
      'unknown-2way': { text: '2-way', tone: 'text-[var(--gs-muted,#9ca3af)]' },
    };
    return map[entry.relation];
  }
  if (entry.status === 'added') {
    return { text: 'Adicionado', tone: 'text-[var(--gs-ok,#34d399)]' };
  }
  if (entry.status === 'deleted') {
    return { text: 'Removido', tone: 'text-[var(--gs-danger,#f87171)]' };
  }
  return { text: 'Modificado', tone: 'text-[var(--gs-warn,#fbbf24)]' };
}

function policyDirectionMeta(action: FilePolicyAction): { scope: string; tone: string; summary: string } {
  const map: Record<FilePolicyAction, { scope: string; tone: string; summary: string }> = {
    'manual-review': {
      scope: 'Envio',
      tone: 'text-[var(--gs-info,#60a5fa)]',
      summary: 'Atua ao enviar: vem desmarcado para você revisar o diff antes de incluir no commit/PR.',
    },
    'json-preserve-keys': {
      scope: 'Baixar + aviso no Envio',
      tone: 'text-[var(--gs-info,#60a5fa)]',
      summary: 'Atua ao baixar preservando chaves locais do JSON e avisa sobre alterações ao enviar.',
    },
    'protect-pull': {
      scope: 'Bloqueado ao baixar',
      tone: 'text-[var(--gs-warn,#fbbf24)]',
      summary: 'Bloqueado ao baixar para proteger configurações deste ambiente.',
    },
    ignore: {
      scope: 'Ignorado',
      tone: 'text-[var(--gs-muted,#9ca3af)]',
      summary: 'Ignorado pela política de sincronização.',
    },
  };
  return map[action];
}

function describeEntryActionHint(
  entry: DiffEntry,
  direction: SyncDirection,
  isThreeWay: boolean,
  checked: boolean,
  protectedPull: boolean,
): string | null {
  if (protectedPull) {
    return 'Bloqueado ao baixar para manter a configuração deste ambiente.';
  }
  if (entry.eolOnlyDiff) {
    return 'Somente quebra de linha (CRLF/LF) — normalmente pode ficar desmarcado.';
  }
  if (direction === 'pull') {
    if (isThreeWay && entry.relation === 'local-only') {
      if (entry.status === 'deleted') {
        return checked
          ? 'Não existe aqui, mas existe no GitHub — aplicar Baixar vai restaurar este arquivo.'
          : 'Ausente aqui (existe no GitHub) — marque para restaurá-lo ou deixe desmarcado para mantê-lo fora.';
      }
      if (entry.status === 'added') {
        return checked
          ? 'Atenção: existe só localmente — marcar em Baixar pode remover este arquivo local.'
          : 'Arquivo novo só aqui — deixe desmarcado para mantê-lo localmente.';
      }
      return checked
        ? 'Atenção: alterado só localmente — marcar em Baixar pode reverter sua alteração local.'
        : 'Nada novo no GitHub — deixe desmarcado para manter sua mudança local.';
    }
    if (entry.policy?.action === 'json-preserve-keys') {
      return checked
        ? 'Ao baixar, chaves locais protegidas serão preservadas automaticamente.'
        : 'Desmarcado — não será atualizado ao baixar.';
    }
    if (isThreeWay && entry.relation === 'conflict') {
      return checked
        ? 'Escolha como resolver (Manter local, Aceitar remoto ou Resolver via PR).'
        : 'Conflito entre local e GitHub — revise o diff antes de marcar.';
    }
    if (isThreeWay && entry.relation === 'auto-mergeable') {
      return checked
        ? 'Será mesclado automaticamente com suas mudanças locais.'
        : 'Desmarcado — ambos os lados mudaram trechos diferentes.';
    }
    if (isThreeWay && entry.relation === 'remote-only') {
      if (entry.status === 'added') {
        return checked
          ? 'Atenção: removido no GitHub — aplicar Baixar vai apagar este arquivo localmente.'
          : 'Removido no GitHub — marque para apagar aqui ou deixe desmarcado para manter.';
      }
      if (entry.status === 'deleted') {
        return checked
          ? 'Será baixado para este ambiente (arquivo novo no GitHub).'
          : 'Desmarcado — este arquivo novo do GitHub não será baixado.';
      }
      return checked
        ? 'Será atualizado localmente com a versão do GitHub.'
        : 'Desmarcado — a versão do GitHub não será baixada.';
    }
    return null;
  }

  // Push mode
  if (isThreeWay && entry.relation === 'local-only' && entry.status === 'deleted') {
    return checked
      ? 'Atenção: este arquivo não existe aqui — enviar vai REMOVER o arquivo do GitHub.'
      : 'Ausente aqui (existe no GitHub) — deixe desmarcado para não removê-lo do GitHub (ou use Baixar para restaurar).';
  }
  if (entry.policy?.action === 'manual-review') {
    return checked
      ? 'Será incluído no Envio — confirme no diff que a mudança está intencional.'
      : 'Desmarcado por padrão — revise o diff antes de incluir no Envio.';
  }
  if (entry.policy?.action === 'json-preserve-keys') {
    return checked
      ? 'Será enviado (a preservação de chaves atua ao baixar; confira no diff).'
      : 'Desmarcado — não será enviado ao GitHub.';
  }
  if (isThreeWay && entry.relation === 'remote-only') {
    return checked
      ? 'Atenção: existe só no GitHub — enviar pode desfazer mudança remota.'
      : 'Só há alteração no GitHub — deixe desmarcado ou mude para Baixar.';
  }
  return null;
}

function formatShortDate(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return iso;
  return new Date(ts).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function safeExternalUrl(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : '#';
  } catch {
    return '#';
  }
}

interface CachedAnchorRecord {
  commitHash: string;
  branch: string;
  syncedAtIso: string;
}

function getAnchorCacheKey(repoFullName: string, branch: string): string {
  return `gs:anchor-cache:${repoFullName.trim().toLowerCase()}:${branch.trim()}`;
}

function readCachedAnchor(repoFullName: string, branch: string): CachedAnchorRecord | null {
  if (typeof window === 'undefined' || !repoFullName || !branch) return null;
  try {
    const raw = window.localStorage.getItem(getAnchorCacheKey(repoFullName, branch));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedAnchorRecord>;
    if (
      typeof parsed?.commitHash === 'string' &&
      /^[a-f0-9]{7,40}$/i.test(parsed.commitHash) &&
      typeof parsed.branch === 'string'
    ) {
      return {
        commitHash: parsed.commitHash,
        branch: parsed.branch,
        syncedAtIso: typeof parsed.syncedAtIso === 'string' ? parsed.syncedAtIso : '',
      };
    }
    return null;
  } catch {
    return null;
  }
}

function writeCachedAnchor(
  repoFullName: string,
  branch: string,
  anchor: LocalVersionAnchor,
): void {
  if (typeof window === 'undefined' || !repoFullName || !branch || !anchor?.commitHash) return;
  try {
    const record: CachedAnchorRecord = {
      commitHash: anchor.commitHash,
      branch: anchor.branch || branch,
      syncedAtIso: anchor.syncedAtIso || new Date().toISOString(),
    };
    window.localStorage.setItem(getAnchorCacheKey(repoFullName, branch), JSON.stringify(record));
  } catch {
    // Ignore storage access restrictions
  }
}

export function GitHubSyncPanel({
  apiBaseUrl = '/api/github-sync',
  getAuthHeaders,
  currentActorEmail,
  title = 'GitHub & Sync Administrativo',
}: GitHubSyncPanelProps) {
  const [status, setStatus] = useState<SyncStatusResponse | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [subView, setSubView] = useState<SubView>('compare');
  const [branchInput, setBranchInput] = useState('');
  const [showPatGuide, setShowPatGuide] = useState(false);
  const [tourOpen, setTourOpen] = useState(() => !hasSeenGitHubSyncTour());

  const [diff, setDiff] = useState<SyncDiffResponse | null>(null);
  const [diffLoading, setDiffLoading] = useState(false);
  const [diffError, setDiffError] = useState<string | null>(null);

  const directionStorageKey = `gs:sync-direction:${apiBaseUrl}`;
  const [direction, setDirection] = useState<SyncDirection>(() => {
    if (typeof window === 'undefined') return 'push';
    try {
      const saved = window.sessionStorage.getItem(`gs:sync-direction:${apiBaseUrl}`);
      if (saved === 'push' || saved === 'pull') return saved;
    } catch {
      // Ignore storage access restrictions
    }
    return 'push';
  });
  const directionRef = useRef<SyncDirection>(direction);
  const [filter, setFilter] = useState<FilterKey>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set());
  const [conflictResolutions, setConflictResolutions] = useState<
    Record<string, ConflictResolution>
  >({});

  // Push form state
  const [mode, setMode] = useState<SyncMode>('pr');
  const [commitMessage, setCommitMessage] = useState('');
  const [prTitle, setPrTitle] = useState('');
  const [prTitleManuallyEdited, setPrTitleManuallyEdited] = useState(false);
  const [branchName, setBranchName] = useState('');
  const [prDescription, setPrDescription] = useState('');
  const [confirmDirectPush, setConfirmDirectPush] = useState(false);
  const [anchorStrategy, setAnchorStrategy] = useState<'base' | 'head'>('base');
  const [ignoreForeignLocks, setIgnoreForeignLocks] = useState(false);
  const [releaseOwnLocks, setReleaseOwnLocks] = useState(true);

  // Pull form state
  const [confirmPull, setConfirmPull] = useState(false);
  const [initializeAnchor, setInitializeAnchor] = useState(true);
  const [copiedPullPaths, setCopiedPullPaths] = useState(false);
  const [copiedAgentPrompt, setCopiedAgentPrompt] = useState(false);

  // Submit & result states
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [publishResult, setPublishResult] = useState<SyncPublishResponse | null>(null);
  const [pullResult, setPullResult] = useState<SyncPullResponse | null>(null);
  const [revertedAfterPullPaths, setRevertedAfterPullPaths] = useState<string[]>([]);
  const integrityRecheckTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [rollbackResult, setRollbackResult] = useState<RollbackResponse | null>(null);

  // Anchor adoption state
  const [confirmingAdopt, setConfirmingAdopt] = useState(false);
  const [adoptingAnchor, setAdoptingAnchor] = useState(false);
  const [autoAlignedShortHash, setAutoAlignedShortHash] = useState<string | null>(null);
  const [autoHealedShortHash, setAutoHealedShortHash] = useState<string | null>(null);
  const autoAlignedAnchorKeyRef = useRef<string | null>(null);
  const autoHealedAnchorKeyRef = useRef<string | null>(null);

  // Diff modal state
  const [inspectPath, setInspectPath] = useState<string | null>(null);

  // Backups & locks sub-views state
  const [backups, setBackups] = useState<BackupSnapshotMeta[]>([]);
  const [backupsLoading, setBackupsLoading] = useState(false);
  const [backupsError, setBackupsError] = useState<string | null>(null);
  const [backupsLoadedOnce, setBackupsLoadedOnce] = useState(false);

  const [locks, setLocks] = useState<FileLockEntry[]>([]);
  const [locksStatus, setLocksStatus] = useState<'ok' | 'unavailable' | 'no-token'>('no-token');
  const [locksLoading, setLocksLoading] = useState(false);
  const [locksError, setLocksError] = useState<string | null>(null);
  const [locksLoadedOnce, setLocksLoadedOnce] = useState(false);
  const [togglingLockPath, setTogglingLockPath] = useState<string | null>(null);

  // Validation results state
  const [validationResults, setValidationResults] = useState<
    Record<string, ValidationCheckResult>
  >({});

  useEffect(() => {
    directionRef.current = direction;
  }, [direction]);

  useEffect(() => {
    return () => {
      if (integrityRecheckTimerRef.current) {
        clearTimeout(integrityRecheckTimerRef.current);
        integrityRecheckTimerRef.current = null;
      }
    };
  }, []);

  const fetchStatus = useCallback(async () => {
    setStatusLoading(true);
    setStatusError(null);
    const attemptOnce = async (): Promise<SyncStatusResponse> => {
      const headers = await getAuthHeaders();
      const res = await fetch(`${apiBaseUrl}/status`, {
        headers,
        cache: 'no-store',
      });
      const text = await res.text();
      let parsed: (SyncStatusResponse & { error?: string }) | null = null;
      try {
        parsed = JSON.parse(text) as SyncStatusResponse & { error?: string };
      } catch {
        parsed = null;
      }
      if (!res.ok || !parsed || parsed.ok !== true) {
        const err = new Error(
          parsed?.error ?? `Falha ao consultar status do GitHub (HTTP ${res.status}).`,
        ) as Error & { status?: number };
        err.status = res.status;
        throw err;
      }
      return parsed;
    };

    try {
      let data: SyncStatusResponse;
      try {
        data = await attemptOnce();
      } catch (firstErr) {
        const httpStatus = (firstErr as { status?: number })?.status ?? 0;
        if (httpStatus === 0 || httpStatus >= 500) {
          data = await attemptOnce();
        } else {
          throw firstErr;
        }
      }
      if (data.anchorSource === 'file' && data.localVersion?.commitHash && data.repoFullName) {
        writeCachedAnchor(data.repoFullName, data.baseBranch, data.localVersion);
      }
      setStatus(data);
      if (data.locksStatus) setLocksStatus(data.locksStatus);
    } catch (err) {
      setStatusError(
        err instanceof Error ? err.message : 'Erro ao consultar status do GitHub.',
      );
    } finally {
      setStatusLoading(false);
    }
  }, [apiBaseUrl, getAuthHeaders]);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!active) return;
      await fetchStatus();
    })();
    return () => {
      active = false;
    };
  }, [fetchStatus]);

  const fetchBackups = useCallback(async () => {
    setBackupsLoading(true);
    setBackupsError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`${apiBaseUrl}/backups`, { headers, cache: 'no-store' });
      const payload = (await res.json().catch(() => null)) as
        | (BackupsListResponse & { error?: string })
        | null;
      if (!res.ok || !payload?.ok) {
        setBackupsError(payload?.error ?? `Falha ao listar backups (HTTP ${res.status}).`);
        return;
      }
      setBackups(payload.backups);
      setBackupsLoadedOnce(true);
    } catch (err) {
      setBackupsError(err instanceof Error ? err.message : 'Erro ao listar backups.');
    } finally {
      setBackupsLoading(false);
    }
  }, [apiBaseUrl, getAuthHeaders]);

  const fetchLocks = useCallback(async () => {
    setLocksLoading(true);
    setLocksError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`${apiBaseUrl}/locks`, { headers, cache: 'no-store' });
      const payload = (await res.json().catch(() => null)) as
        | (LocksListResponse & { error?: string })
        | null;
      if (!res.ok || !payload?.ok) {
        setLocksStatus('unavailable');
        setLocksError(payload?.error ?? `Falha ao listar reservas (HTTP ${res.status}).`);
        return;
      }
      setLocks(payload.locks);
      setLocksStatus(payload.status);
      setLocksError(payload.warning ?? null);
      setLocksLoadedOnce(true);
    } catch (err) {
      setLocksStatus('unavailable');
      setLocksError(err instanceof Error ? err.message : 'Erro ao listar reservas.');
    } finally {
      setLocksLoading(false);
    }
  }, [apiBaseUrl, getAuthHeaders]);

  const effectiveTargetBranch = (branchInput.trim() || status?.baseBranch || 'main').trim();

  // Auto-heal .github-sync-anchor.json when it disappears between container snapshots
  // and remote HEAD still matches the last verified anchor cached in localStorage.
  useEffect(() => {
    if (
      !status ||
      status.environment !== 'development' ||
      !status.availableInThisEnv ||
      !status.tokenConfigured ||
      !status.connectionOk ||
      !status.remoteHead ||
      effectiveTargetBranch !== status.baseBranch ||
      (status.anchorSource !== 'legacy' && status.anchorSource !== 'none')
    ) {
      return;
    }

    const remoteSha = status.remoteHead.sha;
    const cached = readCachedAnchor(status.repoFullName, effectiveTargetBranch);
    if (!cached || cached.commitHash.toLowerCase() !== remoteSha.toLowerCase()) {
      return;
    }

    const healKey = `${effectiveTargetBranch}:${remoteSha.toLowerCase()}`;
    if (autoHealedAnchorKeyRef.current === healKey) return;
    autoHealedAnchorKeyRef.current = healKey;

    let cancelled = false;
    void (async () => {
      try {
        const headers = await getAuthHeaders();
        const res = await fetch(`${apiBaseUrl}/anchor`, {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            branch: effectiveTargetBranch,
            expectedRemoteCommitSha: remoteSha,
            confirmAdopt: true,
          }),
          cache: 'no-store',
        });
        const payload = (await res.json().catch(() => null)) as
          | (AdoptAnchorResponse & { error?: string })
          | null;
        if (cancelled || !res.ok || !payload?.ok || !payload.anchor) return;
        writeCachedAnchor(status.repoFullName, effectiveTargetBranch, payload.anchor);
        setStatus((prev) =>
          prev
            ? {
                ...prev,
                localVersion: payload.anchor,
                anchorSource: 'file',
              }
            : prev,
        );
        setAutoHealedShortHash(payload.anchor.shortHash);
      } catch {
        // Keep legacy/missing banner visible if self-heal fails
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [status, effectiveTargetBranch, apiBaseUrl, getAuthHeaders]);

  async function runDiffComparison(options: {
    preserveBanners?: boolean;
    overrideDirection?: SyncDirection;
    silentError?: boolean;
  } = {}): Promise<SyncDiffResponse | null> {
    const activeDirection = options.overrideDirection ?? directionRef.current;
    setSubView('compare');
    setDiffLoading(true);
    setDiffError(null);
    if (!options.preserveBanners) {
      if (integrityRecheckTimerRef.current) {
        clearTimeout(integrityRecheckTimerRef.current);
        integrityRecheckTimerRef.current = null;
      }
      setSubmitError(null);
      setPublishResult(null);
      setPullResult(null);
      setRevertedAfterPullPaths([]);
      setRollbackResult(null);
    }
    try {
      const headers = await getAuthHeaders();
      const customBranch = branchInput.trim();
      const defaultBranch = status?.baseBranch ?? 'main';
      const url =
        customBranch && customBranch !== defaultBranch
          ? `${apiBaseUrl}/diff?branch=${encodeURIComponent(customBranch)}`
          : `${apiBaseUrl}/diff`;
      const res = await fetch(url, { headers, cache: 'no-store' });
      const payload = (await res.json().catch(() => null)) as
        | (SyncDiffResponse & { error?: string })
        | null;
      if (!res.ok || !payload?.ok) {
        if (!options.silentError) {
          setDiffError(payload?.error ?? `Falha ao comparar arquivos (HTTP ${res.status}).`);
        }
        return null;
      }
      setDiff(payload);
      setDirection(activeDirection);
      directionRef.current = activeDirection;
      setFilter('all');
      setSearchQuery('');
      const initialResolutions: Record<string, ConflictResolution> = {};
      for (const entry of getAllEntries(payload)) {
        if (entry.relation === 'conflict' && entry.recommendedResolution) {
          initialResolutions[entry.path] = entry.recommendedResolution.resolution;
        }
      }
      setConflictResolutions(initialResolutions);
      setConfirmDirectPush(false);
      setConfirmPull(false);
      setIgnoreForeignLocks(false);
      setAnchorStrategy('base');
      setSelectedPaths(
        computeSafeDefaultSelection(payload, activeDirection, currentActorEmail),
      );
      setCommitMessage(payload.suggestion.commitMessage);
      setPrTitle(payload.suggestion.prTitle);
      setPrTitleManuallyEdited(false);
      setBranchName(payload.suggestion.branchName);
      setPrDescription(payload.suggestion.prDescription);
      if (payload.locks) {
        setLocks(payload.locks);
        setLocksLoadedOnce(true);
      }
      if (payload.locksStatus) setLocksStatus(payload.locksStatus);

      const payloadActionable = getAllEntries(payload).filter(
        (entry) => !isPullProtectedEntry(entry),
      );
      const remoteCommitSha = payload.baseCommit.sha;
      const autoAlignKey = `${payload.baseBranch}:${remoteCommitSha.toLowerCase()}`;
      const canAutoAlignAnchor = Boolean(
        status?.environment === 'development' &&
          status.availableInThisEnv &&
          status.tokenConfigured &&
          status.localVersion &&
          payload.baseBranch === status.baseBranch &&
          remoteCommitSha.toLowerCase() !== status.localVersion.commitHash.toLowerCase() &&
          (!payload.skippedOversized || payload.skippedOversized.length === 0) &&
          payloadActionable.length === 0,
      );
      if (canAutoAlignAnchor && autoAlignedAnchorKeyRef.current !== autoAlignKey) {
        autoAlignedAnchorKeyRef.current = autoAlignKey;
        void (async () => {
          try {
            const anchorRes = await fetch(`${apiBaseUrl}/anchor`, {
              method: 'POST',
              headers: { ...headers, 'Content-Type': 'application/json' },
              body: JSON.stringify({
                branch: payload.baseBranch,
                expectedRemoteCommitSha: remoteCommitSha,
                confirmAdopt: true,
              }),
              cache: 'no-store',
            });
            const anchorPayload = (await anchorRes.json().catch(() => null)) as
              | (AdoptAnchorResponse & { error?: string })
              | null;
            if (!anchorRes.ok || !anchorPayload?.ok || !anchorPayload.anchor) {
              return;
            }
            if (status?.repoFullName) {
              writeCachedAnchor(status.repoFullName, payload.baseBranch, anchorPayload.anchor);
            }
            setStatus((prev) =>
              prev
                ? {
                    ...prev,
                    localVersion: anchorPayload.anchor,
                    anchorSource: 'file',
                    lastPrStatus: null,
                  }
                : prev,
            );
            setDiff((prev) =>
              prev && prev.baseCommit.sha.toLowerCase() === remoteCommitSha.toLowerCase()
                ? {
                    ...prev,
                    anchorCommitSha: anchorPayload.anchor.commitHash,
                    mixedBaseWarning: null,
                  }
                : prev,
            );
            setAutoAlignedShortHash(anchorPayload.anchor.shortHash);
          } catch {
            // Best-effort UX sync; keep comparison view intact if network fails
          }
        })();
      } else if (!canAutoAlignAnchor) {
        setAutoAlignedShortHash(null);
      }
      return payload;
    } catch (err) {
      if (!options.silentError) {
        setDiffError(err instanceof Error ? err.message : 'Erro de rede ao comparar.');
      }
      return null;
    } finally {
      setDiffLoading(false);
    }
  }

  async function handleCompare() {
    await runDiffComparison({ preserveBanners: false });
  }

  function handleDirectionChange(next: SyncDirection) {
    if (next === direction) return;
    directionRef.current = next;
    setDirection(next);
    try {
      window.sessionStorage.setItem(directionStorageKey, next);
    } catch {
      // Ignore storage failures
    }
    setFilter('all');
    setSubmitError(null);
    setConfirmDirectPush(false);
    setConfirmPull(false);
    if (diff) {
      setSelectedPaths(computeSafeDefaultSelection(diff, next, currentActorEmail));
    }
  }

  function handleSubViewChange(next: SubView) {
    setSubView(next);
    if (next === 'backups' && !backupsLoadedOnce) {
      void fetchBackups();
    } else if (next === 'locks' && !locksLoadedOnce) {
      void fetchLocks();
    }
  }

  const allEntries = useMemo(() => (diff ? getAllEntries(diff) : []), [diff]);
  const preservedEnvEntries = useMemo(
    () => allEntries.filter((e) => isPullProtectedEntry(e)),
    [allEntries],
  );
  const actionableEntries = useMemo(
    () => allEntries.filter((e) => !isPullProtectedEntry(e)),
    [allEntries],
  );
  const isThreeWay = diff?.diffMode === '3-way';

  const visibleEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return actionableEntries.filter((entry) => {
      if (q && !entry.path.toLowerCase().includes(q)) return false;
      if (filter === 'all') return true;
      if (filter === 'policy') return Boolean(entry.policy || entry.eolOnlyDiff);
      if (
        filter === 'local-only' ||
        filter === 'remote-only' ||
        filter === 'auto-mergeable' ||
        filter === 'conflict'
      ) {
        return entry.relation === filter;
      }
      return entry.status === filter;
    });
  }, [actionableEntries, filter, searchQuery]);

  const visiblePreservedEnvEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return preservedEnvEntries;
    return preservedEnvEntries.filter((entry) =>
      entry.path.toLowerCase().includes(q),
    );
  }, [preservedEnvEntries, searchQuery]);

  const selectedLocalOnlyOverwriteInPullCount = useMemo(() => {
    if (direction !== 'pull' || !isThreeWay) return 0;
    return actionableEntries.filter(
      (entry) =>
        entry.relation === 'local-only' &&
        entry.status !== 'deleted' &&
        selectedPaths.has(entry.path),
    ).length;
  }, [actionableEntries, direction, isThreeWay, selectedPaths]);

  const selectedLocalOnlyRestoreInPullCount = useMemo(() => {
    if (direction !== 'pull' || !isThreeWay) return 0;
    return actionableEntries.filter(
      (entry) =>
        entry.relation === 'local-only' &&
        entry.status === 'deleted' &&
        selectedPaths.has(entry.path),
    ).length;
  }, [actionableEntries, direction, isThreeWay, selectedPaths]);

  const policyLegendItems = useMemo(() => {
    if (filter !== 'policy') return [];
    const byKey = new Map<
      string,
      { key: string; label: string; scope: string; tone: string; description: string }
    >();
    for (const entry of visibleEntries) {
      if (entry.policy) {
        const key = `${entry.policy.action}:${entry.policy.label}`;
        if (!byKey.has(key)) {
          const meta = policyDirectionMeta(entry.policy.action);
          byKey.set(key, {
            key,
            label: entry.policy.label,
            scope: meta.scope,
            tone: meta.tone,
            description: entry.policy.reason ?? meta.summary,
          });
        }
      }
      if (entry.eolOnlyDiff && !byKey.has('eol-only')) {
        byKey.set('eol-only', {
          key: 'eol-only',
          label: 'Somente EOL (CRLF/LF)',
          scope: 'Ambos',
          tone: 'text-[var(--gs-warn,#fbbf24)]',
          description: 'Apenas diferença de quebra de linha entre Windows e Linux — geralmente não precisa enviar nem baixar.',
        });
      }
    }
    return Array.from(byKey.values());
  }, [filter, visibleEntries]);

  const postPullCounters = useMemo(() => {
    if (!diff) return null;
    let remotePending = 0;
    let localPending = 0;
    for (const entry of actionableEntries) {
      if (entry.eolOnlyDiff || entry.policy?.envOnlyDiff) continue;
      if (isThreeWay) {
        if (
          entry.relation === 'remote-only' ||
          entry.relation === 'auto-mergeable' ||
          entry.relation === 'conflict'
        ) {
          remotePending += 1;
        }
        if (entry.relation === 'local-only') {
          localPending += 1;
        }
      } else {
        if (entry.status === 'deleted') remotePending += 1;
        if (entry.status === 'added') localPending += 1;
      }
    }
    return { remotePending, localPending };
  }, [diff, actionableEntries, isThreeWay]);

  const selectedEntries = useMemo(
    () => allEntries.filter((e) => selectedPaths.has(e.path)),
    [allEntries, selectedPaths],
  );

  const selectedCount = selectedEntries.length;

  const hasFirebaseSelected = useMemo(
    () => selectedEntries.some((e) => FIREBASE_CHECKLIST_FILES.has(e.path.toLowerCase())),
    [selectedEntries],
  );
  const hasDepsSelected = useMemo(
    () => selectedEntries.some((e) => DEPENDENCY_MANIFEST_FILES.has(e.path.toLowerCase())),
    [selectedEntries],
  );
  const hasChangelogDetected = useMemo(
    () =>
      Boolean(diff?.suggestion.fromChangelog) ||
      allEntries.some((e) => e.path.toLowerCase() === 'changelog.md'),
    [diff, allEntries],
  );

  const selectedForeignLocks = useMemo(
    () => selectedEntries.filter((e) => isForeignLock(e, currentActorEmail)),
    [selectedEntries, currentActorEmail],
  );
  const selectedOwnLocks = useMemo(
    () => selectedEntries.filter((e) => Boolean(e.lock) && !isForeignLock(e, currentActorEmail)),
    [selectedEntries, currentActorEmail],
  );

  const pullCounters = useMemo(() => {
    let create = 0;
    let update = 0;
    let merge = 0;
    let skipConflict = 0;
    let deleteLocal = 0;
    for (const e of selectedEntries) {
      if (e.status === 'deleted') create += 1;
      else if (e.status === 'added') deleteLocal += 1;
      else if (isThreeWay && e.relation === 'auto-mergeable') merge += 1;
      else if (isThreeWay && e.relation === 'conflict') {
        const res = conflictResolutions[e.path] ?? 'keep-local';
        if (res === 'accept-remote') update += 1;
        else skipConflict += 1;
      } else {
        update += 1;
      }
    }
    return { create, update, merge, skipConflict, deleteLocal };
  }, [selectedEntries, isThreeWay, conflictResolutions]);

  const missingRequiredValidations = useMemo(() => {
    if (!status?.requireValidationBeforePublish || !status.validationChecks?.length) return [];
    const fp = diff?.workspaceFingerprint;
    return status.validationChecks
      .filter((c) => !c.optional)
      .filter((c) => {
        const res = validationResults[c.id];
        return !res || res.status !== 'passed' || (fp && res.workspaceFingerprint !== fp);
      })
      .map((c) => c.label);
  }, [status, diff, validationResults]);

  function togglePath(entry: DiffEntry) {
    if (direction === 'pull' && isPullProtectedEntry(entry)) return;
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(entry.path)) next.delete(entry.path);
      else next.add(entry.path);
      return next;
    });
  }

  function handleSelectVisible() {
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      for (const entry of visibleEntries) {
        if (direction === 'pull' && isPullProtectedEntry(entry)) continue;
        next.add(entry.path);
      }
      return next;
    });
  }

  function handleClearSelection() {
    setSelectedPaths(new Set());
  }

  const agentPromptInfo = useMemo(
    () =>
      buildAgentSyncPrompt({
        status,
        diff,
        branch: effectiveTargetBranch,
      }),
    [status, diff, effectiveTargetBranch],
  );

  async function handleCopyAgentPrompt() {
    try {
      await navigator.clipboard.writeText(agentPromptInfo.prompt);
      setCopiedAgentPrompt(true);
      window.setTimeout(() => setCopiedAgentPrompt(false), 2500);
    } catch {
      // Clipboard API may be unavailable in restricted contexts.
    }
  }

  function handleApplyPrefix(prefix: string) {
    const stripped = commitMessage.replace(/^[a-z]+(?:\([^)]*\))?:\s*/i, '').trim();
    const updated = `${prefix} ${stripped}`.trim();
    setCommitMessage(updated);
    if (!prTitleManuallyEdited) {
      setPrTitle(updated);
    }
  }

  function handleRegenerateSuggestion() {
    const files = selectedEntries.map((e) => ({ path: e.path, status: e.status }));
    const next = generateGitHubSyncSuggestion(files);
    setCommitMessage(next.commitMessage);
    if (!prTitleManuallyEdited) setPrTitle(next.prTitle);
    setBranchName(next.branchName);
    setPrDescription(next.prDescription);
  }

  async function handleQuickToggleLock(entry: DiffEntry) {
    if (!status?.tokenConfigured || togglingLockPath) return;
    setTogglingLockPath(entry.path);
    setSubmitError(null);
    const hasOwn = Boolean(entry.lock) && !isForeignLock(entry, currentActorEmail);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`${apiBaseUrl}/locks`, {
        method: hasOwn ? 'DELETE' : 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(
          hasOwn
            ? { paths: [entry.path], force: false }
            : { paths: [entry.path], ttlMinutes: 120 },
        ),
        cache: 'no-store',
      });
      const payload = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        locks?: FileLockEntry[];
      } | null;
      if (!res.ok || !payload?.ok || !payload.locks) {
        setSubmitError(payload?.error ?? 'Falha ao atualizar reserva do arquivo.');
        return;
      }
      syncLocksIntoState(payload.locks);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Erro ao atualizar reserva.');
    } finally {
      setTogglingLockPath(null);
    }
  }

  function syncLocksIntoState(nextLocks: FileLockEntry[]) {
    setLocks(nextLocks);
    setLocksStatus('ok');
    setStatus((prev) => (prev ? { ...prev, activeLocksCount: nextLocks.length } : prev));
    const byPath = new Map(nextLocks.map((l) => [l.path, l]));
    setDiff((prev) => {
      if (!prev) return prev;
      const updateEntry = (e: DiffEntry): DiffEntry => {
        const lock = byPath.get(e.path);
        if (lock) return { ...e, lock };
        if (e.lock) {
          const copy = { ...e };
          delete copy.lock;
          return copy;
        }
        return e;
      };
      return {
        ...prev,
        added: prev.added.map(updateEntry),
        modified: prev.modified.map(updateEntry),
        deleted: prev.deleted.map(updateEntry),
        entries: prev.entries ? prev.entries.map(updateEntry) : undefined,
        locks: nextLocks,
        locksStatus: 'ok',
      };
    });
  }

  async function handlePublish(e: React.FormEvent) {
    e.preventDefault();
    if (!diff || selectedCount === 0 || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    setPublishResult(null);
    try {
      const headers = await getAuthHeaders();
      const sortedPaths = Array.from(selectedPaths).sort();
      const body: Record<string, unknown> = {
        mode,
        commitMessage: commitMessage.trim(),
        selectedPaths: sortedPaths,
        expectedBaseCommitSha: diff.baseCommit.sha,
        baseBranch: diff.baseBranch,
      };
      if (mode === 'pr') {
        body.prTitle = prTitle.trim();
        body.prDescription = prDescription.trim();
        body.branchName = branchName.trim();
        if (anchorStrategy === 'head') body.anchorStrategy = 'head';
      } else {
        body.confirmDirectPush = confirmDirectPush;
        if (prDescription.trim()) body.prDescription = prDescription.trim();
      }
      if (ignoreForeignLocks) body.ignoreForeignLocks = true;
      if (releaseOwnLocks && selectedOwnLocks.length > 0) body.releaseOwnLocks = true;
      if (diff.workspaceFingerprint) body.validationFingerprint = diff.workspaceFingerprint;

      const res = await fetch(`${apiBaseUrl}/publish`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        cache: 'no-store',
      });
      const payload = (await res.json().catch(() => null)) as
        | (SyncPublishResponse & { error?: string })
        | null;
      if (!res.ok || !payload?.ok) {
        setSubmitError(payload?.error ?? `Falha ao publicar (HTTP ${res.status}).`);
        return;
      }
      setPublishResult(payload);
      setDiff(null);
      setSelectedPaths(new Set());
      setConfirmDirectPush(false);
      await fetchStatus();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Erro de rede ao publicar.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePull(e: React.FormEvent) {
    e.preventDefault();
    if (!diff || selectedCount === 0 || !confirmPull || submitting) return;
    if (integrityRecheckTimerRef.current) {
      clearTimeout(integrityRecheckTimerRef.current);
      integrityRecheckTimerRef.current = null;
    }
    setSubmitting(true);
    setSubmitError(null);
    setPullResult(null);
    setRevertedAfterPullPaths([]);
    try {
      const headers = await getAuthHeaders();
      const sortedPaths = Array.from(selectedPaths).sort();
      const body: Record<string, unknown> = {
        branch: diff.baseBranch,
        selectedPaths: sortedPaths,
        expectedRemoteCommitSha: diff.baseCommit.sha,
        confirmPull: true,
      };
      const relevantResolutions: Record<string, ConflictResolution> = {};
      for (const p of sortedPaths) {
        if (conflictResolutions[p]) relevantResolutions[p] = conflictResolutions[p];
      }
      if (Object.keys(relevantResolutions).length > 0) {
        body.conflictResolutions = relevantResolutions;
      }
      if (!status?.localVersion && initializeAnchor) {
        body.initializeAnchor = true;
      }

      const res = await fetch(`${apiBaseUrl}/pull`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        cache: 'no-store',
      });
      const payload = (await res.json().catch(() => null)) as
        | (SyncPullResponse & { error?: string })
        | null;
      if (!res.ok || !payload?.ok) {
        setSubmitError(payload?.error ?? `Falha ao baixar alterações (HTTP ${res.status}).`);
        return;
      }
      setPullResult(payload);
      setCopiedPullPaths(false);
      setSelectedPaths(new Set());
      setConfirmPull(false);
      setBackupsLoadedOnce(false);
      await fetchStatus();
      const postPullDiff = await runDiffComparison({
        preserveBanners: true,
        overrideDirection: 'pull',
        silentError: true,
      });

      const immediateReverted = detectRevertedPulledPaths(payload, postPullDiff);
      if (immediateReverted.length > 0) {
        setRevertedAfterPullPaths(immediateReverted);
      } else if (
        payload.integrityCheck?.expectedShaByPath &&
        Object.keys(payload.integrityCheck.expectedShaByPath).length > 0
      ) {
        const customBranch = branchInput.trim();
        const defaultBranch = status?.baseBranch ?? 'main';
        const delayedDiffUrl =
          customBranch && customBranch !== defaultBranch
            ? `${apiBaseUrl}/diff?branch=${encodeURIComponent(customBranch)}`
            : `${apiBaseUrl}/diff`;
        integrityRecheckTimerRef.current = setTimeout(() => {
          integrityRecheckTimerRef.current = null;
          void (async () => {
            try {
              const recheckHeaders = await getAuthHeaders();
              const recheckRes = await fetch(delayedDiffUrl, {
                headers: recheckHeaders,
                cache: 'no-store',
              });
              const recheckPayload = (await recheckRes.json().catch(() => null)) as
                | (SyncDiffResponse & { error?: string })
                | null;
              if (!recheckRes.ok || !recheckPayload?.ok) return;
              const delayedReverted = detectRevertedPulledPaths(payload, recheckPayload);
              if (delayedReverted.length > 0) {
                setRevertedAfterPullPaths(delayedReverted);
              }
            } catch {
              // Silent background verification; never interrupt the current workspace view
            }
          })();
        }, 6000);
      }
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Erro de rede ao baixar alterações.');
    } finally {
      setSubmitting(false);
    }
  }

  function handleDownloadPullManifest(res: SyncPullResponse) {
    try {
      const report = {
        exportedAtIso: new Date().toISOString(),
        branch: res.branch,
        commitSha: res.commitSha,
        shortCommitSha: res.shortCommitSha,
        anchorState: res.anchorState ?? 'unchanged',
        integrityCheck: res.integrityCheck
          ? {
              checkedAtIso: res.integrityCheck.checkedAtIso,
              expectedCount: res.integrityCheck.expectedCount,
              verifiedCount: res.integrityCheck.verifiedCount,
              revertedPaths: res.integrityCheck.revertedPaths,
            }
          : null,
        backupId: res.backupId ?? null,
        counts: res.counts,
        requiresInstall: res.requiresInstall,
        requiresRestart: res.requiresRestart,
        hasFirebaseRulesChanges: res.hasFirebaseRulesChanges,
        appliedPaths: res.appliedPaths,
        mergedPaths: res.mergedPaths ?? [],
        skippedConflicts: res.skippedConflicts ?? [],
        policyNotesByPath: res.policyNotesByPath ?? {},
      };
      const blob = new Blob([`${JSON.stringify(report, null, 2)}\n`], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `pull-${res.shortCommitSha || 'sync'}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
    } catch {
      // Ignore client download errors in restricted environments
    }
  }

  async function handleCopyPullPaths(paths: string[]) {
    try {
      await navigator.clipboard.writeText(paths.join('\n'));
      setCopiedPullPaths(true);
      setTimeout(() => setCopiedPullPaths(false), 2000);
    } catch {
      // Clipboard API may be unavailable in headless tests
    }
  }

  async function handleQuickUndoPull(snapshotId: string) {
    setSubmitting(true);
    setSubmitError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`${apiBaseUrl}/rollback`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ snapshotId, confirmRollback: true }),
        cache: 'no-store',
      });
      const payload = (await res.json().catch(() => null)) as
        | (RollbackResponse & { error?: string })
        | null;
      if (!res.ok || !payload?.ok) {
        setSubmitError(payload?.error ?? `Falha ao desfazer pull (HTTP ${res.status}).`);
        return;
      }
      if (integrityRecheckTimerRef.current) {
        clearTimeout(integrityRecheckTimerRef.current);
        integrityRecheckTimerRef.current = null;
      }
      setPullResult(null);
      setRevertedAfterPullPaths([]);
      setRollbackResult(payload);
      setBackupsLoadedOnce(false);
      await fetchStatus();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Erro de rede ao restaurar backup.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAdoptAnchor() {
    if (!status?.remoteHead || adoptingAnchor) return;
    setAdoptingAnchor(true);
    setSubmitError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`${apiBaseUrl}/anchor`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          branch: effectiveTargetBranch,
          expectedRemoteCommitSha:
            effectiveTargetBranch === status.baseBranch ? status.remoteHead.sha : undefined,
          confirmAdopt: true,
        }),
        cache: 'no-store',
      });
      const payload = (await res.json().catch(() => null)) as
        | (AdoptAnchorResponse & { error?: string })
        | null;
      if (!res.ok || !payload?.ok) {
        setSubmitError(payload?.error ?? `Falha ao adotar âncora (HTTP ${res.status}).`);
        return;
      }
      if (payload.anchor && status.repoFullName) {
        writeCachedAnchor(status.repoFullName, effectiveTargetBranch, payload.anchor);
      }
      setAutoHealedShortHash(null);
      setConfirmingAdopt(false);
      const hadDiff = Boolean(diff);
      setDiff(null);
      await fetchStatus();
      if (hadDiff) {
        await runDiffComparison({ preserveBanners: true });
      }
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Erro de rede ao adotar âncora.');
    } finally {
      setAdoptingAnchor(false);
    }
  }

  const alignmentState = useMemo(() => {
    if (!status?.remoteHead) return null;
    if (!status.localVersion) return 'missing';
    return status.localVersion.commitHash.toLowerCase() ===
      status.remoteHead.sha.toLowerCase()
      ? 'aligned'
      : 'behind';
  }, [status]);

  const canPublish = Boolean(
    status?.availableInThisEnv &&
      status?.tokenConfigured &&
      selectedCount > 0 &&
      commitMessage.trim().length >= 5 &&
      (mode === 'direct'
        ? status.directPushAllowed && confirmDirectPush
        : prTitle.trim().length >= 5 && branchName.trim().length >= 3) &&
      (selectedForeignLocks.length === 0 || ignoreForeignLocks) &&
      missingRequiredValidations.length === 0 &&
      !submitting,
  );

  const canPull = Boolean(
    status?.environment === 'development' &&
      selectedCount > 0 &&
      confirmPull &&
      !submitting,
  );

  const filterOptions: Array<{ key: FilterKey; label: string; count: number }> = useMemo(() => {
    if (!diff) return [];
    const policyCount = actionableEntries.filter(
      (e) => Boolean(e.policy) || Boolean(e.eolOnlyDiff),
    ).length;
    if (isThreeWay) {
      return [
        { key: 'all', label: 'Todos', count: actionableEntries.length },
        {
          key: 'local-only',
          label: 'Só local',
          count: actionableEntries.filter((e) => e.relation === 'local-only').length,
        },
        {
          key: 'remote-only',
          label: 'Só remoto',
          count: actionableEntries.filter((e) => e.relation === 'remote-only').length,
        },
        {
          key: 'auto-mergeable',
          label: 'Mescláveis',
          count: actionableEntries.filter((e) => e.relation === 'auto-mergeable').length,
        },
        {
          key: 'conflict',
          label: 'Conflitos',
          count: actionableEntries.filter((e) => e.relation === 'conflict').length,
        },
        { key: 'policy', label: 'Políticas', count: policyCount },
      ];
    }
    return [
      { key: 'all', label: 'Todos', count: actionableEntries.length },
      {
        key: 'added',
        label: 'Adicionados',
        count: actionableEntries.filter((e) => e.status === 'added').length,
      },
      {
        key: 'modified',
        label: 'Modificados',
        count: actionableEntries.filter((e) => e.status === 'modified').length,
      },
      {
        key: 'deleted',
        label: 'Removidos',
        count: actionableEntries.filter((e) => e.status === 'deleted').length,
      },
      { key: 'policy', label: 'Políticas', count: policyCount },
    ];
  }, [diff, actionableEntries, isThreeWay]);

  const backupsCount = backupsLoadedOnce ? backups.length : (status?.backupsCount ?? 0);
  const locksCount = locksLoadedOnce ? locks.length : (status?.activeLocksCount ?? 0);
  const hasDiffGrid = Boolean(diff) && actionableEntries.length > 0;

  const tourSteps = useMemo<GitHubSyncTourStep[]>(() => {
    const coreSteps: GitHubSyncTourStep[] = [
      {
        targetId: 'gs-tour-branch-actions',
        title: 'Branch remota e controles principais',
        body: 'Aqui você escolhe a branch do GitHub e consulta o estado atual sem alterar nenhum arquivo no disco ou no repositório.',
        items: [
          {
            label: 'Branch remota',
            description: `Define qual branch comparar (padrão: ${status?.baseBranch ?? 'main'}).`,
          },
          {
            label: 'Atualizar status',
            description: 'Recarrega HEAD remoto, status do token e PRs abertos.',
          },
          {
            label: `Comparar com ${effectiveTargetBranch}`,
            description: 'Calcula as diferenças entre o workspace e o GitHub antes de qualquer ação.',
          },
          {
            label: 'Guia da tela',
            description: 'Reabre este passo a passo sempre que precisar.',
          },
        ],
      },
      {
        targetId: 'gs-tour-status-cards',
        title: 'Resumo de conexão e alinhamento',
        body: 'Estes 4 cards mostram rapidamente se sua cópia local está sincronizada com o GitHub.',
        items: [
          {
            label: 'Repositório',
            description: 'Nome do repo, branch base e se o seu GITHUB_TOKEN está configurado.',
          },
          {
            label: 'HEAD remoto',
            description: 'Último commit publicado no GitHub (link direto para o commit).',
          },
          {
            label: 'Âncora local',
            description: 'Commit base salvo localmente ("Alinhado" ou "Remoto avançou") que habilita o merge 3-way.',
          },
          {
            label: 'Pull Requests abertos',
            description: 'PRs em andamento para evitar que dois devs editem os mesmos arquivos.',
          },
        ],
      },
      {
        targetId: 'gs-tour-tabs',
        title: 'Seções: Comparar, Backups e Reservas',
        body: 'Alterne entre as três áreas da ferramenta de sincronização.',
        items: [
          {
            label: 'Comparar',
            description: 'Revisão de arquivos, escolha entre Push/Pull e resolução de conflitos.',
          },
          {
            label: 'Backups',
            description: 'Cópias automáticas criadas em .sync-backups/ antes de cada Pull para restaurar se necessário.',
          },
          {
            label: 'Reservas',
            description: 'Travas (locks) entre devs indicando quem está mexendo em cada arquivo.',
          },
        ],
        hint: hasDiffGrid
          ? undefined
          : `Dica: clique em "Comparar com ${effectiveTargetBranch}" e depois em "Guia da tela" para ver mais 4 passos sobre Push/Pull, filtros, lista e envio.`,
      },
    ];

    if (!hasDiffGrid) {
      return coreSteps;
    }

    return [
      ...coreSteps,
      {
        targetId: 'gs-tour-direction',
        title: 'Direção: Enviar ou Baixar',
        body: 'Escolha se deseja publicar suas alterações locais ou trazer atualizações do GitHub.',
        items: [
          {
            label: 'Enviar para o GitHub',
            description: 'Seleciona seus arquivos locais para abrir Pull Request ou fazer Push direto.',
          },
          {
            label: 'Baixar do GitHub',
            description: 'Atualiza o workspace com o código remoto criando backup automático antes de gravar.',
          },
          {
            label: '3-way / 2-way',
            description: '3-way usa a âncora local para distinguir mudanças suas e do remoto; 2-way compara direto com o HEAD.',
          },
        ],
      },
      {
        targetId: 'gs-tour-filters',
        title: 'Filtros, busca e seleção rápida',
        body: 'Use os filtros acima da lista para focar no tipo de alteração que deseja revisar.',
        items: [
          {
            label: 'Só local / Só remoto',
            description: 'Alterados apenas na sua máquina ou apenas no GitHub.',
          },
          {
            label: 'Mescláveis',
            description: 'Os dois lados mudaram em trechos diferentes (merge automático seguro).',
          },
          {
            label: 'Conflitos',
            description: 'Os dois lados mexeram nas mesmas linhas — exigem escolha explícita.',
          },
          {
            label: 'Políticas',
            description: 'Regras especiais com indicação explícita de direção (Envio, Baixar + aviso no Envio ou Bloqueado ao baixar).',
          },
        ],
        hint: 'Use "Marcar visíveis" e "Limpar seleção" para agilizar a seleção após filtrar.',
      },
      {
        targetId: 'gs-tour-file-list',
        title: 'Lista de arquivos e ações por linha',
        body: 'Cada linha mostra o status, a regra de direção, o tamanho e botões claros para inspecionar ou reservar o arquivo.',
        items: [
          {
            label: 'Checkbox',
            description: 'Define se o arquivo entra no envio ou download (arquivos protegidos ficam bloqueados no Pull).',
          },
          {
            label: '@autor (modo Pull)',
            description: 'Quem fez o último commit remoto naquele arquivo (passe o mouse para ver SHA e mensagem).',
          },
          {
            label: 'Diff',
            description: 'Abre a comparação linha a linha entre local, âncora e remoto.',
          },
          {
            label: 'Reservar / Liberar',
            description: 'Reserva ou libera o arquivo por 2h para avisar os demais devs.',
          },
          {
            label: 'Seletor de conflito',
            description: 'Em conflitos marcados no Pull, escolha Manter local, Aceitar remoto ou Resolver via PR.',
          },
        ],
      },
      {
        targetId: 'gs-tour-action-form',
        title: 'Painel de confirmação e envio',
        body: 'Antes de executar qualquer alteração, revise e confirme tudo aqui.',
        items: [
          {
            label: 'Pull Request / Push direto',
            description: 'No envio, PR é o caminho mais seguro; Push direto exige confirmação extra.',
          },
          {
            label: 'Usar âncora / Usar HEAD',
            description: 'Define se o PR nasce ancorado na sua base local (detecta conflitos no GitHub) ou no HEAD atual.',
          },
          {
            label: 'Prefixos e Resugerir texto',
            description: 'Atalhos (feat:, fix:, chore:...) e geração automática de mensagem de commit/PR.',
          },
          {
            label: 'Confirmação no Pull',
            description: 'Garante que você revisou os arquivos antes de criar o backup e gravar no disco.',
          },
        ],
      },
    ];
  }, [effectiveTargetBranch, hasDiffGrid, status?.baseBranch]);

  const handleOpenTour = useCallback(() => {
    setSubView('compare');
    setTourOpen(true);
  }, []);

  const handleCloseTour = useCallback(() => {
    markGitHubSyncTourSeen();
    setTourOpen(false);
  }, []);

  return (
    <div className="space-y-4 text-[var(--gs-text,#f1f3f9)]">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <FolderGit2 className="h-5 w-5 text-[var(--gs-accent,#d4a24c)]" aria-hidden="true" />
            <h2 className="text-base font-semibold tracking-tight">{title}</h2>
          </div>
          <p className="mt-0.5 text-xs text-[var(--gs-muted,#9ca3af)]">
            Sincronização 3-way com PRs ancorados, diff por linha, backups automáticos e reservas entre devs.
          </p>
        </div>

        <div
          data-gs-tour-id="gs-tour-branch-actions"
          className="flex flex-wrap items-end gap-2"
        >
          <div>
            <label
              htmlFor="gs-target-branch"
              className="mb-1 block text-[11px] text-[var(--gs-muted,#9ca3af)]"
            >
              Branch remota
            </label>
            <input
              id="gs-target-branch"
              aria-label="Branch remota para comparação"
              type="text"
              value={branchInput}
              onChange={(e) => {
                setBranchInput(e.target.value);
                if (diff) {
                  setDiff(null);
                  setSelectedPaths(new Set());
                }
              }}
              placeholder={status?.baseBranch ?? 'main'}
              className="w-44 rounded-md border border-[var(--gs-border,#1f2430)] bg-[var(--gs-surface,#131620)] px-2.5 py-1.5 font-mono text-xs text-[var(--gs-text,#f1f3f9)] outline-none focus:border-[var(--gs-accent,#d4a24c)]"
            />
          </div>
          <button
            type="button"
            onClick={handleOpenTour}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-[var(--gs-border,#1f2430)] bg-[var(--gs-surface,#131620)] px-3 py-1.5 text-xs font-medium text-[var(--gs-text,#f1f3f9)] transition-colors duration-150 hover:border-[var(--gs-accent,#d4a24c)] hover:bg-[var(--gs-surface-high,#1a1e2b)]"
          >
            <Compass className="h-3.5 w-3.5 text-[var(--gs-accent,#d4a24c)]" aria-hidden="true" />
            Guia da tela
          </button>
          <button
            type="button"
            onClick={() => void fetchStatus()}
            disabled={statusLoading}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-[var(--gs-border,#1f2430)] bg-[var(--gs-surface,#131620)] px-3 py-1.5 text-xs font-medium text-[var(--gs-text,#f1f3f9)] transition-colors duration-150 hover:bg-[var(--gs-surface-high,#1a1e2b)] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${statusLoading ? 'animate-spin' : ''}`} />
            Atualizar status
          </button>
          <button
            type="button"
            onClick={() => void handleCompare()}
            disabled={diffLoading || !status?.connectionOk}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md bg-[var(--gs-accent,#d4a24c)] px-3 py-1.5 text-xs font-medium text-[var(--gs-on-accent,#1c1302)] transition-opacity duration-150 hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <GitBranch className="h-3.5 w-3.5" />
            {diffLoading ? 'Comparando...' : `Comparar com ${effectiveTargetBranch}`}
          </button>
          {status?.environment === 'development' && status?.remoteHead ? (
            <button
              type="button"
              onClick={() => void handleCopyAgentPrompt()}
              title={agentPromptInfo.tooltip}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-[var(--gs-accent,#d4a24c)]/50 bg-[var(--gs-surface,#131620)] px-3 py-1.5 text-xs font-medium text-[var(--gs-text,#f1f3f9)] transition-colors duration-150 hover:border-[var(--gs-accent,#d4a24c)] hover:bg-[var(--gs-surface-high,#1a1e2b)]"
            >
              {copiedAgentPrompt ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-[var(--gs-ok,#34d399)]" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-[var(--gs-accent,#d4a24c)]" aria-hidden="true" />
              )}
              {copiedAgentPrompt ? 'Prompt copiado!' : agentPromptInfo.label}
            </button>
          ) : null}
        </div>
      </div>

      {/* Status Loading / Error */}
      {statusError ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-[var(--gs-danger,#f87171)]/40 bg-[var(--gs-danger-bg,rgba(239,68,68,0.14))] px-3.5 py-2.5 text-xs text-[var(--gs-danger,#f87171)]"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{statusError}</span>
        </div>
      ) : null}

      {statusLoading && !status ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-24 animate-pulse rounded-lg border border-[var(--gs-border,#1f2430)] bg-[var(--gs-surface,#131620)]"
            />
          ))}
        </div>
      ) : null}

      {/* 4 Flat Summary Cards */}
      {status ? (
        <div
          data-gs-tour-id="gs-tour-status-cards"
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="rounded-lg border border-[var(--gs-border,#1f2430)] bg-[var(--gs-surface,#131620)] p-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--gs-muted,#9ca3af)]">
              Repositório
            </p>
            <p className="mt-1 truncate font-mono text-sm font-medium">
              {status.repoFullName || 'Não configurado'}
            </p>
            <p className="mt-1 text-xs text-[var(--gs-muted,#9ca3af)]">
              <span className="font-mono">{status.baseBranch}</span>
              {' · '}
              <span
                className={
                  status.tokenConfigured
                    ? 'text-[var(--gs-ok,#34d399)]'
                    : 'text-[var(--gs-warn,#fbbf24)]'
                }
              >
                {status.tokenConfigured ? 'GITHUB_TOKEN configurado' : 'GITHUB_TOKEN ausente'}
              </span>
            </p>
          </div>

          <div className="rounded-lg border border-[var(--gs-border,#1f2430)] bg-[var(--gs-surface,#131620)] p-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--gs-muted,#9ca3af)]">
              HEAD remoto
            </p>
            {status.remoteHead ? (
              <>
                <div className="mt-1 flex items-center gap-1.5">
                  <GitCommitHorizontal className="h-4 w-4 shrink-0 text-[var(--gs-muted,#9ca3af)]" />
                  <a
                    href={safeExternalUrl(status.remoteHead.htmlUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-mono text-sm font-medium hover:text-[var(--gs-accent,#d4a24c)]"
                  >
                    {status.remoteHead.shortSha}
                  </a>
                </div>
                <p className="mt-1 truncate text-xs text-[var(--gs-muted,#9ca3af)]" title={status.remoteHead.message}>
                  {status.remoteHead.message || 'Sem mensagem'}
                </p>
              </>
            ) : (
              <p className="mt-1 text-xs text-[var(--gs-danger,#f87171)]">
                {status.connectionError ?? 'Indisponível'}
              </p>
            )}
          </div>

          <div className="rounded-lg border border-[var(--gs-border,#1f2430)] bg-[var(--gs-surface,#131620)] p-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--gs-muted,#9ca3af)]">
              Âncora local
            </p>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-sm font-medium">
                {status.localVersion ? status.localVersion.shortHash : 'Não definida'}
              </span>
              {alignmentState === 'aligned' ? (
                <span className="text-xs font-medium text-[var(--gs-ok,#34d399)]">Alinhado</span>
              ) : alignmentState === 'behind' ? (
                <span className="text-xs font-medium text-[var(--gs-warn,#fbbf24)]">
                  Remoto avançou
                </span>
              ) : null}
            </div>
            <p className="mt-1 truncate text-xs text-[var(--gs-muted,#9ca3af)]">
              {status.localVersion
                ? `${status.localVersion.branch} · ${formatShortDate(status.localVersion.syncedAtIso)}`
                : 'Crie para ativar merge 3-way'}
            </p>
          </div>

          <div className="rounded-lg border border-[var(--gs-border,#1f2430)] bg-[var(--gs-surface,#131620)] p-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--gs-muted,#9ca3af)]">
              Pull Requests abertos
            </p>
            <p className="mt-1 font-mono text-sm font-medium tabular-nums">
              {status.openPullRequests.length}
            </p>
            <div className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-xs text-[var(--gs-muted,#9ca3af)]">
              {status.openPullRequests.length === 0 ? (
                <span>Nenhum PR aberto</span>
              ) : (
                status.openPullRequests.slice(0, 4).map((pr) => (
                  <a
                    key={pr.number}
                    href={safeExternalUrl(pr.htmlUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={`${pr.title} (${pr.authorLogin})`}
                    className="font-mono text-[var(--gs-info,#60a5fa)] hover:underline"
                  >
                    #{pr.number}
                  </a>
                ))
              )}
            </div>
          </div>
        </div>
      ) : null}

      {/* Production read-only banner */}
      {status && !status.availableInThisEnv ? (
        <div className="flex items-start gap-2.5 rounded-lg border border-[var(--gs-warn,#fbbf24)]/40 bg-[var(--gs-warn-bg,rgba(245,158,11,0.14))] px-3.5 py-2.5 text-xs">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--gs-warn,#fbbf24)]" />
          <div>
            <p className="font-medium text-[var(--gs-text,#f1f3f9)]">
              Modo somente leitura em produção ativo
            </p>
            <p className="mt-0.5 text-[var(--gs-muted,#9ca3af)]">
              Publicação, pull, restauração de backups e validações ficam desabilitados em ambiente de produção.
            </p>
          </div>
        </div>
      ) : null}

      {/* Missing token collapsible PAT guide */}
      {status && !status.tokenConfigured ? (
        <div className="rounded-lg border border-[var(--gs-border,#1f2430)] bg-[var(--gs-surface,#131620)]">
          <button
            type="button"
            onClick={() => setShowPatGuide((v) => !v)}
            className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs font-medium text-[var(--gs-text,#f1f3f9)]"
          >
            <span className="flex items-center gap-2">
              <KeyRound className="h-3.5 w-3.5 text-[var(--gs-accent,#d4a24c)]" />
              Como configurar o Fine-grained Personal Access Token
            </span>
            {showPatGuide ? (
              <ChevronDown className="h-3.5 w-3.5 text-[var(--gs-muted,#9ca3af)]" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 text-[var(--gs-muted,#9ca3af)]" />
            )}
          </button>
          {showPatGuide ? (
            <ol className="list-decimal space-y-1 border-t border-[var(--gs-border,#1f2430)] px-8 py-3 text-xs text-[var(--gs-muted,#9ca3af)]">
              <li>Acesse GitHub → Settings → Developer settings → Fine-grained tokens.</li>
              <li>Restrinja o acesso apenas ao repositório <span className="font-mono">{status.repoFullName || 'alvo'}</span>.</li>
              <li>Conceda <span className="font-medium text-[var(--gs-text,#f1f3f9)]">Contents: Read and write</span> e <span className="font-medium text-[var(--gs-text,#f1f3f9)]">Pull requests: Read and write</span>.</li>
              <li>Adicione a variável <span className="font-mono">GITHUB_TOKEN</span> apenas no ambiente do servidor e reinicie.</li>
            </ol>
          ) : null}
        </div>
      ) : null}

      {/* Missing anchor banner */}
      {status && status.connectionOk && !status.localVersion && status.environment === 'development' ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--gs-info,#60a5fa)]/35 bg-[var(--gs-info-bg,rgba(59,130,246,0.14))] px-3.5 py-2.5 text-xs">
          <div className="flex min-w-0 flex-1 items-start gap-2">
            <Anchor className="mt-0.5 h-4 w-4 shrink-0 text-[var(--gs-info,#60a5fa)]" />
            <div>
              <p className="font-medium text-[var(--gs-text,#f1f3f9)]">
                Âncora 3-way (.github-sync-anchor.json) ausente
              </p>
              <p className="mt-0.5 text-[var(--gs-muted,#9ca3af)]">
                Sem ela, o comparador opera em modo 2-way e não distingue edições suas das alterações de outros devs. Se este workspace acabou de ser sincronizado, adote o HEAD atual como base.
              </p>
            </div>
          </div>
          {!confirmingAdopt ? (
            <button
              type="button"
              onClick={() => setConfirmingAdopt(true)}
              className="shrink-0 whitespace-nowrap rounded-md border border-[var(--gs-border,#1f2430)] bg-[var(--gs-surface,#131620)] px-3 py-1.5 text-xs font-medium text-[var(--gs-text,#f1f3f9)] hover:bg-[var(--gs-surface-high,#1a1e2b)]"
            >
              Adotar âncora atual
            </button>
          ) : (
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                disabled={adoptingAnchor}
                onClick={() => setConfirmingAdopt(false)}
                className="rounded border border-[var(--gs-border,#1f2430)] bg-[var(--gs-surface,#131620)] px-2.5 py-1 text-xs"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={adoptingAnchor}
                onClick={() => void handleAdoptAnchor()}
                className="rounded bg-[var(--gs-accent,#d4a24c)] px-2.5 py-1 text-xs font-medium text-[var(--gs-on-accent,#1c1302)] disabled:opacity-50"
              >
                {adoptingAnchor ? 'Salvando...' : 'Confirmar âncora'}
              </button>
            </div>
          )}
        </div>
      ) : null}

      {/* Auto-healed anchor notice */}
      {status && status.anchorSource === 'file' && autoHealedShortHash ? (
        <div className="flex items-start gap-2 rounded-lg border border-[var(--gs-ok,#34d399)]/35 bg-[var(--gs-ok-bg,rgba(16,185,129,0.14))] px-3.5 py-2.5 text-xs">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--gs-ok,#34d399)]" />
          <div>
            <p className="font-medium text-[var(--gs-text,#f1f3f9)]">
              Âncora local (.github-sync-anchor.json) restaurada automaticamente
            </p>
            <p className="mt-0.5 text-[var(--gs-muted,#9ca3af)]">
              O arquivo estava ausente após reinício ou snapshot, mas nenhum commit novo entrou no GitHub. A âncora foi recriada em{' '}
              <span className="font-mono text-[var(--gs-text,#f1f3f9)]">{autoHealedShortHash}</span>{' '}
              com base na última sincronização verificada.
            </p>
          </div>
        </div>
      ) : null}

      {/* Legacy VERSION.json fallback banner */}
      {status &&
      status.connectionOk &&
      status.environment === 'development' &&
      status.anchorSource === 'legacy' &&
      status.remoteHead &&
      status.localVersion ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--gs-warn,#fbbf24)]/40 bg-[var(--gs-warn-bg,rgba(245,158,11,0.14))] px-3.5 py-2.5 text-xs">
          <div className="flex min-w-0 flex-1 items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--gs-warn,#fbbf24)]" />
            <div>
              <p className="font-medium text-[var(--gs-text,#f1f3f9)]">
                Âncora 3-way (.github-sync-anchor.json) ausente — usando VERSION.json legado (
                <span className="font-mono">{status.localVersion.shortHash}</span>)
              </p>
              <p className="mt-0.5 text-[var(--gs-muted,#9ca3af)]">
                {alignmentState === 'behind'
                  ? 'Como o VERSION.json está atrás do HEAD remoto, isso pode gerar falsos conflitos contra commits já mergeados. Se o workspace já estiver alinhado ao remoto, recrie a âncora no commit atual.'
                  : 'Recrie o arquivo dedicado .github-sync-anchor.json para evitar conflitos quando novos commits entrarem no GitHub.'}
              </p>
            </div>
          </div>
          {!confirmingAdopt ? (
            <button
              type="button"
              onClick={() => setConfirmingAdopt(true)}
              className="shrink-0 whitespace-nowrap rounded-md border border-[var(--gs-warn,#fbbf24)]/40 bg-[var(--gs-surface,#131620)] px-3 py-1.5 text-xs font-medium text-[var(--gs-text,#f1f3f9)] hover:bg-[var(--gs-surface-high,#1a1e2b)]"
            >
              Adotar âncora atual
            </button>
          ) : (
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                disabled={adoptingAnchor}
                onClick={() => setConfirmingAdopt(false)}
                className="rounded border border-[var(--gs-border,#1f2430)] bg-[var(--gs-surface,#131620)] px-2.5 py-1 text-xs"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={adoptingAnchor}
                onClick={() => void handleAdoptAnchor()}
                className="rounded bg-[var(--gs-accent,#d4a24c)] px-2.5 py-1 text-xs font-medium text-[var(--gs-on-accent,#1c1302)] disabled:opacity-50"
              >
                {adoptingAnchor ? 'Salvando...' : 'Confirmar âncora'}
              </button>
            </div>
          )}
        </div>
      ) : null}

      {/* Merged PR anchor reminder */}
      {status?.lastPrStatus?.state === 'merged' && status.environment === 'development' ? (
        (() => {
          const mergeSha = status.lastPrStatus.mergeCommitSha?.toLowerCase() ?? '';
          const headSha = status.remoteHead?.sha?.toLowerCase() ?? '';
          const canAlignDirectlyToMerge = Boolean(
            mergeSha &&
              headSha &&
              mergeSha === headSha &&
              effectiveTargetBranch === status.baseBranch,
          );
          return (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--gs-ok,#34d399)]/35 bg-[var(--gs-ok-bg,rgba(16,185,129,0.14))] px-3.5 py-2.5 text-xs">
              <div className="flex min-w-0 flex-1 items-start gap-2">
                <GitPullRequest className="mt-0.5 h-4 w-4 shrink-0 text-[var(--gs-ok,#34d399)]" />
                <div>
                  <p className="font-medium text-[var(--gs-text,#f1f3f9)]">
                    Pull Request #{status.lastPrStatus.number} foi mergeado em {status.baseBranch}
                  </p>
                  <p className="mt-0.5 text-[var(--gs-muted,#9ca3af)]">
                    {canAlignDirectlyToMerge
                      ? 'Nenhum outro commit entrou depois do seu PR. Alinhe a âncora local ao merge para evitar falsos conflitos nas próximas edições.'
                      : 'Compare e faça Pull para alinhar a âncora local ao commit de merge sem divergências antigas.'}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {canAlignDirectlyToMerge ? (
                  !confirmingAdopt ? (
                    <button
                      type="button"
                      onClick={() => setConfirmingAdopt(true)}
                      className="shrink-0 whitespace-nowrap rounded-md border border-[var(--gs-ok,#34d399)]/40 bg-[var(--gs-surface,#131620)] px-3 py-1.5 text-xs font-medium text-[var(--gs-ok,#34d399)] hover:bg-[var(--gs-surface-high,#1a1e2b)]"
                    >
                      Alinhar âncora ao merge
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={adoptingAnchor}
                        onClick={() => setConfirmingAdopt(false)}
                        className="rounded border border-[var(--gs-border,#1f2430)] bg-[var(--gs-surface,#131620)] px-2.5 py-1.5 text-xs"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        disabled={adoptingAnchor}
                        onClick={() => void handleAdoptAnchor()}
                        className="rounded bg-[var(--gs-accent,#d4a24c)] px-2.5 py-1.5 text-xs font-semibold text-[var(--gs-bg,#0c0e14)] disabled:opacity-50"
                      >
                        {adoptingAnchor ? 'Salvando...' : 'Confirmar âncora'}
                      </button>
                    </>
                  )
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    handleDirectionChange('pull');
                    void runDiffComparison({ preserveBanners: true, overrideDirection: 'pull' });
                  }}
                  className="shrink-0 whitespace-nowrap rounded-md border border-[var(--gs-border,#1f2430)] bg-[var(--gs-surface,#131620)] px-3 py-1.5 text-xs font-medium text-[var(--gs-text,#f1f3f9)] hover:bg-[var(--gs-surface-high,#1a1e2b)]"
                >
                  Verificar alinhamento
                </button>
              </div>
            </div>
          );
        })()
      ) : null}

      {/* Result banners */}
      {publishResult ? (
        <div
          role="status"
          className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-[var(--gs-ok,#34d399)]/40 bg-[var(--gs-ok-bg,rgba(16,185,129,0.14))] px-3.5 py-2.5 text-xs"
        >
          <div className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--gs-ok,#34d399)]" />
            <div>
              <p className="font-medium text-[var(--gs-text,#f1f3f9)]">
                {publishResult.mode === 'pr'
                  ? `Pull Request #${publishResult.prNumber} criado com sucesso!`
                  : `Push direto aplicado na branch ${publishResult.branchName}!`}
              </p>
              <p className="mt-0.5 text-[var(--gs-muted,#9ca3af)]">
                <span className="font-mono">{publishResult.shortCommitSha}</span>
                {' · '}
                <span className="font-mono tabular-nums">
                  +{publishResult.counts.added} ~{publishResult.counts.modified} -
                  {publishResult.counts.deleted}
                </span>
                {publishResult.mode === 'pr' && publishResult.anchoredOnBase && publishResult.anchorCommitSha
                  ? ` · Ancorado no commit ${publishResult.anchorCommitSha.slice(0, 7)}`
                  : ''}
                {publishResult.releasedLocks?.length
                  ? ` · ${publishResult.releasedLocks.length} reserva(s) liberada(s)`
                  : ''}
              </p>
            </div>
          </div>
          <a
            href={safeExternalUrl(
              publishResult.mode === 'pr' ? publishResult.prUrl : publishResult.commitUrl,
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap font-medium text-[var(--gs-ok,#34d399)] hover:underline"
          >
            Abrir no GitHub
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      ) : null}

      {pullResult ? (
        <div
          role="status"
          className="space-y-1.5 rounded-lg border border-[var(--gs-ok,#34d399)]/40 bg-[var(--gs-ok-bg,rgba(16,185,129,0.14))] px-3.5 py-2.5 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--gs-ok,#34d399)]" />
              <p className="font-medium text-[var(--gs-text,#f1f3f9)]">
                Workspace atualizado a partir de {pullResult.branch}!
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {pullResult.appliedPaths.length > 0 ? (
                <>
                  <button
                    type="button"
                    onClick={() => handleDownloadPullManifest(pullResult)}
                    className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-[var(--gs-border,#1f2430)] bg-[var(--gs-surface,#131620)] px-2.5 py-1 text-xs font-medium text-[var(--gs-text,#f1f3f9)] hover:bg-[var(--gs-surface-high,#1a1e2b)]"
                  >
                    <Download className="h-3 w-3" />
                    Baixar resumo (.json)
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyPullPaths(pullResult.appliedPaths)}
                    className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-[var(--gs-border,#1f2430)] bg-[var(--gs-surface,#131620)] px-2.5 py-1 text-xs font-medium text-[var(--gs-text,#f1f3f9)] hover:bg-[var(--gs-surface-high,#1a1e2b)]"
                  >
                    <Copy className="h-3 w-3" />
                    {copiedPullPaths ? 'Caminhos copiados!' : 'Copiar caminhos'}
                  </button>
                </>
              ) : null}
              {pullResult.backupId ? (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleQuickUndoPull(pullResult.backupId!)}
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-[var(--gs-border,#1f2430)] bg-[var(--gs-surface,#131620)] px-2.5 py-1 text-xs font-medium text-[var(--gs-text,#f1f3f9)] hover:bg-[var(--gs-surface-high,#1a1e2b)] disabled:opacity-50"
                >
                  <RotateCcw className="h-3 w-3" />
                  Desfazer (restaurar backup)
                </button>
              ) : null}
            </div>
          </div>
          <p className="text-[var(--gs-muted,#9ca3af)]">
            <span className="font-mono">{pullResult.shortCommitSha}</span>
            {' · '}
            <span className="font-mono tabular-nums">
              {pullResult.counts.created} criado(s), {pullResult.counts.updated} atualizado(s)
              {pullResult.counts.merged ? `, ${pullResult.counts.merged} mesclado(s)` : ''}
              {pullResult.counts.deleted ? `, ${pullResult.counts.deleted} removido(s)` : ''}
              {pullResult.counts.skipped ? `, ${pullResult.counts.skipped} ignorado(s)` : ''}
            </span>
          </p>
          {postPullCounters ? (
            <p className="text-[var(--gs-text,#f1f3f9)]">
              <span className="font-mono tabular-nums font-medium">
                {postPullCounters.remotePending}
              </span>{' '}
              alteração(ões) remota(s) pendente(s) para baixar{' · '}
              <span className="font-mono tabular-nums font-medium">
                {postPullCounters.localPending}
              </span>{' '}
              alteração(ões) local(is) aguardando envio (Push/PR).
            </p>
          ) : null}
          {pullResult.requiresInstall ? (
            <p className="text-[var(--gs-warn,#fbbf24)]">
              Dependências alteradas: execute <span className="font-mono">npm install</span> se necessário.
            </p>
          ) : null}
          {pullResult.requiresRestart ? (
            <p className="text-[var(--gs-warn,#fbbf24)]">
              Arquivos de código ou configuração mudaram (HMR desativado): reinicie o servidor de desenvolvimento e faça um hard reload (<span className="font-mono">Ctrl+Shift+R</span> / <span className="font-mono">Cmd+Shift+R</span>).
            </p>
          ) : null}
          {pullResult.hasFirebaseRulesChanges ? (
            <p className="text-[var(--gs-warn,#fbbf24)]">
              Regras do Firebase alteradas: valide os testes de contrato antes de publicar as regras.
            </p>
          ) : null}
          {pullResult.skippedConflicts && pullResult.skippedConflicts.length > 0 ? (
            <p className="text-[var(--gs-warn,#fbbf24)]">
              Conflitos mantidos localmente ({pullResult.skippedConflicts.length}):{' '}
              <span className="font-mono">{pullResult.skippedConflicts.join(', ')}</span>
            </p>
          ) : null}
          {pullResult.anchorState === 'partial' ? (
            <p className="text-[var(--gs-warn,#fbbf24)]">
              Âncora parcial ativa: a base global não foi avançada porque restam divergências ou conflitos pendentes. Os arquivos aplicados foram registrados individualmente até a próxima sincronização completa.
            </p>
          ) : null}
        </div>
      ) : null}

      {revertedAfterPullPaths.length > 0 ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-[var(--gs-danger,#f87171)]/50 bg-[var(--gs-danger-bg,rgba(239,68,68,0.14))] px-3.5 py-2.5 text-xs text-[var(--gs-text,#f1f3f9)]"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--gs-danger,#f87171)]" />
          <div className="space-y-1">
            <p className="font-medium text-[var(--gs-danger,#f87171)]">
              Reversão detectada após o pull ({revertedAfterPullPaths.length} arquivo(s))
            </p>
            <p className="text-[var(--gs-muted,#9ca3af)]">
              O conteúdo em disco voltou a divergir logo após a gravação (comum quando o snapshot da IDE restaura o container). Esses arquivos não foram marcados como sincronizados na âncora local:{' '}
              <span className="font-mono text-[var(--gs-text,#f1f3f9)]">
                {revertedAfterPullPaths.join(', ')}
              </span>
              . Prefira aplicar essas alterações pelo editor da IDE ou pela integração nativa com o GitHub.
            </p>
          </div>
        </div>
      ) : null}

      {rollbackResult ? (
        <div
          role="status"
          className="flex items-start gap-2 rounded-lg border border-[var(--gs-ok,#34d399)]/40 bg-[var(--gs-ok-bg,rgba(16,185,129,0.14))] px-3.5 py-2.5 text-xs"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--gs-ok,#34d399)]" />
          <span>
            Backup <span className="font-mono">{rollbackResult.restoredSnapshotId}</span> restaurado (
            <span className="font-mono tabular-nums">{rollbackResult.restoredFilesCount}</span> restaurado(s),{' '}
            <span className="font-mono tabular-nums">{rollbackResult.removedFilesCount}</span> removido(s)).
          </span>
        </div>
      ) : null}

      {/* Sub-view segmented tabs */}
      <div
        role="tablist"
        aria-label="Seções de sincronização"
        data-gs-tour-id="gs-tour-tabs"
        className="inline-flex rounded-md border border-[var(--gs-border,#1f2430)] bg-[var(--gs-bg,#0c0e14)] p-0.5"
      >
        {(
          [
            { key: 'compare', label: 'Comparar', icon: GitPullRequest },
            { key: 'backups', label: `Backups (${backupsCount})`, icon: History },
            { key: 'locks', label: `Reservas (${locksCount})`, icon: Lock },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subView === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => handleSubViewChange(tab.key)}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded px-3 py-1.5 text-xs font-medium transition-colors duration-150 ${
                active
                  ? 'bg-[var(--gs-surface-high,#1a1e2b)] text-[var(--gs-text,#f1f3f9)]'
                  : 'text-[var(--gs-muted,#9ca3af)] hover:text-[var(--gs-text,#f1f3f9)]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Backups Sub-view */}
      {subView === 'backups' ? (
        <BackupsPanel
          backups={backups}
          loading={backupsLoading}
          error={backupsError}
          canMutate={status?.environment === 'development'}
          apiBaseUrl={apiBaseUrl}
          getAuthHeaders={getAuthHeaders}
          onRefresh={() => void fetchBackups()}
          onRestored={(res) => {
            setRollbackResult(res);
            setDiff(null);
            void fetchBackups();
            void fetchStatus();
          }}
        />
      ) : null}

      {/* Locks Sub-view */}
      {subView === 'locks' ? (
        <LocksPanel
          locks={locks}
          status={locksStatus}
          loading={locksLoading}
          error={locksError}
          currentActorEmail={currentActorEmail}
          canMutate={Boolean(status?.tokenConfigured && status?.availableInThisEnv)}
          apiBaseUrl={apiBaseUrl}
          getAuthHeaders={getAuthHeaders}
          onRefresh={() => void fetchLocks()}
          onLocksUpdated={syncLocksIntoState}
        />
      ) : null}

      {/* Compare Sub-view */}
      {subView === 'compare' ? (
        <div className="space-y-4">
          {diffError ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-[var(--gs-danger,#f87171)]/40 bg-[var(--gs-danger-bg,rgba(239,68,68,0.14))] px-3.5 py-2.5 text-xs text-[var(--gs-danger,#f87171)]"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{diffError}</span>
            </div>
          ) : null}

          {diffLoading ? (
            <div className="space-y-2 rounded-lg border border-[var(--gs-border,#1f2430)] bg-[var(--gs-surface,#131620)] p-4" aria-busy="true">
              <div className="h-5 w-1/3 animate-pulse rounded bg-[var(--gs-surface-high,#1a1e2b)]" />
              <div className="h-9 animate-pulse rounded bg-[var(--gs-surface-high,#1a1e2b)]" />
              <div className="h-9 animate-pulse rounded bg-[var(--gs-surface-high,#1a1e2b)]" />
              <div className="h-9 animate-pulse rounded bg-[var(--gs-surface-high,#1a1e2b)]" />
            </div>
          ) : !diff ? (
            <div className="rounded-lg border border-[var(--gs-border,#1f2430)] bg-[var(--gs-surface,#131620)] px-4 py-10 text-center">
              <p className="text-sm font-medium text-[var(--gs-text,#f1f3f9)]">
                Clique em &ldquo;Comparar com {effectiveTargetBranch}&rdquo; para inspecionar diferenças
              </p>
              <p className="mt-1 text-xs text-[var(--gs-muted,#9ca3af)]">
                Nenhuma alteração é gravada no disco ou enviada ao GitHub sem sua confirmação explícita.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Contextual warnings */}
              {diff.anchorWarning ? (
                <div className="rounded-lg border border-[var(--gs-warn,#fbbf24)]/35 bg-[var(--gs-warn-bg,rgba(245,158,11,0.14))] px-3.5 py-2 text-xs text-[var(--gs-text,#f1f3f9)]">
                  {diff.anchorWarning}
                  {diff.diffMode === '2-way'
                    ? ' Seleção inicial conservadora: exclusões (no envio) e sobrescritas (no pull) não são marcadas automaticamente.'
                    : null}
                </div>
              ) : null}

              {diff.mixedBaseWarning ? (
                <div className="rounded-lg border border-[var(--gs-info,#60a5fa)]/35 bg-[var(--gs-info-bg,rgba(59,130,246,0.14))] px-3.5 py-2 text-xs text-[var(--gs-text,#f1f3f9)]">
                  {diff.mixedBaseWarning}
                </div>
              ) : null}

              {diff.skippedOversized.length > 0 ? (
                <div className="rounded-lg border border-[var(--gs-border,#1f2430)] bg-[var(--gs-surface,#131620)] px-3.5 py-2 text-xs text-[var(--gs-muted,#9ca3af)]">
                  Ignorados por tamanho acima de 4 MiB:{' '}
                  <span className="font-mono text-[var(--gs-text,#f1f3f9)]">
                    {diff.skippedOversized
                      .map((s) => `${s.path} (${formatBytesCompact(s.sizeBytes)})`)
                      .join(', ')}
                  </span>
                </div>
              ) : null}

              {actionableEntries.length === 0 ? (
                <div className="space-y-3">
                  <div className="rounded-lg border border-[var(--gs-ok,#34d399)]/35 bg-[var(--gs-surface,#131620)] px-4 py-10 text-center">
                    <CheckCircle2 className="mx-auto h-6 w-6 text-[var(--gs-ok,#34d399)]" />
                    <p className="mt-2 text-sm font-medium">
                      Workspace totalmente alinhado com {diff.baseBranch}
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--gs-muted,#9ca3af)]">
                      <span className="font-mono tabular-nums">{diff.unchangedCount}</span> arquivo(s) verificado(s) no commit{' '}
                      <span className="font-mono">{diff.baseCommit.shortSha}</span>.
                    </p>
                    {autoAlignedShortHash === diff.baseCommit.shortSha ? (
                      <p className="mt-2 text-xs text-[var(--gs-ok,#34d399)]">
                        Âncora local atualizada automaticamente para{' '}
                        <span className="font-mono">{autoAlignedShortHash}</span>.
                      </p>
                    ) : null}
                  </div>
                  {preservedEnvEntries.length > 0 ? (
                    <div className="rounded-lg border border-[var(--gs-border,#1f2430)] bg-[var(--gs-surface,#131620)] p-3.5">
                      <div className="mb-2 flex items-center gap-2 text-xs font-medium text-[var(--gs-text,#f1f3f9)]">
                        <ShieldCheck className="h-4 w-4 text-[var(--gs-warn,#fbbf24)]" />
                        <span>
                          Arquivos de ambiente preservados ({preservedEnvEntries.length})
                        </span>
                      </div>
                      <div className="divide-y divide-[var(--gs-border,#1f2430)] border-t border-[var(--gs-border,#1f2430)]">
                        {preservedEnvEntries.map((entry) => (
                          <div key={entry.path} className="flex items-center justify-between gap-2 py-2 text-xs">
                            <span className="truncate font-mono text-[var(--gs-text,#f1f3f9)]">{entry.path}</span>
                            <div className="flex shrink-0 items-center gap-2">
                              <span className="font-medium text-[var(--gs-warn,#fbbf24)]">Protegido</span>
                              <button
                                type="button"
                                onClick={() => setInspectPath(entry.path)}
                                aria-label={`Ver diff de ${entry.path}`}
                                className="rounded border border-[var(--gs-border,#1f2430)] p-1 text-[var(--gs-muted,#9ca3af)] hover:bg-[var(--gs-surface-high,#1a1e2b)] hover:text-[var(--gs-text,#f1f3f9)]"
                              >
                                <Eye className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                  {/* Left: file table */}
                  <div className="space-y-3 rounded-lg border border-[var(--gs-border,#1f2430)] bg-[var(--gs-surface,#131620)] p-4 lg:col-span-7">
                    <div
                      data-gs-tour-id="gs-tour-direction"
                      className="flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="inline-flex rounded-md border border-[var(--gs-border,#1f2430)] bg-[var(--gs-bg,#0c0e14)] p-0.5">
                        <button
                          type="button"
                          onClick={() => handleDirectionChange('push')}
                          className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded px-2.5 py-1 text-xs font-medium transition-colors duration-150 ${
                            direction === 'push'
                              ? 'bg-[var(--gs-surface-high,#1a1e2b)] text-[var(--gs-text,#f1f3f9)]'
                              : 'text-[var(--gs-muted,#9ca3af)] hover:text-[var(--gs-text,#f1f3f9)]'
                          }`}
                        >
                          <Send className="h-3 w-3" />
                          Enviar para o GitHub
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDirectionChange('pull')}
                          className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded px-2.5 py-1 text-xs font-medium transition-colors duration-150 ${
                            direction === 'pull'
                              ? 'bg-[var(--gs-surface-high,#1a1e2b)] text-[var(--gs-text,#f1f3f9)]'
                              : 'text-[var(--gs-muted,#9ca3af)] hover:text-[var(--gs-text,#f1f3f9)]'
                          }`}
                        >
                          <Download className="h-3 w-3" />
                          Baixar do GitHub
                        </button>
                      </div>

                      <p className="text-xs text-[var(--gs-muted,#9ca3af)]">
                        <span className="font-mono">{isThreeWay ? '3-way' : '2-way'}</span>
                        {' · '}
                        <span className="font-mono tabular-nums">{selectedCount}</span>/
                        <span className="font-mono tabular-nums">{actionableEntries.length}</span> selecionado(s)
                      </p>
                    </div>

                    {/* Filter bar & search */}
                    <div data-gs-tour-id="gs-tour-filters" className="space-y-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {filterOptions.map((opt) => (
                          <button
                            key={opt.key}
                            type="button"
                            onClick={() => setFilter(opt.key)}
                            className={`whitespace-nowrap rounded border px-2 py-1 text-[11px] font-medium transition-colors duration-150 ${
                              filter === opt.key
                                ? 'border-[var(--gs-accent,#d4a24c)] bg-[var(--gs-surface-high,#1a1e2b)] text-[var(--gs-text,#f1f3f9)]'
                                : 'border-[var(--gs-border,#1f2430)] text-[var(--gs-muted,#9ca3af)] hover:text-[var(--gs-text,#f1f3f9)]'
                            }`}
                          >
                            {opt.label}{' '}
                            <span className="font-mono tabular-nums">{opt.count}</span>
                          </button>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="relative min-w-[200px] flex-1">
                          <Search
                            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--gs-muted,#9ca3af)]"
                            aria-hidden="true"
                          />
                          <input
                            type="search"
                            aria-label="Filtrar arquivos por caminho"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Filtrar por caminho..."
                            className="w-full rounded-md border border-[var(--gs-border,#1f2430)] bg-[var(--gs-bg,#0c0e14)] py-1.5 pl-8 pr-2.5 text-xs text-[var(--gs-text,#f1f3f9)] outline-none focus:border-[var(--gs-accent,#d4a24c)]"
                          />
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={handleSelectVisible}
                            title="Marca todos os arquivos exibidos pelo filtro atual (exceto bloqueados ou reservados por outro dev)"
                            className="whitespace-nowrap rounded border border-[var(--gs-border,#1f2430)] px-2 py-1 text-[11px] text-[var(--gs-text,#f1f3f9)] hover:bg-[var(--gs-surface-high,#1a1e2b)]"
                          >
                            Marcar visíveis
                          </button>
                          <button
                            type="button"
                            onClick={handleClearSelection}
                            className="whitespace-nowrap rounded border border-[var(--gs-border,#1f2430)] px-2 py-1 text-[11px] text-[var(--gs-muted,#9ca3af)] hover:text-[var(--gs-text,#f1f3f9)]"
                          >
                            Limpar seleção
                          </button>
                        </div>
                      </div>
                    </div>

                    {filter === 'policy' && policyLegendItems.length > 0 ? (
                      <div
                        data-gs-tour-id="gs-policy-guide"
                        className="space-y-1.5 rounded-md border border-[var(--gs-border,#1f2430)] bg-[var(--gs-bg,#0c0e14)] px-3 py-2.5 text-[11px]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium text-[var(--gs-text,#f1f3f9)]">
                            Políticas neste filtro ({direction === 'push' ? 'Enviar para o GitHub' : 'Baixar do GitHub'})
                          </span>
                          <span className="text-[var(--gs-muted,#9ca3af)]">
                            Use <strong className="font-medium text-[var(--gs-text,#f1f3f9)]">Diff</strong> para comparar ou <strong className="font-medium text-[var(--gs-text,#f1f3f9)]">Reservar</strong> para travar o arquivo.
                          </span>
                        </div>
                        <ul className="space-y-1 text-[var(--gs-muted,#9ca3af)]">
                          {policyLegendItems.map((item) => (
                            <li key={item.key} className="leading-snug">
                              <span className={`font-medium ${item.tone}`}>{item.label}</span>
                              {' '}
                              <span className="text-[var(--gs-text,#f1f3f9)]/80">· {item.scope}</span>
                              {' — '}
                              <span>{item.description}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {selectedLocalOnlyOverwriteInPullCount > 0 ? (
                      <div className="flex items-start gap-2 rounded-md border border-[var(--gs-warn,#fbbf24)]/40 bg-[var(--gs-warn-bg,rgba(245,158,11,0.14))] px-3 py-2 text-[11px] text-[var(--gs-warn,#fbbf24)]">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          <span className="font-mono tabular-nums">{selectedLocalOnlyOverwriteInPullCount}</span> arquivo(s) <strong>Só local</strong> marcado(s) em <strong>Baixar</strong> — aplicar pode reverter ou remover suas alterações locais.
                        </span>
                      </div>
                    ) : null}

                    {selectedLocalOnlyRestoreInPullCount > 0 ? (
                      <div className="flex items-start gap-2 rounded-md border border-[var(--gs-info,#60a5fa)]/40 bg-[var(--gs-surface-high,#1a1e2b)] px-3 py-2 text-[11px] text-[var(--gs-info,#60a5fa)]">
                        <Download className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          <span className="font-mono tabular-nums">{selectedLocalOnlyRestoreInPullCount}</span> arquivo(s) <strong>ausente(s) aqui</strong> marcado(s) em <strong>Baixar</strong> — aplicar vai restaurá-lo(s) do GitHub.
                        </span>
                      </div>
                    ) : null}

                    {/* Actionable entries list */}
                    <div
                      data-gs-tour-id="gs-tour-file-list"
                      className="max-h-[480px] divide-y divide-[var(--gs-border,#1f2430)] overflow-y-auto border-t border-[var(--gs-border,#1f2430)]"
                    >
                      {visibleEntries.length === 0 ? (
                        <p className="py-8 text-center text-xs text-[var(--gs-muted,#9ca3af)]">
                          Nenhum arquivo corresponde ao filtro atual.
                        </p>
                      ) : (
                        visibleEntries.map((entry) => {
                          const protectedPull = direction === 'pull' && isPullProtectedEntry(entry);
                          const checked = selectedPaths.has(entry.path);
                          const rel = relationLabel(entry, isThreeWay);
                          const foreignLock = isForeignLock(entry, currentActorEmail);
                          const ownLock = Boolean(entry.lock) && !foreignLock;
                          const policyMeta = entry.policy
                            ? policyDirectionMeta(entry.policy.action)
                            : null;
                          const actionHint = describeEntryActionHint(
                            entry,
                            direction,
                            isThreeWay,
                            checked,
                            protectedPull,
                          );

                          return (
                            <div
                              key={entry.path}
                              className="flex min-h-[42px] items-start justify-between gap-2 py-2"
                            >
                              <label
                                className={`flex min-w-0 flex-1 items-start gap-2.5 ${
                                  protectedPull ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={protectedPull}
                                  onChange={() => togglePath(entry)}
                                  className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[var(--gs-accent,#d4a24c)]"
                                />
                                <span className="min-w-0 flex-1">
                                  <span
                                    className="block truncate font-mono text-xs text-[var(--gs-text,#f1f3f9)]"
                                    title={entry.path}
                                  >
                                    {entry.path}
                                  </span>
                                  <span className="mt-0.5 block text-[11px] text-[var(--gs-muted,#9ca3af)]">
                                    <span className={`font-medium ${rel.tone}`}>{rel.text}</span>
                                    {' · '}
                                    <span className="font-mono tabular-nums">
                                      {formatBytesCompact(entry.sizeBytes)}
                                    </span>
                                    {entry.eolOnlyDiff ? (
                                      <>
                                        {' · '}
                                        <span className="font-medium text-[var(--gs-warn,#fbbf24)]">
                                          Somente EOL (CRLF/LF)
                                        </span>
                                      </>
                                    ) : null}
                                    {protectedPull ? (
                                      <>
                                        {' · '}
                                        <span className="font-medium text-[var(--gs-warn,#fbbf24)]">
                                          Protegido
                                        </span>
                                        {' '}
                                        <span className="text-[var(--gs-muted,#9ca3af)]">
                                          · Bloqueado ao baixar
                                        </span>
                                      </>
                                    ) : entry.policy ? (
                                      <>
                                        {' · '}
                                        <span
                                          className={policyMeta?.tone ?? 'text-[var(--gs-info,#60a5fa)]'}
                                          title={entry.policy.reason ?? policyMeta?.summary}
                                        >
                                          {entry.policy.label}
                                        </span>
                                        {policyMeta ? (
                                          <>
                                            {' '}
                                            <span
                                              className="text-[var(--gs-muted,#9ca3af)]"
                                              title={entry.policy.reason ?? policyMeta.summary}
                                            >
                                              · {policyMeta.scope}
                                            </span>
                                          </>
                                        ) : null}
                                      </>
                                    ) : null}
                                    {entry.policy?.envOnlyDiff ? (
                                      <>
                                        {' · '}
                                        <span>Apenas config do ambiente</span>
                                      </>
                                    ) : null}
                                    {entry.autoMergeSummary && entry.relation === 'auto-mergeable' ? (
                                      <>
                                        {' · '}
                                        <span className="font-mono tabular-nums">
                                          {entry.autoMergeSummary.localHunks} local /{' '}
                                          {entry.autoMergeSummary.remoteHunks} remoto
                                        </span>
                                      </>
                                    ) : null}
                                    {direction === 'pull' && entry.remoteAuthor?.handle ? (
                                      <>
                                        {' · '}
                                        <span
                                          className="font-mono text-[var(--gs-text,#f1f3f9)]/80"
                                          title={[
                                            `Último envio por @${entry.remoteAuthor.handle}`,
                                            entry.remoteAuthor.shortSha
                                              ? `(${entry.remoteAuthor.shortSha})`
                                              : '',
                                            entry.remoteAuthor.message ?? '',
                                          ]
                                            .filter(Boolean)
                                            .join(' ')}
                                        >
                                          @{entry.remoteAuthor.handle}
                                        </span>
                                      </>
                                    ) : null}
                                    {entry.lock ? (
                                      <>
                                        {' · '}
                                        <span
                                          className={
                                            foreignLock
                                              ? 'text-[var(--gs-warn,#fbbf24)]'
                                              : 'text-[var(--gs-info,#60a5fa)]'
                                          }
                                        >
                                          {ownLock
                                            ? 'Reservado por você'
                                            : `Reservado por ${entry.lock.owner}`}
                                        </span>
                                      </>
                                    ) : null}
                                  </span>
                                  {entry.prOverlaps && entry.prOverlaps.length > 0 ? (
                                    <span className="mt-0.5 block text-[11px] text-[var(--gs-warn,#fbbf24)]">
                                      Sobreposição:{' '}
                                      {entry.prOverlaps.map((pr, idx) => (
                                        <span key={pr.number}>
                                          {idx > 0 ? ', ' : ''}
                                          <a
                                            href={safeExternalUrl(pr.htmlUrl)}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            onClick={(e) => e.stopPropagation()}
                                            className="font-mono underline"
                                          >
                                            PR #{pr.number}
                                          </a>
                                        </span>
                                      ))}
                                    </span>
                                  ) : null}
                                  {entry.regressionWarning && direction === 'pull' ? (
                                    <span className="mt-0.5 block text-[11px] leading-snug text-[var(--gs-warn,#fbbf24)]">
                                      Alerta de regressão: {entry.regressionWarning}
                                    </span>
                                  ) : null}
                                  {entry.recommendedResolution &&
                                  direction === 'pull' &&
                                  isThreeWay &&
                                  entry.relation === 'conflict' ? (
                                    <span
                                      className={`mt-0.5 block text-[11px] leading-snug ${
                                        entry.recommendedResolution.resolution === 'accept-remote'
                                          ? 'text-[var(--gs-info,#60a5fa)]'
                                          : entry.recommendedResolution.resolution === 'keep-local'
                                            ? 'text-[var(--gs-warn,#fbbf24)]'
                                            : 'text-[var(--gs-muted,#9ca3af)]'
                                      }`}
                                    >
                                      Sugestão:{' '}
                                      {entry.recommendedResolution.resolution === 'accept-remote'
                                        ? 'Aceitar remoto'
                                        : entry.recommendedResolution.resolution === 'keep-local'
                                          ? 'Manter local'
                                          : 'Resolver via PR'}{' '}
                                      · {entry.recommendedResolution.reason}
                                    </span>
                                  ) : null}
                                  {actionHint ? (
                                    <span
                                      className={`mt-0.5 block text-[11px] leading-snug ${
                                        checked &&
                                        isThreeWay &&
                                        ((direction === 'pull' &&
                                          ((entry.relation === 'local-only' && entry.status !== 'deleted') ||
                                            (entry.relation === 'remote-only' && entry.status === 'added'))) ||
                                          (direction === 'push' &&
                                            entry.relation === 'local-only' &&
                                            entry.status === 'deleted'))
                                          ? 'text-[var(--gs-warn,#fbbf24)]'
                                          : checked &&
                                              direction === 'pull' &&
                                              isThreeWay &&
                                              entry.relation === 'local-only' &&
                                              entry.status === 'deleted'
                                            ? 'text-[var(--gs-info,#60a5fa)]'
                                            : 'text-[var(--gs-muted,#9ca3af)]'
                                      }`}
                                    >
                                      {actionHint}
                                    </span>
                                  ) : null}
                                </span>
                              </label>

                              <div className="flex shrink-0 items-center gap-1">
                                {direction === 'pull' && isThreeWay && entry.relation === 'conflict' && checked ? (
                                  <select
                                    aria-label={`Resolução para ${entry.path}`}
                                    value={
                                      conflictResolutions[entry.path] ??
                                      entry.recommendedResolution?.resolution ??
                                      'keep-local'
                                    }
                                    onChange={(e) =>
                                      setConflictResolutions((prev) => ({
                                        ...prev,
                                        [entry.path]: e.target.value as ConflictResolution,
                                      }))
                                    }
                                    className="rounded border border-[var(--gs-border,#1f2430)] bg-[var(--gs-bg,#0c0e14)] px-1.5 py-0.5 text-[11px] text-[var(--gs-text,#f1f3f9)]"
                                  >
                                    <option value="keep-local">Manter local</option>
                                    <option value="accept-remote">Aceitar remoto</option>
                                    <option value="skip-for-pr">Resolver via PR</option>
                                  </select>
                                ) : null}
                                <button
                                  type="button"
                                  onClick={() => setInspectPath(entry.path)}
                                  aria-label={`Ver diff de ${entry.path}`}
                                  title="Ver diff linha a linha"
                                  className="inline-flex items-center gap-1 rounded border border-[var(--gs-border,#1f2430)] px-1.5 py-1 text-[11px] text-[var(--gs-muted,#9ca3af)] transition-colors duration-150 hover:bg-[var(--gs-surface-high,#1a1e2b)] hover:text-[var(--gs-text,#f1f3f9)]"
                                >
                                  <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                  <span className="hidden sm:inline">Diff</span>
                                </button>
                                {status?.tokenConfigured && !foreignLock ? (
                                  <button
                                    type="button"
                                    disabled={togglingLockPath === entry.path}
                                    onClick={() => void handleQuickToggleLock(entry)}
                                    aria-label={
                                      ownLock
                                        ? `Liberar reserva de ${entry.path}`
                                        : `Reservar ${entry.path}`
                                    }
                                    title={ownLock ? 'Liberar sua reserva' : 'Reservar por 2h'}
                                    className="inline-flex items-center gap-1 rounded border border-[var(--gs-border,#1f2430)] px-1.5 py-1 text-[11px] text-[var(--gs-muted,#9ca3af)] transition-colors duration-150 hover:bg-[var(--gs-surface-high,#1a1e2b)] hover:text-[var(--gs-text,#f1f3f9)] disabled:opacity-40"
                                  >
                                    {ownLock ? (
                                      <Unlock className="h-3.5 w-3.5 shrink-0 text-[var(--gs-info,#60a5fa)]" aria-hidden="true" />
                                    ) : (
                                      <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                    )}
                                    <span className="hidden sm:inline">
                                      {ownLock ? 'Liberar' : 'Reservar'}
                                    </span>
                                  </button>
                                ) : null}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>

                    {/* Dedicated preserved environment files section (outside main actionable counters) */}
                    {visiblePreservedEnvEntries.length > 0 ? (
                      <div className="rounded-md border border-[var(--gs-border,#1f2430)] bg-[var(--gs-bg,#0c0e14)] p-3">
                        <div className="flex items-center gap-2 text-xs font-medium text-[var(--gs-text,#f1f3f9)]">
                          <ShieldCheck className="h-3.5 w-3.5 text-[var(--gs-warn,#fbbf24)]" />
                          <span>
                            Arquivos de ambiente preservados ({visiblePreservedEnvEntries.length})
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-[var(--gs-muted,#9ca3af)]">
                          Mantidos separados das pendências comuns para preservar as credenciais deste ambiente.
                        </p>
                        <div className="mt-2 divide-y divide-[var(--gs-border,#1f2430)] border-t border-[var(--gs-border,#1f2430)]">
                          {visiblePreservedEnvEntries.map((entry) => {
                            const protectedPull = direction === 'pull' && isPullProtectedEntry(entry);
                            const checked = selectedPaths.has(entry.path);
                            return (
                              <div key={entry.path} className="flex items-center justify-between gap-2 py-2">
                                <label
                                  className={`flex min-w-0 flex-1 items-start gap-2.5 ${
                                    protectedPull ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    disabled={protectedPull}
                                    onChange={() => togglePath(entry)}
                                    className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[var(--gs-accent,#d4a24c)]"
                                  />
                                  <span className="min-w-0 flex-1">
                                    <span className="block truncate font-mono text-xs text-[var(--gs-text,#f1f3f9)]">
                                      {entry.path}
                                    </span>
                                    <span className="mt-0.5 block text-[11px] text-[var(--gs-muted,#9ca3af)]">
                                      <span className="font-mono tabular-nums">
                                        {formatBytesCompact(entry.sizeBytes)}
                                      </span>
                                      {' · '}
                                      <span className="font-medium text-[var(--gs-warn,#fbbf24)]">
                                        Protegido
                                      </span>
                                    </span>
                                  </span>
                                </label>
                                <button
                                  type="button"
                                  onClick={() => setInspectPath(entry.path)}
                                  aria-label={`Ver diff de ${entry.path}`}
                                  title="Ver diff linha a linha"
                                  className="inline-flex items-center gap-1 rounded border border-[var(--gs-border,#1f2430)] px-1.5 py-1 text-[11px] text-[var(--gs-muted,#9ca3af)] transition-colors duration-150 hover:bg-[var(--gs-surface-high,#1a1e2b)] hover:text-[var(--gs-text,#f1f3f9)]"
                                >
                                  <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                  <span className="hidden sm:inline">Diff</span>
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}
                  </div>

                  {/* Right: action form */}
                  <div
                    data-gs-tour-id="gs-tour-action-form"
                    className="space-y-3 rounded-lg border border-[var(--gs-border,#1f2430)] bg-[var(--gs-surface,#131620)] p-4 lg:col-span-5"
                  >
                    {submitError ? (
                      <div
                        role="alert"
                        className="flex items-start gap-2 rounded-md border border-[var(--gs-danger,#f87171)]/40 bg-[var(--gs-danger-bg,rgba(239,68,68,0.14))] px-3 py-2 text-xs text-[var(--gs-danger,#f87171)]"
                      >
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>{submitError}</span>
                      </div>
                    ) : null}

                    {/* Contextual alerts */}
                    {direction === 'push' && hasChangelogDetected ? (
                      <p className="text-xs text-[var(--gs-info,#60a5fa)]">
                        <span className="font-medium">CHANGELOG.md detectado:</span> mensagem e descrição pré-preenchidas a partir da seção pendente.
                      </p>
                    ) : null}
                    {hasFirebaseSelected ? (
                      <p className="text-xs text-[var(--gs-warn,#fbbf24)]">
                        <span className="font-medium">Regras do Firebase selecionadas:</span> revise as permissões antes de aplicar.
                      </p>
                    ) : null}
                    {hasDepsSelected ? (
                      <p className="text-xs text-[var(--gs-warn,#fbbf24)]">
                        <span className="font-medium">Dependências selecionadas:</span> confira a política de preservação de chaves em <span className="font-mono">package.json</span>.
                      </p>
                    ) : null}

                    {direction === 'push' ? (
                      <form onSubmit={handlePublish} className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="inline-flex rounded-md border border-[var(--gs-border,#1f2430)] bg-[var(--gs-bg,#0c0e14)] p-0.5">
                            <button
                              type="button"
                              onClick={() => setMode('pr')}
                              className={`whitespace-nowrap rounded px-2.5 py-1 text-xs font-medium transition-colors duration-150 ${
                                mode === 'pr'
                                  ? 'bg-[var(--gs-surface-high,#1a1e2b)] text-[var(--gs-text,#f1f3f9)]'
                                  : 'text-[var(--gs-muted,#9ca3af)]'
                              }`}
                            >
                              Pull Request
                            </button>
                            <button
                              type="button"
                              disabled={!status?.directPushAllowed}
                              onClick={() => setMode('direct')}
                              className={`whitespace-nowrap rounded px-2.5 py-1 text-xs font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-40 ${
                                mode === 'direct'
                                  ? 'bg-[var(--gs-surface-high,#1a1e2b)] text-[var(--gs-text,#f1f3f9)]'
                                  : 'text-[var(--gs-muted,#9ca3af)]'
                              }`}
                            >
                              Push direto
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={handleRegenerateSuggestion}
                            className="whitespace-nowrap text-[11px] text-[var(--gs-accent,#d4a24c)] hover:underline"
                          >
                            Resugerir texto
                          </button>
                        </div>

                        {mode === 'pr' && isThreeWay && diff.anchorCommitSha && !diff.mixedBaseWarning ? (
                          <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--gs-muted,#9ca3af)]">
                            <span>
                              {anchorStrategy === 'base'
                                ? `PR ancorado na base ${diff.anchorCommitSha.slice(0, 7)} (detecta conflitos no GitHub)`
                                : `PR baseado no HEAD ${diff.baseCommit.shortSha}`}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setAnchorStrategy((s) => (s === 'base' ? 'head' : 'base'))
                              }
                              className="shrink-0 text-[var(--gs-info,#60a5fa)] hover:underline"
                            >
                              {anchorStrategy === 'base' ? 'Usar HEAD' : 'Usar âncora'}
                            </button>
                          </div>
                        ) : null}

                        <div>
                          <div className="mb-1 flex flex-wrap items-center justify-between gap-1">
                            <label
                              htmlFor="gs-commit-message"
                              className="text-xs font-medium text-[var(--gs-text,#f1f3f9)]"
                            >
                              Mensagem do commit
                            </label>
                            <div className="flex flex-wrap gap-1">
                              {COMMIT_PREFIXES.map((prefix) => (
                                <button
                                  key={prefix}
                                  type="button"
                                  onClick={() => handleApplyPrefix(prefix)}
                                  className="rounded border border-[var(--gs-border,#1f2430)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--gs-muted,#9ca3af)] hover:text-[var(--gs-text,#f1f3f9)]"
                                >
                                  {prefix}
                                </button>
                              ))}
                            </div>
                          </div>
                          <input
                            id="gs-commit-message"
                            type="text"
                            maxLength={160}
                            value={commitMessage}
                            onChange={(e) => {
                              setCommitMessage(e.target.value);
                              if (!prTitleManuallyEdited) setPrTitle(e.target.value);
                            }}
                            className="w-full rounded-md border border-[var(--gs-border,#1f2430)] bg-[var(--gs-bg,#0c0e14)] px-2.5 py-1.5 text-xs text-[var(--gs-text,#f1f3f9)] outline-none focus:border-[var(--gs-accent,#d4a24c)]"
                          />
                        </div>

                        {mode === 'pr' ? (
                          <>
                            <div>
                              <label
                                htmlFor="gs-pr-title"
                                className="mb-1 block text-xs font-medium text-[var(--gs-text,#f1f3f9)]"
                              >
                                Título do Pull Request
                              </label>
                              <input
                                id="gs-pr-title"
                                type="text"
                                maxLength={160}
                                value={prTitle}
                                onChange={(e) => {
                                  setPrTitle(e.target.value);
                                  setPrTitleManuallyEdited(true);
                                }}
                                className="w-full rounded-md border border-[var(--gs-border,#1f2430)] bg-[var(--gs-bg,#0c0e14)] px-2.5 py-1.5 text-xs text-[var(--gs-text,#f1f3f9)] outline-none focus:border-[var(--gs-accent,#d4a24c)]"
                              />
                            </div>
                            <div>
                              <label
                                htmlFor="gs-branch-name"
                                className="mb-1 block text-xs font-medium text-[var(--gs-text,#f1f3f9)]"
                              >
                                Nome da nova branch
                              </label>
                              <input
                                id="gs-branch-name"
                                type="text"
                                maxLength={80}
                                value={branchName}
                                onChange={(e) => setBranchName(e.target.value)}
                                className="w-full rounded-md border border-[var(--gs-border,#1f2430)] bg-[var(--gs-bg,#0c0e14)] px-2.5 py-1.5 font-mono text-xs text-[var(--gs-text,#f1f3f9)] outline-none focus:border-[var(--gs-accent,#d4a24c)]"
                              />
                            </div>
                          </>
                        ) : null}

                        <div>
                          <label
                            htmlFor="gs-pr-description"
                            className="mb-1 block text-xs font-medium text-[var(--gs-text,#f1f3f9)]"
                          >
                            Descrição adicional
                          </label>
                          <textarea
                            id="gs-pr-description"
                            rows={4}
                            maxLength={4000}
                            value={prDescription}
                            onChange={(e) => setPrDescription(e.target.value)}
                            className="w-full rounded-md border border-[var(--gs-border,#1f2430)] bg-[var(--gs-bg,#0c0e14)] px-2.5 py-1.5 font-mono text-xs text-[var(--gs-text,#f1f3f9)] outline-none focus:border-[var(--gs-accent,#d4a24c)]"
                          />
                        </div>

                        {status?.environment === 'development' &&
                        status.validationChecks &&
                        status.validationChecks.length > 0 ? (
                          <ValidationStrip
                            checks={status.validationChecks}
                            workspaceFingerprint={diff.workspaceFingerprint}
                            requireBeforePublish={Boolean(status.requireValidationBeforePublish)}
                            apiBaseUrl={apiBaseUrl}
                            getAuthHeaders={getAuthHeaders}
                            resultsById={validationResults}
                            onResultsUpdate={(results) =>
                              setValidationResults((prev) => {
                                const next = { ...prev };
                                for (const r of results) next[r.id] = r;
                                return next;
                              })
                            }
                          />
                        ) : null}

                        {selectedForeignLocks.length > 0 ? (
                          <label className="flex items-start gap-2 rounded-md border border-[var(--gs-warn,#fbbf24)]/40 bg-[var(--gs-warn-bg,rgba(245,158,11,0.14))] p-2.5 text-xs">
                            <input
                              type="checkbox"
                              checked={ignoreForeignLocks}
                              onChange={(e) => setIgnoreForeignLocks(e.target.checked)}
                              className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[var(--gs-accent,#d4a24c)]"
                            />
                            <span>
                              {selectedForeignLocks.length} arquivo(s) selecionado(s) estão reservados por outro dev. Confirmo que desejo ignorar essas reservas nesta publicação.
                            </span>
                          </label>
                        ) : null}

                        {selectedOwnLocks.length > 0 ? (
                          <label className="flex items-center gap-2 text-xs text-[var(--gs-muted,#9ca3af)]">
                            <input
                              type="checkbox"
                              checked={releaseOwnLocks}
                              onChange={(e) => setReleaseOwnLocks(e.target.checked)}
                              className="h-3.5 w-3.5 accent-[var(--gs-accent,#d4a24c)]"
                            />
                            <span>
                              Liberar minhas {selectedOwnLocks.length} reserva(s) após publicar
                            </span>
                          </label>
                        ) : null}

                        {mode === 'direct' ? (
                          <label className="flex items-start gap-2 rounded-md border border-[var(--gs-danger,#f87171)]/40 bg-[var(--gs-danger-bg,rgba(239,68,68,0.14))] p-2.5 text-xs">
                            <input
                              type="checkbox"
                              checked={confirmDirectPush}
                              onChange={(e) => setConfirmDirectPush(e.target.checked)}
                              className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[var(--gs-danger,#f87171)]"
                            />
                            <span>
                              Confirmo que revisei os {selectedCount} arquivo(s) e desejo aplicar push direto na branch{' '}
                              <span className="font-mono">{diff.baseBranch}</span>.
                            </span>
                          </label>
                        ) : null}

                        <button
                          type="submit"
                          disabled={!canPublish}
                          className={`inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-md px-3.5 py-2 text-xs font-semibold transition-opacity duration-150 disabled:cursor-not-allowed disabled:opacity-45 ${
                            mode === 'direct'
                              ? 'bg-[var(--gs-danger,#f87171)] text-white'
                              : 'bg-[var(--gs-accent,#d4a24c)] text-[var(--gs-on-accent,#1c1302)]'
                          }`}
                        >
                          {submitting
                            ? 'Enviando...'
                            : mode === 'pr'
                              ? `Criar Pull Request (${selectedCount} arquivo(s))`
                              : `Executar Push Direto (${selectedCount} arquivo(s))`}
                        </button>
                      </form>
                    ) : (
                      <form onSubmit={handlePull} className="space-y-3">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--gs-muted,#9ca3af)]">
                          Resumo do pull ({diff.baseBranch})
                        </h3>
                        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 border-y border-[var(--gs-border,#1f2430)] py-3 text-xs sm:grid-cols-3">
                          <div>
                            <dt className="text-[var(--gs-muted,#9ca3af)]">Criar</dt>
                            <dd className="font-mono text-sm font-medium text-[var(--gs-ok,#34d399)] tabular-nums">
                              {pullCounters.create}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[var(--gs-muted,#9ca3af)]">Atualizar</dt>
                            <dd className="font-mono text-sm font-medium text-[var(--gs-warn,#fbbf24)] tabular-nums">
                              {pullCounters.update}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[var(--gs-muted,#9ca3af)]">Mesclar</dt>
                            <dd className="font-mono text-sm font-medium text-[var(--gs-info,#60a5fa)] tabular-nums">
                              {pullCounters.merge}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[var(--gs-muted,#9ca3af)]">Ignorar conflito</dt>
                            <dd className="font-mono text-sm font-medium tabular-nums">
                              {pullCounters.skipConflict}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[var(--gs-muted,#9ca3af)]">Apagar local</dt>
                            <dd className="font-mono text-sm font-medium text-[var(--gs-danger,#f87171)] tabular-nums">
                              {pullCounters.deleteLocal}
                            </dd>
                          </div>
                        </dl>

                        {!status?.localVersion ? (
                          <label className="flex items-center gap-2 text-xs text-[var(--gs-muted,#9ca3af)]">
                            <input
                              type="checkbox"
                              checked={initializeAnchor}
                              onChange={(e) => setInitializeAnchor(e.target.checked)}
                              className="h-3.5 w-3.5 accent-[var(--gs-accent,#d4a24c)]"
                            />
                            <span>
                              Inicializar âncora <span className="font-mono">.github-sync-anchor.json</span> após baixar
                            </span>
                          </label>
                        ) : null}

                        {status?.environment === 'development' ? (
                          <div className="space-y-2 rounded-md border border-[var(--gs-warn,#fbbf24)]/35 bg-[var(--gs-warn-bg,rgba(245,158,11,0.14))] p-2.5 text-[11px] text-[var(--gs-text,#f1f3f9)]">
                            <div>
                              <p className="font-medium text-[var(--gs-warn,#fbbf24)]">
                                Container de desenvolvimento (preferir Pull via chat)
                              </p>
                              <p className="mt-0.5 text-[var(--gs-muted,#9ca3af)]">
                                Baixar direto pela API pode ser revertido pelo snapshot do AI Studio na próxima mensagem. Copie o prompt econômico abaixo e cole no chat para gravar de forma permanente.
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleCopyAgentPrompt()}
                              className="inline-flex items-center gap-1.5 rounded border border-[var(--gs-warn,#fbbf24)]/50 bg-[var(--gs-surface,#131620)] px-2.5 py-1 text-[11px] font-medium text-[var(--gs-text,#f1f3f9)] hover:border-[var(--gs-warn,#fbbf24)]"
                            >
                              {copiedAgentPrompt ? (
                                <CheckCircle2 className="h-3 w-3 text-[var(--gs-ok,#34d399)]" aria-hidden="true" />
                              ) : (
                                <Copy className="h-3 w-3 text-[var(--gs-warn,#fbbf24)]" aria-hidden="true" />
                              )}
                              {copiedAgentPrompt ? 'Prompt copiado!' : `${agentPromptInfo.label} (recomendado)`}
                            </button>
                          </div>
                        ) : null}

                        <label className="flex items-start gap-2 rounded-md border border-[var(--gs-border,#1f2430)] bg-[var(--gs-bg,#0c0e14)] p-2.5 text-xs">
                          <input
                            type="checkbox"
                            checked={confirmPull}
                            onChange={(e) => setConfirmPull(e.target.checked)}
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[var(--gs-accent,#d4a24c)]"
                          />
                          <span>
                            Confirmo que revisei os {selectedCount} arquivo(s) selecionados. Um backup automático será criado em <span className="font-mono">.sync-backups/</span> antes de gravar no disco.
                          </span>
                        </label>

                        <button
                          type="submit"
                          disabled={!canPull}
                          className="inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-md bg-[var(--gs-accent,#d4a24c)] px-3.5 py-2 text-xs font-semibold text-[var(--gs-on-accent,#1c1302)] transition-opacity duration-150 disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          {submitting
                            ? 'Aplicando...'
                            : `Baixar para o Workspace (${selectedCount} arquivo(s))`}
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      ) : null}

      <FileDiffModal
        open={Boolean(inspectPath)}
        filePath={inspectPath}
        branch={diff?.baseBranch ?? effectiveTargetBranch}
        apiBaseUrl={apiBaseUrl}
        getAuthHeaders={getAuthHeaders}
        onClose={() => setInspectPath(null)}
      />

      <GitHubSyncTour
        isOpen={tourOpen}
        steps={tourSteps}
        paused={Boolean(inspectPath) || (statusLoading && !status)}
        onComplete={handleCloseTour}
        onSkip={handleCloseTour}
      />
    </div>
  );
}
