'use client';

import Image from 'next/image';
import { useEffect, useState } from 'react';
import { Camera, FileJson, HelpCircle, LayoutGrid, X } from 'lucide-react';
import { useI18n } from '@/lib/i18n/context';

export interface ImportExportHelpButtonProps {
  compact?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function ImportExportHelpButton({
  compact = false,
  open,
  onOpenChange,
}: ImportExportHelpButtonProps) {
  const { dict } = useI18n();
  const d = dict.reports;
  const [internalOpen, setInternalOpen] = useState(false);
  const isOpen = open ?? internalOpen;

  const setOpen = (next: boolean) => {
    if (onOpenChange) {
      onOpenChange(next);
    }
    if (open === undefined) {
      setInternalOpen(next);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (onOpenChange) {
          onOpenChange(false);
        }
        if (open === undefined) {
          setInternalOpen(false);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, onOpenChange, open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={d.importHelpBtn}
        title={d.importHelpBtn}
        className={`inline-flex items-center gap-1.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-xs font-medium text-[var(--thl-text)] transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
          compact ? 'min-h-[30px] px-2.5' : 'min-h-[36px] px-3'
        }`}
      >
        <HelpCircle
          className="w-3.5 h-3.5 text-[var(--thl-accent)] shrink-0"
          aria-hidden="true"
        />
        <span>{compact ? d.importHelpBtnCompact : d.importHelpBtn}</span>
      </button>

      {isOpen && (
        <div
          className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 md:p-6 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="import-export-help-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setOpen(false);
            }
          }}
        >
          <div className="w-full max-w-2xl rounded-2xl bg-[var(--thl-card)] border border-[var(--thl-border)] shadow-2xl flex flex-col max-h-[90vh]">
            {/* Header */}
            <div className="px-5 py-4 border-b border-[var(--thl-border)] flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h2
                  id="import-export-help-title"
                  className="font-display text-base md:text-lg font-bold text-[var(--thl-text)] flex items-center gap-2"
                >
                  <HelpCircle
                    className="w-4 h-4 text-[var(--thl-accent)] shrink-0"
                    aria-hidden="true"
                  />
                  <span>{d.importHelpTitle}</span>
                </h2>
                <p className="text-xs text-[var(--thl-text-muted)] mt-0.5">
                  {d.importHelpSubtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={dict.common.close}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] hover:bg-[var(--thl-bg)] cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="p-5 overflow-y-auto flex flex-col gap-4">
              {/* Step 1: Export to JSON */}
              <div className="rounded-xl bg-[var(--thl-bg)] border border-[var(--thl-border)] p-4 flex items-start gap-3">
                <FileJson
                  className="w-4 h-4 text-[var(--thl-accent)] shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="flex flex-col gap-1 min-w-0">
                  <h3 className="text-xs md:text-sm font-semibold text-[var(--thl-text)]">
                    {d.importHelpStep1Title}
                  </h3>
                  <p className="text-xs text-[var(--thl-text-muted)] leading-relaxed">
                    {d.importHelpStep1Body}
                  </p>
                </div>
              </div>

              {/* Step 2: Take Screenshot Hotkey */}
              <div className="rounded-xl bg-[var(--thl-bg)] border border-[var(--thl-border)] p-4 flex flex-col gap-3">
                <div className="flex items-start gap-3">
                  <Camera
                    className="w-4 h-4 text-[var(--thl-accent)] shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="flex flex-col gap-1 min-w-0">
                    <h3 className="text-xs md:text-sm font-semibold text-[var(--thl-text)]">
                      {d.importHelpStep2Title}
                    </h3>
                    <p className="text-xs text-[var(--thl-text-muted)] leading-relaxed">
                      {d.importHelpStep2Body}
                    </p>
                  </div>
                </div>

                <figure className="flex flex-col gap-2">
                  <div className="overflow-hidden rounded-lg border border-[var(--thl-border)] bg-[var(--thl-card)]">
                    <Image
                      src="/assets/aistudio/options_tibia_v2_0b44d6e4.jpeg"
                      alt={d.importHelpScreenshotAlt}
                      width={1097}
                      height={896}
                      sizes="(max-width: 768px) 100vw, 640px"
                      referrerPolicy="no-referrer"
                      className="w-full h-auto block"
                    />
                  </div>
                  <figcaption className="text-[11px] font-mono text-[var(--thl-text-muted)]">
                    {d.importHelpScreenshotCaption}
                  </figcaption>
                </figure>
              </div>

              {/* Step 3: Keep panels open & compatible panels list */}
              <div className="rounded-xl bg-[var(--thl-bg)] border border-[var(--thl-border)] p-4 flex items-start gap-3">
                <LayoutGrid
                  className="w-4 h-4 text-[var(--thl-accent)] shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="flex flex-col gap-1.5 min-w-0">
                  <h3 className="text-xs md:text-sm font-semibold text-[var(--thl-text)]">
                    {d.importHelpStep3Title}
                  </h3>
                  <p className="text-xs text-[var(--thl-text-muted)] leading-relaxed">
                    {d.importHelpStep3Body}
                  </p>
                  <div className="pt-1 border-t border-[var(--thl-border)]/70 flex flex-col gap-0.5">
                    <span className="text-[11px] font-medium text-[var(--thl-text)]">
                      {d.importHelpPanelsLabel}:
                    </span>
                    <span className="text-xs font-mono text-[var(--thl-accent)]">
                      {d.importHelpPanelsList}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="px-5 py-3.5 border-t border-[var(--thl-border)] flex items-center justify-end shrink-0">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="min-h-[40px] px-5 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
              >
                {d.importHelpCloseBtn}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
