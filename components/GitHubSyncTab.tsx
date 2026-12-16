'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FileMinus2,
  FilePlus2,
  FolderGit2,
  GitBranch,
  GitCommitHorizontal,
  GitPullRequest,
  KeyRound,
  Lock,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { generateGitHubSyncSuggestion } from '@/lib/githubSyncSuggestion';
import type {
  GitHubDiffEntry,
  GitHubDiffFileStatus,
  GitHubPublishResponse,
  GitHubPullResponse,
  GitHubSyncDiffResponse,
  GitHubSyncDirection,
  GitHubSyncMode,
  GitHubSyncStatusResponse,
} from '@/lib/githubSyncTypes';

interface GitHubSyncTabProps {
  currentUser: User;
}

type DiffFilter = 'all' | GitHubDiffFileStatus;

const COMMIT_PREFIXES = [
  'feat:',
  'fix:',
  'refactor:',
  'docs:',
  'test:',
  'chore:',
] as const;

const FIREBASE_CHECKLIST_FILES = new Set([
  'firestore.rules',
  'storage.rules',
  'firestore.indexes.json',
  'firebase-blueprint.json',
]);

const PULL_PROTECTED_FILES = new Set([
  'firebase-applet-config.json',
  'firebase_applet_config.xml',
  'version.json',
]);

const DEPENDENCY_MANIFEST_FILES = new Set([
  'package.json',
  'bun.lock',
  'bun.lockb',
  'package-lock.json',
]);

