import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FREE_PLAN,
  PLAN_LIMITS,
  PLAN_TIER_ORDER,
  getNextAvailableCharacterSlotIndex,
  getNextAvailableSimSlotIndex,
  isCharacterSlotWritable,
  isSimulationSlotWritable,
  isValidPlanTier,
} from '@/lib/plans';
import {
  applyCharacterToCombatStats,
  characterFromCombatStats,
  makeDefaultCharacterName,
} from '@/lib/characters';
import { SERVER_PRESETS, THEME_OPTIONS } from '@/lib/theme';
import { DEFAULT_COMBAT_STATS } from '@/lib/spells';
import { cn } from '@/lib/utils';

describe('lib/plans', () => {
  it('defines strict progressive quotas across visitor, free, pro, and elite tiers', () => {
    expect(PLAN_TIER_ORDER).toEqual(['visitor', 'free', 'pro', 'elite']);
    expect(isValidPlanTier('visitor')).toBe(true);
    expect(isValidPlanTier('elite')).toBe(true);
    expect(isValidPlanTier('enterprise')).toBe(false);
    expect(PLAN_LIMITS.visitor).toEqual({
      tier: 'visitor',
      maxCharacters: 0,
      maxSimsPerTool: 0,
    });
    expect(DEFAULT_FREE_PLAN).toEqual({
      tier: 'free',
      maxCharacters: 1,
      maxSimsPerTool: 1,
    });
    expect(PLAN_LIMITS.pro).toEqual({
      tier: 'pro',
      maxCharacters: 5,
      maxSimsPerTool: 25,
    });
    expect(PLAN_LIMITS.elite).toEqual({
      tier: 'elite',
      maxCharacters: 15,
      maxSimsPerTool: 100,
    });
  });

  it('finds lowest free character slot index or returns null when full', () => {
    expect(getNextAvailableCharacterSlotIndex([], 1)).toBe(1);
    expect(getNextAvailableCharacterSlotIndex([1], 1)).toBeNull();
    expect(getNextAvailableCharacterSlotIndex([1, 3], 5)).toBe(2);
    expect(getNextAvailableCharacterSlotIndex([1, 2, 3, 4, 5], 5)).toBeNull();
  });

  it('finds lowest free simulation slot index or returns null when full', () => {
    expect(getNextAvailableSimSlotIndex([], 25)).toBe(1);
    expect(getNextAvailableSimSlotIndex([1, 2], 25)).toBe(3);
    expect(getNextAvailableSimSlotIndex([1], 1)).toBeNull();
  });

  it('validates writable character and simulation slot boundaries', () => {
    expect(isCharacterSlotWritable(0, 5)).toBe(false);
    expect(isCharacterSlotWritable(1, 5)).toBe(true);
    expect(isCharacterSlotWritable(5, 5)).toBe(true);
    expect(isCharacterSlotWritable(6, 5)).toBe(false);

    expect(isSimulationSlotWritable(0, 25)).toBe(false);
    expect(isSimulationSlotWritable(1, 1)).toBe(true);
    expect(isSimulationSlotWritable(2, 1)).toBe(false);
    expect(isSimulationSlotWritable(25, 25)).toBe(true);
  });
});

describe('lib/characters', () => {
  it('builds default character names for primary and secondary slots', () => {
    expect(makeDefaultCharacterName('ms', 1)).toBe('MS Principal');
    expect(makeDefaultCharacterName('ek', 3)).toBe('EK #3');
    expect(makeDefaultCharacterName('em', 2)).toBe('EM #2');
  });

  it('converts combat stats to CharacterProfile with trimmed custom name or default', () => {
    const custom = characterFromCombatStats(
      { ...DEFAULT_COMBAT_STATS, vocation: 'rp', level: 420, distanceSkill: 122 },
      'rubinot',
      2,
      '  Sniper Main  ',
    );

    expect(custom.slotId).toBe('slot_2');
    expect(custom.slotIndex).toBe(2);
    expect(custom.name).toBe('Sniper Main');
    expect(custom.serverPreset).toBe('rubinot');
    expect(custom.vocation).toBe('rp');
    expect(custom.level).toBe(420);
    expect(custom.distanceSkill).toBe(122);

    const fallbackName = characterFromCombatStats(DEFAULT_COMBAT_STATS, 'global', 1, '   ');
    expect(fallbackName.name).toBe('MS Principal');
  });

  it('applies CharacterProfile back to combat stats while preserving simulation-only fields', () => {
    const current = {
      ...DEFAULT_COMBAT_STATS,
      aoeTargets: 6,
      monsterMitigationPct: 18,
    };
    const profile = characterFromCombatStats(
      {
        ...DEFAULT_COMBAT_STATS,
        vocation: 'ek',
        level: 550,
        meleeSkill: 118,
        weaponAttack: 58,
        knightWeaponMode: 'elemental-100',
        knightWeaponElement: 'Fire',
        serverMultiplierPct: 125,
      },
      'custom',
      4,
      'Tank',
    );

    const updated = applyCharacterToCombatStats(profile, current);
    expect(updated.vocation).toBe('ek');
    expect(updated.level).toBe(550);
    expect(updated.meleeSkill).toBe(118);
    expect(updated.knightWeaponMode).toBe('elemental-100');
    expect(updated.knightWeaponElement).toBe('Fire');
    expect(updated.serverMultiplierPct).toBe(125);
    expect(updated.aoeTargets).toBe(6);
    expect(updated.monsterMitigationPct).toBe(18);
  });
});

describe('lib/theme and lib/utils', () => {
  it('provides unique theme and server preset options', () => {
    expect(THEME_OPTIONS.map((t) => t.id)).toEqual([
      'obsidian-gold',
      'midnight-slate',
      'amoled-black',
      'clean-daylight',
    ]);
    expect(THEME_OPTIONS.find((t) => t.id === 'clean-daylight')?.isDark).toBe(false);
    expect(SERVER_PRESETS.map((s) => s.id)).toEqual(['global', 'rubinot', 'custom']);
  });

  it('merges conditional Tailwind classes using cn()', () => {
    expect(cn('px-2 py-1', false && 'hidden', 'px-4')).toBe('py-1 px-4');
  });
});
