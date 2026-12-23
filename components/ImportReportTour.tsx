'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Compass, X } from 'lucide-react';
import { useI18n } from '@/lib/i18n/context';

export const IMPORT_TOUR_STORAGE_KEY = 'thl:import-report-tour-seen:v1';

export function hasSeenImportTour(storage?: Storage | null): boolean {
  try {
    const target =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null;
    if (!target) return true;
    return target.getItem(IMPORT_TOUR_STORAGE_KEY) === '1';
  } catch {
    return true;
  }
}

export function markImportTourSeen(storage?: Storage | null): void {
  try {
    const target =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null;
    if (!target) return;
    target.setItem(IMPORT_TOUR_STORAGE_KEY, '1');
  } catch {
    // Ignore storage quota or sandbox restrictions
  }
}

export interface ImportTourStep {
  targetId: string;
  title: string;
  body: string;
  actionLabel?: string;
  onAction?: () => void;
  /** Optional hook triggered when the tour lands on this step (e.g. switch wizard tab) */
  onEnter?: () => void;
}

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface ImportReportTourProps {
  isOpen: boolean;
  steps: ImportTourStep[];
  /** Optional scroll container inside the modal so highlighted targets scroll smoothly into view */
  scrollContainerRef?: React.RefObject<HTMLElement | null>;
  /** Pauses keyboard handling while a secondary dialog (e.g., JSON & Print help) is open */
  paused?: boolean;
  onComplete: () => void;
  onSkip: () => void;
}

const SPOTLIGHT_PAD = 6;
const POPOVER_GAP = 14;
const VIEWPORT_MARGIN = 12;

export function ImportReportTour(props: ImportReportTourProps) {
  if (!props.isOpen || props.paused || props.steps.length === 0) {
    return null;
  }
  return <ImportReportTourOverlay {...props} />;
}

