import {
  type CharacterEquipmentLoadout,
  EQUIPMENT_CATALOG_BY_SLOT,
  type EquipmentItem,
  type EquipmentSlotId,
  canEquipShieldWithWeapon,
  computeConsumableSlotHourlyCost,
  getEquipmentItem,
  getShieldSlotCompatibility,
} from '@/lib/equipment';
import type { VocationId } from '@/lib/spells';

export type UpgradeFocus = 'defense' | 'attack' | 'healing';
export type PlaystyleMode = 'solo' | 'party';
export type KnightMeleeClass = 'sword' | 'axe' | 'club';
export type PaladinWeaponClass = 'bow' | 'crossbow';

export interface ParsedAugmentBonuses {
  baseHealingPct: number;
  healingCooldownSec: number;
  baseDamagePct: number;
  critExtraDmgPct: number;
  critChancePct: number;
  lifeLeechPct: number;
  manaLeechPct: number;
  attackCooldownSec: number;
}

export interface StatDeltaBadge {
  key: string;
  label: string;
  delta: number;
  unit: string;
}

export interface SlotUpgradeCandidate {
  slot: EquipmentSlotId;
  item: EquipmentItem;
  effectiveScore: number;
  rawScore: number;
  gainScore: number;
  gainPct: number;
  stepImpact: number;
  replacesShieldName?: string;
  consumableCostPerHourGp?: number;
  parsedAugments: ParsedAugmentBonuses;
  deltas: StatDeltaBadge[];
}

export interface EquippedSlotAnalysis {
  slot: EquipmentSlotId;
  currentItem: EquipmentItem;
  currentScore: number;
  bestScoreInLevel: number;
  maturityPct: number;
  nextUpgrade: SlotUpgradeCandidate | null;
  bestForLevel: SlotUpgradeCandidate | null;
  atLevelCap: boolean;
}

export interface CrossSlotOpportunity {
  secondarySlot: EquipmentSlotId;
  secondaryCurrentItem: EquipmentItem;
  secondaryMaturityPct: number;
  candidate: SlotUpgradeCandidate;
  advantagePctOverAnchorNext: number;
  beatsAnchorBestInLevel: boolean;
}

export interface UpgradeRecommendationInput {
  loadout: CharacterEquipmentLoadout;
  vocation: VocationId;
  level: number;
  focus: UpgradeFocus;
  playstyle: PlaystyleMode;
  knightWeaponClass?: KnightMeleeClass;
  paladinWeaponClass?: PaladinWeaponClass;
  skippedItemIds?: string[];
}

export interface UpgradeRecommendationResult {
  focus: UpgradeFocus;
  playstyle: PlaystyleMode;
  effectiveKnightWeaponClass: KnightMeleeClass;
  inferredKnightWeaponClass: KnightMeleeClass | null;
  effectivePaladinWeaponClass: PaladinWeaponClass;
  inferredPaladinWeaponClass: PaladinWeaponClass | null;
  emptyCombatSlots: EquipmentSlotId[];
  equippedCombatCount: number;
  allSlotsAtLevelCap: boolean;
  anchorSlot: EquippedSlotAnalysis | null;
  secondarySlot: EquippedSlotAnalysis | null;
  crossSlotOpportunity: CrossSlotOpportunity | null;
  slotRankings: EquippedSlotAnalysis[];
  nextLevelUnlockHint: {
    slot: EquipmentSlotId;
    item: EquipmentItem;
    levelsRemaining: number;
  } | null;
}

export interface RecommenderPreferences {
  focus: UpgradeFocus;
  playstyle: PlaystyleMode;
  knightWeaponClass: KnightMeleeClass;
  paladinWeaponClass: PaladinWeaponClass;
  skippedItemIds: string[];
}

export const RECOMMENDER_PREFS_STORAGE_KEY = 'thl-equipment-recommender-prefs-v1';
export const RECOMMENDER_PREFS_STORAGE_EVENT = 'thl-equipment-recommender-prefs-storage';

export const DEFAULT_RECOMMENDER_PREFS: RecommenderPreferences = {
  focus: 'defense',
  playstyle: 'solo',
  knightWeaponClass: 'sword',
  paladinWeaponClass: 'bow',
  skippedItemIds: [],
};

const COMBAT_BASE_SLOTS: EquipmentSlotId[] = [
  'helmet',
  'armor',
  'legs',
  'boots',
  'weapon',
  'shield',
  'amulet',
  'ring',
];

const HEALING_AUGMENT_KEYWORDS = [
  'wound cleansing',
  'intense wound cleansing',
  'fair wound cleansing',
  'restore balance',
  'spirit mend',
  'mass healing',
  'heal friend',
  'salvation',
  "nature's embrace",
  'cure',
];

export function parseEquipmentAugments(augments?: string): ParsedAugmentBonuses {
  const result: ParsedAugmentBonuses = {
    baseHealingPct: 0,
    healingCooldownSec: 0,
    baseDamagePct: 0,
    critExtraDmgPct: 0,
    critChancePct: 0,
    lifeLeechPct: 0,
    manaLeechPct: 0,
    attackCooldownSec: 0,
  };

  if (!augments || !augments.trim()) return result;

  const cleaned = augments.replace(/^augments:\s*/i, '');
  for (const rawSeg of cleaned.split(',')) {
    const seg = rawSeg.trim();
    if (!seg) continue;
    const lower = seg.toLowerCase();

    let m = seg.match(/([+-]?\d+(?:\.\d+)?)%\s*base\s*healing/i);
    if (m) {
      result.baseHealingPct += Number.parseFloat(m[1]) || 0;
      continue;
    }

    m = seg.match(/([+-]?\d+(?:\.\d+)?)%\s*life\s*leech/i);
    if (m) {
      result.lifeLeechPct += Number.parseFloat(m[1]) || 0;
      continue;
    }

    m = seg.match(/([+-]?\d+(?:\.\d+)?)%\s*mana\s*leech/i);
    if (m) {
      result.manaLeechPct += Number.parseFloat(m[1]) || 0;
      continue;
    }

    m = seg.match(/([+-]?\d+(?:\.\d+)?)%\s*critical\s*extra\s*damage/i);
    if (m) {
      result.critExtraDmgPct += Number.parseFloat(m[1]) || 0;
      continue;
    }

    m = seg.match(/([+-]?\d+(?:\.\d+)?)%\s*critical\s*hit\s*chance/i);
    if (m) {
      result.critChancePct += Number.parseFloat(m[1]) || 0;
      continue;
    }

    m = seg.match(/([+-]?\d+(?:\.\d+)?)%\s*base\s*damage/i);
    if (m) {
      result.baseDamagePct += Number.parseFloat(m[1]) || 0;
      continue;
    }

    m = seg.match(/-?(\d+(?:\.\d+)?)s\s*cooldown/i);
    if (m) {
      const sec = Math.abs(Number.parseFloat(m[1]) || 0);
      const isHealing = HEALING_AUGMENT_KEYWORDS.some((kw) => lower.includes(kw));
      if (isHealing) {
        result.healingCooldownSec += sec;
      } else {
        result.attackCooldownSec += sec;
      }
    }
  }

  return result;
}

