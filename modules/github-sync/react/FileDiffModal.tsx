'use client';

import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, FileCode2, X } from 'lucide-react';
import type { FileDiffResponse, FileDiffViewKey } from '../types';

export interface FileDiffModalProps {
  open: boolean;
  filePath: string | null;
  branch: string;
  apiBaseUrl: string;
  getAuthHeaders: () => Promise<Record<string, string>>;
  onClose: () => void;
}

const VIEW_LABELS: Array<{ key: FileDiffViewKey; label: string }> = [
  { key: 'remote-vs-local', label: 'Remoto vs. Local' },
  { key: 'base-vs-local', label: 'Base vs. Local' },
  { key: 'base-vs-remote', label: 'Base vs. Remoto' },
  { key: 'merged-vs-local', label: 'Mesclado vs. Local' },
  { key: 'merged-vs-remote', label: 'Mesclado vs. Remoto' },
];

interface LoadedState {
  requestKey: string | null;
  data: FileDiffResponse | null;
  error: string | null;
}

export function formatBytesCompact(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function FileDiffModal({
  open,
  filePath,
  branch,
  apiBaseUrl,
  getAuthHeaders,
  onClose,
}: FileDiffModalProps) {
  const requestKey = open && filePath ? `${branch}::${filePath}` : null;
  const [loaded, setLoaded] = useState<LoadedState>({
    requestKey: null,
    data: null,
    error: null,
  });
  const [selectedView, setSelectedView] = useState<FileDiffViewKey>('remote-vs-local');

  useEffect(() => {
    if (!requestKey || !filePath) return;
    let cancelled = false;
    (async () => {
      try {
        const headers = await getAuthHeaders();
        const params = new URLSearchParams({ path: filePath, branch });
        const res = await fetch(`${apiBaseUrl}/file-diff?${params.toString()}`, {
          headers,
          cache: 'no-store',
        });
        const payload = (await res.json().catch(() => null)) as
          | (FileDiffResponse & { error?: string })
          | null;
        if (cancelled) return;
        if (!res.ok || !payload || payload.ok !== true) {
          setLoaded({
            requestKey,
            data: null,
            error: payload?.error ?? `Falha ao carregar diff (HTTP ${res.status}).`,
          });
          return;
        }
        setLoaded({ requestKey, data: payload, error: null });
      } catch (err) {
        if (cancelled) return;
        setLoaded({
          requestKey,
          data: null,
          error: err instanceof Error ? err.message : 'Erro de rede ao carregar diff.',
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [requestKey, filePath, branch, apiBaseUrl, getAuthHeaders]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const data = loaded.requestKey === requestKey ? loaded.data : null;
  const error = loaded.requestKey === requestKey ? loaded.error : null;
  const loading = Boolean(requestKey) && loaded.requestKey !== requestKey;

  const availableViews = useMemo(() => {
    if (!data) return [];
    return VIEW_LABELS.filter((v) => data.views[v.key] !== null);
  }, [data]);

  const activeViewKey: FileDiffViewKey = useMemo(() => {
    if (availableViews.some((v) => v.key === selectedView)) return selectedView;
    return availableViews[0]?.key ?? 'remote-vs-local';
  }, [availableViews, selectedView]);

  const activeDiff = data ? data.views[activeViewKey] : null;

  if (!open || !filePath) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-6"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="gs-file-diff-title"
        className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-lg border border-[var(--gs-border,#1f2430)] bg-[var(--gs-surface,#131620)] text-[var(--gs-text,#f1f3f9)] shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--gs-border,#1f2430)] px-4 py-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <FileCode2 className="h-4 w-4 shrink-0 text-[var(--gs-accent,#d4a24c)]" aria-hidden="true" />
              <h3
                id="gs-file-diff-title"
                className="truncate font-mono text-sm font-medium"
                title={filePath}
              >
                {filePath}
              </h3>
            </div>
            <p className="mt-1 text-xs text-[var(--gs-muted,#9ca3af)]">
              Branch <span className="font-mono">{branch}</span>
              {data ? (
                <>
                  {' · '}
                  <span className="font-mono tabular-nums">{formatBytesCompact(data.sizeBytes)}</span>
                  {activeDiff ? (
                    <>
                      {' · '}
                      <span className="font-mono tabular-nums text-[var(--gs-ok,#34d399)]">
                        +{activeDiff.additions}
                      </span>{' '}
                      <span className="font-mono tabular-nums text-[var(--gs-danger,#f87171)]">
                        -{activeDiff.deletions}
                      </span>
                    </>
                  ) : null}
                  {data.mergeConflicts > 0 ? (
                    <>
                      {' · '}
                      <span className="text-[var(--gs-danger,#f87171)]">
                        {data.mergeConflicts} conflito(s) no merge
                      </span>
                    </>
                  ) : null}
                </>
              ) : null}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar visualização de diff"
            className="shrink-0 rounded-md border border-[var(--gs-border,#1f2430)] p-1.5 text-[var(--gs-muted,#9ca3af)] transition-colors duration-150 hover:bg-[var(--gs-surface-high,#1a1e2b)] hover:text-[var(--gs-text,#f1f3f9)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {availableViews.length > 0 ? (
          <div
            role="tablist"
            aria-label="Comparações disponíveis"
            className="flex flex-wrap items-center gap-1 border-b border-[var(--gs-border,#1f2430)] bg-[var(--gs-bg,#0c0e14)] px-4 py-2"
          >
            {availableViews.map((view) => {
              const isActive = view.key === activeViewKey;
              return (
                <button
                  key={view.key}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setSelectedView(view.key)}
                  className={`whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors duration-150 ${
                    isActive
                      ? 'border border-[var(--gs-border,#1f2430)] bg-[var(--gs-surface-high,#1a1e2b)] text-[var(--gs-text,#f1f3f9)]'
                      : 'border border-transparent text-[var(--gs-muted,#9ca3af)] hover:text-[var(--gs-text,#f1f3f9)]'
                  }`}
                >
                  {view.label}
                </button>
              );
            })}
          </div>
        ) : null}

        {data && data.eolOnlyDiff ? (
          <div className="border-b border-[var(--gs-border,#1f2430)] bg-[var(--gs-warn-bg,rgba(245,158,11,0.14))] px-4 py-2 text-xs text-[var(--gs-warn,#fbbf24)]">
            Diferença apenas de fim de linha (CRLF vs LF). O conteúdo textual do arquivo é idêntico entre local e remoto.
          </div>
        ) : null}

        {data && data.policyNotes.length > 0 ? (
          <div className="border-b border-[var(--gs-border,#1f2430)] bg-[var(--gs-info-bg,rgba(59,130,246,0.14))] px-4 py-2 text-xs text-[var(--gs-text,#f1f3f9)]">
            <span className="font-medium text-[var(--gs-info,#60a5fa)]">Política aplicada:</span>{' '}
            {data.policyNotes.join(' · ')}
          </div>
        ) : null}

        <div className="flex-1 overflow-auto bg-[var(--gs-bg,#0c0e14)]">
          {loading ? (
            <div className="space-y-2 p-4" aria-busy="true">
              <div className="h-4 w-2/3 animate-pulse rounded bg-[var(--gs-surface-high,#1a1e2b)]" />
              <div className="h-4 w-full animate-pulse rounded bg-[var(--gs-surface-high,#1a1e2b)]" />
              <div className="h-4 w-5/6 animate-pulse rounded bg-[var(--gs-surface-high,#1a1e2b)]" />
              <div className="h-4 w-3/4 animate-pulse rounded bg-[var(--gs-surface-high,#1a1e2b)]" />
            </div>
          ) : error ? (
            <div className="flex items-start gap-2.5 p-5 text-sm text-[var(--gs-danger,#f87171)]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : data?.isBinary ? (
            <div className="p-8 text-center text-sm text-[var(--gs-muted,#9ca3af)]">
              Arquivo binário ({formatBytesCompact(data.sizeBytes)}). A visualização linha a linha não está disponível para este formato.
            </div>
          ) : data?.tooLarge ? (
            <div className="p-8 text-center text-sm text-[var(--gs-muted,#9ca3af)]">
              Arquivo grande demais para diff interativo ({formatBytesCompact(data.sizeBytes)}).
            </div>
          ) : !activeDiff || activeDiff.hunks.length === 0 ? (
            <div className="p-8 text-center text-sm text-[var(--gs-muted,#9ca3af)]">
              Nenhuma diferença textual nesta visão.
            </div>
          ) : (
            <div className="font-mono text-xs leading-5">
              {activeDiff.truncated ? (
                <div className="border-b border-[var(--gs-border,#1f2430)] bg-[var(--gs-warn-bg,rgba(245,158,11,0.14))] px-4 py-1.5 text-[var(--gs-warn,#fbbf24)]">
                  Visualização truncada por tamanho para manter o navegador responsivo.
                </div>
              ) : null}
              <table className="w-full border-collapse">
                <tbody>
                  {activeDiff.hunks.map((hunk, hIdx) => (
                    <HunkRows key={`${hIdx}-${hunk.oldStart}-${hunk.newStart}`} hunk={hunk} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function HunkRows({
  hunk,
}: {
  hunk: NonNullable<FileDiffResponse['views'][FileDiffViewKey]>['hunks'][number];
}) {
  return (
    <>
      <tr className="bg-[var(--gs-surface,#131620)] text-[var(--gs-muted,#9ca3af)]">
        <td
          colSpan={4}
          className="border-y border-[var(--gs-border,#1f2430)] px-3 py-1 text-[11px] tabular-nums"
        >
          @@ -{hunk.oldStart},{hunk.oldCount} +{hunk.newStart},{hunk.newCount} @@
        </td>
      </tr>
      {hunk.lines.map((line, lIdx) => {
        const rowClass =
          line.type === 'add'
            ? 'bg-[var(--gs-ok-bg,rgba(16,185,129,0.14))]'
            : line.type === 'remove'
              ? 'bg-[var(--gs-danger-bg,rgba(239,68,68,0.14))]'
              : '';
        const marker = line.type === 'add' ? '+' : line.type === 'remove' ? '-' : ' ';
        const markerClass =
          line.type === 'add'
            ? 'text-[var(--gs-ok,#34d399)]'
            : line.type === 'remove'
              ? 'text-[var(--gs-danger,#f87171)]'
              : 'text-[var(--gs-muted,#9ca3af)]';
        return (
          <tr key={`${lIdx}-${line.oldLine ?? 'n'}-${line.newLine ?? 'n'}`} className={rowClass}>
            <td className="w-11 select-none border-r border-[var(--gs-border,#1f2430)] px-2 text-right text-[11px] text-[var(--gs-muted,#9ca3af)] tabular-nums">
              {line.oldLine ?? ''}
            </td>
            <td className="w-11 select-none border-r border-[var(--gs-border,#1f2430)] px-2 text-right text-[11px] text-[var(--gs-muted,#9ca3af)] tabular-nums">
              {line.newLine ?? ''}
            </td>
            <td className={`w-5 select-none pl-2 text-center ${markerClass}`}>{marker}</td>
            <td className="whitespace-pre-wrap break-all pr-4">{line.content || ' '}</td>
          </tr>
        );
      })}
    </>
  );
}