function isPullProtectedPath(relPath: string): boolean {
  return PULL_PROTECTED_FILES.has(
    relPath.replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase(),
  );
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatIsoDate(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('pt-BR');
}

function applyCommitPrefix(current: string, prefix: string): string {
  const trimmed = current.trim();
  const stripped = trimmed.replace(
    /^(feat|fix|refactor|docs|test|chore)(\([^)]*\))?:\s*/i,
    '',
  );
  return stripped ? `${prefix} ${stripped}`.slice(0, 160) : `${prefix} `;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function parseJsonSafe<T>(res: Response): Promise<T | null> {
  try {
    const text = await res.text();
    if (!text) return null;
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

export function GitHubSyncTab({ currentUser }: GitHubSyncTabProps) {
  const [status, setStatus] = useState<GitHubSyncStatusResponse | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [diff, setDiff] = useState<GitHubSyncDiffResponse | null>(null);
  const [diffLoading, setDiffLoading] = useState(false);
  const [diffError, setDiffError] = useState<string | null>(null);
  const [targetBranchInput, setTargetBranchInput] = useState('');

  const [filterStatus, setFilterStatus] = useState<DiffFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPaths, setSelectedPaths] = useState<string[]>([]);

  const [syncDirection, setSyncDirection] =
    useState<GitHubSyncDirection>('push');
  const [publishMode, setPublishMode] = useState<GitHubSyncMode>('pr');
  const [commitMessage, setCommitMessage] = useState('');
  const [prTitle, setPrTitle] = useState('');
  const [prTitleManuallyEdited, setPrTitleManuallyEdited] = useState(false);
  const [branchName, setBranchName] = useState('');
  const [prDescription, setPrDescription] = useState('');
  const [confirmDirectPush, setConfirmDirectPush] = useState(false);

  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [publishSuccess, setPublishSuccess] =
    useState<GitHubPublishResponse | null>(null);

  const [confirmPull, setConfirmPull] = useState(false);
  const [pulling, setPulling] = useState(false);
  const [pullError, setPullError] = useState<string | null>(null);
  const [pullSuccess, setPullSuccess] = useState<GitHubPullResponse | null>(null);

  const [copiedId, setCopiedId] = useState<string | null>(null);

  const fetchWithAdminToken = useCallback(
    async (url: string, init?: RequestInit): Promise<Response> => {
      const token = await currentUser.getIdToken();
      return fetch(url, {
        ...init,
        headers: {
          ...(init?.headers ?? {}),
          Authorization: `Bearer ${token}`,
        },
      });
    },
    [currentUser],
  );

  const loadStatus = useCallback(async () => {
    setStatusLoading(true);
    setStatusError(null);
    try {
      let res = await fetchWithAdminToken('/api/github-sync/status', {
        method: 'GET',
        cache: 'no-store',
      });
      let data = await parseJsonSafe<
        GitHubSyncStatusResponse & { error?: string }
      >(res);

      // Single automatic retry (~600ms) on transient server error or non-JSON response
      if (!data || res.status >= 500) {
        await sleep(600);
        res = await fetchWithAdminToken('/api/github-sync/status', {
          method: 'GET',
          cache: 'no-store',
        });
        data = await parseJsonSafe<
          GitHubSyncStatusResponse & { error?: string }
        >(res);
      }

      if (!res.ok || !data || !data.ok) {
        setStatusError(
          data?.error ??
            'Não foi possível consultar o status do repositório no servidor.',
        );
        return;
      }

      setStatus(data);
    } catch {
      setStatusError(
        'Falha de rede ao consultar o status da integração com o GitHub.',
      );
    } finally {
      setStatusLoading(false);
    }
  }, [fetchWithAdminToken]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void loadStatus();
    });
    return () => {
      active = false;
    };
  }, [loadStatus]);

  const allDiffEntries = useMemo<GitHubDiffEntry[]>(() => {
    if (!diff) return [];
    return [...diff.added, ...diff.modified, ...diff.deleted];
  }, [diff]);

  const entryByPath = useMemo(() => {
    const map = new Map<string, GitHubDiffEntry>();
    for (const entry of allDiffEntries) {
      map.set(entry.path, entry);
    }
    return map;
  }, [allDiffEntries]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allDiffEntries.filter((entry) => {
      if (filterStatus !== 'all' && entry.status !== filterStatus) return false;
      if (!q) return true;
      return entry.path.toLowerCase().includes(q);
    });
  }, [allDiffEntries, filterStatus, searchQuery]);

  const selectedPathSet = useMemo(
    () => new Set(selectedPaths),
    [selectedPaths],
  );

  const selectedEntries = useMemo(
    () =>
      selectedPaths
        .map((p) => entryByPath.get(p))
        .filter((e): e is GitHubDiffEntry => Boolean(e)),
    [selectedPaths, entryByPath],
  );

  const hasSelectedChangelog = useMemo(
    () => selectedPaths.some((p) => p.toLowerCase() === 'changelog.md'),
    [selectedPaths],
  );

  const hasSelectedFirebaseRules = useMemo(
    () =>
      selectedPaths.some((p) => FIREBASE_CHECKLIST_FILES.has(p.toLowerCase())),
    [selectedPaths],
  );

  const hasSelectedDependencyManifest = useMemo(
    () =>
      selectedPaths.some((p) => DEPENDENCY_MANIFEST_FILES.has(p.toLowerCase())),
    [selectedPaths],
  );

  const pullSelectedSummary = useMemo(() => {
    let created = 0;
    let updated = 0;
    let deletedLocal = 0;
    for (const entry of selectedEntries) {
      if (isPullProtectedPath(entry.path)) continue;
      if (entry.status === 'deleted') created += 1;
      else if (entry.status === 'modified') updated += 1;
      else if (entry.status === 'added') deletedLocal += 1;
    }
    return { created, updated, deletedLocal };
  }, [selectedEntries]);

  const versionAligned = useMemo(() => {
    if (!status?.localVersion || !status?.remoteHead) return null;
    return (
      status.localVersion.commitHash.toLowerCase() ===
      status.remoteHead.sha.toLowerCase()
    );
  }, [status]);

  const defaultPullPaths = useCallback((d: GitHubSyncDiffResponse): string[] => {
    // Em modo Pull, seleciona por padrão apenas novidades e atualizações vindas do GitHub,
    // preservando arquivos locais não enviados e bloqueando arquivos protegidos do ambiente.
    return [
      ...d.deleted.map((f) => f.path),
      ...d.modified.map((f) => f.path),
    ].filter((p) => !isPullProtectedPath(p));
  }, []);

  const handleCompareDiff = async () => {
    setDiffLoading(true);
    setDiffError(null);
    setPublishError(null);
    setPullError(null);
    try {
      const configuredBase = status?.baseBranch || 'main';
      const customBranch = targetBranchInput.trim();
      const diffUrl =
        customBranch && customBranch !== configuredBase
          ? `/api/github-sync/diff?branch=${encodeURIComponent(customBranch)}`
          : '/api/github-sync/diff';

      const res = await fetchWithAdminToken(diffUrl, {
        method: 'GET',
        cache: 'no-store',
      });
      const data = await parseJsonSafe<
        GitHubSyncDiffResponse & { error?: string }
      >(res);

      if (!res.ok || !data || !data.ok) {
        setDiffError(
          data?.error ?? 'Erro ao comparar workspace local com o GitHub.',
        );
        return;
      }

      setDiff(data);
      const nextPaths =
        syncDirection === 'pull'
          ? defaultPullPaths(data)
          : [
              ...data.added.map((f) => f.path),
              ...data.modified.map((f) => f.path),
              ...data.deleted.map((f) => f.path),
            ];
      setSelectedPaths(nextPaths);
      setCommitMessage(data.suggestion.commitMessage);
      setPrTitle(data.suggestion.prTitle);
      setPrTitleManuallyEdited(false);
      setBranchName(data.suggestion.branchName);
      setPrDescription(data.suggestion.prDescription);
      setConfirmDirectPush(false);
      setConfirmPull(false);
    } catch {
      setDiffError('Falha de comunicação ao comparar arquivos com o GitHub.');
    } finally {
      setDiffLoading(false);
    }
  };

  const handleChangeDirection = (nextDirection: GitHubSyncDirection) => {
    setSyncDirection(nextDirection);
    setPublishError(null);
    setPullError(null);
    setConfirmDirectPush(false);
    setConfirmPull(false);
    if (!diff) return;
    if (nextDirection === 'pull') {
      setSelectedPaths(defaultPullPaths(diff));
    } else {
      setSelectedPaths([
        ...diff.added.map((f) => f.path),
        ...diff.modified.map((f) => f.path),
        ...diff.deleted.map((f) => f.path),
      ]);
    }
  };

  const handleTogglePath = (filePath: string) => {
    if (syncDirection === 'pull' && isPullProtectedPath(filePath)) return;
    setSelectedPaths((prev) =>
      prev.includes(filePath)
        ? prev.filter((p) => p !== filePath)
        : [...prev, filePath],
    );
  };

  const handleSelectVisible = () => {
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      for (const entry of filteredEntries) {
        if (syncDirection === 'pull' && isPullProtectedPath(entry.path)) {
          continue;
        }
        next.add(entry.path);
      }
      return Array.from(next);
    });
  };

  const handleClearSelection = () => {
    setSelectedPaths([]);
  };

  const handleRegenerateSuggestion = () => {
    if (selectedEntries.length === 0) return;
    const suggestion = generateGitHubSyncSuggestion(
      selectedEntries.map((e) => ({ path: e.path, status: e.status })),
    );
    setCommitMessage(suggestion.commitMessage);
    if (!prTitleManuallyEdited) {
      setPrTitle(suggestion.prTitle);
    }
    setBranchName(suggestion.branchName);
    setPrDescription(suggestion.prDescription);
  };

  const handleCommitMessageChange = (nextVal: string) => {
    setCommitMessage(nextVal);
    if (!prTitleManuallyEdited) {
      setPrTitle(nextVal);
    }
  };

  const handleApplyPrefix = (prefix: string) => {
    const nextMsg = applyCommitPrefix(commitMessage, prefix);
    setCommitMessage(nextMsg);
    if (!prTitleManuallyEdited) {
      setPrTitle(nextMsg);
    }
  };

  const handleCopyText = async (id: string, text: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        setCopiedId(id);
        setTimeout(() => {
          setCopiedId((prev) => (prev === id ? null : prev));
        }, 2000);
      }
    } catch {
      // Ignore clipboard unavailability gracefully
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!diff || !status) return;

    setPublishError(null);
    setPublishSuccess(null);

    if (selectedPaths.length === 0) {
      setPublishError('Selecione pelo menos 1 arquivo para enviar.');
      return;
    }

    if (publishMode === 'direct' && !status.directPushAllowed) {
      setPublishError(
        'Push direto desabilitado no servidor. Habilite GITHUB_SYNC_ALLOW_DIRECT_PUSH="true" ou use Pull Request.',
      );
      return;
    }

    if (publishMode === 'direct' && !confirmDirectPush) {
      setPublishError(
        'Marque a caixa de confirmação explícita para executar push direto.',
      );
      return;
    }

    setPublishing(true);
    try {
      const payload = {
        mode: publishMode,
        commitMessage: commitMessage.trim(),
        prTitle: publishMode === 'pr' ? prTitle.trim() : undefined,
        prDescription: prDescription.trim(),
        branchName: publishMode === 'pr' ? branchName.trim() : undefined,
        selectedPaths,
        expectedBaseCommitSha: diff.baseCommit.sha,
        confirmDirectPush: publishMode === 'direct' ? confirmDirectPush : undefined,
      };

      const res = await fetchWithAdminToken('/api/github-sync/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await parseJsonSafe<
        GitHubPublishResponse & { error?: string }
      >(res);

      if (!res.ok || !data || !data.ok) {
        setPublishError(
          data?.error ?? 'Não foi possível concluir o envio para o GitHub.',
        );
        return;
      }

      setPublishSuccess(data);
      setPullSuccess(null);
      setConfirmDirectPush(false);
      if (data.mode === 'direct') {
        setDiff(null);
        setSelectedPaths([]);
      }
      await loadStatus();
    } catch {
      setPublishError('Erro de rede ao enviar alterações para o GitHub.');
    } finally {
      setPublishing(false);
    }
  };

  const handlePull = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!diff || !status) return;

    setPullError(null);
    setPullSuccess(null);

    if (status.environment === 'production') {
      setPullError(
        'Baixar alterações do GitHub é permitido apenas em ambiente de desenvolvimento.',
      );
      return;
    }

    const safeSelected = selectedPaths.filter((p) => !isPullProtectedPath(p));
    if (safeSelected.length === 0) {
      setPullError('Selecione ao menos 1 arquivo válido para baixar.');
      return;
    }

    if (!confirmPull) {
      setPullError(
        'Marque a caixa de confirmação explícita antes de aplicar alterações no workspace.',
      );
      return;
    }

    setPulling(true);
    try {
      const res = await fetchWithAdminToken('/api/github-sync/pull', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          branch: diff.baseBranch,
          selectedPaths: safeSelected,
          expectedRemoteCommitSha: diff.baseCommit.sha,
          confirmPull: true,
        }),
      });

      const data = await parseJsonSafe<
        GitHubPullResponse & { error?: string }
      >(res);

      if (!res.ok || !data || !data.ok) {
        setPullError(
          data?.error ?? 'Não foi possível baixar as alterações do GitHub.',
        );
        return;
      }

      setPullSuccess(data);
      setPublishSuccess(null);
      setConfirmPull(false);
      setDiff(null);
      setSelectedPaths([]);
      await loadStatus();
    } catch {
      setPullError('Erro de rede ao baixar alterações do GitHub.');
    } finally {
      setPulling(false);
    }
  };

  const baseBranch = status?.baseBranch || 'main';
  const effectiveCompareBranch = targetBranchInput.trim() || baseBranch;
  const pullSnippet = `git fetch origin && git pull origin ${baseBranch}`;
  const validationSnippet = 'npm test && npm run lint && npm run build';

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <section className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[var(--thl-accent-soft)] border border-[var(--thl-accent)]/30 text-[11px] font-semibold text-[var(--thl-accent)]">
              <FolderGit2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>GitHub REST / Git Data API</span>
            </span>

            {status && (
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold border ${
                  status.environment === 'production'
                    ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                    : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                }`}
              >
                <span>
                  Ambiente:{' '}
                  {status.environment === 'production'
                    ? 'Produção'
                    : 'Desenvolvimento'}
                </span>
              </span>
            )}

            {status && !status.availableInThisEnv && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-500/10 border border-rose-500/30 text-[11px] font-semibold text-rose-300">
                <Lock className="w-3 h-3" aria-hidden="true" />
                <span>Somente leitura</span>
              </span>
            )}
          </div>

          <h2 className="font-display text-lg md:text-xl font-bold text-[var(--thl-text)]">
            GitHub &amp; Sync Administrativo
          </h2>
          <p className="text-xs md:text-sm text-[var(--thl-text-muted)] max-w-3xl">
            Compare o workspace atual com o repositório remoto, envie alterações
            via Pull Request / push fast-forward ou baixe atualizações do GitHub
            para o workspace em desenvolvimento sem depender de <code className="font-mono">git</code> local.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-1.5">
            <label htmlFor="github-sync-compare-branch" className="sr-only">
              Branch remota para comparação
            </label>
            <input
              id="github-sync-compare-branch"
              type="text"
              value={targetBranchInput}
              onChange={(e) => setTargetBranchInput(e.target.value)}
              placeholder={baseBranch}
              aria-label="Branch remota para comparação"
              className="w-36 sm:w-44 min-h-[40px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-xs text-[var(--thl-text)] placeholder:text-[var(--thl-text-muted)] focus:outline-none focus:border-[var(--thl-accent)]"
            />
          </div>

          <button
            type="button"
            onClick={() => void loadStatus()}
            disabled={statusLoading}
            className="inline-flex items-center justify-center gap-2 min-h-[40px] px-3.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-xs font-semibold text-[var(--thl-text)] cursor-pointer disabled:opacity-55"
          >
            <RefreshCw
              className={`w-4 h-4 text-[var(--thl-accent)] ${
                statusLoading ? 'animate-spin' : ''
              }`}
              aria-hidden="true"
            />
            <span>Atualizar status</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCompareDiff()}
            disabled={diffLoading || !status?.connectionOk}
            className="inline-flex items-center justify-center gap-2 min-h-[40px] px-4 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-50"
          >
            <GitPullRequest
              className={`w-4 h-4 ${diffLoading ? 'animate-pulse' : ''}`}
              aria-hidden="true"
            />
            <span>
              {diffLoading
                ? 'Comparando...'
                : `Comparar com ${effectiveCompareBranch}`}
            </span>
          </button>
        </div>
      </section>

      {/* Status / Diff Errors */}
      {statusError && (
        <div
          role="alert"
          className="rounded-xl bg-rose-500/10 border border-rose-500/40 px-4 py-3 flex items-center gap-2.5 text-xs md:text-sm text-rose-300"
        >
          <ShieldAlert className="w-4 h-4 shrink-0 text-rose-400" aria-hidden="true" />
          <span>{statusError}</span>
        </div>
      )}

      {status?.configError && (
        <div
          role="alert"
          className="rounded-xl bg-rose-500/10 border border-rose-500/40 px-4 py-3 flex items-center gap-2.5 text-xs md:text-sm text-rose-300"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" aria-hidden="true" />
          <span>{status.configError}</span>
        </div>
      )}

      {status && !status.configError && status.connectionError && (
        <div
          role="alert"
          className="rounded-xl bg-amber-500/10 border border-amber-500/40 px-4 py-3 flex items-center gap-2.5 text-xs md:text-sm text-amber-200"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400" aria-hidden="true" />
          <span>{status.connectionError}</span>
        </div>
      )}

      {/* 4 Summary Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 md:gap-4">
        <div className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[var(--thl-text-muted)]">
            <span>Repositório &amp; Branch base</span>
            <GitBranch className="w-4 h-4 text-[var(--thl-accent)]" aria-hidden="true" />
          </div>
          <p className="font-mono text-sm font-semibold text-[var(--thl-text)] break-all">
            {status?.repoFullName || 'Não configurado'}
          </p>
          <p className="text-[11px] text-[var(--thl-text-muted)]">
            Branch base:{' '}
            <span className="font-mono text-[var(--thl-text)]">
              {baseBranch}
            </span>
          </p>
        </div>

        <div className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[var(--thl-text-muted)]">
            <span>Âncora VERSION.json</span>
            <FileCode2 className="w-4 h-4 text-[var(--thl-accent)]" aria-hidden="true" />
          </div>
          {status?.localVersion ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm font-semibold text-[var(--thl-text)]">
                  {status.localVersion.shortHash}
                </span>
                {versionAligned === true && (
                  <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[11px] font-semibold">
                    Alinhado
                  </span>
                )}
                {versionAligned === false && (
                  <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[11px] font-semibold">
                    Remoto avançou
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[var(--thl-text-muted)] line-clamp-1">
                {status.localVersion.commitMessage || status.localVersion.branch}
              </p>
            </>
          ) : (
            <p className="text-xs text-[var(--thl-text-muted)]">
              Sem arquivo VERSION.json local
            </p>
          )}
        </div>

        <div className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[var(--thl-text-muted)]">
            <span>HEAD remoto</span>
            <GitCommitHorizontal
              className="w-4 h-4 text-[var(--thl-accent)]"
              aria-hidden="true"
            />
          </div>
          {status?.remoteHead ? (
            <>
              <div className="flex items-center gap-2">
                <span className="font-mono text-sm font-semibold text-[var(--thl-text)]">
                  {status.remoteHead.shortSha}
                </span>
                <a
                  href={status.remoteHead.htmlUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-[var(--thl-accent)] hover:underline"
                >
                  <span>Ver commit</span>
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              </div>
              <p className="text-[11px] text-[var(--thl-text-muted)] line-clamp-1">
                {status.remoteHead.message} · {formatIsoDate(status.remoteHead.dateIso)}
              </p>
            </>
          ) : (
            <p className="text-xs text-[var(--thl-text-muted)]">
              {statusLoading ? 'Consultando...' : 'Indisponível'}
            </p>
          )}
        </div>

        <div className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[var(--thl-text-muted)]">
            <span>Credencial do servidor</span>
            <KeyRound className="w-4 h-4 text-[var(--thl-accent)]" aria-hidden="true" />
          </div>
          <p
            className={`text-sm font-semibold ${
              status?.tokenConfigured ? 'text-emerald-300' : 'text-amber-300'
            }`}
          >
            {status?.tokenConfigured
              ? 'GITHUB_TOKEN configurado'
              : 'GITHUB_TOKEN ausente'}
          </p>
          <p className="text-[11px] text-[var(--thl-text-muted)]">
            {status?.directPushAllowed
              ? 'Push direto habilitado no servidor'
              : 'Push direto travado (somente PR)'}
          </p>
        </div>
      </section>

      {/* Contextual Environment / PAT Setup Notices */}
      {status && !status.availableInThisEnv && (
        <div className="rounded-xl bg-amber-500/10 border border-amber-500/35 p-4 text-xs text-amber-200 space-y-1">
          <p className="font-semibold flex items-center gap-1.5">
            <Lock className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
            <span>Modo somente leitura em produção ativo</span>
          </p>
          <p className="text-amber-200/85">
            A comparação continua disponível, mas publicações estão bloqueadas em
            produção. Para liberar publicação neste ambiente, defina{' '}
            <code className="font-mono">GITHUB_SYNC_ALLOW_IN_PROD=&quot;true&quot;</code>{' '}
            nas variáveis do servidor.
          </p>
        </div>
      )}

      {status && !status.tokenConfigured && (
        <div className="rounded-xl bg-[var(--thl-card)] border border-amber-500/35 p-4 text-xs text-[var(--thl-text)] space-y-2">
          <p className="font-semibold text-amber-300 flex items-center gap-1.5">
            <KeyRound className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Como configurar o Fine-grained Personal Access Token</span>
          </p>
          <ol className="list-decimal list-inside space-y-1 text-[var(--thl-text-muted)]">
            <li>
              No GitHub, acesse <strong>Settings → Developer settings → Personal access tokens → Fine-grained tokens</strong>.
            </li>
            <li>
              Restrinja o acesso exclusivamente ao repositório{' '}
              <code className="font-mono text-[var(--thl-text)]">
                {status.repoFullName || 'dono/repositorio'}
              </code>
              .
            </li>
            <li>
              Conceda apenas <strong>Contents: Read and write</strong> e{' '}
              <strong>Pull requests: Read and write</strong>.
            </li>
            <li>
              Adicione <code className="font-mono">GITHUB_TOKEN=&quot;...&quot;</code>{' '}
              no arquivo <code className="font-mono">.env.local</code> do servidor (nunca em <code className="font-mono">NEXT_PUBLIC_*</code>) e reinicie o servidor.
            </li>
          </ol>
        </div>
      )}

      {/* Open Pull Requests */}
      {status && status.openPullRequests.length > 0 && (
        <section className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-5 space-y-3">
          <h3 className="font-display text-base font-semibold text-[var(--thl-text)] flex items-center gap-2">
            <GitPullRequest className="w-4 h-4 text-[var(--thl-accent)]" aria-hidden="true" />
            <span>Pull Requests abertos para {baseBranch}</span>
          </h3>
          <div className="divide-y divide-[var(--thl-border)]">
            {status.openPullRequests.map((pr) => (
              <div
                key={pr.number}
                className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-semibold text-[var(--thl-accent)]">
                      #{pr.number}
                    </span>
                    <span className="font-medium text-[var(--thl-text)]">
                      {pr.title}
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--thl-text-muted)]">
                    <code className="font-mono">{pr.headRef}</code> →{' '}
                    <code className="font-mono">{pr.baseRef}</code> · autor:{' '}
                    {pr.authorLogin || 'GitHub'}
                  </p>
                </div>
                <a
                  href={pr.htmlUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--thl-accent)] hover:underline shrink-0"
                >
                  <span>Abrir PR</span>
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </div>
            ))}
          </div>
        </section>
      )}

      {diffError && (
        <div
          role="alert"
          className="rounded-xl bg-rose-500/10 border border-rose-500/40 px-4 py-3 flex items-center gap-2.5 text-xs md:text-sm text-rose-300"
        >
          <ShieldAlert className="w-4 h-4 shrink-0 text-rose-400" aria-hidden="true" />
          <span>{diffError}</span>
        </div>
      )}

      {publishSuccess && (
        <div
          role="status"
          className="rounded-xl bg-emerald-500/10 border border-emerald-500/40 p-4 space-y-2 text-xs md:text-sm text-emerald-200"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold flex items-center gap-2 text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                {publishSuccess.mode === 'pr'
                  ? `Pull Request #${publishSuccess.prNumber} criado com sucesso!`
                  : `Push direto aplicado na branch ${publishSuccess.branchName}!`}
              </span>
            </p>
            <span className="font-mono text-xs text-emerald-300">
              Commit {publishSuccess.shortCommitSha} · +{publishSuccess.counts.added} / ~
              {publishSuccess.counts.modified} / -{publishSuccess.counts.deleted}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="text-emerald-200/85">
              Branch: <code className="font-mono">{publishSuccess.branchName}</code>
            </span>
            <a
              href={
                publishSuccess.mode === 'pr'
                  ? publishSuccess.prUrl
                  : publishSuccess.commitUrl
              }
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-emerald-300 underline"
            >
              <span>
                {publishSuccess.mode === 'pr'
                  ? 'Abrir Pull Request no GitHub'
                  : 'Ver commit no GitHub'}
              </span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>
      )}

      {pullSuccess && (
        <div
          role="status"
          className="rounded-xl bg-emerald-500/10 border border-emerald-500/40 p-4 space-y-2 text-xs md:text-sm text-emerald-200"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold flex items-center gap-2 text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                Workspace atualizado a partir de {pullSuccess.branch}!
              </span>
            </p>
            <span className="font-mono text-xs text-emerald-300">
              Commit {pullSuccess.shortCommitSha} · +{pullSuccess.counts.created} criados / ~
              {pullSuccess.counts.updated} atualizados / -{pullSuccess.counts.deleted} removidos
            </span>
          </div>
          {(pullSuccess.requiresRestart ||
            pullSuccess.requiresInstall ||
            pullSuccess.hasFirebaseRulesChanges) && (
            <ul className="list-disc list-inside text-xs text-amber-200 space-y-0.5">
              {pullSuccess.requiresInstall && (
                <li>
                  Dependências alteradas (<code className="font-mono">package.json</code> / lockfile): instale os pacotes antes de testar.
                </li>
              )}
              {pullSuccess.requiresRestart && (
                <li>
                  Como o HMR fica desativado no preview, reinicie o servidor de desenvolvimento para carregar código/rotas atualizados.
                </li>
              )}
              {pullSuccess.hasFirebaseRulesChanges && (
                <li>
                  Regras do Firebase atualizadas: valide e faça o deploy antes de publicar.
                </li>
              )}
            </ul>
          )}
        </div>
      )}

      {/* Diff Comparator & Publish Form */}
      {diff && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          {/* Left: File Comparator */}
          <section className="xl:col-span-7 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-semibold text-[var(--thl-text)]">
                  Diferenças em relação a{' '}
                  <code className="font-mono text-[var(--thl-accent)]">
                    {diff.baseBranch}@{diff.baseCommit.shortSha}
                  </code>
                </h3>
                <p className="text-xs text-[var(--thl-text-muted)] mt-0.5">
                  +{diff.added.length} adicionados · ~{diff.modified.length}{' '}
                  modificados · -{diff.deleted.length} removidos ·{' '}
                  {diff.unchangedCount} inalterados
                </p>
              </div>
              <span className="font-mono text-xs px-2.5 py-1 rounded bg-[var(--thl-bg)] border border-[var(--thl-border)] text-[var(--thl-text)] self-start sm:self-auto">
                {selectedPaths.length} selecionado(s)
              </span>
            </div>

            {diff.skippedOversized.length > 0 && (
              <div className="rounded-lg bg-amber-500/10 border border-amber-500/35 p-3 text-xs text-amber-200 space-y-1">
                <p className="font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
                  <span>
                    Arquivos ignorados por excederem 4 MiB ({diff.skippedOversized.length}):
                  </span>
                </p>
                <ul className="list-disc list-inside font-mono text-[11px]">
                  {diff.skippedOversized.map((item) => (
                    <li key={item.path}>
                      {item.path} ({formatBytes(item.sizeBytes)})
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {allDiffEntries.length === 0 ? (
              <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-6 text-center space-y-1">
                <CheckCircle2
                  className="w-6 h-6 text-emerald-400 mx-auto"
                  aria-hidden="true"
                />
                <p className="text-sm font-semibold text-[var(--thl-text)]">
                  Workspace sincronizado!
                </p>
                <p className="text-xs text-[var(--thl-text-muted)]">
                  Nenhuma diferença detectada em relação à branch{' '}
                  <code className="font-mono">{diff.baseBranch}</code>.
                </p>
              </div>
            ) : (
              <>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(syncDirection === 'pull'
                      ? ([
                          { id: 'all', label: `Todos (${allDiffEntries.length})` },
                          {
                            id: 'deleted',
                            label: `Baixar novos (${diff.deleted.length})`,
                          },
                          {
                            id: 'modified',
                            label: `Sobrescrever (${diff.modified.length})`,
                          },
                          {
                            id: 'added',
                            label: `Apenas locais (${diff.added.length})`,
                          },
                        ] as const)
                      : ([
                          { id: 'all', label: `Todos (${allDiffEntries.length})` },
                          {
                            id: 'added',
                            label: `Adicionados (${diff.added.length})`,
                          },
                          {
                            id: 'modified',
                            label: `Modificados (${diff.modified.length})`,
                          },
                          {
                            id: 'deleted',
                            label: `Removidos (${diff.deleted.length})`,
                          },
                        ] as const)
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setFilterStatus(f.id)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                          filterStatus === f.id
                            ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)]'
                            : 'bg-[var(--thl-bg)] border border-[var(--thl-border)] text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleSelectVisible}
                      className="px-2.5 py-1 rounded-md bg-[var(--thl-bg)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-[11px] font-medium text-[var(--thl-text)] cursor-pointer"
                    >
                      Marcar visíveis
                    </button>
                    <button
                      type="button"
                      onClick={handleClearSelection}
                      className="px-2.5 py-1 rounded-md bg-[var(--thl-bg)] border border-[var(--thl-border)] hover:border-rose-400 text-[11px] font-medium text-[var(--thl-text-muted)] cursor-pointer"
                    >
                      Limpar seleção
                    </button>
                  </div>
                </div>

                <div className="relative">
                  <Search
                    className="w-4 h-4 text-[var(--thl-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    aria-label="Filtrar arquivos por caminho"
                    placeholder="Filtrar arquivos por caminho..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full min-h-[38px] pl-9 pr-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
                  />
                </div>

                <div className="max-h-96 overflow-y-auto divide-y divide-[var(--thl-border)] rounded-lg border border-[var(--thl-border)] bg-[var(--thl-bg)]">
                  {filteredEntries.length === 0 ? (
                    <p className="p-4 text-center text-xs text-[var(--thl-text-muted)]">
                      Nenhum arquivo encontrado com esse filtro.
                    </p>
                  ) : (
                    filteredEntries.map((entry) => {
                      const pullProtected =
                        syncDirection === 'pull' && isPullProtectedPath(entry.path);
                      const checked =
                        !pullProtected && selectedPathSet.has(entry.path);
                      const isPullCreate =
                        syncDirection === 'pull' && entry.status === 'deleted';
                      const isPullRemoveLocal =
                        syncDirection === 'pull' && entry.status === 'added';

                      const statusStyle = pullProtected
                        ? 'bg-slate-500/15 text-slate-300 border-slate-500/30'
                        : syncDirection === 'pull'
                          ? isPullCreate
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            : isPullRemoveLocal
                              ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                              : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                          : entry.status === 'added'
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            : entry.status === 'deleted'
                              ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                              : 'bg-amber-500/15 text-amber-300 border-amber-500/30';

                      const statusTag = pullProtected
                        ? 'Protegido'
                        : syncDirection === 'pull'
                          ? isPullCreate
                            ? '+ Baixar'
                            : isPullRemoveLocal
                              ? '- Apagar local'
                              : '~ Sobrescrever'
                          : entry.status === 'added'
                            ? '+'
                            : entry.status === 'deleted'
                              ? '-'
                              : '~';

                      const StatusIcon = pullProtected
                        ? Lock
                        : syncDirection === 'pull'
                          ? isPullCreate
                            ? Download
                            : isPullRemoveLocal
                              ? FileMinus2
                              : FileCode2
                          : entry.status === 'added'
                            ? FilePlus2
                            : entry.status === 'deleted'
                              ? FileMinus2
                              : FileCode2;

                      return (
                        <label
                          key={entry.path}
                          className={`flex items-center justify-between gap-3 px-3 py-2.5 text-xs ${
                            pullProtected
                              ? 'opacity-65 cursor-not-allowed'
                              : 'hover:bg-[var(--thl-card)]/60 cursor-pointer'
                          }`}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={pullProtected}
                              onChange={() => handleTogglePath(entry.path)}
                              className="w-4 h-4 rounded accent-[var(--thl-accent)] shrink-0 disabled:cursor-not-allowed"
                            />
                            <span
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border font-mono text-[10px] font-bold shrink-0 ${statusStyle}`}
                            >
                              <StatusIcon className="w-3 h-3" aria-hidden="true" />
                              <span>{statusTag}</span>
                            </span>
                            <span className="font-mono text-[var(--thl-text)] truncate">
                              {entry.path}
                            </span>
                          </span>
                          <span className="font-mono text-[11px] text-[var(--thl-text-muted)] shrink-0">
                            {formatBytes(entry.sizeBytes)}
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>
              </>
            )}
          </section>

          {/* Right: Publish / Pull Form */}
          <section className="xl:col-span-5 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-5 space-y-4">
            <div className="grid grid-cols-2 gap-2 p-1 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)]">
              <button
                type="button"
                onClick={() => handleChangeDirection('push')}
                className={`inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                  syncDirection === 'push'
                    ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)]'
                    : 'text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
                }`}
              >
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Enviar (Push / PR)</span>
              </button>
              <button
                type="button"
                onClick={() => handleChangeDirection('pull')}
                className={`inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                  syncDirection === 'pull'
                    ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)]'
                    : 'text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
                }`}
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Baixar do GitHub</span>
              </button>
            </div>

            {syncDirection === 'pull' ? (
              <form onSubmit={(e) => void handlePull(e)} className="space-y-4">
                <div className="space-y-1">
                  <h3 className="font-display text-base font-semibold text-[var(--thl-text)]">
                    Aplicar alterações de{' '}
                    <code className="font-mono text-[var(--thl-accent)]">
                      {diff.baseBranch}
                    </code>{' '}
                    no workspace
                  </h3>
                  <p className="text-xs text-[var(--thl-text-muted)]">
                    Baixa arquivos novos e atualizados direto pela API do GitHub
                    (inclusive imagens/binários com verificação SHA-1). Arquivos
                    exclusivos do workspace ficam desmarcados por padrão e{' '}
                    <code className="font-mono">firebase-applet-config.json</code>{' '}
                    é sempre preservado.
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-2.5">
                    <div className="font-mono text-sm font-bold text-emerald-300">
                      +{pullSelectedSummary.created}
                    </div>
                    <div className="text-[11px] text-[var(--thl-text-muted)]">
                      Criar
                    </div>
                  </div>
                  <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-2.5">
                    <div className="font-mono text-sm font-bold text-amber-300">
                      ~{pullSelectedSummary.updated}
                    </div>
                    <div className="text-[11px] text-[var(--thl-text-muted)]">
                      Sobrescrever
                    </div>
                  </div>
                  <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-2.5">
                    <div className="font-mono text-sm font-bold text-rose-300">
                      -{pullSelectedSummary.deletedLocal}
                    </div>
                    <div className="text-[11px] text-[var(--thl-text-muted)]">
                      Apagar local
                    </div>
                  </div>
                </div>

                {status?.environment === 'production' && (
                  <div className="rounded-lg bg-rose-500/10 border border-rose-500/35 px-3 py-2.5 text-xs text-rose-200 flex items-start gap-2">
                    <Lock className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      Bloqueado em produção: o download para o workspace só é
                      permitido no ambiente de desenvolvimento.
                    </span>
                  </div>
                )}

                {pullSelectedSummary.deletedLocal > 0 && (
                  <div className="rounded-lg bg-rose-500/10 border border-rose-500/35 px-3 py-2 text-[11px] text-rose-200">
                    <strong>Atenção:</strong> {pullSelectedSummary.deletedLocal}{' '}
                    arquivo(s) que existem apenas no workspace local estão
                    marcado(s) e serão apagados ao confirmar.
                  </div>
                )}

                {hasSelectedDependencyManifest && (
                  <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 px-3 py-2 text-[11px] text-amber-200">
                    <strong>Dependências selecionadas:</strong> ao baixar{' '}
                    <code className="font-mono">package.json</code> / lockfile,
                    instale as dependências e reinicie o servidor em seguida.
                  </div>
                )}

                {hasSelectedFirebaseRules && (
                  <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 px-3 py-2 text-[11px] text-amber-200">
                    <strong>Regras do Firebase selecionadas:</strong> valide{' '}
                    <code className="font-mono">
                      npx vitest run tests/firestore-rules-contract.test.ts
                    </code>{' '}
                    após baixar.
                  </div>
                )}

                <label className="flex items-start gap-2 rounded-xl bg-[var(--thl-bg)] border border-[var(--thl-border)] p-3 cursor-pointer text-[11px] text-[var(--thl-text)]">
                  <input
                    type="checkbox"
                    checked={confirmPull}
                    onChange={(e) => setConfirmPull(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded accent-[var(--thl-accent)] shrink-0"
                  />
                  <span>
                    Confirmo que revisei os{' '}
                    {pullSelectedSummary.created +
                      pullSelectedSummary.updated +
                      pullSelectedSummary.deletedLocal}{' '}
                    arquivo(s) marcado(s) e desejo aplicar a versão{' '}
                    <code className="font-mono">
                      {diff.baseBranch}@{diff.baseCommit.shortSha}
                    </code>{' '}
                    no workspace local.
                  </span>
                </label>

                {pullError && (
                  <div
                    role="alert"
                    className="rounded-lg bg-rose-500/10 border border-rose-500/40 px-3 py-2.5 flex items-center gap-2 text-xs text-rose-300"
                  >
                    <ShieldAlert className="w-4 h-4 shrink-0 text-rose-400" aria-hidden="true" />
                    <span>{pullError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={
                    pulling ||
                    status?.environment === 'production' ||
                    pullSelectedSummary.created +
                      pullSelectedSummary.updated +
                      pullSelectedSummary.deletedLocal ===
                      0 ||
                    !confirmPull
                  }
                  className="w-full min-h-[42px] px-4 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-xs font-semibold inline-flex items-center justify-center gap-2 hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-50"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {pulling
                      ? 'Baixando para o Workspace...'
                      : `Baixar para o Workspace (${
                          pullSelectedSummary.created +
                          pullSelectedSummary.updated +
                          pullSelectedSummary.deletedLocal
                        } arquivo(s))`}
                  </span>
                </button>
              </form>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-base font-semibold text-[var(--thl-text)]">
                    Publicar alterações
                  </h3>
                  <button
                    type="button"
                    onClick={handleRegenerateSuggestion}
                    disabled={selectedEntries.length === 0}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-[11px] font-semibold text-[var(--thl-text)] cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[var(--thl-accent)]" aria-hidden="true" />
                    <span>Regerar pelos marcados</span>
                  </button>
                </div>

                <form onSubmit={(e) => void handlePublish(e)} className="space-y-4">
                  {/* Mode Selector */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPublishMode('pr');
                        setConfirmDirectPush(false);
                      }}
                      className={`p-2.5 rounded-lg border text-left text-xs transition-colors cursor-pointer ${
                        publishMode === 'pr'
                          ? 'bg-[var(--thl-accent-soft)] border-[var(--thl-accent)] text-[var(--thl-text)]'
                          : 'bg-[var(--thl-bg)] border-[var(--thl-border)] text-[var(--thl-text-muted)]'
                      }`}
                    >
                      <div className="font-semibold">Nova branch + PR</div>
                      <div className="text-[11px] opacity-80">
                        Recomendado · revisão segura
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setPublishMode('direct')}
                      className={`p-2.5 rounded-lg border text-left text-xs transition-colors cursor-pointer ${
                        publishMode === 'direct'
                          ? 'bg-amber-500/15 border-amber-400 text-amber-200'
                          : 'bg-[var(--thl-bg)] border-[var(--thl-border)] text-[var(--thl-text-muted)]'
                      }`}
                    >
                      <div className="font-semibold">Push direto</div>
                      <div className="text-[11px] opacity-80">
                        Fast-forward em {baseBranch}
                      </div>
                    </button>
                  </div>

              {/* Contextual Change Alerts */}
              {hasSelectedChangelog && (
                <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] px-3 py-2 text-[11px] text-[var(--thl-text-muted)]">
                  <strong className="text-[var(--thl-text)]">CHANGELOG.md detectado:</strong>{' '}
                  a sugestão prioriza a seção pendente (<code className="font-mono">Em andamento</code> /{' '}
                  <code className="font-mono">Unreleased</code>) para commit e descrição.
                </div>
              )}

              {hasSelectedFirebaseRules && (
                <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 px-3 py-2 text-[11px] text-amber-200">
                  <strong>Regras do Firebase selecionadas:</strong> valide{' '}
                  <code className="font-mono">npx vitest run tests/firestore-rules-contract.test.ts</code>{' '}
                  e faça o deploy das regras após o merge.
                </div>
              )}

              {/* Commit Message + Prefix Shortcuts */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="github-sync-commit-msg"
                    className="text-xs font-medium text-[var(--thl-text-muted)]"
                  >
                    Mensagem do commit
                  </label>
                  <div className="flex flex-wrap items-center gap-1">
                    {COMMIT_PREFIXES.map((prefix) => (
                      <button
                        key={prefix}
                        type="button"
                        onClick={() => handleApplyPrefix(prefix)}
                        className="px-1.5 py-0.5 rounded bg-[var(--thl-bg)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] font-mono text-[10px] text-[var(--thl-text)] cursor-pointer"
                      >
                        {prefix}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  id="github-sync-commit-msg"
                  type="text"
                  required
                  minLength={5}
                  maxLength={160}
                  value={commitMessage}
                  onChange={(e) => handleCommitMessageChange(e.target.value)}
                  placeholder="feat(ui): update equipment selector"
                  className="w-full min-h-[40px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
                />
              </div>

              {publishMode === 'pr' && (
                <>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="github-sync-pr-title"
                      className="block text-xs font-medium text-[var(--thl-text-muted)]"
                    >
                      Título do Pull Request
                    </label>
                    <input
                      id="github-sync-pr-title"
                      type="text"
                      required
                      minLength={5}
                      maxLength={160}
                      value={prTitle}
                      onChange={(e) => {
                        setPrTitleManuallyEdited(true);
                        setPrTitle(e.target.value);
                      }}
                      className="w-full min-h-[40px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="github-sync-branch-name"
                      className="block text-xs font-medium text-[var(--thl-text-muted)]"
                    >
                      Nome da nova branch
                    </label>
                    <input
                      id="github-sync-branch-name"
                      type="text"
                      required
                      minLength={3}
                      maxLength={80}
                      value={branchName}
                      onChange={(e) => setBranchName(e.target.value)}
                      className="w-full min-h-[40px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-xs text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
                    />
                  </div>
                </>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="github-sync-description"
                  className="block text-xs font-medium text-[var(--thl-text-muted)]"
                >
                  Descrição adicional ({publishMode === 'pr' ? 'corpo do PR' : 'corpo do commit'})
                </label>
                <textarea
                  id="github-sync-description"
                  rows={5}
                  maxLength={4000}
                  value={prDescription}
                  onChange={(e) => setPrDescription(e.target.value)}
                  className="w-full p-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
                />
              </div>

              {publishMode === 'direct' && (
                <div className="rounded-xl bg-amber-500/10 border border-amber-500/40 p-3.5 space-y-2.5 text-xs text-amber-200">
                  <p className="font-semibold flex items-center gap-1.5 text-amber-300">
                    <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Atenção: Push direto na branch base ({baseBranch})</span>
                  </p>
                  <p className="text-[11px] text-amber-200/90">
                    Esta operação atualiza <code className="font-mono">{baseBranch}</code>{' '}
                    diretamente usando fast-forward sem Pull Request (base esperada:{' '}
                    <code className="font-mono">{diff.baseCommit.shortSha}</code>).
                  </p>

                  {!status?.directPushAllowed ? (
                    <p className="text-[11px] font-semibold text-rose-300">
                      Trava ativa no servidor: defina{' '}
                      <code className="font-mono">
                        GITHUB_SYNC_ALLOW_DIRECT_PUSH=&quot;true&quot;
                      </code>{' '}
                      no ambiente de desenvolvimento para liberar push direto.
                    </p>
                  ) : (
                    <label className="flex items-start gap-2 cursor-pointer text-[11px]">
                      <input
                        type="checkbox"
                        checked={confirmDirectPush}
                        onChange={(e) => setConfirmDirectPush(e.target.checked)}
                        className="mt-0.5 w-4 h-4 rounded accent-amber-400 shrink-0"
                      />
                      <span>
                        Confirmo que revisei os {selectedPaths.length} arquivo(s)
                        marcado(s) e desejo aplicar push direto fast-forward em{' '}
                        <code className="font-mono">{baseBranch}</code>.
                      </span>
                    </label>
                  )}
                </div>
              )}

              {publishError && (
                <div
                  role="alert"
                  className="rounded-lg bg-rose-500/10 border border-rose-500/40 px-3 py-2.5 flex items-center gap-2 text-xs text-rose-300"
                >
                  <ShieldAlert className="w-4 h-4 shrink-0 text-rose-400" aria-hidden="true" />
                  <span>{publishError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={
                  publishing ||
                  selectedPaths.length === 0 ||
                  !status?.availableInThisEnv ||
                  !status?.tokenConfigured ||
                  (publishMode === 'direct' &&
                    (!status?.directPushAllowed || !confirmDirectPush))
                }
                className="w-full min-h-[42px] px-4 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-xs font-semibold inline-flex items-center justify-center gap-2 hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-50"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
                <span>
                  {publishing
                    ? 'Enviando para o GitHub...'
                    : publishMode === 'pr'
                      ? `Criar Pull Request (${selectedPaths.length} arquivo(s))`
                      : `Executar Push Direto (${selectedPaths.length} arquivo(s))`}
                </span>
              </button>
            </form>
              </>
            )}
          </section>
        </div>
      )}

      {/* Operational Guide (3 blocks) */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[var(--thl-text)] flex items-center gap-1.5">
              <Terminal className="w-4 h-4 text-[var(--thl-accent)]" aria-hidden="true" />
              <span>1. Atualizar cópia local após merge</span>
            </h3>
            <button
              type="button"
              onClick={() => void handleCopyText('pull', pullSnippet)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[var(--thl-bg)] border border-[var(--thl-border)] text-[11px] text-[var(--thl-text)] cursor-pointer"
            >
              {copiedId === 'pull' ? (
                <>
                  <Check className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                  <span>Copiado!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" aria-hidden="true" />
                  <span>Copiar</span>
                </>
              )}
            </button>
          </div>
          <p className="text-[11px] text-[var(--thl-text-muted)]">
            A aplicação nunca executa <code className="font-mono">git pull</code>{' '}
            sozinha. Após aprovar o PR no GitHub, sincronize manualmente:
          </p>
          <pre className="p-2.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-[11px] text-[var(--thl-text)] overflow-x-auto">
            {pullSnippet}
          </pre>
        </div>

        <div className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[var(--thl-text)] flex items-center gap-1.5">
              <CheckCircle2
                className="w-4 h-4 text-[var(--thl-accent)]"
                aria-hidden="true"
              />
              <span>2. Checklist de validação</span>
            </h3>
            <button
              type="button"
              onClick={() => void handleCopyText('validate', validationSnippet)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[var(--thl-bg)] border border-[var(--thl-border)] text-[11px] text-[var(--thl-text)] cursor-pointer"
            >
              {copiedId === 'validate' ? (
                <>
                  <Check className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                  <span>Copiado!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" aria-hidden="true" />
                  <span>Copiar</span>
                </>
              )}
            </button>
          </div>
          <p className="text-[11px] text-[var(--thl-text-muted)]">
            Execute a suíte de testes, lint e build antes de aprovar o merge na
            branch principal:
          </p>
          <pre className="p-2.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-[11px] text-[var(--thl-text)] overflow-x-auto">
            {validationSnippet}
          </pre>
        </div>

        <div className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4 space-y-2">
          <h3 className="text-xs font-semibold text-[var(--thl-text)] flex items-center gap-1.5">
            <Lock className="w-4 h-4 text-[var(--thl-accent)]" aria-hidden="true" />
            <span>3. Arquivos protegidos &amp; regras</span>
          </h3>
          <ul className="list-disc list-inside space-y-1 text-[11px] text-[var(--thl-text-muted)]">
            {(status?.ignoredRulesSummary ?? []).map((rule) => (
              <li key={rule}>{rule}</li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
