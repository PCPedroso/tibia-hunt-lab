'use client';

import { useMemo, useState } from 'react';
import { BarChart3, Check, Layers, TrendingUp, X } from 'lucide-react';
import { useI18n } from '@/lib/i18n/context';
import { formatGpCompact, formatNumber, type PotionItem } from '@/lib/potions';
import {
  formatDurationExact,
  type RealHuntReport,
} from '@/lib/realReports';
import {
  buildReportsChartComparison,
  SUPPLY_CATEGORIES,
  type SupplyCategory,
} from '@/lib/reportsChart';
import { VOCATION_META, type CharacterCombatStats } from '@/lib/spells';

type ChartViewFocus = 'all' | 'economy' | 'supplies' | 'efficiency';
type SupplyScaleMode = 'gp' | 'pct';

const SERIES_COLORS = [
  { bg: 'bg-amber-400', text: 'text-amber-400', dot: 'bg-amber-400' },
  { bg: 'bg-sky-400', text: 'text-sky-400', dot: 'bg-sky-400' },
  { bg: 'bg-emerald-400', text: 'text-emerald-400', dot: 'bg-emerald-400' },
  { bg: 'bg-violet-400', text: 'text-violet-400', dot: 'bg-violet-400' },
  { bg: 'bg-orange-400', text: 'text-orange-400', dot: 'bg-orange-400' },
  { bg: 'bg-rose-400', text: 'text-rose-400', dot: 'bg-rose-400' },
] as const;

const CATEGORY_BAR_CLASS: Record<SupplyCategory, string> = {
  ammo: 'bg-amber-400',
  potions: 'bg-sky-400',
  runes: 'bg-violet-400',
  food_other: 'bg-slate-400',
};

const CATEGORY_TEXT_CLASS: Record<SupplyCategory, string> = {
  ammo: 'text-amber-400',
  potions: 'text-sky-400',
  runes: 'text-violet-400',
  food_other: 'text-slate-400',
};

interface ReportsChartComparisonPanelProps {
  reports: RealHuntReport[];
  selectedIds: string[];
  baselineId: string;
  potions: PotionItem[];
  combatStats: CharacterCombatStats;
  onChangeSelectedIds: (ids: string[]) => void;
  onChangeBaselineId: (id: string) => void;
  onClose: () => void;
}

function getReportScopeKey(report: RealHuntReport): string {
  if (report.characterSlotId) return `slot:${report.characterSlotId}`;
  return `voc:${report.vocation}`;
}

function formatSignedDeltaPct(
  value: number,
  baselineValue: number,
): { text: string; diffSign: 'up' | 'down' | 'flat' } | null {
  if (baselineValue === 0) return null;
  const pct = ((value - baselineValue) / Math.abs(baselineValue)) * 100;
  if (!Number.isFinite(pct)) return null;
  if (Math.abs(pct) < 0.05) {
    return { text: '0.0%', diffSign: 'flat' };
  }
  return {
    text: `${pct > 0 ? '+' : ''}${pct.toFixed(1)}%`,
    diffSign: pct > 0 ? 'up' : 'down',
  };
}

