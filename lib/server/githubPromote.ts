import {
  encodeRefPath,
  getGitHubSyncRuntimeConfig,
  githubApiRequest,
  isValidGitBranchName,
} from '@/modules/github-sync/core/githubClient';
import { SyncHttpError } from '@/modules/github-sync/types';

if (typeof window !== 'undefined') {
  throw new Error('lib/server/githubPromote.ts cannot be imported in client code.');
}

export type PromoteAction = 'create-branch' | 'create-pr' | 'merge-pr';
export type PromoteMergeMethod = 'merge' | 'squash';

export interface PromoteRuntimeConfig {
  environment: 'development' | 'production';
  availableInThisEnv: boolean;
  repoFullName: string;
  owner: string;
  repo: string;
  sourceBranch: string;
  targetBranch: string;
  baseBranchNeedsUpdate: boolean;
  token: string;
  tokenConfigured: boolean;
  configError: string | null;
}

export interface PromoteCommitItem {
  sha: string;
  shortSha: string;
  message: string;
  author: string;
  dateIso: string;
  htmlUrl: string;
}

export interface PromoteOpenPr {
  number: number;
  title: string;
  htmlUrl: string;
  headSha: string;
  headRef: string;
  baseRef: string;
  mergeable: boolean | null;
  mergeableState: string | null;
  draft: boolean;
}

export interface PromoteStatusResponse {
  ok: true;
  availableInThisEnv: boolean;
  tokenConfigured: boolean;
  repoFullName: string;
  sourceBranch: string;
  targetBranch: string;
  baseBranchNeedsUpdate: boolean;
  sourceExists: boolean;
  targetSha: string | null;
  sourceSha: string | null;
  aheadBy: number;
  behindBy: number;
  changedFilesCount: number;
  commits: PromoteCommitItem[];
  openPr: PromoteOpenPr | null;
  configError: string | null;
}

export interface PromoteActionRequest {
  action: PromoteAction;
  title?: string;
  body?: string;
  mergeMethod?: PromoteMergeMethod;
  prNumber?: number;
}

export interface PromoteActionResponse {
  ok: true;
  action: PromoteAction;
  message: string;
  branchUrl?: string;
  prUrl?: string;
  prNumber?: number;
  mergeCommitSha?: string;
  status: PromoteStatusResponse;
}

interface GitHubRefResponse {
  ref: string;
  object: { sha: string };
}

interface GitHubCompareResponse {
  ahead_by: number;
  behind_by: number;
  files?: Array<{ filename: string }>;
  commits?: Array<{
    sha: string;
    html_url?: string;
    commit?: {
      message?: string;
      author?: { name?: string; date?: string };
    };
    author?: { login?: string } | null;
  }>;
}

interface GitHubPullResponse {
  number: number;
  title: string;
  html_url: string;
  state: string;
  draft?: boolean;
  mergeable?: boolean | null;
  mergeable_state?: string | null;
  head: { sha: string; ref: string };
  base: { ref: string };
}

interface GitHubMergeResponse {
  sha?: string;
  merged?: boolean;
  message?: string;
}

export function getPromoteRuntimeConfig(
  env: Record<string, string | undefined> = process.env,
): PromoteRuntimeConfig {
  const base = getGitHubSyncRuntimeConfig(env);
  const rawSource = (env.GITHUB_BASE_BRANCH ?? 'develop').trim() || 'develop';
  const rawTarget = (env.GITHUB_PROD_BRANCH ?? 'main').trim() || 'main';
  const sourceValid = isValidGitBranchName(rawSource);
  const targetValid = isValidGitBranchName(rawTarget);

  let effectiveSource = sourceValid ? rawSource : 'develop';
  let baseBranchNeedsUpdate = false;
  let configError = base.configError;
  if (!configError && !sourceValid) {
    configError = `Variável GITHUB_BASE_BRANCH inválida: "${rawSource}".`;
  } else if (!configError && !targetValid) {
    configError = `Variável GITHUB_PROD_BRANCH inválida: "${rawTarget}".`;
  } else if (!configError && rawSource === rawTarget) {
    if (rawTarget === 'main') {
      // Allow bootstrapping develop branch even before GITHUB_BASE_BRANCH secret is switched
      effectiveSource = 'develop';
      baseBranchNeedsUpdate = true;
    } else {
      configError =
        'GITHUB_BASE_BRANCH e GITHUB_PROD_BRANCH não podem ser iguais. Defina GITHUB_BASE_BRANCH="develop" e GITHUB_PROD_BRANCH="main".';
    }
  }

  return {
    environment: base.environment,
    availableInThisEnv: base.availableInThisEnv,
    repoFullName: base.repoFullName,
    owner: base.owner,
    repo: base.repo,
    sourceBranch: effectiveSource,
    targetBranch: targetValid ? rawTarget : 'main',
    baseBranchNeedsUpdate,
    token: base.token,
    tokenConfigured: base.tokenConfigured,
    configError,
  };
}

