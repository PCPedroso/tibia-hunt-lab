'use client';

import { useState } from 'react';
import { AlertTriangle, History, RefreshCw, RotateCcw } from 'lucide-react';
import type { BackupSnapshotMeta, RollbackResponse } from '../types';
import { formatBytesCompact } from './FileDiffModal';

export interface BackupsPanelProps {
  backups: BackupSnapshotMeta[];
  loading: boolean;
  error: string | null;
  canMutate: boolean;
  apiBaseUrl: string;
  getAuthHeaders: () => Promise<Record<string, string>>;
  onRefresh: () => void;
  onRestored: (res: RollbackResponse) => void;
}

function formatDateTime(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return iso;
  return new Date(ts).toLocaleString('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

export function BackupsPanel({
  backups,
  loading,
  error,
  canMutate,
  apiBaseUrl,
  getAuthHeaders,
  onRefresh,
  onRestored,
}: BackupsPanelProps) {
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  async function handleRestore(snapshotId: string) {
    setRestoringId(snapshotId);
    setActionError(null);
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
      if (!res.ok || !payload || payload.ok !== true) {
        setActionError(payload?.error ?? `Falha ao restaurar backup (HTTP ${res.status}).`);
        return;
      }
      setConfirmId(null);
      onRestored(payload);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Erro de rede ao restaurar backup.');
    } finally {
      setRestoringId(null);
    }
  }

  return (
    <div className="space-y-3 rounded-lg border border-[var(--gs-border,#1f2430)] bg-[var(--gs-surface,#131620)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-medium text-[var(--gs-text,#f1f3f9)]">
            Backups automáticos do workspace
          </h3>
          <p className="text-xs text-[var(--gs-muted,#9ca3af)]">
            Criados automaticamente em <span className="font-mono">.sync-backups/</span> antes de cada pull ou rollback (retenção padrão: 10).
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-[var(--gs-border,#1f2430)] px-2.5 py-1.5 text-xs font-medium text-[var(--gs-text,#f1f3f9)] transition-colors duration-150 hover:bg-[var(--gs-surface-high,#1a1e2b)] disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Atualizar
        </button>
      </div>

      {error || actionError ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-[var(--gs-danger,#f87171)]/40 bg-[var(--gs-danger-bg,rgba(239,68,68,0.14))] px-3 py-2 text-xs text-[var(--gs-danger,#f87171)]"
        >
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error ?? actionError}</span>
        </div>
      ) : null}

      {loading && backups.length === 0 ? (
        <div className="space-y-2 py-2" aria-busy="true">
          <div className="h-10 animate-pulse rounded bg-[var(--gs-surface-high,#1a1e2b)]" />
          <div className="h-10 animate-pulse rounded bg-[var(--gs-surface-high,#1a1e2b)]" />
        </div>
      ) : backups.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-8 text-center">
          <History className="h-6 w-6 text-[var(--gs-muted,#9ca3af)]" aria-hidden="true" />
          <p className="mt-2 text-sm text-[var(--gs-text,#f1f3f9)]">Nenhum backup registrado ainda</p>
          <p className="mt-0.5 text-xs text-[var(--gs-muted,#9ca3af)]">
            Snapshots são salvos automaticamente sempre que você baixar arquivos do GitHub.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[var(--gs-border,#1f2430)] border-t border-[var(--gs-border,#1f2430)]">
          {backups.map((snap) => {
            const isConfirming = confirmId === snap.id;
            const isRestoring = restoringId === snap.id;
            const totalFiles =
              snap.counts.overwritten + snap.counts.created + snap.counts.deleted;

            return (
              <div key={snap.id} className="py-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-mono text-xs font-medium text-[var(--gs-text,#f1f3f9)]">
                      {snap.id}
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--gs-muted,#9ca3af)]">
                      <span>{snap.reason === 'rollback' ? 'Pré-rollback' : 'Pré-pull'}</span>
                      {' · '}
                      <span>{formatDateTime(snap.createdAtIso)}</span>
                      {' · '}
                      <span>{snap.actorEmail}</span>
                      {' · '}
                      <span className="font-mono">{snap.branch}</span>@
                      <span className="font-mono">{snap.shortCommitSha}</span>
                      {' · '}
                      <span className="font-mono tabular-nums">{totalFiles} arquivo(s)</span>
                      {' · '}
                      <span className="font-mono tabular-nums">
                        {formatBytesCompact(snap.totalBytes)}
                      </span>
                    </p>
                  </div>
                  {canMutate && !isConfirming ? (
                    <button
                      type="button"
                      disabled={restoringId !== null}
                      onClick={() => {
                        setActionError(null);
                        setConfirmId(snap.id);
                      }}
                      className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-[var(--gs-border,#1f2430)] bg-[var(--gs-surface-high,#1a1e2b)] px-2.5 py-1.5 text-xs font-medium text-[var(--gs-text,#f1f3f9)] transition-colors duration-150 hover:border-[var(--gs-accent,#d4a24c)] disabled:opacity-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Restaurar
                    </button>
                  ) : null}
                </div>

                {isConfirming ? (
                  <div
                    role="alertdialog"
                    aria-label="Confirmar restauração de backup"
                    className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--gs-warn,#fbbf24)]/40 bg-[var(--gs-warn-bg,rgba(245,158,11,0.14))] px-3 py-2 text-xs"
                  >
                    <span className="text-[var(--gs-text,#f1f3f9)]">
                      Restaurar os {totalFiles} arquivo(s) e a âncora anterior? Um backup de segurança do estado atual será criado antes.
                    </span>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        disabled={isRestoring}
                        onClick={() => setConfirmId(null)}
                        className="whitespace-nowrap rounded border border-[var(--gs-border,#1f2430)] bg-[var(--gs-surface,#131620)] px-2.5 py-1 text-xs text-[var(--gs-text,#f1f3f9)]"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        disabled={isRestoring}
                        onClick={() => handleRestore(snap.id)}
                        className="whitespace-nowrap rounded bg-[var(--gs-accent,#d4a24c)] px-2.5 py-1 text-xs font-medium text-[var(--gs-on-accent,#1c1302)] disabled:opacity-50"
                      >
                        {isRestoring ? 'Restaurando...' : 'Confirmar restauração'}
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
