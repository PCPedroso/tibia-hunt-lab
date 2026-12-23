'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  FileText,
  FolderOpen,
  FolderSync,
  Image as ImageIcon,
  RefreshCw,
} from 'lucide-react';
import { useImportFolders } from '@/hooks/useImportFolders';
import { useI18n } from '@/lib/i18n/context';
import {
  type ImportFolderKind,
  filterCompatibleImportFiles,
  getRubinOtDefaultFolder,
  listFilesFromDirectoryHandle,
  pickDirectoryHandleNative,
  requestDirectoryReadPermission,
} from '@/lib/importFolders';

export interface ImportFolderBarProps {
  kind: ImportFolderKind;
  onSelectFile: (file: File) => void;
  compact?: boolean;
  /** 'card' (default) renders inline box; 'toolbar' renders compact "Pasta ▾" popover trigger */
  variant?: 'card' | 'toolbar';
}

interface PendingFolderPrompt {
  mode: 'set_default' | 'update_default';
  pathOrName: string;
  handle: FileSystemDirectoryHandle | null;
}

export function ImportFolderBar({
  kind,
  onSelectFile,
  compact = false,
  variant = 'card',
}: ImportFolderBarProps) {
  const { dict, formatMsg } = useI18n();
  const r = dict.reports;
  const s = dict.settings;

  const {
    getConfiguredPath,
    getConfiguredHandle,
    setDefaultFolder,
    evaluateCandidate,
  } = useImportFolders();

  const configuredPath = getConfiguredPath(kind);
  const configuredHandle = getConfiguredHandle(kind);
  const dirFallbackInputRef = useRef<HTMLInputElement>(null);
  const popoverRootRef = useRef<HTMLDivElement>(null);

  const [popoverOpen, setPopoverOpen] = useState(false);
  const [useOtherOpen, setUseOtherOpen] = useState(false);
  const [manualPathDraft, setManualPathDraft] = useState('');
  const [listedFiles, setListedFiles] = useState<File[] | null>(null);
  const [listedFromLabel, setListedFromLabel] = useState<string>('');
  const [needsReauthHandle, setNeedsReauthHandle] =
    useState<FileSystemDirectoryHandle | null>(null);
  const [promptState, setPromptState] = useState<PendingFolderPrompt | null>(null);
  const [warningMsg, setWarningMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  useEffect(() => {
    if (variant !== 'toolbar' || !popoverOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        popoverRootRef.current &&
        !popoverRootRef.current.contains(e.target as Node)
      ) {
        setPopoverOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setPopoverOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [variant, popoverOpen]);

  const title = kind === 'images' ? r.folderBarImagesTitle : r.folderBarHuntTitle;
  const otherTitle = kind === 'images' ? r.folderBarHuntTitle : r.folderBarImagesTitle;
  const defaultRubinotPath = useMemo(() => getRubinOtDefaultFolder(kind), [kind]);

  const handleCandidateDecision = async (
    pathOrName: string,
    handle: FileSystemDirectoryHandle | null,
  ) => {
    setWarningMsg(null);
    setToastMsg(null);
    setPromptState(null);

    const outcome = await evaluateCandidate(kind, pathOrName, handle);
    if (outcome === 'collides_with_other') {
      setWarningMsg(formatMsg(r.folderBarCollisionWarning, { other: otherTitle }));
      return;
    }
    if (outcome === 'empty_configured') {
      setPromptState({
        mode: 'set_default',
        pathOrName,
        handle,
      });
      return;
    }
    if (outcome === 'different_from_configured') {
      setPromptState({
        mode: 'update_default',
        pathOrName,
        handle,
      });
      return;
    }

    // same_as_configured: se acabamos de ganhar um FileSystemDirectoryHandle valido e ainda nao estava salvo, vincula silenciosamente
    if (outcome === 'same_as_configured' && handle && !configuredHandle) {
      await setDefaultFolder(kind, configuredPath || pathOrName, handle);
    }
  };

  const handleListFromHandle = async (
    handle: FileSystemDirectoryHandle,
    label: string,
  ) => {
    setWarningMsg(null);
    setNeedsReauthHandle(null);
    const res = await listFilesFromDirectoryHandle(handle, kind);
    if (res.ok) {
      setListedFiles(res.files);
      setListedFromLabel(label);
      return;
    }
    if (res.reason === 'permission_required') {
      setNeedsReauthHandle(handle);
      setListedFiles(null);
      return;
    }
    if (res.reason === 'not_found') {
      setWarningMsg(r.folderBarNotFound);
      setListedFiles(null);
      return;
    }
    setWarningMsg(r.folderBarPermissionDenied);
  };

  const handleReauthorize = async () => {
    if (!needsReauthHandle) return;
    const perm = await requestDirectoryReadPermission(needsReauthHandle);
    if (perm === 'granted') {
      const h = needsReauthHandle;
      setNeedsReauthHandle(null);
      await handleListFromHandle(h, configuredPath || h.name);
    } else {
      setWarningMsg(r.folderBarPermissionDenied);
    }
  };

  const handlePickOtherFolder = async () => {
    setWarningMsg(null);
    setToastMsg(null);
    const picked = await pickDirectoryHandleNative(kind);
    if (picked.status === 'picked') {
      await handleCandidateDecision(picked.folderName, picked.handle);
      await handleListFromHandle(picked.handle, picked.folderName);
      return;
    }
    if (picked.status === 'blocked') {
      if (picked.reason === 'system_folder_blocked') {
        setWarningMsg(r.folderBarSystemBlockedFallback);
      }
      dirFallbackInputRef.current?.click();
    }
  };

  const handleFallbackDirectoryChange = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const allFiles = Array.from(fileList);
    const first = allFiles[0] as File & { webkitRelativePath?: string };
    const folderName = (first.webkitRelativePath ?? '').split('/')[0]?.trim() || 'Pasta selecionada';
    const compatible = filterCompatibleImportFiles(allFiles, kind);
    setListedFiles(compatible);
    setListedFromLabel(folderName);
    await handleCandidateDecision(folderName, null);
  };

  const handleApplyManualPath = async () => {
    const clean = manualPathDraft.trim();
    if (!clean) return;
    try {
      await navigator.clipboard?.writeText(clean);
    } catch {
      // Ignore clipboard failures
    }
    await handleCandidateDecision(clean, null);
  };

  const handleConfirmPrompt = async () => {
    if (!promptState) return;
    const res = await setDefaultFolder(
      kind,
      promptState.pathOrName,
      promptState.handle,
    );
    if (!res.ok) {
      setWarningMsg(formatMsg(r.folderBarCollisionWarning, { other: otherTitle }));
      setPromptState(null);
      return;
    }
    setPromptState(null);
    setManualPathDraft('');
    setUseOtherOpen(false);
    setToastMsg(r.folderBarDefaultAppliedToast);
  };

  const handleCopyConfigured = async () => {
    if (!configuredPath.trim()) return;
    try {
      await navigator.clipboard?.writeText(configuredPath.trim());
      setToastMsg(s.copiedPathToast);
    } catch {
      // Ignore clipboard errors
    }
  };

  const handleApplyRubinotPreset = async () => {
    setWarningMsg(null);
    const res = await setDefaultFolder(kind, defaultRubinotPath, null);
    if (!res.ok) {
      setWarningMsg(formatMsg(r.folderBarCollisionWarning, { other: otherTitle }));
      return;
    }
    setToastMsg(r.folderBarDefaultAppliedToast);
  };

  const detailsContent = (
    <>
      {/* Re-authorize expired DirectoryHandle (Variation 5) */}
      {needsReauthHandle && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded bg-amber-500/10 border border-amber-500/35 px-2.5 py-1.5 text-[11px] text-amber-200">
          <span>{r.folderBarPermissionDenied}</span>
          <button
            type="button"
            onClick={() => void handleReauthorize()}
            className="min-h-[26px] px-2 rounded bg-amber-500/20 border border-amber-400/50 font-medium text-amber-100 cursor-pointer"
          >
            {r.folderBarReauthorizeBtn}
          </button>
        </div>
      )}

      {/* Explicit "Use another path / folder for this import" panel */}
      {useOtherOpen && (
        <div className="rounded border border-[var(--thl-border)] bg-[var(--thl-card)] p-2.5 space-y-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handlePickOtherFolder()}
              className="min-h-[32px] px-2.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-xs font-medium text-[var(--thl-text)] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5 text-[var(--thl-accent)]" aria-hidden="true" />
              <span>{r.folderBarPickFolderBtn}</span>
            </button>
            <input
              ref={dirFallbackInputRef}
              type="file"
              aria-label={r.folderBarPickFolderBtn}
              data-testid={`import-folder-dir-${kind}`}
              className="sr-only"
              tabIndex={-1}
              {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
              onChange={(e) => {
                void handleFallbackDirectoryChange(e.target.files);
                e.target.value = '';
              }}
            />
          </div>

          <div className="flex flex-col sm:flex-row gap-1.5">
            <input
              type="text"
              value={manualPathDraft}
              onChange={(e) => setManualPathDraft(e.target.value)}
              placeholder={r.folderBarManualPlaceholder}
              aria-label={r.folderBarOrManualLabel}
              className="flex-1 min-h-[32px] px-2.5 rounded bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-[11px] text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
            />
            <button
              type="button"
              onClick={() => void handleApplyManualPath()}
              disabled={!manualPathDraft.trim()}
              className="min-h-[32px] px-2.5 rounded bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-[11px] font-semibold disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
            >
              {r.folderBarApplyManualBtn}
            </button>
          </div>
        </div>
      )}

      {/* Prompts for Variation 1 (blank -> set default) or Variation 2 (different -> update default) */}
      {promptState && (
        <div
          role="region"
          aria-label={
            promptState.mode === 'set_default'
              ? r.folderBarPromptSetDefaultTitle
              : r.folderBarPromptUpdateTitle
          }
          className="rounded-lg border border-[var(--thl-accent)]/45 bg-[var(--thl-accent-soft)] p-2.5 space-y-2 text-xs"
        >
          <p className="font-semibold text-[var(--thl-text)]">
            {promptState.mode === 'set_default'
              ? r.folderBarPromptSetDefaultTitle
              : r.folderBarPromptUpdateTitle}
          </p>
          <p className="text-[11px] text-[var(--thl-text-muted)] leading-relaxed">
            {promptState.mode === 'set_default'
              ? formatMsg(r.folderBarPromptSetDefaultBody, {
                  folder: promptState.pathOrName,
                })
              : formatMsg(r.folderBarPromptUpdateBody, {
                  next: promptState.pathOrName,
                  current: configuredPath || configuredHandle?.name || '—',
                })}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleConfirmPrompt()}
              className="min-h-[30px] px-2.5 rounded bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <Check className="w-3 h-3" aria-hidden="true" />
              <span>
                {promptState.mode === 'set_default'
                  ? r.folderBarPromptSetDefaultConfirm
                  : r.folderBarPromptUpdateConfirm}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setPromptState(null)}
              className="min-h-[30px] px-2.5 rounded border border-[var(--thl-border)] bg-[var(--thl-card)] text-[11px] text-[var(--thl-text)] cursor-pointer"
            >
              {r.folderBarPromptKeepOnceBtn}
            </button>
          </div>
        </div>
      )}

      {/* Collision / Permission / Not Found warning */}
      {warningMsg && (
        <p role="alert" className="flex items-start gap-1.5 text-[11px] text-rose-400">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{warningMsg}</span>
        </p>
      )}

      {toastMsg && (
        <p role="status" className="flex items-center gap-1.5 text-[11px] text-emerald-400">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{toastMsg}</span>
        </p>
      )}

      {/* Quick file list from selected / linked folder */}
      {listedFiles !== null && (
        <div className="rounded border border-[var(--thl-border)] bg-[var(--thl-card)] p-2 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--thl-text-muted)]">
            <span className="font-medium truncate">
              {listedFromLabel} ·{' '}
              {formatMsg(r.folderBarRecentFilesTitle, { count: listedFiles.length })}
            </span>
          </div>
          {listedFiles.length === 0 ? (
            <p className="text-[11px] text-[var(--thl-text-muted)]">
              {r.folderBarNoCompatibleFiles}
            </p>
          ) : (
            <div className="max-h-32 overflow-y-auto flex flex-col gap-1">
              {listedFiles.map((file) => (
                <button
                  key={`${file.name}-${file.lastModified}-${file.size}`}
                  type="button"
                  onClick={() => {
                    onSelectFile(file);
                    if (variant === 'toolbar') setPopoverOpen(false);
                  }}
                  className="w-full text-left px-2 py-1 rounded bg-[var(--thl-bg)] hover:border-[var(--thl-accent)] border border-[var(--thl-border)] text-[11px] font-mono text-[var(--thl-text)] flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    {kind === 'images' ? (
                      <ImageIcon className="w-3 h-3 text-[var(--thl-accent)] shrink-0" aria-hidden="true" />
                    ) : (
                      <FileText className="w-3 h-3 text-[var(--thl-accent)] shrink-0" aria-hidden="true" />
                    )}
                    <span className="truncate">{file.name}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );

  if (variant === 'toolbar') {
    return (
      <div ref={popoverRootRef} className="relative inline-flex shrink-0">
        <button
          type="button"
          aria-expanded={popoverOpen}
          aria-haspopup="dialog"
          onClick={() => setPopoverOpen((v) => !v)}
          className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            popoverOpen
              ? 'bg-[var(--thl-card-high)] border-[var(--thl-accent)] text-[var(--thl-text)]'
              : 'bg-[var(--thl-card)] border-[var(--thl-border)] text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] hover:border-[var(--thl-accent)]/70'
          }`}
        >
          <FolderOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{r.folderToolbarBtn}</span>
          <ChevronDown
            className={`w-3.5 h-3.5 shrink-0 transition-transform ${
              popoverOpen ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          />
        </button>

        {popoverOpen && (
          <div
            role="dialog"
            aria-label={title}
            className="absolute left-0 top-[calc(100%+6px)] z-30 w-72 sm:w-80 rounded-xl border border-[var(--thl-border)] bg-[var(--thl-card-high)] shadow-2xl p-2.5 flex flex-col gap-2 text-xs"
          >
            <div className="flex flex-col gap-1 pb-2 border-b border-[var(--thl-border)]">
              <span className="font-semibold text-[var(--thl-text)] text-[11px]">
                {title}
              </span>
              {configuredPath ? (
                <span
                  className="font-mono text-[11px] text-[var(--thl-text-muted)] truncate"
                  title={configuredPath}
                >
                  {configuredPath}
                </span>
              ) : (
                <span className="text-[11px] text-[var(--thl-text-muted)]">
                  {r.folderBarNotConfigured}
                </span>
              )}
            </div>

            <div className="flex flex-col gap-1">
              {configuredPath ? (
                <button
                  type="button"
                  onClick={() => void handleCopyConfigured()}
                  className="w-full min-h-[32px] px-2.5 rounded-lg border border-transparent hover:border-[var(--thl-border)] hover:bg-[var(--thl-card)] text-left text-xs text-[var(--thl-text)] inline-flex items-center gap-2 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5 text-[var(--thl-accent)] shrink-0" aria-hidden="true" />
                  <span className="truncate">{s.copyPathBtn}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleApplyRubinotPreset()}
                  className="w-full min-h-[32px] px-2.5 rounded-lg border border-transparent hover:border-[var(--thl-border)] hover:bg-[var(--thl-card)] text-left text-xs text-[var(--thl-text)] inline-flex items-center gap-2 cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-[var(--thl-accent)] shrink-0" aria-hidden="true" />
                  <span className="truncate">{s.useRubinotDefaultBtn}</span>
                </button>
              )}

              {configuredHandle && (
                <button
                  type="button"
                  onClick={() =>
                    void handleListFromHandle(
                      configuredHandle,
                      configuredPath || configuredHandle.name,
                    )
                  }
                  className="w-full min-h-[32px] px-2.5 rounded-lg border border-[var(--thl-accent)]/40 bg-[var(--thl-accent-soft)] text-left text-xs font-medium text-[var(--thl-accent)] inline-flex items-center gap-2 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{r.folderBarOpenDefaultBtn}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setUseOtherOpen((v) => !v);
                  setWarningMsg(null);
                }}
                className="w-full min-h-[32px] px-2.5 rounded-lg border border-transparent hover:border-[var(--thl-border)] hover:bg-[var(--thl-card)] text-left text-xs text-[var(--thl-accent)] inline-flex items-center gap-2 cursor-pointer"
              >
                <FolderSync className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {useOtherOpen ? r.folderBarUseOtherCancelBtn : r.folderBarUseOtherBtn}
                </span>
              </button>
            </div>

            {detailsContent}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`rounded-lg border border-[var(--thl-border)] bg-[var(--thl-bg)] ${
        compact ? 'p-2.5 space-y-2' : 'p-3 space-y-2.5'
      }`}
    >
      {/* Top Row: Configured folder summary + quick actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5 min-w-0">
          <FolderOpen className="w-3.5 h-3.5 text-[var(--thl-accent)] shrink-0" aria-hidden="true" />
          <span className="font-semibold text-[var(--thl-text)] shrink-0">{title}:</span>
          {configuredPath ? (
            <span
              className="font-mono text-[11px] text-[var(--thl-text-muted)] truncate"
              title={configuredPath}
            >
              {configuredPath}
            </span>
          ) : (
            <span className="text-[11px] text-[var(--thl-text-muted)] truncate">
              {r.folderBarNotConfigured}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {configuredPath ? (
            <button
              type="button"
              onClick={() => void handleCopyConfigured()}
              className="min-h-[28px] px-2 rounded border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-[11px] text-[var(--thl-text)] inline-flex items-center gap-1 cursor-pointer"
            >
              <Copy className="w-3 h-3" aria-hidden="true" />
              <span>{s.copyPathBtn}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleApplyRubinotPreset()}
              className="min-h-[28px] px-2 rounded border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-[11px] text-[var(--thl-text)] cursor-pointer"
            >
              {s.useRubinotDefaultBtn}
            </button>
          )}

          {configuredHandle && (
            <button
              type="button"
              onClick={() =>
                void handleListFromHandle(
                  configuredHandle,
                  configuredPath || configuredHandle.name,
                )
              }
              className="min-h-[28px] px-2 rounded border border-[var(--thl-accent)]/50 bg-[var(--thl-accent-soft)] text-[11px] font-medium text-[var(--thl-accent)] inline-flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" aria-hidden="true" />
              <span>{r.folderBarOpenDefaultBtn}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setUseOtherOpen((v) => !v);
              setWarningMsg(null);
            }}
            className="min-h-[28px] px-2 rounded border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-[11px] font-medium text-[var(--thl-accent)] inline-flex items-center gap-1 cursor-pointer"
          >
            <FolderSync className="w-3 h-3" aria-hidden="true" />
            <span>{useOtherOpen ? r.folderBarUseOtherCancelBtn : r.folderBarUseOtherBtn}</span>
          </button>
        </div>
      </div>

      {detailsContent}
    </div>
  );
}
