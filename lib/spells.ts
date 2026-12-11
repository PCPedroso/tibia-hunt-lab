export type VocationId = 'ms' | 'ed' | 'ek' | 'rp';

export type SpellScalingType = 'magic' | 'skill' | 'distance';

export type SpellElement =
  | 'Fire'
  | 'Energy'
  | 'Ice'
  | 'Earth'
  | 'Death'
  | 'Holy'
  | 'Physical';

export type SpellTargetType = 'Alvo único' | 'Área (AoE)' | 'Wave / Beam' | 'Ultimate (UE)';

export interface SpellDefinition {
  id: string;
  vocation: VocationId;
  name: string;
  incantation: string;
  minLevel: number;
  manaCost: number;
  cooldownSec: number;
  element: SpellElement;
  targetType: SpellTargetType;
  isAoE: boolean;
  scaling: SpellScalingType;
  // Magic formula: (level / 5) + (ml * coef) + flat
  minMlCoef?: number;
  minFlat?: number;
  maxMlCoef?: number;
  maxFlat?: number;
  // Knight melee skill formula: ((skill * attack) * coef) + (level / 5) + flat
  minSkillCoef?: number;
  minSkillFlat?: number;
  maxSkillCoef?: number;
  maxSkillFlat?: number;
  // Paladin distance spell formula (no weapon attack multiplier): (distance * coef) + (level / 5) + flat
  minDistCoef?: number;
  minDistFlat?: number;
  maxDistCoef?: number;
  maxDistFlat?: number;
  basePower?: number;
  sourceUrl?: string;
  runeType?: RunePriceKey;
  notes?: string;
}

export type RunePriceKey = 'gfb' | 'avalanche' | 'stoneShower' | 'sd';

export interface RunePrices {
  gfb: number;
  avalanche: number;
  stoneShower: number;
  sd: number;
}

export interface ElementSensitivities {
  Physical: number;
  Earth: number;
  Fire: number;
  Death: number;
  Energy: number;
  Holy: number;
  Ice: number;
  Healing: number;
}

export type KnightWeaponMode = 'physical' | 'elemental-100' | 'imbuement-50';
export type ElementalWeaponType = 'Fire' | 'Ice' | 'Energy' | 'Earth' | 'Death';

export interface CharacterCombatStats {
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
  elementSensitivities: ElementSensitivities;
  monsterMitigationPct: number; // e.g., 0 or 8%
  serverMultiplierPct: number; // 100 = standard Tibia/Canary
  aoeTargets: number;
  referenceManaPotionId: string;
  runePrices: RunePrices;
}

export interface ComputedSpellDamage {
  spell: SpellDefinition;
  effectiveElementLabel: string;
  elementSensitivityPct: number;
  rawMin: number;
  rawMax: number;
  rawAvg: number;
  finalMin: number;
  finalMax: number;
  finalAvg: number;
  expectedWithCrit: number;
  totalAoeAvg: number;
  dpsSingle: number;
  dpsTotal: number;
  damagePerMana: number;
  manaCostGp: number;
  runeCostGp: number;
  totalCastCostGp: number;
  gpPer1kDamage: number;
}

export const VOCATION_META: Record<
  VocationId,
  {
    label: string;
    short: string;
    primaryMetrics: string;
    defaultRotation: string[];
  }
> = {
  ms: {
    label: 'Master Sorcerer',
    short: 'MS',
    primaryMetrics: 'Level · Magic Level · Crítico · Elemento',
    defaultRotation: ['ms-vis-hur', 'ms-gran-flam-hur', 'ms-gfb'],
  },
  ed: {
    label: 'Elder Druid',
    short: 'ED',
    primaryMetrics: 'Level · Magic Level · Crítico · Elemento',
    defaultRotation: ['ed-gran-frigo-hur', 'ed-tera-hur', 'ed-avalanche'],
  },
  ek: {
    label: 'Elite Knight',
    short: 'EK',
    primaryMetrics: 'Level · Melee Skill · Ataque da Arma · Crítico',
    defaultRotation: ['ek-exori-gran', 'ek-exori', 'ek-exori-mas'],
  },
  rp: {
    label: 'Royal Paladin',
    short: 'RP',
    primaryMetrics: 'Level · Magic Level (San / Dir San) · Distance Fighting (Con / Dir Moe)',
    defaultRotation: ['rp-mas-san', 'rp-avalanche', 'rp-exori-san'],
  },
};

export const NEUTRAL_ELEMENT_SENSITIVITIES: ElementSensitivities = {
  Physical: 100,
  Earth: 100,
  Fire: 100,
  Death: 100,
  Energy: 100,
  Holy: 100,
  Ice: 100,
  Healing: 100,
};

export const EXAMPLE_CREATURE_SENSITIVITIES: ElementSensitivities = {
  Physical: 120,
  Earth: 80,
  Fire: 110,
  Death: 100,
  Energy: 100,
  Holy: 100,
  Ice: 120,
  Healing: 100,
};

export const DEFAULT_RUNE_PRICES: RunePrices = {
  gfb: 64,
  avalanche: 64,
  stoneShower: 41,
  sd: 162,
};

export const DEFAULT_COMBAT_STATS: CharacterCombatStats = {
  vocation: 'ms',
  level: 250,
  magicLevel: 95,
  meleeSkill: 105,
  distanceSkill: 110,
  weaponAttack: 54,
  knightWeaponMode: 'physical',
  knightWeaponElement: 'Ice',
  critChancePct: 10,
  critExtraDmgPct: 50,
  wheelBonusPct: 0,
  elementSensitivities: { ...EXAMPLE_CREATURE_SENSITIVITIES },
  monsterMitigationPct: 0,
  serverMultiplierPct: 100,
  aoeTargets: 8,
  referenceManaPotionId: 'mana-potion',
  runePrices: { ...DEFAULT_RUNE_PRICES },
};

