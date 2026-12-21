import { describe, expect, it } from 'vitest';
import {
  AMMO_CATALOG,
  AMULET_CATALOG,
  ARMOR_CATALOG,
  BACKPACK_CATALOG,
  BOOTS_CATALOG,
  EQUIPMENT_SLOT_DEFINITIONS,
  HELMET_CATALOG,
  LEGS_CATALOG,
  RING_CATALOG,
  SHIELD_CATALOG,
  WEAPON_CATALOG,
  canEquipShieldWithWeapon,
  combineMultiplicativeProtection,
  computeCharacterBaseCapOz,
  computeCharacterMaxHp,
  computeEquipmentAggregateStats,
  createEmptyEquipmentLoadout,
  equipItemOnLoadout,
  estimateCreatureIncomingDamage,
  getAmmoCompatibilityStatus,
  getEquipmentItem,
  getEquipmentLoadoutForSlot,
  getShieldSlotCompatibility,
  isEquipmentSpritePending,
  parseEquipmentLoadoutsMap,
  parseObjectInfoboxWikitext,
  reconcileEquipmentBonusesOnCombatStats,
  resolveEquipmentSpriteSrc,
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

    const conedHat = getEquipmentItem('helmet', 'coned_hat_of_enlightenment');
    expect(conedHat).not.toBeNull();
    expect(conedHat?.vocations).toEqual(['em']);
    expect(conedHat?.armor).toBe(4);
    expect(conedHat?.levelRequired).toBe(70);
    expect(conedHat?.bonuses.fistSkill).toBe(1);

    const allGear = [
      ...HELMET_CATALOG,
      ...ARMOR_CATALOG,
      ...LEGS_CATALOG,
      ...BOOTS_CATALOG,
      ...WEAPON_CATALOG,
    ];
    expect(
      allGear.filter((item) => (item.bonuses.fistSkill ?? 0) > 0 && !item.vocations.includes('em')),
    ).toEqual([]);
  });

  it('loads all 165 armors with accurate TibiaWiki attributes', () => {
    expect(ARMOR_CATALOG).toHaveLength(165);

    const falconPlate = getEquipmentItem('armor', 'falcon_plate');
    expect(falconPlate).not.toBeNull();
    expect(falconPlate?.armor).toBe(18);
    expect(falconPlate?.vocations).toEqual(['ek']);
    expect(falconPlate?.bonuses.shielding).toBe(4);
    expect(falconPlate?.resist.Physical).toBe(12);
    expect(falconPlate?.imbueSlots).toBe(2);
    expect(falconPlate?.upgradeClass).toBe(4);

    const spiritthorn = getEquipmentItem('armor', 'spiritthorn_armor');
    expect(spiritthorn).not.toBeNull();
    expect(spiritthorn?.armor).toBe(20);
    expect(spiritthorn?.bonuses.swordSkill).toBe(4);
    expect(spiritthorn?.bonuses.damageReflection).toBe(19);

    const soulgarb = getEquipmentItem('armor', 'soulgarb');
    expect(soulgarb).not.toBeNull();
    expect(soulgarb?.vocations).toEqual(['em']);
    expect(soulgarb?.bonuses.fistSkill).toBe(4);
    expect(soulgarb?.bonuses.magicLevel).toBe(2);
  });

  it('loads curated catalogs for all 8 remaining slots and resolves pending sprites safely', () => {
    expect(EQUIPMENT_SLOT_DEFINITIONS.every((d) => d.hasCatalog)).toBe(true);
    expect(AMULET_CATALOG.length).toBeGreaterThan(20);
    expect(BACKPACK_CATALOG.length).toBeGreaterThan(20);
    expect(WEAPON_CATALOG.length).toBeGreaterThan(200);
    expect(SHIELD_CATALOG.length).toBeGreaterThan(50);
    expect(RING_CATALOG.length).toBeGreaterThan(15);
    expect(LEGS_CATALOG.length).toBeGreaterThan(40);
    expect(AMMO_CATALOG.length).toBeGreaterThan(15);
    expect(BOOTS_CATALOG.length).toBeGreaterThan(30);

    const soulcutter = getEquipmentItem('weapon', 'soulcutter');
    expect(soulcutter).not.toBeNull();
    expect(soulcutter?.hands).toBe(1);
    expect(soulcutter?.attackPhysical).toBe(7);
    expect(soulcutter?.attackElement).toBe(45);
    expect(soulcutter?.attackElementType).toBe('Death');
    expect(isEquipmentSpritePending(soulcutter)).toBe(true);
    expect(soulcutter?.originalSpriteUrl).toMatch(
      /^https:\/\/static\.wikia\.nocookie\.net\/tibia\/images\//,
    );
    expect(resolveEquipmentSpriteSrc(soulcutter, 'weapon')).toBe(
      soulcutter?.originalSpriteUrl,
    );
    expect(
      resolveEquipmentSpriteSrc(
        soulcutter ? { ...soulcutter, originalSpriteUrl: undefined } : null,
        'weapon',
      ),
    ).toBe('/equipment/slots/weapon.png');

    const falconCirclet = getEquipmentItem('helmet', 'falcon_circlet');
    expect(isEquipmentSpritePending(falconCirclet)).toBe(false);
    expect(resolveEquipmentSpriteSrc(falconCirclet, 'helmet')).toBe(
      falconCirclet?.originalSpriteUrl,
    );
    expect(resolveEquipmentSpriteSrc(falconCirclet, 'helmet', 'custom')).toBe(
      '/equipment/helmets/falcon_circlet.png',
    );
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

  it('aggregates armor Forge Ruse%, Vampirism life leech, and Monk fist bonuses', () => {
    const loadout: CharacterEquipmentLoadout = {
      slots: {
        armor: {
          itemId: 'falcon_plate',
          tier: 2,
          imbuements: [
            { id: 'vampirism', tier: 3 },
            { id: 'dragon_hide', tier: 3 },
          ],
        },
      },
      baseline: createEmptyEquipmentLoadout().baseline,
      updatedAtMs: 1000,
    };

    const agg = computeEquipmentAggregateStats(loadout);
    expect(agg.equippedCount).toBe(1);
    expect(agg.totalArmor).toBe(18);
    expect(agg.shieldingBonus).toBe(4);
    expect(agg.lifeLeechPct).toBe(25);
    expect(agg.ruseChancePct).toBe(4.05);
    expect(agg.resistPct.Physical).toBe(12);
    expect(agg.resistPct.Fire).toBe(15);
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

  it('enforces 2H weapon shield blocking, quiver rules, and bow/ammo compatibility', () => {
    const falconShield = getEquipmentItem('shield', 'falcon_shield')!;
    const soulcutter = getEquipmentItem('weapon', 'soulcutter')!;
    const soulshredder = getEquipmentItem('weapon', 'soulshredder')!;
    const sanguineBow = getEquipmentItem('weapon', 'sanguine_bow')!;
    const eldritchQuiver = getEquipmentItem('shield', 'eldritch_quiver')!;
    const diamondArrow = getEquipmentItem('ammo', 'diamond_arrow')!;
    const spectralBolt = getEquipmentItem('ammo', 'spectral_bolt')!;

    expect(canEquipShieldWithWeapon(soulcutter, falconShield)).toBe(true);
    expect(canEquipShieldWithWeapon(soulshredder, falconShield)).toBe(false);
    expect(canEquipShieldWithWeapon(sanguineBow, falconShield)).toBe(false);
    expect(canEquipShieldWithWeapon(sanguineBow, eldritchQuiver)).toBe(true);

    let loadout = createEmptyEquipmentLoadout();
    loadout = equipItemOnLoadout(loadout, 'weapon', soulcutter);
    loadout = equipItemOnLoadout(loadout, 'shield', falconShield);
    expect(loadout.slots.shield?.itemId).toBe('falcon_shield');

    // Equipping 2H Soulshredder clears incompatible Falcon Shield and locks shield slot
    loadout = equipItemOnLoadout(loadout, 'weapon', soulshredder);
    expect(loadout.slots.shield).toBeUndefined();
    expect(getShieldSlotCompatibility(loadout)).toMatchObject({
      blocked: true,
      quiverOnly: false,
      blockingWeaponName: 'Soulshredder',
    });

    // Attempting to equip a shield while 2H Soulshredder is equipped is rejected
    const afterRejectedShield = equipItemOnLoadout(loadout, 'shield', falconShield);
    expect(afterRejectedShield.slots.shield).toBeUndefined();

    // Equipping Sanguine Bow unlocks shield slot for Quivers only and tracks ammo status
    loadout = equipItemOnLoadout(loadout, 'weapon', sanguineBow);
    expect(getShieldSlotCompatibility(loadout)).toMatchObject({
      blocked: false,
      quiverOnly: true,
    });
    expect(getAmmoCompatibilityStatus(loadout).status).toBe('missing-ammo');

    loadout = equipItemOnLoadout(loadout, 'ammo', spectralBolt);
    expect(getAmmoCompatibilityStatus(loadout).status).toBe('mismatch-bow-bolt');

    loadout = equipItemOnLoadout(loadout, 'ammo', diamondArrow);
    loadout = equipItemOnLoadout(loadout, 'shield', eldritchQuiver);
    expect(getAmmoCompatibilityStatus(loadout).status).toBe('ok');

    const bowAgg = computeEquipmentAggregateStats(loadout);
    // Diamond Arrow (37) + Sanguine Bow atkMod (+9) = 46
    expect(bowAgg.weaponAttackTotal).toBe(46);
    expect(bowAgg.backpackVolume).toBe(8);
  });

  it('syncs weapon attack & element to Dano & Rotação cleanly and computes consumable GP/h', () => {
    const soulcutter = getEquipmentItem('weapon', 'soulcutter')!;
    const prismaticRing = getEquipmentItem('ring', 'prismatic_ring')!;
    const turtleAmulet = getEquipmentItem('amulet', 'enchanted_turtle_amulet')!;
    const chessBox = getEquipmentItem('backpack', 'zaoan_chess_box')!;
    const falconGreaves = getEquipmentItem('legs', 'falcon_greaves')!;

    let loadout = createEmptyEquipmentLoadout();
    loadout = equipItemOnLoadout(loadout, 'weapon', soulcutter);
    loadout = equipItemOnLoadout(loadout, 'ring', prismaticRing);
    loadout = equipItemOnLoadout(loadout, 'amulet', turtleAmulet);
    loadout = equipItemOnLoadout(loadout, 'backpack', chessBox);
    loadout = {
      ...loadout,
      slots: {
        ...loadout.slots,
        legs: { itemId: falconGreaves.id, tier: 2, imbuements: [] },
      },
      slotCustomCostGp: { ring: 50000 },
    };

    const agg = computeEquipmentAggregateStats(loadout);
    expect(agg.weaponAttackTotal).toBe(52);
    expect(agg.weaponElement).toBe('Death');
    expect(agg.weaponMode).toBe('elemental-100');
    expect(agg.backpackVolume).toBe(32);
    expect(agg.transcendenceChancePct).toBe(4.05);
    // Ring: 50,000 gp for 1h = 50,000/h; Turtle Amulet: 100,000 gp for 2h = 50,000/h -> 100,000 gp/h
    expect(agg.consumableHourlyCostGp).toBe(100000);

    const ekBase = {
      ...DEFAULT_COMBAT_STATS,
      vocation: 'ek' as const,
      meleeSkill: 110,
      weaponAttack: 45,
      knightWeaponMode: 'physical' as const,
      knightWeaponElement: 'Fire' as const,
    };

    const applied = reconcileEquipmentBonusesOnCombatStats(ekBase, agg);
    // Soulcutter (+4 sword) + Falcon Greaves (+3 sword) + Enchanted Turtle Amulet (+3 sword) = +10 -> 120
    expect(applied.nextCombatStats.meleeSkill).toBe(120);
    expect(applied.nextCombatStats.weaponAttack).toBe(52);
    expect(applied.nextCombatStats.knightWeaponMode).toBe('elemental-100');
    expect(applied.nextCombatStats.knightWeaponElement).toBe('Death');

    // Removing equipment restores previous weapon stats cleanly
    const emptyAgg = computeEquipmentAggregateStats(createEmptyEquipmentLoadout());
    const reverted = reconcileEquipmentBonusesOnCombatStats(
      applied.nextCombatStats,
      emptyAgg,
      applied.appliedBonuses,
    );
    expect(reverted.nextCombatStats.meleeSkill).toBe(110);
    expect(reverted.nextCombatStats.weaponAttack).toBe(45);
    expect(reverted.nextCombatStats.knightWeaponMode).toBe('physical');
    expect(reverted.nextCombatStats.knightWeaponElement).toBe('Fire');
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