function getDamageRangeAvg(range?: string): number {
  if (!range) return 0;
  const m = range.match(/(\d+)\s*[-–]\s*(\d+)/);
  if (!m) return 0;
  return (Number.parseInt(m[1], 10) + Number.parseInt(m[2], 10)) / 2;
}

function getRelevantOffensiveSkill(
  item: EquipmentItem,
  vocation: VocationId,
  knightWeaponClass: KnightMeleeClass,
): number {
  if (vocation === 'ek') {
    const meleeAll = item.bonuses.meleeSkill ?? 0;
    if (knightWeaponClass === 'sword') return (item.bonuses.swordSkill ?? 0) + meleeAll;
    if (knightWeaponClass === 'axe') return (item.bonuses.axeSkill ?? 0) + meleeAll;
    return (item.bonuses.clubSkill ?? 0) + meleeAll;
  }
  if (vocation === 'rp') {
    return item.bonuses.distanceSkill ?? 0;
  }
  if (vocation === 'em') {
    return (item.bonuses.fistSkill ?? 0) + (item.bonuses.meleeSkill ?? 0);
  }
  return 0;
}

export function getWeaponEffectiveAttack(item: EquipmentItem): number {
  if (item.category === 'bow' || item.category === 'crossbow') {
    // Base Diamond Arrow / Spectral Bolt + atkMod + hitMod + modest range utility (baseline range 5)
    const rangeBonus = typeof item.range === 'number' && item.range > 0 ? (item.range - 5) * 0.8 : 0;
    return Math.max(0, 38 + (item.atkMod ?? 0) * 3.2 + (item.hitMod ?? 0) * 0.9 + rangeBonus);
  }
  if (item.category === 'rod' || item.category === 'wand') {
    const avg = getDamageRangeAvg(item.damageRange);
    return avg > 0 ? Number((avg * 0.14).toFixed(2)) : 0;
  }
  return (item.attackPhysical ?? 0) + (item.attackElement ?? 0);
}

export interface ScoreBreakdown {
  baseFloor: number;
  total: number;
  /** Per-attribute PdP contribution aligned with UpgradeComparisonModal row keys */
  byRowKey: Record<string, number>;
  /** Effective imbue viability factor (0..1) — penalizes disposable/fast-transition Lvl 0 gear */
  imbueViability: number;
}

export function getImbueViabilityFactor(
  slot: EquipmentSlotId,
  item: EquipmentItem,
): number {
  const imbues = item.imbueSlots || 0;
  if (imbues <= 0) return 0;

  // 3 imbue slots on armor/weapon are strategically notable regardless of base armor (e.g. Elven Mail)
  if (imbues >= 3 && (slot === 'armor' || slot === 'weapon')) {
    return 1.0;
  }

  const hasNativeCombatBonus =
    (item.bonuses.magicLevel ?? 0) > 0 ||
    (item.bonuses.distanceSkill ?? 0) > 0 ||
    (item.bonuses.swordSkill ?? 0) > 0 ||
    (item.bonuses.axeSkill ?? 0) > 0 ||
    (item.bonuses.clubSkill ?? 0) > 0 ||
    (item.bonuses.fistSkill ?? 0) > 0 ||
    (item.bonuses.meleeSkill ?? 0) > 0 ||
    (item.bonuses.critChancePct ?? 0) > 0 ||
    (item.bonuses.lifeLeechPct ?? 0) > 0 ||
    (item.bonuses.manaLeechPct ?? 0) > 0 ||
    (item.resist.Physical ?? 0) >= 2 ||
    Boolean(item.augments && item.augments.trim().length > 0);

  if (hasNativeCombatBonus || item.levelRequired >= 80) {
    return 1.0;
  }

  // Keep classic mid-game staples with strong base defense/attack viable for imbuing
  if (slot === 'helmet' && (item.armor || 0) >= 8) return 1.0;
  if (slot === 'armor' && (item.armor || 0) >= 12) return 1.0;
  if (slot === 'shield' && ((item.defense ?? 0) >= 34 || (item.armor || 0) >= 4)) return 1.0;
  if (slot === 'weapon') {
    if ((item.attackPhysical ?? 0) + (item.attackElement ?? 0) >= 44) return 1.0;
    if ((item.category === 'bow' || item.category === 'crossbow') && item.levelRequired >= 50) {
      return 1.0;
    }
  }

  // Disposable/fast-transition Lvl 0 items without meaningful stats are rarely imbued in practice
  return 0.2;
}

function getSlotImbueWeight(
  slot: EquipmentSlotId,
  focus: UpgradeFocus,
  isSolo: boolean,
): number {
  if (focus === 'attack') {
    // Reflect actual Tibia imbuement availability per slot:
    // weapons accept Strike (Crit), Void, and Vampirism; helmets accept Void and Skill/ML;
    // armors only accept Vampirism/elemental protection (no direct damage imbues).
    const base =
      slot === 'weapon'
        ? 11.5
        : slot === 'helmet'
          ? 5.5
          : slot === 'armor'
            ? 1.5
            : slot === 'boots'
              ? 0.5
              : slot === 'shield'
                ? 0.4
                : 0.5;
    return base * (isSolo ? 1.15 : 0.95);
  }
  if (focus === 'defense') {
    // Only armors and shields can hold elemental protection imbues directly.
    // Keep weapons/helmets at 0 so offensive-only items are not pushed as Defense upgrades.
    if (slot === 'armor') return 1.5;
    if (slot === 'shield') return 1.0;
    return 0;
  }
  // focus === 'healing' -> Life/Mana leech & sustain availability
  if (slot === 'weapon') return 9.5;
  if (slot === 'helmet') return 7.5;
  if (slot === 'armor') return 6.0;
  if (slot === 'shield') return 1.5;
  return 0.8;
}

function getTotalPositiveElementalResist(item: EquipmentItem): number {
  let sum = 0;
  for (const [key, val] of Object.entries(item.resist)) {
    if (key === 'Physical') continue;
    if (typeof val === 'number' && val > 0) sum += val;
  }
  return sum;
}

