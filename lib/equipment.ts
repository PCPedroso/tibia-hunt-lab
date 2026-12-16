import amuletsCatalogRaw from '@/data/equipment/amulets.json';
import ammoCatalogRaw from '@/data/equipment/ammo.json';
import armorsCatalogRaw from '@/data/equipment/armors.json';
import backpacksCatalogRaw from '@/data/equipment/backpacks.json';
import bootsCatalogRaw from '@/data/equipment/boots.json';
import helmetsCatalogRaw from '@/data/equipment/helmets.json';
import legsCatalogRaw from '@/data/equipment/legs.json';
import ringsCatalogRaw from '@/data/equipment/rings.json';
import shieldsCatalogRaw from '@/data/equipment/shields.json';
import weaponsCatalogRaw from '@/data/equipment/weapons.json';
import type {
  CharacterCombatStats,
  ElementalWeaponType,
  KnightWeaponMode,
  SpellElement,
  VocationId,
} from '@/lib/spells';

export type EquipmentSlotId =
  | 'amulet'
  | 'helmet'
  | 'backpack'
  | 'weapon'
  | 'armor'
  | 'shield'
  | 'ring'
  | 'legs'
  | 'ammo'
  | 'boots';

export type EquipmentElement =
  | 'Physical'
  | 'Fire'
  | 'Ice'
  | 'Energy'
  | 'Earth'
  | 'Death'
  | 'Holy'
  | 'LifeDrain'
  | 'ManaDrain';

export type WeaponCategory =
  | 'sword'
  | 'axe'
  | 'club'
  | 'fist'
  | 'bow'
  | 'crossbow'
  | 'throwing'
  | 'rod'
  | 'wand';

export type ShieldCategory = 'shield' | 'spellbook' | 'quiver';

export type EquipmentItemCategory = WeaponCategory | ShieldCategory | 'ammo' | 'trinket';

export interface EquipmentStatBonuses {
  magicLevel?: number;
  meleeSkill?: number;
  swordSkill?: number;
  axeSkill?: number;
  clubSkill?: number;
  fistSkill?: number;
  distanceSkill?: number;
  shielding?: number;
  critChancePct?: number;
  critExtraDmgPct?: number;
  manaLeechPct?: number;
  lifeLeechPct?: number;
  speed?: number;
  damageReflection?: number;
  perfectShot?: number;
}

export interface EquipmentItem {
  id: string;
  slug: string;
  name: string;
  slot: EquipmentSlotId;
  spritePath: string;
  hasSprite?: boolean;
  originalSpriteUrl?: string;
  category?: EquipmentItemCategory;
  itemId?: number;
  armor: number;
  levelRequired: number;
  vocations: VocationId[];
  imbueSlots: number;
  upgradeClass: number;
  weightOz: number;
  resist: Partial<Record<EquipmentElement, number>>;
  bonuses: EquipmentStatBonuses;
  augments?: string;
  hands?: 1 | 2;
  attackPhysical?: number;
  attackElement?: number;
  attackElementType?: Exclude<SpellElement, 'Physical'>;
  atkMod?: number;
  hitMod?: number;
  damageRange?: string;
  damageElement?: Exclude<SpellElement, 'Physical'>;
  defense?: number;
  defenseMod?: number;
  range?: number;
  volume?: number;
  durationSeconds?: number;
  charges?: number;
  defaultCostGp?: number;
  wikiMatched?: boolean;
}

export type ImbuementTier = 1 | 2 | 3;

export type ImbuementTypeId =
  | 'void'
  | 'vampirism'
  | 'strike'
  | 'epiphany'
  | 'chop'
  | 'slash'
  | 'bash'
  | 'precision'
  | 'blockade'
  | 'dragon_hide'
  | 'quara_scale'
  | 'cloud_fabric'
  | 'snake_skin'
  | 'lich_shroud'
  | 'demon_presence'
  | 'featherweight'
  | 'swiftness';

export interface ImbuementOption {
  id: ImbuementTypeId;
  name: string;
  category: 'combat' | 'skill' | 'elemental' | 'utility';
  slots: EquipmentSlotId[];
  valuesByTier: {
    1: number;
    2: number;
    3: number;
  };
  unit: string;
  statKey:
    | 'manaLeechPct'
    | 'lifeLeechPct'
    | 'critExtraDmgPct'
    | 'magicLevel'
    | 'axeSkill'
    | 'swordSkill'
    | 'clubSkill'
    | 'distanceSkill'
    | 'shielding'
    | 'resist_Fire'
    | 'resist_Ice'
    | 'resist_Energy'
    | 'resist_Earth'
    | 'resist_Death'
    | 'resist_Holy'
    | 'capBoostPct'
    | 'speed';
}

export interface EquippedImbuement {
  id: ImbuementTypeId;
  tier: ImbuementTier;
}

export interface EquippedSlotState {
  itemId: string;
  tier: number;
  imbuements: EquippedImbuement[];
}

export interface SupplementalGearBaseline {
  extraArmor: number;
  extraPhysicalPct: number;
  extraElementalPct: Partial<Record<EquipmentElement, number>>;
  extraDefenseMitigationPct: number;
  extraWeightOz: number;
}

export interface AppliedEquipmentBonuses {
  magicLevelBonus: number;
  meleeBonus: number;
  distanceBonus: number;
  critChanceBonusPct: number;
  critExtraDmgBonusPct: number;
  weaponAttackApplied?: number;
  previousWeaponAttack?: number;
  previousKnightWeaponMode?: KnightWeaponMode;
  previousKnightWeaponElement?: ElementalWeaponType;
}

export interface CharacterEquipmentLoadout {
  slots: Partial<Record<EquipmentSlotId, EquippedSlotState>>;
  baseline: SupplementalGearBaseline;
  slotCustomCostGp?: Partial<Record<'ring' | 'amulet', number>>;
  appliedBonuses?: AppliedEquipmentBonuses;
  updatedAtMs: number;
}

export interface ConsumableSlotCostItem {
  slot: 'ring' | 'amulet';
  itemName: string;
  unitKind: 'duration' | 'charges';
  costGpPerUnit: number;
  unitsPerHour: number;
  costPerHourGp: number;
}

export interface EquipmentAggregateStats {
  equippedCount: number;
  totalArmor: number;
  totalWeightOz: number;
  backpackVolume: number;
  magicLevelBonus: number;
  swordBonus: number;
  axeBonus: number;
  clubBonus: number;
  fistBonus: number;
  distanceBonus: number;
  shieldingBonus: number;
  effectiveMeleeBonusForKnight: number;
  critChanceBonusPct: number;
  critExtraDmgBonusPct: number;
  manaLeechPct: number;
  lifeLeechPct: number;
  speedBonus: number;
  capBoostPct: number;
  momentumChancePct: number;
  ruseChancePct: number;
  onslaughtChancePct: number;
  transcendenceChancePct: number;
  weaponAttackTotal: number;
  weaponElement: ElementalWeaponType | null;
  weaponMode: KnightWeaponMode;
  weaponCategory?: WeaponCategory;
  weaponHands?: 1 | 2;
  consumableHourlyCostGp: number;
  consumableBreakdown: ConsumableSlotCostItem[];
  resistPct: Record<EquipmentElement, number>;
}

export interface IncomingDamageInput {
  creatureName: string;
  creatureMaxDmg: number;
  physicalSharePct: number;
  incomingElement: Exclude<SpellElement, 'Physical'>;
  boxCount: number;
  characterLevel: number;
  vocation: VocationId;
}

export type SurvivalRiskLevel = 'safe' | 'moderate' | 'high' | 'lethal';

export interface IncomingDamageEstimate {
  characterMaxHp: number;
  rawSingleMax: number;
  armorReductionMin: number;
  armorReductionMax: number;
  armorReductionAvg: number;
  physicalResistPct: number;
  elementalResistPct: number;
  mitigatedSingleMin: number;
  mitigatedSingleAvg: number;
  mitigatedSingleMax: number;
  damageReducedPct: number;
  boxPeakDamage: number;
  boxAvgDamage: number;
  singleHitHpPct: number;
  boxPeakHpPct: number;
  riskLevel: SurvivalRiskLevel;
}