export const SPELL_CATALOG: SpellDefinition[] = [
  // ================= MASTER SORCERER =================
  {
    id: 'ms-strike',
    vocation: 'ms',
    name: 'Elemental Strike',
    incantation: 'Exori Flam / Vis / Mort',
    minLevel: 14,
    manaCost: 20,
    cooldownSec: 2,
    element: 'Fire',
    targetType: 'Alvo único',
    isAoE: false,
    scaling: 'magic',
    basePower: 45,
    sourceUrl: 'https://www.tibiawiki.com.br/wiki/Flame_Strike',
    minMlCoef: 1.4,
    minFlat: 8,
    maxMlCoef: 2.2,
    maxFlat: 14,
  },
  {
    id: 'ms-flam-hur',
    vocation: 'ms',
    name: 'Fire Wave',
    incantation: 'Exevo Flam Hur',
    minLevel: 18,
    manaCost: 25,
    cooldownSec: 4,
    element: 'Fire',
    targetType: 'Wave / Beam',
    isAoE: true,
    scaling: 'magic',
    basePower: 40,
    sourceUrl: 'https://www.tibiawiki.com.br/wiki/Fire_Wave',
    minMlCoef: 1.2,
    minFlat: 7,
    maxMlCoef: 2.0,
    maxFlat: 13,
  },
  {
    id: 'ms-gran-flam-hur',
    vocation: 'ms',
    name: 'Great Fire Wave',
    incantation: 'Exevo Gran Flam Hur',
    minLevel: 38,
    manaCost: 120,
    cooldownSec: 4,
    element: 'Fire',
    targetType: 'Wave / Beam',
    isAoE: true,
    scaling: 'magic',
    basePower: 100,
    sourceUrl: 'https://www.tibiawiki.com.br/wiki/Great_Fire_Wave',
    minMlCoef: 3.1,
    minFlat: 19,
    maxMlCoef: 4.9,
    maxFlat: 31,
  },
  {
    id: 'ms-vis-hur',
    vocation: 'ms',
    name: 'Energy Wave',
    incantation: 'Exevo Vis Hur',
    minLevel: 38,
    manaCost: 170,
    cooldownSec: 8,
    element: 'Energy',
    targetType: 'Wave / Beam',
    isAoE: true,
    scaling: 'magic',
    basePower: 150,
    sourceUrl: 'https://www.tibiawiki.com.br/wiki/Energy_Wave',
    minMlCoef: 4.5,
    minFlat: 25,
    maxMlCoef: 7.5,
    maxFlat: 50,
  },
  {
    id: 'ms-max-mort',
    vocation: 'ms',
    name: 'Great Death Beam',
    incantation: 'Exevo Max Mort',
    minLevel: 300,
    manaCost: 140,
    cooldownSec: 10,
    element: 'Death',
    targetType: 'Wave / Beam',
    isAoE: true,
    scaling: 'magic',
    basePower: 155,
    sourceUrl: 'https://www.tibiawiki.com.br/wiki/Great_Death_Beam',
    minMlCoef: 4.6,
    minFlat: 26,
    maxMlCoef: 7.8,
    maxFlat: 51,
  },
  {
    id: 'ms-mas-vis',
    vocation: 'ms',
    name: 'Rage of the Skies',
    incantation: 'Exevo Gran Mas Vis',
    minLevel: 55,
    manaCost: 600,
    cooldownSec: 40,
    element: 'Energy',
    targetType: 'Ultimate (UE)',
    isAoE: true,
    scaling: 'magic',
    basePower: 200,
    sourceUrl: 'https://www.tibiawiki.com.br/wiki/Rage_of_the_Skies',
    minMlCoef: 5.0,
    minFlat: 38,
    maxMlCoef: 11.0,
    maxFlat: 62,
  },
  {
    id: 'ms-mas-flam',
    vocation: 'ms',
    name: "Hell's Core",
    incantation: 'Exevo Gran Mas Flam',
    minLevel: 60,
    manaCost: 1100,
    cooldownSec: 40,
    element: 'Fire',
    targetType: 'Ultimate (UE)',
    isAoE: true,
    scaling: 'magic',
    basePower: 250,
    sourceUrl: "https://www.tibiawiki.com.br/wiki/Hell's_Core",
    minMlCoef: 6.5,
    minFlat: 45,
    maxMlCoef: 13.5,
    maxFlat: 80,
  },
  {
    id: 'ms-gfb',
    vocation: 'ms',
    name: 'Great Fireball Rune',
    incantation: 'Great Fireball (GFB)',
    minLevel: 30,
    manaCost: 0,
    cooldownSec: 2,
    element: 'Fire',
    targetType: 'Área (AoE)',
    isAoE: true,
    scaling: 'magic',
    basePower: 50,
    sourceUrl: 'https://www.tibiawiki.com.br/wiki/Great_Fireball_Rune',
    minMlCoef: 1.2,
    minFlat: 7,
    maxMlCoef: 2.8,
    maxFlat: 17,
    runeType: 'gfb',
  },
  {
    id: 'ms-avalanche',
    vocation: 'ms',
    name: 'Avalanche Rune',
    incantation: 'Avalanche (Ava)',
    minLevel: 30,
    manaCost: 0,
    cooldownSec: 2,
    element: 'Ice',
    targetType: 'Área (AoE)',
    isAoE: true,
    scaling: 'magic',
    basePower: 50,
    sourceUrl: 'https://www.tibiawiki.com.br/wiki/Avalanche_Rune',
    minMlCoef: 1.2,
    minFlat: 7,
    maxMlCoef: 2.8,
    maxFlat: 17,
    runeType: 'avalanche',
  },
  {
    id: 'ms-sd',
    vocation: 'ms',
    name: 'Sudden Death Rune',
    incantation: 'Adori Gran Mort (SD)',
    minLevel: 45,
    manaCost: 0,
    cooldownSec: 2,
    element: 'Death',
    targetType: 'Alvo único',
    isAoE: false,
    scaling: 'magic',
    sourceUrl: 'https://www.tibiawiki.com.br/wiki/Sudden_Death_Rune',
    minMlCoef: 4.3,
    minFlat: 32,
    maxMlCoef: 7.3,
    maxFlat: 48,
    runeType: 'sd',
  },

  // ================= ELDER DRUID =================
  {
    id: 'ed-strike',
    vocation: 'ed',
    name: 'Ice / Terra Strike',
    incantation: 'Exori Frigo / Tera',
    minLevel: 14,
    manaCost: 20,
    cooldownSec: 2,
    element: 'Ice',
    targetType: 'Alvo único',
    isAoE: false,
    scaling: 'magic',
    basePower: 45,
    sourceUrl: 'https://www.tibiawiki.com.br/wiki/Ice_Strike',
    minMlCoef: 1.4,
    minFlat: 8,
    maxMlCoef: 2.2,
    maxFlat: 14,
  },
  {
    id: 'ed-frigo-hur',
    vocation: 'ed',
    name: 'Ice Wave',
    incantation: 'Exevo Frigo Hur',
    minLevel: 18,
    manaCost: 25,
    cooldownSec: 4,
    element: 'Ice',
    targetType: 'Wave / Beam',
    isAoE: true,
    scaling: 'magic',
    basePower: 35,
    sourceUrl: 'https://www.tibiawiki.com.br/wiki/Ice_Wave',
    minMlCoef: 1.0,
    minFlat: 6,
    maxMlCoef: 1.8,
    maxFlat: 12,
  },
  {
    id: 'ed-tera-hur',
    vocation: 'ed',
    name: 'Terra Wave',
    incantation: 'Exevo Tera Hur',
    minLevel: 38,
    manaCost: 170,
    cooldownSec: 4,
    element: 'Earth',
    targetType: 'Wave / Beam',
    isAoE: true,
    scaling: 'magic',
    basePower: 120,
    sourceUrl: 'https://www.tibiawiki.com.br/wiki/Terra_Wave',
    minMlCoef: 3.3,
    minFlat: 20,
    maxMlCoef: 6.3,
    maxFlat: 40,
  },
  {
    id: 'ed-gran-frigo-hur',
    vocation: 'ed',
    name: 'Strong Ice Wave',
    incantation: 'Exevo Gran Frigo Hur',
    minLevel: 40,
    manaCost: 170,
    cooldownSec: 8,
    element: 'Ice',
    targetType: 'Wave / Beam',
    isAoE: true,
    scaling: 'magic',
    basePower: 150,
    sourceUrl: 'https://www.tibiawiki.com.br/wiki/Strong_Ice_Wave',
    minMlCoef: 4.5,
    minFlat: 25,
    maxMlCoef: 7.5,
    maxFlat: 50,
  },
  {
    id: 'ed-mas-tera',
    vocation: 'ed',
    name: 'Wrath of Nature',
    incantation: 'Exevo Gran Mas Tera',
    minLevel: 55,
    manaCost: 700,
    cooldownSec: 40,
    element: 'Earth',
    targetType: 'Ultimate (UE)',
    isAoE: true,
    scaling: 'magic',
    basePower: 175,
    sourceUrl: 'https://www.tibiawiki.com.br/wiki/Wrath_of_Nature',
    minMlCoef: 4.7,
    minFlat: 30,
    maxMlCoef: 9.3,
    maxFlat: 58,
  },
  {
    id: 'ed-mas-frigo',
    vocation: 'ed',
    name: 'Eternal Winter',
    incantation: 'Exevo Gran Mas Frigo',
    minLevel: 60,
    manaCost: 1050,
    cooldownSec: 40,
    element: 'Ice',
    targetType: 'Ultimate (UE)',
    isAoE: true,
    scaling: 'magic',
    basePower: 200,
    sourceUrl: 'https://www.tibiawiki.com.br/wiki/Eternal_Winter',
    minMlCoef: 5.2,
    minFlat: 36,
    maxMlCoef: 10.8,
    maxFlat: 64,
  },
  {
    id: 'ed-avalanche',
    vocation: 'ed',
    name: 'Avalanche Rune',
    incantation: 'Avalanche (Ava)',
    minLevel: 30,
    manaCost: 0,
    cooldownSec: 2,
    element: 'Ice',
    targetType: 'Área (AoE)',
    isAoE: true,
    scaling: 'magic',
    basePower: 50,
    sourceUrl: 'https://www.tibiawiki.com.br/wiki/Avalanche_Rune',
    minMlCoef: 1.2,
    minFlat: 7,
    maxMlCoef: 2.8,
    maxFlat: 17,
    runeType: 'avalanche',
  },
  {
    id: 'ed-gfb',
    vocation: 'ed',
    name: 'Great Fireball Rune',
    incantation: 'Great Fireball (GFB)',
    minLevel: 30,
    manaCost: 0,
    cooldownSec: 2,
    element: 'Fire',
    targetType: 'Área (AoE)',
    isAoE: true,
    scaling: 'magic',
    basePower: 50,
    sourceUrl: 'https://www.tibiawiki.com.br/wiki/Great_Fireball_Rune',
    minMlCoef: 1.2,
    minFlat: 7,
    maxMlCoef: 2.8,
    maxFlat: 17,
    runeType: 'gfb',
  },
  {
    id: 'ed-stone-shower',
    vocation: 'ed',
    name: 'Stone Shower Rune',
    incantation: 'Stone Shower',
    minLevel: 28,
    manaCost: 0,
    cooldownSec: 2,
    element: 'Earth',
    targetType: 'Área (AoE)',
    isAoE: true,
    scaling: 'magic',
    basePower: 50,
    sourceUrl: 'https://www.tibiawiki.com.br/wiki/Stone_Shower_Rune',
    minMlCoef: 1.1,
    minFlat: 7,
    maxMlCoef: 2.7,
    maxFlat: 17,
    runeType: 'stoneShower',
  },
  {
    id: 'ed-sd',
    vocation: 'ed',
    name: 'Sudden Death Rune',
    incantation: 'Adori Gran Mort (SD)',
    minLevel: 45,
    manaCost: 0,
    cooldownSec: 2,
    element: 'Death',
    targetType: 'Alvo único',
    isAoE: false,
    scaling: 'magic',
    sourceUrl: 'https://www.tibiawiki.com.br/wiki/Sudden_Death_Rune',
    minMlCoef: 4.3,
    minFlat: 32,
    maxMlCoef: 7.3,
    maxFlat: 48,
    runeType: 'sd',
  },

  // ================= ELITE KNIGHT =================
  {
    id: 'ek-exori-ico',
    vocation: 'ek',
    name: 'Brutal Strike',
    incantation: 'Exori Ico',
    minLevel: 16,
    manaCost: 30,
    cooldownSec: 6,
    element: 'Physical',
    targetType: 'Alvo único',
    isAoE: false,
    scaling: 'skill',
    basePower: 39,
    sourceUrl: 'https://www.tibiawiki.com.br/wiki/Brutal_Strike',
    minSkillCoef: 0.045,
    minSkillFlat: 10,
    maxSkillCoef: 0.075,
    maxSkillFlat: 20,
  },
  {
    id: 'ek-exori-hur',
    vocation: 'ek',
    name: 'Whirlwind Throw',
    incantation: 'Exori Hur',
    minLevel: 28,
    manaCost: 40,
    cooldownSec: 6,
    element: 'Physical',
    targetType: 'Alvo único',
    isAoE: false,
    scaling: 'skill',
    basePower: 32,
    sourceUrl: 'https://www.tibiawiki.com.br/wiki/Whirlwind_Throw',
    minSkillCoef: 0.038,
    minSkillFlat: 8,
    maxSkillCoef: 0.068,
    maxSkillFlat: 18,
  },
  {
    id: 'ek-exori',
    vocation: 'ek',
    name: 'Berserk',
    incantation: 'Exori',
    minLevel: 35,
    manaCost: 115,
    cooldownSec: 4,
    element: 'Physical',
    targetType: 'Área (AoE)',
    isAoE: true,
    scaling: 'skill',
    basePower: 44,
    sourceUrl: 'https://www.tibiawiki.com.br/wiki/Berserk',
    minSkillCoef: 0.055,
    minSkillFlat: 15,
    maxSkillCoef: 0.095,
    maxSkillFlat: 30,
  },
  {
    id: 'ek-exori-min',
    vocation: 'ek',
    name: 'Front Sweep',
    incantation: 'Exori Min',
    minLevel: 70,
    manaCost: 200,
    cooldownSec: 6,
    element: 'Physical',
    targetType: 'Wave / Beam',
    isAoE: true,
    scaling: 'skill',
    basePower: 80,
    sourceUrl: 'https://www.tibiawiki.com.br/wiki/Front_Sweep',
    minSkillCoef: 0.068,
    minSkillFlat: 20,
    maxSkillCoef: 0.115,
    maxSkillFlat: 40,
  },
  {
    id: 'ek-exori-gran',
    vocation: 'ek',
    name: 'Fierce Berserk',
    incantation: 'Exori Gran',
    minLevel: 90,
    manaCost: 340,
    cooldownSec: 6,
    element: 'Physical',
    targetType: 'Área (AoE)',
    isAoE: true,
    scaling: 'skill',
    basePower: 92,
    sourceUrl: 'https://www.tibiawiki.com.br/wiki/Fierce_Berserk',
    minSkillCoef: 0.085,
    minSkillFlat: 25,
    maxSkillCoef: 0.148,
    maxSkillFlat: 50,
  },
  {
    id: 'ek-exori-mas',
    vocation: 'ek',
    name: 'Groundshaker',
    incantation: 'Exori Mas',
    minLevel: 33,
    manaCost: 160,
    cooldownSec: 8,
    element: 'Physical',
    targetType: 'Área (AoE)',
    isAoE: true,
    scaling: 'skill',
    basePower: 32,
    sourceUrl: 'https://www.tibiawiki.com.br/wiki/Groundshaker',
    minSkillCoef: 0.045,
    minSkillFlat: 12,
    maxSkillCoef: 0.082,
    maxSkillFlat: 25,
  },
  {
    id: 'ek-exori-gran-ico',
    vocation: 'ek',
    name: 'Annihilation',
    incantation: 'Exori Gran Ico',
    minLevel: 110,
    manaCost: 300,
    cooldownSec: 30,
    element: 'Physical',
    targetType: 'Alvo único',
    isAoE: false,
    scaling: 'skill',
    basePower: 125,
    sourceUrl: 'https://www.tibiawiki.com.br/wiki/Annihilation',
    minSkillCoef: 0.125,
    minSkillFlat: 40,
    maxSkillCoef: 0.21,
    maxSkillFlat: 70,
  },

  // ================= ROYAL PALADIN =================
  {
    id: 'rp-exori-san',
    vocation: 'rp',
    name: 'Divine Missile',
    incantation: 'Exori San',
    minLevel: 40,
    manaCost: 20,
    cooldownSec: 2,
    element: 'Holy',
    targetType: 'Alvo único',
    isAoE: false,
    scaling: 'magic',
    basePower: 60,
    sourceUrl: 'https://www.tibiawiki.com.br/wiki/Divine_Missile',
    minMlCoef: 1.8,
    minFlat: 10,
    maxMlCoef: 3.0,
    maxFlat: 18,
  },
  {
    id: 'rp-mas-san',
    vocation: 'rp',
    name: 'Divine Caldera',
    incantation: 'Exevo Mas San',
    minLevel: 50,
    manaCost: 160,
    cooldownSec: 4,
    element: 'Holy',
    targetType: 'Área (AoE)',
    isAoE: true,
    scaling: 'magic',
    basePower: 150,
    sourceUrl: 'https://www.tibiawiki.com.br/wiki/Divine_Caldera',
    minMlCoef: 4.5,
    minFlat: 25,
    maxMlCoef: 7.5,
    maxFlat: 50,
  },
  {
    id: 'rp-dir-san',
    vocation: 'rp',
    name: 'Divine Barrage',
    incantation: 'Exori Dir San',
    minLevel: 70,
    manaCost: 175,
    cooldownSec: 4,
    element: 'Holy',
    targetType: 'Área (AoE)',
    isAoE: true,
    scaling: 'magic',
    basePower: 130,
    sourceUrl: 'https://www.tibiawiki.com.br/wiki/Divine_Barrage',
    minMlCoef: 3.9,
    minFlat: 22,
    maxMlCoef: 6.5,
    maxFlat: 43,
    notes: 'Proficiência: Moonsilver Bow, Stellar Moonsilver Bow',
  },
  {
    id: 'rp-dir-moe',
    vocation: 'rp',
    name: 'Ethereal Barrage',
    incantation: 'Exori Dir Moe',
    minLevel: 60,
    manaCost: 135,
    cooldownSec: 4,
    element: 'Physical',
    targetType: 'Área (AoE)',
    isAoE: true,
    scaling: 'distance',
    basePower: 40,
    sourceUrl: 'https://www.tibiawiki.com.br/wiki/Ethereal_Barrage',
    minDistCoef: 0.65,
    minDistFlat: 15,
    maxDistCoef: 1.25,
    maxDistFlat: 30,
    notes: 'Proficiência: Moonsilver Bow, Stellar Moonsilver Bow',
  },
  {
    id: 'rp-exori-con',
    vocation: 'rp',
    name: 'Ethereal Spear',
    incantation: 'Exori Con',
    minLevel: 23,
    manaCost: 25,
    cooldownSec: 2,
    element: 'Physical',
    targetType: 'Alvo único',
    isAoE: false,
    scaling: 'distance',
    basePower: 25,
    sourceUrl: 'https://www.tibiawiki.com.br/wiki/Ethereal_Spear',
    minDistCoef: 0.333,
    minDistFlat: 8,
    maxDistCoef: 0.72,
    maxDistFlat: 17,
    notes: 'Escala com Distance Fighting + Level',
  },
  {
    id: 'rp-exori-gran-con',
    vocation: 'rp',
    name: 'Strong Ethereal Spear',
    incantation: 'Exori Gran Con',
    minLevel: 90,
    manaCost: 55,
    cooldownSec: 8,
    element: 'Physical',
    targetType: 'Alvo único',
    isAoE: false,
    scaling: 'distance',
    basePower: 38,
    sourceUrl: 'https://www.tibiawiki.com.br/wiki/Strong_Ethereal_Spear',
    minDistCoef: 0.61,
    minDistFlat: 14,
    maxDistCoef: 1.18,
    maxDistFlat: 28,
    notes: 'Alvo único · Escala com Distance Fighting + Level',
  },
  {
    id: 'rp-avalanche',
    vocation: 'rp',
    name: 'Avalanche Rune',
    incantation: 'Avalanche (Ava)',
    minLevel: 30,
    manaCost: 0,
    cooldownSec: 2,
    element: 'Ice',
    targetType: 'Área (AoE)',
    isAoE: true,
    scaling: 'magic',
    basePower: 50,
    sourceUrl: 'https://www.tibiawiki.com.br/wiki/Avalanche_Rune',
    minMlCoef: 1.2,
    minFlat: 7,
    maxMlCoef: 2.8,
    maxFlat: 17,
    runeType: 'avalanche',
  },
  {
    id: 'rp-gfb',
    vocation: 'rp',
    name: 'Great Fireball Rune',
    incantation: 'Great Fireball (GFB)',
    minLevel: 30,
    manaCost: 0,
    cooldownSec: 2,
    element: 'Fire',
    targetType: 'Área (AoE)',
    isAoE: true,
    scaling: 'magic',
    basePower: 50,
    sourceUrl: 'https://www.tibiawiki.com.br/wiki/Great_Fireball_Rune',
    minMlCoef: 1.2,
    minFlat: 7,
    maxMlCoef: 2.8,
    maxFlat: 17,
    runeType: 'gfb',
  },
];