function getSecondaryQualityScore(item: EquipmentItem): number {
  return (
    (item.resist.Physical ?? 0) * 4 +
    (item.armor || 0) * 2 +
    ((item.defense ?? 0) + (item.defenseMod ?? 0)) * 0.5 +
    (item.bonuses.speed ?? 0) * 0.3 +
    (item.imbueSlots || 0) * 1.5 +
    (item.upgradeClass || 0) * 1.2 +
    getTotalPositiveElementalResist(item) * 0.1
  );
}

export function getEquipmentScoreBreakdown(
  slot: EquipmentSlotId,
  item: EquipmentItem,
  params: {
    vocation: VocationId;
    focus: UpgradeFocus;
    playstyle: PlaystyleMode;
    knightWeaponClass: KnightMeleeClass;
  },
): ScoreBreakdown & { parsedAugments: ParsedAugmentBonuses } {
  const { vocation, focus, playstyle, knightWeaponClass } = params;
  const parsedAugments = parseEquipmentAugments(item.augments);

  const armor = item.armor || 0;
  const baseDef = Math.max(0, item.defense ?? 0);
  const defMod = item.defenseMod ?? 0;
  const physRes = item.resist.Physical ?? 0;

  const ml = item.bonuses.magicLevel ?? 0;
  const offSkill = getRelevantOffensiveSkill(item, vocation, knightWeaponClass);
  const shielding = item.bonuses.shielding ?? 0;
  const itemCritChance = item.bonuses.critChancePct ?? 0;
  const itemCritExtra = item.bonuses.critExtraDmgPct ?? 0;
  const itemLifeLeech = item.bonuses.lifeLeechPct ?? 0;
  const itemManaLeech = item.bonuses.manaLeechPct ?? 0;
  const perfectShot = item.bonuses.perfectShot ?? 0;
  const imbueSlots = item.imbueSlots || 0;
  const speed = item.bonuses.speed ?? 0;
  const weaponAtk =
    slot === 'weapon' || slot === 'ammo' ? getWeaponEffectiveAttack(item) : 0;

  const isMage = vocation === 'ms' || vocation === 'ed';
  const isSolo = playstyle === 'solo';
  const imbueWeight = getSlotImbueWeight(slot, focus, isSolo);
  const imbueViability = getImbueViabilityFactor(slot, item);
  const speedSlotFactor = slot === 'boots' ? 1.2 : 1.0;

  const byRowKey: Record<string, number> = {};
  const add = (key: string, value: number) => {
    if (!Number.isFinite(value) || value === 0) return;
    byRowKey[key] = Number(((byRowKey[key] ?? 0) + value).toFixed(4));
  };

  const addSkillContribution = (skillWeight: number) => {
    if (skillWeight === 0 || offSkill === 0) return;
    if (vocation === 'ek') {
      if ((item.bonuses.meleeSkill ?? 0) !== 0) add('meleeSkill', (item.bonuses.meleeSkill ?? 0) * skillWeight);
      if (knightWeaponClass === 'sword' && (item.bonuses.swordSkill ?? 0) !== 0) {
        add('swordSkill', (item.bonuses.swordSkill ?? 0) * skillWeight);
      } else if (knightWeaponClass === 'axe' && (item.bonuses.axeSkill ?? 0) !== 0) {
        add('axeSkill', (item.bonuses.axeSkill ?? 0) * skillWeight);
      } else if (knightWeaponClass === 'club' && (item.bonuses.clubSkill ?? 0) !== 0) {
        add('clubSkill', (item.bonuses.clubSkill ?? 0) * skillWeight);
      }
    } else if (vocation === 'rp') {
      if ((item.bonuses.distanceSkill ?? 0) !== 0) {
        add('distanceSkill', (item.bonuses.distanceSkill ?? 0) * skillWeight);
      }
    } else if (vocation === 'em') {
      if ((item.bonuses.fistSkill ?? 0) !== 0) {
        add('fistSkill', (item.bonuses.fistSkill ?? 0) * skillWeight);
      }
      if ((item.bonuses.meleeSkill ?? 0) !== 0) {
        add('meleeSkill', (item.bonuses.meleeSkill ?? 0) * skillWeight);
      }
    }
  };

  const addWeaponAtkContribution = (weight: number) => {
    if (weight === 0 || weaponAtk <= 0) return;
    if (item.category === 'bow' || item.category === 'crossbow') {
      add('atkMod', (38 + (item.atkMod ?? 0) * 3.2) * weight);
      if ((item.hitMod ?? 0) !== 0) add('hitMod', (item.hitMod ?? 0) * 0.9 * weight);
      if (typeof item.range === 'number' && item.range > 0 && item.range !== 5) {
        add('range', (item.range - 5) * 0.8 * weight);
      }
    } else if (item.category === 'rod' || item.category === 'wand') {
      add('damageRange', weaponAtk * weight);
    } else {
      if ((item.attackPhysical ?? 0) !== 0) add('attackPhysical', (item.attackPhysical ?? 0) * weight);
      if ((item.attackElement ?? 0) !== 0) add('attackElement', (item.attackElement ?? 0) * weight);
    }
  };

  if (focus === 'defense') {
    const physWeight =
      vocation === 'ek' || vocation === 'em'
        ? isSolo
          ? 5.6
          : 5.0
        : isSolo
          ? 4.8
          : 4.0;
    const armorWeight = isMage ? 1.8 : 2.3;
    const shieldWeight =
      slot === 'shield' ? (isMage ? 0.5 : 1.15) : slot === 'weapon' ? 0.65 : 0;
    const shieldingWeight = vocation === 'ek' ? 1.7 : vocation === 'em' ? 1.1 : 0.7;
    const speedDefWeight = (isSolo ? 0.12 : 0.08) * speedSlotFactor;

    add('armor', armor * armorWeight);
    if (shieldWeight > 0 && baseDef + defMod * 1.4 > 0) {
      add('defense', baseDef * shieldWeight);
      if (defMod !== 0) add('defenseMod', defMod * 1.4 * shieldWeight);
    }
    add('resist_Physical', physRes * physWeight);
    add('shielding', shielding * shieldingWeight);
    add('speed', speed * speedDefWeight);
    add('imbueSlots', imbueSlots * imbueWeight * imbueViability);
  } else if (focus === 'attack') {
    const mlBase = isMage ? 9.5 : vocation === 'em' ? 5.4 : vocation === 'rp' ? 4.8 : 1.8;
    const skillBase =
      vocation === 'ek' ? 6.0 : vocation === 'rp' ? 6.0 : vocation === 'em' ? 5.5 : 0;
    const mlWeight = mlBase * (isSolo ? 0.92 : 1.12);
    const skillWeight = skillBase * (isSolo ? 0.95 : 1.1);
    const weaponAtkWeight =
      (slot === 'weapon' ? (isMage ? 1.2 : 2.35) : slot === 'ammo' ? 2.2 : 0) *
      (isSolo ? 1.08 : 0.96);
    const critChanceWeight = isSolo ? 4.6 : 3.9;
    const critExtraWeight = isSolo ? 0.85 : 0.72;
    const baseDamageWeight = isSolo ? 0.5 : 0.45;
    const cooldownWeight = isSolo ? 0.28 : 0.46;
    // Secondary survivability & mobility floor: you must stay alive and move efficiently to deal DPS.
    const armorAtkWeight = isMage ? 0.45 : 0.65;
    const physAtkWeight = isSolo ? 1.3 : 0.95;
    const speedAtkWeight = (isSolo ? 0.16 : 0.11) * speedSlotFactor;

    addWeaponAtkContribution(weaponAtkWeight);
    add('magicLevel', ml * mlWeight);
    addSkillContribution(skillWeight);
    add('critChancePct', itemCritChance * critChanceWeight);
    add('critExtraDmgPct', itemCritExtra * critExtraWeight);
    add('perfectShot', perfectShot * 0.14);
    add('imbueSlots', imbueSlots * imbueWeight * imbueViability);
    add('armor', armor * armorAtkWeight);
    add('resist_Physical', physRes * physAtkWeight);
    add('speed', speed * speedAtkWeight);

    const augScore =
      parsedAugments.critChancePct * 0.45 * critChanceWeight +
      parsedAugments.critExtraDmgPct * 0.45 * critExtraWeight +
      parsedAugments.baseDamagePct * baseDamageWeight +
      Math.min(25, parsedAugments.attackCooldownSec) * cooldownWeight;
    add('augments', augScore);
  } else {
    // focus === 'healing' -> Cura & Sustain
    const mlHealWeight =
      vocation === 'ed'
        ? 9.2
        : vocation === 'ms'
          ? 7.6
          : vocation === 'em'
            ? 6.8
            : vocation === 'rp'
              ? 6.2
              : 3.4;
    const dmgToLeechSkillWeight =
      vocation === 'ek' || vocation === 'rp' || vocation === 'em' ? 2.1 : 0;
    const weaponLeechAtkWeight =
      slot === 'weapon' && !isMage ? 0.95 : slot === 'ammo' ? 0.8 : 0;
    const speedHealWeight = (isSolo ? 0.08 : 0.06) * speedSlotFactor;

    add('lifeLeechPct', itemLifeLeech * 3.8);
    add('manaLeechPct', itemManaLeech * 3.6);
    add('imbueSlots', imbueSlots * imbueWeight * imbueViability);
    add('magicLevel', ml * mlHealWeight);
    add('critChancePct', itemCritChance * 1.4);
    add('critExtraDmgPct', itemCritExtra * 0.28);
    addSkillContribution(dmgToLeechSkillWeight);
    addWeaponAtkContribution(weaponLeechAtkWeight);
    add('armor', armor * 0.6);
    add('resist_Physical', physRes * 0.75);
    add('speed', speed * speedHealWeight);

    const augScore =
      parsedAugments.lifeLeechPct * 0.55 * 3.8 +
      parsedAugments.manaLeechPct * 0.55 * 3.6 +
      parsedAugments.baseHealingPct * 0.95 +
      Math.min(40, parsedAugments.healingCooldownSec) * 0.55 +
      parsedAugments.critChancePct * 0.45 * 1.4 +
      parsedAugments.critExtraDmgPct * 0.45 * 0.28;
    add('augments', augScore);
  }

  // Soft boost for quiver volume on RP when quiver-only
  if (slot === 'shield' && item.category === 'quiver' && (item.volume ?? 0) > 0) {
    add('volume', (item.volume ?? 0) * 0.3);
  }

  let raw = 0;
  for (const val of Object.values(byRowKey)) {
    raw += val;
  }

  // Strictly positive baseline floor so maturity ratios never divide by 0
  const baseFloor = 2;
  const total = Math.max(baseFloor, Number((raw + baseFloor).toFixed(2)));
  return { baseFloor, total, byRowKey, imbueViability, parsedAugments };
}

