'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, Copy, FileCode2, X } from 'lucide-react';
import type { FileDiffResponse, FileDiffViewKey } from '../types';

export interface FileDiffModalProps {
  open: boolean;
  filePath: string | null;
  branch: string;
  apiBaseUrl: string;
  getAuthHeaders: () => Promise<Record<string, string>>;
  onClose: () => void;
}

const VIEW_LABELS: Array<{
  key: FileDiffViewKey;
  label: string;
  oldSide: string;
  newSide: string;
}> = [
  { key: 'remote-vs-local', label: 'Remoto vs. Local', oldSide: 'REMOTE', newSide: 'LOCAL' },
  { key: 'base-vs-local', label: 'Base vs. Local', oldSide: 'BASE', newSide: 'LOCAL' },
  { key: 'base-vs-remote', label: 'Base vs. Remoto', oldSide: 'BASE', newSide: 'REMOTE' },
  { key: 'merged-vs-local', label: 'Mesclado vs. Local', oldSide: 'LOCAL', newSide: 'MERGED' },
  { key: 'merged-vs-remote', label: 'Mesclado vs. Remoto', oldSide: 'REMOTE', newSide: 'MERGED' },
];

type DiffViewData = NonNullable<FileDiffResponse['views'][FileDiffViewKey]>;

export function formatDiffViewForCopy(
  filePath: string,
  viewKey: FileDiffViewKey,
  diffView: DiffViewData,
): string {
  const meta = VIEW_LABELS.find((v) => v.key === viewKey) ?? {
    key: viewKey,
    label: viewKey,
    oldSide: 'OLD',
    newSide: 'NEW',
  };
  const lines: string[] = [
    `### ${meta.label} (\`--- ${meta.oldSide}\` / \`+++ ${meta.newSide}\` · +${diffView.additions} -${diffView.deletions})`,
  ];
  if (diffView.truncated) {
    lines.push('> Warning: diff truncated by server due to file size.');
  }
  if (diffView.hunks.length === 0) {
    lines.push('_No textual differences in this view._');
    return lines.join('\n');
  }
  lines.push('```diff');
  lines.push(`--- a/${filePath} (${meta.oldSide})`);
  lines.push(`+++ b/${filePath} (${meta.newSide})`);
  for (const hunk of diffView.hunks) {
    lines.push(`@@ -${hunk.oldStart},${hunk.oldCount} +${hunk.newStart},${hunk.newCount} @@`);
    for (const line of hunk.lines) {
      const prefix = line.type === 'add' ? '+' : line.type === 'remove' ? '-' : ' ';
      lines.push(`${prefix}${line.content}`);
    }
  }
  lines.push('```');
  return lines.join('\n');
}

export function formatAllDiffViewsForCopy(
  filePath: string,
  branch: string,
  data: FileDiffResponse,
): string {
  const header: string[] = [
    `## Diff Analysis: \`${filePath}\``,
    `- Branch: \`${branch}\``,
    `- Size: ${formatBytesCompact(data.sizeBytes)}`,
    `- Merge conflicts: ${data.mergeConflicts}`,
  ];
  if (data.eolOnlyDiff) {
    header.push('- EOL-only difference: yes (CRLF vs LF)');
  }
  if (data.policyNotes.length > 0) {
    header.push(`- Policy notes: ${data.policyNotes.join(' | ')}`);
  }

  const sections: string[] = [header.join('\n')];
  const preferredOrder: FileDiffViewKey[] = [
    'base-vs-local',
    'base-vs-remote',
    'remote-vs-local',
    'merged-vs-local',
    'merged-vs-remote',
  ];

  for (const key of preferredOrder) {
    const view = data.views[key];
    if (!view) continue;
    sections.push(formatDiffViewForCopy(filePath, key, view));
  }

  return sections.join('\n\n');
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below for sandboxed iframes
    }
  }
  if (typeof document === 'undefined') return false;
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.pointerEvents = 'none';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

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
  const [copiedTarget, setCopiedTarget] = useState<'view' | 'all' | 'error' | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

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
  const canCopyText = Boolean(data && !data.isBinary && !data.tooLarge && activeDiff);

  async function handleCopy(mode: 'view' | 'all') {
    if (!filePath || !data) return;
    const content =
      mode === 'all'
        ? formatAllDiffViewsForCopy(filePath, branch, data)
        : activeDiff
          ? formatDiffViewForCopy(filePath, activeViewKey, activeDiff)
          : '';
    if (!content) return;
    const ok = await copyTextToClipboard(content);
    setCopiedTarget(ok ? mode : 'error');
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedTarget(null);
      copyTimerRef.current = null;
    }, 2200);
  }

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
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--gs-border,#1f2430)] bg-[var(--gs-bg,#0c0e14)] px-4 py-2">
            <div
              role="tablist"
              aria-label="Comparações disponíveis"
              className="flex flex-wrap items-center gap-1"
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

            {canCopyText ? (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleCopy('view')}
                  title="Copiar a visão atual em formato diff com marcações + / - e cabeçalhos @@"
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-[var(--gs-border,#1f2430)] bg-[var(--gs-surface,#131620)] px-2.5 py-1 text-xs font-medium text-[var(--gs-text,#f1f3f9)] transition-colors hover:border-[var(--gs-accent,#d4a24c)] cursor-pointer"
                >
                  {copiedTarget === 'view' ? (
                    <Check className="h-3.5 w-3.5 text-[var(--gs-ok,#34d399)]" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 text-[var(--gs-muted,#9ca3af)]" aria-hidden="true" />
                  )}
                  <span>
                    {copiedTarget === 'view'
                      ? 'Copiado!'
                      : copiedTarget === 'error'
                        ? 'Erro ao copiar'
                        : 'Copiar visão'}
                  </span>
                </button>
                {availableViews.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => void handleCopy('all')}
                    title="Copiar todas as visões disponíveis (Base vs. Local, Base vs. Remoto, Remoto vs. Local e Mesclado) estruturadas em Markdown + diff"
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-[var(--gs-accent,#d4a24c)]/50 bg-[var(--gs-accent,#d4a24c)]/10 px-2.5 py-1 text-xs font-semibold text-[var(--gs-accent,#d4a24c)] transition-colors hover:bg-[var(--gs-accent,#d4a24c)]/20 cursor-pointer"
                  >
                    {copiedTarget === 'all' ? (
                      <Check className="h-3.5 w-3.5 text-[var(--gs-ok,#34d399)]" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{copiedTarget === 'all' ? 'Tudo copiado!' : 'Copiar tudo (diff)'}</span>
                  </button>
                ) : null}
              </div>
            ) : null}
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
