'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Compass, X } from 'lucide-react';

export const GITHUB_SYNC_TOUR_STORAGE_KEY = 'gs:github-sync-tour-seen:v1';

export function hasSeenGitHubSyncTour(storage?: Storage | null): boolean {
  try {
    const target =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null;
    if (!target) return true;
    return target.getItem(GITHUB_SYNC_TOUR_STORAGE_KEY) === '1';
  } catch {
    return true;
  }
}

export function markGitHubSyncTourSeen(storage?: Storage | null): void {
  try {
    const target =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null;
    if (!target) return;
    target.setItem(GITHUB_SYNC_TOUR_STORAGE_KEY, '1');
  } catch {
    // Ignore storage quota or sandbox restrictions
  }
}

export interface GitHubSyncTourStep {
  targetId: string;
  title: string;
  body: string;
  /** Optional concise bullet lines explaining individual sub-options inside the target region */
  items?: ReadonlyArray<{ label: string; description: string }>;
  hint?: string;
}

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface GitHubSyncTourProps {
  isOpen: boolean;
  steps: GitHubSyncTourStep[];
  /** Pauses the tour while a secondary modal (e.g. file diff viewer) is open */
  paused?: boolean;
  onComplete: () => void;
  onSkip: () => void;
}

const SPOTLIGHT_PAD = 6;
const POPOVER_GAP = 14;
const VIEWPORT_MARGIN = 12;

export function GitHubSyncTour(props: GitHubSyncTourProps) {
  if (!props.isOpen || props.paused || props.steps.length === 0) {
    return null;
  }
  return <GitHubSyncTourOverlay {...props} />;
}

function GitHubSyncTourOverlay({
  steps,
  onComplete,
  onSkip,
}: GitHubSyncTourProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [rect, setRect] = useState<SpotlightRect | null>(null);
  const [popoverSize, setPopoverSize] = useState<{ width: number; height: number }>({
    width: 380,
    height: 240,
  });
  const popoverRef = useRef<HTMLDivElement>(null);

  const clampedIndex = Math.min(stepIndex, Math.max(0, steps.length - 1));
  const currentStep = steps[clampedIndex];

  const measureTarget = useCallback(() => {
    if (!currentStep) return;
    const el = document.querySelector<HTMLElement>(
      `[data-gs-tour-id="${currentStep.targetId}"]`,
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
    const el = document.querySelector<HTMLElement>(
      `[data-gs-tour-id="${currentStep.targetId}"]`,
    );
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    const rafId = window.requestAnimationFrame(measureTarget);
    const timerId = window.setTimeout(measureTarget, 220);

    window.addEventListener('resize', measureTarget);
    window.addEventListener('scroll', measureTarget, true);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      window.removeEventListener('resize', measureTarget);
      window.removeEventListener('scroll', measureTarget, true);
    };
  }, [currentStep, measureTarget]);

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

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
  const targetWidth = Math.min(390, vw - VIEWPORT_MARGIN * 2);
  const targetHeight = popoverSize.height || 240;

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
      width: Math.min(400, vw - VIEWPORT_MARGIN * 2),
    };
  }

  return (
    <div
      className="fixed inset-0 z-[65] pointer-events-none"
      aria-live="polite"
    >
      {/* Spotlight cutout & dimmed backdrop (pointer-events-none keeps highlighted controls usable) */}
      {rect ? (
        <div
          aria-hidden="true"
          className="fixed rounded-xl border-2 border-[var(--gs-accent,#d4a24c)] transition-[top,left,width,height] duration-200 pointer-events-none"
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

      {/* Floating coachmark popover */}
      <div
        ref={popoverRef}
        role="dialog"
        aria-modal="false"
        aria-labelledby="gs-tour-step-title"
        style={popoverStyle}
        className="fixed pointer-events-auto rounded-xl border border-[var(--gs-accent,#d4a24c)]/70 bg-[var(--gs-surface,#131620)] p-4 text-[var(--gs-text,#f1f3f9)] shadow-2xl flex flex-col gap-3"
      >
        {arrowSide === 'top' && (
          <span
            aria-hidden="true"
            style={{ left: arrowLeftPx }}
            className="absolute -top-[7px] h-3 w-3 rotate-45 border-l border-t border-[var(--gs-accent,#d4a24c)]/70 bg-[var(--gs-surface,#131620)]"
          />
        )}
        {arrowSide === 'bottom' && (
          <span
            aria-hidden="true"
            style={{ left: arrowLeftPx }}
            className="absolute -bottom-[7px] h-3 w-3 rotate-45 border-r border-b border-[var(--gs-accent,#d4a24c)]/70 bg-[var(--gs-surface,#131620)]"
          />
        )}

        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <Compass
              className="h-4 w-4 shrink-0 text-[var(--gs-accent,#d4a24c)]"
              aria-hidden="true"
            />
            <span className="font-mono text-[11px] tabular-nums text-[var(--gs-muted,#9ca3af)]">
              {clampedIndex + 1} / {steps.length}
            </span>
          </div>
          <button
            type="button"
            onClick={onSkip}
            aria-label="Pular guia"
            className="-mr-1 -mt-1 flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-[var(--gs-muted,#9ca3af)] hover:bg-[var(--gs-bg,#0c0e14)] hover:text-[var(--gs-text,#f1f3f9)]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-col gap-1.5">
          <h3
            id="gs-tour-step-title"
            className="text-sm font-bold text-[var(--gs-text,#f1f3f9)]"
          >
            {currentStep.title}
          </h3>
          <p className="text-xs leading-relaxed text-[var(--gs-muted,#9ca3af)]">
            {currentStep.body}
          </p>

          {currentStep.items && currentStep.items.length > 0 && (
            <ul className="mt-1 space-y-1.5 rounded-lg border border-[var(--gs-border,#1f2430)] bg-[var(--gs-bg,#0c0e14)] p-2.5 text-[11px] leading-snug">
              {currentStep.items.map((item) => (
                <li key={item.label} className="text-[var(--gs-muted,#9ca3af)]">
                  <span className="font-semibold text-[var(--gs-text,#f1f3f9)]">
                    {item.label}:
                  </span>{' '}
                  {item.description}
                </li>
              ))}
            </ul>
          )}

          {currentStep.hint && (
            <p className="mt-0.5 text-[11px] leading-snug text-[var(--gs-accent,#d4a24c)]">
              {currentStep.hint}
            </p>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-[var(--gs-border,#1f2430)] pt-2">
          <button
            type="button"
            onClick={onSkip}
            className="min-h-[34px] cursor-pointer whitespace-nowrap px-2 text-xs text-[var(--gs-muted,#9ca3af)] hover:text-[var(--gs-text,#f1f3f9)]"
          >
            Pular guia
          </button>

          <div className="flex items-center gap-1.5">
            {!isFirst && (
              <button
                type="button"
                onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                className="inline-flex min-h-[34px] cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-[var(--gs-border,#1f2430)] bg-[var(--gs-bg,#0c0e14)] px-3 text-xs font-medium text-[var(--gs-text,#f1f3f9)] hover:border-[var(--gs-accent,#d4a24c)]"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Anterior</span>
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
              className="inline-flex min-h-[34px] cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg bg-[var(--gs-accent,#d4a24c)] px-3.5 text-xs font-semibold text-[var(--gs-on-accent,#1c1302)] hover:opacity-90"
            >
              <span>{isLast ? 'Concluir' : 'Próximo'}</span>
              {!isLast && <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