export interface EquipmentSlotDefinition {
  id: EquipmentSlotId;
  iconSrc: string;
  paperdollCol: 1 | 2 | 3;
  paperdollRow: 1 | 2 | 3 | 4;
  hasCatalog: boolean;
}

export const EQUIPMENT_SLOT_DEFINITIONS: EquipmentSlotDefinition[] = [
  { id: 'amulet', iconSrc: '/equipment/slots/amulet.png', paperdollCol: 1, paperdollRow: 1, hasCatalog: true },
  { id: 'helmet', iconSrc: '/equipment/slots/helmet.png', paperdollCol: 2, paperdollRow: 1, hasCatalog: true },
  { id: 'backpack', iconSrc: '/equipment/slots/backpack.png', paperdollCol: 3, paperdollRow: 1, hasCatalog: true },
  { id: 'weapon', iconSrc: '/equipment/slots/weapon.png', paperdollCol: 1, paperdollRow: 2, hasCatalog: true },
  { id: 'armor', iconSrc: '/equipment/slots/armor.png', paperdollCol: 2, paperdollRow: 2, hasCatalog: true },
  { id: 'shield', iconSrc: '/equipment/slots/shield.png', paperdollCol: 3, paperdollRow: 2, hasCatalog: true },
  { id: 'ring', iconSrc: '/equipment/slots/ring.png', paperdollCol: 1, paperdollRow: 3, hasCatalog: true },
  { id: 'legs', iconSrc: '/equipment/slots/legs.png', paperdollCol: 2, paperdollRow: 3, hasCatalog: true },
  { id: 'ammo', iconSrc: '/equipment/slots/ammo.png', paperdollCol: 3, paperdollRow: 3, hasCatalog: true },
  { id: 'boots', iconSrc: '/equipment/slots/boots.png', paperdollCol: 2, paperdollRow: 4, hasCatalog: true },
];

export const DEFAULT_SUPPLEMENTAL_BASELINE: SupplementalGearBaseline = {
  extraArmor: 0,
  extraPhysicalPct: 0,
  extraElementalPct: {},
  extraDefenseMitigationPct: 0,
  extraWeightOz: 0,
};

export const EQUIPMENT_ELEMENTS: EquipmentElement[] = [
  'Physical',
  'Fire',
  'Ice',
  'Energy',
  'Earth',
  'Death',
  'Holy',
  'LifeDrain',
  'ManaDrain',
];

export const FORGE_TIER_CHANCE_PCT: Record<number, number> = {
  0: 0,
  1: 2.0,
  2: 4.05,
  3: 6.2,
  4: 8.45,
  5: 10.8,
  6: 13.25,
  7: 15.8,
  8: 18.45,
  9: 21.2,
  10: 24.05,
};

export const IMBUEMENT_CATALOG: ImbuementOption[] = [
  {
    id: 'epiphany',
    name: 'Epiphany (Magic Level)',
    category: 'skill',
    slots: ['helmet', 'weapon'],
    valuesByTier: { 1: 1, 2: 2, 3: 4 },
    unit: 'ML',
    statKey: 'magicLevel',
  },
  {
    id: 'void',
    name: 'Void (Mana Leech)',
    category: 'combat',
    slots: ['helmet', 'weapon'],
    valuesByTier: { 1: 3, 2: 5, 3: 8 },
    unit: '%',
    statKey: 'manaLeechPct',
  },
  {
    id: 'chop',
    name: 'Chop (Axe Fighting)',
    category: 'skill',
    slots: ['helmet', 'weapon'],
    valuesByTier: { 1: 1, 2: 2, 3: 4 },
    unit: 'Skill',
    statKey: 'axeSkill',
  },
  {
    id: 'slash',
    name: 'Slash (Sword Fighting)',
    category: 'skill',
    slots: ['helmet', 'weapon'],
    valuesByTier: { 1: 1, 2: 2, 3: 4 },
    unit: 'Skill',
    statKey: 'swordSkill',
  },
  {
    id: 'bash',
    name: 'Bash (Club Fighting)',
    category: 'skill',
    slots: ['helmet', 'weapon'],
    valuesByTier: { 1: 1, 2: 2, 3: 4 },
    unit: 'Skill',
    statKey: 'clubSkill',
  },
  {
    id: 'precision',
    name: 'Precision (Distance)',
    category: 'skill',
    slots: ['helmet', 'weapon'],
    valuesByTier: { 1: 1, 2: 2, 3: 4 },
    unit: 'Dist',
    statKey: 'distanceSkill',
  },
  {
    id: 'blockade',
    name: 'Blockade (Shielding)',
    category: 'skill',
    slots: ['helmet', 'shield'],
    valuesByTier: { 1: 1, 2: 2, 3: 4 },
    unit: 'Shield',
    statKey: 'shielding',
  },
  {
    id: 'vampirism',
    name: 'Vampirism (Life Leech)',
    category: 'combat',
    slots: ['armor', 'weapon'],
    valuesByTier: { 1: 5, 2: 10, 3: 25 },
    unit: '%',
    statKey: 'lifeLeechPct',
  },
  {
    id: 'strike',
    name: 'Strike (Crit Extra Dmg)',
    category: 'combat',
    slots: ['weapon'],
    valuesByTier: { 1: 15, 2: 25, 3: 50 },
    unit: '%',
    statKey: 'critExtraDmgPct',
  },
  {
    id: 'dragon_hide',
    name: 'Dragon Hide (Fire)',
    category: 'elemental',
    slots: ['armor', 'shield'],
    valuesByTier: { 1: 3, 2: 8, 3: 15 },
    unit: '%',
    statKey: 'resist_Fire',
  },
  {
    id: 'quara_scale',
    name: 'Quara Scale (Ice)',
    category: 'elemental',
    slots: ['armor', 'shield'],
    valuesByTier: { 1: 3, 2: 8, 3: 15 },
    unit: '%',
    statKey: 'resist_Ice',
  },
  {
    id: 'cloud_fabric',
    name: 'Cloud Fabric (Energy)',
    category: 'elemental',
    slots: ['armor', 'shield'],
    valuesByTier: { 1: 3, 2: 8, 3: 15 },
    unit: '%',
    statKey: 'resist_Energy',
  },
  {
    id: 'snake_skin',
    name: 'Snake Skin (Earth)',
    category: 'elemental',
    slots: ['armor', 'shield'],
    valuesByTier: { 1: 3, 2: 8, 3: 15 },
    unit: '%',
    statKey: 'resist_Earth',
  },
  {
    id: 'lich_shroud',
    name: 'Lich Shroud (Death)',
    category: 'elemental',
    slots: ['armor', 'shield'],
    valuesByTier: { 1: 2, 2: 5, 3: 10 },
    unit: '%',
    statKey: 'resist_Death',
  },
  {
    id: 'demon_presence',
    name: 'Demon Presence (Holy)',
    category: 'elemental',
    slots: ['armor', 'shield'],
    valuesByTier: { 1: 3, 2: 8, 3: 15 },
    unit: '%',
    statKey: 'resist_Holy',
  },
  {
    id: 'featherweight',
    name: 'Featherweight (Cap)',
    category: 'utility',
    slots: ['backpack'],
    valuesByTier: { 1: 3, 2: 8, 3: 15 },
    unit: '%',
    statKey: 'capBoostPct',
  },
  {
    id: 'swiftness',
    name: 'Swiftness (Speed)',
    category: 'utility',
    slots: ['boots'],
    valuesByTier: { 1: 10, 2: 15, 3: 30 },
    unit: 'Spd',
    statKey: 'speed',
  },
];

