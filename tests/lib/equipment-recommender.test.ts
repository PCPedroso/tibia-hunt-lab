import { describe, expect, it } from 'vitest';
import {
  createEmptyEquipmentLoadout,
  equipItemOnLoadout,
  getEquipmentItem,
} from '@/lib/equipment';
import {
  getEquipmentScoreBreakdown,
  getImbueViabilityFactor,
  isPermanentNonConsumableItem,
  parseEquipmentAugments,
  recommendNextEquipmentUpgrade,
  sanitizeRecommenderPrefsMap,
  scoreEquipmentItemForContext,
} from '@/lib/equipment-recommender';

describe('lib/equipment-recommender', () => {
  it('parses healing, leech, critical, and attack augments accurately', () => {
    const healItem = parseEquipmentAugments('Intense Wound Cleansing -> +50% Base Healing');
    expect(healItem.baseHealingPct).toBe(50);
    expect(healItem.attackCooldownSec).toBe(0);

    const healCd = parseEquipmentAugments('Intense Wound Cleansing -> -24s cooldown');
    expect(healCd.healingCooldownSec).toBe(24);

    const atkItem = parseEquipmentAugments(
      'Avatar of Steel -> -900s cooldown, Fierce Berserk -> +8% critical extra damage',
    );
    expect(atkItem.attackCooldownSec).toBe(900);
    expect(atkItem.critExtraDmgPct).toBe(8);

    const leechItem = parseEquipmentAugments('Energy Wave -> +5% life leech, Terra Wave -> +3% mana leech');
    expect(leechItem.lifeLeechPct).toBe(5);
    expect(leechItem.manaLeechPct).toBe(3);
  });

  it('alerts empty combat slots separately, excludes backpack, and handles 2H blocked shield & bow ammo', () => {
    let loadout = createEmptyEquipmentLoadout();
    const royalHelmet = getEquipmentItem('helmet', 'royal_helmet')!;
    const backpack = getEquipmentItem('backpack', 'zaoan_chess_box')!;
    loadout = equipItemOnLoadout(loadout, 'helmet', royalHelmet);
    loadout = equipItemOnLoadout(loadout, 'backpack', backpack);

    const res1 = recommendNextEquipmentUpgrade({
      loadout,
      vocation: 'ek',
      level: 300,
      focus: 'defense',
      playstyle: 'solo',
      knightWeaponClass: 'sword',
    });

    // Empty combat slots should exclude backpack and ammo (no bow/crossbow)
    expect(res1.emptyCombatSlots).toEqual(
      expect.arrayContaining(['armor', 'legs', 'boots', 'weapon', 'shield', 'amulet', 'ring']),
    );
    expect(res1.emptyCombatSlots).not.toContain('backpack');
    expect(res1.emptyCombatSlots).not.toContain('ammo');
    // Only helmet is evaluated as equipped combat gear; empty slots do not become 0% anchor
    expect(res1.anchorSlot?.slot).toBe('helmet');
    expect(res1.anchorSlot?.nextUpgrade).not.toBeNull();
    expect(res1.anchorSlot?.bestForLevel).not.toBeNull();

    // Equip 2H Soulshredder -> shield is blocked (not empty), ammo not needed
    const soulshredder = getEquipmentItem('weapon', 'soulshredder')!;
    loadout = equipItemOnLoadout(loadout, 'weapon', soulshredder);
    const res2 = recommendNextEquipmentUpgrade({
      loadout,
      vocation: 'ek',
      level: 500,
      focus: 'attack',
      playstyle: 'solo',
    });
    expect(res2.emptyCombatSlots).not.toContain('shield');
    expect(res2.inferredKnightWeaponClass).toBe('sword');

    // Equip Sanguine Bow on RP -> ammo becomes a missing combat slot
    const rpLoadout = equipItemOnLoadout(
      createEmptyEquipmentLoadout(),
      'weapon',
      getEquipmentItem('weapon', 'sanguine_bow')!,
    );
    const resRp = recommendNextEquipmentUpgrade({
      loadout: rpLoadout,
      vocation: 'rp',
      level: 500,
      focus: 'attack',
      playstyle: 'solo',
    });
    expect(resRp.emptyCombatSlots).toContain('ammo');
  });

  it('strictly enforces vocation, level ceiling, and EK melee weapon class restrictions', () => {
    let loadout = createEmptyEquipmentLoadout();
    loadout = equipItemOnLoadout(
      loadout,
      'weapon',
      getEquipmentItem('weapon', 'bright_sword')!,
    );
    loadout = equipItemOnLoadout(
      loadout,
      'armor',
      getEquipmentItem('armor', 'magic_plate_armor')!,
    );

    const res = recommendNextEquipmentUpgrade({
      loadout,
      vocation: 'ek',
      level: 250,
      focus: 'attack',
      playstyle: 'solo',
    });

    for (const analysis of res.slotRankings) {
      if (analysis.nextUpgrade) {
        expect(analysis.nextUpgrade.item.vocations).toContain('ek');
        expect(analysis.nextUpgrade.item.levelRequired).toBeLessThanOrEqual(250);
        if (analysis.slot === 'weapon') {
          expect(analysis.nextUpgrade.item.category).toBe('sword');
        }
      }
      if (analysis.bestForLevel) {
        expect(analysis.bestForLevel.item.vocations).toContain('ek');
        expect(analysis.bestForLevel.item.levelRequired).toBeLessThanOrEqual(250);
        if (analysis.slot === 'weapon') {
          expect(analysis.bestForLevel.item.category).toBe('sword');
        }
      }
    }

    // Paladin never gets Druid-only boots or armor
    let rpLoadout = createEmptyEquipmentLoadout();
    rpLoadout = equipItemOnLoadout(
      rpLoadout,
      'boots',
      getEquipmentItem('boots', 'boots_of_haste')!,
    );
    const rpRes = recommendNextEquipmentUpgrade({
      loadout: rpLoadout,
      vocation: 'rp',
      level: 400,
      focus: 'defense',
      playstyle: 'solo',
    });
    expect(rpRes.anchorSlot?.bestForLevel?.item.vocations).toContain('rp');
    expect(rpRes.anchorSlot?.bestForLevel?.item.levelRequired).toBeLessThanOrEqual(400);
  });

  it('surfaces bounded 1-step cross-slot opportunity when 2nd weakest slot next step beats anchor next step without recursive chaining', () => {
    // Steel Boots + Zaoan Legs vs Falcon Coif on EK level 400
    let loadout = createEmptyEquipmentLoadout();
    loadout = equipItemOnLoadout(
      loadout,
      'boots',
      getEquipmentItem('boots', 'steel_boots')!,
    );
    loadout = equipItemOnLoadout(
      loadout,
      'legs',
      getEquipmentItem('legs', 'zaoan_legs')!,
    );
    loadout = equipItemOnLoadout(
      loadout,
      'helmet',
      getEquipmentItem('helmet', 'falcon_coif')!,
    );

    const res = recommendNextEquipmentUpgrade({
      loadout,
      vocation: 'ek',
      level: 400,
      focus: 'defense',
      playstyle: 'solo',
      knightWeaponClass: 'sword',
    });

    expect(res.anchorSlot?.slot).toBe('boots');
    expect(res.anchorSlot?.nextUpgrade).not.toBeNull();
    expect(res.anchorSlot?.bestForLevel).not.toBeNull();

    expect(res.crossSlotOpportunity).not.toBeNull();
    expect(res.crossSlotOpportunity?.secondarySlot).toBe('legs');
    // Strictly recommends the immediate next step (Dwarven Legs), never chaining recursively to endgame Legs (Stag Legs)
    expect(res.crossSlotOpportunity?.candidate.item.id).toBe(
      res.secondarySlot?.nextUpgrade?.item.id,
    );
    expect(res.crossSlotOpportunity?.candidate.item.id).not.toBe(
      res.secondarySlot?.bestForLevel?.item.id,
    );
    expect(res.crossSlotOpportunity?.advantagePctOverAnchorNext).toBeGreaterThan(0);
  });

  it('prioritizes Life/Mana Leech, ML, imbueSlots, and healing augments in Healing & Sustain focus', () => {
    const sustainArmor = getEquipmentItem('armor', 'spiritthorn_armor')!;
    const healingLegs = getEquipmentItem('legs', 'sanguine_greaves'); // Wound Cleansing / healing or leechness check

    const edHelmetBasic = getEquipmentItem('helmet', 'royal_helmet')!;
    const edHelmetLeechMl = getEquipmentItem('helmet', 'gnome_helmet')!;

    const basicHeal = scoreEquipmentItemForContext('helmet', edHelmetBasic, {
      vocation: 'ed',
      focus: 'healing',
      playstyle: 'party',
      knightWeaponClass: 'sword',
    });
    const mlHeal = scoreEquipmentItemForContext('helmet', edHelmetLeechMl, {
      vocation: 'ed',
      focus: 'healing',
      playstyle: 'party',
      knightWeaponClass: 'sword',
    });

    expect(mlHeal.score).toBeGreaterThan(basicHeal.score);
    expect(sustainArmor).not.toBeNull();
    if (healingLegs) {
      const legsDef = scoreEquipmentItemForContext('legs', healingLegs, {
        vocation: 'ek',
        focus: 'defense',
        playstyle: 'solo',
        knightWeaponClass: 'sword',
      });
      expect(legsDef.score).toBeGreaterThan(0);
    }
  });

  it('respects skippedItemIds and warns when a 2H upgrade replaces an equipped shield', () => {
    let loadout = createEmptyEquipmentLoadout();
    loadout = equipItemOnLoadout(
      loadout,
      'weapon',
      getEquipmentItem('weapon', 'bright_sword')!,
    );
    loadout = equipItemOnLoadout(
      loadout,
      'shield',
      getEquipmentItem('shield', 'falcon_shield')!,
    );

    const first = recommendNextEquipmentUpgrade({
      loadout,
      vocation: 'ek',
      level: 500,
      focus: 'attack',
      playstyle: 'solo',
    });

    const firstBestId = first.anchorSlot?.bestForLevel?.item.id;
    expect(firstBestId).toBeDefined();

    const afterSkip = recommendNextEquipmentUpgrade({
      loadout,
      vocation: 'ek',
      level: 500,
      focus: 'attack',
      playstyle: 'solo',
      skippedItemIds: firstBestId ? [firstBestId] : [],
    });

    expect(afterSkip.anchorSlot?.bestForLevel?.item.id).not.toBe(firstBestId);
  });

  it('sanitizes stored recommender preferences safely', () => {
    const clean = sanitizeRecommenderPrefsMap(
      JSON.stringify({
        'slot-1': {
          focus: 'healing',
          playstyle: 'party',
          knightWeaponClass: 'axe',
          paladinWeaponClass: 'crossbow',
          skippedItemIds: ['sanguine_blade', 123],
        },
        bad: {
          focus: 'invalid',
          playstyle: 'unknown',
          knightWeaponClass: 'wand',
          paladinWeaponClass: 'sword',
        },
      }),
    );
    expect(clean['slot-1']).toEqual({
      focus: 'healing',
      playstyle: 'party',
      knightWeaponClass: 'axe',
      paladinWeaponClass: 'crossbow',
      skippedItemIds: ['sanguine_blade'],
    });
    expect(clean.bad).toEqual({
      focus: 'defense',
      playstyle: 'solo',
      knightWeaponClass: 'sword',
      paladinWeaponClass: 'bow',
      skippedItemIds: [],
    });
    expect(sanitizeRecommenderPrefsMap('not-json')).toEqual({});
  });

  it('strictly excludes timed, charged, and consumable items from all recommendations', () => {
    const timedOrChargedSamples: Array<['amulet' | 'ring' | 'boots' | 'weapon', string]> = [
      ['amulet', 'enchanted_pendulet'],
      ['amulet', 'prismatic_necklace'],
      ['amulet', 'collar_of_red_plasma'],
      ['ring', 'prismatic_ring'],
      ['boots', 'pair_of_soft_boots'],
    ];

    for (const [slot, id] of timedOrChargedSamples) {
      const item = getEquipmentItem(slot, id);
      if (item) {
        expect(isPermanentNonConsumableItem(item)).toBe(false);
      }
    }

    let loadout = createEmptyEquipmentLoadout();
    loadout = equipItemOnLoadout(
      loadout,
      'amulet',
      getEquipmentItem('amulet', 'foxtail_amulet')!,
    );
    loadout = equipItemOnLoadout(
      loadout,
      'boots',
      getEquipmentItem('boots', 'boots_of_haste')!,
    );

    const res = recommendNextEquipmentUpgrade({
      loadout,
      vocation: 'rp',
      level: 500,
      focus: 'defense',
      playstyle: 'solo',
    });

    const amuletAnalysis = res.slotRankings.find((s) => s.slot === 'amulet');
    expect(amuletAnalysis).toBeDefined();
    if (amuletAnalysis?.nextUpgrade) {
      expect(isPermanentNonConsumableItem(amuletAnalysis.nextUpgrade.item)).toBe(true);
    }
    if (amuletAnalysis?.bestForLevel) {
      expect(isPermanentNonConsumableItem(amuletAnalysis.bestForLevel.item)).toBe(true);
    }

    // Equipping a consumable necklace should not pollute permanent slot rankings
    let consumableLoadout = createEmptyEquipmentLoadout();
    consumableLoadout = equipItemOnLoadout(
      consumableLoadout,
      'amulet',
      getEquipmentItem('amulet', 'prismatic_necklace')!,
    );
    const consumableRes = recommendNextEquipmentUpgrade({
      loadout: consumableLoadout,
      vocation: 'ek',
      level: 400,
      focus: 'defense',
      playstyle: 'solo',
    });
    expect(consumableRes.slotRankings.find((s) => s.slot === 'amulet')).toBeUndefined();
  });

  it('strictly enforces vocation weapon & offhand rules: RP Bow/Crossbow+Quiver (never melee in Defense), ED Rod+Book, MS Wand+Book, EM Fist', () => {
    // Regression: Level 203 Paladin wearing Composite Hornbow in Defense mode
    // must NEVER receive Heavy Trident (axe) or Unliving Demonbone (club)
    let rpLoadout = equipItemOnLoadout(
      createEmptyEquipmentLoadout(),
      'weapon',
      getEquipmentItem('weapon', 'composite_hornbow')!,
    );
    rpLoadout = equipItemOnLoadout(
      rpLoadout,
      'shield',
      getEquipmentItem('shield', 'black_rat_quiver')!,
    );

    const rpBowDefense = recommendNextEquipmentUpgrade({
      loadout: rpLoadout,
      vocation: 'rp',
      level: 203,
      focus: 'defense',
      playstyle: 'solo',
      paladinWeaponClass: 'bow',
    });

    const rpWeaponRank = rpBowDefense.slotRankings.find((s) => s.slot === 'weapon');
    expect(rpWeaponRank).toBeDefined();
    expect(rpBowDefense.effectivePaladinWeaponClass).toBe('bow');
    if (rpWeaponRank?.nextUpgrade) {
      expect(rpWeaponRank.nextUpgrade.item.category).toBe('bow');
      expect(['axe', 'sword', 'club', 'rod', 'wand', 'fist']).not.toContain(
        rpWeaponRank.nextUpgrade.item.category,
      );
    }
    if (rpWeaponRank?.bestForLevel) {
      expect(rpWeaponRank.bestForLevel.item.category).toBe('bow');
    }

    const rpQuiverRank = rpBowDefense.slotRankings.find((s) => s.slot === 'shield');
    if (rpQuiverRank?.nextUpgrade) {
      expect(rpQuiverRank.nextUpgrade.item.category).toBe('quiver');
    }
    if (rpQuiverRank?.bestForLevel) {
      expect(rpQuiverRank.bestForLevel.item.category).toBe('quiver');
    }

    // In physical-only Defense, crossbows have no Armor/Def/Physical%/Shielding, so none are falsely pushed as Defense upgrades
    const rpCrossbowDef = recommendNextEquipmentUpgrade({
      loadout: rpLoadout,
      vocation: 'rp',
      level: 400,
      focus: 'defense',
      playstyle: 'solo',
      paladinWeaponClass: 'crossbow',
    });
    const rpXbowDefRank = rpCrossbowDef.slotRankings.find((s) => s.slot === 'weapon');
    expect(rpCrossbowDef.effectivePaladinWeaponClass).toBe('crossbow');
    expect(rpXbowDefRank?.atLevelCap).toBe(true);

    // Switching RP preference to Crossbow in Attack recommends Crossbows
    const rpCrossbowAtk = recommendNextEquipmentUpgrade({
      loadout: rpLoadout,
      vocation: 'rp',
      level: 400,
      focus: 'attack',
      playstyle: 'solo',
      paladinWeaponClass: 'crossbow',
    });
    const rpXbowAtkRank = rpCrossbowAtk.slotRankings.find((s) => s.slot === 'weapon');
    expect(rpCrossbowAtk.effectivePaladinWeaponClass).toBe('crossbow');
    expect(rpXbowAtkRank?.bestForLevel?.item.category).toBe('crossbow');

    // Druid (ed): strictly Rod + Spellbook across Defense / Attack / Healing
    let edLoadout = equipItemOnLoadout(
      createEmptyEquipmentLoadout(),
      'weapon',
      getEquipmentItem('weapon', 'jungle_rod')!,
    );
    edLoadout = equipItemOnLoadout(
      edLoadout,
      'shield',
      getEquipmentItem('shield', 'spellbook_of_warding')!,
    );
    for (const focus of ['defense', 'attack', 'healing'] as const) {
      const edRes = recommendNextEquipmentUpgrade({
        loadout: edLoadout,
        vocation: 'ed',
        level: 400,
        focus,
        playstyle: 'party',
      });
      const edWep = edRes.slotRankings.find((s) => s.slot === 'weapon');
      const edOff = edRes.slotRankings.find((s) => s.slot === 'shield');
      if (edWep?.nextUpgrade) expect(edWep.nextUpgrade.item.category).toBe('rod');
      if (edWep?.bestForLevel) expect(edWep.bestForLevel.item.category).toBe('rod');
      if (edOff?.nextUpgrade) expect(edOff.nextUpgrade.item.category).toBe('spellbook');
      if (edOff?.bestForLevel) expect(edOff.bestForLevel.item.category).toBe('spellbook');
    }

    // Master Sorcerer (ms): strictly Wand + Spellbook
    let msLoadout = equipItemOnLoadout(
      createEmptyEquipmentLoadout(),
      'weapon',
      getEquipmentItem('weapon', 'jungle_wand')!,
    );
    msLoadout = equipItemOnLoadout(
      msLoadout,
      'shield',
      getEquipmentItem('shield', 'spellbook_of_warding')!,
    );
    const msRes = recommendNextEquipmentUpgrade({
      loadout: msLoadout,
      vocation: 'ms',
      level: 400,
      focus: 'defense',
      playstyle: 'solo',
    });
    const msWep = msRes.slotRankings.find((s) => s.slot === 'weapon');
    const msOff = msRes.slotRankings.find((s) => s.slot === 'shield');
    if (msWep?.nextUpgrade) expect(msWep.nextUpgrade.item.category).toBe('wand');
    if (msWep?.bestForLevel) expect(msWep.bestForLevel.item.category).toBe('wand');
    if (msOff?.nextUpgrade) expect(msOff.nextUpgrade.item.category).toBe('spellbook');
    if (msOff?.bestForLevel) expect(msOff.bestForLevel.item.category).toBe('spellbook');

    // Exalted Monk (em): strictly Fist
    const emLoadout = equipItemOnLoadout(
      createEmptyEquipmentLoadout(),
      'weapon',
      getEquipmentItem('weapon', 'bambus_jo')!,
    );
    const emRes = recommendNextEquipmentUpgrade({
      loadout: emLoadout,
      vocation: 'em',
      level: 450,
      focus: 'defense',
      playstyle: 'solo',
    });
    const emWep = emRes.slotRankings.find((s) => s.slot === 'weapon');
    if (emWep?.nextUpgrade) expect(emWep.nextUpgrade.item.category).toBe('fist');
    if (emWep?.bestForLevel) expect(emWep.bestForLevel.item.category).toBe('fist');
  });

  it('ignores elemental resistances and non-physical stats in Defense (Gearwheel Chain vs Onyx Pendant / Cobra Amulet)', () => {
    const gearwheel = getEquipmentItem('amulet', 'gearwheel_chain')!;
    const onyx = getEquipmentItem('amulet', 'onyx_pendant')!;
    const cobra = getEquipmentItem('amulet', 'the_cobra_amulet')!;

    const gearScore = scoreEquipmentItemForContext('amulet', gearwheel, {
      vocation: 'rp',
      focus: 'defense',
      playstyle: 'solo',
      knightWeaponClass: 'sword',
    });
    const onyxScore = scoreEquipmentItemForContext('amulet', onyx, {
      vocation: 'rp',
      focus: 'defense',
      playstyle: 'solo',
      knightWeaponClass: 'sword',
    });
    const cobraScore = scoreEquipmentItemForContext('amulet', cobra, {
      vocation: 'rp',
      focus: 'defense',
      playstyle: 'solo',
      knightWeaponClass: 'sword',
    });

    // Onyx Pendant (Armor 2, Death 2%) must NEVER outrank Gearwheel Chain (Armor 3)
    expect(onyxScore.score).toBeLessThan(gearScore.score);
    // Cobra Amulet (Armor 4, Death 9%) only gets credit for Armor +1 (11.2 vs 8.9)
    expect(cobraScore.score).toBeCloseTo(11.2, 2);
    expect(gearScore.score).toBeCloseTo(8.9, 2);

    const loadout = equipItemOnLoadout(
      createEmptyEquipmentLoadout(),
      'amulet',
      gearwheel,
    );
    const res = recommendNextEquipmentUpgrade({
      loadout,
      vocation: 'rp',
      level: 261,
      focus: 'defense',
      playstyle: 'solo',
      paladinWeaponClass: 'bow',
    });
    const amuletRank = res.slotRankings.find((s) => s.slot === 'amulet');
    expect(amuletRank).toBeDefined();
    expect(amuletRank?.nextUpgrade?.item.id).not.toBe('onyx_pendant');
    expect(amuletRank?.bestForLevel?.item.id).not.toBe('the_cobra_amulet');
    for (const d of amuletRank?.nextUpgrade?.deltas ?? []) {
      expect(['physical', 'armor', 'defense', 'shielding']).toContain(d.key);
    }

    // Elemental resistances, ML, skill, leech, and damage reflection must NOT alter Defense score
    const baseItem = {
      ...gearwheel,
      resist: { Physical: 5 },
      bonuses: {},
      imbueSlots: 0,
      upgradeClass: 0,
    };
    const pollutedItem = {
      ...baseItem,
      resist: { Physical: 5, Death: 25, Fire: 20, Ice: 15 },
      bonuses: {
        magicLevel: 6,
        distanceSkill: 5,
        lifeLeechPct: 10,
        manaLeechPct: 8,
        damageReflection: 20,
      },
      imbueSlots: 0,
      upgradeClass: 4,
    };
    expect(
      scoreEquipmentItemForContext('armor', pollutedItem, {
        vocation: 'rp',
        focus: 'defense',
        playstyle: 'solo',
        knightWeaponClass: 'sword',
      }).score,
    ).toBe(
      scoreEquipmentItemForContext('armor', baseItem, {
        vocation: 'rp',
        focus: 'defense',
        playstyle: 'solo',
        knightWeaponClass: 'sword',
      }).score,
    );

    // Speed adds a modest mobility bonus in Defense without overriding Physical/Armor
    const withSpeed = { ...baseItem, bonuses: { speed: 15 } };
    const speedScore = scoreEquipmentItemForContext('armor', withSpeed, {
      vocation: 'rp',
      focus: 'defense',
      playstyle: 'solo',
      knightWeaponClass: 'sword',
    }).score;
    const baseScore = scoreEquipmentItemForContext('armor', baseItem, {
      vocation: 'rp',
      focus: 'defense',
      playstyle: 'solo',
      knightWeaponClass: 'sword',
    }).score;
    expect(speedScore).toBeGreaterThan(baseScore);
    expect(speedScore - baseScore).toBeLessThan(3);
  });

  it('keeps Attack led by offensive stats, adds modest survivability/mobility weighting, ignores elemental/reflect noise, and differentiates Solo vs Party', () => {
    const cleanWeapon = {
      ...getEquipmentItem('weapon', 'bright_sword')!,
      armor: 0,
      resist: {},
      bonuses: { swordSkill: 2, critChancePct: 5 },
      imbueSlots: 2,
      upgradeClass: 0,
    };
    const elementalNoisyWeapon = {
      ...cleanWeapon,
      resist: { Death: 20, Fire: 20 },
      bonuses: { ...cleanWeapon.bonuses, damageReflection: 30 },
      upgradeClass: 4,
    };

    expect(
      scoreEquipmentItemForContext('weapon', elementalNoisyWeapon, {
        vocation: 'ek',
        focus: 'attack',
        playstyle: 'solo',
        knightWeaponClass: 'sword',
      }).score,
    ).toBe(
      scoreEquipmentItemForContext('weapon', cleanWeapon, {
        vocation: 'ek',
        focus: 'attack',
        playstyle: 'solo',
        knightWeaponClass: 'sword',
      }).score,
    );

    // Survivability (Armor + Physical%) and mobility (Speed) add modest positive weight in Attack
    const withSurvivalAndSpeed = {
      ...cleanWeapon,
      armor: 10,
      resist: { Physical: 5 },
      bonuses: { ...cleanWeapon.bonuses, speed: 15 },
    };
    const cleanScore = scoreEquipmentItemForContext('weapon', cleanWeapon, {
      vocation: 'ek',
      focus: 'attack',
      playstyle: 'solo',
      knightWeaponClass: 'sword',
    }).score;
    const holisticScore = scoreEquipmentItemForContext('weapon', withSurvivalAndSpeed, {
      vocation: 'ek',
      focus: 'attack',
      playstyle: 'solo',
      knightWeaponClass: 'sword',
    }).score;
    expect(holisticScore).toBeGreaterThan(cleanScore);
    expect(holisticScore - cleanScore).toBeLessThan(20);

    // Solo favors direct weapon atk/crit/imbue; Party favors ML/skill/cooldown augments
    const mlHeavyItem = {
      ...getEquipmentItem('helmet', 'royal_helmet')!,
      bonuses: { magicLevel: 5, distanceSkill: 4 },
      imbueSlots: 0,
      augments: 'Divine Caldera -> -2s cooldown',
    };
    const critImbueItem = {
      ...getEquipmentItem('helmet', 'royal_helmet')!,
      bonuses: { critChancePct: 6, critExtraDmgPct: 20 },
      imbueSlots: 2,
      augments: '',
    };

    const mlSolo = scoreEquipmentItemForContext('helmet', mlHeavyItem, {
      vocation: 'rp',
      focus: 'attack',
      playstyle: 'solo',
      knightWeaponClass: 'sword',
    }).score;
    const mlParty = scoreEquipmentItemForContext('helmet', mlHeavyItem, {
      vocation: 'rp',
      focus: 'attack',
      playstyle: 'party',
      knightWeaponClass: 'sword',
    }).score;
    const critSolo = scoreEquipmentItemForContext('helmet', critImbueItem, {
      vocation: 'rp',
      focus: 'attack',
      playstyle: 'solo',
      knightWeaponClass: 'sword',
    }).score;
    const critParty = scoreEquipmentItemForContext('helmet', critImbueItem, {
      vocation: 'rp',
      focus: 'attack',
      playstyle: 'party',
      knightWeaponClass: 'sword',
    }).score;

    expect(mlParty).toBeGreaterThan(mlSolo);
    expect(critSolo).toBeGreaterThan(critParty);

    const ekLoadout = equipItemOnLoadout(
      createEmptyEquipmentLoadout(),
      'weapon',
      getEquipmentItem('weapon', 'bright_sword')!,
    );
    const atkRes = recommendNextEquipmentUpgrade({
      loadout: ekLoadout,
      vocation: 'ek',
      level: 500,
      focus: 'attack',
      playstyle: 'party',
      knightWeaponClass: 'sword',
    });
    expect(atkRes.anchorSlot?.bestForLevel?.deltas.length).toBeGreaterThan(0);
    for (const d of atkRes.anchorSlot?.bestForLevel?.deltas ?? []) {
      expect([
        'attack',
        'atkMod',
        'ml',
        'skill',
        'crit',
        'critExtra',
        'augment',
        'augmentCd',
        'imbues',
        'physical',
        'armor',
        'speed',
      ]).toContain(d.key);
    }
  });

  it('prevents low-level imbue-slot traps (Prismatic Armor -> Chain Armor, Royal Helmet -> Ancient Tiara, Composite Hornbow -> Umbral Bow)', () => {
    // 1. RP Lvl 283 wearing Prismatic Armor must never downgrade to Chain Armor across any focus/playstyle
    let rpArmorLoadout = equipItemOnLoadout(
      createEmptyEquipmentLoadout(),
      'armor',
      getEquipmentItem('armor', 'prismatic_armor')!,
    );
    rpArmorLoadout = equipItemOnLoadout(
      rpArmorLoadout,
      'helmet',
      getEquipmentItem('helmet', 'royal_helmet')!,
    );
    rpArmorLoadout = equipItemOnLoadout(
      rpArmorLoadout,
      'weapon',
      getEquipmentItem('weapon', 'composite_hornbow')!,
    );

    for (const focus of ['attack', 'defense', 'healing'] as const) {
      for (const playstyle of ['solo', 'party'] as const) {
        const res = recommendNextEquipmentUpgrade({
          loadout: rpArmorLoadout,
          vocation: 'rp',
          level: 283,
          focus,
          playstyle,
          paladinWeaponClass: 'bow',
        });

        const armorRank = res.slotRankings.find((s) => s.slot === 'armor');
        expect(armorRank?.nextUpgrade?.item.id).not.toBe('chain_armor');
        expect(armorRank?.nextUpgrade?.item.id).not.toBe('heavy_metal_t_shirt');
        expect(armorRank?.bestForLevel?.item.id).not.toBe('chain_armor');

        const helmetRank = res.slotRankings.find((s) => s.slot === 'helmet');
        expect(helmetRank?.nextUpgrade?.item.id).not.toBe('ancient_tiara');

        if (focus === 'attack') {
          const weaponRank = res.slotRankings.find((s) => s.slot === 'weapon');
          expect(weaponRank?.nextUpgrade?.item.id).not.toBe('umbral_bow');
          // True meta bow upgrades retain 3 imbue slots
          expect(weaponRank?.nextUpgrade?.item.imbueSlots).toBeGreaterThanOrEqual(2);
          // Armor best-in-level for RP 283 Attack should be an actual offensive RP armor
          expect([
            'gnome_armor',
            'mutated_skin_armor',
            'embrace_of_nature',
            'depth_lorica',
            'ghost_chestplate',
          ]).toContain(armorRank?.bestForLevel?.item.id);
        }
      }
    }

    // Verify Prismatic Armor clearly outranks Chain Armor, Demon Armor, and Magic Plate Armor in Attack Solo
    const ctx = {
      vocation: 'rp' as const,
      focus: 'attack' as const,
      playstyle: 'solo' as const,
      knightWeaponClass: 'sword' as const,
    };
    const prismaticScore = scoreEquipmentItemForContext('armor', getEquipmentItem('armor', 'prismatic_armor')!, ctx).score;
    const chainScore = scoreEquipmentItemForContext('armor', getEquipmentItem('armor', 'chain_armor')!, ctx).score;
    const mpaScore = scoreEquipmentItemForContext('armor', getEquipmentItem('armor', 'magic_plate_armor')!, ctx).score;
    const mutatedScore = scoreEquipmentItemForContext('armor', getEquipmentItem('armor', 'mutated_skin_armor')!, ctx).score;
    const depthLoricaScore = scoreEquipmentItemForContext('armor', getEquipmentItem('armor', 'depth_lorica')!, ctx).score;

    expect(prismaticScore).toBeGreaterThan(chainScore);
    expect(prismaticScore).toBeGreaterThan(mpaScore);
    expect(depthLoricaScore).toBeGreaterThan(prismaticScore);
    expect(mutatedScore).toBeGreaterThan(depthLoricaScore);

    // 2. Elite Draken Helmet must NEVER downgrade to Shamanic Mask (or other Lvl 0 transitional hats)
    const edhLoadout = equipItemOnLoadout(
      createEmptyEquipmentLoadout(),
      'helmet',
      getEquipmentItem('helmet', 'elite_draken_helmet')!,
    );
    for (const focus of ['attack', 'defense', 'healing'] as const) {
      for (const playstyle of ['solo', 'party'] as const) {
        const res = recommendNextEquipmentUpgrade({
          loadout: edhLoadout,
          vocation: 'rp',
          level: 283,
          focus,
          playstyle,
          paladinWeaponClass: 'bow',
        });
        const helmRank = res.slotRankings.find((s) => s.slot === 'helmet');
        expect([
          'shamanic_mask',
          'fur_cap',
          'ancient_tiara',
          'magician_hat',
          'odd_hat',
          'helmet_of_nature',
        ]).not.toContain(helmRank?.nextUpgrade?.item.id);
      }
    }

    // 3. Verify imbue viability factor & PdP breakdown parity
    expect(getImbueViabilityFactor('helmet', getEquipmentItem('helmet', 'shamanic_mask')!)).toBe(0.2);
    expect(getImbueViabilityFactor('armor', getEquipmentItem('armor', 'chain_armor')!)).toBe(0.2);
    expect(getImbueViabilityFactor('helmet', getEquipmentItem('helmet', 'elite_draken_helmet')!)).toBe(1);
    expect(getImbueViabilityFactor('helmet', getEquipmentItem('helmet', 'dark_whispers')!)).toBe(1);
    expect(getImbueViabilityFactor('armor', getEquipmentItem('armor', 'prismatic_armor')!)).toBe(1);
    expect(getImbueViabilityFactor('armor', getEquipmentItem('armor', 'elven_mail')!)).toBe(1);

    const edh = getEquipmentItem('helmet', 'elite_draken_helmet')!;
    const edhBreakdown = getEquipmentScoreBreakdown('helmet', edh, ctx);
    const edhScore = scoreEquipmentItemForContext('helmet', edh, ctx).score;
    expect(edhBreakdown.total).toBe(edhScore);
    expect(edhBreakdown.byRowKey.levelRequired).toBeUndefined();
    expect(edhBreakdown.byRowKey.weightOz).toBeUndefined();
    expect(edhBreakdown.byRowKey.upgradeClass).toBeUndefined();
    expect(edhBreakdown.byRowKey.resist_Death).toBeUndefined();
    expect(edhBreakdown.byRowKey.distanceSkill).toBeGreaterThan(0);
    expect(edhBreakdown.byRowKey.armor).toBeGreaterThan(0);
  });

  it('ignores elemental resistances in Healing & Sustain, gives modest speed credit, and excludes Fish Tail (Equipped)', () => {
    expect(getEquipmentItem('boots', 'fish_tail_equipped')).toBeNull();

    const baseAmulet = getEquipmentItem('amulet', 'gearwheel_chain')!;
    const withElem = {
      ...baseAmulet,
      resist: { Death: 15, Ice: 12, Fire: 10 },
    };
    expect(
      scoreEquipmentItemForContext('amulet', withElem, {
        vocation: 'ed',
        focus: 'healing',
        playstyle: 'party',
        knightWeaponClass: 'sword',
      }).score,
    ).toBe(
      scoreEquipmentItemForContext('amulet', baseAmulet, {
        vocation: 'ed',
        focus: 'healing',
        playstyle: 'party',
        knightWeaponClass: 'sword',
      }).score,
    );

    const withSpeed = { ...baseAmulet, bonuses: { speed: 15 } };
    const healBase = scoreEquipmentItemForContext('amulet', baseAmulet, {
      vocation: 'ed',
      focus: 'healing',
      playstyle: 'party',
      knightWeaponClass: 'sword',
    }).score;
    const healSpeed = scoreEquipmentItemForContext('amulet', withSpeed, {
      vocation: 'ed',
      focus: 'healing',
      playstyle: 'party',
      knightWeaponClass: 'sword',
    }).score;
    expect(healSpeed).toBeGreaterThan(healBase);
    expect(healSpeed - healBase).toBeLessThan(2);

    expect(
      isPermanentNonConsumableItem({
        ...getEquipmentItem('boots', 'boots_of_haste')!,
        id: 'some_internal_equipped',
        name: 'Some Item (Equipped)',
      }),
    ).toBe(false);
    expect(
      isPermanentNonConsumableItem({
        ...getEquipmentItem('boots', 'boots_of_haste')!,
        id: 'some_internal_unequipped',
        name: 'Some Item (Unequipped)',
      }),
    ).toBe(false);

    const rpLoadout = equipItemOnLoadout(
      createEmptyEquipmentLoadout(),
      'boots',
      getEquipmentItem('boots', 'boots_of_haste')!,
    );
    const healRes = recommendNextEquipmentUpgrade({
      loadout: rpLoadout,
      vocation: 'rp',
      level: 261,
      focus: 'healing',
      playstyle: 'solo',
    });
    const bootsRank = healRes.slotRankings.find((s) => s.slot === 'boots');
    expect(bootsRank?.bestForLevel?.item.id).not.toBe('fish_tail_equipped');
  });
});
