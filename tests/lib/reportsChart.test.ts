import { describe, expect, it } from 'vitest';
import { DEFAULT_POTIONS } from '@/lib/potions';
import { createDemoRealReport, type RealHuntReport } from '@/lib/realReports';
import {
  buildReportsChartComparison,
  classifySupplyCategory,
} from '@/lib/reportsChart';
import { DEFAULT_COMBAT_STATS } from '@/lib/spells';

function makePaladinReport(params: {
  id: string;
  title: string;
  suppliesTotal: number;
  lootTotal: number;
  xpGain: number;
  rawXpGain: number;
  damage: number;
  suppliesUsed: Array<{ name: string; count: number }>;
}): RealHuntReport {
  return {
    ...createDemoRealReport(),
    id: params.id,
    title: params.title,
    vocation: 'rp',
    durationSeconds: 3600,
    sessionStart: '2026-12-18, 10:00:00',
    sessionEnd: '2026-12-18, 11:00:00',
    sessionLengthRaw: '01:00h',
    xpGain: params.xpGain,
    rawXpGain: params.rawXpGain,
    xpHourGame: params.xpGain,
    rawXpHourGame: params.rawXpGain,
    loot: params.lootTotal,
    supplies: params.suppliesTotal,
    balance: params.lootTotal - params.suppliesTotal,
    damage: params.damage,
    damageHourGame: params.damage,
    analyserExtra: {
      suppliesUsed: params.suppliesUsed,
      damageByElement: { Physical: 55, Holy: 30, Ice: 15 },
    },
  };
}

describe('classifySupplyCategory', () => {
  it('separates ammo, food/mushrooms, potions, and runes accurately', () => {
    expect(classifySupplyCategory('Diamond Arrow', 'ammo')).toBe('ammo');
    expect(classifySupplyCategory('Crystalline Arrow', 'ammo')).toBe('ammo');
    // Mushrooms share priceSource: 'ammo' in KNOWN_AMMO_AND_FOOD_PRICES, so food check must win
    expect(classifySupplyCategory('Brown Mushroom', 'ammo')).toBe('food_other');
    expect(classifySupplyCategory('Great Spirit Potion', 'potions')).toBe('potions');
    expect(classifySupplyCategory('Avalanche Rune', 'runes')).toBe('runes');
    expect(classifySupplyCategory('Unknown Ring', 'custom')).toBe('food_other');
  });
});

describe('buildReportsChartComparison', () => {
  it('identifies swapped arrow type as top supply cost driver and computes tradeoff', () => {
    const crystallineReport = makePaladinReport({
      id: 'rp-crystalline',
      title: 'Asura · Crystalline Arrow',
      suppliesTotal: 150_000,
      lootTotal: 420_000,
      xpGain: 3_600_000,
      rawXpGain: 2_400_000,
      damage: 7_200_000,
      suppliesUsed: [
        { name: 'Crystalline Arrow', count: 1500 }, // 1500 * 20 = 30k gp/h
        { name: 'Great Spirit Potion', count: 400 }, // 400 * 228 = 91.2k gp/h
        { name: 'Avalanche Rune', count: 400 }, // 400 * 57 = 22.8k gp/h
        { name: 'Brown Mushroom', count: 60 }, // 60 * 10 = 600 gp/h
      ],
    });

    const diamondReport = makePaladinReport({
      id: 'rp-diamond',
      title: 'Asura · Diamond Arrow',
      suppliesTotal: 320_000,
      lootTotal: 460_000,
      xpGain: 4_500_000,
      rawXpGain: 3_000_000,
      damage: 9_000_000,
      suppliesUsed: [
        { name: 'Diamond Arrow', count: 1500 }, // 1500 * 100 = 150k gp/h
        { name: 'Great Spirit Potion', count: 400 }, // 91.2k gp/h
        { name: 'Avalanche Rune', count: 400 }, // 22.8k gp/h
        { name: 'Brown Mushroom', count: 60 }, // 600 gp/h
      ],
    });

    const result = buildReportsChartComparison({
      reports: [crystallineReport, diamondReport],
      potions: DEFAULT_POTIONS,
      runePrices: DEFAULT_COMBAT_STATS.runePrices,
      baselineReportId: 'rp-crystalline',
    });

    expect(result.series).toHaveLength(2);

    // Top item sorted by maxDeltaGpPerHour must be Diamond Arrow (0 -> 150k = Δ 150k)
    expect(result.supplyItemsMatrix[0]?.displayName).toBe('Diamond Arrow');
    expect(result.supplyItemsMatrix[0]?.maxDeltaGpPerHour).toBe(150_000);
    expect(result.supplyItemsMatrix[0]?.category).toBe('ammo');

    // Category shares: Diamond Arrow run spends far more on ammo than Crystalline Arrow run
    const crystalSeries = result.series[0];
    const diamondSeries = result.series[1];
    expect(diamondSeries.categoriesGpPerHour.ammo).toBe(150_000);
    expect(crystalSeries.categoriesGpPerHour.ammo).toBe(30_000);
    expect(diamondSeries.categoriesSharePct.ammo).toBeGreaterThan(
      crystalSeries.categoriesSharePct.ammo,
    );
    expect(diamondSeries.categoriesGpPerHour.food_other).toBe(600);

    // Highlights and tradeoff
    expect(result.highlights.baselineReportId).toBe('rp-crystalline');
    expect(result.highlights.bestBalanceReportId).toBe('rp-crystalline');
    expect(result.highlights.lowestCostPer1kkXpReportId).toBe('rp-crystalline');
    expect(result.highlights.tradeoff).not.toBeNull();
    expect(result.highlights.tradeoff?.topCategory).toBe('ammo');
    expect(result.highlights.tradeoff?.topItemName).toBe('Diamond Arrow');
    expect(result.highlights.tradeoff?.topItemDeltaGpPerHour).toBe(150_000);
    expect(result.highlights.tradeoff?.xpDeltaPct).toBeCloseTo(25, 1);
  });

  it('handles reports without itemized analyserExtra supplies gracefully', () => {
    const basicA: RealHuntReport = {
      ...createDemoRealReport(),
      id: 'basic-a',
      title: 'Hunt Básica A',
      supplies: 80_000,
      loot: 200_000,
      durationSeconds: 3600,
      analyserExtra: undefined,
    };
    const basicB: RealHuntReport = {
      ...createDemoRealReport(),
      id: 'basic-b',
      title: 'Hunt Básica B',
      supplies: 160_000,
      loot: 260_000,
      durationSeconds: 3600,
      analyserExtra: undefined,
    };

    const result = buildReportsChartComparison({
      reports: [basicA, basicB],
      potions: DEFAULT_POTIONS,
      runePrices: DEFAULT_COMBAT_STATS.runePrices,
    });

    expect(result.series[0]?.hasSupplyBreakdown).toBe(false);
    expect(result.supplyItemsMatrix).toHaveLength(0);
    expect(result.highlights.tradeoff?.topItemName).toBeNull();
    expect(result.highlights.tradeoff?.suppliesDeltaGpPerHour).toBe(80_000);
  });
});
