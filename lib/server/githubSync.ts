import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { generateGitHubSyncSuggestion } from '@/lib/githubSyncSuggestion';
import type {
  GitHubCommitSummary,
  GitHubDiffEntry,
  GitHubDiffFileStatus,
  GitHubOpenPrSummary,
  GitHubPublishCounts,
  GitHubPublishRequest,
  GitHubPublishResponse,
  GitHubPullCounts,
  GitHubPullRequest,
  GitHubPullResponse,
  GitHubSyncDiffResponse,
  GitHubSyncStatusResponse,
  LocalVersionAnchor,
} from '@/lib/githubSyncTypes';

if (typeof window !== 'undefined') {
  throw new Error('lib/server/githubSync.ts cannot be imported in client code.');
}

export const GITHUB_SYNC_MAX_FILE_BYTES = 4 * 1024 * 1024; // 4 MiB
export const GITHUB_SYNC_MAX_PUBLISH_FILES = 250;
export const GITHUB_SYNC_MAX_PAYLOAD_BYTES = 64 * 1024; // 64 KiB
export const GITHUB_SYNC_BLOB_CONCURRENCY = 5;
export const GITHUB_API_TIMEOUT_MS = 15000;

export const GITHUB_SYNC_IGNORED_RULES_SUMMARY = [
  '.env e .env.* (mantendo .env.example)',
  '.git, .next, .next-dev, out, node_modules, dist, build, coverage, .turbo, .cache, .firebase',
  '.DS_Store, *.log (incl. firebase-debug.log / firestore-debug.log), DRAFT_firestore.rules, tsconfig.tsbuildinfo',
  'Chaves privadas e service accounts (*firebase-adminsdk*.json, *service-account*.json, *.pem, *.key)',
  'Pastas internas de ambiente (.aistudio, public/assets/aistudio) e arquivos acima de 4 MiB',
  'Observação: preserve sempre firebase-applet-config.json em atualizações vindas do GitHub (ou exclua-o se optar por mantê-lo fora do repositório)',
];

const IGNORED_DIRECTORY_SEGMENTS = new Set([
  '.git',
  '.next',
  '.next-dev',
  'out',
  'node_modules',
  'dist',
  'build',
  'coverage',
  '.turbo',
  '.cache',
  '.firebase',
  '.aistudio',
]);

const IGNORED_EXACT_PREFIXES = ['public/assets/aistudio/'];

const IGNORED_EXACT_FILES = new Set([
  '.ds_store',
  'draft_firestore.rules',
  'tsconfig.tsbuildinfo',
]);

const PULL_PROTECTED_EXACT_FILES = new Set([
  'firebase-applet-config.json',
  'firebase_applet_config.xml',
  'version.json',
]);

const REPO_NAME_REGEX = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

export class GitHubSyncHttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'GitHubSyncHttpError';
    this.status = status;
  }
}

export interface GitHubSyncRuntimeConfig {
  environment: 'development' | 'production';
  availableInThisEnv: boolean;
  directPushAllowed: boolean;
  repoFullName: string;
  owner: string;
  repo: string;
  baseBranch: string;
  token: string;
  tokenConfigured: boolean;
  configError: string | null;
}

export function isValidGitBranchName(branch: string): boolean {
  const trimmed = branch.trim();
  if (trimmed.length < 1 || trimmed.length > 100) return false;
  if (trimmed.startsWith('/') || trimmed.endsWith('/') || trimmed.endsWith('.')) {
    return false;
  }
  if (trimmed.startsWith('-')) return false;
  if (trimmed.includes('..') || trimmed.includes('@{') || trimmed.includes('//')) {
    return false;
  }
  if (trimmed.endsWith('.lock')) return false;
  if (/[\s\x00-\x1f\x7f~^:?*[\\]/.test(trimmed)) return false;
  return trimmed
    .split('/')
    .every((seg) => seg.length > 0 && seg !== '.' && !seg.endsWith('.lock'));
}

export function parseGitHubRepoFullName(
  rawRepo: string | undefined,
): { owner: string; repo: string; fullName: string } | null {
  const trimmed = (rawRepo ?? '').trim();
  if (!trimmed || !REPO_NAME_REGEX.test(trimmed)) return null;
  const [owner, repo] = trimmed.split('/');
  if (
    !owner ||
    !repo ||
    owner === '.' ||
    owner === '..' ||
    repo === '.' ||
    repo === '..'
  ) {
    return null;
  }
  return { owner, repo, fullName: `${owner}/${repo}` };
}

export function getGitHubSyncRuntimeConfig(
  env: Record<string, string | undefined> = process.env,
): GitHubSyncRuntimeConfig {
  const environment =
    env.NODE_ENV === 'production' ? 'production' : 'development';
  const availableInThisEnv =
    environment !== 'production' || env.GITHUB_SYNC_ALLOW_IN_PROD === 'true';
  const directPushAllowed =
    availableInThisEnv && env.GITHUB_SYNC_ALLOW_DIRECT_PUSH === 'true';

  const parsedRepo = parseGitHubRepoFullName(env.GITHUB_REPO);
  const rawBaseBranch = (env.GITHUB_BASE_BRANCH ?? 'main').trim() || 'main';
  const validBranch = isValidGitBranchName(rawBaseBranch);
  const token = (env.GITHUB_TOKEN ?? '').trim();

  let configError: string | null = null;
  if (!parsedRepo) {
    configError =
      'Variável de ambiente GITHUB_REPO ausente ou inválida (esperado: "dono/repositorio").';
  } else if (!validBranch) {
    configError = `Variável GITHUB_BASE_BRANCH inválida: "${rawBaseBranch}".`;
  }

  return {
    environment,
    availableInThisEnv,
    directPushAllowed,
    repoFullName: parsedRepo?.fullName ?? (env.GITHUB_REPO ?? '').trim(),
    owner: parsedRepo?.owner ?? '',
    repo: parsedRepo?.repo ?? '',
    baseBranch: validBranch ? rawBaseBranch : 'main',
    token,
    tokenConfigured: token.length > 0,
    configError,
  };
}

export function computeGitBlobSha1(content: Buffer): string {
  return crypto
    .createHash('sha1')
    .update(`blob ${content.length}\0`)
    .update(content)
    .digest('hex');
}

export function isSafeRelativeRepoPath(
  relPath: string,
  rootDir: string = process.cwd(),
): boolean {
  if (!relPath || typeof relPath !== 'string') return false;
  if (relPath.includes('\0') || relPath.includes('\\')) return false;
  if (relPath.startsWith('/') || /^[A-Za-z]:/.test(relPath)) return false;

  const segments = relPath.split('/');
  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..') return false;
  }

  const resolvedRoot = path.resolve(rootDir);
  const resolvedTarget = path.resolve(resolvedRoot, relPath);
  return resolvedTarget.startsWith(`${resolvedRoot}${path.sep}`);
}