export function computeLevelContribution(level: number): number {
  if (level <= 0) return 0;
  // Post-Oct 2022 Tibia diminishing level scaling brackets
  const b1 = Math.min(level, 500) / 5;
  const b2 = Math.max(0, Math.min(level, 1100) - 500) / 6;
  const b3 = Math.max(0, Math.min(level, 1800) - 1100) / 7;
  const b4 = Math.max(0, Math.min(level, 2600) - 1800) / 8;
  const b5 = Math.max(0, Math.min(level, 3500) - 2600) / 9;
  const b6 = Math.max(0, level - 3500) / 10;
  return b1 + b2 + b3 + b4 + b5 + b6;
}

export function computeSpellDamage(
  spell: SpellDefinition,
  stats: CharacterCombatStats,
  costPerManaGp: number,
): ComputedSpellDamage {
  const levelTerm = computeLevelContribution(stats.level);

  let rawMin = 0;
  let rawMax = 0;

  if (spell.scaling === 'magic') {
    rawMin = levelTerm + stats.magicLevel * (spell.minMlCoef ?? 0) + (spell.minFlat ?? 0);
    rawMax = levelTerm + stats.magicLevel * (spell.maxMlCoef ?? 0) + (spell.maxFlat ?? 0);
  } else if (spell.scaling === 'distance') {
    rawMin =
      levelTerm +
      stats.distanceSkill * (spell.minDistCoef ?? 0) +
      (spell.minDistFlat ?? 0);
    rawMax =
      levelTerm +
      stats.distanceSkill * (spell.maxDistCoef ?? 0) +
      (spell.maxDistFlat ?? 0);
  } else {
    const activeSkill =
      spell.vocation === 'rp' ? stats.distanceSkill : stats.meleeSkill;
    const skillAttack = activeSkill * stats.weaponAttack;
    rawMin =
      skillAttack * (spell.minSkillCoef ?? 0) +
      levelTerm +
      (spell.minSkillFlat ?? 0);
    rawMax =
      skillAttack * (spell.maxSkillCoef ?? 0) +
      levelTerm +
      (spell.maxSkillFlat ?? 0);
  }

  const rawAvg = (rawMin + rawMax) / 2;

  let elementSensitivityPct =
    stats.elementSensitivities[spell.element] ?? 100;
  let effectiveElementLabel: string = spell.element;

  if (spell.vocation === 'ek' && spell.element === 'Physical') {
    if (stats.knightWeaponMode === 'elemental-100') {
      elementSensitivityPct =
        stats.elementSensitivities[stats.knightWeaponElement] ?? 100;
      effectiveElementLabel = stats.knightWeaponElement;
    } else if (stats.knightWeaponMode === 'imbuement-50') {
      const phys = stats.elementSensitivities.Physical ?? 100;
      const elem =
        stats.elementSensitivities[stats.knightWeaponElement] ?? 100;
      elementSensitivityPct = phys * 0.5 + elem * 0.5;
      effectiveElementLabel = `50% Phys / 50% ${stats.knightWeaponElement}`;
    }
  }

  const wheelMultiplier = 1 + stats.wheelBonusPct / 100;
  const weaknessMultiplier = Math.max(0, elementSensitivityPct / 100);
  const mitigationMultiplier = Math.max(
    0,
    1 - Math.min(95, Math.max(0, stats.monsterMitigationPct)) / 100,
  );
  const serverMultiplier = Math.max(0.1, stats.serverMultiplierPct / 100);

  const totalFactor =
    wheelMultiplier *
    weaknessMultiplier *
    mitigationMultiplier *
    serverMultiplier;

  const finalMin = Math.max(0, rawMin * totalFactor);
  const finalMax = Math.max(0, rawMax * totalFactor);
  const finalAvg = (finalMin + finalMax) / 2;

  const critMultiplier =
    1 +
    (Math.min(100, Math.max(0, stats.critChancePct)) / 100) *
      (Math.max(0, stats.critExtraDmgPct) / 100);
  const expectedWithCrit = finalAvg * critMultiplier;

  const targetCount = spell.isAoE ? Math.max(1, stats.aoeTargets) : 1;
  const totalAoeAvg = expectedWithCrit * targetCount;

  const cd = Math.max(1, spell.cooldownSec);
  const dpsSingle = expectedWithCrit / cd;
  const dpsTotal = totalAoeAvg / cd;

  const damagePerMana =
    spell.manaCost > 0 ? totalAoeAvg / spell.manaCost : totalAoeAvg;
  const manaCostGp = spell.manaCost * costPerManaGp;
  const runeCostGp = spell.runeType
    ? Math.max(0, stats.runePrices[spell.runeType] ?? 0)
    : 0;
  const totalCastCostGp = manaCostGp + runeCostGp;
  const gpPer1kDamage =
    totalCastCostGp > 0 && totalAoeAvg > 0
      ? (totalCastCostGp / totalAoeAvg) * 1000
      : 0;

  return {
    spell,
    effectiveElementLabel,
    elementSensitivityPct,
    rawMin,
    rawMax,
    rawAvg,
    finalMin,
    finalMax,
    finalAvg,
    expectedWithCrit,
    totalAoeAvg,
    dpsSingle,
    dpsTotal,
    damagePerMana,
    manaCostGp,
    runeCostGp,
    totalCastCostGp,
    gpPer1kDamage,
  };
}

