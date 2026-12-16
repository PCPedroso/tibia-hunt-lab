import type { LocaleId } from '@/lib/i18n/types';

export type PotionCategory = 'mana' | 'health' | 'spirit';

export type VocationKey = 'all' | 'mage' | 'knight' | 'paladin' | 'monk';

export interface PotionItem {
  id: string;
  name: string;
  shortName: string;
  category: PotionCategory;
  minLevel: number;
  vocations: string[];
  vocationTags: ('mage' | 'knight' | 'paladin' | 'monk')[];
  priceGp: number;
  manaMin: number;
  manaMax: number;
  hpMin: number;
  hpMax: number;
  weightOz: number;
  notes?: string;
  isCustom?: boolean;
}

export interface PotionMetrics {
  avgMana: number;
  avgHp: number;
  avgCombined: number;
  costPerMana: number | null;
  costPerHp: number | null;
  costPerPoint: number | null;
  manaPerOz: number | null;
  hpPerOz: number | null;
  pointsPerOz: number;
}

export const DEFAULT_POTIONS: PotionItem[] = [
  // Mana Potions
  {
    id: 'mana-potion',
    name: 'Mana Potion',
    shortName: 'MP',
    category: 'mana',
    minLevel: 1,
    vocations: ['Todas as vocações'],
    vocationTags: ['mage', 'knight', 'paladin', 'monk'],
    priceGp: 56,
    manaMin: 70,
    manaMax: 130,
    hpMin: 0,
    hpMax: 0,
    weightOz: 2.7,
    notes: 'Padrão mais econômico em GP por ponto de mana.',
  },
  {
    id: 'strong-mana-potion',
    name: 'Strong Mana Potion',
    shortName: 'SMP',
    category: 'mana',
    minLevel: 50,
    vocations: ['Sorcerer', 'Druid', 'Paladin', 'Monk'],
    vocationTags: ['mage', 'paladin', 'monk'],
    priceGp: 108,
    manaMin: 115,
    manaMax: 185,
    hpMin: 0,
    hpMax: 0,
    weightOz: 2.9,
    notes: 'Equilíbrio clássico entre custo e velocidade de recarga.',
  },
  {
    id: 'great-mana-potion',
    name: 'Great Mana Potion',
    shortName: 'GMP',
    category: 'mana',
    minLevel: 80,
    vocations: ['Sorcerer', 'Druid'],
    vocationTags: ['mage'],
    priceGp: 158,
    manaMin: 150,
    manaMax: 250,
    hpMin: 0,
    hpMax: 0,
    weightOz: 3.1,
    notes: 'Alta densidade por oz para hunts prolongadas de mages.',
  },
  {
    id: 'ultimate-mana-potion',
    name: 'Ultimate Mana Potion',
    shortName: 'UMP',
    category: 'mana',
    minLevel: 130,
    vocations: ['Sorcerer', 'Druid'],
    vocationTags: ['mage'],
    priceGp: 488,
    manaMin: 425,
    manaMax: 575,
    hpMin: 0,
    hpMax: 0,
    weightOz: 3.1,
    notes: 'Máxima recuperação por turno em hunts hardcore.',
  },

  // Health Potions
  {
    id: 'health-potion',
    name: 'Health Potion',
    shortName: 'HP',
    category: 'health',
    minLevel: 1,
    vocations: ['Todas as vocações'],
    vocationTags: ['mage', 'knight', 'paladin', 'monk'],
    priceGp: 50,
    manaMin: 0,
    manaMax: 0,
    hpMin: 125,
    hpMax: 175,
    weightOz: 2.7,
    notes: 'Frasco inicial para low level e situações leves.',
  },
  {
    id: 'strong-health-potion',
    name: 'Strong Health Potion',
    shortName: 'SHP',
    category: 'health',
    minLevel: 50,
    vocations: ['Knight', 'Paladin'],
    vocationTags: ['knight', 'paladin'],
    priceGp: 115,
    manaMin: 0,
    manaMax: 0,
    hpMin: 250,
    hpMax: 350,
    weightOz: 2.9,
    notes: 'Melhor relação custo-benefício para cura intermediária.',
  },
  {
    id: 'great-health-potion',
    name: 'Great Health Potion',
    shortName: 'GHP',
    category: 'health',
    minLevel: 80,
    vocations: ['Knight'],
    vocationTags: ['knight'],
    priceGp: 225,
    manaMin: 0,
    manaMax: 0,
    hpMin: 425,
    hpMax: 575,
    weightOz: 3.1,
    notes: 'Base de sustain para Knights entre level 80 e 130.',
  },
  {
    id: 'ultimate-health-potion',
    name: 'Ultimate Health Potion',
    shortName: 'UHP',
    category: 'health',
    minLevel: 130,
    vocations: ['Knight'],
    vocationTags: ['knight'],
    priceGp: 379,
    manaMin: 0,
    manaMax: 0,
    hpMin: 650,
    hpMax: 850,
    weightOz: 3.1,
    notes: 'Cura de emergência e box pesada.',
  },
  {
    id: 'supreme-health-potion',
    name: 'Supreme Health Potion',
    shortName: 'Supreme',
    category: 'health',
    minLevel: 200,
    vocations: ['Knight'],
    vocationTags: ['knight'],
    priceGp: 650,
    manaMin: 0,
    manaMax: 0,
    hpMin: 800,
    hpMax: 1000,
    weightOz: 3.1,
    notes: 'Maior cura por turno do jogo, alto custo por ponto.',
  },

  // Spirit Potions (Hybrid HP + Mana)
  {
    id: 'great-spirit-potion',
    name: 'Great Spirit Potion',
    shortName: 'GSP',
    category: 'spirit',
    minLevel: 80,
    vocations: ['Paladin', 'Monk'],
    vocationTags: ['paladin', 'monk'],
    priceGp: 228,
    manaMin: 100,
    manaMax: 200,
    hpMin: 250,
    hpMax: 350,
    weightOz: 3.1,
    notes: 'Recupera vida e mana no mesmo turno para Paladins e Monks.',
  },
  {
    id: 'ultimate-spirit-potion',
    name: 'Ultimate Spirit Potion',
    shortName: 'USP',
    category: 'spirit',
    minLevel: 130,
    vocations: ['Paladin', 'Monk'],
    vocationTags: ['paladin', 'monk'],
    priceGp: 488,
    manaMin: 140,
    manaMax: 250,
    hpMin: 400,
    hpMax: 600,
    weightOz: 3.1,
    notes: 'Sustain máximo híbrido em hunts de alto dano para Paladins e Monks.',
  },
];

