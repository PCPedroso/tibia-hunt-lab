'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Loader2,
  Play,
  RefreshCw,
  Square,
  Terminal,
  XCircle,
} from 'lucide-react';
import type {
  ValidationCheckPublicInfo,
  ValidationCheckResult,
  ValidationRunResponse,
  ValidationRunSnapshot,
} from '../types';

export interface ValidationStripProps {
  checks: ValidationCheckPublicInfo[];
  workspaceFingerprint: string | undefined;
  requireBeforePublish: boolean;
  apiBaseUrl: string;
  getAuthHeaders: () => Promise<Record<string, string>>;
  resultsById: Record<string, ValidationCheckResult>;
  onResultsUpdate: (results: ValidationCheckResult[]) => void;
  pollIntervalMs?: number;
}

const DEFAULT_POLL_INTERVAL_MS = 1500;
const MAX_TRANSIENT_POLL_RETRIES = 4;

const TRANSIENT_GATEWAY_MESSAGE =
  'O servidor de desenvolvimento demorou para responder ou reiniciou durante a validação (HTTP 502). Aguarde alguns segundos e clique em "Verificar status" ou rode uma verificação por vez.';

const SERVER_RESTARTED_MESSAGE =
  'O servidor de desenvolvimento foi reiniciado durante a validação e interrompeu a execução em andamento. Tente rodar novamente (o item "Build Next.js" consome bastante memória quando executado junto ao servidor dev).';

