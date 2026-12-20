import {
  type CreatureBestiaryInfo,
  normalizeCreatureLookupKey,
} from '@/lib/creatures';
import type {
  HuntAliasEntry,
  ReportHuntMetaEntry,
} from '@/lib/huntLocalStore';
import type { ReportMonsterEntry } from '@/lib/realReports';

export interface RecognizeHuntInput {
  killedMonsters: ReportMonsterEntry[];
  durationSeconds?: number;
  creatureMap?: Record<string, CreatureBestiaryInfo>;
  userAliases?: HuntAliasEntry[];
}

export interface HuntCatalogEntry {
  huntKey: string;
  displayName: string;
  monsterWeights: Record<string, number>;
  typicalBox?: number;
}

const KNOWN_HUNT_CATALOG: HuntCatalogEntry[] = [
  {
    huntKey: 'asura_mirror',
    displayName: 'Asura Mirror',
    monsterWeights: {
      'dawnfire asura': 0.37,
      'midnight asura': 0.36,
      'frost flower asura': 0.27,
    },
    typicalBox: 8,
  },
  {
    huntKey: 'asura_palace',
    displayName: 'Asura Palace',
    monsterWeights: {
      'dawnfire asura': 0.5,
      'midnight asura': 0.45,
      'hellspawn': 0.05,
    },
    typicalBox: 8,
  },
  {
    huntKey: 'gazer_spectres',
    displayName: 'Gazer Spectres',
    monsterWeights: {
      'gazer spectre': 0.72,
      'thanatursus': 0.28,
    },
    typicalBox: 8,
  },
  {
    huntKey: 'burster_spectres',
    displayName: 'Burster Spectres',
    monsterWeights: {
      'burster spectre': 0.72,
      'arachnophobica': 0.28,
    },
    typicalBox: 8,
  },
  {
    huntKey: 'ripper_spectres',
    displayName: 'Ripper Spectres',
    monsterWeights: {
      'ripper spectre': 0.65,
      'arachnophobica': 0.35,
    },
    typicalBox: 8,
  },
  {
    huntKey: 'cobra_bastion',
    displayName: 'Cobra Bastion',
    monsterWeights: {
      'cobra assassin': 0.38,
      'cobra scout': 0.32,
      'cobra vizier': 0.3,
    },
    typicalBox: 8,
  },
  {
    huntKey: 'falcon_bastion',
    displayName: 'Falcon Bastion',
    monsterWeights: {
      'falcon knight': 0.52,
      'falcon paladin': 0.48,
    },
    typicalBox: 8,
  },
  {
    huntKey: 'summer_court',
    displayName: 'Summer Court',
    monsterWeights: {
      'crazed summer rearguard': 0.38,
      'crazed summer vanguard': 0.38,
      'insane siren': 0.24,
    },
    typicalBox: 8,
  },
  {
    huntKey: 'winter_court',
    displayName: 'Winter Court',
    monsterWeights: {
      'crazed winter rearguard': 0.38,
      'crazed winter vanguard': 0.38,
      'soul-broken harbinger': 0.24,
    },
    typicalBox: 8,
  },
  {
    huntKey: 'naga_temple',
    displayName: 'Naga Temple',
    monsterWeights: {
      'naga warrior': 0.52,
      'naga archer': 0.48,
    },
    typicalBox: 8,
  },
  {
    huntKey: 'werelions',
    displayName: 'Werelions',
    monsterWeights: {
      'werelion': 0.52,
      'werelioness': 0.48,
    },
    typicalBox: 8,
  },
];