function assertPromoteReady(
  cfg: PromoteRuntimeConfig,
  requireWriteToken: boolean,
): void {
  if (!cfg.availableInThisEnv) {
    throw new SyncHttpError(
      403,
      'Promoção de branch desabilitada em produção (defina GITHUB_SYNC_ALLOW_IN_PROD=true apenas se necessário).',
      'SYNC_DISABLED_IN_PROD',
    );
  }
  if (cfg.configError) {
    throw new SyncHttpError(400, cfg.configError, 'CONFIG_ERROR');
  }
  if (requireWriteToken && !cfg.tokenConfigured) {
    throw new SyncHttpError(
      400,
      'GITHUB_TOKEN não configurado nas variáveis do servidor.',
      'TOKEN_MISSING',
    );
  }
}

async function fetchBranchHeadSha(
  cfg: PromoteRuntimeConfig,
  branch: string,
  fetchImpl: typeof fetch,
): Promise<string | null> {
  try {
    const ref = await githubApiRequest<GitHubRefResponse>(
      `/repos/${cfg.owner}/${cfg.repo}/git/ref/heads/${encodeRefPath(branch)}`,
      { token: cfg.token || undefined, fetchImpl },
    );
    return ref.object?.sha ?? null;
  } catch (error) {
    if (error instanceof SyncHttpError && error.status === 404) {
      return null;
    }
    throw error;
  }
}

async function findOpenReleasePr(
  cfg: PromoteRuntimeConfig,
  fetchImpl: typeof fetch,
): Promise<PromoteOpenPr | null> {
  const headFilter = encodeURIComponent(`${cfg.owner}:${cfg.sourceBranch}`);
  const baseFilter = encodeURIComponent(cfg.targetBranch);
  const prs = await githubApiRequest<GitHubPullResponse[]>(
    `/repos/${cfg.owner}/${cfg.repo}/pulls?state=open&head=${headFilter}&base=${baseFilter}&per_page=5`,
    { token: cfg.token || undefined, fetchImpl },
  );
  const match = prs.find(
    (pr) =>
      pr.state === 'open' &&
      pr.head?.ref === cfg.sourceBranch &&
      pr.base?.ref === cfg.targetBranch,
  );
  if (!match) return null;

  // Fetch single PR details to retrieve mergeable status when available
  let detailed = match;
  try {
    detailed = await githubApiRequest<GitHubPullResponse>(
      `/repos/${cfg.owner}/${cfg.repo}/pulls/${match.number}`,
      { token: cfg.token || undefined, fetchImpl },
    );
  } catch {
    detailed = match;
  }

  return {
    number: detailed.number,
    title: detailed.title,
    htmlUrl: detailed.html_url,
    headSha: detailed.head.sha,
    headRef: detailed.head.ref,
    baseRef: detailed.base.ref,
    mergeable:
      typeof detailed.mergeable === 'boolean' ? detailed.mergeable : null,
    mergeableState: detailed.mergeable_state ?? null,
    draft: Boolean(detailed.draft),
  };
}