export interface TimelineCastEvent {
  timeSec: number;
  spellId: string;
  incantation: string;
  cooldownSec: number;
  damageSingle: number;
  damageAoe: number;
  isIdle?: boolean;
  blockedReason?: string;
}

export interface SlotBreakdown {
  slotIndex: number;
  spell: SpellDefinition;
  castsPerHour: number;
  damageSharePct: number;
  isStarved: boolean;
  starvedBySpell?: string;
}

export interface RtcSimulationResult {
  timeline: TimelineCastEvent[];
  slotBreakdown: SlotBreakdown[];
  dpsSingle: number;
  dpsAoe: number;
  damagePerHourAoe: number;
  manaPerHour: number;
  runesPerHour: number;
  manaGpPerHour: number;
  runeGpPerHour: number;
  totalGpPerHour: number;
  idleSecondsPerHour: number;
  hasStarvation: boolean;
  starvationWarning: string | null;
  efficiencyWarning: string | null;
  suggestedOrderIds: string[];
}

export function simulateRtcCasterRotation(
  prioritySpellIds: string[],
  computedSpells: ComputedSpellDamage[],
): RtcSimulationResult {
  const byId = new Map(computedSpells.map((c) => [c.spell.id, c]));
  const selected = prioritySpellIds
    .map((id) => byId.get(id))
    .filter((c): c is ComputedSpellDamage => Boolean(c));

  if (selected.length === 0) {
    return {
      timeline: [],
      slotBreakdown: [],
      dpsSingle: 0,
      dpsAoe: 0,
      damagePerHourAoe: 0,
      manaPerHour: 0,
      runesPerHour: 0,
      manaGpPerHour: 0,
      runeGpPerHour: 0,
      totalGpPerHour: 0,
      idleSecondsPerHour: 0,
      hasStarvation: false,
      starvationWarning: null,
      efficiencyWarning: null,
      suggestedOrderIds: [],
    };
  }

  // Deduplicate keeping first occurrence for priority simulation
  const uniqueSelected: ComputedSpellDamage[] = [];
  const seenIds = new Set<string>();
  for (const item of selected) {
    if (!seenIds.has(item.spell.id)) {
      seenIds.add(item.spell.id);
      uniqueSelected.push(item);
    }
  }

  const SIM_SECONDS = 3600;
  const nextReady: Record<string, number> = {};
  const castsById: Record<string, number> = {};
  const timeline: TimelineCastEvent[] = [];

  let t = 0;
  let totalSingleDmg = 0;
  let totalAoeDmg = 0;
  let totalMana = 0;
  let totalRunes = 0;
  let totalManaGp = 0;
  let totalRuneGp = 0;
  let idleSeconds = 0;

  while (t < SIM_SECONDS) {
    const readySpell = uniqueSelected.find(
      (c) => (nextReady[c.spell.id] ?? 0) <= t,
    );

    if (readySpell) {
      const sp = readySpell.spell;
      castsById[sp.id] = (castsById[sp.id] ?? 0) + 1;
      totalSingleDmg += readySpell.expectedWithCrit;
      totalAoeDmg += readySpell.totalAoeAvg;
      totalMana += sp.manaCost;
      totalManaGp += readySpell.manaCostGp;
      if (sp.runeType) {
        totalRunes += 1;
        totalRuneGp += readySpell.runeCostGp;
      }

      if (timeline.length < 9) {
        timeline.push({
          timeSec: t,
          spellId: sp.id,
          incantation: sp.incantation,
          cooldownSec: sp.cooldownSec,
          damageSingle: readySpell.expectedWithCrit,
          damageAoe: readySpell.totalAoeAvg,
        });
      }

      nextReady[sp.id] = t + sp.cooldownSec;
      const groupCd = sp.targetType === 'Ultimate (UE)' ? 4 : 2;
      t += groupCd;
    } else {
      if (timeline.length < 9) {
        timeline.push({
          timeSec: t,
          spellId: 'idle',
          incantation: 'Aguardando cooldown',
          cooldownSec: 1,
          damageSingle: 0,
          damageAoe: 0,
          isIdle: true,
        });
      }
      idleSeconds += 1;
      t += 1;
    }
  }

  // Find if any 2s spell/rune is starving slower spells below it
  const firstTwoSecBlocker = uniqueSelected.find(
    (c) => c.spell.cooldownSec <= 2,
  );
  const blockerIndex = firstTwoSecBlocker
    ? uniqueSelected.indexOf(firstTwoSecBlocker)
    : -1;

  const slotBreakdown: SlotBreakdown[] = uniqueSelected.map((c, idx) => {
    const casts = castsById[c.spell.id] ?? 0;
    const dmg = casts * c.totalAoeAvg;
    const share = totalAoeDmg > 0 ? (dmg / totalAoeDmg) * 100 : 0;
    const isStarved = casts === 0;
    const starvedBySpell =
      isStarved && blockerIndex !== -1 && blockerIndex < idx
        ? firstTwoSecBlocker?.spell.incantation
        : undefined;

    return {
      slotIndex: idx,
      spell: c.spell,
      castsPerHour: casts,
      damageSharePct: share,
      isStarved,
      starvedBySpell,
    };
  });

  const starvedSlots = slotBreakdown.filter((s) => s.isStarved);
  const hasStarvation = starvedSlots.length > 0;

  let starvationWarning: string | null = null;
  if (hasStarvation && firstTwoSecBlocker) {
    const starvedNames = starvedSlots
      .map((s) => `${s.spell.incantation} (${s.spell.cooldownSec}s)`)
      .join(', ');
    starvationWarning = `Conflito no RTC Caster: "${firstTwoSecBlocker.spell.incantation}" tem cooldown de ${firstTwoSecBlocker.spell.cooldownSec}s (igual ao turno global) e está bloqueando 100% dos disparos de ${starvedNames}. Deixe a runa/strike de 2s por último na fila.`;
  } else if (hasStarvation) {
    const starvedNames = starvedSlots
      .map((s) => s.spell.incantation)
      .join(', ');
    starvationWarning = `Aviso de fila: ${starvedNames} não disparou nenhuma vez porque as magias acima já preenchem todos os turnos de 2s.`;
  }

  const spellsAboveGlobal = uniqueSelected.filter(
    (c) => c.spell.cooldownSec > 2,
  );
  let efficiencyWarning: string | null = null;
  if (idleSeconds > 0 && spellsAboveGlobal.length > 0) {
    const spellNames = spellsAboveGlobal
      .map((c) => `${c.spell.incantation} (${c.spell.cooldownSec}s)`)
      .join(', ');
    const idlePct = Math.round((idleSeconds / SIM_SECONDS) * 100);
    efficiencyWarning = `Perda de eficiência no turno global (2s): ${spellNames} tem cooldown maior que o turno global de 2s e deixa o personagem ocioso por ${idleSeconds}s/h (${idlePct}% do tempo sem conjurar). Preencha outro slot opcional com uma magia ou runa de 2s para manter o DPS contínuo.`;
  }

  // Optimal order: higher cooldown / higher AoE impact first, 2s filler last
  const suggestedOrderIds = [...uniqueSelected]
    .sort((a, b) => {
      if (b.spell.cooldownSec !== a.spell.cooldownSec) {
        return b.spell.cooldownSec - a.spell.cooldownSec;
      }
      return b.totalAoeAvg - a.totalAoeAvg;
    })
    .map((c) => c.spell.id);

  return {
    timeline,
    slotBreakdown,
    dpsSingle: totalSingleDmg / SIM_SECONDS,
    dpsAoe: totalAoeDmg / SIM_SECONDS,
    damagePerHourAoe: totalAoeDmg,
    manaPerHour: totalMana,
    runesPerHour: totalRunes,
    manaGpPerHour: totalManaGp,
    runeGpPerHour: totalRuneGp,
    totalGpPerHour: totalManaGp + totalRuneGp,
    idleSecondsPerHour: idleSeconds,
    hasStarvation,
    starvationWarning,
    efficiencyWarning,
    suggestedOrderIds,
  };
}

