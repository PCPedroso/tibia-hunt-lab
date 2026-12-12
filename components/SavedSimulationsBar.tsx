'use client';

import { useState } from 'react';
import {
  Bookmark,
  Columns2,
  FolderOpen,
  Lock,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { useI18n } from '@/lib/i18n/context';
import type {
  CombatSimPayload,
  HuntSimPayload,
  SavedSimulation,
  SimulationTool,
} from '@/lib/firebase/workspaceSync';
import type { SubscriptionPlan } from '@/lib/plans';
import { formatGpCompact, formatNumber } from '@/lib/potions';

interface SavedSimulationsBarProps {
  tool: SimulationTool;
  isSignedIn: boolean;
  plan: SubscriptionPlan;
  simulations: SavedSimulation[];
  selectedSimId: string | null;
  onSaveNew: (title: string) => Promise<void> | void;
  onOverwriteSelected: (sim: SavedSimulation, title: string) => Promise<void> | void;
  onLoadSimulation: (sim: SavedSimulation) => void;
  onDeleteSimulation: (simId: string) => Promise<void> | void;
  onRequireAuth: () => void;
  onOpenPlans: () => void;
}

export function SavedSimulationsBar({
  tool,
  isSignedIn,
  plan,
  simulations,
  selectedSimId,
  onSaveNew,
  onOverwriteSelected,
  onLoadSimulation,
  onDeleteSimulation,
  onRequireAuth,
  onOpenPlans,
}: SavedSimulationsBarProps) {
  const { locale, dict, formatMsg } = useI18n();
  const [titleInput, setTitleInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isCompareOpen, setIsCompareOpen] = useState(false);
  const [compareAId, setCompareAId] = useState<string>('');
  const [compareBId, setCompareBId] = useState<string>('');

  const toolSims = simulations.filter((s) => s.tool === tool);
  const selectedSim = toolSims.find((s) => s.simId === selectedSimId) ?? null;
  const canCompare =
    (tool === 'combat' || tool === 'hunt') && toolSims.length >= 2;

  const handleSaveNewClick = async () => {
    if (!isSignedIn) {
      onRequireAuth();
      return;
    }
    if (toolSims.length >= plan.maxSimsPerTool) {
      onOpenPlans();
      return;
    }
    setSaving(true);
    try {
      const nextIndex = toolSims.length + 1;
      const finalTitle = titleInput.trim() || `Sim #${nextIndex}`;
      await onSaveNew(finalTitle);
      setTitleInput('');
      setFeedback(
        formatMsg(dict.simulations.savedToast, { index: nextIndex }),
      );
      window.setTimeout(() => setFeedback(null), 2600);
    } finally {
      setSaving(false);
    }
  };

  const handleOverwriteClick = async () => {
    if (!isSignedIn) {
      onRequireAuth();
      return;
    }
    if (!selectedSim) return;
    if (selectedSim.slotIndex > plan.maxSimsPerTool) {
      onOpenPlans();
      return;
    }
    setSaving(true);
    try {
      const finalTitle = titleInput.trim() || selectedSim.title;
      await onOverwriteSelected(selectedSim, finalTitle);
      setFeedback(dict.simulations.updatedToast);
      window.setTimeout(() => setFeedback(null), 2600);
    } finally {
      setSaving(false);
    }
  };

  const resolvedCompareA =
    toolSims.find((s) => s.simId === compareAId) ?? toolSims[0];
  const resolvedCompareB =
    toolSims.find((s) => s.simId === compareBId) ?? toolSims[1] ?? toolSims[0];

  return (
    <section
      aria-label={dict.simulations.sectionTitle}
      className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4 flex flex-col gap-3"
    >
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <Bookmark className="w-4 h-4 text-[var(--thl-accent)] shrink-0" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-[var(--thl-text)]">
            {dict.simulations.sectionTitle}
          </h3>
          <span className="text-[var(--thl-text-muted)]" aria-hidden="true">
            ·
          </span>
          <span className="font-mono text-xs text-[var(--thl-text-muted)] tabular-nums">
            {isSignedIn
              ? formatMsg(dict.simulations.quotaText, {
                  used: toolSims.length,
                  max: plan.maxSimsPerTool,
                })
              : dict.characters.localDraftBadge}
          </span>
          {feedback && (
            <span className="text-xs font-medium text-[var(--thl-accent)]">
              · {feedback}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            maxLength={60}
            value={titleInput}
            onChange={(e) => setTitleInput(e.target.value)}
            placeholder={dict.simulations.titlePlaceholder}
            className="min-h-[40px] w-full sm:w-56 px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs text-[var(--thl-text)] placeholder:text-[var(--thl-text-muted)]/60 focus:outline-none focus:border-[var(--thl-accent)]"
          />

          {selectedSim && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleOverwriteClick()}
              className="min-h-[40px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-xs font-medium text-[var(--thl-text)] inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5 text-[var(--thl-accent)]" aria-hidden="true" />
              <span>{dict.simulations.updateBtn}</span>
            </button>
          )}

          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveNewClick()}
            className="min-h-[40px] px-3.5 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{dict.simulations.saveNewBtn}</span>
          </button>

          {canCompare && (
            <button
              type="button"
              onClick={() => setIsCompareOpen((v) => !v)}
              className={`min-h-[40px] px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                isCompareOpen
                  ? 'bg-[var(--thl-card-high)] border-[var(--thl-accent)] text-[var(--thl-accent)]'
                  : 'bg-[var(--thl-bg)] border-[var(--thl-border)] text-[var(--thl-text)] hover:border-[var(--thl-accent)]'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {isCompareOpen
                  ? dict.simulations.clearCompareBtn
                  : dict.simulations.compareBtn}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Saved List */}
      {isSignedIn && (
        toolSims.length === 0 ? (
          <p className="text-xs text-[var(--thl-text-muted)]">
            {dict.simulations.emptyList}
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
            {toolSims.map((sim) => {
              const isSelected = sim.simId === selectedSimId;
              const isReadOnly = sim.slotIndex > plan.maxSimsPerTool;
              return (
                <div
                  key={sim.simId}
                  className={`rounded-lg border px-3 py-2 flex items-center justify-between gap-2 ${
                    isSelected
                      ? 'bg-[var(--thl-card-high)] border-[var(--thl-accent)]'
                      : 'bg-[var(--thl-bg)] border-[var(--thl-border)]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      {isReadOnly && (
                        <Lock className="w-3 h-3 text-amber-500 shrink-0" aria-hidden="true" />
                      )}
                      <span className="text-xs font-semibold text-[var(--thl-text)] truncate">
                        {sim.title}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-[var(--thl-text-muted)] block truncate tabular-nums">
                      {sim.characterName ? `${sim.characterName} · ` : ''}
                      {sim.summaryMetric}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setTitleInput(sim.title);
                        onLoadSimulation(sim);
                      }}
                      title={dict.simulations.loadBtn}
                      className="min-h-[32px] px-2.5 rounded bg-[var(--thl-card)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-[11px] font-medium text-[var(--thl-text)] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <FolderOpen className="w-3 h-3 text-[var(--thl-accent)]" aria-hidden="true" />
                      <span>{dict.simulations.loadBtn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeleteSimulation(sim.simId)}
                      title={dict.simulations.deleteBtn}
                      aria-label={dict.simulations.deleteBtn}
                      className="min-h-[32px] w-[32px] rounded bg-[var(--thl-card)] border border-[var(--thl-border)] hover:border-rose-500/60 text-[var(--thl-text-muted)] hover:text-rose-500 inline-flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )
      )}

      {/* Side-by-Side Comparator (Pro / Elite or any account with >= 2 sims) */}
      {isCompareOpen && canCompare && resolvedCompareA && resolvedCompareB && (
        <div className="mt-1 rounded-xl bg-[var(--thl-bg)] border border-[var(--thl-border)] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--thl-accent)]">
              {dict.simulations.compareTitle}
            </span>
            <button
              type="button"
              onClick={() => setIsCompareOpen(false)}
              aria-label={dict.common.close}
              className="w-7 h-7 rounded flex items-center justify-center text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-[var(--thl-text-muted)] mb-1">
                {dict.simulations.compareSelectA}
              </label>
              <select
                value={resolvedCompareA.simId}
                onChange={(e) => setCompareAId(e.target.value)}
                className="w-full min-h-[38px] px-2.5 rounded-lg bg-[var(--thl-card)] border border-[var(--thl-border)] text-xs text-[var(--thl-text)]"
              >
                {toolSims.map((s) => (
                  <option key={s.simId} value={s.simId}>
                    {s.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-[var(--thl-text-muted)] mb-1">
                {dict.simulations.compareSelectB}
              </label>
              <select
                value={resolvedCompareB.simId}
                onChange={(e) => setCompareBId(e.target.value)}
                className="w-full min-h-[38px] px-2.5 rounded-lg bg-[var(--thl-card)] border border-[var(--thl-border)] text-xs text-[var(--thl-text)]"
              >
                {toolSims.map((s) => (
                  <option key={s.simId} value={s.simId}>
                    {s.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {tool === 'combat' ? (
            <CombatCompareGrid
              a={resolvedCompareA.payload as CombatSimPayload}
              b={resolvedCompareB.payload as CombatSimPayload}
              locale={locale}
              dict={dict}
            />
          ) : (
            <HuntCompareGrid
              a={resolvedCompareA.payload as HuntSimPayload}
              b={resolvedCompareB.payload as HuntSimPayload}
              locale={locale}
              dict={dict}
            />
          )}
        </div>
      )}
    </section>
  );
}

function CombatCompareGrid({
  a,
  b,
  locale,
  dict,
}: {
  a: CombatSimPayload;
  b: CombatSimPayload;
  locale: 'pt-BR' | 'en-US' | 'es-ES';
  dict: ReturnType<typeof useI18n>['dict'];
}) {
  const dpsDiff = Math.round(b.dpsAoe - a.dpsAoe);
  const costDiff = Math.round(b.totalGpPerHour - a.totalGpPerHour);
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-mono tabular-nums">
      <div className="rounded-lg bg-[var(--thl-card)] border border-[var(--thl-border)] p-3 flex items-center justify-between">
        <span className="font-sans text-[var(--thl-text-muted)]">
          {dict.simulations.compareMetricDps}
        </span>
        <span className={dpsDiff >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
          {formatNumber(Math.round(a.dpsAoe), 0, locale)} vs{' '}
          {formatNumber(Math.round(b.dpsAoe), 0, locale)} ({dpsDiff >= 0 ? '+' : ''}
          {formatNumber(dpsDiff, 0, locale)})
        </span>
      </div>
      <div className="rounded-lg bg-[var(--thl-card)] border border-[var(--thl-border)] p-3 flex items-center justify-between">
        <span className="font-sans text-[var(--thl-text-muted)]">
          {dict.simulations.compareMetricCost}
        </span>
        <span className={costDiff <= 0 ? 'text-emerald-400' : 'text-amber-400'}>
          {formatGpCompact(a.totalGpPerHour, locale)} vs{' '}
          {formatGpCompact(b.totalGpPerHour, locale)} ({costDiff >= 0 ? '+' : ''}
          {formatGpCompact(costDiff, locale)})
        </span>
      </div>
    </div>
  );
}

function HuntCompareGrid({
  a,
  b,
  locale,
  dict,
}: {
  a: HuntSimPayload;
  b: HuntSimPayload;
  locale: 'pt-BR' | 'en-US' | 'es-ES';
  dict: ReturnType<typeof useI18n>['dict'];
}) {
  const profitDiff = Math.round(b.netProfitPerHourGp - a.netProfitPerHourGp);
  const xpDiff = b.grossXpPerHourKk - a.grossXpPerHourKk;
  const xpCostDiff = Math.round(b.costPer1kkXpGp - a.costPer1kkXpGp);

  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono tabular-nums">
      <div className="rounded-lg bg-[var(--thl-card)] border border-[var(--thl-border)] p-3 flex flex-col gap-1">
        <span className="font-sans text-[var(--thl-text-muted)]">
          {dict.simulations.compareMetricProfit}
        </span>
        <span className={profitDiff >= 0 ? 'text-emerald-400 font-semibold' : 'text-rose-400 font-semibold'}>
          {formatGpCompact(a.netProfitPerHourGp, locale)} vs{' '}
          {formatGpCompact(b.netProfitPerHourGp, locale)} ({profitDiff >= 0 ? '+' : ''}
          {formatGpCompact(profitDiff, locale)})
        </span>
      </div>
      <div className="rounded-lg bg-[var(--thl-card)] border border-[var(--thl-border)] p-3 flex flex-col gap-1">
        <span className="font-sans text-[var(--thl-text-muted)]">
          {dict.simulations.compareMetricXpHour}
        </span>
        <span className={xpDiff >= 0 ? 'text-emerald-400 font-semibold' : 'text-rose-400 font-semibold'}>
          {a.grossXpPerHourKk.toFixed(1)}kk vs {b.grossXpPerHourKk.toFixed(1)}kk (
          {xpDiff >= 0 ? '+' : ''}
          {xpDiff.toFixed(1)}kk)
        </span>
      </div>
      <div className="rounded-lg bg-[var(--thl-card)] border border-[var(--thl-border)] p-3 flex flex-col gap-1">
        <span className="font-sans text-[var(--thl-text-muted)]">
          {dict.simulations.compareMetricXpCost}
        </span>
        <span className={xpCostDiff <= 0 ? 'text-emerald-400 font-semibold' : 'text-amber-400 font-semibold'}>
          {formatGpCompact(a.costPer1kkXpGp, locale)} vs{' '}
          {formatGpCompact(b.costPer1kkXpGp, locale)} ({xpCostDiff >= 0 ? '+' : ''}
          {formatGpCompact(xpCostDiff, locale)})
        </span>
      </div>
    </div>
  );
}
