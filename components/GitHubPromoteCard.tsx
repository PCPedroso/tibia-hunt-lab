'use client';

import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  GitBranch,
  GitMerge,
  GitPullRequest,
  Loader2,
  RefreshCw,
} from 'lucide-react';

interface PromoteCommitItem {
  sha: string;
  shortSha: string;
  message: string;
  author: string;
  dateIso: string;
  htmlUrl: string;
}

interface PromoteOpenPr {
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

interface PromoteStatus {
  ok: true;
  availableInThisEnv: boolean;
  tokenConfigured: boolean;
  repoFullName: string;
  sourceBranch: string;
  targetBranch: string;
  baseBranchNeedsUpdate?: boolean;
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

function isSafeHttpsUrl(raw: string | undefined): raw is string {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' && parsed.hostname === 'github.com';
  } catch {
    return false;
  }
}

interface GitHubPromoteCardProps {
  currentUser: User;
}

export function GitHubPromoteCard({ currentUser }: GitHubPromoteCardProps) {
  const [status, setStatus] = useState<PromoteStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<
    'create-branch' | 'create-pr' | 'merge-pr' | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    message: string;
    url?: string;
  } | null>(null);
  const [mergeMethod, setMergeMethod] = useState<'merge' | 'squash'>('merge');
  const [confirmMerge, setConfirmMerge] = useState(false);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await currentUser.getIdToken();
      const res = await fetch('/api/github-sync/promote', {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const data = (await res.json()) as Partial<PromoteStatus> & {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setStatus(null);
        setError(data.error ?? 'Não foi possível consultar o status de release.');
        return;
      }
      setStatus(data as PromoteStatus);
    } catch {
      setError('Falha de rede ao consultar o status de promoção de branch.');
    } finally {
      setLoading(false);
    }
  }, [currentUser]);

  useEffect(() => {
    let cancelled = false;
    async function fetchInitial() {
      try {
        const token = await currentUser.getIdToken();
        const res = await fetch('/api/github-sync/promote', {
          method: 'GET',
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        const data = (await res.json()) as Partial<PromoteStatus> & {
          ok?: boolean;
          error?: string;
        };
        if (cancelled) return;
        if (!res.ok || !data.ok) {
          setStatus(null);
          setError(
            data.error ?? 'Não foi possível consultar o status de release.',
          );
          return;
        }
        setStatus(data as PromoteStatus);
      } catch {
        if (!cancelled) {
          setError('Falha de rede ao consultar o status de promoção de branch.');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }
    void fetchInitial();
    return () => {
      cancelled = true;
    };
  }, [currentUser]);

  const openPrNumber = status?.openPr?.number;

  const runAction = useCallback(
    async (action: 'create-branch' | 'create-pr' | 'merge-pr') => {
      setBusyAction(action);
      setError(null);
      setFeedback(null);
      try {
        const token = await currentUser.getIdToken();
        const payload =
          action === 'merge-pr'
            ? {
                action,
                mergeMethod,
                prNumber: openPrNumber,
              }
            : { action };
        const res = await fetch('/api/github-sync/promote', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          error?: string;
          message?: string;
          branchUrl?: string;
          prUrl?: string;
          status?: PromoteStatus;
        };
        if (!res.ok || !data.ok) {
          setError(data.error ?? 'Não foi possível concluir a ação.');
          return;
        }
        if (data.status) {
          setStatus(data.status);
        }
        setConfirmMerge(false);
        setFeedback({
          message: data.message ?? 'Operação concluída com sucesso.',
          url: data.prUrl ?? data.branchUrl,
        });
      } catch {
        setError('Falha de rede ao executar a promoção de branch.');
      } finally {
        setBusyAction(null);
      }
    },
    [currentUser, mergeMethod, openPrNumber],
  );

  const canWrite = Boolean(status?.availableInThisEnv && status?.tokenConfigured);
  const openPr = status?.openPr ?? null;
  const mergeBlocked =
    !openPr || openPr.draft || openPr.mergeable === false || !canWrite;

  return (
    <section
      aria-label="Promoção para Produção"
      className="mb-4 rounded-xl border border-[var(--thl-border)] bg-[var(--thl-card)] p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--thl-text)]">
            <GitMerge className="h-4 w-4 text-[var(--thl-accent)]" />
            <span>Promoção para Produção</span>
            {status && (
              <span className="inline-flex items-center gap-1 rounded-md border border-[var(--thl-border)] bg-[var(--thl-surface)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--thl-text-muted)]">
                {status.sourceBranch}
                <ArrowRight className="h-3 w-3" />
                {status.targetBranch}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-[var(--thl-text-muted)]">
            Fluxo seguro: publique o trabalho diário na branch de desenvolvimento
            e promova para produção apenas quando estiver validado.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setConfirmMerge(false);
            void loadStatus();
          }}
          disabled={loading || busyAction !== null}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--thl-border)] bg-[var(--thl-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--thl-text)] transition hover:border-[var(--thl-accent)]/60 disabled:opacity-50"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
          />
          Atualizar
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-200"
        >
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {feedback && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span>{feedback.message}</span>
          </div>
          {isSafeHttpsUrl(feedback.url) && (
            <a
              href={feedback.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium underline underline-offset-2"
            >
              Abrir no GitHub
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      )}

      {loading && !status ? (
        <div className="mt-3 flex items-center gap-2 text-xs text-[var(--thl-text-muted)]">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Consultando status das branches...
        </div>
      ) : status ? (
        <div className="mt-3 space-y-3">
          {!status.tokenConfigured && (
            <p className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
              Configure <span className="font-mono">GITHUB_TOKEN</span> no
              servidor para criar branches, abrir PRs ou fazer merge.
            </p>
          )}

          {status.baseBranchNeedsUpdate && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                <span className="font-mono">GITHUB_BASE_BRANCH</span> ainda está
                definida como{' '}
                <span className="font-mono">{status.targetBranch}</span>. Você já
                pode criar/promover{' '}
                <span className="font-mono">{status.sourceBranch}</span> aqui, e
                depois troque a variável para{' '}
                <span className="font-mono">{status.sourceBranch}</span> nos
                Secrets para o sync diário apontar para ela.
              </span>
            </div>
          )}

          {!status.sourceExists ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--thl-border)] bg-[var(--thl-surface)] px-3 py-2.5 text-xs">
              <div className="flex items-center gap-2 text-[var(--thl-text)]">
                <GitBranch className="h-4 w-4 text-amber-400" />
                <span>
                  A branch <span className="font-mono">{status.sourceBranch}</span>{' '}
                  ainda não existe no repositório{' '}
                  <span className="font-mono">{status.repoFullName}</span>.
                </span>
              </div>
              <button
                type="button"
                disabled={!canWrite || busyAction !== null}
                onClick={() => void runAction('create-branch')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--thl-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--thl-bg)] transition hover:opacity-90 disabled:opacity-50"
              >
                {busyAction === 'create-branch' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <GitBranch className="h-3.5 w-3.5" />
                )}
                Criar branch {status.sourceBranch}
              </button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded-lg border border-[var(--thl-border)] bg-[var(--thl-surface)] px-3 py-2">
                  <div className="text-[11px] text-[var(--thl-text-muted)]">
                    À frente de {status.targetBranch}
                  </div>
                  <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-[var(--thl-text)]">
                    {status.aheadBy} commit{status.aheadBy === 1 ? '' : 's'}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--thl-border)] bg-[var(--thl-surface)] px-3 py-2">
                  <div className="text-[11px] text-[var(--thl-text-muted)]">
                    Atrás de {status.targetBranch}
                  </div>
                  <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-[var(--thl-text)]">
                    {status.behindBy} commit{status.behindBy === 1 ? '' : 's'}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--thl-border)] bg-[var(--thl-surface)] px-3 py-2">
                  <div className="text-[11px] text-[var(--thl-text-muted)]">
                    Arquivos alterados
                  </div>
                  <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-[var(--thl-text)]">
                    {status.changedFilesCount}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--thl-border)] bg-[var(--thl-surface)] px-3 py-2">
                  <div className="text-[11px] text-[var(--thl-text-muted)]">
                    PR de release
                  </div>
                  <div className="mt-0.5 text-sm font-semibold text-[var(--thl-text)]">
                    {openPr ? (
                      isSafeHttpsUrl(openPr.htmlUrl) ? (
                        <a
                          href={openPr.htmlUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-[var(--thl-accent)] hover:underline"
                        >
                          #{openPr.number}
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : (
                        <span className="font-mono">#{openPr.number}</span>
                      )
                    ) : (
                      <span className="text-[var(--thl-text-muted)]">Nenhum</span>
                    )}
                  </div>
                </div>
              </div>

              {status.behindBy > 0 && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    <span className="font-mono">{status.sourceBranch}</span> está{' '}
                    {status.behindBy} commit{status.behindBy === 1 ? '' : 's'}{' '}
                    atrás de{' '}
                    <span className="font-mono">{status.targetBranch}</span>.
                    Atualize antes do merge se houver conflitos.
                  </span>
                </div>
              )}

              {status.commits.length > 0 && (
                <ul className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-[var(--thl-border)] bg-[var(--thl-surface)] p-2 text-xs">
                  {status.commits.slice(0, 8).map((c) => (
                    <li
                      key={c.sha}
                      className="flex items-center justify-between gap-2 rounded px-1.5 py-1 hover:bg-[var(--thl-card)]"
                    >
                      <span className="min-w-0 truncate text-[var(--thl-text)]">
                        <span className="mr-2 font-mono text-[11px] text-[var(--thl-accent)]">
                          {c.shortSha}
                        </span>
                        {c.message}
                      </span>
                      <span className="shrink-0 text-[11px] text-[var(--thl-text-muted)]">
                        {c.author}
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              {openPr && openPr.mergeable === false && (
                <div className="flex items-start gap-2 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    O PR #{openPr.number} possui conflitos com{' '}
                    <span className="font-mono">{status.targetBranch}</span>.
                    Resolva no GitHub antes de fazer merge.
                  </span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                {status.aheadBy === 0 && !openPr ? (
                  <span className="inline-flex items-center gap-1.5 text-xs text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span className="font-mono">{status.sourceBranch}</span> e{' '}
                    <span className="font-mono">{status.targetBranch}</span>{' '}
                    estão alinhadas.
                  </span>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    {!openPr && status.aheadBy > 0 && (
                      <button
                        type="button"
                        disabled={!canWrite || busyAction !== null}
                        onClick={() => void runAction('create-pr')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--thl-accent)]/60 bg-[var(--thl-accent)]/15 px-3 py-1.5 text-xs font-semibold text-[var(--thl-text)] transition hover:bg-[var(--thl-accent)]/25 disabled:opacity-50"
                      >
                        {busyAction === 'create-pr' ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <GitPullRequest className="h-3.5 w-3.5" />
                        )}
                        Abrir PR ({status.sourceBranch} → {status.targetBranch})
                      </button>
                    )}

                    {openPr && !confirmMerge && (
                      <>
                        <select
                          aria-label="Método de merge"
                          value={mergeMethod}
                          onChange={(e) =>
                            setMergeMethod(
                              e.target.value === 'squash' ? 'squash' : 'merge',
                            )
                          }
                          disabled={mergeBlocked || busyAction !== null}
                          className="rounded-lg border border-[var(--thl-border)] bg-[var(--thl-surface)] px-2.5 py-1.5 text-xs text-[var(--thl-text)] disabled:opacity-50"
                        >
                          <option value="merge">Merge commit</option>
                          <option value="squash">Squash merge</option>
                        </select>
                        <button
                          type="button"
                          disabled={mergeBlocked || busyAction !== null}
                          onClick={() => setConfirmMerge(true)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--thl-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--thl-bg)] transition hover:opacity-90 disabled:opacity-50"
                        >
                          <GitMerge className="h-3.5 w-3.5" />
                          Fazer merge na {status.targetBranch}
                        </button>
                      </>
                    )}

                    {openPr && confirmMerge && (
                      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-100">
                        <span>
                          Confirmar merge do PR #{openPr.number} em{' '}
                          <span className="font-mono font-semibold">
                            {status.targetBranch}
                          </span>
                          ?
                        </span>
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => void runAction('merge-pr')}
                          className="inline-flex items-center gap-1 rounded bg-emerald-500 px-2.5 py-1 font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
                        >
                          {busyAction === 'merge-pr' ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : null}
                          Confirmar merge
                        </button>
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => setConfirmMerge(false)}
                          className="rounded border border-[var(--thl-border)] bg-[var(--thl-surface)] px-2 py-1 text-[var(--thl-text)] hover:opacity-90"
                        >
                          Cancelar
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      ) : null}
    </section>
  );
}