export interface FixedCycleTurnResult {
  turnIndex: number;
  timeSec: number;
  spell: SpellDefinition;
  canCast: boolean;
  remainingCdSec: number;
  damageSingle: number;
  damageAoe: number;
}

export interface FixedCycleSimulationResult {
  turns: FixedCycleTurnResult[];
  cycleSeconds: number;
  hasCooldownConflict: boolean;
  conflictMessage: string | null;
  dpsSingle: number;
  dpsAoe: number;
  damagePerHourAoe: number;
  manaPerHour: number;
  runesPerHour: number;
  manaGpPerHour: number;
  runeGpPerHour: number;
  totalGpPerHour: number;
}

export function simulateFixedTurnCycle(
  cycleSpellIds: string[],
  computedSpells: ComputedSpellDamage[],
  turnDelayExtraSec: number,
): FixedCycleSimulationResult {
  const byId = new Map(computedSpells.map((c) => [c.spell.id, c]));
  const selected = cycleSpellIds
    .map((id) => byId.get(id))
    .filter((c): c is ComputedSpellDamage => Boolean(c));

  if (selected.length === 0) {
    return {
      turns: [],
      cycleSeconds: 0,
      hasCooldownConflict: false,
      conflictMessage: null,
      dpsSingle: 0,
      dpsAoe: 0,
      damagePerHourAoe: 0,
      manaPerHour: 0,
      runesPerHour: 0,
      manaGpPerHour: 0,
      runeGpPerHour: 0,
      totalGpPerHour: 0,
    };
  }

  const nextReady: Record<string, number> = {};
  let currentTime = 0;

  // Compute single loop duration first
  const stepPerTurn = selected.map(
    (item) =>
      (item.spell.targetType === 'Ultimate (UE)' ? 4 : 2) +
      Math.max(0, turnDelayExtraSec),
  );
  const singleLoopDuration = stepPerTurn.reduce((sum, s) => sum + s, 0);
  const safeSingleLoop = Math.max(1, singleLoopDuration);

  // Warm-up loop (loop 0) so initial cooldowns are active before steady-state measurement
  for (let i = 0; i < selected.length; i++) {
    const sp = selected[i].spell;
    const readyAt = nextReady[sp.id] ?? 0;
    if (readyAt - currentTime <= 0.001) {
      nextReady[sp.id] = currentTime + sp.cooldownSec;
    }
    currentTime += stepPerTurn[i];
  }

  // Steady-state measurement over at least 120s (divisible by 2s, 4s, 6s, 8s, 10s, 40s)
  const steadyLoops = Math.max(12, Math.ceil(120 / safeSingleLoop));
  const steadyStart = currentTime;

  let steadySingle = 0;
  let steadyAoe = 0;
  let steadyMana = 0;
  let steadyRunes = 0;
  let steadyManaGp = 0;
  let steadyRuneGp = 0;

  const turnSampleCounts = new Array<number>(selected.length).fill(0);
  const turnBlockedCounts = new Array<number>(selected.length).fill(0);
  const turnMaxRemainingCd = new Array<number>(selected.length).fill(0);
  const turnFirstTime = new Array<number>(selected.length).fill(0);

  let offsetAcc = 0;
  for (let i = 0; i < selected.length; i++) {
    turnFirstTime[i] = offsetAcc;
    offsetAcc += stepPerTurn[i];
  }

  for (let loop = 0; loop < steadyLoops; loop++) {
    for (let i = 0; i < selected.length; i++) {
      const item = selected[i];
      const sp = item.spell;
      const readyAt = nextReady[sp.id] ?? 0;
      const remainingCd = Math.max(0, readyAt - currentTime);
      const canCast = remainingCd <= 0.001;

      turnSampleCounts[i] += 1;
      if (canCast) {
        nextReady[sp.id] = currentTime + sp.cooldownSec;
        steadySingle += item.expectedWithCrit;
        steadyAoe += item.totalAoeAvg;
        steadyMana += sp.manaCost;
        if (sp.runeType) steadyRunes += 1;
        steadyManaGp += item.manaCostGp;
        steadyRuneGp += item.runeCostGp;
      } else {
        turnBlockedCounts[i] += 1;
        if (remainingCd > turnMaxRemainingCd[i]) {
          turnMaxRemainingCd[i] = remainingCd;
        }
      }

      currentTime += stepPerTurn[i];
    }
  }

  const totalSteadySeconds = Math.max(1, currentTime - steadyStart);

  const turns: FixedCycleTurnResult[] = selected.map((item, i) => {
    const blocked = turnBlockedCounts[i] > 0;
    return {
      turnIndex: i,
      timeSec: turnFirstTime[i],
      spell: item.spell,
      canCast: !blocked,
      remainingCdSec: blocked ? turnMaxRemainingCd[i] : 0,
      damageSingle: blocked ? 0 : item.expectedWithCrit,
      damageAoe: blocked ? 0 : item.totalAoeAvg,
    };
  });

  const conflicts = turns.filter((t) => !t.canCast);
  const hasCooldownConflict = conflicts.length > 0;
  const conflictMessage = hasCooldownConflict
    ? `${conflicts
        .map(
          (c) =>
            `Turno ${c.turnIndex + 1} (${c.spell.incantation}): ainda em cooldown em parte dos ciclos (faltam até ${c.remainingCdSec.toFixed(1)}s para completar ${c.spell.cooldownSec}s).`,
        )
        .join(' ')} Isso gera perda de eficiência no turno global (2s) — adicione outra magia ou runa nos turnos opcionais para preencher o ciclo.`
    : null;

  const hoursScale = 3600 / totalSteadySeconds;
  const manaGpPerHour = steadyManaGp * hoursScale;
  const runeGpPerHour = steadyRuneGp * hoursScale;

  return {
    turns,
    cycleSeconds: safeSingleLoop,
    hasCooldownConflict,
    conflictMessage,
    dpsSingle: steadySingle / totalSteadySeconds,
    dpsAoe: steadyAoe / totalSteadySeconds,
    damagePerHourAoe: steadyAoe * hoursScale,
    manaPerHour: steadyMana * hoursScale,
    runesPerHour: steadyRunes * hoursScale,
    manaGpPerHour,
    runeGpPerHour,
    totalGpPerHour: manaGpPerHour + runeGpPerHour,
  };
}

