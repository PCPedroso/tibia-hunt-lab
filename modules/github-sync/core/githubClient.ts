import crypto from 'node:crypto';
import type {
  CommitSummary,
  OpenPrSummary,
  PrFileOverlap,
  RemoteFileAuthor,
  SyncRuntimeConfig,
} from '../types';
import { SyncHttpError } from '../types';

export const GITHUB_API_TIMEOUT_MS = 15000;
export const GITHUB_SYNC_BLOB_CONCURRENCY = 5;
export const GITHUB_SYNC_MAX_FILE_BYTES = 4 * 1024 * 1024; // 4 MiB
export const GITHUB_SYNC_MAX_PUBLISH_FILES = 1000;
export const GITHUB_SYNC_MAX_PAYLOAD_BYTES = 64 * 1024; // 64 KiB
export const DEFAULT_MAX_PR_OVERLAP_SCAN = 10;
export const DEFAULT_PR_OVERLAP_CACHE_TTL_MS = 60_000;

const REPO_NAME_REGEX = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

export function encodeRefPath(refPath: string): string {
  return refPath
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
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
): SyncRuntimeConfig {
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

export function computeWorkspaceFingerprint(
  files: Map<string, { sha1: string }>,
): string {
  const hash = crypto.createHash('sha256');
  const keys = Array.from(files.keys()).sort();
  for (const key of keys) {
    const entry = files.get(key);
    if (!entry) continue;
    hash.update(key);
    hash.update('\0');
    hash.update(entry.sha1);
    hash.update('\n');
  }
  return hash.digest('hex').slice(0, 32);
}

export async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) return [];
  const results: R[] = new Array(items.length);
  let nextIdx = 0;

  async function next(): Promise<void> {
    while (nextIdx < items.length) {
      const idx = nextIdx;
      nextIdx += 1;
      results[idx] = await worker(items[idx]);
    }
  }

  const workerCount = Math.min(Math.max(1, limit), items.length);
  await Promise.all(Array.from({ length: workerCount }, () => next()));
  return results;
}