export async function getPromoteStatus(options: {
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
} = {}): Promise<PromoteStatusResponse> {
  const cfg = getPromoteRuntimeConfig(options.env);
  const fetchImpl = options.fetchImpl ?? fetch;

  assertPromoteReady(cfg, false);

  const [targetSha, sourceSha] = await Promise.all([
    fetchBranchHeadSha(cfg, cfg.targetBranch, fetchImpl),
    fetchBranchHeadSha(cfg, cfg.sourceBranch, fetchImpl),
  ]);

  if (!targetSha) {
    throw new SyncHttpError(
      404,
      `Branch de produção "${cfg.targetBranch}" não encontrada no repositório ${cfg.repoFullName}.`,
      'TARGET_BRANCH_NOT_FOUND',
    );
  }

  if (!sourceSha) {
    return {
      ok: true,
      availableInThisEnv: cfg.availableInThisEnv,
      tokenConfigured: cfg.tokenConfigured,
      repoFullName: cfg.repoFullName,
      sourceBranch: cfg.sourceBranch,
      targetBranch: cfg.targetBranch,
      baseBranchNeedsUpdate: cfg.baseBranchNeedsUpdate,
      sourceExists: false,
      targetSha,
      sourceSha: null,
      aheadBy: 0,
      behindBy: 0,
      changedFilesCount: 0,
      commits: [],
      openPr: null,
      configError: null,
    };
  }

  const comparePath = `/repos/${cfg.owner}/${cfg.repo}/compare/${encodeRefPath(
    cfg.targetBranch,
  )}...${encodeRefPath(cfg.sourceBranch)}`;

  const [compare, openPr] = await Promise.all([
    githubApiRequest<GitHubCompareResponse>(comparePath, {
      token: cfg.token || undefined,
      fetchImpl,
    }),
    findOpenReleasePr(cfg, fetchImpl),
  ]);

  const commits: PromoteCommitItem[] = (compare.commits ?? [])
    .slice(-20)
    .reverse()
    .map((c) => {
      const firstLine = (c.commit?.message ?? '').split('\n')[0] ?? '';
      return {
        sha: c.sha,
        shortSha: c.sha.slice(0, 7),
        message: firstLine.slice(0, 140),
        author: c.author?.login ?? c.commit?.author?.name ?? 'dev',
        dateIso: c.commit?.author?.date ?? '',
        htmlUrl:
          c.html_url ??
          `https://github.com/${cfg.repoFullName}/commit/${c.sha}`,
      };
    });

  return {
    ok: true,
    availableInThisEnv: cfg.availableInThisEnv,
    tokenConfigured: cfg.tokenConfigured,
    repoFullName: cfg.repoFullName,
    sourceBranch: cfg.sourceBranch,
    targetBranch: cfg.targetBranch,
    baseBranchNeedsUpdate: cfg.baseBranchNeedsUpdate,
    sourceExists: true,
    targetSha,
    sourceSha,
    aheadBy: compare.ahead_by ?? 0,
    behindBy: compare.behind_by ?? 0,
    changedFilesCount: compare.files?.length ?? 0,
    commits,
    openPr,
    configError: null,
  };
}