function ImportReportTourOverlay({
  steps,
  scrollContainerRef,
  onComplete,
  onSkip,
}: ImportReportTourProps) {
  const { dict } = useI18n();
  const d = dict.reports;
  const [stepIndex, setStepIndex] = useState(0);
  const [rect, setRect] = useState<SpotlightRect | null>(null);
  const [popoverSize, setPopoverSize] = useState<{ width: number; height: number }>({
    width: 340,
    height: 200,
  });
  const popoverRef = useRef<HTMLDivElement>(null);

  const clampedIndex = Math.min(stepIndex, Math.max(0, steps.length - 1));
  const currentStep = steps[clampedIndex];

  const measureTarget = useCallback(() => {
    if (!currentStep) return;
    const el = document.querySelector<HTMLElement>(
      `[data-tour-id="${currentStep.targetId}"]`,
    );
    if (!el) {
      setRect(null);
      return;
    }
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) {
      setRect(null);
      return;
    }
    setRect({
      top: r.top - SPOTLIGHT_PAD,
      left: r.left - SPOTLIGHT_PAD,
      width: r.width + SPOTLIGHT_PAD * 2,
      height: r.height + SPOTLIGHT_PAD * 2,
    });
  }, [currentStep]);

  useEffect(() => {
    if (!currentStep) return;
    currentStep.onEnter?.();
    const rafScrollId = window.requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>(
        `[data-tour-id="${currentStep.targetId}"]`,
      );
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
      measureTarget();
    });
    const timerId = window.setTimeout(measureTarget, 220);

    const scrollEl = scrollContainerRef?.current ?? null;
    window.addEventListener('resize', measureTarget);
    window.addEventListener('scroll', measureTarget, true);
    scrollEl?.addEventListener('scroll', measureTarget);

    return () => {
      window.cancelAnimationFrame(rafScrollId);
      window.clearTimeout(timerId);
      window.removeEventListener('resize', measureTarget);
      window.removeEventListener('scroll', measureTarget, true);
      scrollEl?.removeEventListener('scroll', measureTarget);
    };
  }, [currentStep, measureTarget, scrollContainerRef]);

  useLayoutEffect(() => {
    if (!popoverRef.current) return;
    const r = popoverRef.current.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      setPopoverSize((prev) =>
        Math.abs(prev.width - r.width) > 2 || Math.abs(prev.height - r.height) > 2
          ? { width: r.width, height: r.height }
          : prev,
      );
    }
  }, [clampedIndex, currentStep]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onSkip();
      } else if (e.key === 'ArrowRight') {
        if (clampedIndex < steps.length - 1) {
          setStepIndex((i) => Math.min(steps.length - 1, i + 1));
        } else {
          onComplete();
        }
      } else if (e.key === 'ArrowLeft') {
        setStepIndex((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [clampedIndex, steps.length, onComplete, onSkip]);

  if (!currentStep) return null;

  const isFirst = clampedIndex === 0;
  const isLast = clampedIndex === steps.length - 1;

  // Compute safe popover coordinates relative to the spotlight rectangle
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
  const targetWidth = Math.min(popoverSize.width || 340, vw - VIEWPORT_MARGIN * 2);
  const targetHeight = popoverSize.height || 200;

  let popoverStyle: React.CSSProperties;
  let arrowSide: 'top' | 'bottom' | null = null;
  let arrowLeftPx = 0;

  if (rect) {
    const spaceBelow = vh - (rect.top + rect.height) - VIEWPORT_MARGIN;
    const spaceAbove = rect.top - VIEWPORT_MARGIN;
    const placeBelow = spaceBelow >= targetHeight + POPOVER_GAP || spaceBelow >= spaceAbove;

    const rawTop = placeBelow
      ? rect.top + rect.height + POPOVER_GAP
      : rect.top - targetHeight - POPOVER_GAP;
    const clampedTop = Math.max(
      VIEWPORT_MARGIN,
      Math.min(vh - targetHeight - VIEWPORT_MARGIN, rawTop),
    );

    const anchorCenterX = rect.left + rect.width / 2;
    const rawLeft = anchorCenterX - targetWidth / 2;
    const clampedLeft = Math.max(
      VIEWPORT_MARGIN,
      Math.min(vw - targetWidth - VIEWPORT_MARGIN, rawLeft),
    );

    popoverStyle = {
      top: clampedTop,
      left: clampedLeft,
      width: targetWidth,
    };

    const relativeArrowX = anchorCenterX - clampedLeft;
    if (relativeArrowX >= 20 && relativeArrowX <= targetWidth - 20) {
      arrowSide = placeBelow ? 'top' : 'bottom';
      arrowLeftPx = relativeArrowX - 6;
    }
  } else {
    popoverStyle = {
      top: '50%',
      left: '50%',
      transform: 'translate(-50%, -50%)',
      width: Math.min(360, vw - VIEWPORT_MARGIN * 2),
    };
  }

  return (
    <div
      className="fixed inset-0 z-[65] pointer-events-none"
      aria-live="polite"
    >
      {/* Spotlight cutout & dimmed backdrop (pointer-events-none so the highlighted element remains directly clickable) */}
      {rect ? (
        <div
          aria-hidden="true"
          className="fixed rounded-xl border-2 border-[var(--thl-accent)] transition-[top,left,width,height] duration-200 pointer-events-none"
          style={{
            top: rect.top,
            left: rect.left,
            width: rect.width,
            height: rect.height,
            boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.72)',
          }}
        />
      ) : (
        <div
          aria-hidden="true"
          className="fixed inset-0 bg-black/65 pointer-events-none"
        />
      )}

      {/* Floating Coachmark Card */}
      <div
        ref={popoverRef}
        role="dialog"
        aria-modal="false"
        aria-labelledby="import-tour-step-title"
        style={popoverStyle}
        className="fixed pointer-events-auto rounded-xl bg-[var(--thl-card)] border border-[var(--thl-accent)]/70 shadow-2xl p-4 flex flex-col gap-3"
      >
        {arrowSide === 'top' && (
          <span
            aria-hidden="true"
            style={{ left: arrowLeftPx }}
            className="absolute -top-[7px] w-3 h-3 rotate-45 bg-[var(--thl-card)] border-l border-t border-[var(--thl-accent)]/70"
          />
        )}
        {arrowSide === 'bottom' && (
          <span
            aria-hidden="true"
            style={{ left: arrowLeftPx }}
            className="absolute -bottom-[7px] w-3 h-3 rotate-45 bg-[var(--thl-card)] border-r border-b border-[var(--thl-accent)]/70"
          />
        )}

        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Compass
              className="w-4 h-4 text-[var(--thl-accent)] shrink-0"
              aria-hidden="true"
            />
            <span className="font-mono text-[11px] tabular-nums text-[var(--thl-text-muted)]">
              {clampedIndex + 1} / {steps.length}
            </span>
          </div>
          <button
            type="button"
            onClick={onSkip}
            aria-label={d.importTourSkipBtn}
            className="w-7 h-7 -mr-1 -mt-1 rounded-md flex items-center justify-center text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] hover:bg-[var(--thl-bg)] cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-col gap-1">
          <h3
            id="import-tour-step-title"
            className="font-display text-sm font-bold text-[var(--thl-text)]"
          >
            {currentStep.title}
          </h3>
          <p className="text-xs text-[var(--thl-text-muted)] leading-relaxed">
            {currentStep.body}
          </p>
        </div>

        {currentStep.actionLabel && currentStep.onAction && (
          <button
            type="button"
            onClick={currentStep.onAction}
            className="self-start inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-xs font-medium text-[var(--thl-accent)] cursor-pointer transition-colors"
          >
            <span>{currentStep.actionLabel}</span>
          </button>
        )}

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--thl-border)]">
          <button
            type="button"
            onClick={onSkip}
            className="min-h-[34px] px-2 text-xs text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] cursor-pointer whitespace-nowrap"
          >
            {d.importTourSkipBtn}
          </button>

          <div className="flex items-center gap-1.5">
            {!isFirst && (
              <button
                type="button"
                onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-1 min-h-[34px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-xs font-medium text-[var(--thl-text)] cursor-pointer whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{d.importTourPrevBtn}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (isLast) {
                  onComplete();
                } else {
                  setStepIndex((i) => Math.min(steps.length - 1, i + 1));
                }
              }}
              className="inline-flex items-center gap-1 min-h-[34px] px-3.5 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-xs font-semibold hover:opacity-90 cursor-pointer whitespace-nowrap"
            >
              <span>{isLast ? d.importTourDoneBtn : d.importTourNextBtn}</span>
              {!isLast && <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
