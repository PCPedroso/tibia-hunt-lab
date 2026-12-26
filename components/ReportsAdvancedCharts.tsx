'use client';

import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { Crown, Eye, Loader2, Lock, MapPin } from 'lucide-react';
import type { ChartAccessDecision, ChartModelId } from '@/lib/chartAccess';
import type { LocaleId } from '@/lib/i18n/types';
import { formatGpCompact, formatNumber } from '@/lib/potions';
import {
  SUPPLY_CATEGORIES,
  type ReportChartSeriesItem,
  type SupplyCategory,
} from '@/lib/reportsChart';

const SERIES_HEX = [
  '#fbbf24', // amber-400
  '#38bdf8', // sky-400
  '#34d399', // emerald-400
  '#a78bfa', // violet-400
  '#fb923c', // orange-400
  '#fb7185', // rose-400
] as const;

const CATEGORY_HEX: Record<SupplyCategory, string> = {
  ammo: '#fbbf24',
  potions: '#38bdf8',
  runes: '#a78bfa',
  food_other: '#94a3b8',
};

const TOOLTIP_BOX_CLASS =
  'rounded-lg border border-[var(--thl-border)] bg-[var(--thl-card-high)] px-3 py-2 text-[11px] shadow-lg text-[var(--thl-text)] flex flex-col gap-1 max-w-[260px]';

function getShortAxisLabel(title: string): string {
  const trimmed = title.trim();
  if (trimmed.length <= 18) return trimmed;
  return `${trimmed.slice(0, 17)}…`;
}

function getChronologicalTimestamp(item: ReportChartSeriesItem): number {
  const start = item.report.sessionStart?.trim();
  if (start) {
    const normalized = start.replace(', ', 'T').replace(' ', 'T');
    const parsed = Date.parse(normalized);
    if (Number.isFinite(parsed)) return parsed;
  }
  return item.report.createdAtMs || 0;
}

interface CustomTooltipPayloadItem {
  name?: string | number;
  value?: unknown;
  color?: string;
  payload?: unknown;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: readonly CustomTooltipPayloadItem[];
}

export interface AdvancedChartCommonProps {
  series: ReportChartSeriesItem[];
  locale: LocaleId;
  getLocationLabel: (item: ReportChartSeriesItem) => string | null;
  hoveredReportId: string | null;
  onHoverReportId: (id: string | null) => void;
}

