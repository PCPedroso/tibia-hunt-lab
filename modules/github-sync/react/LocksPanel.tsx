'use client';

import { useState } from 'react';
import { AlertTriangle, Lock, RefreshCw, Unlock } from 'lucide-react';
import type { FileLockEntry } from '../types';

export interface LocksPanelProps {
  locks: FileLockEntry[];
  status: 'ok' | 'unavailable' | 'no-token';
  loading: boolean;
  error: string | null;
  currentActorEmail: string;
  canMutate: boolean;
  apiBaseUrl: string;
  getAuthHeaders: () => Promise<Record<string, string>>;
  onRefresh: () => void;
  onLocksUpdated: (locks: FileLockEntry[]) => void;
}

const TTL_OPTIONS = [
  { value: 30, label: '30 min' },
  { value: 60, label: '1 hora' },
  { value: 120, label: '2 horas' },
  { value: 240, label: '4 horas' },
  { value: 480, label: '8 horas' },
  { value: 1440, label: '24 horas' },
];

function formatExpiry(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return iso;
  const diffMin = Math.round((ts - Date.now()) / 60_000);
  if (diffMin <= 0) return 'expirando';
  if (diffMin < 60) return `expira em ${diffMin} min`;
  const hours = Math.floor(diffMin / 60);
  const rem = diffMin % 60;
  return rem > 0 ? `expira em ${hours}h ${rem}m` : `expira em ${hours}h`;
}

