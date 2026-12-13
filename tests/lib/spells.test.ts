import { describe, expect, it } from 'vitest';
import {
  DEFAULT_COMBAT_STATS,
  NEUTRAL_ELEMENT_SENSITIVITIES,
  SPELL_CATALOG,
  VOCATION_META,
  buildOptimalRotationIds,
  buildOptimalRtcSlots,
  computeLevelContribution,
  computeSpellDamage,
  normalizePullScenarios,
  simulateFixedTurnCycle,
  simulateRtcCasterRotation,
  simulateRtcCasterScenarios,
  type CharacterCombatStats,
  type RtcPrioritySlot,
} from '@/lib/spells';

function makeNeutralStats(
  overrides: Partial<CharacterCombatStats> = {},
): CharacterCombatStats {
  return {
    ...DEFAULT_COMBAT_STATS,
    critChancePct: 0,
    critExtraDmgPct: 50,
    wheelBonusPct: 0,
    elementSensitivities: { ...NEUTRAL_ELEMENT_SENSITIVITIES },
    monsterMitigationPct: 0,
    serverMultiplierPct: 100,
    aoeTargets: 1,
    ...overrides,
  };
}

describe('lib/spells', () => {
  describe('computeLevelContribution (diminishing brackets)', () => {
    it('returns 0 for level <= 0', () => {
      expect(computeLevelContribution(0)).toBe(0);
      expect(computeLevelContribution(-50)).toBe(0);
    });

    it('scales linearly by /5 up to level 500 and applies diminishing brackets above', () => {
      expect(computeLevelContribution(250)).toBe(50);
      expect(computeLevelContribution(500)).toBe(100);
      // 500..1100 is 600 levels / 6 = +100 -> 200 total
      expect(computeLevelContribution(1100)).toBe(200);
      // 1100..1800 is 700 levels / 7 = +100 -> 300 total
      expect(computeLevelContribution(1800)).toBe(300);
      // 1800..2600 is 800 levels / 8 = +100 -> 400 total
      expect(computeLevelContribution(2600)).toBe(400);
      // 2600..3500 is 900 levels / 9 = +100 -> 500 total
      expect(computeLevelContribution(3500)).toBe(500);
      // +100 levels above 3500 -> +10 -> 510 total
      expect(computeLevelContribution(3600)).toBe(510);
    });
  });

  describe('computeSpellDamage across vocations and modifiers', () => {
    it('covers all 5 vocations in SPELL_CATALOG and VOCATION_META', () => {
      for (const voc of ['ms', 'ed', 'ek', 'rp', 'em'] as const) {
        expect(VOCATION_META[voc]).toBeDefined();
        expect(SPELL_CATALOG.some((s) => s.vocation === voc)).toBe(true);
      }
    });

    it('calculates magic scaling spell damage accurately (MS)', () => {
      const gfb = SPELL_CATALOG.find((s) => s.id === 'ms-gfb')!;
      const stats = makeNeutralStats({
        vocation: 'ms',
        level: 250, // levelTerm = 50
        magicLevel: 100,
        aoeTargets: 5,
      });

      const result = computeSpellDamage(gfb, stats, 0.56);
      // rawMin = 50 + 100 * 1.2 + 7 = 177; rawMax = 50 + 100 * 2.8 + 17 = 347; avg = 262
      expect(result.rawMin).toBeCloseTo(177, 5);
      expect(result.rawMax).toBeCloseTo(347, 5);
      expect(result.rawAvg).toBeCloseTo(262, 5);
      expect(result.finalAvg).toBeCloseTo(262, 5);
      expect(result.expectedWithCrit).toBeCloseTo(262, 5);
      expect(result.totalAoeAvg).toBeCloseTo(262 * 5, 5);
      expect(result.manaCostGp).toBe(0);
      expect(result.runeCostGp).toBe(64);
      expect(result.dpsTotal).toBeCloseTo((262 * 5) / 2, 5);
    });

    it('applies wheel bonus, elemental sensitivity, monster mitigation, server multiplier, and critical hit expectation', () => {
      const strike = SPELL_CATALOG.find((s) => s.id === 'ms-strike')!;
      const stats = makeNeutralStats({
        level: 500, // levelTerm = 100
        magicLevel: 100,
        wheelBonusPct: 10, // 1.1
        elementSensitivities: { ...NEUTRAL_ELEMENT_SENSITIVITIES, Fire: 120 }, // 1.2
        monsterMitigationPct: 20, // 0.8
        serverMultiplierPct: 150, // 1.5
        critChancePct: 10,
        critExtraDmgPct: 50, // critMult = 1.05
      });

      const result = computeSpellDamage(strike, stats, 0.5);
      const totalFactor = 1.1 * 1.2 * 0.8 * 1.5;
      // rawMin = 100 + 140 + 8 = 248, rawMax = 100 + 220 + 14 = 334 -> rawAvg = 291
      expect(result.rawAvg).toBeCloseTo(291, 5);
      expect(result.finalAvg).toBeCloseTo(291 * totalFactor, 5);
      expect(result.expectedWithCrit).toBeCloseTo(291 * totalFactor * 1.05, 5);
      expect(result.manaCostGp).toBe(10); // 20 mana * 0.5 gp
    });

    it('supports EK elemental-100 and imbuement-50 weapon conversion modes', () => {
      const exoriGran = SPELL_CATALOG.find((s) => s.id === 'ek-exori-gran')!;
      const baseSens = {
        ...NEUTRAL_ELEMENT_SENSITIVITIES,
        Physical: 80,
        Ice: 120,
      };

      const elementalStats = makeNeutralStats({
        vocation: 'ek',
        level: 300,
        meleeSkill: 110,
        weaponAttack: 54,
        knightWeaponMode: 'elemental-100',
        knightWeaponElement: 'Ice',
        elementSensitivities: baseSens,
      });
      const imbueStats = makeNeutralStats({
        ...elementalStats,
        knightWeaponMode: 'imbuement-50',
      });

      const resElem = computeSpellDamage(exoriGran, elementalStats, 0.56);
      expect(resElem.elementSensitivityPct).toBe(120);
      expect(resElem.effectiveElementLabel).toBe('Ice');

      const resImbue = computeSpellDamage(exoriGran, imbueStats, 0.56);
      expect(resImbue.elementSensitivityPct).toBe(100);
      expect(resImbue.effectiveElementLabel).toBe('50% Phys / 50% Ice');
      expect(resElem.finalAvg / resImbue.finalAvg).toBeCloseTo(1.2, 5);
    });

    it('calculates RP distance scaling spells and EM fist skill spells accurately', () => {
      const ethSpear = SPELL_CATALOG.find((s) => s.id === 'rp-exori-con')!;
      const rpStats = makeNeutralStats({
        vocation: 'rp',
        level: 250, // 50
        distanceSkill: 120,
      });
      const rpRes = computeSpellDamage(ethSpear, rpStats, 0.56);
      // rawMin = 50 + 120 * 0.333 + 8 = 97.96; rawMax = 50 + 120 * 0.72 + 17 = 153.4
      expect(rpRes.rawMin).toBeCloseTo(97.96, 2);
      expect(rpRes.rawMax).toBeCloseTo(153.4, 2);

      const chained = SPELL_CATALOG.find((s) => s.id === 'em-chained-penance')!;
      const emStats = makeNeutralStats({
        vocation: 'em',
        level: 250,
        meleeSkill: 100,
        weaponAttack: 50,
        knightWeaponMode: 'physical',
      });
      const emRes = computeSpellDamage(chained, emStats, 0.56);
      // skillAttack = 5000 -> min = 5000*0.07 + 50 + 20 = 420; max = 5000*0.118 + 50 + 38 = 678
      expect(emRes.rawMin).toBeCloseTo(420, 5);
      expect(emRes.rawMax).toBeCloseTo(678, 5);
    });
  });

  describe('simulateRtcCasterRotation & buildOptimalRotationIds', () => {
    const msStats = makeNeutralStats({ vocation: 'ms', aoeTargets: 6 });
    const msComputed = SPELL_CATALOG.filter((s) => s.vocation === 'ms').map((s) =>
      computeSpellDamage(s, msStats, 0.56),
    );

    it('returns empty metrics when no valid spell IDs are selected', () => {
      const empty = simulateRtcCasterRotation(['none', 'unknown-id'], msComputed);
      expect(empty.dpsAoe).toBe(0);
      expect(empty.slotBreakdown).toEqual([]);
      expect(empty.hasStarvation).toBe(false);
    });

    it('detects 2s blocker starvation when a 2s rune precedes slower AoE waves', () => {
      const sim = simulateRtcCasterRotation(
        ['ms-gfb', 'ms-vis-hur', 'ms-gran-flam-hur'],
        msComputed,
      );

      expect(sim.hasStarvation).toBe(true);
      expect(sim.starvationWarning).toContain('Great Fireball (GFB)');
      expect(sim.slotBreakdown[0].castsPerHour).toBe(1800);
      expect(sim.slotBreakdown[1].isStarved).toBe(true);
      expect(sim.slotBreakdown[1].starvedBySpell).toBe('Great Fireball (GFB)');
      expect(sim.suggestedOrderIds[sim.suggestedOrderIds.length - 1]).toBe('ms-gfb');
    });

    it('builds a zero-starvation optimal rotation order for unlocked spells', () => {
      const ids = buildOptimalRotationIds(msComputed, msStats);
      expect(ids).toHaveLength(4);
      const validIds = ids.filter((id) => id !== 'none');
      expect(validIds.length).toBeGreaterThan(0);

      const sim = simulateRtcCasterRotation(validIds, msComputed);
      expect(sim.hasStarvation).toBe(false);
      expect(sim.dpsAoe).toBeGreaterThan(0);
    });
  });

  describe('simulateFixedTurnCycle', () => {
    const ekStats = makeNeutralStats({
      vocation: 'ek',
      level: 300,
      meleeSkill: 110,
      weaponAttack: 54,
      aoeTargets: 8,
    });
    const ekComputed = SPELL_CATALOG.filter((s) => s.vocation === 'ek').map((s) =>
      computeSpellDamage(s, ekStats, 0.56),
    );

    it('simulates standard EK 4-turn 8s cycle (Exori Gran -> Exori -> Exori Mas -> Exori) without cooldown conflicts', () => {
      const res = simulateFixedTurnCycle(
        ['ek-exori-gran', 'ek-exori', 'ek-exori-mas', 'ek-exori'],
        ekComputed,
        0,
      );
      expect(res.cycleSeconds).toBe(8);
      expect(res.hasCooldownConflict).toBe(false);
      expect(res.conflictMessage).toBeNull();
      expect(res.dpsAoe).toBeGreaterThan(0);
      expect(res.turns.every((t) => t.canCast)).toBe(true);
    });

    it('flags cooldown conflict when repeating a 6s spell within a 4s cycle', () => {
      const res = simulateFixedTurnCycle(['ek-exori-gran', 'ek-exori'], ekComputed, 0);
      expect(res.cycleSeconds).toBe(4);
      expect(res.hasCooldownConflict).toBe(true);
      expect(res.conflictMessage).toContain('Exori Gran');
    });
  });

  describe('conditional RTC scenarios & buildOptimalRtcSlots', () => {
    it('normalizes scenario bands with safe bounds and defaults', () => {
      const normalized = normalizePullScenarios(
        makeNeutralStats({
          pullScenarios: [
            { id: '7plus', targetCount: 99, weightPct: 140 },
            { id: 'single', targetCount: 0, weightPct: -10 },
          ],
        }),
      );
      expect(normalized).toHaveLength(4);
      expect(normalized.find((b) => b.id === '7plus')).toEqual({
        id: '7plus',
        targetCount: 20,
        weightPct: 100,
      });
      expect(normalized.find((b) => b.id === 'single')).toEqual({
        id: 'single',
        targetCount: 1,
        weightPct: 0,
      });
    });

    it('distinguishes intentional lower-target fallback from 2s priority conflict', () => {
      const stats = makeNeutralStats({
        vocation: 'rp',
        level: 300,
        magicLevel: 32,
        pullScenarioMode: 'scenarios',
        pullScenarios: [
          { id: '7plus', targetCount: 8, weightPct: 70 },
          { id: '4to6', targetCount: 5, weightPct: 0 },
          { id: '2to4', targetCount: 3, weightPct: 0 },
          { id: 'single', targetCount: 1, weightPct: 30 },
        ],
      });
      const rpComputed = SPELL_CATALOG.filter((s) => s.vocation === 'rp').map((s) =>
        computeSpellDamage(s, stats, 0.56),
      );

      // Mas San (4+, 4s) -> Avalanche (2+, 2s) -> Exori San (1+, 2s)
      // On 8 targets Avalanche handles 2+ so Exori San only runs in 1-target scenario (not a conflict!)
      const cleanSlots: RtcPrioritySlot[] = [
        { slotId: 'slot-1', kind: 'spell', spellId: 'rp-mas-san', minCreatures: 4, priority: 1 },
        { slotId: 'slot-2', kind: 'rune', spellId: 'rp-avalanche', minCreatures: 2, priority: 2 },
        { slotId: 'slot-3', kind: 'spell', spellId: 'rp-exori-san', minCreatures: 1, priority: 3 },
      ];
      const cleanRes = simulateRtcCasterScenarios(cleanSlots, rpComputed, stats);
      expect(cleanRes.conflicts).toHaveLength(0);
      expect(cleanRes.scenarioBreakdown).toHaveLength(2);
      expect(cleanRes.slotBreakdown[2].castsPerHour).toBeGreaterThan(0);

      // Now invert Exori San (1+, 2s) BEFORE Avalanche (2+, 2s) -> real 2s conflict!
      const conflictSlots: RtcPrioritySlot[] = [
        { slotId: 'slot-1', kind: 'spell', spellId: 'rp-exori-san', minCreatures: 1, priority: 1 },
        { slotId: 'slot-2', kind: 'rune', spellId: 'rp-avalanche', minCreatures: 2, priority: 2 },
      ];
      const conflictRes = simulateRtcCasterScenarios(conflictSlots, rpComputed, stats);
      expect(conflictRes.conflicts).toHaveLength(1);
      expect(conflictRes.conflicts[0].blockerSpell.id).toBe('rp-exori-san');
      expect(conflictRes.slotBreakdown[1].neverReachedReason).toBe('blocked-2s');
    });

    it('builds optimal RTC slots for standard (4 slots) and RubinOT (5 spell + 2 rune slots)', () => {
      const msStats = makeNeutralStats({
        vocation: 'ms',
        level: 350,
        pullScenarioMode: 'scenarios',
      });
      const msComputed = SPELL_CATALOG.filter((s) => s.vocation === 'ms').map((s) =>
        computeSpellDamage(s, msStats, 0.56),
      );

      const globalBuild = buildOptimalRtcSlots(msComputed, msStats, false);
      expect(globalBuild.spellSlots).toHaveLength(4);
      expect(globalBuild.runeSlots).toHaveLength(0);

      const rubinotBuild = buildOptimalRtcSlots(msComputed, msStats, true);
      expect(rubinotBuild.spellSlots).toHaveLength(5);
      expect(rubinotBuild.runeSlots).toHaveLength(2);

      const sim = simulateRtcCasterScenarios(
        [...rubinotBuild.spellSlots, ...rubinotBuild.runeSlots],
        msComputed,
        msStats,
      );
      expect(sim.conflicts).toHaveLength(0);
      expect(sim.hasDuplicatePriorities).toBe(false);
    });
  });
});