export function ReportsChartComparisonPanel({
  reports,
  selectedIds,
  baselineId,
  potions,
  combatStats,
  onChangeSelectedIds,
  onChangeBaselineId,
  onClose,
}: ReportsChartComparisonPanelProps) {
  const { locale, dict, formatMsg } = useI18n();
  const [viewFocus, setViewFocus] = useState<ChartViewFocus>('all');
  const [supplyScale, setSupplyScale] = useState<SupplyScaleMode>('gp');
  const [hoveredReportId, setHoveredReportId] = useState<string | null>(null);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const rawSelectedReports = useMemo(
    () => reports.filter((r) => selectedSet.has(r.id)),
    [reports, selectedSet],
  );

  const activeScopeKey = useMemo(() => {
    const baselineRep = rawSelectedReports.find((r) => r.id === baselineId);
    if (baselineRep) return getReportScopeKey(baselineRep);
    if (rawSelectedReports[0]) return getReportScopeKey(rawSelectedReports[0]);
    return null;
  }, [rawSelectedReports, baselineId]);

  const selectedReports = useMemo(() => {
    if (!activeScopeKey) return [];
    return rawSelectedReports.filter(
      (r) => getReportScopeKey(r) === activeScopeKey,
    );
  }, [rawSelectedReports, activeScopeKey]);

  const compatibleReports = useMemo(() => {
    const fallbackScope = activeScopeKey ?? (reports[0] ? getReportScopeKey(reports[0]) : null);
    if (!fallbackScope) return [];
    return reports.filter((r) => getReportScopeKey(r) === fallbackScope);
  }, [reports, activeScopeKey]);

  const comparison = useMemo(
    () =>
      buildReportsChartComparison({
        reports: selectedReports,
        potions,
        runePrices: combatStats.runePrices,
        baselineReportId: baselineId,
      }),
    [selectedReports, potions, combatStats.runePrices, baselineId],
  );

  const categoryLabels: Record<SupplyCategory, string> = {
    ammo: dict.reports.chartCompareCatAmmo,
    potions: dict.reports.chartCompareCatPotions,
    runes: dict.reports.chartCompareCatRunes,
    food_other: dict.reports.chartCompareCatOther,
  };

  const baselineSeries = useMemo(
    () =>
      comparison.series.find(
        (s) => s.report.id === comparison.highlights.baselineReportId,
      ) ?? comparison.series[0] ?? null,
    [comparison.series, comparison.highlights.baselineReportId],
  );

  const toggleReportSelection = (reportId: string) => {
    const target = reports.find((r) => r.id === reportId);
    if (!target) return;
    if (selectedSet.has(reportId)) {
      const next = selectedIds.filter((id) => id !== reportId);
      onChangeSelectedIds(next);
      if (baselineId === reportId && next[0]) {
        onChangeBaselineId(next[0]);
      }
      return;
    }
    const targetScope = getReportScopeKey(target);
    if (activeScopeKey && targetScope !== activeScopeKey) {
      return;
    }
    const next = [...selectedReports.map((r) => r.id), reportId];
    onChangeSelectedIds(next);
    if (!baselineId || !selectedReports.some((r) => r.id === baselineId)) {
      onChangeBaselineId(reportId);
    }
  };

  const applyQuickSelection = (limit: number | 'all') => {
    const slice =
      limit === 'all' ? compatibleReports : compatibleReports.slice(0, limit);
    const nextIds = slice.map((r) => r.id);
    onChangeSelectedIds(nextIds);
    // Keep oldest selected as baseline by default so "before -> after" reads intuitively
    const oldestInSlice = nextIds[nextIds.length - 1] ?? nextIds[0] ?? '';
    if (oldestInSlice) {
      onChangeBaselineId(oldestInSlice);
    }
  };

  const colorForIndex = (idx: number) =>
    SERIES_COLORS[idx % SERIES_COLORS.length];

  const showEconomy = viewFocus === 'all' || viewFocus === 'economy';
  const showSupplies = viewFocus === 'all' || viewFocus === 'supplies';
  const showEfficiency = viewFocus === 'all' || viewFocus === 'efficiency';

  const bestBalanceSeries = comparison.series.find(
    (s) => s.report.id === comparison.highlights.bestBalanceReportId,
  );
  const lowestCostXpSeries = comparison.series.find(
    (s) => s.report.id === comparison.highlights.lowestCostPer1kkXpReportId,
  );
  const tradeoff = comparison.highlights.tradeoff;

  return (
    <section
      aria-label={dict.reports.chartCompareTitle}
      className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4 md:p-5 flex flex-col gap-5"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b border-[var(--thl-border)]">
        <div className="min-w-0">
          <h2 className="font-display text-base md:text-lg font-bold text-[var(--thl-text)] flex items-center gap-2">
            <BarChart3
              className="w-4 h-4 text-[var(--thl-accent)] shrink-0"
              aria-hidden="true"
            />
            <span>{dict.reports.chartCompareTitle}</span>
          </h2>
          <p className="text-xs text-[var(--thl-text-muted)] mt-0.5 max-w-3xl">
            {dict.reports.chartCompareSubtitle}
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label={dict.common.close}
          className="w-9 h-9 rounded-lg flex items-center justify-center text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] hover:bg-[var(--thl-bg)] cursor-pointer shrink-0 self-end sm:self-start"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Multi-Report Selector */}
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-semibold text-[var(--thl-text)]">
              {dict.reports.chartCompareSelectLabel}
            </span>
            <span className="text-[var(--thl-text-muted)]">·</span>
            <span className="font-mono tabular-nums text-[var(--thl-accent)]">
              {formatMsg(dict.reports.chartCompareSelectCount, {
                count: selectedReports.length,
              })}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {reports.length >= 2 && (
              <button
                type="button"
                onClick={() => applyQuickSelection(2)}
                className="min-h-[32px] px-2.5 rounded-md bg-[var(--thl-bg)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-[11px] font-medium text-[var(--thl-text)] cursor-pointer whitespace-nowrap transition-colors"
              >
                {dict.reports.chartCompareQuickLast2}
              </button>
            )}
            {reports.length >= 3 && (
              <button
                type="button"
                onClick={() => applyQuickSelection(3)}
                className="min-h-[32px] px-2.5 rounded-md bg-[var(--thl-bg)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-[11px] font-medium text-[var(--thl-text)] cursor-pointer whitespace-nowrap transition-colors"
              >
                {dict.reports.chartCompareQuickLast3}
              </button>
            )}
            <button
              type="button"
              onClick={() => applyQuickSelection('all')}
              className="min-h-[32px] px-2.5 rounded-md bg-[var(--thl-bg)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-[11px] font-medium text-[var(--thl-text)] cursor-pointer whitespace-nowrap transition-colors"
            >
              {dict.reports.chartCompareQuickAll}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {reports.map((rep) => {
            const selectedIdx = selectedReports.findIndex((r) => r.id === rep.id);
            const isSelected = selectedIdx !== -1;
            const isIncompatible =
              Boolean(activeScopeKey) &&
              getReportScopeKey(rep) !== activeScopeKey;
            const isBaseline =
              isSelected && comparison.highlights.baselineReportId === rep.id;
            const color = isSelected ? colorForIndex(selectedIdx) : null;
            const repMetrics = comparison.series.find(
              (s) => s.report.id === rep.id,
            )?.metrics;
            const suppliesHour =
              repMetrics?.suppliesPerHourReal ??
              (rep.supplies * 3600) / Math.max(1, rep.durationSeconds);

            return (
              <div
                key={rep.id}
                onMouseEnter={() => isSelected && setHoveredReportId(rep.id)}
                onMouseLeave={() => setHoveredReportId(null)}
                className={`rounded-lg border p-2.5 flex items-center justify-between gap-2 transition-colors ${
                  isSelected
                    ? 'bg-[var(--thl-card-high)] border-[var(--thl-accent)]/70'
                    : isIncompatible
                      ? 'bg-[var(--thl-bg)] border-[var(--thl-border)] opacity-50'
                      : 'bg-[var(--thl-bg)] border-[var(--thl-border)] hover:border-[var(--thl-text-muted)]/60'
                }`}
              >
                <label
                  className={`flex items-start gap-2.5 min-w-0 flex-1 ${
                    isIncompatible ? 'cursor-not-allowed' : 'cursor-pointer'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={isSelected}
                    disabled={isIncompatible}
                    onChange={() => toggleReportSelection(rep.id)}
                    className="sr-only"
                    aria-label={rep.title}
                  />
                  <span
                    aria-hidden="true"
                    className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center border shrink-0 transition-colors ${
                      isSelected
                        ? 'bg-[var(--thl-accent)] border-[var(--thl-accent)] text-[var(--thl-on-accent)]'
                        : 'bg-[var(--thl-card)] border-[var(--thl-border)]'
                    }`}
                  >
                    {isSelected && <Check className="w-3 h-3" />}
                  </span>

                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 min-w-0">
                      {color && (
                        <span
                          aria-hidden="true"
                          className={`w-2 h-2 rounded-sm shrink-0 ${color.dot}`}
                        />
                      )}
                      <span className="text-xs font-semibold text-[var(--thl-text)] truncate">
                        {rep.title}
                      </span>
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-[var(--thl-text-muted)] block mt-0.5 truncate">
                      {rep.vocation ? VOCATION_META[rep.vocation].short : 'Hunt'}
                      {rep.characterName ? ` · ${rep.characterName}` : ''}
                      {' · '}
                      {formatDurationExact(rep.durationSeconds)}
                      {' · '}
                      {formatGpCompact(suppliesHour, locale)}/h
                      {isIncompatible
                        ? !rep.characterSlotId
                          ? ' · Sem personagem'
                          : ' · Outro personagem'
                        : ''}
                    </span>
                  </span>
                </label>

                {isSelected && selectedReports.length >= 2 && (
                  <button
                    type="button"
                    onClick={() => onChangeBaselineId(rep.id)}
                    className={`min-h-[28px] px-2 rounded text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      isBaseline
                        ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] font-semibold'
                        : 'bg-[var(--thl-bg)] text-[var(--thl-text-muted)] border border-[var(--thl-border)] hover:text-[var(--thl-text)]'
                    }`}
                  >
                    {isBaseline
                      ? dict.reports.chartCompareBaselineTag
                      : dict.reports.chartCompareSetBaseline}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Empty / < 2 selected guard */}
      {selectedReports.length < 2 ? (
        <div className="rounded-lg border border-[var(--thl-border)] bg-[var(--thl-bg)] p-6 text-center flex flex-col items-center gap-2">
          <BarChart3
            className="w-5 h-5 text-[var(--thl-accent)]"
            aria-hidden="true"
          />
          <p className="text-sm font-semibold text-[var(--thl-text)]">
            {dict.reports.chartCompareNeedTwoTitle}
          </p>
          <p className="text-xs text-[var(--thl-text-muted)] max-w-md">
            {dict.reports.chartCompareNeedTwoBody}
          </p>
        </div>
      ) : (
        <>
          {/* Focus Filter Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-[var(--thl-border)]">
            <div
              role="tablist"
              aria-label={dict.reports.chartCompareTitle}
              className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)]"
            >
              {(
                [
                  { id: 'all', label: dict.reports.chartCompareViewAll },
                  { id: 'economy', label: dict.reports.chartCompareViewEconomy },
                  { id: 'supplies', label: dict.reports.chartCompareViewSupplies },
                  {
                    id: 'efficiency',
                    label: dict.reports.chartCompareViewEfficiency,
                  },
                ] as Array<{ id: ChartViewFocus; label: string }>
              ).map((tab) => {
                const active = viewFocus === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setViewFocus(tab.id)}
                    className={`min-h-[34px] px-3 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      active
                        ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] font-semibold'
                        : 'text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {baselineSeries && (
              <span className="text-[11px] font-mono text-[var(--thl-text-muted)]">
                {dict.reports.chartCompareBaselineTag}:{' '}
                <strong className="text-[var(--thl-text)]">
                  {baselineSeries.report.title}
                </strong>
              </span>
            )}
          </div>

          {/* 4 Analytical Takeaways */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {/* Driver */}
            <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-3 flex flex-col gap-1">
              <span className="text-[11px] text-[var(--thl-text-muted)]">
                {dict.reports.chartCompareInsightDriverTitle}
              </span>
              {tradeoff && tradeoff.topItemName ? (
                <>
                  <span className="font-mono text-sm font-bold text-[var(--thl-accent)] truncate">
                    {tradeoff.topItemName}
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-[var(--thl-text-muted)]">
                    {formatMsg(dict.reports.chartCompareInsightDriverBody, {
                      delta: formatGpCompact(
                        tradeoff.topItemDeltaGpPerHour,
                        locale,
                      ),
                      item: tradeoff.topItemName,
                      fromVal: formatGpCompact(
                        tradeoff.topItemFromGpPerHour,
                        locale,
                      ),
                      toVal: formatGpCompact(
                        tradeoff.topItemToGpPerHour,
                        locale,
                      ),
                    })}
                  </span>
                </>
              ) : tradeoff ? (
                <>
                  <span className="font-mono text-sm font-bold text-[var(--thl-accent)] tabular-nums">
                    +{formatGpCompact(tradeoff.suppliesDeltaGpPerHour, locale)}/h
                  </span>
                  <span className="text-[11px] text-[var(--thl-text-muted)]">
                    {dict.reports.chartCompareInsightDriverFallback}
                  </span>
                </>
              ) : (
                <span className="text-xs text-[var(--thl-text-muted)]">—</span>
              )}
            </div>

            {/* Best Balance */}
            <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-3 flex flex-col gap-1">
              <span className="text-[11px] text-[var(--thl-text-muted)]">
                {dict.reports.chartCompareInsightBestBalanceTitle}
              </span>
              {bestBalanceSeries ? (
                <>
                  <span
                    className={`font-mono text-sm font-bold tabular-nums ${
                      bestBalanceSeries.metrics.balancePerHourReal >= 0
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {bestBalanceSeries.metrics.balancePerHourReal >= 0 ? '+' : '-'}
                    {formatGpCompact(
                      Math.abs(bestBalanceSeries.metrics.balancePerHourReal),
                      locale,
                    )}
                    /h
                  </span>
                  <span className="text-[11px] text-[var(--thl-text-muted)] truncate">
                    {bestBalanceSeries.report.title}
                  </span>
                </>
              ) : (
                <span className="text-xs text-[var(--thl-text-muted)]">—</span>
              )}
            </div>

            {/* Lowest Cost / 1kk XP */}
            <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-3 flex flex-col gap-1">
              <span className="text-[11px] text-[var(--thl-text-muted)]">
                {dict.reports.chartCompareInsightLowestCostXpTitle}
              </span>
              {lowestCostXpSeries ? (
                <>
                  <span className="font-mono text-sm font-bold tabular-nums text-[var(--thl-text)]">
                    {formatGpCompact(
                      lowestCostXpSeries.metrics.costPer1kkXpReal,
                      locale,
                    )}
                  </span>
                  <span className="text-[11px] text-[var(--thl-text-muted)] truncate">
                    {lowestCostXpSeries.report.title}
                  </span>
                </>
              ) : (
                <span className="text-xs text-[var(--thl-text-muted)]">—</span>
              )}
            </div>

            {/* Tradeoff */}
            <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-3 flex flex-col gap-1">
              <span className="text-[11px] text-[var(--thl-text-muted)]">
                {dict.reports.chartCompareInsightTradeoffTitle}
              </span>
              {tradeoff ? (
                <>
                  <span className="font-mono text-xs font-bold tabular-nums text-[var(--thl-text)]">
                    Supplies{' '}
                    {tradeoff.suppliesDeltaPct !== null
                      ? `+${tradeoff.suppliesDeltaPct.toFixed(1)}%`
                      : `+${formatGpCompact(tradeoff.suppliesDeltaGpPerHour, locale)}/h`}
                    {' · '}XP{' '}
                    {tradeoff.xpDeltaPct !== null
                      ? `${tradeoff.xpDeltaPct >= 0 ? '+' : ''}${tradeoff.xpDeltaPct.toFixed(1)}%`
                      : '—'}
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-[var(--thl-text-muted)] truncate">
                    {tradeoff.fromTitle} → {tradeoff.toTitle}
                  </span>
                </>
              ) : (
                <span className="text-xs text-[var(--thl-text-muted)]">—</span>
              )}
            </div>
          </div>

          {/* Chart 1: Hourly Economics (Grouped Horizontal Bars) */}
          {showEconomy && (
            <div className="flex flex-col gap-3 pt-4 border-t border-[var(--thl-border)]">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--thl-text)]">
                    {dict.reports.chartCompareEconomyTitle}
                  </h3>
                  <p className="text-xs text-[var(--thl-text-muted)]">
                    {dict.reports.chartCompareEconomySub}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-[11px] text-[var(--thl-text-muted)] shrink-0">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-emerald-400" aria-hidden="true" />
                    <span>{dict.reports.chartCompareLootLabel}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-amber-400" aria-hidden="true" />
                    <span>{dict.reports.chartCompareSuppliesLabel}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-sky-400" aria-hidden="true" />
                    <span>{dict.reports.chartCompareBalanceLabel}</span>
                  </span>
                </div>
              </div>

              {/* Scale Axis Header */}
              <div className="hidden md:grid md:grid-cols-12 gap-3 text-[10px] font-mono tabular-nums text-[var(--thl-text-muted)]">
                <div className="md:col-span-4" />
                <div className="md:col-span-8 flex items-center justify-between border-b border-[var(--thl-border)] pb-1">
                  <span>0 gp/h</span>
                  <span>
                    {formatGpCompact(
                      comparison.scales.maxEconomyGpPerHour * 0.5,
                      locale,
                    )}
                    /h
                  </span>
                  <span>
                    {formatGpCompact(
                      comparison.scales.maxEconomyGpPerHour,
                      locale,
                    )}
                    /h
                  </span>
                </div>
              </div>

              <div className="flex flex-col divide-y divide-[var(--thl-border)]/70">
                {comparison.series.map((item, idx) => {
                  const seriesColor = colorForIndex(idx);
                  const isDimmed =
                    hoveredReportId !== null &&
                    hoveredReportId !== item.report.id;
                  const maxScale = comparison.scales.maxEconomyGpPerHour;
                  const lootPct = Math.min(
                    100,
                    (item.metrics.lootPerHourReal / maxScale) * 100,
                  );
                  const suppliesPct = Math.min(
                    100,
                    (item.metrics.suppliesPerHourReal / maxScale) * 100,
                  );
                  const balanceAbsPct = Math.min(
                    100,
                    (Math.abs(item.metrics.balancePerHourReal) / maxScale) * 100,
                  );
                  const suppliesDelta =
                    baselineSeries &&
                    baselineSeries.report.id !== item.report.id
                      ? formatSignedDeltaPct(
                          item.metrics.suppliesPerHourReal,
                          baselineSeries.metrics.suppliesPerHourReal,
                        )
                      : null;

                  return (
                    <div
                      key={item.report.id}
                      onMouseEnter={() => setHoveredReportId(item.report.id)}
                      onMouseLeave={() => setHoveredReportId(null)}
                      className={`py-3 grid grid-cols-1 md:grid-cols-12 gap-3 items-center transition-opacity duration-150 ${
                        isDimmed ? 'opacity-45' : 'opacity-100'
                      }`}
                    >
                      <div className="md:col-span-4 min-w-0 flex flex-col gap-0.5">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-2.5 h-2.5 rounded-xs shrink-0 ${seriesColor.bg}`}
                            aria-hidden="true"
                          />
                          <span className="text-xs font-semibold text-[var(--thl-text)] truncate">
                            {item.report.title}
                          </span>
                          {baselineSeries?.report.id === item.report.id && (
                            <span className="text-[10px] font-mono text-[var(--thl-accent)] shrink-0">
                              · {dict.reports.chartCompareBaselineTag}
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] font-mono tabular-nums text-[var(--thl-text-muted)]">
                          {item.report.vocation
                            ? VOCATION_META[item.report.vocation].short
                            : 'Hunt'}
                          {' · '}
                          {item.metrics.durationFormatted}
                          {item.report.sessionStart
                            ? ` · ${item.report.sessionStart.split(',')[0]}`
                            : ''}
                        </span>
                      </div>

                      <div className="md:col-span-8 flex flex-col gap-2">
                        {/* Loot */}
                        <div className="grid grid-cols-12 gap-2 items-center text-[11px]">
                          <span className="col-span-3 sm:col-span-2 text-[var(--thl-text-muted)] truncate">
                            {dict.reports.chartCompareLootLabel}
                          </span>
                          <div className="col-span-6 sm:col-span-7 h-2.5 rounded bg-[var(--thl-bg)] overflow-hidden relative">
                            <div
                              className="h-full rounded bg-emerald-400"
                              style={{ width: `${Math.max(1.5, lootPct)}%` }}
                            />
                          </div>
                          <span className="col-span-3 text-right font-mono tabular-nums text-[var(--thl-text)]">
                            {formatGpCompact(item.metrics.lootPerHourReal, locale)}
                            /h
                          </span>
                        </div>

                        {/* Supplies */}
                        <div className="grid grid-cols-12 gap-2 items-center text-[11px]">
                          <span className="col-span-3 sm:col-span-2 text-[var(--thl-text-muted)] truncate">
                            {dict.reports.chartCompareSuppliesLabel}
                          </span>
                          <div className="col-span-6 sm:col-span-7 h-2.5 rounded bg-[var(--thl-bg)] overflow-hidden relative">
                            <div
                              className="h-full rounded bg-amber-400"
                              style={{
                                width: `${Math.max(1.5, suppliesPct)}%`,
                              }}
                            />
                          </div>
                          <span className="col-span-3 text-right font-mono tabular-nums text-[var(--thl-text)]">
                            {formatGpCompact(
                              item.metrics.suppliesPerHourReal,
                              locale,
                            )}
                            /h
                            {suppliesDelta && (
                              <span
                                className={`ml-1 text-[10px] ${
                                  suppliesDelta.diffSign === 'up'
                                    ? 'text-rose-400'
                                    : suppliesDelta.diffSign === 'down'
                                      ? 'text-emerald-400'
                                      : 'text-[var(--thl-text-muted)]'
                                }`}
                              >
                                ({suppliesDelta.text})
                              </span>
                            )}
                          </span>
                        </div>

                        {/* Balance */}
                        <div className="grid grid-cols-12 gap-2 items-center text-[11px]">
                          <span className="col-span-3 sm:col-span-2 text-[var(--thl-text-muted)] truncate">
                            {dict.reports.chartCompareBalanceLabel}
                          </span>
                          <div className="col-span-6 sm:col-span-7 h-2.5 rounded bg-[var(--thl-bg)] overflow-hidden relative">
                            <div
                              className={`h-full rounded ${
                                item.metrics.balancePerHourReal >= 0
                                  ? 'bg-sky-400'
                                  : 'bg-rose-500'
                              }`}
                              style={{
                                width: `${Math.max(1.5, balanceAbsPct)}%`,
                              }}
                            />
                          </div>
                          <span
                            className={`col-span-3 text-right font-mono font-semibold tabular-nums ${
                              item.metrics.balancePerHourReal >= 0
                                ? 'text-emerald-400'
                                : 'text-rose-400'
                            }`}
                          >
                            {item.metrics.balancePerHourReal >= 0 ? '+' : '-'}
                            {formatGpCompact(
                              Math.abs(item.metrics.balancePerHourReal),
                              locale,
                            )}
                            /h
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Chart 2: Stacked Supplies Breakdown + Item-by-Item X-Ray */}
          {showSupplies && (
            <div className="flex flex-col gap-4 pt-4 border-t border-[var(--thl-border)]">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--thl-text)] flex items-center gap-2">
                    <Layers
                      className="w-4 h-4 text-[var(--thl-accent)]"
                      aria-hidden="true"
                    />
                    <span>{dict.reports.chartCompareSuppliesTitle}</span>
                  </h3>
                  <p className="text-xs text-[var(--thl-text-muted)] mt-0.5">
                    {dict.reports.chartCompareSuppliesSub}
                  </p>
                </div>

                {/* Scale Toggle: gp/h vs 100% */}
                <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] shrink-0 self-start">
                  <button
                    type="button"
                    onClick={() => setSupplyScale('gp')}
                    className={`min-h-[30px] px-2.5 rounded text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                      supplyScale === 'gp'
                        ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] font-semibold'
                        : 'text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
                    }`}
                  >
                    {dict.reports.chartCompareScaleGp}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSupplyScale('pct')}
                    className={`min-h-[30px] px-2.5 rounded text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                      supplyScale === 'pct'
                        ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] font-semibold'
                        : 'text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
                    }`}
                  >
                    {dict.reports.chartCompareScalePct}
                  </button>
                </div>
              </div>

              {/* Category Legend */}
              <div className="flex flex-wrap items-center gap-4 text-[11px] text-[var(--thl-text-muted)]">
                {SUPPLY_CATEGORIES.map((cat) => (
                  <span key={cat} className="inline-flex items-center gap-1.5">
                    <span
                      className={`w-2.5 h-2.5 rounded-xs ${CATEGORY_BAR_CLASS[cat]}`}
                      aria-hidden="true"
                    />
                    <span>{categoryLabels[cat]}</span>
                  </span>
                ))}
              </div>

              {/* Stacked Bars per Selected Report */}
              <div className="flex flex-col divide-y divide-[var(--thl-border)]/70">
                {comparison.series.map((item, idx) => {
                  const seriesColor = colorForIndex(idx);
                  const isDimmed =
                    hoveredReportId !== null &&
                    hoveredReportId !== item.report.id;
                  const totalDenominator =
                    supplyScale === 'pct'
                      ? Math.max(1, item.itemizedTotalGpPerHour)
                      : comparison.scales.maxSuppliesGpPerHour;
                  const barTotalWidthPct =
                    supplyScale === 'pct'
                      ? 100
                      : Math.min(
                          100,
                          (Math.max(
                            item.itemizedTotalGpPerHour,
                            item.metrics.suppliesPerHourReal,
                          ) /
                            comparison.scales.maxSuppliesGpPerHour) *
                            100,
                        );

                  return (
                    <div
                      key={item.report.id}
                      onMouseEnter={() => setHoveredReportId(item.report.id)}
                      onMouseLeave={() => setHoveredReportId(null)}
                      className={`py-3 flex flex-col gap-2 transition-opacity duration-150 ${
                        isDimmed ? 'opacity-45' : 'opacity-100'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="inline-flex items-center gap-2 font-semibold text-[var(--thl-text)] min-w-0">
                          <span
                            className={`w-2.5 h-2.5 rounded-xs shrink-0 ${seriesColor.bg}`}
                            aria-hidden="true"
                          />
                          <span className="truncate">{item.report.title}</span>
                        </span>
                        <span className="font-mono tabular-nums text-[var(--thl-text)]">
                          {formatGpCompact(
                            item.metrics.suppliesPerHourReal,
                            locale,
                          )}
                          /h
                        </span>
                      </div>

                      {item.hasSupplyBreakdown &&
                      item.itemizedTotalGpPerHour > 0 ? (
                        <>
                          <div className="h-5 w-full rounded bg-[var(--thl-bg)] overflow-hidden">
                            <div
                              className="h-full flex overflow-hidden rounded"
                              style={{
                                width: `${Math.max(2, barTotalWidthPct)}%`,
                              }}
                            >
                              {SUPPLY_CATEGORIES.map((cat) => {
                                const val = item.categoriesGpPerHour[cat];
                                if (val <= 0) return null;
                                const segWidth =
                                  supplyScale === 'pct'
                                    ? item.categoriesSharePct[cat]
                                    : (val /
                                        Math.max(
                                          1,
                                          item.itemizedTotalGpPerHour,
                                        )) *
                                      100;
                                return (
                                  <div
                                    key={cat}
                                    className={`${CATEGORY_BAR_CLASS[cat]} h-full`}
                                    style={{ width: `${segWidth}%` }}
                                    title={`${categoryLabels[cat]}: ${formatGpCompact(val, locale)}/h (${item.categoriesSharePct[cat].toFixed(1)}%)`}
                                  />
                                );
                              })}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono tabular-nums">
                            {SUPPLY_CATEGORIES.map((cat) => {
                              const val = item.categoriesGpPerHour[cat];
                              if (val <= 0) return null;
                              return (
                                <span
                                  key={cat}
                                  className={CATEGORY_TEXT_CLASS[cat]}
                                >
                                  {categoryLabels[cat]}{' '}
                                  {formatGpCompact(val, locale)}/h (
                                  {item.categoriesSharePct[cat].toFixed(0)}%)
                                </span>
                              );
                            })}
                          </div>
                        </>
                      ) : (
                        <div className="flex flex-col gap-1.5">
                          <div className="h-5 w-full rounded bg-[var(--thl-bg)] overflow-hidden">
                            <div
                              className="h-full rounded bg-slate-500/60"
                              style={{
                                width: `${Math.max(
                                  2,
                                  supplyScale === 'pct'
                                    ? 100
                                    : (item.metrics.suppliesPerHourReal /
                                        Math.max(1, totalDenominator)) *
                                        100,
                                )}%`,
                              }}
                            />
                          </div>
                          <span className="text-[11px] text-[var(--thl-text-muted)]">
                            {dict.reports.chartCompareNoItemizedNote}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Item-by-Item Supply Matrix */}
              {comparison.supplyItemsMatrix.length > 0 && (
                <div className="flex flex-col gap-3 pt-4 border-t border-[var(--thl-border)]">
                  <div>
                    <h4 className="text-xs font-semibold text-[var(--thl-text)]">
                      {dict.reports.chartCompareItemsMatrixTitle}
                    </h4>
                    <p className="text-[11px] text-[var(--thl-text-muted)] mt-0.5">
                      {dict.reports.chartCompareItemsMatrixSub}
                    </p>
                  </div>

                  <div className="flex flex-col divide-y divide-[var(--thl-border)]/70">
                    {comparison.supplyItemsMatrix.slice(0, 3).map((row) => {
                      const firstPricedCell = Object.values(row.byReportId).find(
                        (c) => c.unitPriceGp !== null,
                      );
                      return (
                        <div
                          key={row.normalizedKey}
                          className="py-3 grid grid-cols-1 md:grid-cols-12 gap-3 items-start"
                        >
                          <div className="md:col-span-4 min-w-0 flex flex-col gap-0.5">
                            <span className="text-xs font-semibold text-[var(--thl-text)] truncate">
                              {row.displayName}
                            </span>
                            <span className="text-[11px] font-mono tabular-nums text-[var(--thl-text-muted)]">
                              <span className={CATEGORY_TEXT_CLASS[row.category]}>
                                {categoryLabels[row.category]}
                              </span>
                              {' · '}
                              {firstPricedCell?.unitPriceGp !== null &&
                              firstPricedCell?.unitPriceGp !== undefined
                                ? `${formatNumber(firstPricedCell.unitPriceGp, 0, locale)} gp/un`
                                : '— gp/un'}
                              {row.maxDeltaGpPerHour > 0
                                ? ` · Δ ${formatGpCompact(row.maxDeltaGpPerHour, locale)}/h`
                                : ''}
                            </span>
                          </div>

                          <div className="md:col-span-8 flex flex-col gap-1.5">
                            {comparison.series.map((s, idx) => {
                              const cell = row.byReportId[s.report.id];
                              const gpPerHour = cell?.gpPerHour ?? 0;
                              const countPerHour = cell?.countPerHour ?? 0;
                              const barPct =
                                gpPerHour > 0
                                  ? Math.max(
                                      2,
                                      (gpPerHour /
                                        comparison.scales.maxSupplyItemGpPerHour) *
                                        100,
                                    )
                                  : 0;
                              const color = colorForIndex(idx);
                              const isDimmed =
                                hoveredReportId !== null &&
                                hoveredReportId !== s.report.id;

                              return (
                                <div
                                  key={s.report.id}
                                  className={`grid grid-cols-12 gap-2 items-center text-[11px] transition-opacity duration-150 ${
                                    isDimmed ? 'opacity-45' : 'opacity-100'
                                  }`}
                                >
                                  <span className="col-span-4 sm:col-span-3 truncate text-[var(--thl-text-muted)]">
                                    {s.report.title}
                                  </span>
                                  <div className="col-span-4 sm:col-span-5 h-2 rounded bg-[var(--thl-bg)] overflow-hidden">
                                    {barPct > 0 && (
                                      <div
                                        className={`h-full rounded ${color.bg}`}
                                        style={{ width: `${barPct}%` }}
                                      />
                                    )}
                                  </div>
                                  <span className="col-span-4 text-right font-mono tabular-nums text-[var(--thl-text)] truncate">
                                    {gpPerHour > 0
                                      ? `${formatGpCompact(gpPerHour, locale)}/h · ${formatNumber(Math.round(countPerHour), 0, locale)}/h`
                                      : '0'}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Chart 3: Efficiency & Return (XP/h, Cost/1kk XP, Real DPS) */}
          {showEfficiency && (
            <div className="flex flex-col gap-3 pt-4 border-t border-[var(--thl-border)]">
              <div>
                <h3 className="text-sm font-semibold text-[var(--thl-text)] flex items-center gap-2">
                  <TrendingUp
                    className="w-4 h-4 text-[var(--thl-accent)]"
                    aria-hidden="true"
                  />
                  <span>{dict.reports.chartCompareEfficiencyTitle}</span>
                </h3>
                <p className="text-xs text-[var(--thl-text-muted)] mt-0.5">
                  {dict.reports.chartCompareEfficiencySub}
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                {(
                  [
                    {
                      key: 'xp',
                      title: dict.reports.chartCompareMetricXpHour,
                      higherIsBetter: true,
                      max: comparison.scales.maxXpPerHourKk,
                      getValue: (s) => s.metrics.xpPerHourKkReal,
                      formatVal: (v) => `${v.toFixed(2)} kk/h`,
                    },
                    {
                      key: 'costXp',
                      title: dict.reports.chartCompareMetricCost1kkXp,
                      higherIsBetter: false,
                      max: comparison.scales.maxCostPer1kkXpGp,
                      getValue: (s) => s.metrics.costPer1kkXpReal,
                      formatVal: (v) => formatGpCompact(v, locale),
                    },
                    {
                      key: 'dps',
                      title: dict.reports.chartCompareMetricDpsReal,
                      higherIsBetter: true,
                      max: comparison.scales.maxDpsReal,
                      getValue: (s) => s.metrics.dpsAvgReal,
                      formatVal: (v) =>
                        `${formatNumber(Math.round(v), 0, locale)} DPS`,
                    },
                  ] as Array<{
                    key: string;
                    title: string;
                    higherIsBetter: boolean;
                    max: number;
                    getValue: (s: (typeof comparison.series)[number]) => number;
                    formatVal: (v: number) => string;
                  }>
                ).map((metricBlock) => (
                  <div
                    key={metricBlock.key}
                    className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-3.5 flex flex-col gap-3"
                  >
                    <h4 className="text-xs font-semibold text-[var(--thl-text)]">
                      {metricBlock.title}
                    </h4>

                    <div className="flex flex-col gap-2.5">
                      {comparison.series.map((s, idx) => {
                        const val = metricBlock.getValue(s);
                        const pct = Math.min(
                          100,
                          (val / Math.max(1e-6, metricBlock.max)) * 100,
                        );
                        const color = colorForIndex(idx);
                        const baseVal = baselineSeries
                          ? metricBlock.getValue(baselineSeries)
                          : null;
                        const delta =
                          baselineSeries &&
                          baselineSeries.report.id !== s.report.id &&
                          baseVal !== null
                            ? formatSignedDeltaPct(val, baseVal)
                            : null;
                        const deltaPositiveSemantic = delta
                          ? metricBlock.higherIsBetter
                            ? delta.diffSign === 'up'
                            : delta.diffSign === 'down'
                          : null;

                        return (
                          <div key={s.report.id} className="flex flex-col gap-1">
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="truncate text-[var(--thl-text-muted)]">
                                {s.report.title}
                              </span>
                              <span className="font-mono font-semibold tabular-nums text-[var(--thl-text)] shrink-0">
                                {metricBlock.formatVal(val)}
                                {delta && (
                                  <span
                                    className={`ml-1 text-[10px] ${
                                      delta.diffSign === 'flat'
                                        ? 'text-[var(--thl-text-muted)]'
                                        : deltaPositiveSemantic
                                          ? 'text-emerald-400'
                                          : 'text-rose-400'
                                    }`}
                                  >
                                    ({delta.text})
                                  </span>
                                )}
                              </span>
                            </div>
                            <div className="h-2 w-full rounded bg-[var(--thl-card)] overflow-hidden">
                              <div
                                className={`h-full rounded ${color.bg}`}
                                style={{
                                  width: `${val > 0 ? Math.max(2, pct) : 0}%`,
                                }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