export function LocksPanel({
  locks,
  status,
  loading,
  error,
  currentActorEmail,
  canMutate,
  apiBaseUrl,
  getAuthHeaders,
  onRefresh,
  onLocksUpdated,
}: LocksPanelProps) {
  const [newPath, setNewPath] = useState('');
  const [reason, setReason] = useState('');
  const [ttlMinutes, setTtlMinutes] = useState(120);
  const [busyPath, setBusyPath] = useState<string | null>(null);
  const [forceConfirmPath, setForceConfirmPath] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const actorNorm = currentActorEmail.trim().toLowerCase();

  async function handleAcquire(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newPath.trim();
    if (!trimmed) return;
    setBusyPath('__new__');
    setActionError(null);
    setActionNotice(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`${apiBaseUrl}/locks`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          paths: [trimmed],
          ttlMinutes,
          ...(reason.trim() ? { reason: reason.trim() } : {}),
        }),
        cache: 'no-store',
      });
      const payload = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        locks?: FileLockEntry[];
        conflicts?: FileLockEntry[];
      } | null;
      if (!res.ok || !payload?.ok) {
        setActionError(payload?.error ?? `Falha ao reservar arquivo (HTTP ${res.status}).`);
        return;
      }
      if (payload.locks) onLocksUpdated(payload.locks);
      if (payload.conflicts && payload.conflicts.length > 0) {
        setActionError(
          `Arquivo já reservado por ${payload.conflicts[0].owner}.`,
        );
      } else {
        setActionNotice(`Reserva criada para ${trimmed}.`);
        setNewPath('');
        setReason('');
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Erro de rede ao reservar arquivo.');
    } finally {
      setBusyPath(null);
    }
  }

  async function handleRenew(filePath: string) {
    setBusyPath(filePath);
    setActionError(null);
    setActionNotice(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`${apiBaseUrl}/locks`, {
        method: 'PATCH',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ paths: [filePath], ttlMinutes }),
        cache: 'no-store',
      });
      const payload = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        locks?: FileLockEntry[];
      } | null;
      if (!res.ok || !payload?.ok) {
        setActionError(payload?.error ?? `Falha ao renovar reserva (HTTP ${res.status}).`);
        return;
      }
      if (payload.locks) onLocksUpdated(payload.locks);
      setActionNotice(`Reserva renovada para ${filePath}.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Erro de rede ao renovar reserva.');
    } finally {
      setBusyPath(null);
    }
  }

  async function handleRelease(filePath: string, force: boolean) {
    setBusyPath(filePath);
    setActionError(null);
    setActionNotice(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`${apiBaseUrl}/locks`, {
        method: 'DELETE',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ paths: [filePath], force }),
        cache: 'no-store',
      });
      const payload = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        locks?: FileLockEntry[];
      } | null;
      if (!res.ok || !payload?.ok) {
        setActionError(payload?.error ?? `Falha ao liberar reserva (HTTP ${res.status}).`);
        return;
      }
      if (payload.locks) onLocksUpdated(payload.locks);
      setForceConfirmPath(null);
      setActionNotice(`Reserva liberada para ${filePath}.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Erro de rede ao liberar reserva.');
    } finally {
      setBusyPath(null);
    }
  }

  return (
    <div className="space-y-4 rounded-lg border border-[var(--gs-border,#1f2430)] bg-[var(--gs-surface,#131620)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-medium text-[var(--gs-text,#f1f3f9)]">
            Reservas temporárias de arquivos
          </h3>
          <p className="text-xs text-[var(--gs-muted,#9ca3af)]">
            Sinalizam para a equipe quem está editando cada arquivo (armazenadas no GitHub em <span className="font-mono">refs/notes/sync-locks</span>).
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

      {status === 'no-token' ? (
        <div className="rounded-md border border-[var(--gs-border,#1f2430)] bg-[var(--gs-bg,#0c0e14)] px-3 py-3 text-xs text-[var(--gs-muted,#9ca3af)]">
          Configure <span className="font-mono">GITHUB_TOKEN</span> no servidor para consultar ou criar reservas de arquivos entre desenvolvedores.
        </div>
      ) : null}

      {status === 'unavailable' ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-[var(--gs-warn,#fbbf24)]/40 bg-[var(--gs-warn-bg,rgba(245,158,11,0.14))] px-3 py-2 text-xs text-[var(--gs-warn,#fbbf24)]"
        >
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>Serviço de reservas temporariamente indisponível. {error ?? ''}</span>
        </div>
      ) : null}

      {actionError ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-[var(--gs-danger,#f87171)]/40 bg-[var(--gs-danger-bg,rgba(239,68,68,0.14))] px-3 py-2 text-xs text-[var(--gs-danger,#f87171)]"
        >
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{actionError}</span>
        </div>
      ) : null}

      {actionNotice ? (
        <div className="rounded-md border border-[var(--gs-ok,#34d399)]/40 bg-[var(--gs-ok-bg,rgba(16,185,129,0.14))] px-3 py-2 text-xs text-[var(--gs-ok,#34d399)]">
          {actionNotice}
        </div>
      ) : null}

      {canMutate && status === 'ok' ? (
        <form
          onSubmit={handleAcquire}
          className="grid grid-cols-1 gap-2 border-t border-[var(--gs-border,#1f2430)] pt-3 sm:grid-cols-12"
        >
          <div className="sm:col-span-5">
            <label htmlFor="gs-lock-path" className="mb-1 block text-[11px] text-[var(--gs-muted,#9ca3af)]">
              Caminho do arquivo
            </label>
            <input
              id="gs-lock-path"
              type="text"
              value={newPath}
              onChange={(e) => setNewPath(e.target.value)}
              placeholder="ex: lib/server/config.ts"
              className="w-full rounded-md border border-[var(--gs-border,#1f2430)] bg-[var(--gs-bg,#0c0e14)] px-2.5 py-1.5 font-mono text-xs text-[var(--gs-text,#f1f3f9)] outline-none focus:border-[var(--gs-accent,#d4a24c)]"
            />
          </div>
          <div className="sm:col-span-3">
            <label htmlFor="gs-lock-reason" className="mb-1 block text-[11px] text-[var(--gs-muted,#9ca3af)]">
              Motivo (opcional)
            </label>
            <input
              id="gs-lock-reason"
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={200}
              placeholder="Refatoração da API"
              className="w-full rounded-md border border-[var(--gs-border,#1f2430)] bg-[var(--gs-bg,#0c0e14)] px-2.5 py-1.5 text-xs text-[var(--gs-text,#f1f3f9)] outline-none focus:border-[var(--gs-accent,#d4a24c)]"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="gs-lock-ttl" className="mb-1 block text-[11px] text-[var(--gs-muted,#9ca3af)]">
              Duração
            </label>
            <select
              id="gs-lock-ttl"
              value={ttlMinutes}
              onChange={(e) => setTtlMinutes(Number(e.target.value))}
              className="w-full rounded-md border border-[var(--gs-border,#1f2430)] bg-[var(--gs-bg,#0c0e14)] px-2 py-1.5 text-xs text-[var(--gs-text,#f1f3f9)] outline-none focus:border-[var(--gs-accent,#d4a24c)]"
            >
              {TTL_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end sm:col-span-2">
            <button
              type="submit"
              disabled={busyPath !== null || !newPath.trim()}
              className="inline-flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-[var(--gs-accent,#d4a24c)] px-3 py-1.5 text-xs font-medium text-[var(--gs-on-accent,#1c1302)] transition-opacity duration-150 hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Lock className="h-3.5 w-3.5" />
              Reservar
            </button>
          </div>
        </form>
      ) : null}

      {status === 'ok' ? (
        locks.length === 0 ? (
          <div className="flex flex-col items-center justify-center border-t border-[var(--gs-border,#1f2430)] py-8 text-center">
            <Unlock className="h-6 w-6 text-[var(--gs-muted,#9ca3af)]" aria-hidden="true" />
            <p className="mt-2 text-sm text-[var(--gs-text,#f1f3f9)]">Nenhuma reserva ativa</p>
            <p className="mt-0.5 text-xs text-[var(--gs-muted,#9ca3af)]">
              Reservas expiram automaticamente quando o prazo escolhido termina.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[var(--gs-border,#1f2430)] border-t border-[var(--gs-border,#1f2430)]">
            {locks.map((lock) => {
              const isOwn = lock.owner.trim().toLowerCase() === actorNorm;
              const busy = busyPath === lock.path;
              const confirmingForce = forceConfirmPath === lock.path;

              return (
                <div key={lock.path} className="py-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-mono text-xs font-medium text-[var(--gs-text,#f1f3f9)]">
                        {lock.path}
                      </p>
                      <p className="mt-0.5 text-xs text-[var(--gs-muted,#9ca3af)]">
                        <span className={isOwn ? 'text-[var(--gs-info,#60a5fa)]' : 'text-[var(--gs-warn,#fbbf24)]'}>
                          {isOwn ? 'Reservado por você' : lock.owner}
                        </span>
                        {' · '}
                        <span>{formatExpiry(lock.expiresAtIso)}</span>
                        {lock.reason ? (
                          <>
                            {' · '}
                            <span>{lock.reason}</span>
                          </>
                        ) : null}
                      </p>
                    </div>
                    {canMutate && !confirmingForce ? (
                      <div className="flex shrink-0 items-center gap-1.5">
                        {isOwn ? (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleRenew(lock.path)}
                              className="whitespace-nowrap rounded border border-[var(--gs-border,#1f2430)] px-2 py-1 text-[11px] text-[var(--gs-text,#f1f3f9)] hover:bg-[var(--gs-surface-high,#1a1e2b)] disabled:opacity-50"
                            >
                              Renovar
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleRelease(lock.path, false)}
                              className="whitespace-nowrap rounded border border-[var(--gs-border,#1f2430)] px-2 py-1 text-[11px] text-[var(--gs-text,#f1f3f9)] hover:bg-[var(--gs-surface-high,#1a1e2b)] disabled:opacity-50"
                            >
                              Liberar
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setForceConfirmPath(lock.path)}
                            className="whitespace-nowrap rounded border border-[var(--gs-warn,#fbbf24)]/40 px-2 py-1 text-[11px] text-[var(--gs-warn,#fbbf24)] hover:bg-[var(--gs-warn-bg,rgba(245,158,11,0.14))] disabled:opacity-50"
                          >
                            Forçar liberação
                          </button>
                        )}
                      </div>
                    ) : null}
                  </div>
                  {confirmingForce ? (
                    <div
                      role="alertdialog"
                      className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--gs-warn,#fbbf24)]/40 bg-[var(--gs-warn-bg,rgba(245,158,11,0.14))] px-3 py-1.5 text-xs"
                    >
                      <span>Liberar a reserva de {lock.owner}?</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setForceConfirmPath(null)}
                          className="rounded border border-[var(--gs-border,#1f2430)] bg-[var(--gs-surface,#131620)] px-2 py-0.5 text-xs"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleRelease(lock.path, true)}
                          className="rounded bg-[var(--gs-danger,#f87171)] px-2 py-0.5 text-xs font-medium text-white disabled:opacity-50"
                        >
                          Confirmar
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )
      ) : null}
    </div>
  );
}