export async function githubApiRequest<T>(
  apiPath: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    token?: string;
    body?: unknown;
    fetchImpl?: typeof fetch;
    userAgent?: string;
  } = {},
): Promise<T> {
  const method = options.method ?? 'GET';
  const fetchImpl = options.fetchImpl ?? fetch;
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': options.userAgent ?? 'github-sync-module/1.0',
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
      throw new SyncHttpError(
        504,
        'Tempo limite (15s) atingido ao comunicar com a API do GitHub.',
        'GITHUB_TIMEOUT',
      );
    }
    throw new SyncHttpError(
      502,
      'Falha de rede ao conectar na API do GitHub.',
      'GITHUB_NETWORK_ERROR',
    );
  }

  if (res.ok) {
    if (res.status === 204) {
      return undefined as T;
    }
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
    throw new SyncHttpError(
      401,
      'GITHUB_TOKEN inválido ou expirado. Gere um novo Fine-grained PAT nas variáveis do servidor.',
      'GITHUB_UNAUTHORIZED',
    );
  }
  if (res.status === 403) {
    const rateRemaining = res.headers.get('x-ratelimit-remaining');
    if (rateRemaining === '0' || lowerMsg.includes('rate limit')) {
      throw new SyncHttpError(
        403,
        'Limite de requisições (rate limit) da API do GitHub atingido. Aguarde alguns minutos ou configure um GITHUB_TOKEN.',
        'GITHUB_RATE_LIMIT',
      );
    }
    if (lowerMsg.includes('protected') || lowerMsg.includes('pull request')) {
      throw new SyncHttpError(
        403,
        'A branch base está protegida no GitHub e bloqueou push direto. Use o modo Pull Request.',
        'GITHUB_PROTECTED_BRANCH',
      );
    }
    throw new SyncHttpError(
      403,
      `Permissão insuficiente no GitHub (${ghMessage || 'verifique Contents e Pull requests no PAT'}).`,
      'GITHUB_FORBIDDEN',
    );
  }
  if (res.status === 404) {
    const cleanPath = apiPath.split('?')[0] ?? apiPath;
    const detail = ghMessage ? ` — ${ghMessage}` : '';
    throw new SyncHttpError(
      404,
      `Repositório ou recurso não encontrado no GitHub (${method} ${cleanPath}${detail}). Se o token tiver leitura mas falhar ao gravar, verifique se ele inclui Workflows (para .github/workflows/*) além de Contents e Pull requests.`,
      'GITHUB_NOT_FOUND',
    );
  }
  if (res.status === 409) {
    throw new SyncHttpError(
      409,
      'Conflito no repositório remoto: há commits mais recentes na branch base. Refaça a comparação antes de enviar.',
      'GITHUB_CONFLICT',
    );
  }
  if (res.status === 422) {
    if (
      lowerMsg.includes('protected') ||
      lowerMsg.includes('required status') ||
      lowerMsg.includes('pull request')
    ) {
      throw new SyncHttpError(
        422,
        'Push recusado por regra de proteção da branch base no GitHub. Utilize o modo "Nova branch + Pull Request".',
        'GITHUB_PROTECTED_BRANCH',
      );
    }
    if (lowerMsg.includes('not a fast forward') || lowerMsg.includes('fast forward')) {
      throw new SyncHttpError(
        422,
        'Push direto recusado (non-fast-forward). Refaça a comparação ou utilize o modo Pull Request.',
        'GITHUB_NON_FAST_FORWARD',
      );
    }
    if (lowerMsg.includes('reference already exists')) {
      throw new SyncHttpError(
        422,
        'Já existe uma branch com este nome no repositório remoto. Escolha outro nome de branch.',
        'GITHUB_REF_EXISTS',
      );
    }
    throw new SyncHttpError(
      422,
      `Operação recusada pelo GitHub: ${ghMessage || 'dados inválidos'}.`,
      'GITHUB_UNPROCESSABLE',
    );
  }

  throw new SyncHttpError(
    res.status >= 500 ? 502 : res.status,
    `Erro na API do GitHub (HTTP ${res.status})${ghMessage ? `: ${ghMessage}` : '.'}`,
    'GITHUB_API_ERROR',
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

interface GitHubGitCommitApiResponse {
  sha: string;
  message?: string;
  tree: { sha: string };
  author?: { name?: string; date?: string };
  committer?: { date?: string };
  html_url?: string;
}

export interface GitHubTreeItem {
  path: string;
  mode: string;
  type: 'blob' | 'tree' | 'commit';
  sha: string;
  size?: number;
}

interface GitHubTreeApiResponse {
  sha: string;
  truncated: boolean;
  tree: GitHubTreeItem[];
}

interface GitHubBlobApiResponse {
  sha: string;
  size: number;
  encoding: string;
  content: string;
}

interface GitHubPullListApiItem {
  number: number;
  title: string;
  state: string;
  html_url: string;
  created_at: string;
  user?: { login?: string };
  head?: { ref?: string; sha?: string };
  base?: { ref?: string };
}

interface GitHubPullFileApiItem {
  filename: string;
  status: string;
}

export interface RemoteHeadInfo {
  commit: CommitSummary;
  treeSha: string;
}

export async function fetchBranchHead(
  config: SyncRuntimeConfig,
  fetchImpl: typeof fetch,
  branch: string = config.baseBranch,
): Promise<RemoteHeadInfo> {
  const data = await githubApiRequest<GitHubBranchApiResponse>(
    `/repos/${config.owner}/${config.repo}/branches/${encodeURIComponent(branch)}`,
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

export async function fetchCommitInfo(
  config: SyncRuntimeConfig,
  commitSha: string,
  fetchImpl: typeof fetch,
): Promise<RemoteHeadInfo> {
  const data = await githubApiRequest<GitHubGitCommitApiResponse>(
    `/repos/${config.owner}/${config.repo}/git/commits/${encodeURIComponent(commitSha)}`,
    {
      method: 'GET',
      token: config.token || undefined,
      fetchImpl,
    },
  );
  const sha = data.sha || commitSha;
  return {
    treeSha: data.tree.sha,
    commit: {
      sha,
      shortSha: sha.slice(0, 7),
      message: (data.message ?? '').split('\n')[0],
      authorName: data.author?.name ?? 'GitHub',
      dateIso: data.author?.date ?? data.committer?.date ?? '',
      htmlUrl:
        data.html_url ??
        `https://github.com/${config.repoFullName}/commit/${sha}`,
    },
  };
}

export async function fetchRecursiveTree(
  config: SyncRuntimeConfig,
  treeSha: string,
  fetchImpl: typeof fetch,
): Promise<GitHubTreeItem[]> {
  const treeRes = await githubApiRequest<GitHubTreeApiResponse>(
    `/repos/${config.owner}/${config.repo}/git/trees/${encodeURIComponent(treeSha)}?recursive=1`,
    {
      method: 'GET',
      token: config.token || undefined,
      fetchImpl,
    },
  );
  if (treeRes.truncated) {
    throw new SyncHttpError(
      400,
      'A árvore de arquivos do repositório remoto excedeu o limite da API do GitHub (truncated=true).',
      'GITHUB_TREE_TRUNCATED',
    );
  }
  return treeRes.tree ?? [];
}

export async function fetchBlobBuffer(
  config: SyncRuntimeConfig,
  blobSha: string,
  labelPath: string,
  fetchImpl: typeof fetch,
  maxBytes: number = GITHUB_SYNC_MAX_FILE_BYTES,
): Promise<Buffer> {
  const blob = await githubApiRequest<GitHubBlobApiResponse>(
    `/repos/${config.owner}/${config.repo}/git/blobs/${encodeURIComponent(blobSha)}`,
    {
      method: 'GET',
      token: config.token || undefined,
      fetchImpl,
    },
  );
  if (blob.encoding !== 'base64' || typeof blob.content !== 'string') {
    throw new SyncHttpError(
      502,
      `Codificação inesperada ao baixar "${labelPath}" do GitHub.`,
      'GITHUB_BLOB_ENCODING',
    );
  }
  const buf = Buffer.from(blob.content.replace(/\s+/g, ''), 'base64');
  if (buf.length > maxBytes) {
    throw new SyncHttpError(
      400,
      `O arquivo "${labelPath}" excede o limite de ${(maxBytes / (1024 * 1024)).toFixed(0)} MiB.`,
      'FILE_TOO_LARGE',
    );
  }
  if (computeGitBlobSha1(buf) !== blobSha) {
    throw new SyncHttpError(
      502,
      `Falha de integridade SHA-1 ao baixar "${labelPath}".`,
      'SHA_MISMATCH',
    );
  }
  return buf;
}

export async function fetchOpenPullRequests(
  config: SyncRuntimeConfig,
  fetchImpl: typeof fetch,
  baseBranch: string = config.baseBranch,
  perPage = 10,
): Promise<OpenPrSummary[]> {
  const list = await githubApiRequest<GitHubPullListApiItem[]>(
    `/repos/${config.owner}/${config.repo}/pulls?state=open&base=${encodeURIComponent(
      baseBranch,
    )}&per_page=${Math.min(30, Math.max(1, perPage))}`,
    {
      method: 'GET',
      token: config.token || undefined,
      fetchImpl,
    },
  );
  return (Array.isArray(list) ? list : []).slice(0, perPage).map((pr) => ({
    number: pr.number,
    title: pr.title,
    state: pr.state,
    headRef: pr.head?.ref ?? '',
    baseRef: pr.base?.ref ?? baseBranch,
    htmlUrl: pr.html_url,
    authorLogin: pr.user?.login ?? '',
    createdAtIso: pr.created_at ?? '',
    ...(pr.head?.sha ? { headSha: pr.head.sha } : {}),
  }));
}

export interface PullRequestDetailSummary {
  number: number;
  state: 'open' | 'closed';
  merged: boolean;
  mergedAtIso: string | null;
  mergeCommitSha: string | null;
  title: string;
  htmlUrl: string;
}

export async function fetchPullRequestByNumber(
  config: SyncRuntimeConfig,
  prNumber: number,
  fetchImpl: typeof fetch,
): Promise<PullRequestDetailSummary | null> {
  try {
    const pr = await githubApiRequest<{
      number: number;
      state: 'open' | 'closed';
      merged?: boolean;
      merged_at?: string | null;
      merge_commit_sha?: string | null;
      title?: string;
      html_url?: string;
    }>(
      `/repos/${config.owner}/${config.repo}/pulls/${encodeURIComponent(String(prNumber))}`,
      {
        method: 'GET',
        token: config.token || undefined,
        fetchImpl,
      },
    );
    return {
      number: pr.number,
      state: pr.state === 'closed' ? 'closed' : 'open',
      merged: Boolean(pr.merged || pr.merged_at),
      mergedAtIso: pr.merged_at ?? null,
      mergeCommitSha: pr.merge_commit_sha ?? null,
      title: pr.title ?? '',
      htmlUrl:
        pr.html_url ??
        `https://github.com/${config.repoFullName}/pull/${pr.number}`,
    };
  } catch {
    return null;
  }
}

interface PrOverlapCacheEntry {
  expiresAt: number;
  overlapsByPath: Map<string, PrFileOverlap[]>;
  status: 'ok' | 'partial' | 'unavailable';
}

const prOverlapCache = new Map<string, PrOverlapCacheEntry>();

export function clearGitHubSyncCaches(): void {
  prOverlapCache.clear();
}

export async function fetchOpenPrFileOverlaps(
  config: SyncRuntimeConfig,
  openPrs: OpenPrSummary[],
  baseBranch: string,
  fetchImpl: typeof fetch,
  options: { maxPrs?: number; cacheTtlMs?: number } = {},
): Promise<{
  overlapsByPath: Map<string, PrFileOverlap[]>;
  status: 'ok' | 'partial' | 'unavailable';
}> {
  if (openPrs.length === 0) {
    return { overlapsByPath: new Map(), status: 'ok' };
  }

  const maxPrs = Math.max(1, Math.min(20, options.maxPrs ?? DEFAULT_MAX_PR_OVERLAP_SCAN));
  const ttlMs = options.cacheTtlMs ?? DEFAULT_PR_OVERLAP_CACHE_TTL_MS;
  const targetPrs = openPrs.slice(0, maxPrs);
  const headSignature = targetPrs
    .map((pr) => `${pr.number}:${pr.headSha ?? pr.headRef}`)
    .join(',');
  const cacheKey = `${config.repoFullName}|${baseBranch}|${headSignature}`;

  const now = Date.now();
  const cached = prOverlapCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return {
      overlapsByPath: new Map(cached.overlapsByPath),
      status: cached.status,
    };
  }

  let failedCount = 0;
  let partialList = openPrs.length > maxPrs;
  const overlapsByPath = new Map<string, PrFileOverlap[]>();

  await runWithConcurrency(targetPrs, 4, async (pr) => {
    try {
      const files = await githubApiRequest<GitHubPullFileApiItem[]>(
        `/repos/${config.owner}/${config.repo}/pulls/${pr.number}/files?per_page=100`,
        {
          method: 'GET',
          token: config.token || undefined,
          fetchImpl,
        },
      );
      if (Array.isArray(files)) {
        if (files.length >= 100) partialList = true;
        for (const f of files) {
          if (!f?.filename) continue;
          const existing = overlapsByPath.get(f.filename) ?? [];
          existing.push({
            number: pr.number,
            title: pr.title,
            authorLogin: pr.authorLogin,
            headRef: pr.headRef,
            htmlUrl: pr.htmlUrl,
            status: f.status ?? 'modified',
          });
          overlapsByPath.set(f.filename, existing);
        }
      }
    } catch {
      failedCount += 1;
    }
  });

  const status: 'ok' | 'partial' | 'unavailable' =
    failedCount === targetPrs.length
      ? 'unavailable'
      : failedCount > 0 || partialList
        ? 'partial'
        : 'ok';

  if (ttlMs > 0 && status !== 'unavailable') {
    prOverlapCache.set(cacheKey, {
      expiresAt: now + ttlMs,
      overlapsByPath: new Map(overlapsByPath),
      status,
    });
  }

  return { overlapsByPath, status };
}

export async function createBlob(
  config: SyncRuntimeConfig,
  content: Buffer,
  fetchImpl: typeof fetch,
): Promise<{ sha: string }> {
  return githubApiRequest<{ sha: string }>(
    `/repos/${config.owner}/${config.repo}/git/blobs`,
    {
      method: 'POST',
      token: config.token,
      fetchImpl,
      body: {
        content: content.toString('base64'),
        encoding: 'base64',
      },
    },
  );
}

export async function createTree(
  config: SyncRuntimeConfig,
  treeEntries: Array<{
    path: string;
    mode: '100644';
    type: 'blob';
    sha: string | null;
  }>,
  fetchImpl: typeof fetch,
  baseTreeSha?: string,
): Promise<{ sha: string }> {
  const body: Record<string, unknown> = { tree: treeEntries };
  if (baseTreeSha) {
    body.base_tree = baseTreeSha;
  }
  return githubApiRequest<{ sha: string }>(
    `/repos/${config.owner}/${config.repo}/git/trees`,
    {
      method: 'POST',
      token: config.token,
      fetchImpl,
      body,
    },
  );
}

export async function createCommit(
  config: SyncRuntimeConfig,
  params: { message: string; treeSha: string; parents: string[] },
  fetchImpl: typeof fetch,
): Promise<{ sha: string }> {
  return githubApiRequest<{ sha: string }>(
    `/repos/${config.owner}/${config.repo}/git/commits`,
    {
      method: 'POST',
      token: config.token,
      fetchImpl,
      body: {
        message: params.message,
        tree: params.treeSha,
        parents: params.parents,
      },
    },
  );
}

export async function getRef(
  config: SyncRuntimeConfig,
  refWithoutPrefix: string,
  fetchImpl: typeof fetch,
): Promise<{ ref: string; object: { sha: string; type: string } } | null> {
  try {
    return await githubApiRequest<{
      ref: string;
      object: { sha: string; type: string };
    }>(
      `/repos/${config.owner}/${config.repo}/git/ref/${encodeRefPath(refWithoutPrefix)}`,
      {
        method: 'GET',
        token: config.token || undefined,
        fetchImpl,
      },
    );
  } catch (err) {
    if (err instanceof SyncHttpError && err.status === 404) {
      return null;
    }
    throw err;
  }
}

export async function createRef(
  config: SyncRuntimeConfig,
  fullRef: string,
  sha: string,
  fetchImpl: typeof fetch,
): Promise<{ ref: string }> {
  return githubApiRequest<{ ref: string }>(
    `/repos/${config.owner}/${config.repo}/git/refs`,
    {
      method: 'POST',
      token: config.token,
      fetchImpl,
      body: { ref: fullRef, sha },
    },
  );
}

export async function updateRef(
  config: SyncRuntimeConfig,
  refWithoutPrefix: string,
  sha: string,
  fetchImpl: typeof fetch,
  force = false,
): Promise<{ ref: string }> {
  return githubApiRequest<{ ref: string }>(
    `/repos/${config.owner}/${config.repo}/git/refs/${encodeRefPath(refWithoutPrefix)}`,
    {
      method: 'PATCH',
      token: config.token,
      fetchImpl,
      body: { sha, force },
    },
  );
}

export async function createPullRequest(
  config: SyncRuntimeConfig,
  params: { title: string; head: string; base: string; body: string },
  fetchImpl: typeof fetch,
): Promise<{ number: number; html_url: string }> {
  return githubApiRequest<{ number: number; html_url: string }>(
    `/repos/${config.owner}/${config.repo}/pulls`,
    {
      method: 'POST',
      token: config.token,
      fetchImpl,
      body: params,
    },
  );
}

interface GitHubCommitListItem {
  sha?: string;
  html_url?: string;
  author?: { login?: string } | null;
  committer?: { login?: string } | null;
  commit?: {
    message?: string;
    author?: { name?: string; email?: string; date?: string };
    committer?: { name?: string; email?: string; date?: string };
  };
}

/**
 * Formats a commit author identity into a short handle without leading "@".
 * For emails (e.g. "pclpedroso@gmail.com"), returns only the local-part before "@".
 */
export function formatAuthorHandle(input: {
  email?: string | null;
  login?: string | null;
  name?: string | null;
}): string | null {
  const cleanLogin = (input.login ?? '').trim().replace(/^@+/, '');
  const cleanEmail = (input.email ?? '').trim();
  const cleanName = (input.name ?? '').trim().replace(/^@+/, '');

  if (cleanEmail.includes('@')) {
    const lowerEmail = cleanEmail.toLowerCase();
    // For GitHub noreply addresses, prefer the real GitHub login when available.
    if (lowerEmail.endsWith('@users.noreply.github.com')) {
      if (cleanLogin) return cleanLogin;
      const localPart = cleanEmail.slice(0, cleanEmail.indexOf('@')).replace(/^\d+\+/, '').trim();
      if (localPart) return localPart.replace(/^@+/, '');
    } else {
      const localPart = cleanEmail.slice(0, cleanEmail.indexOf('@')).trim();
      if (localPart) return localPart.replace(/^@+/, '');
    }
  }

  if (cleanLogin) return cleanLogin;
  if (cleanName) return cleanName;
  return null;
}

export async function fetchLatestFileCommit(
  config: SyncRuntimeConfig,
  branch: string,
  filePath: string,
  fetchImpl: typeof fetch,
): Promise<RemoteFileAuthor | null> {
  const items = await githubApiRequest<GitHubCommitListItem[]>(
    `/repos/${config.owner}/${config.repo}/commits?sha=${encodeURIComponent(
      branch,
    )}&path=${encodeURIComponent(filePath)}&per_page=1`,
    {
      method: 'GET',
      token: config.token || undefined,
      fetchImpl,
    },
  );
  if (!Array.isArray(items) || items.length === 0) return null;
  const latest = items[0];
  if (!latest) return null;

  const handle = formatAuthorHandle({
    email: latest.commit?.author?.email ?? latest.commit?.committer?.email,
    login: latest.author?.login ?? latest.committer?.login,
    name: latest.commit?.author?.name ?? latest.commit?.committer?.name,
  });
  if (!handle) return null;

  const sha = typeof latest.sha === 'string' && latest.sha ? latest.sha : undefined;
  return {
    handle,
    commitSha: sha,
    shortSha: sha?.slice(0, 7),
    dateIso: latest.commit?.author?.date ?? latest.commit?.committer?.date ?? undefined,
    message: latest.commit?.message
      ? latest.commit.message.split('\n')[0].trim().slice(0, 140)
      : undefined,
    htmlUrl: latest.html_url,
  };
}

export interface RecentBranchCommit {
  sha: string;
  shortSha: string;
  treeSha: string;
  message: string;
}

export async function fetchRecentBranchCommits(
  config: SyncRuntimeConfig,
  branch: string,
  perPage: number,
  fetchImpl: typeof fetch,
): Promise<RecentBranchCommit[]> {
  const safePerPage = Math.max(1, Math.min(10, Math.floor(perPage)));
  const items = await githubApiRequest<
    Array<{
      sha?: string;
      commit?: { message?: string; tree?: { sha?: string } };
    }>
  >(
    `/repos/${config.owner}/${config.repo}/commits?sha=${encodeURIComponent(
      branch,
    )}&per_page=${safePerPage}`,
    {
      method: 'GET',
      token: config.token || undefined,
      fetchImpl,
    },
  );
  if (!Array.isArray(items)) return [];
  const results: RecentBranchCommit[] = [];
  for (const item of items) {
    const sha = typeof item?.sha === 'string' ? item.sha : '';
    const treeSha =
      typeof item?.commit?.tree?.sha === 'string' ? item.commit.tree.sha : '';
    if (!sha || !treeSha) continue;
    const message =
      typeof item?.commit?.message === 'string'
        ? item.commit.message.split('\n')[0].trim()
        : '';
    results.push({
      sha,
      shortSha: sha.slice(0, 7),
      treeSha,
      message,
    });
  }
  return results;
}
