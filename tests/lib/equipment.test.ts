import { describe, expect, it } from 'vitest';
import {
  HELMET_CATALOG,
  combineMultiplicativeProtection,
  computeCharacterBaseCapOz,
  computeCharacterMaxHp,
  computeEquipmentAggregateStats,
  createEmptyEquipmentLoadout,
  estimateCreatureIncomingDamage,
  getEquipmentItem,
  getEquipmentLoadoutForSlot,
  parseEquipmentLoadoutsMap,
  parseObjectInfoboxWikitext,
  reconcileEquipmentBonusesOnCombatStats,
  sanitizeEquipmentLoadout,
  type CharacterEquipmentLoadout,
} from '@/lib/equipment';
import { DEFAULT_COMBAT_STATS } from '@/lib/spells';

describe('lib/equipment catalog & parser', () => {
  it('loads all 151 helmets with accurate TibiaWiki attributes', () => {
    expect(HELMET_CATALOG).toHaveLength(151);

    const falconCoif = getEquipmentItem('helmet', 'falcon_coif');
    expect(falconCoif).not.toBeNull();
    expect(falconCoif?.armor).toBe(10);
    expect(falconCoif?.vocations).toEqual(['ek', 'rp']);
    expect(falconCoif?.bonuses.distanceSkill).toBe(2);
    expect(falconCoif?.bonuses.shielding).toBe(2);
    expect(falconCoif?.resist.Physical).toBe(3);
    expect(falconCoif?.resist.Fire).toBe(10);

    const falconCirclet = getEquipmentItem('helmet', 'falcon_circlet');
    expect(falconCirclet).not.toBeNull();
    expect(falconCirclet?.armor).toBe(8);
    expect(falconCirclet?.vocations).toEqual(['ms', 'ed']);
    expect(falconCirclet?.bonuses.magicLevel).toBe(2);
    expect(falconCirclet?.resist.Fire).toBe(9);
    expect(falconCirclet?.imbueSlots).toBe(2);
    expect(falconCirclet?.upgradeClass).toBe(4);

    const gnomeHelmet = getEquipmentItem('helmet', 'gnome_helmet');
    expect(gnomeHelmet).not.toBeNull();
    expect(gnomeHelmet?.resist.Ice).toBe(-2);
    expect(gnomeHelmet?.resist.Energy).toBe(8);
  });

  it('parses Infobox Object wikitext cleanly', () => {
    const sampleWiki = `
{{Infobox Object
| name          = Arcane Test Helmet
| itemid        = 40123
| armor         = 11
| resist        = Physical +4%, Fire +10%, Ice -3%
| attrib        = magic level +3, shielding +1, speed +10
| vocrequired   = [[Sorcerer]]s and [[Druid]]s
| levelrequired = 350
| imbueslots    = 2
| upgradeclass  = 4
| weight        = 19.50
| augments      = +5% Spell Critical
}}`;

    const parsed = parseObjectInfoboxWikitext(
      'Arcane Test Helmet',
      'arcane_test_helmet',
      'helmet',
      sampleWiki,
    );

    expect(parsed.itemId).toBe(40123);
    expect(parsed.armor).toBe(11);
    expect(parsed.levelRequired).toBe(350);
    expect(parsed.vocations).toEqual(['ms', 'ed']);
    expect(parsed.imbueSlots).toBe(2);
    expect(parsed.upgradeClass).toBe(4);
    expect(parsed.weightOz).toBe(19.5);
    expect(parsed.resist).toEqual({ Physical: 4, Fire: 10, Ice: -3 });
    expect(parsed.bonuses).toEqual({
      magicLevel: 3,
      shielding: 1,
      speed: 10,
    });
    expect(parsed.augments).toBe('+5% Spell Critical');
    expect(parsed.wikiMatched).toBe(true);
  });
});

