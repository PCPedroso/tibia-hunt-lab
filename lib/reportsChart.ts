import type { PotionItem } from '@/lib/potions';
import type { RunePrices } from '@/lib/spells';
import {
  type NormalizedReportMetrics,
  type RealHuntReport,
  type ResolvedSupplyItem,
  normalizeHuntReport,
  resolveSupplyItems,
} from '@/lib/realReports';

export type SupplyCategory = 'ammo' | 'potions' | 'runes' | 'food_other';

export const SUPPLY_CATEGORIES: SupplyCategory[] = [
  'ammo',
  'potions',
  'runes',
  'food_other',
];

const FOOD_KEYWORDS = ['mushroom', 'ham', 'meat', 'fish', 'bread', 'cheese', 'egg', 'cake'];
const AMMO_KEYWORDS = [
  'arrow',
  'bolt',
  'assassin star',
  'throwing star',
  'throwing knife',
  'spear',
  'hunting spear',
  'royal spear',
  'enchanted spear',
];
const POTION_KEYWORDS = ['potion', 'spirit', 'mana', 'health'];
const RUNE_KEYWORDS = ['rune', 'avalanche', 'gfb', 'fireball', 'sudden death', 'stone shower', 'thunderstorm'];

function normalizeSupplyKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function classifySupplyCategory(
  itemName: string,
  priceSource: ResolvedSupplyItem['priceSource'],
): SupplyCategory {
  const norm = normalizeSupplyKey(itemName);
  if (FOOD_KEYWORDS.some((kw) => norm.includes(kw))) {
    return 'food_other';
  }
  if (AMMO_KEYWORDS.some((kw) => norm.includes(kw))) {
    return 'ammo';
  }
  if (priceSource === 'potions' || POTION_KEYWORDS.some((kw) => norm.includes(kw))) {
    return 'potions';
  }
  if (priceSource === 'runes' || RUNE_KEYWORDS.some((kw) => norm.includes(kw))) {
    return 'runes';
  }
  if (priceSource === 'ammo') {
    return 'ammo';
  }
  return 'food_other';
}

export interface ReportChartSeriesItem {
  report: RealHuntReport;
  metrics: NormalizedReportMetrics;
  supplies: ResolvedSupplyItem[];
  hasSupplyBreakdown: boolean;
  itemizedTotalGpPerHour: number;
  categoriesGpPerHour: Record<SupplyCategory, number>;
  categoriesSharePct: Record<SupplyCategory, number>;
  untrackedGapGpPerHour: number;
}

export interface SupplyItemComparisonCell {
  countPerHour: number;
  gpPerHour: number;
  unitPriceGp: number | null;
  shareOfSuppliesPct: number;
}

export interface SupplyItemComparisonRow {
  normalizedKey: string;
  displayName: string;
  category: SupplyCategory;
  maxGpPerHour: number;
  maxDeltaGpPerHour: number;
  byReportId: Record<string, SupplyItemComparisonCell>;
}

export interface ReportsChartHighlights {
  baselineReportId: string | null;
  highestSuppliesReportId: string | null;
  lowestSuppliesReportId: string | null;
  bestBalanceReportId: string | null;
  lowestCostPer1kkXpReportId: string | null;
  highestXpReportId: string | null;
  highestDpsReportId: string | null;
  tradeoff: {
    fromReportId: string;
    toReportId: string;
    fromTitle: string;
    toTitle: string;
    suppliesDeltaGpPerHour: number;
    suppliesDeltaPct: number | null;
    xpDeltaPct: number | null;
    balanceDeltaGpPerHour: number;
    costPer1kkXpDeltaPct: number | null;
    topCategory: SupplyCategory | null;
    topCategoryDeltaGpPerHour: number;
    topCategoryShareOfDeltaPct: number | null;
    topItemName: string | null;
    topItemFromGpPerHour: number;
    topItemToGpPerHour: number;
    topItemDeltaGpPerHour: number;
  } | null;
}