export function scoreEquipmentItemForContext(
  slot: EquipmentSlotId,
  item: EquipmentItem,
  params: {
    vocation: VocationId;
    focus: UpgradeFocus;
    playstyle: PlaystyleMode;
    knightWeaponClass: KnightMeleeClass;
  },
): { score: number; parsedAugments: ParsedAugmentBonuses } {
  const breakdown = getEquipmentScoreBreakdown(slot, item, params);
  return { score: breakdown.total, parsedAugments: breakdown.parsedAugments };
}

export function inferKnightWeaponClass(
  loadout: CharacterEquipmentLoadout,
): KnightMeleeClass | null {
  const weaponId = loadout.slots.weapon?.itemId;
  if (!weaponId) return null;
  const item = getEquipmentItem('weapon', weaponId);
  if (!item) return null;
  if (item.category === 'sword' || item.category === 'axe' || item.category === 'club') {
    return item.category;
  }
  return null;
}

export function inferPaladinWeaponClass(
  loadout: CharacterEquipmentLoadout,
): PaladinWeaponClass | null {
  const weaponId = loadout.slots.weapon?.itemId;
  if (!weaponId) return null;
  const item = getEquipmentItem('weapon', weaponId);
  if (!item) return null;
  if (item.category === 'bow' || item.category === 'crossbow') {
    return item.category;
  }
  return null;
}

export function getAllowedWeaponCategoriesForVocation(
  vocation: VocationId,
  knightWeaponClass: KnightMeleeClass,
  paladinWeaponClass: PaladinWeaponClass,
): ReadonlyArray<EquipmentItem['category']> {
  switch (vocation) {
    case 'ek':
      return [knightWeaponClass];
    case 'rp':
      return [paladinWeaponClass];
    case 'ed':
      return ['rod'];
    case 'ms':
      return ['wand'];
    case 'em':
      return ['fist'];
  }
}

export function getAllowedOffhandCategoriesForVocation(
  vocation: VocationId,
): ReadonlyArray<EquipmentItem['category']> {
  switch (vocation) {
    case 'ms':
    case 'ed':
      return ['spellbook'];
    case 'rp':
      return ['quiver'];
    case 'ek':
    case 'em':
      return ['shield'];
  }
}

const TIMED_CHARGED_NAME_RE = /\((?:overcharged|heavily charged|charged)\)/i;
const INTERNAL_UNOBTAINABLE_NAME_RE = /\((?:equipped|unequipped)\)/i;