export function EconomyColumnsChart({
  series,
  locale,
  getLocationLabel,
  labels,
}: AdvancedChartCommonProps & {
  labels: { loot: string; supplies: string; balance: string };
}) {
  const data = useMemo(
    () =>
      series.map((item) => ({
        id: item.report.id,
        shortLabel: getShortAxisLabel(item.report.title),
        title: item.report.title,
        location: getLocationLabel(item),
        loot: Math.round(item.metrics.lootPerHourReal),
        supplies: Math.round(item.metrics.suppliesPerHourReal),
        balance: Math.round(item.metrics.balancePerHourReal),
      })),
    [series, getLocationLabel],
  );

  const renderTooltip = ({ active, payload }: CustomTooltipProps) => {
    if (!active || !payload || payload.length === 0) return null;
    const row = payload[0]?.payload as (typeof data)[number] | undefined;
    if (!row) return null;
    return (
      <div className={TOOLTIP_BOX_CLASS}>
        <div className="font-semibold tabular-nums">{row.title}</div>
        {row.location && (
          <div className="text-[10px] text-[var(--thl-accent)]/90 font-medium">
            {row.location}
          </div>
        )}
        <div className="flex items-center justify-between gap-3 font-mono tabular-nums">
          <span className="text-emerald-400">{labels.loot}</span>
          <span>{formatGpCompact(row.loot, locale)}/h</span>
        </div>
        <div className="flex items-center justify-between gap-3 font-mono tabular-nums">
          <span className="text-amber-400">{labels.supplies}</span>
          <span>{formatGpCompact(row.supplies, locale)}/h</span>
        </div>
        <div className="flex items-center justify-between gap-3 font-mono tabular-nums">
          <span className={row.balance >= 0 ? 'text-sky-400' : 'text-rose-400'}>
            {labels.balance}
          </span>
          <span className={row.balance >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
            {row.balance >= 0 ? '+' : '-'}
            {formatGpCompact(Math.abs(row.balance), locale)}/h
          </span>
        </div>
      </div>
    );
  };

  return (
    <div className="w-full h-[290px]" data-chart-model="economy_columns">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 12, left: 4, bottom: 8 }}>
          <CartesianGrid stroke="rgba(148,163,184,0.16)" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="shortLabel"
            tick={{ fill: '#94a3b8', fontSize: 11 }}
            axisLine={{ stroke: 'rgba(148,163,184,0.28)' }}
            tickLine={false}
          />
          <YAxis
            tickFormatter={(v: number) => formatGpCompact(v, locale)}
            tick={{ fill: '#94a3b8', fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={62}
          />
          <ReferenceLine y={0} stroke="rgba(148,163,184,0.45)" />
          <Tooltip content={renderTooltip} cursor={{ fill: 'rgba(148,163,184,0.08)' }} />
          <Bar dataKey="loot" name={labels.loot} fill="#34d399" radius={[4, 4, 0, 0]} maxBarSize={32} />
          <Bar dataKey="supplies" name={labels.supplies} fill="#fbbf24" radius={[4, 4, 0, 0]} maxBarSize={32} />
          <Bar dataKey="balance" name={labels.balance} radius={[4, 4, 0, 0]} maxBarSize={32}>
            {data.map((entry) => (
              <Cell
                key={entry.id}
                fill={entry.balance >= 0 ? '#38bdf8' : '#f43f5e'}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function EconomyLineChart({
  series,
  locale,
  getLocationLabel,
  labels,
}: AdvancedChartCommonProps & {
  labels: { loot: string; supplies: string; balance: string };
}) {
  const data = useMemo(
    () =>
      [...series]
        .sort((a, b) => getChronologicalTimestamp(a) - getChronologicalTimestamp(b))
        .map((item) => ({
          id: item.report.id,
          shortLabel: getShortAxisLabel(item.report.title),
          title: item.report.title,
          location: getLocationLabel(item),
          loot: Math.round(item.metrics.lootPerHourReal),
          supplies: Math.round(item.metrics.suppliesPerHourReal),
          balance: Math.round(item.metrics.balancePerHourReal),
        })),
    [series, getLocationLabel],
  );

  const renderTooltip = ({ active, payload }: CustomTooltipProps) => {
    if (!active || !payload || payload.length === 0) return null;
    const row = payload[0]?.payload as (typeof data)[number] | undefined;
    if (!row) return null;
    return (
      <div className={TOOLTIP_BOX_CLASS}>
        <div className="font-semibold tabular-nums">{row.title}</div>
        {row.location && (
          <div className="text-[10px] text-[var(--thl-accent)]/90 font-medium">
            {row.location}
          </div>
        )}
        <div className="flex items-center justify-between gap-3 font-mono tabular-nums">
          <span className="text-emerald-400">{labels.loot}</span>
          <span>{formatGpCompact(row.loot, locale)}/h</span>
        </div>
        <div className="flex items-center justify-between gap-3 font-mono tabular-nums">
          <span className="text-amber-400">{labels.supplies}</span>
          <span>{formatGpCompact(row.supplies, locale)}/h</span>
        </div>
        <div className="flex items-center justify-between gap-3 font-mono tabular-nums">
          <span className="text-sky-400">{labels.balance}</span>
          <span className={row.balance >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
            {row.balance >= 0 ? '+' : '-'}
            {formatGpCompact(Math.abs(row.balance), locale)}/h
          </span>
        </div>
      </div>
    );
  };

  return (
    <div className="w-full h-[290px]" data-chart-model="economy_line">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 10, right: 16, left: 4, bottom: 8 }}>
          <CartesianGrid stroke="rgba(148,163,184,0.16)" strokeDasharray="3 3" />
          <XAxis
            dataKey="shortLabel"
            tick={{ fill: '#94a3b8', fontSize: 11 }}
            axisLine={{ stroke: 'rgba(148,163,184,0.28)' }}
            tickLine={false}
          />
          <YAxis
            tickFormatter={(v: number) => formatGpCompact(v, locale)}
            tick={{ fill: '#94a3b8', fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={62}
          />
          <ReferenceLine y={0} stroke="rgba(148,163,184,0.45)" strokeDasharray="4 4" />
          <Tooltip content={renderTooltip} />
          <Line
            type="monotone"
            dataKey="loot"
            name={labels.loot}
            stroke="#34d399"
            strokeWidth={2.5}
            dot={{ r: 4, fill: '#34d399' }}
            activeDot={{ r: 6 }}
          />
          <Line
            type="monotone"
            dataKey="supplies"
            name={labels.supplies}
            stroke="#fbbf24"
            strokeWidth={2.5}
            dot={{ r: 4, fill: '#fbbf24' }}
            activeDot={{ r: 6 }}
          />
          <Line
            type="monotone"
            dataKey="balance"
            name={labels.balance}
            stroke="#38bdf8"
            strokeWidth={2.5}
            dot={{ r: 4, fill: '#38bdf8' }}
            activeDot={{ r: 6 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function SuppliesStackedColumnsChart({
  series,
  locale,
  getLocationLabel,
  supplyScale,
  categoryLabels,
  noItemizedLabel,
}: AdvancedChartCommonProps & {
  supplyScale: 'gp' | 'pct';
  categoryLabels: Record<SupplyCategory, string>;
  noItemizedLabel: string;
}) {
  const data = useMemo(
    () =>
      series.map((item) => {
        const hasBreakdown = item.hasSupplyBreakdown && item.itemizedTotalGpPerHour > 0;
        const row: {
          id: string;
          shortLabel: string;
          title: string;
          location: string | null;
          total: number;
          hasBreakdown: boolean;
          ammo: number;
          potions: number;
          runes: number;
          food_other: number;
          unitemized: number;
        } = {
          id: item.report.id,
          shortLabel: getShortAxisLabel(item.report.title),
          title: item.report.title,
          location: getLocationLabel(item),
          total: Math.round(item.metrics.suppliesPerHourReal),
          hasBreakdown,
          ammo: hasBreakdown
            ? supplyScale === 'pct'
              ? Number(item.categoriesSharePct.ammo.toFixed(1))
              : Math.round(item.categoriesGpPerHour.ammo)
            : 0,
          potions: hasBreakdown
            ? supplyScale === 'pct'
              ? Number(item.categoriesSharePct.potions.toFixed(1))
              : Math.round(item.categoriesGpPerHour.potions)
            : 0,
          runes: hasBreakdown
            ? supplyScale === 'pct'
              ? Number(item.categoriesSharePct.runes.toFixed(1))
              : Math.round(item.categoriesGpPerHour.runes)
            : 0,
          food_other: hasBreakdown
            ? supplyScale === 'pct'
              ? Number(item.categoriesSharePct.food_other.toFixed(1))
              : Math.round(item.categoriesGpPerHour.food_other)
            : 0,
          unitemized: hasBreakdown
            ? 0
            : supplyScale === 'pct'
              ? 100
              : Math.round(item.metrics.suppliesPerHourReal),
        };
        return row;
      }),
    [series, supplyScale, getLocationLabel],
  );

  const renderTooltip = ({ active, payload }: CustomTooltipProps) => {
    if (!active || !payload || payload.length === 0) return null;
    const row = payload[0]?.payload as (typeof data)[number] | undefined;
    if (!row) return null;
    return (
      <div className={TOOLTIP_BOX_CLASS}>
        <div className="font-semibold tabular-nums">{row.title}</div>
        {row.location && (
          <div className="text-[10px] text-[var(--thl-accent)]/90 font-medium">
            {row.location}
          </div>
        )}
        <div className="font-mono tabular-nums text-[var(--thl-text-muted)]">
          Total: {formatGpCompact(row.total, locale)}/h
        </div>
        {row.hasBreakdown ? (
          SUPPLY_CATEGORIES.map((cat) => {
            const val = row[cat];
            if (val <= 0) return null;
            return (
              <div
                key={cat}
                className="flex items-center justify-between gap-3 font-mono tabular-nums"
              >
                <span style={{ color: CATEGORY_HEX[cat] }}>{categoryLabels[cat]}</span>
                <span>
                  {supplyScale === 'pct'
                    ? `${val.toFixed(1)}%`
                    : `${formatGpCompact(val, locale)}/h`}
                </span>
              </div>
            );
          })
        ) : (
          <div className="text-[10px] text-[var(--thl-text-muted)]">{noItemizedLabel}</div>
        )}
      </div>
    );
  };

  return (
    <div className="w-full h-[290px]" data-chart-model="supplies_stacked_columns">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 12, left: 4, bottom: 8 }}>
          <CartesianGrid stroke="rgba(148,163,184,0.16)" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="shortLabel"
            tick={{ fill: '#94a3b8', fontSize: 11 }}
            axisLine={{ stroke: 'rgba(148,163,184,0.28)' }}
            tickLine={false}
          />
          <YAxis
            tickFormatter={(v: number) =>
              supplyScale === 'pct' ? `${Math.round(v)}%` : formatGpCompact(v, locale)
            }
            domain={supplyScale === 'pct' ? [0, 100] : ['auto', 'auto']}
            tick={{ fill: '#94a3b8', fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={62}
          />
          <Tooltip content={renderTooltip} cursor={{ fill: 'rgba(148,163,184,0.08)' }} />
          {SUPPLY_CATEGORIES.map((cat) => (
            <Bar
              key={cat}
              dataKey={cat}
              stackId="supplies"
              name={categoryLabels[cat]}
              fill={CATEGORY_HEX[cat]}
              maxBarSize={56}
            />
          ))}
          <Bar
            dataKey="unitemized"
            stackId="supplies"
            name={noItemizedLabel}
            fill="#64748b"
            maxBarSize={56}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function SuppliesDonutChart({
  series,
  locale,
  getLocationLabel,
  categoryLabels,
  noItemizedLabel,
}: AdvancedChartCommonProps & {
  categoryLabels: Record<SupplyCategory, string>;
  noItemizedLabel: string;
}) {
  return (
    <div
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3"
      data-chart-model="supplies_donut"
    >
      {series.map((item, idx) => {
        const location = getLocationLabel(item);
        const slices =
          item.hasSupplyBreakdown && item.itemizedTotalGpPerHour > 0
            ? SUPPLY_CATEGORIES.map((cat) => ({
                key: cat,
                name: categoryLabels[cat],
                value: item.categoriesGpPerHour[cat],
                pct: item.categoriesSharePct[cat],
                color: CATEGORY_HEX[cat],
              })).filter((s) => s.value > 0)
            : [];

        return (
          <div
            key={item.report.id}
            className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-3 flex flex-col gap-2"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  aria-hidden="true"
                  className="w-2.5 h-2.5 rounded-xs shrink-0"
                  style={{ backgroundColor: SERIES_HEX[idx % SERIES_HEX.length] }}
                />
                <span className="text-xs font-semibold tabular-nums text-[var(--thl-text)] truncate">
                  {item.report.title}
                </span>
              </div>
              {location && (
                <div className="flex items-center gap-1 text-[10px] font-medium text-[var(--thl-accent)]/90 truncate mt-0.5">
                  <MapPin
                    className="w-2.5 h-2.5 text-amber-400/90 shrink-0"
                    aria-hidden="true"
                  />
                  <span className="truncate">{location}</span>
                </div>
              )}
            </div>

            {slices.length > 0 ? (
              <>
                <div className="relative h-[165px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={slices}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={44}
                        outerRadius={66}
                        paddingAngle={2}
                      >
                        {slices.map((slice) => (
                          <Cell key={slice.key} fill={slice.color} stroke="none" />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(val: unknown, name: unknown) => [
                          `${formatGpCompact(Number(val ?? 0), locale)}/h`,
                          String(name ?? ''),
                        ]}
                        contentStyle={{
                          background: 'var(--thl-card-high)',
                          border: '1px solid var(--thl-border)',
                          borderRadius: '8px',
                          fontSize: '11px',
                          color: 'var(--thl-text)',
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className="font-mono text-xs font-bold tabular-nums text-[var(--thl-text)]">
                      {formatGpCompact(item.metrics.suppliesPerHourReal, locale)}
                    </span>
                    <span className="text-[10px] text-[var(--thl-text-muted)]">gp/h</span>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[10px] font-mono tabular-nums">
                  {slices.map((slice) => (
                    <div key={slice.key} className="flex items-center gap-1 min-w-0">
                      <span
                        className="w-2 h-2 rounded-xs shrink-0"
                        style={{ backgroundColor: slice.color }}
                        aria-hidden="true"
                      />
                      <span className="truncate text-[var(--thl-text-muted)]">
                        {slice.name} {slice.pct.toFixed(0)}%
                      </span>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="py-8 text-center text-[11px] text-[var(--thl-text-muted)] flex flex-col gap-1">
                <span className="font-mono font-semibold text-[var(--thl-text)]">
                  {formatGpCompact(item.metrics.suppliesPerHourReal, locale)}/h
                </span>
                <span>{noItemizedLabel}</span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function EfficiencyScatterChart({
  series,
  locale,
  getLocationLabel,
  labels,
}: AdvancedChartCommonProps & {
  labels: {
    suppliesAxis: string;
    xpAxis: string;
    balance: string;
    costXp: string;
    bubbleHint: string;
  };
}) {
  const data = useMemo(
    () =>
      series.map((item, idx) => ({
        id: item.report.id,
        title: item.report.title,
        location: getLocationLabel(item),
        suppliesPerHour: Math.round(item.metrics.suppliesPerHourReal),
        xpPerHourKk: Number(item.metrics.xpPerHourKkReal.toFixed(2)),
        balancePerHour: Math.round(item.metrics.balancePerHourReal),
        costPer1kkXp: Math.round(item.metrics.costPer1kkXpReal),
        bubbleSize: Math.max(100, Math.abs(item.metrics.balancePerHourReal)),
        color: SERIES_HEX[idx % SERIES_HEX.length],
      })),
    [series, getLocationLabel],
  );

  const renderTooltip = ({ active, payload }: CustomTooltipProps) => {
    if (!active || !payload || payload.length === 0) return null;
    const row = payload[0]?.payload as (typeof data)[number] | undefined;
    if (!row) return null;
    return (
      <div className={TOOLTIP_BOX_CLASS}>
        <div className="font-semibold tabular-nums">{row.title}</div>
        {row.location && (
          <div className="text-[10px] text-[var(--thl-accent)]/90 font-medium">
            {row.location}
          </div>
        )}
        <div className="flex items-center justify-between gap-3 font-mono tabular-nums">
          <span className="text-amber-400">{labels.suppliesAxis}</span>
          <span>{formatGpCompact(row.suppliesPerHour, locale)}/h</span>
        </div>
        <div className="flex items-center justify-between gap-3 font-mono tabular-nums">
          <span className="text-sky-400">{labels.xpAxis}</span>
          <span>{row.xpPerHourKk.toFixed(2)} kk/h</span>
        </div>
        <div className="flex items-center justify-between gap-3 font-mono tabular-nums">
          <span className="text-[var(--thl-text-muted)]">{labels.balance}</span>
          <span className={row.balancePerHour >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
            {row.balancePerHour >= 0 ? '+' : '-'}
            {formatGpCompact(Math.abs(row.balancePerHour), locale)}/h
          </span>
        </div>
        <div className="flex items-center justify-between gap-3 font-mono tabular-nums">
          <span className="text-[var(--thl-text-muted)]">{labels.costXp}</span>
          <span>{formatGpCompact(row.costPer1kkXp, locale)}</span>
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-2" data-chart-model="efficiency_scatter">
      <div className="w-full h-[300px]">
        <ResponsiveContainer width="100%" height="100%">
          <ScatterChart margin={{ top: 14, right: 18, left: 6, bottom: 16 }}>
            <CartesianGrid stroke="rgba(148,163,184,0.16)" strokeDasharray="3 3" />
            <XAxis
              type="number"
              dataKey="suppliesPerHour"
              name={labels.suppliesAxis}
              tickFormatter={(v: number) => formatGpCompact(v, locale)}
              tick={{ fill: '#94a3b8', fontSize: 11 }}
              axisLine={{ stroke: 'rgba(148,163,184,0.28)' }}
              tickLine={false}
            />
            <YAxis
              type="number"
              dataKey="xpPerHourKk"
              name={labels.xpAxis}
              tickFormatter={(v: number) => `${v.toFixed(1)}kk`}
              tick={{ fill: '#94a3b8', fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              width={58}
            />
            <ZAxis type="number" dataKey="bubbleSize" range={[180, 900]} />
            <Tooltip content={renderTooltip} cursor={{ strokeDasharray: '3 3', stroke: '#64748b' }} />
            <Scatter data={data}>
              {data.map((entry) => (
                <Cell
                  key={entry.id}
                  fill={entry.color}
                  fillOpacity={0.85}
                  stroke={entry.balancePerHour >= 0 ? '#34d399' : '#f43f5e'}
                  strokeWidth={2}
                />
              ))}
            </Scatter>
          </ScatterChart>
        </ResponsiveContainer>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--thl-text-muted)]">
        <div className="flex flex-wrap items-center gap-3">
          {data.map((entry) => (
            <span key={entry.id} className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: entry.color }}
                aria-hidden="true"
              />
              <span className="truncate max-w-[180px]">
                {entry.title}
                {entry.location ? ` · ${entry.location}` : ''}
              </span>
            </span>
          ))}
        </div>
        <span>{labels.bubbleHint}</span>
      </div>
    </div>
  );
}

export function EfficiencyRadarChart({
  series,
  locale,
  getLocationLabel,
  labels,
}: AdvancedChartCommonProps & {
  labels: {
    xp: string;
    loot: string;
    balance: string;
    dps: string;
    costEfficiency: string;
    normalizedHint: string;
  };
}) {
  const radarData = useMemo(() => {
    const maxXp = Math.max(1e-6, ...series.map((s) => s.metrics.xpPerHourKkReal));
    const maxLoot = Math.max(1, ...series.map((s) => s.metrics.lootPerHourReal));
    const maxBal = Math.max(1, ...series.map((s) => Math.max(0, s.metrics.balancePerHourReal)));
    const maxDps = Math.max(1, ...series.map((s) => s.metrics.dpsAvgReal));
    const validCosts = series
      .map((s) => s.metrics.costPer1kkXpReal)
      .filter((c) => c > 0);
    const minCost = validCosts.length > 0 ? Math.min(...validCosts) : 0;

    const makeRow = (
      axis: string,
      computePct: (s: ReportChartSeriesItem) => number,
      formatRaw: (s: ReportChartSeriesItem) => string,
    ) => {
      const row: Record<string, string | number> = { axis };
      for (const s of series) {
        row[s.report.id] = Math.round(Math.max(0, Math.min(100, computePct(s))));
        row[`__raw_${s.report.id}`] = formatRaw(s);
      }
      return row;
    };

    return [
      makeRow(
        labels.xp,
        (s) => (s.metrics.xpPerHourKkReal / maxXp) * 100,
        (s) => `${s.metrics.xpPerHourKkReal.toFixed(2)} kk/h`,
      ),
      makeRow(
        labels.loot,
        (s) => (s.metrics.lootPerHourReal / maxLoot) * 100,
        (s) => `${formatGpCompact(s.metrics.lootPerHourReal, locale)}/h`,
      ),
      makeRow(
        labels.balance,
        (s) => (Math.max(0, s.metrics.balancePerHourReal) / maxBal) * 100,
        (s) =>
          `${s.metrics.balancePerHourReal >= 0 ? '+' : '-'}${formatGpCompact(Math.abs(s.metrics.balancePerHourReal), locale)}/h`,
      ),
      makeRow(
        labels.dps,
        (s) => (s.metrics.dpsAvgReal / maxDps) * 100,
        (s) => `${formatNumber(Math.round(s.metrics.dpsAvgReal), 0, locale)} DPS`,
      ),
      makeRow(
        labels.costEfficiency,
        (s) => {
          const c = s.metrics.costPer1kkXpReal;
          if (c <= 0 || minCost <= 0) return 0;
          return (minCost / c) * 100;
        },
        (s) => formatGpCompact(s.metrics.costPer1kkXpReal, locale),
      ),
    ];
  }, [series, locale, labels]);

  const renderTooltip = ({ active, payload }: CustomTooltipProps) => {
    if (!active || !payload || payload.length === 0) return null;
    const row = payload[0]?.payload as Record<string, unknown> | undefined;
    if (!row) return null;
    return (
      <div className={TOOLTIP_BOX_CLASS}>
        <div className="font-semibold">{String(row.axis ?? '')}</div>
        {series.map((s, idx) => {
          const raw = row[`__raw_${s.report.id}`];
          return (
            <div
              key={s.report.id}
              className="flex items-center justify-between gap-3 font-mono tabular-nums"
            >
              <span
                className="truncate max-w-[130px]"
                style={{ color: SERIES_HEX[idx % SERIES_HEX.length] }}
              >
                {s.report.title}
              </span>
              <span>{String(raw ?? '—')}</span>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-2" data-chart-model="efficiency_radar">
      <div className="w-full h-[310px]">
        <ResponsiveContainer width="100%" height="100%">
          <RadarChart data={radarData} outerRadius="72%">
            <PolarGrid stroke="rgba(148,163,184,0.22)" />
            <PolarAngleAxis
              dataKey="axis"
              tick={{ fill: '#cbd5e1', fontSize: 11 }}
            />
            <PolarRadiusAxis
              angle={90}
              domain={[0, 100]}
              tick={false}
              axisLine={false}
            />
            <Tooltip content={renderTooltip} />
            {series.map((s, idx) => {
              const color = SERIES_HEX[idx % SERIES_HEX.length];
              return (
                <Radar
                  key={s.report.id}
                  name={s.report.title}
                  dataKey={s.report.id}
                  stroke={color}
                  fill={color}
                  fillOpacity={0.18}
                  strokeWidth={2}
                />
              );
            })}
          </RadarChart>
        </ResponsiveContainer>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--thl-text-muted)]">
        <div className="flex flex-wrap items-center gap-3">
          {series.map((s, idx) => {
            const loc = getLocationLabel(s);
            return (
              <span key={s.report.id} className="inline-flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: SERIES_HEX[idx % SERIES_HEX.length] }}
                  aria-hidden="true"
                />
                <span className="truncate max-w-[180px]">
                  {s.report.title}
                  {loc ? ` · ${loc}` : ''}
                </span>
              </span>
            );
          })}
        </div>
        <span>{labels.normalizedHint}</span>
      </div>
    </div>
  );
}

export function ChartLockedGate({
  modelId,
  modelLabel,
  description,
  decision,
  isConsuming,
  labels,
  onUsePreview,
  onOpenPlans,
  onRequireAuth,
}: {
  modelId: ChartModelId;
  modelLabel: string;
  description: string;
  decision: ChartAccessDecision;
  isConsuming: boolean;
  labels: {
    planBadge: string;
    previewAvailableHint: string;
    previewBtn: string;
    exhaustedTitle: string;
    exhaustedBody: string;
    signinTitle: string;
    signinBody: string;
    viewPlansBtn: string;
    signinBtn: string;
    consumingBtn: string;
  };
  onUsePreview: () => void;
  onOpenPlans: () => void;
  onRequireAuth: () => void;
}) {
  return (
    <div
      data-chart-gate={modelId}
      className="rounded-xl border border-dashed border-[var(--thl-accent)]/45 bg-[var(--thl-bg)] px-5 py-8 flex flex-col items-center text-center gap-3"
    >
      <div className="w-11 h-11 rounded-xl bg-[var(--thl-accent)]/12 border border-[var(--thl-accent)]/35 flex items-center justify-center text-[var(--thl-accent)]">
        <Lock className="w-5 h-5" aria-hidden="true" />
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2">
        <span className="text-sm font-semibold text-[var(--thl-text)]">
          {modelLabel}
        </span>
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--thl-accent)]/15 border border-[var(--thl-accent)]/40 text-[10px] font-bold uppercase tracking-wide text-[var(--thl-accent)]">
          <Crown className="w-3 h-3" aria-hidden="true" />
          <span>{labels.planBadge}</span>
        </span>
      </div>

      <p className="text-xs text-[var(--thl-text-muted)] max-w-md">{description}</p>

      {decision.status === 'preview_available' && (
        <div className="flex flex-col items-center gap-2 mt-1">
          <span className="text-[11px] font-mono tabular-nums text-[var(--thl-accent)]">
            {labels.previewAvailableHint}
          </span>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              disabled={isConsuming}
              onClick={onUsePreview}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-4 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-xs font-semibold cursor-pointer hover:brightness-110 disabled:opacity-60 transition-all"
            >
              {isConsuming ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{isConsuming ? labels.consumingBtn : labels.previewBtn}</span>
            </button>
            <button
              type="button"
              onClick={onOpenPlans}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-lg bg-[var(--thl-card)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-xs font-medium text-[var(--thl-text)] cursor-pointer transition-colors"
            >
              <Crown className="w-3.5 h-3.5 text-[var(--thl-accent)]" aria-hidden="true" />
              <span>{labels.viewPlansBtn}</span>
            </button>
          </div>
        </div>
      )}

      {decision.status === 'preview_exhausted' && (
        <div className="flex flex-col items-center gap-2 mt-1">
          <p className="text-xs font-medium text-amber-300">{labels.exhaustedTitle}</p>
          <p className="text-[11px] text-[var(--thl-text-muted)] max-w-sm">
            {labels.exhaustedBody}
          </p>
          <button
            type="button"
            onClick={onOpenPlans}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-4 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-xs font-semibold cursor-pointer hover:brightness-110 transition-all mt-1"
          >
            <Crown className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{labels.viewPlansBtn}</span>
          </button>
        </div>
      )}

      {decision.status === 'signin_required' && (
        <div className="flex flex-col items-center gap-2 mt-1">
          <p className="text-xs font-medium text-[var(--thl-text)]">{labels.signinTitle}</p>
          <p className="text-[11px] text-[var(--thl-text-muted)] max-w-sm">
            {labels.signinBody}
          </p>
          <button
            type="button"
            onClick={onRequireAuth}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-4 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-xs font-semibold cursor-pointer hover:brightness-110 transition-all mt-1"
          >
            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{labels.signinBtn}</span>
          </button>
        </div>
      )}
    </div>
  );
}