export function isIgnoredRepoPath(relPath: string): boolean {
  const normalized = relPath.replace(/\\/g, '/').replace(/^\.\//, '');
  const lower = normalized.toLowerCase();

  for (const prefix of IGNORED_EXACT_PREFIXES) {
    if (lower.startsWith(prefix)) return true;
  }

  const segments = normalized.split('/');
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    const segLower = seg.toLowerCase();

    if (IGNORED_DIRECTORY_SEGMENTS.has(segLower)) {
      return true;
    }

    // Filename checks on leaf or any component
    if (IGNORED_EXACT_FILES.has(segLower)) {
      return true;
    }
    if (segLower.endsWith('.log')) {
      return true;
    }
    if (
      (segLower === '.env' || segLower.startsWith('.env.')) &&
      segLower !== '.env.example'
    ) {
      return true;
    }
    if (
      segLower.endsWith('.pem') ||
      segLower.endsWith('.key') ||
      (segLower.endsWith('.json') &&
        (segLower.includes('firebase-adminsdk') ||
          segLower.includes('service-account')))
    ) {
      return true;
    }
  }

  return false;
}

export function isPullProtectedRepoPath(relPath: string): boolean {
  const normalized = relPath
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .toLowerCase();
  return PULL_PROTECTED_EXACT_FILES.has(normalized);
}

export interface LocalScannedFile {
  path: string;
  sizeBytes: number;
  sha1: string;
}

export interface LocalWorkspaceScanResult {
  files: Map<string, LocalScannedFile>;
  skippedOversized: Array<{ path: string; sizeBytes: number }>;
}

export async function scanLocalWorkspace(
  rootDir: string = process.cwd(),
): Promise<LocalWorkspaceScanResult> {
  const files = new Map<string, LocalScannedFile>();
  const skippedOversized: Array<{ path: string; sizeBytes: number }> = [];
  const resolvedRoot = path.resolve(rootDir);

  async function walk(currentAbs: string, currentRel: string): Promise<void> {
    const entries = await fs.readdir(currentAbs, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const relPath = currentRel ? `${currentRel}/${entry.name}` : entry.name;
      if (!isSafeRelativeRepoPath(relPath, resolvedRoot)) continue;

      if (entry.isDirectory()) {
        if (isIgnoredRepoPath(`${relPath}/placeholder`)) continue;
        await walk(path.join(currentAbs, entry.name), relPath);
        continue;
      }

      if (!entry.isFile()) continue;
      if (isIgnoredRepoPath(relPath)) continue;

      const absFile = path.join(currentAbs, entry.name);
      const stat = await fs.stat(absFile);
      if (stat.size > GITHUB_SYNC_MAX_FILE_BYTES) {
        skippedOversized.push({ path: relPath, sizeBytes: stat.size });
        continue;
      }

      const buf = await fs.readFile(absFile);
      const sha1 = computeGitBlobSha1(buf);
      files.set(relPath, {
        path: relPath,
        sizeBytes: buf.length,
        sha1,
      });
    }
  }

  await walk(resolvedRoot, '');
  skippedOversized.sort((a, b) => a.path.localeCompare(b.path));
  return { files, skippedOversized };
}

export async function readLocalVersionAnchor(
  rootDir: string = process.cwd(),
): Promise<LocalVersionAnchor | null> {
  try {
    const versionPath = path.join(path.resolve(rootDir), 'VERSION.json');
    const raw = await fs.readFile(versionPath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<LocalVersionAnchor>;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof parsed.commitHash !== 'string' ||
      !/^[a-f0-9]{7,40}$/i.test(parsed.commitHash)
    ) {
      return null;
    }
    return {
      repository: String(parsed.repository ?? ''),
      branch: String(parsed.branch ?? 'main'),
      commitHash: parsed.commitHash,
      shortHash: String(parsed.shortHash ?? parsed.commitHash.slice(0, 7)),
      commitDateIso: String(parsed.commitDateIso ?? ''),
      commitMessage: String(parsed.commitMessage ?? ''),
      syncedAtIso: String(parsed.syncedAtIso ?? ''),
      syncSource: String(parsed.syncSource ?? 'github_pull'),
    };
  } catch {
    return null;
  }
}