export function isPermanentNonConsumableItem(item: EquipmentItem): boolean {
  if (typeof item.durationSeconds === 'number' && item.durationSeconds > 0) {
    return false;
  }
  if (typeof item.charges === 'number' && item.charges > 0) {
    return false;
  }
  if (typeof item.defaultCostGp === 'number' && item.defaultCostGp > 0) {
    return false;
  }
  if (TIMED_CHARGED_NAME_RE.test(item.name) || INTERNAL_UNOBTAINABLE_NAME_RE.test(item.name)) {
    return false;
  }
  if (
    item.id === 'fish_tail_equipped' ||
    item.id === 'enchanted_staff' ||
    item.id.startsWith('enchanted_werewolf_helmet_') ||
    item.category === 'throwing' ||
    item.category === 'ammo'
  ) {
    return false;
  }
  return true;
}

function isItemEligibleForUpgrade(
  slot: EquipmentSlotId,
  item: EquipmentItem,
  params: {
    vocation: VocationId;
    level: number;
    knightWeaponClass: KnightMeleeClass;
    paladinWeaponClass: PaladinWeaponClass;
    equippedWeapon: EquipmentItem | null;
    quiverOnly: boolean;
  },
): boolean {
  const {
    vocation,
    level,
    knightWeaponClass,
    paladinWeaponClass,
    equippedWeapon,
    quiverOnly,
  } = params;
  if (!isPermanentNonConsumableItem(item)) return false;
  if (!item.vocations.includes(vocation)) return false;
  if (item.levelRequired > level) return false;

  if (slot === 'weapon') {
    const allowedWeapons = getAllowedWeaponCategoriesForVocation(
      vocation,
      knightWeaponClass,
      paladinWeaponClass,
    );
    if (!item.category || !allowedWeapons.includes(item.category)) {
      return false;
    }
  }

  if (slot === 'shield') {
    const allowedOffhands = getAllowedOffhandCategoriesForVocation(vocation);
    if (!item.category || !allowedOffhands.includes(item.category)) {
      return false;
    }
    if (quiverOnly && item.category !== 'quiver') return false;
  }

  if (slot === 'ammo') {
    if (!equippedWeapon || (equippedWeapon.category !== 'bow' && equippedWeapon.category !== 'crossbow')) {
      return false;
    }
    const lower = item.name.toLowerCase();
    if (equippedWeapon.category === 'bow' && lower.includes('bolt')) return false;
    if (equippedWeapon.category === 'crossbow' && lower.includes('arrow')) return false;
  }

  return true;
}