export const AMULET_CATALOG: EquipmentItem[] = amuletsCatalogRaw as EquipmentItem[];
export const HELMET_CATALOG: EquipmentItem[] = helmetsCatalogRaw as EquipmentItem[];
export const BACKPACK_CATALOG: EquipmentItem[] = backpacksCatalogRaw as EquipmentItem[];
export const WEAPON_CATALOG: EquipmentItem[] = weaponsCatalogRaw as EquipmentItem[];
export const ARMOR_CATALOG: EquipmentItem[] = armorsCatalogRaw as EquipmentItem[];
export const SHIELD_CATALOG: EquipmentItem[] = shieldsCatalogRaw as EquipmentItem[];
export const RING_CATALOG: EquipmentItem[] = ringsCatalogRaw as EquipmentItem[];
export const LEGS_CATALOG: EquipmentItem[] = legsCatalogRaw as EquipmentItem[];
export const AMMO_CATALOG: EquipmentItem[] = ammoCatalogRaw as EquipmentItem[];
export const BOOTS_CATALOG: EquipmentItem[] = bootsCatalogRaw as EquipmentItem[];

export const EQUIPMENT_CATALOG_BY_SLOT: Record<EquipmentSlotId, EquipmentItem[]> = {
  amulet: AMULET_CATALOG,
  helmet: HELMET_CATALOG,
  backpack: BACKPACK_CATALOG,
  weapon: WEAPON_CATALOG,
  armor: ARMOR_CATALOG,
  shield: SHIELD_CATALOG,
  ring: RING_CATALOG,
  legs: LEGS_CATALOG,
  ammo: AMMO_CATALOG,
  boots: BOOTS_CATALOG,
};

const EQUIPMENT_BY_SLOT_AND_ID: Record<EquipmentSlotId, Map<string, EquipmentItem>> = {
  amulet: new Map(AMULET_CATALOG.map((item) => [item.id, item])),
  helmet: new Map(HELMET_CATALOG.map((item) => [item.id, item])),
  backpack: new Map(BACKPACK_CATALOG.map((item) => [item.id, item])),
  weapon: new Map(WEAPON_CATALOG.map((item) => [item.id, item])),
  armor: new Map(ARMOR_CATALOG.map((item) => [item.id, item])),
  shield: new Map(SHIELD_CATALOG.map((item) => [item.id, item])),
  ring: new Map(RING_CATALOG.map((item) => [item.id, item])),
  legs: new Map(LEGS_CATALOG.map((item) => [item.id, item])),
  ammo: new Map(AMMO_CATALOG.map((item) => [item.id, item])),
  boots: new Map(BOOTS_CATALOG.map((item) => [item.id, item])),
};

const SLOT_ICON_BY_ID: Record<EquipmentSlotId, string> = Object.fromEntries(
  EQUIPMENT_SLOT_DEFINITIONS.map((d) => [d.id, d.iconSrc]),
) as Record<EquipmentSlotId, string>;

export function getEquipmentItem(
  slot: EquipmentSlotId,
  itemId: string,
): EquipmentItem | null {
  return EQUIPMENT_BY_SLOT_AND_ID[slot].get(itemId) ?? null;
}

export function isEquipmentSpritePending(
  item: EquipmentItem | null | undefined,
): boolean {
  return Boolean(item && item.hasSprite === false);
}

export function shouldShowSpritePendingBadge(
  item: EquipmentItem | null | undefined,
  spriteStyle: 'custom' | 'tibia' = 'custom',
): boolean {
  if (!item) return false;
  if (spriteStyle === 'tibia' && item.originalSpriteUrl) {
    return false;
  }
  return item.hasSprite === false;
}

export function resolveEquipmentSpriteSrc(
  item: EquipmentItem | null | undefined,
  slot: EquipmentSlotId,
  spriteStyle: 'custom' | 'tibia' = 'custom',
): string {
  if (!item) {
    return SLOT_ICON_BY_ID[slot];
  }
  if (spriteStyle === 'tibia') {
    if (item.originalSpriteUrl) {
      return item.originalSpriteUrl;
    }
    if (item.hasSprite !== false) {
      return item.spritePath;
    }
    return SLOT_ICON_BY_ID[slot];
  }
  if (item.hasSprite !== false) {
    return item.spritePath;
  }
  if (item.originalSpriteUrl) {
    return item.originalSpriteUrl;
  }
  return SLOT_ICON_BY_ID[slot];
}

export function getSlotFallbackIconSrc(slot: EquipmentSlotId): string {
  return SLOT_ICON_BY_ID[slot];
}

export function canEquipShieldWithWeapon(
  weaponItem: EquipmentItem | null,
  shieldItem: EquipmentItem | null,
): boolean {
  if (!weaponItem || weaponItem.hands !== 2) return true;
  if (weaponItem.category === 'bow' || weaponItem.category === 'crossbow') {
    return !shieldItem || shieldItem.category === 'quiver';
  }
  return false;
}

export function getShieldSlotCompatibility(loadout: CharacterEquipmentLoadout): {
  blocked: boolean;
  quiverOnly: boolean;
  blockingWeaponName?: string;
} {
  const weaponId = loadout.slots.weapon?.itemId;
  const weapon = weaponId ? getEquipmentItem('weapon', weaponId) : null;
  if (!weapon || weapon.hands !== 2) {
    return { blocked: false, quiverOnly: false };
  }
  if (weapon.category === 'bow' || weapon.category === 'crossbow') {
    return { blocked: false, quiverOnly: true, blockingWeaponName: weapon.name };
  }
  return { blocked: true, quiverOnly: false, blockingWeaponName: weapon.name };
}

export function getAmmoCompatibilityStatus(loadout: CharacterEquipmentLoadout): {
  status: 'ok' | 'missing-ammo' | 'mismatch-bow-bolt' | 'mismatch-crossbow-arrow';
  weaponName?: string;
} {
  const weaponId = loadout.slots.weapon?.itemId;
  const weapon = weaponId ? getEquipmentItem('weapon', weaponId) : null;
  if (!weapon || (weapon.category !== 'bow' && weapon.category !== 'crossbow')) {
    return { status: 'ok' };
  }
  const ammoId = loadout.slots.ammo?.itemId;
  const ammo = ammoId ? getEquipmentItem('ammo', ammoId) : null;
  if (!ammo || ammo.category !== 'ammo') {
    return { status: 'missing-ammo', weaponName: weapon.name };
  }
  const lower = ammo.name.toLowerCase();
  if (weapon.category === 'bow' && lower.includes('bolt')) {
    return { status: 'mismatch-bow-bolt', weaponName: weapon.name };
  }
  if (weapon.category === 'crossbow' && lower.includes('arrow')) {
    return { status: 'mismatch-crossbow-arrow', weaponName: weapon.name };
  }
  return { status: 'ok', weaponName: weapon.name };
}

export function equipItemOnLoadout(
  prev: CharacterEquipmentLoadout,
  slotId: EquipmentSlotId,
  item: EquipmentItem,
): CharacterEquipmentLoadout {
  const currentWeapon = prev.slots.weapon?.itemId
    ? getEquipmentItem('weapon', prev.slots.weapon.itemId)
    : null;
  if (slotId === 'shield' && !canEquipShieldWithWeapon(currentWeapon, item)) {
    return prev;
  }

  const existing = prev.slots[slotId];
  const maxTier = getMaxForgeTierForClass(item.upgradeClass);
  const keptTier = existing ? Math.min(maxTier, existing.tier) : 0;
  const keptImbs = existing ? existing.imbuements.slice(0, item.imbueSlots) : [];

  const nextSlots: Partial<Record<EquipmentSlotId, EquippedSlotState>> = {
    ...prev.slots,
    [slotId]: {
      itemId: item.id,
      tier: keptTier,
      imbuements: keptImbs,
    },
  };

  if (slotId === 'weapon') {
    const equippedShield = nextSlots.shield?.itemId
      ? getEquipmentItem('shield', nextSlots.shield.itemId)
      : null;
    if (equippedShield && !canEquipShieldWithWeapon(item, equippedShield)) {
      delete nextSlots.shield;
    }
  }

  return {
    ...prev,
    slots: nextSlots,
  };
}