export async function githubApiRequest<T>(
  apiPath: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH';
    token?: string;
    body?: unknown;
    fetchImpl?: typeof fetch;
  } = {},
): Promise<T> {
  const method = options.method ?? 'GET';
  const fetchImpl = options.fetchImpl ?? fetch;
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'TibiaHuntLab-GitHubSync/1.0',
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  let res: Response;
  try {
    res = await fetchImpl(`https://api.github.com${apiPath}`, {
      method,
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: AbortSignal.timeout(GITHUB_API_TIMEOUT_MS),
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') {
      throw new GitHubSyncHttpError(
        504,
        'Tempo limite (15s) atingido ao comunicar com a API do GitHub.',
      );
    }
    throw new GitHubSyncHttpError(
      502,
      'Falha de rede ao conectar na API do GitHub.',
    );
  }

  if (res.ok) {
    return (await res.json()) as T;
  }

  let ghMessage = '';
  try {
    const errPayload = (await res.json()) as { message?: string };
    ghMessage = errPayload.message ?? '';
  } catch {
    ghMessage = '';
  }
  const lowerMsg = ghMessage.toLowerCase();

  if (res.status === 401) {
    throw new GitHubSyncHttpError(
      401,
      'GITHUB_TOKEN inválido ou expirado. Gere um novo Fine-grained PAT nas variáveis do servidor.',
    );
  }
  if (res.status === 403) {
    const rateRemaining = res.headers.get('x-ratelimit-remaining');
    if (rateRemaining === '0' || lowerMsg.includes('rate limit')) {
      throw new GitHubSyncHttpError(
        403,
        'Limite de requisições (rate limit) da API do GitHub atingido. Aguarde alguns minutos ou configure um GITHUB_TOKEN.',
      );
    }
    if (lowerMsg.includes('protected') || lowerMsg.includes('pull request')) {
      throw new GitHubSyncHttpError(
        403,
        'A branch base está protegida no GitHub e bloqueou push direto. Use o modo Pull Request.',
      );
    }
    throw new GitHubSyncHttpError(
      403,
      `Permissão insuficiente no GitHub (${ghMessage || 'verifique Contents e Pull requests no PAT'}).`,
    );
  }
  if (res.status === 404) {
    throw new GitHubSyncHttpError(
      404,
      'Repositório ou branch não encontrado no GitHub (repositórios privados exigem GITHUB_TOKEN configurado).',
    );
  }
  if (res.status === 409) {
    throw new GitHubSyncHttpError(
      409,
      'Conflito no repositório remoto: há commits mais recentes na branch base. Refaça a comparação antes de enviar.',
    );
  }
  if (res.status === 422) {
    if (
      lowerMsg.includes('protected') ||
      lowerMsg.includes('required status') ||
      lowerMsg.includes('pull request')
    ) {
      throw new GitHubSyncHttpError(
        422,
        'Push recusado por regra de proteção da branch base no GitHub. Utilize o modo "Nova branch + Pull Request".',
      );
    }
    if (lowerMsg.includes('not a fast forward') || lowerMsg.includes('fast forward')) {
      throw new GitHubSyncHttpError(
        422,
        'Push direto recusado (non-fast-forward). Refaça a comparação ou utilize o modo Pull Request.',
      );
    }
    if (lowerMsg.includes('reference already exists')) {
      throw new GitHubSyncHttpError(
        422,
        'Já existe uma branch com este nome no repositório remoto. Escolha outro nome de branch.',
      );
    }
    throw new GitHubSyncHttpError(
      422,
      `Operação recusada pelo GitHub: ${ghMessage || 'dados inválidos'}.`,
    );
  }

  throw new GitHubSyncHttpError(
    res.status >= 500 ? 502 : res.status,
    `Erro na API do GitHub (HTTP ${res.status})${ghMessage ? `: ${ghMessage}` : '.'}`,
  );
}

interface GitHubBranchApiResponse {
  commit: {
    sha: string;
    html_url?: string;
    commit: {
      message: string;
      tree: { sha: string };
      author?: { name?: string; date?: string };
      committer?: { date?: string };
    };
  };
}

interface GitHubTreeApiResponse {
  sha: string;
  truncated: boolean;
  tree: Array<{
    path: string;
    mode: string;
    type: 'blob' | 'tree' | 'commit';
    sha: string;
    size?: number;
  }>;
}

interface GitHubPullListApiItem {
  number: number;
  title: string;
  state: string;
  html_url: string;
  created_at: string;
  user?: { login?: string };
  head?: { ref?: string };
  base?: { ref?: string };
}

interface RemoteHeadInfo {
  commit: GitHubCommitSummary;
  treeSha: string;
}

async function fetchRemoteBaseHead(
  config: GitHubSyncRuntimeConfig,
  fetchImpl: typeof fetch,
  branch: string = config.baseBranch,
): Promise<RemoteHeadInfo> {
  const data = await githubApiRequest<GitHubBranchApiResponse>(
    `/repos/${config.owner}/${config.repo}/branches/${encodeURIComponent(
      branch,
    )}`,
    {
      method: 'GET',
      token: config.token || undefined,
      fetchImpl,
    },
  );
  const sha = data.commit.sha;
  return {
    treeSha: data.commit.commit.tree.sha,
    commit: {
      sha,
      shortSha: sha.slice(0, 7),
      message: (data.commit.commit.message ?? '').split('\n')[0],
      authorName: data.commit.commit.author?.name ?? 'GitHub',
      dateIso:
        data.commit.commit.author?.date ??
        data.commit.commit.committer?.date ??
        '',
      htmlUrl:
        data.commit.html_url ??
        `https://github.com/${config.repoFullName}/commit/${sha}`,
    },
  };
}

async function fetchOpenPullRequests(
  config: GitHubSyncRuntimeConfig,
  fetchImpl: typeof fetch,
): Promise<GitHubOpenPrSummary[]> {
  const list = await githubApiRequest<GitHubPullListApiItem[]>(
    `/repos/${config.owner}/${config.repo}/pulls?state=open&base=${encodeURIComponent(
      config.baseBranch,
    )}&per_page=10`,
    {
      method: 'GET',
      token: config.token || undefined,
      fetchImpl,
    },
  );
  return (Array.isArray(list) ? list : []).slice(0, 10).map((pr) => ({
    number: pr.number,
    title: pr.title,
    state: pr.state,
    headRef: pr.head?.ref ?? '',
    baseRef: pr.base?.ref ?? config.baseBranch,
    htmlUrl: pr.html_url,
    authorLogin: pr.user?.login ?? '',
    createdAtIso: pr.created_at ?? '',
  }));
}

export async function getGitHubSyncStatus(options: {
  rootDir?: string;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
} = {}): Promise<GitHubSyncStatusResponse> {
  const rootDir = options.rootDir ?? process.cwd();
  const fetchImpl = options.fetchImpl ?? fetch;
  const config = getGitHubSyncRuntimeConfig(options.env);
  const localVersion = await readLocalVersionAnchor(rootDir);

  if (config.configError) {
    return {
      ok: true,
      environment: config.environment,
      availableInThisEnv: config.availableInThisEnv,
      directPushAllowed: config.directPushAllowed,
      repoFullName: config.repoFullName,
      baseBranch: config.baseBranch,
      tokenConfigured: config.tokenConfigured,
      connectionOk: false,
      connectionError: config.configError,
      remoteHead: null,
      localVersion,
      openPullRequests: [],
      ignoredRulesSummary: GITHUB_SYNC_IGNORED_RULES_SUMMARY,
      configError: config.configError,
    };
  }

  let remoteHead: GitHubCommitSummary | null = null;
  let openPullRequests: GitHubOpenPrSummary[] = [];
  let connectionOk = false;
  let connectionError: string | null = null;

  try {
    const [headInfo, prs] = await Promise.all([
      fetchRemoteBaseHead(config, fetchImpl),
      fetchOpenPullRequests(config, fetchImpl),
    ]);
    remoteHead = headInfo.commit;
    openPullRequests = prs;
    connectionOk = true;
  } catch (error) {
    connectionError =
      error instanceof Error
        ? error.message
        : 'Não foi possível consultar o repositório remoto.';
  }

  return {
    ok: true,
    environment: config.environment,
    availableInThisEnv: config.availableInThisEnv,
    directPushAllowed: config.directPushAllowed,
    repoFullName: config.repoFullName,
    baseBranch: config.baseBranch,
    tokenConfigured: config.tokenConfigured,
    connectionOk,
    connectionError,
    remoteHead,
    localVersion,
    openPullRequests,
    ignoredRulesSummary: GITHUB_SYNC_IGNORED_RULES_SUMMARY,
    configError: null,
  };
}

interface InternalDiffComputation {
  config: GitHubSyncRuntimeConfig;
  baseCommit: GitHubCommitSummary;
  baseTreeSha: string;
  added: GitHubDiffEntry[];
  modified: GitHubDiffEntry[];
  deleted: GitHubDiffEntry[];
  unchangedCount: number;
  skippedOversized: Array<{ path: string; sizeBytes: number }>;
}

async function computeInternalDiff(
  rootDir: string,
  config: GitHubSyncRuntimeConfig,
  fetchImpl: typeof fetch,
  targetBranch: string = config.baseBranch,
): Promise<InternalDiffComputation> {
  if (config.configError) {
    throw new GitHubSyncHttpError(400, config.configError);
  }
  if (!isValidGitBranchName(targetBranch)) {
    throw new GitHubSyncHttpError(
      400,
      `Nome de branch inválido: "${targetBranch}".`,
    );
  }

  const [headInfo, localScan] = await Promise.all([
    fetchRemoteBaseHead(config, fetchImpl, targetBranch),
    scanLocalWorkspace(rootDir),
  ]);

  const treeRes = await githubApiRequest<GitHubTreeApiResponse>(
    `/repos/${config.owner}/${config.repo}/git/trees/${encodeURIComponent(
      headInfo.treeSha,
    )}?recursive=1`,
    {
      method: 'GET',
      token: config.token || undefined,
      fetchImpl,
    },
  );

  if (treeRes.truncated) {
    throw new GitHubSyncHttpError(
      400,
      'A árvore de arquivos do repositório remoto excedeu o limite da API do GitHub (truncated=true).',
    );
  }

  const remoteBlobs = new Map<string, { sha: string; size: number }>();
  for (const item of treeRes.tree ?? []) {
    if (item.type !== 'blob') continue;
    if (!isSafeRelativeRepoPath(item.path, rootDir)) continue;
    if (isIgnoredRepoPath(item.path)) continue;
    remoteBlobs.set(item.path, { sha: item.sha, size: item.size ?? 0 });
  }

  const added: GitHubDiffEntry[] = [];
  const modified: GitHubDiffEntry[] = [];
  const deleted: GitHubDiffEntry[] = [];
  let unchangedCount = 0;

  for (const [filePath, localInfo] of localScan.files.entries()) {
    const remote = remoteBlobs.get(filePath);
    if (!remote) {
      added.push({
        path: filePath,
        status: 'added',
        sizeBytes: localInfo.sizeBytes,
        localSha1: localInfo.sha1,
      });
    } else if (remote.sha !== localInfo.sha1) {
      modified.push({
        path: filePath,
        status: 'modified',
        sizeBytes: localInfo.sizeBytes,
        localSha1: localInfo.sha1,
        remoteSha1: remote.sha,
      });
    } else {
      unchangedCount += 1;
    }
  }

  for (const [remotePath, remote] of remoteBlobs.entries()) {
    if (!localScan.files.has(remotePath)) {
      deleted.push({
        path: remotePath,
        status: 'deleted',
        sizeBytes: remote.size,
        remoteSha1: remote.sha,
      });
    }
  }

  added.sort((a, b) => a.path.localeCompare(b.path));
  modified.sort((a, b) => a.path.localeCompare(b.path));
  deleted.sort((a, b) => a.path.localeCompare(b.path));

  return {
    config,
    baseCommit: headInfo.commit,
    baseTreeSha: headInfo.treeSha,
    added,
    modified,
    deleted,
    unchangedCount,
    skippedOversized: localScan.skippedOversized,
  };
}

export async function computeGitHubSyncDiff(options: {
  rootDir?: string;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  now?: Date;
  branch?: string;
} = {}): Promise<GitHubSyncDiffResponse> {
  const rootDir = options.rootDir ?? process.cwd();
  const fetchImpl = options.fetchImpl ?? fetch;
  const config = getGitHubSyncRuntimeConfig(options.env);
  const targetBranch =
    (options.branch ?? config.baseBranch).trim() || config.baseBranch;

  const [diff, openPullRequests] = await Promise.all([
    computeInternalDiff(rootDir, config, fetchImpl, targetBranch),
    config.configError
      ? Promise.resolve([])
      : fetchOpenPullRequests(config, fetchImpl).catch(() => []),
  ]);

  const allChanged: Array<{ path: string; status: GitHubDiffFileStatus }> = [
    ...diff.added.map((f) => ({ path: f.path, status: f.status })),
    ...diff.modified.map((f) => ({ path: f.path, status: f.status })),
    ...diff.deleted.map((f) => ({ path: f.path, status: f.status })),
  ];

  let changelogContent: string | null = null;
  if (allChanged.some((f) => f.path.toLowerCase() === 'changelog.md')) {
    try {
      changelogContent = await fs.readFile(
        path.join(path.resolve(rootDir), 'CHANGELOG.md'),
        'utf8',
      );
    } catch {
      changelogContent = null;
    }
  }

  const suggestion = generateGitHubSyncSuggestion(allChanged, {
    changelogContent,
    now: options.now,
  });

  return {
    ok: true,
    repoFullName: config.repoFullName,
    baseBranch: targetBranch,
    baseCommit: diff.baseCommit,
    added: diff.added,
    modified: diff.modified,
    deleted: diff.deleted,
    unchangedCount: diff.unchangedCount,
    skippedOversized: diff.skippedOversized,
    openPullRequests,
    ignoredRules: GITHUB_SYNC_IGNORED_RULES_SUMMARY,
    suggestion,
  };
}

function sanitizeCommitTitle(raw: string): string {
  return raw.replace(/[\r\n\x00-\x1f\x7f]/g, ' ').trim();
}

function sanitizeDescription(raw: string | undefined): string {
  if (!raw) return '';
  return raw.replace(/\r\n/g, '\n').replace(/\x00/g, '').trim();
}

async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let nextIdx = 0;

  async function next(): Promise<void> {
    while (nextIdx < items.length) {
      const idx = nextIdx;
      nextIdx += 1;
      results[idx] = await worker(items[idx]);
    }
  }

  const workerCount = Math.min(limit, Math.max(1, items.length));
  await Promise.all(Array.from({ length: workerCount }, () => next()));
  return results;
}