function buildItemDeltas(
  slot: EquipmentSlotId,
  currentItem: EquipmentItem,
  candidateItem: EquipmentItem,
  vocation: VocationId,
  focus: UpgradeFocus,
  knightWeaponClass: KnightMeleeClass,
  replacedShield: EquipmentItem | null,
): StatDeltaBadge[] {
  const deltas: StatDeltaBadge[] = [];

  const pushIfNonZero = (key: string, label: string, delta: number, unit = '') => {
    const rounded = Number(delta.toFixed(1));
    if (rounded !== 0) {
      deltas.push({ key, label, delta: rounded, unit });
    }
  };

  const curAug = parseEquipmentAugments(currentItem.augments);
  const nextAug = parseEquipmentAugments(candidateItem.augments);
  const shieldAug = replacedShield
    ? parseEquipmentAugments(replacedShield.augments)
    : parseEquipmentAugments(undefined);

  if (focus === 'defense') {
    const shieldPhys = replacedShield?.resist.Physical ?? 0;
    pushIfNonZero(
      'physical',
      'Físico',
      (candidateItem.resist.Physical ?? 0) - (currentItem.resist.Physical ?? 0) - shieldPhys,
      '%',
    );

    const shieldArmor = replacedShield?.armor ?? 0;
    pushIfNonZero(
      'armor',
      'Armor',
      (candidateItem.armor || 0) - (currentItem.armor || 0) - shieldArmor,
    );

    if (slot === 'shield' && candidateItem.category !== 'quiver') {
      const curDef = (currentItem.defense ?? 0) + (currentItem.defenseMod ?? 0) * 1.4;
      const nextDef = (candidateItem.defense ?? 0) + (candidateItem.defenseMod ?? 0) * 1.4;
      pushIfNonZero('defense', 'Def', nextDef - curDef);
    } else if (slot === 'weapon') {
      const curDef =
        (currentItem.defense ?? 0) +
        (currentItem.defenseMod ?? 0) * 1.4 +
        (replacedShield
          ? (replacedShield.defense ?? 0) + (replacedShield.defenseMod ?? 0) * 1.4
          : 0);
      const nextDef = (candidateItem.defense ?? 0) + (candidateItem.defenseMod ?? 0) * 1.4;
      pushIfNonZero('defense', 'Def', nextDef - curDef);
    }

    const shieldSkillDef = replacedShield?.bonuses.shielding ?? 0;
    pushIfNonZero(
      'shielding',
      'Shielding',
      (candidateItem.bonuses.shielding ?? 0) -
        (currentItem.bonuses.shielding ?? 0) -
        shieldSkillDef,
    );

    if (slot === 'armor' || slot === 'shield') {
      const shieldImb = replacedShield?.imbueSlots ?? 0;
      pushIfNonZero(
        'imbues',
        'Imbue',
        (candidateItem.imbueSlots || 0) - (currentItem.imbueSlots || 0) - shieldImb,
      );
    }

    const shieldSpeedDef = replacedShield?.bonuses.speed ?? 0;
    pushIfNonZero(
      'speed',
      'Velocidade',
      (candidateItem.bonuses.speed ?? 0) - (currentItem.bonuses.speed ?? 0) - shieldSpeedDef,
    );
  } else if (focus === 'attack') {
    if (slot === 'weapon' || slot === 'ammo') {
      const curAtk = getWeaponEffectiveAttack(currentItem);
      const nextAtk = getWeaponEffectiveAttack(candidateItem);
      if (candidateItem.category === 'bow' || candidateItem.category === 'crossbow') {
        pushIfNonZero('atkMod', 'AtkMod', (candidateItem.atkMod ?? 0) - (currentItem.atkMod ?? 0));
      } else if (curAtk > 0 || nextAtk > 0) {
        pushIfNonZero('attack', 'Atk', nextAtk - curAtk);
      }
    }

    const shieldMl = replacedShield?.bonuses.magicLevel ?? 0;
    pushIfNonZero(
      'ml',
      'ML',
      (candidateItem.bonuses.magicLevel ?? 0) - (currentItem.bonuses.magicLevel ?? 0) - shieldMl,
    );

    const curSkill = getRelevantOffensiveSkill(currentItem, vocation, knightWeaponClass);
    const nextSkill = getRelevantOffensiveSkill(candidateItem, vocation, knightWeaponClass);
    const shieldSkill = replacedShield
      ? getRelevantOffensiveSkill(replacedShield, vocation, knightWeaponClass)
      : 0;
    const skillLabel = vocation === 'rp' ? 'Dist' : vocation === 'em' ? 'Fist' : 'Skill';
    pushIfNonZero('skill', skillLabel, nextSkill - curSkill - shieldSkill);

    const shieldCrit = replacedShield?.bonuses.critChancePct ?? 0;
    pushIfNonZero(
      'crit',
      'Crit',
      (candidateItem.bonuses.critChancePct ?? 0) -
        (currentItem.bonuses.critChancePct ?? 0) -
        shieldCrit,
      '%',
    );

    const shieldCritExtra =
      (replacedShield?.bonuses.critExtraDmgPct ?? 0) + shieldAug.critExtraDmgPct * 0.45;
    pushIfNonZero(
      'critExtra',
      'Crit Extra',
      (candidateItem.bonuses.critExtraDmgPct ?? 0) +
        nextAug.critExtraDmgPct * 0.45 -
        ((currentItem.bonuses.critExtraDmgPct ?? 0) + curAug.critExtraDmgPct * 0.45) -
        shieldCritExtra,
      '%',
    );

    pushIfNonZero(
      'augment',
      'Augment',
      nextAug.baseDamagePct - curAug.baseDamagePct - shieldAug.baseDamagePct,
      '%',
    );

    pushIfNonZero(
      'augmentCd',
      'CD Aug.',
      Math.min(25, nextAug.attackCooldownSec) -
        Math.min(25, curAug.attackCooldownSec) -
        Math.min(25, shieldAug.attackCooldownSec),
      's',
    );

    const shieldImb = replacedShield?.imbueSlots ?? 0;
    pushIfNonZero(
      'imbues',
      'Imbue',
      (candidateItem.imbueSlots || 0) - (currentItem.imbueSlots || 0) - shieldImb,
    );

    const shieldPhysAtk = replacedShield?.resist.Physical ?? 0;
    pushIfNonZero(
      'physical',
      'Físico',
      (candidateItem.resist.Physical ?? 0) - (currentItem.resist.Physical ?? 0) - shieldPhysAtk,
      '%',
    );

    const shieldArmorAtk = replacedShield?.armor ?? 0;
    pushIfNonZero(
      'armor',
      'Armor',
      (candidateItem.armor || 0) - (currentItem.armor || 0) - shieldArmorAtk,
    );

    const shieldSpeedAtk = replacedShield?.bonuses.speed ?? 0;
    pushIfNonZero(
      'speed',
      'Velocidade',
      (candidateItem.bonuses.speed ?? 0) - (currentItem.bonuses.speed ?? 0) - shieldSpeedAtk,
    );
  } else {
    // focus === 'healing'
    const curLeech =
      (currentItem.bonuses.lifeLeechPct ?? 0) + (currentItem.bonuses.manaLeechPct ?? 0);
    const nextLeech =
      (candidateItem.bonuses.lifeLeechPct ?? 0) + (candidateItem.bonuses.manaLeechPct ?? 0);
    const shieldLeech =
      (replacedShield?.bonuses.lifeLeechPct ?? 0) + (replacedShield?.bonuses.manaLeechPct ?? 0);
    pushIfNonZero('leech', 'Leech', nextLeech - curLeech - shieldLeech, '%');

    const shieldImb = replacedShield?.imbueSlots ?? 0;
    pushIfNonZero(
      'imbues',
      'Imbue',
      (candidateItem.imbueSlots || 0) - (currentItem.imbueSlots || 0) - shieldImb,
    );

    const shieldMl = replacedShield?.bonuses.magicLevel ?? 0;
    pushIfNonZero(
      'ml',
      'ML',
      (candidateItem.bonuses.magicLevel ?? 0) - (currentItem.bonuses.magicLevel ?? 0) - shieldMl,
    );

    pushIfNonZero(
      'augment',
      'Augment',
      nextAug.baseHealingPct - curAug.baseHealingPct - shieldAug.baseHealingPct,
      '%',
    );

    const curSkill = getRelevantOffensiveSkill(currentItem, vocation, knightWeaponClass);
    const nextSkill = getRelevantOffensiveSkill(candidateItem, vocation, knightWeaponClass);
    const shieldSkill = replacedShield
      ? getRelevantOffensiveSkill(replacedShield, vocation, knightWeaponClass)
      : 0;
    const skillLabel = vocation === 'rp' ? 'Dist' : vocation === 'em' ? 'Fist' : 'Skill';
    pushIfNonZero('skill', skillLabel, nextSkill - curSkill - shieldSkill);

    const shieldPhys = replacedShield?.resist.Physical ?? 0;
    pushIfNonZero(
      'physical',
      'Físico',
      (candidateItem.resist.Physical ?? 0) - (currentItem.resist.Physical ?? 0) - shieldPhys,
      '%',
    );

    const shieldArmor = replacedShield?.armor ?? 0;
    pushIfNonZero(
      'armor',
      'Armor',
      (candidateItem.armor || 0) - (currentItem.armor || 0) - shieldArmor,
    );

    const shieldSpeedHeal = replacedShield?.bonuses.speed ?? 0;
    pushIfNonZero(
      'speed',
      'Velocidade',
      (candidateItem.bonuses.speed ?? 0) - (currentItem.bonuses.speed ?? 0) - shieldSpeedHeal,
    );
  }

  const deltaDisplayWeight: Record<string, number> = {
    attack: 2.5,
    atkMod: 7.5,
    ml: 6.5,
    skill: 6.0,
    crit: 4.5,
    critExtra: 0.9,
    leech: 3.8,
    imbues: focus === 'attack' ? (slot === 'weapon' ? 11.5 : slot === 'helmet' ? 5.5 : 1.5) : focus === 'healing' ? 7.0 : 1.5,
    physical: focus === 'defense' ? 5.0 : 1.3,
    armor: focus === 'defense' ? 2.3 : 0.65,
    defense: 1.15,
    shielding: 1.5,
    augment: 0.8,
    augmentCd: 0.5,
    speed: 0.16,
  };

  return deltas
    .sort((a, b) => {
      const impactA = Math.abs(a.delta) * (deltaDisplayWeight[a.key] ?? 1);
      const impactB = Math.abs(b.delta) * (deltaDisplayWeight[b.key] ?? 1);
      return impactB - impactA;
    })
    .slice(0, 4);
}