describe('lib/equipment aggregation & incoming damage', () => {
  it('combines elemental protections multiplicatively per Tibia mechanics', () => {
    expect(combineMultiplicativeProtection([])).toBe(0);
    expect(combineMultiplicativeProtection([10, 5])).toBe(14.5);
    expect(combineMultiplicativeProtection([8, -2])).toBe(6.16);
  });

  it('aggregates helmet, imbuements, forge tier, and supplemental baseline', () => {
    const loadout: CharacterEquipmentLoadout = {
      slots: {
        helmet: {
          itemId: 'falcon_circlet',
          tier: 3,
          imbuements: [
            { id: 'epiphany', tier: 3 },
            { id: 'void', tier: 3 },
          ],
        },
      },
      baseline: {
        extraArmor: 24,
        extraPhysicalPct: 12,
        extraElementalPct: { Fire: 10 },
        extraDefenseMitigationPct: 0,
        extraWeightOz: 110,
      },
      updatedAtMs: 1000,
    };

    const agg = computeEquipmentAggregateStats(loadout);
    expect(agg.equippedCount).toBe(1);
    expect(agg.totalArmor).toBe(32); // 8 + 24
    expect(agg.totalWeightOz).toBe(123); // 13 + 110
    expect(agg.magicLevelBonus).toBe(6); // 2 (Falcon Circlet) + 4 (Epiphany III)
    expect(agg.manaLeechPct).toBe(8); // Void III
    expect(agg.momentumChancePct).toBe(6.2); // Helmet Tier 3
    expect(agg.resistPct.Physical).toBe(12);
    // Fire: 1 - (1 - 0.10)*(1 - 0.09) = 18.1%
    expect(agg.resistPct.Fire).toBe(18.1);
  });

  it('estimates creature incoming damage and classifies lethal vs safe survivability', () => {
    expect(computeCharacterMaxHp(120, 'ms')).toBe(745);
    expect(computeCharacterMaxHp(600, 'ek')).toBe(9065);
    expect(computeCharacterBaseCapOz(200, 'ms')).toBe(2390);

    const empty = createEmptyEquipmentLoadout();
    const emptyAgg = computeEquipmentAggregateStats(empty);
    const lethalResult = estimateCreatureIncomingDamage(emptyAgg, empty.baseline, {
      creatureName: 'Rotten Golem',
      creatureMaxDmg: 1950,
      physicalSharePct: 50,
      incomingElement: 'Earth',
      boxCount: 8,
      characterLevel: 120,
      vocation: 'ms',
    });

    expect(lethalResult.riskLevel).toBe('lethal');
    expect(lethalResult.boxPeakHpPct).toBeGreaterThan(100);

    const tankLoadout: CharacterEquipmentLoadout = {
      slots: {
        helmet: {
          itemId: 'falcon_coif',
          tier: 2,
          imbuements: [],
        },
      },
      baseline: {
        extraArmor: 46,
        extraPhysicalPct: 22,
        extraElementalPct: { Earth: 25 },
        extraDefenseMitigationPct: 15,
        extraWeightOz: 250,
      },
      updatedAtMs: 1000,
    };
    const tankAgg = computeEquipmentAggregateStats(tankLoadout);
    const safeResult = estimateCreatureIncomingDamage(
      tankAgg,
      tankLoadout.baseline,
      {
        creatureName: 'Girtablilu Warrior',
        creatureMaxDmg: 950,
        physicalSharePct: 60,
        incomingElement: 'Earth',
        boxCount: 4,
        characterLevel: 700,
        vocation: 'ek',
      },
    );

    expect(safeResult.riskLevel).toBe('safe');
    expect(safeResult.damageReducedPct).toBeGreaterThan(20);
  });

  it('reconciles offensive combat stats idempotently without double-stacking', () => {
    const loadout: CharacterEquipmentLoadout = {
      slots: {
        helmet: {
          itemId: 'falcon_circlet',
          tier: 1,
          imbuements: [{ id: 'epiphany', tier: 3 }],
        },
      },
      baseline: createEmptyEquipmentLoadout().baseline,
      updatedAtMs: 100,
    };

    const agg = computeEquipmentAggregateStats(loadout);
    const baseStats = { ...DEFAULT_COMBAT_STATS, vocation: 'ms' as const, magicLevel: 95 };

    // First apply: 95 + 6 = 101
    const first = reconcileEquipmentBonusesOnCombatStats(baseStats, agg);
    expect(first.nextCombatStats.magicLevel).toBe(101);
    expect(first.appliedBonuses.magicLevelBonus).toBe(6);

    // Second apply with same loadout: still 101
    const second = reconcileEquipmentBonusesOnCombatStats(
      first.nextCombatStats,
      agg,
      first.appliedBonuses,
    );
    expect(second.nextCombatStats.magicLevel).toBe(101);

    // Remove equipment: returns cleanly to 95
    const emptyAgg = computeEquipmentAggregateStats(createEmptyEquipmentLoadout());
    const removed = reconcileEquipmentBonusesOnCombatStats(
      second.nextCombatStats,
      emptyAgg,
      second.appliedBonuses,
    );
    expect(removed.nextCombatStats.magicLevel).toBe(95);
  });
});

describe('lib/equipment sanitization & storage parsing', () => {
  it('sanitizes out-of-range tiers, unknown items, and preserves valid appliedBonuses', () => {
    const sanitized = sanitizeEquipmentLoadout({
      slots: {
        helmet: {
          itemId: 'gnome_helmet', // upgradeClass 3 => max tier 3, imbueSlots 2
          tier: 99,
          imbuements: [
            { id: 'epiphany', tier: 3 },
            { id: 'invalid_imb', tier: 3 },
            { id: 'void', tier: 2 },
            { id: 'blockade', tier: 1 }, // trimmed past 2 slots
          ],
        },
        armor: {
          itemId: 'non_existent_armor',
          tier: 5,
          imbuements: [],
        },
      },
      baseline: {
        extraArmor: 999,
        extraPhysicalPct: -5,
        extraElementalPct: { Fire: 120 },
        extraDefenseMitigationPct: 80,
        extraWeightOz: 20,
      },
      appliedBonuses: {
        magicLevelBonus: 6,
        meleeBonus: 0,
        distanceBonus: 0,
        critChanceBonusPct: 10,
        critExtraDmgBonusPct: 50,
      },
      updatedAtMs: 12345,
    });

    expect(sanitized.slots.helmet?.tier).toBe(3);
    expect(sanitized.slots.helmet?.imbuements).toEqual([
      { id: 'epiphany', tier: 3 },
      { id: 'void', tier: 2 },
    ]);
    expect(sanitized.slots.armor).toBeUndefined();
    expect(sanitized.baseline.extraArmor).toBe(120);
    expect(sanitized.baseline.extraPhysicalPct).toBe(0);
    expect(sanitized.baseline.extraElementalPct.Fire).toBe(95);
    expect(sanitized.baseline.extraDefenseMitigationPct).toBe(40);
    expect(sanitized.appliedBonuses?.magicLevelBonus).toBe(6);

    const parsedMap = parseEquipmentLoadoutsMap(
      JSON.stringify({ 'slot-1': sanitized }),
    );
    expect(getEquipmentLoadoutForSlot(parsedMap, 'slot-1').slots.helmet?.itemId).toBe(
      'gnome_helmet',
    );
    expect(getEquipmentLoadoutForSlot(parsedMap, 'missing').slots).toEqual({});
    expect(parseEquipmentLoadoutsMap('invalid-json')).toEqual({});
  });
});