function buildPullRequestMarkdownBody(params: {
  description: string;
  actorEmail: string;
  baseCommitSha: string;
  counts: GitHubPublishCounts;
  addedPaths: string[];
  modifiedPaths: string[];
  deletedPaths: string[];
}): string {
  const lines: string[] = [];
  if (params.description) {
    lines.push(params.description);
    lines.push('');
  }
  lines.push('### Metadados do envio');
  lines.push(`- **Administrador:** ${params.actorEmail}`);
  lines.push(`- **Commit base:** \`${params.baseCommitSha.slice(0, 7)}\``);
  lines.push(
    `- **Arquivos:** +${params.counts.added} adicionados · ~${params.counts.modified} modificados · -${params.counts.deleted} removidos`,
  );

  const appendSection = (title: string, paths: string[]) => {
    if (paths.length === 0) return;
    lines.push('');
    lines.push(`#### ${title} (${paths.length})`);
    for (const p of paths.slice(0, 60)) {
      lines.push(`- \`${p}\``);
    }
    if (paths.length > 60) {
      lines.push(`- ... e mais ${paths.length - 60} arquivo(s)`);
    }
  };

  appendSection('Adicionados', params.addedPaths);
  appendSection('Modificados', params.modifiedPaths);
  appendSection('Removidos', params.deletedPaths);
  return lines.join('\n').trim();
}