function hashSignature(keys: string[]): string {
  const joined = [...keys].sort().join('|');
  let h = 2166136261;
  for (let i = 0; i < joined.length; i += 1) {
    h ^= joined.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `h_${(h >>> 0).toString(16)}`;
}

function formatMonsterName(raw: string): string {
  return raw
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .map((part) => (part ? part.charAt(0).toUpperCase() + part.slice(1) : ''))
    .join(' ');
}

function computeCosineSimilarity(
  a: Record<string, number>,
  b: Record<string, number>,
): number {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const k of keys) {
    const va = a[k] ?? 0;
    const vb = b[k] ?? 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function recognizeHuntFromMonsters(
  input: RecognizeHuntInput,
): ReportHuntMetaEntry | null {
  const valid = (input.killedMonsters ?? []).filter(
    (m) => m && typeof m.name === 'string' && m.name.trim().length > 0 && m.count > 0,
  );
  if (valid.length === 0) return null;

  const creatureMap = input.creatureMap ?? {};
  const aggregated = new Map<
    string,
    { label: string; kills: number; hpWeight: number }
  >();

  let totalKills = 0;
  let totalHpWeight = 0;
  let matchedHpCount = 0;

  for (const entry of valid) {
    const key = normalizeCreatureLookupKey(entry.name);
    const bestiary = creatureMap[key];
    const hpEach = bestiary?.hp && bestiary.hp > 0 ? bestiary.hp : 0;
    if (hpEach > 0) matchedHpCount += 1;
    const hpWeight = entry.count * hpEach;
    const existing = aggregated.get(key);
    if (existing) {
      existing.kills += entry.count;
      existing.hpWeight += hpWeight;
    } else {
      aggregated.set(key, {
        label: bestiary?.canonicalName || formatMonsterName(entry.name),
        kills: entry.count,
        hpWeight,
      });
    }
    totalKills += entry.count;
    totalHpWeight += hpWeight;
  }

  if (totalKills <= 0) return null;

  const weightedBy: 'hp' | 'kills' =
    matchedHpCount > 0 && totalHpWeight > 0 ? 'hp' : 'kills';
  const denom = weightedBy === 'hp' ? totalHpWeight : totalKills;

  const ranked = Array.from(aggregated.entries())
    .map(([key, item]) => ({
      key,
      label: item.label,
      kills: item.kills,
      share: (weightedBy === 'hp' ? item.hpWeight : item.kills) / denom,
    }))
    .sort((a, b) => b.share - a.share || b.kills - a.kills);

  const significant = ranked.filter((r) => r.share >= 0.05).slice(0, 8);
  const signatureList = (significant.length > 0 ? significant : ranked.slice(0, 3)).map(
    (r) => r.key,
  );
  const signatureHash = hashSignature(signatureList);

  const monsterWeights: Record<string, number> = {};
  for (const r of ranked) {
    if (r.share >= 0.01) {
      monsterWeights[r.key] = Number(r.share.toFixed(4));
    }
  }

  // Match against user-defined aliases first
  let bestAlias: { alias: HuntAliasEntry; score: number } | null = null;
  for (const alias of input.userAliases ?? []) {
    if (alias.signatureHash === signatureHash) {
      bestAlias = { alias, score: 1 };
      break;
    }
    const sim = computeCosineSimilarity(monsterWeights, alias.monsterWeights ?? {});
    if (sim >= 0.72 && (!bestAlias || sim > bestAlias.score)) {
      bestAlias = { alias, score: sim };
    }
  }

  if (bestAlias) {
    return {
      huntKey: bestAlias.alias.signatureHash,
      displayName: bestAlias.alias.displayName,
      nameSource: 'user-renamed',
      confidence: bestAlias.score >= 0.88 ? 'high' : 'medium',
      matchScorePct: Math.round(bestAlias.score * 100),
      weightedBy,
      signatureHash: bestAlias.alias.signatureHash,
      monsterWeights,
      updatedAtMs: Date.now(),
    };
  }

  // Match against built-in hunt catalog
  let bestCatalog: { entry: HuntCatalogEntry; score: number } | null = null;
  for (const entry of KNOWN_HUNT_CATALOG) {
    const sim = computeCosineSimilarity(monsterWeights, entry.monsterWeights);
    if (sim >= 0.75 && (!bestCatalog || sim > bestCatalog.score)) {
      bestCatalog = { entry, score: sim };
    }
  }

  if (bestCatalog) {
    return {
      huntKey: bestCatalog.entry.huntKey,
      displayName: bestCatalog.entry.displayName,
      nameSource: 'auto-catalog',
      confidence: bestCatalog.score >= 0.88 ? 'high' : 'medium',
      matchScorePct: Math.round(bestCatalog.score * 100),
      weightedBy,
      signatureHash,
      monsterWeights,
      typicalBox: bestCatalog.entry.typicalBox,
      updatedAtMs: Date.now(),
    };
  }

  const durationSeconds = input.durationSeconds ?? 0;
  const isShortSample =
    totalKills < 20 || (durationSeconds > 0 && durationSeconds < 180);

  const top = ranked[0]!;
  const second = ranked[1];
  const topSharePct = Math.round(top.share * 100);
  const topTwoPct = Math.round((top.share + (second?.share ?? 0)) * 100);

  if (isShortSample) {
    return {
      huntKey: signatureHash,
      displayName: top.label,
      nameSource: 'short-sample',
      confidence: 'low',
      matchScorePct: Math.min(100, Math.max(25, topSharePct)),
      weightedBy,
      signatureHash,
      monsterWeights,
      updatedAtMs: Date.now(),
    };
  }

  if (ranked.length >= 4 && topTwoPct < 60) {
    return {
      huntKey: signatureHash,
      displayName: `${top.label} + ${second?.label ?? 'Mixed'}`,
      nameSource: 'mixed-session',
      confidence: 'low',
      matchScorePct: topTwoPct,
      weightedBy,
      signatureHash,
      monsterWeights,
      updatedAtMs: Date.now(),
    };
  }

  const displayName =
    second && second.share >= 0.22
      ? `${top.label} & ${second.label}`
      : top.label;

  return {
    huntKey: signatureHash,
    displayName,
    nameSource: 'dominant-monster',
    confidence: topSharePct >= 55 ? 'high' : 'medium',
    matchScorePct: Math.min(100, Math.max(30, topTwoPct)),
    weightedBy,
    signatureHash,
    monsterWeights,
    updatedAtMs: Date.now(),
  };
}