export function recommendNextEquipmentUpgrade(
  input: UpgradeRecommendationInput,
): UpgradeRecommendationResult {
  const { loadout, vocation, focus, playstyle } = input;
  const level = Math.max(1, Math.round(input.level || 1));
  const skippedSet = new Set(input.skippedItemIds ?? []);

  const inferredKnightWeaponClass =
    vocation === 'ek' ? inferKnightWeaponClass(loadout) : null;
  const effectiveKnightWeaponClass: KnightMeleeClass =
    input.knightWeaponClass ?? inferredKnightWeaponClass ?? 'sword';

  const inferredPaladinWeaponClass =
    vocation === 'rp' ? inferPaladinWeaponClass(loadout) : null;
  const effectivePaladinWeaponClass: PaladinWeaponClass =
    input.paladinWeaponClass ?? inferredPaladinWeaponClass ?? 'bow';

  const shieldCompat = getShieldSlotCompatibility(loadout);
  const equippedWeaponId = loadout.slots.weapon?.itemId;
  const equippedWeapon = equippedWeaponId ? getEquipmentItem('weapon', equippedWeaponId) : null;
  const equippedShieldId = loadout.slots.shield?.itemId;
  const equippedShield = equippedShieldId ? getEquipmentItem('shield', equippedShieldId) : null;

  const isBowOrCrossbow = Boolean(
    equippedWeapon &&
      (equippedWeapon.category === 'bow' || equippedWeapon.category === 'crossbow'),
  );

  const emptyCombatSlots: EquipmentSlotId[] = [];
  const equippedCombatSlots: Array<{ slot: EquipmentSlotId; item: EquipmentItem }> = [];

  for (const slot of COMBAT_BASE_SLOTS) {
    if (slot === 'shield' && shieldCompat.blocked) continue;
    const equippedId = loadout.slots[slot]?.itemId;
    const item = equippedId ? getEquipmentItem(slot, equippedId) : null;
    if (!item) {
      emptyCombatSlots.push(slot);
    } else if (
      (slot === 'ring' || slot === 'amulet') &&
      !isPermanentNonConsumableItem(item)
    ) {
      // Situational timed/charged rings & amulets are not ranked as weak permanent gear
      continue;
    } else {
      equippedCombatSlots.push({ slot, item });
    }
  }

  if (isBowOrCrossbow) {
    const ammoId = loadout.slots.ammo?.itemId;
    const ammoItem = ammoId ? getEquipmentItem('ammo', ammoId) : null;
    if (!ammoItem) {
      emptyCombatSlots.push('ammo');
    }
  }

  const slotRankings: EquippedSlotAnalysis[] = [];
  let nextLevelUnlockHint: UpgradeRecommendationResult['nextLevelUnlockHint'] = null;

  const shieldBaselineScore = equippedShield
    ? scoreEquipmentItemForContext('shield', equippedShield, {
        vocation,
        focus,
        playstyle,
        knightWeaponClass: effectiveKnightWeaponClass,
      }).score
    : 0;

  for (const { slot, item: currentItem } of equippedCombatSlots) {
    const { score: currentRawScore } = scoreEquipmentItemForContext(slot, currentItem, {
      vocation,
      focus,
      playstyle,
      knightWeaponClass: effectiveKnightWeaponClass,
    });

    const catalog = EQUIPMENT_CATALOG_BY_SLOT[slot] ?? [];

    const eligibleAtLevel: Array<{
      item: EquipmentItem;
      rawScore: number;
      effectiveScore: number;
      replacedShield: EquipmentItem | null;
      parsedAugments: ParsedAugmentBonuses;
    }> = [];

    for (const cand of catalog) {
      if (skippedSet.has(cand.id)) continue;
      if (
        !isItemEligibleForUpgrade(slot, cand, {
          vocation,
          level,
          knightWeaponClass: effectiveKnightWeaponClass,
          paladinWeaponClass: effectivePaladinWeaponClass,
          equippedWeapon,
          quiverOnly: shieldCompat.quiverOnly,
        })
      ) {
        continue;
      }

      const { score: rawScore, parsedAugments } = scoreEquipmentItemForContext(slot, cand, {
        vocation,
        focus,
        playstyle,
        knightWeaponClass: effectiveKnightWeaponClass,
      });

      const replacesShield =
        slot === 'weapon' &&
        equippedShield &&
        !canEquipShieldWithWeapon(cand, equippedShield)
          ? equippedShield
          : null;

      const effectiveScore = Number(
        (replacesShield ? rawScore - shieldBaselineScore : rawScore).toFixed(2),
      );

      eligibleAtLevel.push({
        item: cand,
        rawScore,
        effectiveScore,
        replacedShield: replacesShield,
        parsedAugments,
      });
    }

    // Track nearest above-level unlock hint in case everything is capped
    for (const cand of catalog) {
      if (cand.levelRequired <= level) continue;
      if (
        !isItemEligibleForUpgrade(slot, cand, {
          vocation,
          level: 9999,
          knightWeaponClass: effectiveKnightWeaponClass,
          paladinWeaponClass: effectivePaladinWeaponClass,
          equippedWeapon,
          quiverOnly: shieldCompat.quiverOnly,
        })
      ) {
        continue;
      }
      const { score: futureRaw } = scoreEquipmentItemForContext(slot, cand, {
        vocation,
        focus,
        playstyle,
        knightWeaponClass: effectiveKnightWeaponClass,
      });
      if (futureRaw > currentRawScore * 1.05) {
        const diffLvl = cand.levelRequired - level;
        if (!nextLevelUnlockHint || diffLvl < nextLevelUnlockHint.levelsRemaining) {
          nextLevelUnlockHint = {
            slot,
            item: cand,
            levelsRemaining: diffLvl,
          };
        }
      }
    }

    const bestEntry = eligibleAtLevel.reduce<typeof eligibleAtLevel[number] | null>(
      (best, cur) => (!best || cur.effectiveScore > best.effectiveScore ? cur : best),
      null,
    );

    const bestScoreInLevel = Math.max(
      currentRawScore,
      bestEntry?.effectiveScore ?? currentRawScore,
    );

    const meaningfulThreshold = currentRawScore * 1.03;
    const upgradesAboveCurrent = eligibleAtLevel
      .filter((e) => e.item.id !== currentItem.id && e.effectiveScore > meaningfulThreshold)
      .sort((a, b) => {
        if (a.effectiveScore !== b.effectiveScore) {
          return a.effectiveScore - b.effectiveScore;
        }
        const qualityDiff =
          getSecondaryQualityScore(b.item) - getSecondaryQualityScore(a.item);
        if (qualityDiff !== 0) {
          return qualityDiff;
        }
        if (a.item.levelRequired !== b.item.levelRequired) {
          return a.item.levelRequired - b.item.levelRequired;
        }
        return b.item.upgradeClass - a.item.upgradeClass;
      });

    const atLevelCap = upgradesAboveCurrent.length === 0;
    const maturityPct = atLevelCap
      ? 100
      : Math.min(99, Math.max(1, Math.round((currentRawScore / bestScoreInLevel) * 100)));

    const toCandidate = (entry: typeof eligibleAtLevel[number]): SlotUpgradeCandidate => {
      const gainScore = Number((entry.effectiveScore - currentRawScore).toFixed(2));
      const gainPct = Number(
        ((gainScore / Math.max(1, currentRawScore)) * 100).toFixed(1),
      );
      const stepGainRatio = gainScore / Math.max(1, bestScoreInLevel);
      const relativeLift = gainScore / Math.max(8, currentRawScore);
      const stepImpact = Number(
        (stepGainRatio * 0.55 + Math.min(2.0, relativeLift) * 0.45).toFixed(4),
      );

      let consumableCostPerHourGp: number | undefined;
      if (slot === 'ring' || slot === 'amulet') {
        const c = computeConsumableSlotHourlyCost(
          slot,
          entry.item,
          loadout.slotCustomCostGp?.[slot],
        );
        if (c) consumableCostPerHourGp = c.costPerHourGp;
      }

      return {
        slot,
        item: entry.item,
        effectiveScore: entry.effectiveScore,
        rawScore: entry.rawScore,
        gainScore,
        gainPct,
        stepImpact,
        ...(entry.replacedShield ? { replacesShieldName: entry.replacedShield.name } : {}),
        ...(typeof consumableCostPerHourGp === 'number' ? { consumableCostPerHourGp } : {}),
        parsedAugments: entry.parsedAugments,
        deltas: buildItemDeltas(
          slot,
          currentItem,
          entry.item,
          vocation,
          focus,
          effectiveKnightWeaponClass,
          entry.replacedShield,
        ),
      };
    };

    const nextEntry =
      upgradesAboveCurrent.find((e) => e.effectiveScore >= currentRawScore * 1.05) ??
      upgradesAboveCurrent[0] ??
      null;
    const bestUpgradeEntry =
      upgradesAboveCurrent.length > 0
        ? upgradesAboveCurrent[upgradesAboveCurrent.length - 1]
        : null;

    slotRankings.push({
      slot,
      currentItem,
      currentScore: currentRawScore,
      bestScoreInLevel,
      maturityPct,
      nextUpgrade: nextEntry ? toCandidate(nextEntry) : null,
      bestForLevel: bestUpgradeEntry ? toCandidate(bestUpgradeEntry) : null,
      atLevelCap,
    });
  }

  slotRankings.sort((a, b) => {
    if (a.atLevelCap !== b.atLevelCap) return a.atLevelCap ? 1 : -1;
    if (a.maturityPct !== b.maturityPct) return a.maturityPct - b.maturityPct;
    const impactA = a.nextUpgrade?.stepImpact ?? 0;
    const impactB = b.nextUpgrade?.stepImpact ?? 0;
    return impactB - impactA;
  });

  const upgradableSlots = slotRankings.filter((s) => !s.atLevelCap && s.nextUpgrade);
  const anchorSlot = upgradableSlots[0] ?? slotRankings[0] ?? null;
  const secondarySlot = upgradableSlots[1] ?? null;

  let crossSlotOpportunity: CrossSlotOpportunity | null = null;

  // Bounded 1-Step Cross-Slot Check:
  // Only evaluate the immediate next upgrade of the 2nd weakest slot against the anchor slot's next upgrade.
  // Never chain recursively beyond 1 hop.
  if (
    anchorSlot &&
    !anchorSlot.atLevelCap &&
    anchorSlot.nextUpgrade &&
    secondarySlot &&
    secondarySlot.nextUpgrade
  ) {
    const anchorNext = anchorSlot.nextUpgrade;
    const secNext = secondarySlot.nextUpgrade;

    const beatsImpact = secNext.stepImpact >= anchorNext.stepImpact * 1.15;
    const beatsRawGain = secNext.gainScore >= anchorNext.gainScore * 0.9;

    if (beatsImpact && beatsRawGain) {
      const advantagePctOverAnchorNext = Math.max(
        1,
        Math.round(((secNext.stepImpact / Math.max(0.001, anchorNext.stepImpact)) - 1) * 100),
      );
      const anchorBest = anchorSlot.bestForLevel;
      const beatsAnchorBestInLevel = Boolean(
        anchorBest && secNext.stepImpact > anchorBest.stepImpact * 1.05,
      );

      crossSlotOpportunity = {
        secondarySlot: secondarySlot.slot,
        secondaryCurrentItem: secondarySlot.currentItem,
        secondaryMaturityPct: secondarySlot.maturityPct,
        candidate: secNext,
        advantagePctOverAnchorNext,
        beatsAnchorBestInLevel,
      };
    }
  }

  const allSlotsAtLevelCap =
    equippedCombatSlots.length > 0 && upgradableSlots.length === 0;

  return {
    focus,
    playstyle,
    effectiveKnightWeaponClass,
    inferredKnightWeaponClass,
    effectivePaladinWeaponClass,
    inferredPaladinWeaponClass,
    emptyCombatSlots,
    equippedCombatCount: equippedCombatSlots.length,
    allSlotsAtLevelCap,
    anchorSlot,
    secondarySlot,
    crossSlotOpportunity,
    slotRankings,
    nextLevelUnlockHint,
  };
}