export function buildOptimalRotationIds(
  computedSpells: ComputedSpellDamage[],
  stats: CharacterCombatStats,
): string[] {
  if (computedSpells.length === 0) {
    return ['none', 'none', 'none', 'none'];
  }

  const unlocked = computedSpells.filter(
    (c) => c.spell.minLevel <= stats.level,
  );
  const pool = unlocked.length > 0 ? unlocked : computedSpells;

  const fillers = pool
    .filter((c) => c.spell.cooldownSec <= 2 && c.totalAoeAvg > 0)
    .sort((a, b) => {
      if (b.totalAoeAvg !== a.totalAoeAvg) {
        return b.totalAoeAvg - a.totalAoeAvg;
      }
      if (a.spell.isAoE !== b.spell.isAoE) {
        return a.spell.isAoE ? -1 : 1;
      }
      return a.totalCastCostGp - b.totalCastCostGp;
    });

  const bestFiller = fillers[0] ?? null;
  const fillerDmgPerTurn = bestFiller ? bestFiller.totalAoeAvg : 0;

  const turnUnits = (c: ComputedSpellDamage) =>
    c.spell.targetType === 'Ultimate (UE)' ? 2 : 1;

  const longerCandidates = pool
    .filter((c) => {
      if (c.spell.cooldownSec <= 2 || c.totalAoeAvg <= 0) return false;
      return c.totalAoeAvg / turnUnits(c) > fillerDmgPerTurn;
    })
    .sort((a, b) => {
      const dmgDiff =
        b.totalAoeAvg / turnUnits(b) - a.totalAoeAvg / turnUnits(a);
      if (Math.abs(dmgDiff) > 0.01) return dmgDiff;
      return b.spell.cooldownSec - a.spell.cooldownSec;
    });

  const maxLongerSlots = bestFiller ? 3 : 4;
  let chosenLonger: ComputedSpellDamage[] = [];
  let bestDps = bestFiller
    ? simulateRtcCasterRotation([bestFiller.spell.id], pool).dpsAoe
    : 0;

  for (const cand of longerCandidates) {
    if (chosenLonger.length >= maxLongerSlots) break;

    const trialLonger = [...chosenLonger, cand];
    const trialIds = [
      ...trialLonger.map((c) => c.spell.id),
      ...(bestFiller ? [bestFiller.spell.id] : []),
    ];
    const sim = simulateRtcCasterRotation(trialIds, pool);
    const candBreakdown = sim.slotBreakdown.find(
      (s) => s.spell.id === cand.spell.id,
    );

    if (
      sim.dpsAoe > bestDps + 0.01 &&
      candBreakdown &&
      !candBreakdown.isStarved
    ) {
      chosenLonger = trialLonger;
      bestDps = sim.dpsAoe;
    }
  }

  const combinedIds = [
    ...chosenLonger.map((c) => c.spell.id),
    ...(bestFiller ? [bestFiller.spell.id] : []),
  ];

  const finalSim = simulateRtcCasterRotation(combinedIds, pool);
  const activeIds = finalSim.slotBreakdown
    .filter((s) => !s.isStarved && s.castsPerHour > 0)
    .map((s) => s.spell.id)
    .slice(0, 4);

  if (activeIds.length === 0) {
    const fallback = [...pool].sort((a, b) => b.dpsTotal - a.dpsTotal)[0];
    return [fallback?.spell.id ?? 'none', 'none', 'none', 'none'];
  }

  return [
    activeIds[0] ?? 'none',
    activeIds[1] ?? 'none',
    activeIds[2] ?? 'none',
    activeIds[3] ?? 'none',
  ];
}


