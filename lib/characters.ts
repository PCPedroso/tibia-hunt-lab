import {
  type CharacterCombatStats,
  DEFAULT_COMBAT_STATS,
  type ElementalWeaponType,
  type KnightWeaponMode,
  VOCATION_META,
  type VocationId,
} from '@/lib/spells';
import type { ServerPresetId } from '@/lib/theme';

export interface CharacterProfile {
  slotId: string; // 'slot_1' .. 'slot_15'
  slotIndex: number; // 1 .. 15
  name: string;
  serverPreset: ServerPresetId;
  vocation: VocationId;
  level: number;
  magicLevel: number;
  meleeSkill: number;
  distanceSkill: number;
  weaponAttack: number;
  knightWeaponMode: KnightWeaponMode;
  knightWeaponElement: ElementalWeaponType;
  critChancePct: number;
  critExtraDmgPct: number;
  wheelBonusPct: number;
  serverMultiplierPct: number;
  referenceManaPotionId: string;
}

export const CHARACTERS_CACHE_KEY = 'thl-characters-cache-v1';
export const SIMULATIONS_CACHE_KEY = 'thl-simulations-cache-v1';
export const ACTIVE_CHAR_SLOT_KEY = 'thl-active-char-slot-v1';

export function makeDefaultCharacterName(vocation: VocationId, slotIndex: number): string {
  const short = VOCATION_META[vocation].short;
  return slotIndex === 1 ? `${short} Principal` : `${short} #${slotIndex}`;
}

export function characterFromCombatStats(
  stats: CharacterCombatStats,
  serverPreset: ServerPresetId,
  slotIndex = 1,
  name?: string,
): CharacterProfile {
  return {
    slotId: `slot_${slotIndex}`,
    slotIndex,
    name: (name && name.trim()) || makeDefaultCharacterName(stats.vocation, slotIndex),
    serverPreset,
    vocation: stats.vocation,
    level: stats.level,
    magicLevel: stats.magicLevel,
    meleeSkill: stats.meleeSkill,
    distanceSkill: stats.distanceSkill,
    weaponAttack: stats.weaponAttack,
    knightWeaponMode: stats.knightWeaponMode,
    knightWeaponElement: stats.knightWeaponElement,
    critChancePct: stats.critChancePct,
    critExtraDmgPct: stats.critExtraDmgPct,
    wheelBonusPct: stats.wheelBonusPct,
    serverMultiplierPct: stats.serverMultiplierPct,
    referenceManaPotionId: stats.referenceManaPotionId || DEFAULT_COMBAT_STATS.referenceManaPotionId,
  };
}

export function applyCharacterToCombatStats(
  char: CharacterProfile,
  currentStats: CharacterCombatStats,
): CharacterCombatStats {
  return {
    ...currentStats,
    vocation: char.vocation,
    level: char.level,
    magicLevel: char.magicLevel,
    meleeSkill: char.meleeSkill,
    distanceSkill: char.distanceSkill,
    weaponAttack: char.weaponAttack,
    knightWeaponMode: char.knightWeaponMode,
    knightWeaponElement: char.knightWeaponElement,
    critChancePct: char.critChancePct,
    critExtraDmgPct: char.critExtraDmgPct,
    wheelBonusPct: char.wheelBonusPct,
    serverMultiplierPct: char.serverMultiplierPct,
    referenceManaPotionId: char.referenceManaPotionId,
  };
}