export const ORIGINAL_POTION_SPRITE_BY_ID: Record<string, string> = {
  'mana-potion':
    'https://static.wikia.nocookie.net/tibia/images/4/43/Mana_Potion.gif/revision/latest?cb=20170904190239&path-prefix=en',
  'strong-mana-potion':
    'https://static.wikia.nocookie.net/tibia/images/3/3c/Strong_Mana_Potion.gif/revision/latest?cb=20171128183348&path-prefix=en',
  'great-mana-potion':
    'https://static.wikia.nocookie.net/tibia/images/5/5b/Great_Mana_Potion.gif/revision/latest?cb=20071207044312&path-prefix=en',
  'ultimate-mana-potion':
    'https://static.wikia.nocookie.net/tibia/images/b/b8/Ultimate_Mana_Potion.gif/revision/latest?cb=20160415181417&path-prefix=en',
  'health-potion':
    'https://static.wikia.nocookie.net/tibia/images/e/e2/Health_Potion.gif/revision/latest?cb=20171128183347&path-prefix=en',
  'strong-health-potion':
    'https://static.wikia.nocookie.net/tibia/images/7/78/Strong_Health_Potion.gif/revision/latest?cb=20171128183348&path-prefix=en',
  'great-health-potion':
    'https://static.wikia.nocookie.net/tibia/images/9/91/Great_Health_Potion.gif/revision/latest?cb=20171128183349&path-prefix=en',
  'ultimate-health-potion':
    'https://static.wikia.nocookie.net/tibia/images/7/7b/Ultimate_Health_Potion.gif/revision/latest?cb=20160416080121&path-prefix=en',
  'supreme-health-potion':
    'https://static.wikia.nocookie.net/tibia/images/5/55/Supreme_Health_Potion.gif/revision/latest?cb=20160415182102&path-prefix=en',
  'great-spirit-potion':
    'https://static.wikia.nocookie.net/tibia/images/0/08/Great_Spirit_Potion.gif/revision/latest?cb=20080408150451&path-prefix=en',
  'ultimate-spirit-potion':
    'https://static.wikia.nocookie.net/tibia/images/f/f0/Ultimate_Spirit_Potion.gif/revision/latest?cb=20160415181740&path-prefix=en',
};

export function resolveOriginalPotionSpriteUrl(
  potionId?: string,
): string | null {
  if (!potionId) return null;
  return ORIGINAL_POTION_SPRITE_BY_ID[potionId] ?? null;
}

export function computePotionMetrics(potion: PotionItem): PotionMetrics {
  const avgMana = Math.max(0, (potion.manaMin + potion.manaMax) / 2);
  const avgHp = Math.max(0, (potion.hpMin + potion.hpMax) / 2);
  const avgCombined = avgMana + avgHp;

  const costPerMana =
    avgMana > 0 && potion.priceGp >= 0 ? potion.priceGp / avgMana : null;
  const costPerHp =
    avgHp > 0 && potion.priceGp >= 0 ? potion.priceGp / avgHp : null;
  const costPerPoint =
    avgCombined > 0 && potion.priceGp >= 0 ? potion.priceGp / avgCombined : null;

  const weight = potion.weightOz > 0 ? potion.weightOz : 1;
  const manaPerOz = avgMana > 0 ? avgMana / weight : null;
  const hpPerOz = avgHp > 0 ? avgHp / weight : null;
  const pointsPerOz = avgCombined / weight;

  return {
    avgMana,
    avgHp,
    avgCombined,
    costPerMana,
    costPerHp,
    costPerPoint,
    manaPerOz,
    hpPerOz,
    pointsPerOz,
  };
}

export function formatUnitCost(
  value: number | null,
  locale: LocaleId = 'pt-BR',
): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return `${value.toLocaleString(locale, {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  })} gp`;
}

export function formatNumber(
  value: number,
  decimals = 0,
  locale: LocaleId = 'pt-BR',
): string {
  if (!Number.isFinite(value)) return '0';
  return value.toLocaleString(locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatGpCompact(
  gp: number,
  locale: LocaleId = 'pt-BR',
): string {
  if (!Number.isFinite(gp) || gp < 0) return '0 gp';
  if (gp >= 1_000_000) {
    return `${(gp / 1_000_000).toLocaleString(locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}kk`;
  }
  if (gp >= 1_000) {
    return `${(gp / 1_000).toLocaleString(locale, {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    })}k`;
  }
  return `${Math.round(gp).toLocaleString(locale)} gp`;
}

export function formatDurationSeconds(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return '0s';
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = Math.round(totalSeconds % 60);

  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  if (minutes > 0) {
    return `${minutes}m ${seconds}s`;
  }
  return `${seconds}s`;
}