export function getMaxForgeTierForClass(upgradeClass: number): number {
  if (upgradeClass >= 4) return 10;
  if (upgradeClass === 3) return 3;
  if (upgradeClass === 2) return 2;
  if (upgradeClass === 1) return 1;
  return 0;
}

export function getImbuementsForSlot(slot: EquipmentSlotId): ImbuementOption[] {
  return IMBUEMENT_CATALOG.filter((imb) => imb.slots.includes(slot));
}

export function createEmptyEquipmentLoadout(): CharacterEquipmentLoadout {
  return {
    slots: {},
    baseline: {
      extraArmor: 0,
      extraPhysicalPct: 0,
      extraElementalPct: {},
      extraDefenseMitigationPct: 0,
      extraWeightOz: 0,
    },
    updatedAtMs: 0,
  };
}

export function computeCharacterMaxHp(level: number, vocation: VocationId): number {
  const safeLvl = Math.max(8, Math.round(level));
  const extraLevels = safeLvl - 8;
  const hpPerLevel: Record<VocationId, number> = {
    ek: 15,
    rp: 10,
    em: 10,
    ms: 5,
    ed: 5,
  };
  return 185 + extraLevels * hpPerLevel[vocation];
}

export function computeCharacterBaseCapOz(level: number, vocation: VocationId): number {
  const safeLvl = Math.max(8, Math.round(level));
  const extraLevels = safeLvl - 8;
  const capPerLevel: Record<VocationId, number> = {
    ek: 25,
    rp: 20,
    em: 20,
    ms: 10,
    ed: 10,
  };
  return 470 + extraLevels * capPerLevel[vocation];
}

export function combineMultiplicativeProtection(valuesPct: number[]): number {
  let factor = 1;
  for (const pct of valuesPct) {
    if (!Number.isFinite(pct) || pct === 0) continue;
    factor *= 1 - pct / 100;
  }
  const combined = (1 - factor) * 100;
  return Number(combined.toFixed(2));
}

const ELEMENTAL_WEAPON_TYPES: ReadonlySet<string> = new Set([
  'Fire',
  'Ice',
  'Energy',
  'Earth',
  'Death',
]);

function toElementalWeaponType(
  raw: string | undefined,
): ElementalWeaponType | null {
  if (!raw || !ELEMENTAL_WEAPON_TYPES.has(raw)) return null;
  return raw as ElementalWeaponType;
}

export function computeConsumableSlotHourlyCost(
  slot: 'ring' | 'amulet',
  item: EquipmentItem | null,
  customCostGp?: number,
): ConsumableSlotCostItem | null {
  if (!item) return null;
  const costGpPerUnit = Math.max(
    0,
    Math.round(
      typeof customCostGp === 'number' && Number.isFinite(customCostGp)
        ? customCostGp
        : item.defaultCostGp ?? 0,
    ),
  );
  if (item.durationSeconds && item.durationSeconds > 0) {
    const unitsPerHour = Number((3600 / item.durationSeconds).toFixed(2));
    return {
      slot,
      itemName: item.name,
      unitKind: 'duration',
      costGpPerUnit,
      unitsPerHour,
      costPerHourGp: Math.round(unitsPerHour * costGpPerUnit),
    };
  }
  if (item.charges && item.charges > 0) {
    // High-charge hunt necklaces (250-750 charges) typically last ~1.5-2h (~360 hits/h);
    // short emergency items (5-50 charges) estimate ~30 procs/h when tracked actively.
    const estimatedProcsPerHour = item.charges >= 200 ? 360 : 30;
    const unitsPerHour = Number((estimatedProcsPerHour / item.charges).toFixed(2));
    return {
      slot,
      itemName: item.name,
      unitKind: 'charges',
      costGpPerUnit,
      unitsPerHour,
      costPerHourGp: Math.round(unitsPerHour * costGpPerUnit),
    };
  }
  return null;
}