export function sanitizeRecommenderPrefsMap(
  raw: string | null,
): Record<string, RecommenderPreferences> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, RecommenderPreferences> = {};
    for (const [key, val] of Object.entries(parsed)) {
      if (!val || typeof val !== 'object') continue;
      const obj = val as Partial<RecommenderPreferences>;
      const focus: UpgradeFocus =
        obj.focus === 'attack' || obj.focus === 'healing' || obj.focus === 'defense'
          ? obj.focus
          : 'defense';
      const playstyle: PlaystyleMode =
        obj.playstyle === 'party' || obj.playstyle === 'solo' ? obj.playstyle : 'solo';
      const knightWeaponClass: KnightMeleeClass =
        obj.knightWeaponClass === 'axe' ||
        obj.knightWeaponClass === 'club' ||
        obj.knightWeaponClass === 'sword'
          ? obj.knightWeaponClass
          : 'sword';
      const paladinWeaponClass: PaladinWeaponClass =
        obj.paladinWeaponClass === 'crossbow' || obj.paladinWeaponClass === 'bow'
          ? obj.paladinWeaponClass
          : 'bow';
      const skippedItemIds = Array.isArray(obj.skippedItemIds)
        ? obj.skippedItemIds.filter((id): id is string => typeof id === 'string').slice(0, 100)
        : [];
      out[key] = {
        focus,
        playstyle,
        knightWeaponClass,
        paladinWeaponClass,
        skippedItemIds,
      };
    }
    return out;
  } catch {
    return {};
  }
}