export interface ReportsChartComparisonResult {
  series: ReportChartSeriesItem[];
  supplyItemsMatrix: SupplyItemComparisonRow[];
  scales: {
    maxEconomyGpPerHour: number;
    maxBalanceAbsGpPerHour: number;
    maxSuppliesGpPerHour: number;
    maxSupplyItemGpPerHour: number;
    maxXpPerHourKk: number;
    maxCostPer1kkXpGp: number;
    maxDpsReal: number;
  };
  highlights: ReportsChartHighlights;
}

export function buildReportsChartComparison(params: {
  reports: RealHuntReport[];
  potions: PotionItem[];
  runePrices: RunePrices;
  baselineReportId?: string;
}): ReportsChartComparisonResult {
  const { reports, potions, runePrices, baselineReportId } = params;

  const series: ReportChartSeriesItem[] = reports.map((report) => {
    const metrics = normalizeHuntReport(report);
    const supplies = report.analyserExtra
      ? resolveSupplyItems(
          report.analyserExtra.suppliesUsed,
          report.durationSeconds,
          potions,
          runePrices,
          report.customItemPrices,
        )
      : [];

    const categoriesGpPerHour: Record<SupplyCategory, number> = {
      ammo: 0,
      potions: 0,
      runes: 0,
      food_other: 0,
    };

    let itemizedTotalGpPerHour = 0;
    for (const item of supplies) {
      const cat = classifySupplyCategory(item.name, item.priceSource);
      categoriesGpPerHour[cat] += item.perHourGp;
      itemizedTotalGpPerHour += item.perHourGp;
    }

    const shareDenom = itemizedTotalGpPerHour > 0 ? itemizedTotalGpPerHour : 1;
    const categoriesSharePct: Record<SupplyCategory, number> = {
      ammo: itemizedTotalGpPerHour > 0 ? (categoriesGpPerHour.ammo / shareDenom) * 100 : 0,
      potions: itemizedTotalGpPerHour > 0 ? (categoriesGpPerHour.potions / shareDenom) * 100 : 0,
      runes: itemizedTotalGpPerHour > 0 ? (categoriesGpPerHour.runes / shareDenom) * 100 : 0,
      food_other: itemizedTotalGpPerHour > 0 ? (categoriesGpPerHour.food_other / shareDenom) * 100 : 0,
    };

    return {
      report,
      metrics,
      supplies,
      hasSupplyBreakdown: supplies.length > 0,
      itemizedTotalGpPerHour,
      categoriesGpPerHour,
      categoriesSharePct,
      untrackedGapGpPerHour:
        supplies.length > 0 ? metrics.suppliesPerHourReal - itemizedTotalGpPerHour : 0,
    };
  });

  // Aggregate supply items across all selected reports for item-by-item cost comparison
  const itemAccumulator = new Map<
    string,
    {
      displayName: string;
      category: SupplyCategory;
      byReportId: Record<string, SupplyItemComparisonCell>;
    }
  >();

  for (const entry of series) {
    const supplyDenom =
      entry.itemizedTotalGpPerHour > 0
        ? entry.itemizedTotalGpPerHour
        : entry.metrics.suppliesPerHourReal > 0
          ? entry.metrics.suppliesPerHourReal
          : 1;

    for (const item of entry.supplies) {
      const key = normalizeSupplyKey(item.name);
      if (!key) continue;
      let row = itemAccumulator.get(key);
      if (!row) {
        row = {
          displayName: item.name,
          category: classifySupplyCategory(item.name, item.priceSource),
          byReportId: {},
        };
        itemAccumulator.set(key, row);
      }
      const existing = row.byReportId[entry.report.id];
      const nextCountPerHour = (existing?.countPerHour ?? 0) + item.perHourCount;
      const nextGpPerHour = (existing?.gpPerHour ?? 0) + item.perHourGp;
      row.byReportId[entry.report.id] = {
        countPerHour: nextCountPerHour,
        gpPerHour: nextGpPerHour,
        unitPriceGp: item.unitPriceGp ?? existing?.unitPriceGp ?? null,
        shareOfSuppliesPct: (nextGpPerHour / supplyDenom) * 100,
      };
    }
  }

  const supplyItemsMatrix: SupplyItemComparisonRow[] = [...itemAccumulator.entries()]
    .map(([normalizedKey, acc]) => {
      const values = series.map((s) => acc.byReportId[s.report.id]?.gpPerHour ?? 0);
      const maxGpPerHour = values.length > 0 ? Math.max(...values) : 0;
      const minGpPerHour = values.length > 0 ? Math.min(...values) : 0;
      return {
        normalizedKey,
        displayName: acc.displayName,
        category: acc.category,
        maxGpPerHour,
        maxDeltaGpPerHour: Math.max(0, maxGpPerHour - minGpPerHour),
        byReportId: acc.byReportId,
      };
    })
    .sort(
      (a, b) =>
        b.maxDeltaGpPerHour - a.maxDeltaGpPerHour ||
        b.maxGpPerHour - a.maxGpPerHour ||
        a.displayName.localeCompare(b.displayName),
    );

  const maxEconomyGpPerHour = Math.max(
    1,
    ...series.map((s) => Math.max(s.metrics.lootPerHourReal, s.metrics.suppliesPerHourReal)),
  );
  const maxBalanceAbsGpPerHour = Math.max(
    1,
    ...series.map((s) => Math.abs(s.metrics.balancePerHourReal)),
  );
  const maxSuppliesGpPerHour = Math.max(
    1,
    ...series.map((s) => Math.max(s.metrics.suppliesPerHourReal, s.itemizedTotalGpPerHour)),
  );
  const maxSupplyItemGpPerHour = Math.max(
    1,
    ...supplyItemsMatrix.map((row) => row.maxGpPerHour),
  );
  const maxXpPerHourKk = Math.max(1, ...series.map((s) => s.metrics.xpPerHourKkReal));
  const maxCostPer1kkXpGp = Math.max(1, ...series.map((s) => s.metrics.costPer1kkXpReal));
  const maxDpsReal = Math.max(1, ...series.map((s) => s.metrics.dpsAvgReal));

  const resolvedBaselineId =
    baselineReportId && series.some((s) => s.report.id === baselineReportId)
      ? baselineReportId
      : (series[0]?.report.id ?? null);

  let highestSupplies: ReportChartSeriesItem | null = null;
  let lowestSupplies: ReportChartSeriesItem | null = null;
  let bestBalance: ReportChartSeriesItem | null = null;
  let lowestCostXp: ReportChartSeriesItem | null = null;
  let highestXp: ReportChartSeriesItem | null = null;
  let highestDps: ReportChartSeriesItem | null = null;

  for (const s of series) {
    if (!highestSupplies || s.metrics.suppliesPerHourReal > highestSupplies.metrics.suppliesPerHourReal) {
      highestSupplies = s;
    }
    if (!lowestSupplies || s.metrics.suppliesPerHourReal < lowestSupplies.metrics.suppliesPerHourReal) {
      lowestSupplies = s;
    }
    if (!bestBalance || s.metrics.balancePerHourReal > bestBalance.metrics.balancePerHourReal) {
      bestBalance = s;
    }
    if (
      s.metrics.xpPerHourKkReal > 0 &&
      (!lowestCostXp || s.metrics.costPer1kkXpReal < lowestCostXp.metrics.costPer1kkXpReal)
    ) {
      lowestCostXp = s;
    }
    if (!highestXp || s.metrics.xpPerHourKkReal > highestXp.metrics.xpPerHourKkReal) {
      highestXp = s;
    }
    if (!highestDps || s.metrics.dpsAvgReal > highestDps.metrics.dpsAvgReal) {
      highestDps = s;
    }
  }

  let tradeoff: ReportsChartHighlights['tradeoff'] = null;
  if (
    series.length >= 2 &&
    lowestSupplies &&
    highestSupplies &&
    lowestSupplies.report.id !== highestSupplies.report.id
  ) {
    const supDelta =
      highestSupplies.metrics.suppliesPerHourReal - lowestSupplies.metrics.suppliesPerHourReal;
    const supPct =
      lowestSupplies.metrics.suppliesPerHourReal > 0
        ? (supDelta / lowestSupplies.metrics.suppliesPerHourReal) * 100
        : null;
    const xpPct =
      lowestSupplies.metrics.xpPerHourReal > 0
        ? ((highestSupplies.metrics.xpPerHourReal - lowestSupplies.metrics.xpPerHourReal) /
            lowestSupplies.metrics.xpPerHourReal) *
          100
        : null;
    const balDelta =
      highestSupplies.metrics.balancePerHourReal - lowestSupplies.metrics.balancePerHourReal;
    const costXpPct =
      lowestSupplies.metrics.costPer1kkXpReal > 0
        ? ((highestSupplies.metrics.costPer1kkXpReal - lowestSupplies.metrics.costPer1kkXpReal) /
            lowestSupplies.metrics.costPer1kkXpReal) *
          100
        : null;

    let topCategory: SupplyCategory | null = null;
    let topCategoryDelta = 0;
    if (lowestSupplies.hasSupplyBreakdown && highestSupplies.hasSupplyBreakdown) {
      for (const cat of SUPPLY_CATEGORIES) {
        const delta =
          highestSupplies.categoriesGpPerHour[cat] - lowestSupplies.categoriesGpPerHour[cat];
        if (delta > topCategoryDelta) {
          topCategoryDelta = delta;
          topCategory = cat;
        }
      }
    }

    let topItemName: string | null = null;
    let topItemFrom = 0;
    let topItemTo = 0;
    let topItemDelta = 0;
    for (const row of supplyItemsMatrix) {
      const fromVal = row.byReportId[lowestSupplies.report.id]?.gpPerHour ?? 0;
      const toVal = row.byReportId[highestSupplies.report.id]?.gpPerHour ?? 0;
      const delta = toVal - fromVal;
      if (delta > topItemDelta) {
        topItemDelta = delta;
        topItemName = row.displayName;
        topItemFrom = fromVal;
        topItemTo = toVal;
      }
    }

    tradeoff = {
      fromReportId: lowestSupplies.report.id,
      toReportId: highestSupplies.report.id,
      fromTitle: lowestSupplies.report.title,
      toTitle: highestSupplies.report.title,
      suppliesDeltaGpPerHour: supDelta,
      suppliesDeltaPct: supPct,
      xpDeltaPct: xpPct,
      balanceDeltaGpPerHour: balDelta,
      costPer1kkXpDeltaPct: costXpPct,
      topCategory,
      topCategoryDeltaGpPerHour: topCategoryDelta,
      topCategoryShareOfDeltaPct:
        supDelta > 0 && topCategoryDelta > 0
          ? Math.min(100, (topCategoryDelta / supDelta) * 100)
          : null,
      topItemName,
      topItemFromGpPerHour: topItemFrom,
      topItemToGpPerHour: topItemTo,
      topItemDeltaGpPerHour: topItemDelta,
    };
  }

  return {
    series,
    supplyItemsMatrix,
    scales: {
      maxEconomyGpPerHour,
      maxBalanceAbsGpPerHour,
      maxSuppliesGpPerHour,
      maxSupplyItemGpPerHour,
      maxXpPerHourKk,
      maxCostPer1kkXpGp,
      maxDpsReal,
    },
    highlights: {
      baselineReportId: resolvedBaselineId,
      highestSuppliesReportId: highestSupplies?.report.id ?? null,
      lowestSuppliesReportId: lowestSupplies?.report.id ?? null,
      bestBalanceReportId: bestBalance?.report.id ?? null,
      lowestCostPer1kkXpReportId: lowestCostXp?.report.id ?? null,
      highestXpReportId: highestXp?.report.id ?? null,
      highestDpsReportId: highestDps?.report.id ?? null,
      tradeoff,
    },
  };
}