export function computeEquipmentAggregateStats(
  loadout: CharacterEquipmentLoadout,
): EquipmentAggregateStats {
  const resistSources: Record<EquipmentElement, number[]> = {
    Physical: [],
    Fire: [],
    Ice: [],
    Energy: [],
    Earth: [],
    Death: [],
    Holy: [],
    LifeDrain: [],
    ManaDrain: [],
  };

  let equippedCount = 0;
  let totalArmor = Math.max(0, loadout.baseline.extraArmor || 0);
  let totalWeightOz = Math.max(0, loadout.baseline.extraWeightOz || 0);
  let backpackVolume = 0;
  let magicLevelBonus = 0;
  let swordBonus = 0;
  let axeBonus = 0;
  let clubBonus = 0;
  let fistBonus = 0;
  let distanceBonus = 0;
  let shieldingBonus = 0;
  let critChanceBonusPct = 0;
  let critExtraDmgBonusPct = 0;
  let manaLeechPct = 0;
  let lifeLeechPct = 0;
  let speedBonus = 0;
  let capBoostPct = 0;
  let momentumChancePct = 0;
  let ruseChancePct = 0;
  let onslaughtChancePct = 0;
  let transcendenceChancePct = 0;

  if (loadout.baseline.extraPhysicalPct) {
    resistSources.Physical.push(loadout.baseline.extraPhysicalPct);
  }
  for (const el of EQUIPMENT_ELEMENTS) {
    const val = loadout.baseline.extraElementalPct?.[el];
    if (typeof val === 'number' && Number.isFinite(val) && val !== 0) {
      resistSources[el].push(val);
    }
  }

  const imbMap = new Map(IMBUEMENT_CATALOG.map((i) => [i.id, i]));
  let equippedWeapon: EquipmentItem | null = null;
  let equippedAmmo: EquipmentItem | null = null;
  const consumableBreakdown: ConsumableSlotCostItem[] = [];

  for (const def of EQUIPMENT_SLOT_DEFINITIONS) {
    const equipped = loadout.slots[def.id];
    if (!equipped?.itemId) continue;
    const item = getEquipmentItem(def.id, equipped.itemId);
    if (!item) continue;

    if (def.id === 'weapon') equippedWeapon = item;
    if (def.id === 'ammo') equippedAmmo = item;
    if (def.id === 'backpack') {
      backpackVolume += item.volume ?? 0;
    }
    if (def.id === 'shield' && item.category === 'quiver') {
      backpackVolume += item.volume ?? 0;
    }
    if (def.id === 'ring' || def.id === 'amulet') {
      const consumable = computeConsumableSlotHourlyCost(
        def.id,
        item,
        loadout.slotCustomCostGp?.[def.id],
      );
      if (consumable) {
        consumableBreakdown.push(consumable);
      }
    }

    equippedCount += 1;
    totalArmor += item.armor || 0;
    totalWeightOz += item.weightOz || 0;

    magicLevelBonus += item.bonuses.magicLevel ?? 0;
    swordBonus += (item.bonuses.swordSkill ?? 0) + (item.bonuses.meleeSkill ?? 0);
    axeBonus += (item.bonuses.axeSkill ?? 0) + (item.bonuses.meleeSkill ?? 0);
    clubBonus += (item.bonuses.clubSkill ?? 0) + (item.bonuses.meleeSkill ?? 0);
    fistBonus += item.bonuses.fistSkill ?? 0;
    distanceBonus += item.bonuses.distanceSkill ?? 0;
    shieldingBonus += item.bonuses.shielding ?? 0;
    critChanceBonusPct += item.bonuses.critChancePct ?? 0;
    critExtraDmgBonusPct += item.bonuses.critExtraDmgPct ?? 0;
    manaLeechPct += item.bonuses.manaLeechPct ?? 0;
    lifeLeechPct += item.bonuses.lifeLeechPct ?? 0;
    speedBonus += item.bonuses.speed ?? 0;

    for (const el of EQUIPMENT_ELEMENTS) {
      const rVal = item.resist?.[el];
      if (typeof rVal === 'number' && Number.isFinite(rVal) && rVal !== 0) {
        resistSources[el].push(rVal);
      }
    }

    const maxTier = getMaxForgeTierForClass(item.upgradeClass);
    const tier = Math.max(0, Math.min(maxTier, Math.round(equipped.tier || 0)));
    const forgeChance = FORGE_TIER_CHANCE_PCT[tier] ?? 0;
    if (forgeChance > 0) {
      if (def.id === 'helmet') momentumChancePct += forgeChance;
      if (def.id === 'armor') ruseChancePct += forgeChance;
      if (def.id === 'weapon') onslaughtChancePct += forgeChance;
      if (def.id === 'legs') transcendenceChancePct += forgeChance;
    }

    const activeImbs = (equipped.imbuements ?? []).slice(0, item.imbueSlots);
    for (const imb of activeImbs) {
      const opt = imbMap.get(imb.id);
      if (!opt) continue;
      const val = opt.valuesByTier[imb.tier];
      if (opt.statKey === 'magicLevel') magicLevelBonus += val;
      else if (opt.statKey === 'axeSkill') axeBonus += val;
      else if (opt.statKey === 'swordSkill') swordBonus += val;
      else if (opt.statKey === 'clubSkill') clubBonus += val;
      else if (opt.statKey === 'distanceSkill') distanceBonus += val;
      else if (opt.statKey === 'shielding') shieldingBonus += val;
      else if (opt.statKey === 'manaLeechPct') manaLeechPct += val;
      else if (opt.statKey === 'lifeLeechPct') lifeLeechPct += val;
      else if (opt.statKey === 'capBoostPct') capBoostPct += val;
      else if (opt.statKey === 'speed') speedBonus += val;
      else if (opt.statKey === 'critExtraDmgPct') {
        critChanceBonusPct += 10;
        critExtraDmgBonusPct += val;
      } else if (opt.statKey.startsWith('resist_')) {
        const elKey = opt.statKey.replace('resist_', '') as EquipmentElement;
        resistSources[elKey].push(val);
      }
    }
  }

  const resistPct = {} as Record<EquipmentElement, number>;
  for (const el of EQUIPMENT_ELEMENTS) {
    resistPct[el] = combineMultiplicativeProtection(resistSources[el]);
  }

  const effectiveMeleeBonusForKnight =
    equippedWeapon?.category === 'sword'
      ? swordBonus
      : equippedWeapon?.category === 'axe'
        ? axeBonus
        : equippedWeapon?.category === 'club'
          ? clubBonus
          : Math.max(swordBonus, axeBonus, clubBonus);

  let weaponAttackTotal = 0;
  let weaponElement: ElementalWeaponType | null = null;
  let weaponMode: KnightWeaponMode = 'physical';
  let weaponCategory: WeaponCategory | undefined;
  let weaponHands: 1 | 2 | undefined;

  if (equippedWeapon) {
    const cat = equippedWeapon.category;
    if (
      cat === 'sword' ||
      cat === 'axe' ||
      cat === 'club' ||
      cat === 'fist' ||
      cat === 'bow' ||
      cat === 'crossbow' ||
      cat === 'throwing' ||
      cat === 'rod' ||
      cat === 'wand'
    ) {
      weaponCategory = cat;
    }
    weaponHands = equippedWeapon.hands;

    if (cat === 'bow' || cat === 'crossbow') {
      const ammoAtk =
        equippedAmmo && equippedAmmo.category === 'ammo'
          ? (equippedAmmo.attackPhysical ?? 0) + (equippedAmmo.attackElement ?? 0)
          : 0;
      if (ammoAtk > 0) {
        weaponAttackTotal = ammoAtk + (equippedWeapon.atkMod ?? 0);
      }
    } else if (cat !== 'rod' && cat !== 'wand') {
      weaponAttackTotal =
        (equippedWeapon.attackPhysical ?? 0) + (equippedWeapon.attackElement ?? 0);
      const elem = toElementalWeaponType(equippedWeapon.attackElementType);
      if (elem && (equippedWeapon.attackElement ?? 0) > 0) {
        weaponElement = elem;
        weaponMode = 'elemental-100';
      }
    }
  }

  const consumableHourlyCostGp = consumableBreakdown.reduce(
    (sum, item) => sum + item.costPerHourGp,
    0,
  );

  return {
    equippedCount,
    totalArmor,
    totalWeightOz: Number(totalWeightOz.toFixed(2)),
    backpackVolume,
    magicLevelBonus,
    swordBonus,
    axeBonus,
    clubBonus,
    fistBonus,
    distanceBonus,
    shieldingBonus,
    effectiveMeleeBonusForKnight,
    critChanceBonusPct,
    critExtraDmgBonusPct,
    manaLeechPct,
    lifeLeechPct,
    speedBonus,
    capBoostPct,
    momentumChancePct: Number(momentumChancePct.toFixed(2)),
    ruseChancePct: Number(ruseChancePct.toFixed(2)),
    onslaughtChancePct: Number(onslaughtChancePct.toFixed(2)),
    transcendenceChancePct: Number(transcendenceChancePct.toFixed(2)),
    weaponAttackTotal,
    weaponElement,
    weaponMode,
    ...(weaponCategory ? { weaponCategory } : {}),
    ...(weaponHands ? { weaponHands } : {}),
    consumableHourlyCostGp,
    consumableBreakdown,
    resistPct,
  };
}

export function computeArmorMitigationRange(totalArmor: number): {
  min: number;
  max: number;
  avg: number;
} {
  const safeArmor = Math.max(0, Math.round(totalArmor));
  if (safeArmor <= 0) return { min: 0, max: 0, avg: 0 };
  const min = Math.floor(safeArmor * 0.475);
  const max = Math.max(min, Math.floor(safeArmor * 0.95) - 1);
  return {
    min,
    max,
    avg: Number(((min + max) / 2).toFixed(1)),
  };
}

export function estimateCreatureIncomingDamage(
  aggregate: EquipmentAggregateStats,
  baseline: SupplementalGearBaseline,
  input: IncomingDamageInput,
): IncomingDamageEstimate {
  const characterMaxHp = computeCharacterMaxHp(input.characterLevel, input.vocation);
  const rawSingleMax = Math.max(0, Math.round(input.creatureMaxDmg));
  const physShare = Math.min(1, Math.max(0, input.physicalSharePct / 100));
  const elemShare = 1 - physShare;

  const defenseMitFactor =
    1 - Math.min(40, Math.max(0, baseline.extraDefenseMitigationPct || 0)) / 100;
  const armorRange = computeArmorMitigationRange(aggregate.totalArmor);
  const physicalResistPct = aggregate.resistPct.Physical ?? 0;
  const elementalResistPct = aggregate.resistPct[input.incomingElement] ?? 0;

  const rawPhysPart = rawSingleMax * physShare * defenseMitFactor;
  const rawElemPart = rawSingleMax * elemShare;

  // Armor applies before or against physical hit, then physical % resistance
  const physAfterBestArmor = Math.max(0, rawPhysPart - armorRange.max);
  const physAfterAvgArmor = Math.max(0, rawPhysPart - armorRange.avg);
  const physAfterMinArmor = Math.max(0, rawPhysPart - armorRange.min);

  const physMult = Math.max(0, 1 - physicalResistPct / 100);
  const elemMult = Math.max(0, 1 - elementalResistPct / 100);

  const elemAfterResist = rawElemPart * elemMult;

  const mitigatedSingleMin = Math.round(physAfterBestArmor * physMult + elemAfterResist);
  const mitigatedSingleAvg = Math.round(physAfterAvgArmor * physMult + elemAfterResist);
  const mitigatedSingleMax = Math.round(physAfterMinArmor * physMult + elemAfterResist);

  const damageReducedPct =
    rawSingleMax > 0
      ? Number((((rawSingleMax - mitigatedSingleAvg) / rawSingleMax) * 100).toFixed(1))
      : 0;

  const safeBox = Math.min(8, Math.max(1, Math.round(input.boxCount)));
  // In an 8-box, all adjacent creatures can strike on the same 2s turn;
  // full peak is N * max single-hit, while realistic sustained average uses ~68% overlap
  const boxPeakDamage = Math.round(mitigatedSingleMax * safeBox);
  const boxAvgDamage = Math.round(mitigatedSingleAvg * safeBox * 0.68);

  const singleHitHpPct =
    characterMaxHp > 0
      ? Number(((mitigatedSingleMax / characterMaxHp) * 100).toFixed(1))
      : 0;
  const boxPeakHpPct =
    characterMaxHp > 0
      ? Number(((boxPeakDamage / characterMaxHp) * 100).toFixed(1))
      : 0;

  let riskLevel: SurvivalRiskLevel = 'safe';
  if (boxPeakHpPct >= 100 || singleHitHpPct >= 65) {
    riskLevel = 'lethal';
  } else if (boxPeakHpPct >= 75 || singleHitHpPct >= 45) {
    riskLevel = 'high';
  } else if (boxPeakHpPct >= 45 || singleHitHpPct >= 25) {
    riskLevel = 'moderate';
  }

  return {
    characterMaxHp,
    rawSingleMax,
    armorReductionMin: armorRange.min,
    armorReductionMax: armorRange.max,
    armorReductionAvg: armorRange.avg,
    physicalResistPct,
    elementalResistPct,
    mitigatedSingleMin,
    mitigatedSingleAvg,
    mitigatedSingleMax,
    damageReducedPct,
    boxPeakDamage,
    boxAvgDamage,
    singleHitHpPct,
    boxPeakHpPct,
    riskLevel,
  };
}