export async function publishGitHubSyncChanges(
  input: GitHubPublishRequest,
  options: {
    actorEmail: string;
    rootDir?: string;
    env?: Record<string, string | undefined>;
    fetchImpl?: typeof fetch;
  },
): Promise<GitHubPublishResponse> {
  const rootDir = path.resolve(options.rootDir ?? process.cwd());
  const fetchImpl = options.fetchImpl ?? fetch;
  const config = getGitHubSyncRuntimeConfig(options.env);

  if (config.configError) {
    throw new GitHubSyncHttpError(400, config.configError);
  }
  if (!config.availableInThisEnv) {
    throw new GitHubSyncHttpError(
      403,
      'Publicação bloqueada em produção (modo somente leitura).',
    );
  }
  if (!config.tokenConfigured) {
    throw new GitHubSyncHttpError(
      400,
      'GITHUB_TOKEN não configurado no servidor. Configure um Fine-grained PAT antes de publicar.',
    );
  }

  const mode = input.mode;
  if (mode !== 'pr' && mode !== 'direct') {
    throw new GitHubSyncHttpError(400, 'Modo de envio inválido.');
  }

  if (mode === 'direct' && !config.directPushAllowed) {
    throw new GitHubSyncHttpError(
      403,
      'Push direto desabilitado. Habilite GITHUB_SYNC_ALLOW_DIRECT_PUSH="true" no ambiente de desenvolvimento ou utilize Pull Request.',
    );
  }

  const commitMessage = sanitizeCommitTitle(input.commitMessage ?? '');
  if (commitMessage.length < 5 || commitMessage.length > 160) {
    throw new GitHubSyncHttpError(
      400,
      'A mensagem do commit deve ter entre 5 e 160 caracteres.',
    );
  }

  const prDescription = sanitizeDescription(input.prDescription);
  if (prDescription.length > 4000) {
    throw new GitHubSyncHttpError(
      400,
      'A descrição adicional não pode exceder 4000 caracteres.',
    );
  }

  let prTitle = commitMessage;
  let branchName = '';
  if (mode === 'pr') {
    prTitle = sanitizeCommitTitle(input.prTitle ?? commitMessage);
    if (prTitle.length < 5 || prTitle.length > 160) {
      throw new GitHubSyncHttpError(
        400,
        'O título do Pull Request deve ter entre 5 e 160 caracteres.',
      );
    }
    branchName = (input.branchName ?? '').trim();
    if (
      branchName.length < 3 ||
      branchName.length > 80 ||
      !isValidGitBranchName(branchName)
    ) {
      throw new GitHubSyncHttpError(
        400,
        'O nome da nova branch deve ter entre 3 e 80 caracteres e ser uma referência Git válida.',
      );
    }
    if (branchName === config.baseBranch) {
      throw new GitHubSyncHttpError(
        400,
        'No modo Pull Request, a nova branch deve ser diferente da branch base.',
      );
    }
  } else {
    if (input.confirmDirectPush !== true) {
      throw new GitHubSyncHttpError(
        400,
        'Confirmação explícita obrigatória para realizar push direto na branch base.',
      );
    }
    if (!input.expectedBaseCommitSha || !/^[a-f0-9]{40}$/i.test(input.expectedBaseCommitSha)) {
      throw new GitHubSyncHttpError(
        400,
        'expectedBaseCommitSha é obrigatório no modo push direto.',
      );
    }
  }

  if (!Array.isArray(input.selectedPaths) || input.selectedPaths.length === 0) {
    throw new GitHubSyncHttpError(
      400,
      'Selecione ao menos 1 arquivo válido para publicar.',
    );
  }
  if (input.selectedPaths.length > GITHUB_SYNC_MAX_PUBLISH_FILES) {
    throw new GitHubSyncHttpError(
      400,
      `Limite máximo de ${GITHUB_SYNC_MAX_PUBLISH_FILES} arquivos por envio excedido.`,
    );
  }

  const selectedSet = new Set<string>();
  for (const rawPath of input.selectedPaths) {
    if (
      !isSafeRelativeRepoPath(rawPath, rootDir) ||
      isIgnoredRepoPath(rawPath)
    ) {
      throw new GitHubSyncHttpError(
        400,
        `Caminho inválido ou protegido na seleção: "${String(rawPath)}".`,
      );
    }
    selectedSet.add(rawPath);
  }

  // Always recompute diff server-side against current remote HEAD
  const serverDiff = await computeInternalDiff(rootDir, config, fetchImpl);

  if (
    mode === 'direct' &&
    input.expectedBaseCommitSha?.toLowerCase() !==
      serverDiff.baseCommit.sha.toLowerCase()
  ) {
    throw new GitHubSyncHttpError(
      409,
      'A branch base avançou no GitHub desde sua última comparação. Refaça a comparação antes de enviar.',
    );
  }

  const addedToSend = serverDiff.added.filter((f) => selectedSet.has(f.path));
  const modifiedToSend = serverDiff.modified.filter((f) => selectedSet.has(f.path));
  const deletedToSend = serverDiff.deleted.filter((f) => selectedSet.has(f.path));

  if (
    addedToSend.length + modifiedToSend.length + deletedToSend.length ===
    0
  ) {
    throw new GitHubSyncHttpError(
      400,
      'Nenhum dos arquivos selecionados possui alterações pendentes em relação ao HEAD remoto atual.',
    );
  }

  const upserts = [...addedToSend, ...modifiedToSend];
  const uploadedBlobs = await runWithConcurrency(
    upserts,
    GITHUB_SYNC_BLOB_CONCURRENCY,
    async (entry) => {
      const abs = path.join(rootDir, entry.path);
      const buf = await fs.readFile(abs);
      if (buf.length > GITHUB_SYNC_MAX_FILE_BYTES) {
        throw new GitHubSyncHttpError(
          400,
          `O arquivo "${entry.path}" excede o limite de 4 MiB.`,
        );
      }
      const created = await githubApiRequest<{ sha: string }>(
        `/repos/${config.owner}/${config.repo}/git/blobs`,
        {
          method: 'POST',
          token: config.token,
          fetchImpl,
          body: {
            content: buf.toString('base64'),
            encoding: 'base64',
          },
        },
      );
      return {
        path: entry.path,
        mode: '100644' as const,
        type: 'blob' as const,
        sha: created.sha,
      };
    },
  );

  const treeEntries: Array<{
    path: string;
    mode: '100644';
    type: 'blob';
    sha: string | null;
  }> = [
    ...uploadedBlobs,
    ...deletedToSend.map((d) => ({
      path: d.path,
      mode: '100644' as const,
      type: 'blob' as const,
      sha: null,
    })),
  ];

  const createdTree = await githubApiRequest<{ sha: string }>(
    `/repos/${config.owner}/${config.repo}/git/trees`,
    {
      method: 'POST',
      token: config.token,
      fetchImpl,
      body: {
        base_tree: serverDiff.baseTreeSha,
        tree: treeEntries,
      },
    },
  );

  const fullCommitMessage =
    mode === 'direct' && prDescription
      ? `${commitMessage}\n\n${prDescription}`
      : commitMessage;

  const createdCommit = await githubApiRequest<{ sha: string }>(
    `/repos/${config.owner}/${config.repo}/git/commits`,
    {
      method: 'POST',
      token: config.token,
      fetchImpl,
      body: {
        message: fullCommitMessage,
        tree: createdTree.sha,
        parents: [serverDiff.baseCommit.sha],
      },
    },
  );

  const counts: GitHubPublishCounts = {
    added: addedToSend.length,
    modified: modifiedToSend.length,
    deleted: deletedToSend.length,
  };

  if (mode === 'pr') {
    await githubApiRequest<{ ref: string }>(
      `/repos/${config.owner}/${config.repo}/git/refs`,
      {
        method: 'POST',
        token: config.token,
        fetchImpl,
        body: {
          ref: `refs/heads/${branchName}`,
          sha: createdCommit.sha,
        },
      },
    );

    const prBody = buildPullRequestMarkdownBody({
      description: prDescription,
      actorEmail: options.actorEmail,
      baseCommitSha: serverDiff.baseCommit.sha,
      counts,
      addedPaths: addedToSend.map((f) => f.path),
      modifiedPaths: modifiedToSend.map((f) => f.path),
      deletedPaths: deletedToSend.map((f) => f.path),
    });

    const createdPr = await githubApiRequest<{
      number: number;
      html_url: string;
    }>(`/repos/${config.owner}/${config.repo}/pulls`, {
      method: 'POST',
      token: config.token,
      fetchImpl,
      body: {
        title: prTitle,
        head: branchName,
        base: config.baseBranch,
        body: prBody,
      },
    });

    return {
      ok: true,
      mode: 'pr',
      prNumber: createdPr.number,
      prUrl: createdPr.html_url,
      branchName,
      commitSha: createdCommit.sha,
      shortCommitSha: createdCommit.sha.slice(0, 7),
      counts,
    };
  }

  await githubApiRequest<{ ref: string }>(
    `/repos/${config.owner}/${config.repo}/git/refs/heads/${encodeURIComponent(
      config.baseBranch,
    )}`,
    {
      method: 'PATCH',
      token: config.token,
      fetchImpl,
      body: {
        sha: createdCommit.sha,
        force: false,
      },
    },
  );

  return {
    ok: true,
    mode: 'direct',
    branchName: config.baseBranch,
    commitSha: createdCommit.sha,
    shortCommitSha: createdCommit.sha.slice(0, 7),
    commitUrl: `https://github.com/${config.repoFullName}/commit/${createdCommit.sha}`,
    counts,
  };
}

