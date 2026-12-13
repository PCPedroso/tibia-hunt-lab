import { describe, expect, it } from 'vitest';
import {
  DEFAULT_POTIONS,
  computePotionMetrics,
  formatDurationSeconds,
  formatGpCompact,
  formatNumber,
  formatUnitCost,
  type PotionItem,
} from '@/lib/potions';

describe('lib/potions', () => {
  describe('DEFAULT_POTIONS catalog integrity', () => {
    it('contains 11 unique default potions covering mana, health, and spirit categories', () => {
      expect(DEFAULT_POTIONS).toHaveLength(11);
      const ids = new Set(DEFAULT_POTIONS.map((p) => p.id));
      expect(ids.size).toBe(DEFAULT_POTIONS.length);

      const categories = new Set(DEFAULT_POTIONS.map((p) => p.category));
      expect(categories).toEqual(new Set(['mana', 'health', 'spirit']));
    });

    it('has valid non-negative bounds for prices, weights, and recovery ranges', () => {
      for (const potion of DEFAULT_POTIONS) {
        expect(potion.priceGp).toBeGreaterThan(0);
        expect(potion.weightOz).toBeGreaterThan(0);
        expect(potion.manaMax).toBeGreaterThanOrEqual(potion.manaMin);
        expect(potion.hpMax).toBeGreaterThanOrEqual(potion.hpMin);
        expect(potion.vocationTags.length).toBeGreaterThan(0);
      }
    });
  });

  describe('computePotionMetrics', () => {
    it('computes mana-only potion metrics accurately', () => {
      const mp = DEFAULT_POTIONS.find((p) => p.id === 'mana-potion')!;
      const metrics = computePotionMetrics(mp);

      expect(metrics.avgMana).toBe(100);
      expect(metrics.avgHp).toBe(0);
      expect(metrics.avgCombined).toBe(100);
      expect(metrics.costPerMana).toBeCloseTo(0.56, 6);
      expect(metrics.costPerHp).toBeNull();
      expect(metrics.costPerPoint).toBeCloseTo(0.56, 6);
      expect(metrics.manaPerOz).toBeCloseTo(100 / 2.7, 6);
      expect(metrics.hpPerOz).toBeNull();
      expect(metrics.pointsPerOz).toBeCloseTo(100 / 2.7, 6);
    });

    it('computes health-only potion metrics accurately', () => {
      const uhp = DEFAULT_POTIONS.find((p) => p.id === 'ultimate-health-potion')!;
      const metrics = computePotionMetrics(uhp);

      expect(metrics.avgMana).toBe(0);
      expect(metrics.avgHp).toBe(750);
      expect(metrics.avgCombined).toBe(750);
      expect(metrics.costPerMana).toBeNull();
      expect(metrics.costPerHp).toBeCloseTo(379 / 750, 6);
      expect(metrics.costPerPoint).toBeCloseTo(379 / 750, 6);
      expect(metrics.manaPerOz).toBeNull();
      expect(metrics.hpPerOz).toBeCloseTo(750 / 3.1, 6);
    });

    it('computes hybrid spirit potion metrics combining mana and HP', () => {
      const gsp = DEFAULT_POTIONS.find((p) => p.id === 'great-spirit-potion')!;
      const metrics = computePotionMetrics(gsp);

      expect(metrics.avgMana).toBe(150);
      expect(metrics.avgHp).toBe(300);
      expect(metrics.avgCombined).toBe(450);
      expect(metrics.costPerMana).toBeCloseTo(228 / 150, 6);
      expect(metrics.costPerHp).toBeCloseTo(228 / 300, 6);
      expect(metrics.costPerPoint).toBeCloseTo(228 / 450, 6);
      expect(metrics.pointsPerOz).toBeCloseTo(450 / 3.1, 6);
    });

    it('safely handles zero recovery, zero weight, and negative values', () => {
      const edgePotion: PotionItem = {
        id: 'edge-test',
        name: 'Edge Potion',
        shortName: 'EDGE',
        category: 'mana',
        minLevel: 1,
        vocations: ['All'],
        vocationTags: ['mage'],
        priceGp: -10,
        manaMin: -20,
        manaMax: 0,
        hpMin: 0,
        hpMax: 0,
        weightOz: 0,
      };
      const metrics = computePotionMetrics(edgePotion);
      expect(metrics.avgMana).toBe(0);
      expect(metrics.avgHp).toBe(0);
      expect(metrics.avgCombined).toBe(0);
      expect(metrics.costPerMana).toBeNull();
      expect(metrics.costPerHp).toBeNull();
      expect(metrics.costPerPoint).toBeNull();
      expect(metrics.pointsPerOz).toBe(0);
    });
  });

  describe('formatters', () => {
    it('formats unit cost with 3 decimal places or em-dash for invalid inputs', () => {
      expect(formatUnitCost(null)).toBe('—');
      expect(formatUnitCost(Number.NaN)).toBe('—');
      expect(formatUnitCost(Number.POSITIVE_INFINITY)).toBe('—');
      expect(formatUnitCost(0.56, 'en-US')).toBe('0.560 gp');
      expect(formatUnitCost(0.56, 'pt-BR')).toBe('0,560 gp');
    });

    it('formats numbers safely across locales and handles non-finite inputs', () => {
      expect(formatNumber(Number.NaN)).toBe('0');
      expect(formatNumber(1234.567, 2, 'en-US')).toBe('1,234.57');
      expect(formatNumber(1234.5, 1, 'pt-BR')).toContain('1.234,5');
    });

    it('formats compact GP values across gp, k, and kk tiers', () => {
      expect(formatGpCompact(-50)).toBe('0 gp');
      expect(formatGpCompact(Number.NaN)).toBe('0 gp');
      expect(formatGpCompact(850, 'en-US')).toBe('850 gp');
      expect(formatGpCompact(15_400, 'en-US')).toBe('15.4k');
      expect(formatGpCompact(2_450_000, 'en-US')).toBe('2.45kk');
      expect(formatGpCompact(2_450_000, 'pt-BR')).toBe('2,45kk');
    });

    it('formats durations into seconds, minutes, or hours', () => {
      expect(formatDurationSeconds(-5)).toBe('0s');
      expect(formatDurationSeconds(0)).toBe('0s');
      expect(formatDurationSeconds(Number.NaN)).toBe('0s');
      expect(formatDurationSeconds(42)).toBe('42s');
      expect(formatDurationSeconds(125)).toBe('2m 5s');
      expect(formatDurationSeconds(3665)).toBe('1h 1m');
    });
  });
});