/**
 * Computes how much offensive stats a loadout contributes relative to a bare character,
 * and produces updated CharacterCombatStats by adding gear bonuses safely on top of
 * user-specified base stats.
 */
export function applyEquipmentBonusesToCombatStats(
  baseCombatStats: CharacterCombatStats,
  aggregate: EquipmentAggregateStats,
): CharacterCombatStats {
  const next = { ...baseCombatStats };

  if (aggregate.magicLevelBonus !== 0) {
    next.magicLevel = Math.max(0, Math.round(baseCombatStats.magicLevel + aggregate.magicLevelBonus));
  }
  if (baseCombatStats.vocation === 'ek' && aggregate.effectiveMeleeBonusForKnight !== 0) {
    next.meleeSkill = Math.max(
      10,
      Math.round(baseCombatStats.meleeSkill + aggregate.effectiveMeleeBonusForKnight),
    );
  } else if (baseCombatStats.vocation === 'em' && aggregate.fistBonus !== 0) {
    next.meleeSkill = Math.max(10, Math.round(baseCombatStats.meleeSkill + aggregate.fistBonus));
  }
  if (baseCombatStats.vocation === 'rp' && aggregate.distanceBonus !== 0) {
    next.distanceSkill = Math.max(
      10,
      Math.round(baseCombatStats.distanceSkill + aggregate.distanceBonus),
    );
  }
  if (aggregate.critChanceBonusPct > 0) {
    next.critChancePct = Math.min(
      100,
      Math.max(0, Number((baseCombatStats.critChancePct + aggregate.critChanceBonusPct).toFixed(1))),
    );
  }
  if (aggregate.critExtraDmgBonusPct > 0) {
    next.critExtraDmgPct = Math.max(
      0,
      Number((baseCombatStats.critExtraDmgPct + aggregate.critExtraDmgBonusPct).toFixed(1)),
    );
  }
  if (aggregate.weaponAttackTotal > 0) {
    next.weaponAttack = aggregate.weaponAttackTotal;
    if (baseCombatStats.vocation === 'ek' || baseCombatStats.vocation === 'em') {
      next.knightWeaponMode = aggregate.weaponMode;
      if (aggregate.weaponElement) {
        next.knightWeaponElement = aggregate.weaponElement;
      }
    }
  }

  return next;
}

export function buildAppliedEquipmentBonuses(
  vocation: VocationId,
  aggregate: EquipmentAggregateStats,
  previousStatsSnapshot?: Pick<
    CharacterCombatStats,
    'weaponAttack' | 'knightWeaponMode' | 'knightWeaponElement'
  >,
): AppliedEquipmentBonuses {
  return {
    magicLevelBonus: aggregate.magicLevelBonus,
    meleeBonus:
      vocation === 'ek'
        ? aggregate.effectiveMeleeBonusForKnight
        : vocation === 'em'
          ? aggregate.fistBonus
          : 0,
    distanceBonus: vocation === 'rp' ? aggregate.distanceBonus : 0,
    critChanceBonusPct: aggregate.critChanceBonusPct,
    critExtraDmgBonusPct: aggregate.critExtraDmgBonusPct,
    ...(aggregate.weaponAttackTotal > 0
      ? {
          weaponAttackApplied: aggregate.weaponAttackTotal,
          ...(previousStatsSnapshot
            ? {
                previousWeaponAttack: previousStatsSnapshot.weaponAttack,
                previousKnightWeaponMode: previousStatsSnapshot.knightWeaponMode,
                previousKnightWeaponElement: previousStatsSnapshot.knightWeaponElement,
              }
            : {}),
        }
      : {}),
  };
}

export function reconcileEquipmentBonusesOnCombatStats(
  currentCombatStats: CharacterCombatStats,
  aggregate: EquipmentAggregateStats,
  previousApplied?: AppliedEquipmentBonuses,
): {
  nextCombatStats: CharacterCombatStats;
  appliedBonuses: AppliedEquipmentBonuses;
} {
  const prev = previousApplied ?? {
    magicLevelBonus: 0,
    meleeBonus: 0,
    distanceBonus: 0,
    critChanceBonusPct: 0,
    critExtraDmgBonusPct: 0,
  };

  const baselineWeaponSnap = {
    weaponAttack:
      prev.weaponAttackApplied && prev.previousWeaponAttack !== undefined
        ? prev.previousWeaponAttack
        : currentCombatStats.weaponAttack,
    knightWeaponMode:
      prev.weaponAttackApplied && prev.previousKnightWeaponMode !== undefined
        ? prev.previousKnightWeaponMode
        : currentCombatStats.knightWeaponMode,
    knightWeaponElement:
      prev.weaponAttackApplied && prev.previousKnightWeaponElement !== undefined
        ? prev.previousKnightWeaponElement
        : currentCombatStats.knightWeaponElement,
  };

  const strippedBase: CharacterCombatStats = {
    ...currentCombatStats,
    magicLevel: Math.max(0, Math.round(currentCombatStats.magicLevel - prev.magicLevelBonus)),
    meleeSkill: Math.max(10, Math.round(currentCombatStats.meleeSkill - prev.meleeBonus)),
    distanceSkill: Math.max(10, Math.round(currentCombatStats.distanceSkill - prev.distanceBonus)),
    critChancePct: Math.max(
      0,
      Number((currentCombatStats.critChancePct - prev.critChanceBonusPct).toFixed(1)),
    ),
    critExtraDmgPct: Math.max(
      0,
      Number((currentCombatStats.critExtraDmgPct - prev.critExtraDmgBonusPct).toFixed(1)),
    ),
    weaponAttack: baselineWeaponSnap.weaponAttack,
    knightWeaponMode: baselineWeaponSnap.knightWeaponMode,
    knightWeaponElement: baselineWeaponSnap.knightWeaponElement,
  };

  const nextCombatStats = applyEquipmentBonusesToCombatStats(strippedBase, aggregate);
  const appliedBonuses = buildAppliedEquipmentBonuses(
    currentCombatStats.vocation,
    aggregate,
    baselineWeaponSnap,
  );
  return { nextCombatStats, appliedBonuses };
}

