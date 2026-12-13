import { describe, expect, it } from 'vitest';
import { HUNT_CREATURE_PRESETS, evaluateHuntSession } from '@/lib/hunts';
import { DEFAULT_POTIONS } from '@/lib/potions';

describe('lib/hunts', () => {
  const gmp = DEFAULT_POTIONS.find((p) => p.id === 'great-mana-potion')!;

  it('has 5 complete hunt presets with all 8 elemental sensitivity keys', () => {
    expect(HUNT_CREATURE_PRESETS).toHaveLength(5);
    for (const preset of HUNT_CREATURE_PRESETS) {
      expect(preset.aoeTargets).toBeGreaterThan(0);
      expect(preset.monsterMitigationPct).toBeGreaterThanOrEqual(0);
      expect(Object.keys(preset.elementSensitivities)).toEqual([
        'Physical',
        'Earth',
        'Fire',
        'Death',
        'Energy',
        'Holy',
        'Ice',
        'Healing',
      ]);
    }
  });

  it('computes net profit, cost per 1kk XP, session totals, and cap autonomy accurately', () => {
    const result = evaluateHuntSession({
      presetId: 'asura-mirror',
      huntName: 'Asura Mirror',
      vocation: 'ms',
      grossXpPerHourKk: 5,
      grossLootPerHourGp: 1_000_000,
      extraCostPerHourGp: 100_000,
      huntMinutes: 120, // 2 hours
      availableCapOz: 3_100,
      supplyPotion: gmp, // price 158 gp, weight 3.1 oz
      manaCostPerHourGp: 158_000, // 1000 flasks/h -> 3100 oz/h
      runeCostPerHourGp: 42_000,
      dpsAoe: 4500,
    });

    expect(result.rotationCostPerHourGp).toBe(200_000);
    expect(result.totalCostPerHourGp).toBe(300_000);
    expect(result.netProfitPerHourGp).toBe(700_000);
    expect(result.costPer1kkXpGp).toBe(60_000);
    expect(result.sessionXpKk).toBe(10);
    expect(result.sessionProfitGp).toBe(1_400_000);
    expect(result.flasksPerHour).toBeCloseTo(1000, 6);
    expect(result.requiredCapOz).toBeCloseTo(6200, 6); // 2h * 3100 oz/h
    expect(result.autonomyMinutes).toBeCloseTo(60, 6);
  });

  it('handles zero mana cost (infinite cap autonomy) and zero XP safely', () => {
    const result = evaluateHuntSession({
      presetId: 'custom',
      huntName: 'Idle Test',
      vocation: 'ek',
      grossXpPerHourKk: 0,
      grossLootPerHourGp: -500,
      extraCostPerHourGp: 50_000,
      huntMinutes: 0, // clamped to 1 min
      availableCapOz: 500,
      supplyPotion: gmp,
      manaCostPerHourGp: 0,
      runeCostPerHourGp: 0,
      dpsAoe: 0,
    });

    expect(result.costPer1kkXpGp).toBe(0);
    expect(result.netProfitPerHourGp).toBe(-50_000);
    expect(result.flasksPerHour).toBe(0);
    expect(result.requiredCapOz).toBe(0);
    expect(result.autonomyMinutes).toBeNull();
    expect(result.sessionProfitGp).toBeCloseTo(-50_000 / 60, 4);
  });
});