interface GitHubBlobApiResponse {
  sha: string;
  size: number;
  encoding: string;
  content: string;
}

const DEPENDENCY_MANIFEST_FILES = new Set([
  'package.json',
  'bun.lock',
  'bun.lockb',
  'package-lock.json',
  'pnpm-lock.yaml',
  'yarn.lock',
]);

const FIREBASE_RULES_PATHS = new Set([
  'firestore.rules',
  'firestore.indexes.json',
  'storage.rules',
]);

function needsServerRestartForPath(relPath: string): boolean {
  const lower = relPath.toLowerCase();
  if (DEPENDENCY_MANIFEST_FILES.has(lower)) return true;
  if (lower === 'tsconfig.json' || lower.startsWith('next.config.')) return true;
  return /\.(ts|tsx|js|jsx|mjs|cjs)$/i.test(lower);
}

export async function pullGitHubSyncChanges(
  input: GitHubPullRequest,
  options: {
    actorEmail: string;
    rootDir?: string;
    env?: Record<string, string | undefined>;
    fetchImpl?: typeof fetch;
  },
): Promise<GitHubPullResponse> {
  const rootDir = path.resolve(options.rootDir ?? process.cwd());
  const fetchImpl = options.fetchImpl ?? fetch;
  const config = getGitHubSyncRuntimeConfig(options.env);

  if (config.configError) {
    throw new GitHubSyncHttpError(400, config.configError);
  }
  if (config.environment === 'production') {
    throw new GitHubSyncHttpError(
      403,
      'Baixar alterações do GitHub é permitido apenas em ambiente de desenvolvimento.',
    );
  }
  if (input.confirmPull !== true) {
    throw new GitHubSyncHttpError(
      400,
      'Confirmação explícita obrigatória antes de aplicar alterações do GitHub no workspace.',
    );
  }
  if (
    !input.expectedRemoteCommitSha ||
    !/^[a-f0-9]{40}$/i.test(input.expectedRemoteCommitSha)
  ) {
    throw new GitHubSyncHttpError(
      400,
      'expectedRemoteCommitSha é obrigatório para confirmar a versão remota.',
    );
  }

  const targetBranch =
    (input.branch ?? config.baseBranch).trim() || config.baseBranch;
  if (!isValidGitBranchName(targetBranch)) {
    throw new GitHubSyncHttpError(
      400,
      `Nome de branch inválido: "${targetBranch}".`,
    );
  }

  if (!Array.isArray(input.selectedPaths) || input.selectedPaths.length === 0) {
    throw new GitHubSyncHttpError(
      400,
      'Selecione ao menos 1 arquivo válido para baixar ou sincronizar.',
    );
  }
  if (input.selectedPaths.length > GITHUB_SYNC_MAX_PUBLISH_FILES) {
    throw new GitHubSyncHttpError(
      400,
      `Limite máximo de ${GITHUB_SYNC_MAX_PUBLISH_FILES} arquivos por sincronização excedido.`,
    );
  }

  const selectedSet = new Set<string>();
  for (const rawPath of input.selectedPaths) {
    if (
      !isSafeRelativeRepoPath(rawPath, rootDir) ||
      isIgnoredRepoPath(rawPath) ||
      isPullProtectedRepoPath(rawPath)
    ) {
      throw new GitHubSyncHttpError(
        400,
        `Caminho inválido ou protegido contra sobrescrita: "${String(rawPath)}".`,
      );
    }
    selectedSet.add(rawPath);
  }

  const [headInfo, localScan] = await Promise.all([
    fetchRemoteBaseHead(config, fetchImpl, targetBranch),
    scanLocalWorkspace(rootDir),
  ]);

  if (
    input.expectedRemoteCommitSha.toLowerCase() !==
    headInfo.commit.sha.toLowerCase()
  ) {
    throw new GitHubSyncHttpError(
      409,
      'A branch remota avançou no GitHub desde a última comparação. Refaça a comparação antes de baixar.',
    );
  }

  const treeRes = await githubApiRequest<GitHubTreeApiResponse>(
    `/repos/${config.owner}/${config.repo}/git/trees/${encodeURIComponent(
      headInfo.treeSha,
    )}?recursive=1`,
    {
      method: 'GET',
      token: config.token || undefined,
      fetchImpl,
    },
  );

  if (treeRes.truncated) {
    throw new GitHubSyncHttpError(
      400,
      'A árvore de arquivos do repositório remoto excedeu o limite da API do GitHub (truncated=true).',
    );
  }

  const remoteBlobs = new Map<string, { sha: string; size: number }>();
  let remoteHasVersionAnchor = false;
  for (const item of treeRes.tree ?? []) {
    if (item.type !== 'blob') continue;
    if (item.path === 'VERSION.json') {
      remoteHasVersionAnchor = true;
    }
    if (!isSafeRelativeRepoPath(item.path, rootDir)) continue;
    if (isIgnoredRepoPath(item.path) || isPullProtectedRepoPath(item.path)) {
      continue;
    }
    remoteBlobs.set(item.path, { sha: item.sha, size: item.size ?? 0 });
  }

  const toDownload: Array<{
    path: string;
    remoteSha: string;
    existedLocally: boolean;
  }> = [];
  const toDelete: string[] = [];

  for (const relPath of selectedSet) {
    const remote = remoteBlobs.get(relPath);
    const local = localScan.files.get(relPath);
    if (remote) {
      if (remote.size > GITHUB_SYNC_MAX_FILE_BYTES) {
        throw new GitHubSyncHttpError(
          400,
          `O arquivo remoto "${relPath}" excede o limite de 4 MiB.`,
        );
      }
      if (!local || local.sha1 !== remote.sha) {
        toDownload.push({
          path: relPath,
          remoteSha: remote.sha,
          existedLocally: Boolean(local),
        });
      }
    } else if (local) {
      toDelete.push(relPath);
    }
  }

  if (toDownload.length + toDelete.length === 0) {
    throw new GitHubSyncHttpError(
      400,
      'Nenhum dos arquivos selecionados possui alterações pendentes para aplicar.',
    );
  }

  // Stage all remote blobs in memory first with SHA-1 integrity verification
  const downloadedFiles = await runWithConcurrency(
    toDownload,
    GITHUB_SYNC_BLOB_CONCURRENCY,
    async (item) => {
      const blob = await githubApiRequest<GitHubBlobApiResponse>(
        `/repos/${config.owner}/${config.repo}/git/blobs/${encodeURIComponent(
          item.remoteSha,
        )}`,
        {
          method: 'GET',
          token: config.token || undefined,
          fetchImpl,
        },
      );
      if (blob.encoding !== 'base64' || typeof blob.content !== 'string') {
        throw new GitHubSyncHttpError(
          502,
          `Codificação inesperada ao baixar "${item.path}" do GitHub.`,
        );
      }
      const buf = Buffer.from(blob.content.replace(/\s+/g, ''), 'base64');
      if (buf.length > GITHUB_SYNC_MAX_FILE_BYTES) {
        throw new GitHubSyncHttpError(
          400,
          `O arquivo "${item.path}" excede o limite de 4 MiB.`,
        );
      }
      if (computeGitBlobSha1(buf) !== item.remoteSha) {
        throw new GitHubSyncHttpError(
          502,
          `Falha de integridade SHA-1 ao baixar "${item.path}".`,
        );
      }
      return {
        ...item,
        buf,
      };
    },
  );

  const realRoot = await fs.realpath(rootDir);
  const counts: GitHubPullCounts = { created: 0, updated: 0, deleted: 0 };
  const appliedPaths: string[] = [];

  for (const file of downloadedFiles) {
    const absTarget = path.resolve(rootDir, file.path);
    if (!absTarget.startsWith(`${rootDir}${path.sep}`)) {
      throw new GitHubSyncHttpError(400, `Caminho fora do workspace: "${file.path}".`);
    }
    const parentDir = path.dirname(absTarget);
    await fs.mkdir(parentDir, { recursive: true });
    const realParent = await fs.realpath(parentDir);
    if (
      realParent !== realRoot &&
      !realParent.startsWith(`${realRoot}${path.sep}`)
    ) {
      throw new GitHubSyncHttpError(
        400,
        `Diretório destino inválido (link simbólico externo): "${file.path}".`,
      );
    }
    try {
      const st = await fs.lstat(absTarget);
      if (st.isSymbolicLink() || st.isDirectory()) {
        throw new GitHubSyncHttpError(
          400,
          `Destino protegido (symlink ou diretório): "${file.path}".`,
        );
      }
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') {
        throw err;
      }
    }

    await fs.writeFile(absTarget, file.buf);
    if (file.existedLocally) counts.updated += 1;
    else counts.created += 1;
    appliedPaths.push(file.path);
  }

  for (const relPath of toDelete) {
    const absTarget = path.resolve(rootDir, relPath);
    if (!absTarget.startsWith(`${rootDir}${path.sep}`)) {
      throw new GitHubSyncHttpError(400, `Caminho fora do workspace: "${relPath}".`);
    }
    const st = await fs.lstat(absTarget);
    if (st.isSymbolicLink() || !st.isFile()) {
      throw new GitHubSyncHttpError(
        400,
        `Arquivo local inválido para remoção: "${relPath}".`,
      );
    }
    const realParent = await fs.realpath(path.dirname(absTarget));
    if (
      realParent !== realRoot &&
      !realParent.startsWith(`${realRoot}${path.sep}`)
    ) {
      throw new GitHubSyncHttpError(
        400,
        `Diretório inválido para remoção: "${relPath}".`,
      );
    }
    await fs.unlink(absTarget);
    counts.deleted += 1;
    appliedPaths.push(relPath);
  }

  const localHasVersionAnchor = (await readLocalVersionAnchor(rootDir)) !== null;
  if (localHasVersionAnchor || remoteHasVersionAnchor) {
    const nextAnchor: LocalVersionAnchor = {
      repository: config.repoFullName,
      branch: targetBranch,
      commitHash: headInfo.commit.sha,
      shortHash: headInfo.commit.shortSha,
      commitDateIso: headInfo.commit.dateIso,
      commitMessage: headInfo.commit.message,
      syncedAtIso: new Date().toISOString(),
      syncSource: `github_pull:${options.actorEmail}`,
    };
    await fs.writeFile(
      path.join(rootDir, 'VERSION.json'),
      `${JSON.stringify(nextAnchor, null, 2)}\n`,
      'utf8',
    );
  }

  appliedPaths.sort((a, b) => a.localeCompare(b));

  const requiresInstall = appliedPaths.some((p) =>
    DEPENDENCY_MANIFEST_FILES.has(p.toLowerCase()),
  );
  const requiresRestart = appliedPaths.some((p) => needsServerRestartForPath(p));
  const hasFirebaseRulesChanges = appliedPaths.some((p) =>
    FIREBASE_RULES_PATHS.has(p.toLowerCase()),
  );

  return {
    ok: true,
    branch: targetBranch,
    commitSha: headInfo.commit.sha,
    shortCommitSha: headInfo.commit.shortSha,
    counts,
    appliedPaths,
    requiresInstall,
    requiresRestart,
    hasFirebaseRulesChanges,
  };
}
