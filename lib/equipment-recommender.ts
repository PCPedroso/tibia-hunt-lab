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
    // Base Diamond Arrow (37) / Spectral Bolt (78) + atkMod; normalized around atkMod*3 + hitMod
    return Math.max(0, 38 + (item.atkMod ?? 0) * 3.2 + (item.hitMod ?? 0) * 0.9);
  }
  if (item.category === 'rod' || item.category === 'wand') {
    const avg = getDamageRangeAvg(item.damageRange);
    return avg > 0 ? Number((avg * 0.14).toFixed(2)) : 0;
  }
  return (item.attackPhysical ?? 0) + (item.attackElement ?? 0);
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
  const { vocation, focus, playstyle, knightWeaponClass } = params;
  const parsedAugments = parseEquipmentAugments(item.augments);

  const armor = item.armor || 0;
  const defense = (item.defense ?? 0) + (item.defenseMod ?? 0) * 1.4;
  const physRes = item.resist.Physical ?? 0;

  const ml = item.bonuses.magicLevel ?? 0;
  const offSkill = getRelevantOffensiveSkill(item, vocation, knightWeaponClass);
  const shielding = item.bonuses.shielding ?? 0;
  const critChance = (item.bonuses.critChancePct ?? 0) + parsedAugments.critChancePct * 0.45;
  const critExtra = (item.bonuses.critExtraDmgPct ?? 0) + parsedAugments.critExtraDmgPct * 0.45;
  const lifeLeech = (item.bonuses.lifeLeechPct ?? 0) + parsedAugments.lifeLeechPct * 0.55;
  const manaLeech = (item.bonuses.manaLeechPct ?? 0) + parsedAugments.manaLeechPct * 0.55;
  const perfectShot = item.bonuses.perfectShot ?? 0;
  const imbueSlots = item.imbueSlots || 0;
  const upgradeClass = item.upgradeClass || 0;
  const weaponAtk =
    slot === 'weapon' || slot === 'ammo' ? getWeaponEffectiveAttack(item) : 0;

  const isMage = vocation === 'ms' || vocation === 'ed';
  const isSolo = playstyle === 'solo';

  let raw = 0;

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

    raw =
      armor * armorWeight +
      Math.max(0, defense) * shieldWeight +
      physRes * physWeight +
      shielding * shieldingWeight;
  } else if (focus === 'attack') {
    const mlBase = isMage ? 9.5 : vocation === 'em' ? 5.4 : vocation === 'rp' ? 4.6 : 1.8;
    const skillBase =
      vocation === 'ek' ? 5.0 : vocation === 'rp' ? 4.8 : vocation === 'em' ? 4.6 : 0;
    const mlWeight = mlBase * (isSolo ? 0.92 : 1.12);
    const skillWeight = skillBase * (isSolo ? 0.95 : 1.1);
    const weaponAtkWeight =
      (slot === 'weapon' ? (isMage ? 1.2 : 2.35) : slot === 'ammo' ? 2.2 : 0) *
      (isSolo ? 1.08 : 0.96);
    const imbueAtkWeight =
      (slot === 'weapon'
        ? 5.2
        : slot === 'helmet'
          ? 3.8
          : slot === 'armor'
            ? 2.2
            : 1.4) * (isSolo ? 1.15 : 0.9);
    const critChanceWeight = isSolo ? 4.6 : 3.9;
    const critExtraWeight = isSolo ? 0.85 : 0.72;
    const baseDamageWeight = isSolo ? 0.5 : 0.45;
    const cooldownWeight = isSolo ? 0.28 : 0.46;

    raw =
      weaponAtk * weaponAtkWeight +
      ml * mlWeight +
      offSkill * skillWeight +
      critChance * critChanceWeight +
      critExtra * critExtraWeight +
      perfectShot * 0.14 +
      parsedAugments.baseDamagePct * baseDamageWeight +
      Math.min(25, parsedAugments.attackCooldownSec) * cooldownWeight +
      imbueSlots * imbueAtkWeight;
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
    const leechImbueWeight =
      slot === 'weapon'
        ? 9.0
        : slot === 'armor'
          ? 8.5
          : slot === 'helmet'
            ? 7.5
            : 2.5;
    const dmgToLeechSkillWeight =
      vocation === 'ek' || vocation === 'rp' || vocation === 'em' ? 2.1 : 0;
    const weaponLeechAtkWeight =
      slot === 'weapon' && !isMage ? 0.95 : slot === 'ammo' ? 0.8 : 0;

    raw =
      lifeLeech * 3.8 +
      manaLeech * 3.6 +
      imbueSlots * leechImbueWeight +
      ml * mlHealWeight +
      parsedAugments.baseHealingPct * 0.95 +
      Math.min(40, parsedAugments.healingCooldownSec) * 0.55 +
      critChance * 1.4 +
      critExtra * 0.28 +
      offSkill * dmgToLeechSkillWeight +
      weaponAtk * weaponLeechAtkWeight +
      armor * 0.45 +
      physRes * 0.75 +
      upgradeClass * 0.8;
  }

  // Soft boost for quiver volume on RP when quiver-only
  if (slot === 'shield' && item.category === 'quiver') {
    raw += (item.volume ?? 0) * 0.3;
  }

  // Strictly positive baseline floor so maturity ratios never divide by 0
  const floorScore = Math.max(2, Number((raw + 2).toFixed(2)));
  return { score: floorScore, parsedAugments };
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
  }

  return deltas
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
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
        if (a.item.levelRequired !== b.item.levelRequired) {
          return a.item.levelRequired - b.item.levelRequired;
        }
        return a.item.upgradeClass - b.item.upgradeClass;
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
