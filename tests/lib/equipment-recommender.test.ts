import { describe, expect, it } from 'vitest';
import {
  createEmptyEquipmentLoadout,
  equipItemOnLoadout,
  getEquipmentItem,
} from '@/lib/equipment';
import {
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
    // Low-tier boots + Zaoan Legs vs Falcon Coif on EK level 400
    let loadout = createEmptyEquipmentLoadout();
    loadout = equipItemOnLoadout(
      loadout,
      'boots',
      getEquipmentItem('boots', 'boots_of_haste')!,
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

    // Switching RP preference to Crossbow recommends Crossbows
    const rpCrossbow = recommendNextEquipmentUpgrade({
      loadout: rpLoadout,
      vocation: 'rp',
      level: 400,
      focus: 'defense',
      playstyle: 'solo',
      paladinWeaponClass: 'crossbow',
    });
    const rpXbowRank = rpCrossbow.slotRankings.find((s) => s.slot === 'weapon');
    expect(rpCrossbow.effectivePaladinWeaponClass).toBe('crossbow');
    expect(rpXbowRank?.bestForLevel?.item.category).toBe('crossbow');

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
});