function isTransientGatewayStatus(status: number): boolean {
  return status === 502 || status === 503 || status === 504;
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  const mins = Math.floor(ms / 60_000);
  const secs = Math.round((ms % 60_000) / 1000);
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

export function ValidationStrip({
  checks,
  workspaceFingerprint,
  requireBeforePublish,
  apiBaseUrl,
  getAuthHeaders,
  resultsById,
  onResultsUpdate,
  pollIntervalMs = DEFAULT_POLL_INTERVAL_MS,
}: ValidationStripProps) {
  const [activeRun, setActiveRun] = useState<ValidationRunSnapshot | null>(null);
  const [starting, setStarting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const onResultsUpdateRef = useRef(onResultsUpdate);
  const getAuthHeadersRef = useRef(getAuthHeaders);
  const reportedResultsRef = useRef<Map<string, string>>(new Map());
  const autoExpandedKeyRef = useRef<string | null>(null);
  const wasRunningRef = useRef(false);
  const mutationEpochRef = useRef(0);

  useEffect(() => {
    onResultsUpdateRef.current = onResultsUpdate;
  }, [onResultsUpdate]);

  useEffect(() => {
    getAuthHeadersRef.current = getAuthHeaders;
  }, [getAuthHeaders]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const applyRunSnapshot = useCallback(
    (run: ValidationRunSnapshot | null, options?: { fromPoll?: boolean }) => {
      if (!mountedRef.current) return;

      const previouslyRunning = wasRunningRef.current;
      wasRunningRef.current = run?.status === 'running';
      setActiveRun(run);

      if (!run) {
        if (options?.fromPoll && previouslyRunning) {
          setError(SERVER_RESTARTED_MESSAGE);
        }
        return;
      }

      if (run.results.length > 0) {
        const fresh: ValidationCheckResult[] = [];
        for (const r of run.results) {
          const seenAt = reportedResultsRef.current.get(r.id);
          if (seenAt !== r.ranAtIso) {
            reportedResultsRef.current.set(r.id, r.ranAtIso);
            fresh.push(r);
          }
        }
        if (fresh.length > 0) {
          onResultsUpdateRef.current(fresh);
        }

        const firstFailure = run.results.find(
          (r) => r.status === 'failed' || r.status === 'timeout' || r.status === 'error',
        );
        if (firstFailure) {
          const key = `${run.runId}:${firstFailure.id}`;
          if (autoExpandedKeyRef.current !== key) {
            autoExpandedKeyRef.current = key;
            setExpandedId(firstFailure.id);
          }
        }
      }

      if (run.status === 'error' && run.error) {
        setError(run.error);
      } else {
        setError(null);
      }
    },
    [],
  );

  const pollOnce = useCallback(
    async (opts: {
      silent: boolean;
      fromPoll?: boolean;
    }): Promise<'running' | 'idle' | 'transient-error' | 'fatal-error'> => {
      const epoch = mutationEpochRef.current;
      try {
        const headers = await getAuthHeadersRef.current();
        const res = await fetch(`${apiBaseUrl}/validate`, {
          method: 'GET',
          headers,
          cache: 'no-store',
        });
        if (!mountedRef.current || mutationEpochRef.current !== epoch) return 'idle';

        if (isTransientGatewayStatus(res.status)) {
          return 'transient-error';
        }

        const payload = (await res.json().catch(() => null)) as
          | (ValidationRunResponse & { error?: string })
          | null;
        if (!mountedRef.current || mutationEpochRef.current !== epoch) return 'idle';

        if (!res.ok || !payload || payload.ok !== true) {
          if (!opts.silent) {
            setError(payload?.error ?? `Falha ao consultar validações (HTTP ${res.status}).`);
          }
          return opts.silent ? 'idle' : 'fatal-error';
        }

        applyRunSnapshot(payload.run ?? null, { fromPoll: opts.fromPoll });
        return payload.run?.status === 'running' ? 'running' : 'idle';
      } catch (err) {
        if (!mountedRef.current || mutationEpochRef.current !== epoch) return 'idle';
        if (opts.silent) return 'idle';
        if (opts.fromPoll) return 'transient-error';
        setError(err instanceof Error ? err.message : 'Erro de rede ao consultar validações.');
        return 'fatal-error';
      }
    },
    [apiBaseUrl, applyRunSnapshot],
  );

  const hasChecks = checks.length > 0;
  const isRunRunning = activeRun?.status === 'running';

  useEffect(() => {
    if (!hasChecks) return;
    void pollOnce({ silent: true, fromPoll: false });
  }, [hasChecks, pollOnce]);

  useEffect(() => {
    if (!hasChecks || !isRunRunning) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let transientFailures = 0;

    const schedule = (delayMs: number) => {
      timer = setTimeout(async () => {
        if (cancelled || !mountedRef.current) return;
        const outcome = await pollOnce({ silent: false, fromPoll: true });
        if (cancelled || !mountedRef.current) return;

        if (outcome === 'running') {
          transientFailures = 0;
          schedule(pollIntervalMs);
        } else if (outcome === 'transient-error') {
          transientFailures += 1;
          if (transientFailures <= MAX_TRANSIENT_POLL_RETRIES) {
            schedule(Math.min(4000, pollIntervalMs + transientFailures * 500));
          } else {
            wasRunningRef.current = false;
            setActiveRun(null);
            setError(TRANSIENT_GATEWAY_MESSAGE);
          }
        }
      }, delayMs);
    };

    schedule(pollIntervalMs);

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [hasChecks, isRunRunning, pollIntervalMs, pollOnce]);

  if (!hasChecks) return null;

  const isBusy = starting || isRunRunning || cancelling;
  const fastCheckIds = checks.filter((c) => !c.optional).map((c) => c.id);

  const labelById = new Map(checks.map((c) => [c.id, c.label]));
  const totalInRun = activeRun?.checkIds.length ?? 0;
  const completedInRun = activeRun?.results.length ?? 0;
  const currentStepIndex = Math.min(totalInRun, completedInRun + 1);
  const currentCheckLabel = activeRun?.currentCheckId
    ? (labelById.get(activeRun.currentCheckId) ?? activeRun.currentCheckId)
    : null;

  async function runChecks(checkIds: string[]) {
    if (checkIds.length === 0 || isBusy) return;
    mutationEpochRef.current += 1;
    setStarting(true);
    setError(null);
    try {
      const headers = await getAuthHeadersRef.current();
      const res = await fetch(`${apiBaseUrl}/validate`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ checkIds }),
        cache: 'no-store',
      });
      if (!mountedRef.current) return;

      if (res.status === 409) {
        const outcome = await pollOnce({ silent: false, fromPoll: false });
        if (outcome === 'transient-error') {
          setError(TRANSIENT_GATEWAY_MESSAGE);
        }
        return;
      }

      if (isTransientGatewayStatus(res.status)) {
        setError(TRANSIENT_GATEWAY_MESSAGE);
        return;
      }

      const payload = (await res.json().catch(() => null)) as
        | (ValidationRunResponse & { error?: string })
        | null;
      if (!res.ok || !payload || payload.ok !== true || !payload.run) {
        setError(payload?.error ?? `Falha ao iniciar validações (HTTP ${res.status}).`);
        return;
      }
      mutationEpochRef.current += 1;
      applyRunSnapshot(payload.run, { fromPoll: false });
    } catch (err) {
      if (!mountedRef.current) return;
      setError(err instanceof Error ? err.message : 'Erro de rede ao iniciar validações.');
    } finally {
      if (mountedRef.current) setStarting(false);
    }
  }

  async function handleCancel() {
    if (!isRunRunning || cancelling) return;
    mutationEpochRef.current += 1;
    setCancelling(true);
    setError(null);
    try {
      const headers = await getAuthHeadersRef.current();
      const res = await fetch(`${apiBaseUrl}/validate`, {
        method: 'DELETE',
        headers,
        cache: 'no-store',
      });
      if (!mountedRef.current) return;
      if (isTransientGatewayStatus(res.status)) {
        setError(TRANSIENT_GATEWAY_MESSAGE);
        return;
      }
      const payload = (await res.json().catch(() => null)) as
        | (ValidationRunResponse & { error?: string })
        | null;
      if (!res.ok || !payload || payload.ok !== true) {
        setError(payload?.error ?? `Não foi possível cancelar a validação (HTTP ${res.status}).`);
        return;
      }
      mutationEpochRef.current += 1;
      applyRunSnapshot(payload.run ?? null, { fromPoll: false });
    } catch (err) {
      if (!mountedRef.current) return;
      setError(err instanceof Error ? err.message : 'Erro de rede ao cancelar validação.');
    } finally {
      if (mountedRef.current) setCancelling(false);
    }
  }

  async function handleRefreshStatus() {
    setError(null);
    const outcome = await pollOnce({ silent: false, fromPoll: false });
    if (outcome === 'transient-error' && mountedRef.current) {
      setError(TRANSIENT_GATEWAY_MESSAGE);
    }
  }

  return (
    <div className="space-y-2 border-t border-[var(--gs-border,#1f2430)] pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-medium text-[var(--gs-text,#f1f3f9)]">
          <Terminal className="h-3.5 w-3.5 shrink-0 text-[var(--gs-accent,#d4a24c)]" aria-hidden="true" />
          <span>Validações pré-envio</span>
          <span className="font-normal text-[var(--gs-muted,#9ca3af)]">
            {requireBeforePublish ? 'Obrigatórias' : 'Recomendadas'}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {isRunRunning ? (
            <button
              type="button"
              disabled={cancelling}
              onClick={() => void handleCancel()}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-[var(--gs-danger,#f87171)]/50 bg-[var(--gs-danger-bg,rgba(239,68,68,0.14))] px-2.5 py-1 text-xs font-medium text-[var(--gs-danger,#f87171)] transition-colors duration-150 hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Square className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
              {cancelling ? 'Cancelando...' : 'Cancelar'}
            </button>
          ) : fastCheckIds.length > 0 ? (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void runChecks(fastCheckIds)}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-[var(--gs-border,#1f2430)] bg-[var(--gs-surface-high,#1a1e2b)] px-2.5 py-1 text-xs font-medium text-[var(--gs-text,#f1f3f9)] transition-colors duration-150 hover:border-[var(--gs-accent,#d4a24c)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Play className="h-3 w-3" aria-hidden="true" />
              {starting ? 'Iniciando...' : 'Executar rápidas'}
            </button>
          ) : null}
        </div>
      </div>

      {isRunRunning ? (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2 text-[11px] text-[var(--gs-info,#60a5fa)]"
        >
          <Loader2 className="h-3 w-3 shrink-0 animate-spin" aria-hidden="true" />
          <span>
            {currentCheckLabel
              ? `Executando ${currentStepIndex} de ${totalInRun}: ${currentCheckLabel}...`
              : 'Preparando análise do workspace...'}
          </span>
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="flex flex-wrap items-start justify-between gap-2 rounded-md border border-[var(--gs-danger,#f87171)]/40 bg-[var(--gs-danger-bg,rgba(239,68,68,0.14))] px-2.5 py-2 text-xs text-[var(--gs-danger,#f87171)]"
        >
          <span className="min-w-0 flex-1 leading-4">{error}</span>
          <button
            type="button"
            onClick={() => void handleRefreshStatus()}
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-[var(--gs-danger,#f87171)]/40 px-2 py-0.5 text-[11px] font-medium hover:bg-[var(--gs-surface,#131620)]"
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            Verificar status
          </button>
        </div>
      ) : null}

      <div className="divide-y divide-[var(--gs-border,#1f2430)] rounded-md border border-[var(--gs-border,#1f2430)] bg-[var(--gs-bg,#0c0e14)]">
        {checks.map((check) => {
          const runResult = activeRun?.results.find((r) => r.id === check.id);
          const inCurrentRun = Boolean(isRunRunning && activeRun?.checkIds.includes(check.id));
          const isCurrent = Boolean(isRunRunning && activeRun?.currentCheckId === check.id);
          const isQueued = Boolean(inCurrentRun && !isCurrent && !runResult);
          const result = inCurrentRun && !runResult ? undefined : (runResult ?? resultsById[check.id]);

          const isStale = Boolean(
            result &&
              result.status === 'passed' &&
              workspaceFingerprint &&
              result.workspaceFingerprint !== workspaceFingerprint,
          );
          const hasLog = Boolean(result && (result.output || result.status !== 'passed'));
          const isExpanded = expandedId === check.id && hasLog;

          let statusText: string | null = null;
          let statusTone = 'text-[var(--gs-muted,#9ca3af)]';
          if (isCurrent) {
            statusText = 'Executando...';
            statusTone = 'text-[var(--gs-info,#60a5fa)]';
          } else if (isQueued) {
            statusText = 'Na fila';
            statusTone = 'text-[var(--gs-muted,#9ca3af)]';
          } else if (result) {
            if (result.status === 'passed') {
              statusText = isStale ? 'Desatualizado' : 'Aprovado';
              statusTone = isStale
                ? 'text-[var(--gs-warn,#fbbf24)]'
                : 'text-[var(--gs-ok,#34d399)]';
            } else if (result.status === 'cancelled') {
              statusText = 'Cancelado';
              statusTone = 'text-[var(--gs-warn,#fbbf24)]';
            } else if (result.status === 'timeout') {
              statusText = 'Tempo esgotado';
              statusTone = 'text-[var(--gs-danger,#f87171)]';
            } else if (result.status === 'error') {
              statusText = 'Erro ao iniciar';
              statusTone = 'text-[var(--gs-danger,#f87171)]';
            } else {
              statusText = `Falhou (código ${result.exitCode ?? '?'})`;
              statusTone = 'text-[var(--gs-danger,#f87171)]';
            }
          }

          return (
            <div key={check.id}>
              <div className="flex min-h-[44px] items-start justify-between gap-3 px-3 py-2">
                <div className="flex min-w-0 flex-1 items-start gap-2.5">
                  <span className="mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center">
                    {isCurrent ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--gs-info,#60a5fa)]" aria-hidden="true" />
                    ) : isQueued ? (
                      <Clock className="h-3.5 w-3.5 text-[var(--gs-muted,#9ca3af)]" aria-hidden="true" />
                    ) : result?.status === 'passed' ? (
                      <CheckCircle2
                        className={`h-3.5 w-3.5 ${
                          isStale ? 'text-[var(--gs-warn,#fbbf24)]' : 'text-[var(--gs-ok,#34d399)]'
                        }`}
                        aria-hidden="true"
                      />
                    ) : result?.status === 'cancelled' ? (
                      <Ban className="h-3.5 w-3.5 text-[var(--gs-warn,#fbbf24)]" aria-hidden="true" />
                    ) : result ? (
                      <XCircle className="h-3.5 w-3.5 text-[var(--gs-danger,#f87171)]" aria-hidden="true" />
                    ) : (
                      <span
                        className="h-2 w-2 rounded-full bg-[var(--gs-border,#1f2430)]"
                        aria-hidden="true"
                      />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className="text-xs font-medium text-[var(--gs-text,#f1f3f9)]">
                        {check.label}
                      </span>
                      {check.optional ? (
                        <span className="text-[11px] text-[var(--gs-muted,#9ca3af)]">Opcional</span>
                      ) : null}
                      {statusText ? (
                        <span className={`text-[11px] font-medium ${statusTone}`}>
                          {statusText}
                          {result ? (
                            <span className="ml-1 font-mono font-normal text-[var(--gs-muted,#9ca3af)] tabular-nums">
                              · {formatDuration(result.durationMs)}
                            </span>
                          ) : null}
                        </span>
                      ) : null}
                    </div>
                    {check.description ? (
                      <p className="mt-0.5 text-[11px] leading-4 text-[var(--gs-muted,#9ca3af)]">
                        {check.description}
                      </p>
                    ) : null}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5 pt-0.5">
                  {hasLog ? (
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : check.id)}
                      className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] text-[var(--gs-muted,#9ca3af)] hover:text-[var(--gs-text,#f1f3f9)]"
                    >
                      {isExpanded ? (
                        <ChevronDown className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <ChevronRight className="h-3 w-3" aria-hidden="true" />
                      )}
                      Log
                    </button>
                  ) : null}
                  <button
                    type="button"
                    disabled={isBusy}
                    aria-label={`Rodar ${check.label}`}
                    onClick={() => void runChecks([check.id])}
                    className="shrink-0 whitespace-nowrap rounded border border-[var(--gs-border,#1f2430)] px-2 py-0.5 text-[11px] text-[var(--gs-text,#f1f3f9)] transition-colors duration-150 hover:bg-[var(--gs-surface-high,#1a1e2b)] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Rodar
                  </button>
                </div>
              </div>
              {isExpanded && result ? (
                <div className="border-t border-[var(--gs-border,#1f2430)] bg-[var(--gs-surface,#131620)] px-3 py-2">
                  {result.truncated ? (
                    <div className="mb-1 flex items-center gap-1 text-[11px] text-[var(--gs-warn,#fbbf24)]">
                      <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span>Exibindo apenas os últimos 32 KiB da saída.</span>
                    </div>
                  ) : null}
                  <pre className="max-h-56 overflow-auto whitespace-pre-wrap break-words font-mono text-[11px] leading-4 text-[var(--gs-muted,#9ca3af)]">
                    {result.output || 'O comando encerrou sem gravar saída no terminal.'}
                  </pre>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