export async function executePromoteAction(
  body: PromoteActionRequest,
  options: {
    env?: Record<string, string | undefined>;
    fetchImpl?: typeof fetch;
    actorEmail?: string;
  } = {},
): Promise<PromoteActionResponse> {
  const cfg = getPromoteRuntimeConfig(options.env);
  const fetchImpl = options.fetchImpl ?? fetch;

  assertPromoteReady(cfg, true);

  if (
    body.action !== 'create-branch' &&
    body.action !== 'create-pr' &&
    body.action !== 'merge-pr'
  ) {
    throw new SyncHttpError(
      400,
      'Ação inválida. Esperado: create-branch, create-pr ou merge-pr.',
      'INVALID_ACTION',
    );
  }

  if (body.action === 'create-branch') {
    const existingSha = await fetchBranchHeadSha(
      cfg,
      cfg.sourceBranch,
      fetchImpl,
    );
    if (existingSha) {
      throw new SyncHttpError(
        409,
        `A branch "${cfg.sourceBranch}" já existe no repositório.`,
        'BRANCH_EXISTS',
      );
    }
    const targetSha = await fetchBranchHeadSha(
      cfg,
      cfg.targetBranch,
      fetchImpl,
    );
    if (!targetSha) {
      throw new SyncHttpError(
        404,
        `Branch de produção "${cfg.targetBranch}" não encontrada.`,
        'TARGET_BRANCH_NOT_FOUND',
      );
    }
    await githubApiRequest<GitHubRefResponse>(
      `/repos/${cfg.owner}/${cfg.repo}/git/refs`,
      {
        method: 'POST',
        token: cfg.token,
        fetchImpl,
        body: {
          ref: `refs/heads/${cfg.sourceBranch}`,
          sha: targetSha,
        },
      },
    );
    const status = await getPromoteStatus({ env: options.env, fetchImpl });
    return {
      ok: true,
      action: 'create-branch',
      message: `Branch "${cfg.sourceBranch}" criada a partir de "${cfg.targetBranch}" (${targetSha.slice(0, 7)}).`,
      branchUrl: `https://github.com/${cfg.repoFullName}/tree/${encodeRefPath(
        cfg.sourceBranch,
      )}`,
      status,
    };
  }

  if (body.action === 'create-pr') {
    const current = await getPromoteStatus({ env: options.env, fetchImpl });
    if (!current.sourceExists) {
      throw new SyncHttpError(
        400,
        `Crie a branch "${cfg.sourceBranch}" antes de abrir o PR para "${cfg.targetBranch}".`,
        'SOURCE_BRANCH_MISSING',
      );
    }
    if (current.openPr) {
      return {
        ok: true,
        action: 'create-pr',
        message: `Já existe um PR aberto (#${current.openPr.number}) de "${cfg.sourceBranch}" para "${cfg.targetBranch}".`,
        prUrl: current.openPr.htmlUrl,
        prNumber: current.openPr.number,
        status: current,
      };
    }
    if (current.aheadBy <= 0) {
      throw new SyncHttpError(
        400,
        `Não há commits novos em "${cfg.sourceBranch}" para promover para "${cfg.targetBranch}".`,
        'NOTHING_TO_PROMOTE',
      );
    }

    const rawTitle = (body.title ?? '').trim();
    const defaultTitle = `Release: ${cfg.sourceBranch} -> ${cfg.targetBranch} (${current.aheadBy} commit${current.aheadBy === 1 ? '' : 's'})`;
    const prTitle = (rawTitle || defaultTitle).slice(0, 120);

    const rawBody = (body.body ?? '').trim();
    const commitLines = current.commits
      .slice(0, 15)
      .map((c) => `- \`${c.shortSha}\` ${c.message}`)
      .join('\n');
    const actorNote = options.actorEmail
      ? `\n\n_Aberto via painel GitHub & Sync por ${options.actorEmail}_`
      : '';
    const defaultBody = `## Promoção de \`${cfg.sourceBranch}\` para \`${cfg.targetBranch}\`\n\n${commitLines}${actorNote}`;
    const prBody = (rawBody || defaultBody).slice(0, 4000);

    const created = await githubApiRequest<GitHubPullResponse>(
      `/repos/${cfg.owner}/${cfg.repo}/pulls`,
      {
        method: 'POST',
        token: cfg.token,
        fetchImpl,
        body: {
          title: prTitle,
          head: cfg.sourceBranch,
          base: cfg.targetBranch,
          body: prBody,
        },
      },
    );

    const status = await getPromoteStatus({ env: options.env, fetchImpl });
    return {
      ok: true,
      action: 'create-pr',
      message: `PR #${created.number} aberto de "${cfg.sourceBranch}" para "${cfg.targetBranch}".`,
      prUrl: created.html_url,
      prNumber: created.number,
      status,
    };
  }

  // merge-pr
  const mergeMethod: PromoteMergeMethod =
    body.mergeMethod === 'squash' ? 'squash' : 'merge';
  if (
    body.mergeMethod !== undefined &&
    body.mergeMethod !== 'merge' &&
    body.mergeMethod !== 'squash'
  ) {
    throw new SyncHttpError(
      400,
      'Método de merge inválido. Use "merge" ou "squash".',
      'INVALID_MERGE_METHOD',
    );
  }

  const openPr = await findOpenReleasePr(cfg, fetchImpl);
  if (!openPr) {
    throw new SyncHttpError(
      404,
      `Nenhum PR aberto encontrado de "${cfg.sourceBranch}" para "${cfg.targetBranch}". Abra o PR primeiro.`,
      'PR_NOT_FOUND',
    );
  }

  if (
    body.prNumber !== undefined &&
    (!Number.isSafeInteger(body.prNumber) ||
      body.prNumber <= 0 ||
      body.prNumber !== openPr.number)
  ) {
    throw new SyncHttpError(
      409,
      `O PR informado não corresponde ao PR aberto atual (#${openPr.number}). Atualize o status e tente novamente.`,
      'PR_MISMATCH',
    );
  }

  if (openPr.draft) {
    throw new SyncHttpError(
      409,
      `O PR #${openPr.number} está em modo draft. Marque como pronto no GitHub antes de fazer merge.`,
      'PR_IS_DRAFT',
    );
  }

  if (openPr.mergeable === false) {
    throw new SyncHttpError(
      409,
      `O PR #${openPr.number} possui conflitos com "${cfg.targetBranch}". Resolva os conflitos no GitHub antes do merge.`,
      'PR_NOT_MERGEABLE',
    );
  }

  const merged = await githubApiRequest<GitHubMergeResponse>(
    `/repos/${cfg.owner}/${cfg.repo}/pulls/${openPr.number}/merge`,
    {
      method: 'PUT',
      token: cfg.token,
      fetchImpl,
      body: {
        sha: openPr.headSha,
        merge_method: mergeMethod,
      },
    },
  );

  if (!merged?.merged) {
    throw new SyncHttpError(
      409,
      merged?.message ||
        `Não foi possível concluir o merge do PR #${openPr.number} em "${cfg.targetBranch}".`,
      'MERGE_NOT_COMPLETED',
    );
  }

  const status = await getPromoteStatus({ env: options.env, fetchImpl });
  return {
    ok: true,
    action: 'merge-pr',
    message: `PR #${openPr.number} mesclado em "${cfg.targetBranch}"${merged.sha ? ` (${merged.sha.slice(0, 7)})` : ''}.`,
    prUrl: openPr.htmlUrl,
    prNumber: openPr.number,
    mergeCommitSha: merged.sha,
    status,
  };
}