export interface CreatureDefensePreset {
  id: string;
  name: string;
  maxDmg: number;
  physicalSharePct: number;
  incomingElement: Exclude<SpellElement, 'Physical'>;
}

export const CREATURE_DEFENSE_PRESETS: CreatureDefensePreset[] = [
  {
    id: 'flimsy_lost_soul',
    name: 'Flimsy Lost Soul',
    maxDmg: 1050,
    physicalSharePct: 42,
    incomingElement: 'Death',
  },
  {
    id: 'true_dawnfire_asura',
    name: 'True Dawnfire Asura',
    maxDmg: 1350,
    physicalSharePct: 38,
    incomingElement: 'Fire',
  },
  {
    id: 'girtablilu_warrior',
    name: 'Girtablilu Warrior',
    maxDmg: 950,
    physicalSharePct: 60,
    incomingElement: 'Earth',
  },
  {
    id: 'guzzlemaw',
    name: 'Guzzlemaw',
    maxDmg: 1450,
    physicalSharePct: 72,
    incomingElement: 'Death',
  },
  {
    id: 'cobra_vizier',
    name: 'Cobra Vizier',
    maxDmg: 1200,
    physicalSharePct: 45,
    incomingElement: 'Earth',
  },
  {
    id: 'rotten_golem',
    name: 'Rotten Golem',
    maxDmg: 1950,
    physicalSharePct: 50,
    incomingElement: 'Earth',
  },
];

/**
 * Pure parser for TibiaWiki `{{Infobox Object ...}}` wikitext.
 * Used both for building static catalogs and unit testing item extraction.
 */
export function parseObjectInfoboxWikitext(
  name: string,
  slug: string,
  slot: EquipmentSlotId,
  wikitext: string,
): EquipmentItem {
  const extract = (fieldName: string): string => {
    const re = new RegExp(`\\|\\s*${fieldName}\\s*=\\s*([^\\n|}]*)`, 'i');
    const m = wikitext.match(re);
    if (!m) return '';
    return m[1]
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/\[\[(?:[^|\]]+\|)?([^\]]+)\]\]/g, '$1')
      .trim();
  };

  const num = (raw: string, fallback = 0): number => {
    if (!raw || raw === '--' || raw === '?' || raw.toLowerCase() === 'unknown') {
      return fallback;
    }
    const m = raw.replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
    return m ? Number.parseFloat(m[0]) : fallback;
  };

  const resist: Partial<Record<EquipmentElement, number>> = {};
  const resistRaw = extract('resist');
  if (resistRaw) {
    for (const part of resistRaw.split(',')) {
      const m = part.match(
        /(physical|fire|ice|energy|earth|death|holy|lifedrain|manadrain)\s*([+-]?\d+(?:\.\d+)?)\s*%?/i,
      );
      if (!m) continue;
      const keyMap: Record<string, EquipmentElement> = {
        physical: 'Physical',
        fire: 'Fire',
        ice: 'Ice',
        energy: 'Energy',
        earth: 'Earth',
        death: 'Death',
        holy: 'Holy',
        lifedrain: 'LifeDrain',
        manadrain: 'ManaDrain',
      };
      const el = keyMap[m[1].toLowerCase()];
      const val = Number.parseFloat(m[2]);
      if (el && Number.isFinite(val) && val !== 0) {
        resist[el] = val;
      }
    }
  }

  const bonuses: EquipmentStatBonuses = {};
  const attribRaw = extract('attrib');
  if (attribRaw) {
    for (const seg of attribRaw.split(',').map((s) => s.trim())) {
      let m: RegExpMatchArray | null = null;
      if ((m = seg.match(/^magic level\s*([+-]\d+)/i))) {
        bonuses.magicLevel = (bonuses.magicLevel ?? 0) + Number.parseInt(m[1], 10);
      } else if ((m = seg.match(/distance fighting\s*([+-]\d+)/i))) {
        bonuses.distanceSkill = (bonuses.distanceSkill ?? 0) + Number.parseInt(m[1], 10);
      } else if ((m = seg.match(/sword fighting\s*([+-]\d+)/i))) {
        bonuses.swordSkill = (bonuses.swordSkill ?? 0) + Number.parseInt(m[1], 10);
      } else if ((m = seg.match(/axe fighting\s*([+-]\d+)/i))) {
        bonuses.axeSkill = (bonuses.axeSkill ?? 0) + Number.parseInt(m[1], 10);
      } else if ((m = seg.match(/club fighting\s*([+-]\d+)/i))) {
        bonuses.clubSkill = (bonuses.clubSkill ?? 0) + Number.parseInt(m[1], 10);
      } else if ((m = seg.match(/fist fighting\s*([+-]\d+)/i))) {
        bonuses.fistSkill = (bonuses.fistSkill ?? 0) + Number.parseInt(m[1], 10);
      } else if ((m = seg.match(/shielding\s*([+-]\d+)/i))) {
        bonuses.shielding = (bonuses.shielding ?? 0) + Number.parseInt(m[1], 10);
      } else if ((m = seg.match(/(\d+)\s*damage reflection/i))) {
        bonuses.damageReflection = Number.parseInt(m[1], 10);
      } else if ((m = seg.match(/^speed\s*([+-]\d+)/i))) {
        bonuses.speed = Number.parseInt(m[1], 10);
      } else if ((m = seg.match(/mana leech(?:\s+amount)?\s*([+-]\d+(?:\.\d+)?)%/i))) {
        bonuses.manaLeechPct = (bonuses.manaLeechPct ?? 0) + Number.parseFloat(m[1]);
      } else if ((m = seg.match(/life leech(?:\s+amount)?\s*([+-]\d+(?:\.\d+)?)%/i))) {
        bonuses.lifeLeechPct = (bonuses.lifeLeechPct ?? 0) + Number.parseFloat(m[1]);
      } else if ((m = seg.match(/critical hit chance\s*([+-]\d+(?:\.\d+)?)%/i))) {
        bonuses.critChancePct = (bonuses.critChancePct ?? 0) + Number.parseFloat(m[1]);
      } else if ((m = seg.match(/critical extra damage\s*([+-]\d+(?:\.\d+)?)%/i))) {
        bonuses.critExtraDmgPct = (bonuses.critExtraDmgPct ?? 0) + Number.parseFloat(m[1]);
      }
    }
  }

  const critCh = num(extract('crithit_ch'), 0);
  const critDmg = num(extract('critextra_dmg'), 0);
  const manaLeech = num(extract('manaleech_am'), 0);
  const hpLeech = num(extract('hpleech_am'), 0);
  if (critCh > 0 && !bonuses.critChancePct) bonuses.critChancePct = critCh;
  if (critDmg > 0 && !bonuses.critExtraDmgPct) bonuses.critExtraDmgPct = critDmg;
  if (manaLeech > 0 && !bonuses.manaLeechPct) bonuses.manaLeechPct = manaLeech;
  if (hpLeech > 0 && !bonuses.lifeLeechPct) bonuses.lifeLeechPct = hpLeech;

  const vocRaw = extract('vocrequired').toLowerCase();
  const vocs: VocationId[] = [];
  if (vocRaw.includes('sorcerer')) vocs.push('ms');
  if (vocRaw.includes('druid')) vocs.push('ed');
  if (vocRaw.includes('knight')) vocs.push('ek');
  if (vocRaw.includes('paladin')) vocs.push('rp');
  if (vocRaw.includes('monk')) vocs.push('em');

  const itemId = Math.round(num(extract('itemid'), 0));
  const augmentsRaw = extract('augments');
  const attackPhysical = Math.max(0, Math.round(num(extract('attack'), 0)));
  const defense = Math.max(0, Math.round(num(extract('defense'), 0)));
  const volume = Math.max(0, Math.round(num(extract('volume'), 0)));
  const charges = Math.max(0, Math.round(num(extract('charges'), 0)));

  return {
    id: slug,
    slug,
    name,
    slot,
    spritePath: `/equipment/${slot}s/${slug}.png`,
    ...(itemId > 0 ? { itemId } : {}),
    armor: Math.max(0, Math.round(num(extract('armor'), 0))),
    levelRequired: Math.max(0, Math.round(num(extract('levelrequired'), 0))),
    vocations: vocs.length > 0 ? vocs : ['ms', 'ed', 'ek', 'rp', 'em'],
    imbueSlots: Math.max(0, Math.min(3, Math.round(num(extract('imbueslots'), 0)))),
    upgradeClass: Math.max(0, Math.min(4, Math.round(num(extract('upgradeclass'), 0)))),
    weightOz: Math.max(0, Number(num(extract('weight'), 0).toFixed(2))),
    resist,
    bonuses,
    ...(attackPhysical > 0 ? { attackPhysical } : {}),
    ...(defense > 0 ? { defense } : {}),
    ...(volume > 0 ? { volume } : {}),
    ...(charges > 0 ? { charges } : {}),
    ...(augmentsRaw ? { augments: augmentsRaw } : {}),
    wikiMatched: Boolean(wikitext && /Infobox[_ ]Object/i.test(wikitext)),
  };
}

export const EQUIPMENT_LOADOUTS_STORAGE_KEY = 'thl-equipment-loadouts-v1';
export const EQUIPMENT_LOADOUTS_STORAGE_EVENT = 'thl-equipment-loadouts-storage';

export function sanitizeEquipmentLoadout(
  raw: unknown,
): CharacterEquipmentLoadout {
  const empty = createEmptyEquipmentLoadout();
  if (!raw || typeof raw !== 'object') return empty;
  const obj = raw as Partial<CharacterEquipmentLoadout>;

  const cleanSlots: Partial<Record<EquipmentSlotId, EquippedSlotState>> = {};
  if (obj.slots && typeof obj.slots === 'object') {
    for (const def of EQUIPMENT_SLOT_DEFINITIONS) {
      const slotRaw = obj.slots[def.id];
      if (!slotRaw || typeof slotRaw !== 'object' || typeof slotRaw.itemId !== 'string') {
        continue;
      }
      const item = getEquipmentItem(def.id, slotRaw.itemId);
      if (!item) continue;
      const maxTier = getMaxForgeTierForClass(item.upgradeClass);
      const tier = Math.max(0, Math.min(maxTier, Math.round(Number(slotRaw.tier) || 0)));
      const allowedImbs = new Set(getImbuementsForSlot(def.id).map((i) => i.id));
      const cleanImbs: EquippedImbuement[] = Array.isArray(slotRaw.imbuements)
        ? slotRaw.imbuements
            .filter(
              (imb): imb is EquippedImbuement =>
                Boolean(
                  imb &&
                    typeof imb === 'object' &&
                    allowedImbs.has(imb.id) &&
                    (imb.tier === 1 || imb.tier === 2 || imb.tier === 3),
                ),
            )
            .slice(0, item.imbueSlots)
        : [];
      cleanSlots[def.id] = {
        itemId: item.id,
        tier,
        imbuements: cleanImbs,
      };
    }
  }

  if (cleanSlots.weapon && cleanSlots.shield) {
    const w = getEquipmentItem('weapon', cleanSlots.weapon.itemId);
    const s = getEquipmentItem('shield', cleanSlots.shield.itemId);
    if (!canEquipShieldWithWeapon(w, s)) {
      delete cleanSlots.shield;
    }
  }

  const baseRaw = (obj.baseline ?? {}) as Partial<SupplementalGearBaseline>;
  const cleanElemental: Partial<Record<EquipmentElement, number>> = {};
  if (baseRaw.extraElementalPct && typeof baseRaw.extraElementalPct === 'object') {
    for (const el of EQUIPMENT_ELEMENTS) {
      const v = baseRaw.extraElementalPct[el];
      if (typeof v === 'number' && Number.isFinite(v)) {
        cleanElemental[el] = Math.max(-50, Math.min(95, v));
      }
    }
  }

  const rawCustomCosts = obj.slotCustomCostGp as Partial<Record<'ring' | 'amulet', unknown>> | undefined;
  const cleanCustomCosts: Partial<Record<'ring' | 'amulet', number>> = {};
  if (rawCustomCosts && typeof rawCustomCosts === 'object') {
    for (const slotKey of ['ring', 'amulet'] as const) {
      const val = rawCustomCosts[slotKey];
      if (typeof val === 'number' && Number.isFinite(val)) {
        cleanCustomCosts[slotKey] = Math.max(0, Math.min(50_000_000, Math.round(val)));
      }
    }
  }

  const rawApplied = obj.appliedBonuses as Partial<AppliedEquipmentBonuses> | undefined;
  const cleanApplied: AppliedEquipmentBonuses | undefined =
    rawApplied && typeof rawApplied === 'object'
      ? {
          magicLevelBonus: Math.round(Number(rawApplied.magicLevelBonus) || 0),
          meleeBonus: Math.round(Number(rawApplied.meleeBonus) || 0),
          distanceBonus: Math.round(Number(rawApplied.distanceBonus) || 0),
          critChanceBonusPct: Number((Number(rawApplied.critChanceBonusPct) || 0).toFixed(1)),
          critExtraDmgBonusPct: Number((Number(rawApplied.critExtraDmgBonusPct) || 0).toFixed(1)),
          ...(typeof rawApplied.weaponAttackApplied === 'number'
            ? { weaponAttackApplied: Math.max(0, Math.round(rawApplied.weaponAttackApplied)) }
            : {}),
          ...(typeof rawApplied.previousWeaponAttack === 'number'
            ? { previousWeaponAttack: Math.max(0, Math.round(rawApplied.previousWeaponAttack)) }
            : {}),
          ...(rawApplied.previousKnightWeaponMode === 'physical' ||
          rawApplied.previousKnightWeaponMode === 'elemental-100' ||
          rawApplied.previousKnightWeaponMode === 'imbuement-50'
            ? { previousKnightWeaponMode: rawApplied.previousKnightWeaponMode }
            : {}),
          ...(typeof rawApplied.previousKnightWeaponElement === 'string' &&
          ELEMENTAL_WEAPON_TYPES.has(rawApplied.previousKnightWeaponElement)
            ? { previousKnightWeaponElement: rawApplied.previousKnightWeaponElement }
            : {}),
        }
      : undefined;

  return {
    slots: cleanSlots,
    baseline: {
      extraArmor: Math.max(0, Math.min(120, Math.round(Number(baseRaw.extraArmor) || 0))),
      extraPhysicalPct: Math.max(0, Math.min(90, Number(baseRaw.extraPhysicalPct) || 0)),
      extraElementalPct: cleanElemental,
      extraDefenseMitigationPct: Math.max(
        0,
        Math.min(40, Number(baseRaw.extraDefenseMitigationPct) || 0),
      ),
      extraWeightOz: Math.max(0, Math.min(500, Number(baseRaw.extraWeightOz) || 0)),
    },
    ...(Object.keys(cleanCustomCosts).length > 0 ? { slotCustomCostGp: cleanCustomCosts } : {}),
    ...(cleanApplied ? { appliedBonuses: cleanApplied } : {}),
    updatedAtMs: typeof obj.updatedAtMs === 'number' ? obj.updatedAtMs : Date.now(),
  };
}

export function parseEquipmentLoadoutsMap(
  raw: string | null,
): Record<string, CharacterEquipmentLoadout> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const clean: Record<string, CharacterEquipmentLoadout> = {};
    for (const [key, val] of Object.entries(parsed)) {
      if (typeof key === 'string' && key.trim()) {
        clean[key] = sanitizeEquipmentLoadout(val);
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function getEquipmentLoadoutForSlot(
  map: Record<string, CharacterEquipmentLoadout>,
  slotId: string,
): CharacterEquipmentLoadout {
  return map[slotId] ?? createEmptyEquipmentLoadout();
}
