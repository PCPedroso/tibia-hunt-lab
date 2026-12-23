import {
  type CreatureBestiaryInfo,
  normalizeCreatureLookupKey,
} from '@/lib/creatures';
import {
  HUNT_SIGNATURE_CATALOG,
  type HuntSignatureDefinition,
} from '@/lib/huntCatalog';
import type { ReportMonsterEntry } from '@/lib/realReports';

export type HuntNameSource =
  | 'user-renamed'
  | 'auto-catalog'
  | 'auto-dominant'
  | 'mixed-session'
  | 'short-sample';

export type HuntConfidence = 'high' | 'medium' | 'low';

export interface WeightedMonsterShare {
  key: string;
  name: string;
  count: number;
  weight: number;
  share: number;
}

export interface HuntAliasEntry {
  signatureHash: string;
  displayName: string;
  monsterKeys: string[];
  monsterWeights: Record<string, number>;
  updatedAtMs: number;
}

export interface HuntRecognitionResult {
  huntKey: string;
  spotId: string | null;
  displayName: string;
  nameSource: HuntNameSource;
  confidence: HuntConfidence;
  matchScorePct: number;
  signatureHash: string;
  topMonsters: string[];
  monsterWeights: Record<string, number>;
  weightedBy: 'hp' | 'count';
  totalKills: number;
  isShortSample: boolean;
  typicalBox?: number;
}

export interface RecognizeHuntInput {
  killedMonsters: ReportMonsterEntry[];
  durationSeconds?: number;
  creatureMap?: Record<string, CreatureBestiaryInfo>;
  userAliases?: HuntAliasEntry[];
  catalog?: HuntSignatureDefinition[];
}

export const NOISE_SHARE_THRESHOLD = 0.03;
export const SHORT_SAMPLE_MIN_KILLS = 20;
export const SHORT_SAMPLE_MIN_SECONDS = 300;
export const USER_ALIAS_JACCARD_THRESHOLD = 0.75;
export const MAX_SIGNATURE_MONSTERS = 5;

function toTitleCase(raw: string): string {
  return raw
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : part))
    .join(' ');
}

function stableHashString(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `sig_${(h >>> 0).toString(36)}`;
}

export function computeWeightedMonsters(
  killedMonsters: ReportMonsterEntry[],
  creatureMap?: Record<string, CreatureBestiaryInfo>,
): { items: WeightedMonsterShare[]; weightedBy: 'hp' | 'count'; totalKills: number } {
  const merged = new Map<string, { name: string; count: number; hp: number }>();
  let totalKills = 0;
  let anyBestiaryHp = false;

  for (const entry of killedMonsters) {
    const count = Number.isFinite(entry.count) ? Math.max(0, Math.round(entry.count)) : 0;
    if (count <= 0) continue;
    const key = normalizeCreatureLookupKey(entry.name);
    if (!key) continue;

    totalKills += count;
    const info = creatureMap?.[key];
    const hp = info && info.hp > 0 ? info.hp : 0;
    if (hp > 0) anyBestiaryHp = true;

    const prev = merged.get(key);
    if (prev) {
      prev.count += count;
      if (hp > prev.hp) prev.hp = hp;
    } else {
      merged.set(key, { name: entry.name.trim() || toTitleCase(key), count, hp });
    }
  }

  if (merged.size === 0) {
    return { items: [], weightedBy: 'count', totalKills: 0 };
  }

  const weightedBy: 'hp' | 'count' = anyBestiaryHp ? 'hp' : 'count';
  const rawList: Array<{ key: string; name: string; count: number; weight: number }> = [];
  let totalWeight = 0;

  for (const [key, val] of merged.entries()) {
    const weight = weightedBy === 'hp' ? val.count * Math.max(1, val.hp) : val.count;
    totalWeight += weight;
    rawList.push({ key, name: val.name, count: val.count, weight });
  }

  if (totalWeight <= 0) {
    return { items: [], weightedBy, totalKills };
  }

  const withShare: WeightedMonsterShare[] = rawList
    .map((item) => ({
      ...item,
      share: item.weight / totalWeight,
    }))
    .sort((a, b) => b.weight - a.weight || a.key.localeCompare(b.key));

  const filtered = withShare.filter((item) => item.share >= NOISE_SHARE_THRESHOLD);
  const kept = filtered.length > 0 ? filtered : withShare.slice(0, 1);

  const keptWeight = kept.reduce((acc, item) => acc + item.weight, 0);
  const renormalized = kept.map((item) => ({
    ...item,
    share: keptWeight > 0 ? item.weight / keptWeight : item.share,
  }));

  return { items: renormalized, weightedBy, totalKills };
}

export function computeHuntSignature(
  items: WeightedMonsterShare[],
  maxMonsters = MAX_SIGNATURE_MONSTERS,
): { signatureHash: string; topKeys: string[]; monsterWeights: Record<string, number> } {
  const top = items.slice(0, maxMonsters);
  const sortedKeys = [...top].map((i) => i.key).sort((a, b) => a.localeCompare(b));
  const signatureHash = stableHashString(sortedKeys.join('|'));

  const monsterWeights: Record<string, number> = {};
  for (const item of top) {
    monsterWeights[item.key] = Number(item.share.toFixed(4));
  }

  return { signatureHash, topKeys: sortedKeys, monsterWeights };
}

function computeWeightedJaccard(
  a: Record<string, number>,
  b: Record<string, number>,
): number {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  let minSum = 0;
  let maxSum = 0;
  for (const key of keys) {
    const va = Math.max(0, a[key] ?? 0);
    const vb = Math.max(0, b[key] ?? 0);
    minSum += Math.min(va, vb);
    maxSum += Math.max(va, vb);
  }
  return maxSum > 0 ? minSum / maxSum : 0;
}

function scoreCatalogEntry(
  entry: HuntSignatureDefinition,
  sessionItems: WeightedMonsterShare[],
  sessionMap: Map<string, WeightedMonsterShare>,
): number {
  const coreKeys = entry.coreMonsters.map((n) => normalizeCreatureLookupKey(n));
  const optKeys = new Set(
    (entry.optionalMonsters ?? []).map((n) => normalizeCreatureLookupKey(n)),
  );
  const excludeKeys = (entry.excludeMonsters ?? []).map((n) =>
    normalizeCreatureLookupKey(n),
  );
  const coreSet = new Set(coreKeys);

  if (coreKeys.length === 0) return 0;

  // 1. Coverage of core monsters in this hunt
  let matchedCoreCount = 0;
  for (const key of coreKeys) {
    if (sessionMap.has(key)) matchedCoreCount += 1;
  }
  if (matchedCoreCount === 0) return 0;
  const coreCoverage = matchedCoreCount / coreKeys.length;

  // 2. Share of session weight explained by core (1.0x) and optional (0.85x) monsters
  let coreWeightShare = 0;
  let optionalWeightShare = 0;
  for (const item of sessionItems) {
    if (coreSet.has(item.key)) {
      coreWeightShare += item.share;
    } else if (optKeys.has(item.key)) {
      optionalWeightShare += item.share;
    }
  }
  const explainedShare = Math.min(1, coreWeightShare + optionalWeightShare * 0.85);

  // 3. Penalty for explicit exclusion monsters present with meaningful share
  let excludePenalty = 0;
  for (const key of excludeKeys) {
    const found = sessionMap.get(key);
    if (found) {
      excludePenalty += Math.min(0.45, 0.25 + found.share * 0.5);
    }
  }

  // Require strong core overlap plus meaningful session share
  const rawScore = coreCoverage * 0.52 + explainedShare * 0.48 - excludePenalty;
  return Math.max(0, Math.min(1, rawScore));
}

export function recognizeHuntFromMonsters(
  input: RecognizeHuntInput,
): HuntRecognitionResult | null {
  const { items, weightedBy, totalKills } = computeWeightedMonsters(
    input.killedMonsters,
    input.creatureMap,
  );
  if (items.length === 0 || totalKills <= 0) return null;

  const { signatureHash, monsterWeights } = computeHuntSignature(items);
  const topMonsters = items.slice(0, 3).map((i) => i.name);
  const isShortSample =
    totalKills < SHORT_SAMPLE_MIN_KILLS ||
    (typeof input.durationSeconds === 'number' &&
      input.durationSeconds > 0 &&
      input.durationSeconds < SHORT_SAMPLE_MIN_SECONDS);

  // 1. User-learned local aliases always take precedence (even on short samples or custom RubinOT mobs)
  if (input.userAliases && input.userAliases.length > 0) {
    let bestAlias: { entry: HuntAliasEntry; score: number } | null = null;
    for (const alias of input.userAliases) {
      if (!alias.displayName.trim()) continue;
      if (alias.signatureHash === signatureHash) {
        bestAlias = { entry: alias, score: 1 };
        break;
      }
      const jaccard = computeWeightedJaccard(monsterWeights, alias.monsterWeights);
      if (jaccard >= USER_ALIAS_JACCARD_THRESHOLD) {
        if (!bestAlias || jaccard > bestAlias.score) {
          bestAlias = { entry: alias, score: jaccard };
        }
      }
    }

    if (bestAlias) {
      return {
        huntKey: bestAlias.entry.signatureHash,
        spotId: null,
        displayName: bestAlias.entry.displayName,
        nameSource: 'user-renamed',
        confidence: bestAlias.score >= 0.9 ? 'high' : 'medium',
        matchScorePct: Math.round(bestAlias.score * 100),
        signatureHash: bestAlias.entry.signatureHash,
        topMonsters,
        monsterWeights,
        weightedBy,
        totalKills,
        isShortSample,
      };
    }
  }

  // 2. Short sample guard against false positives from quick walk-throughs
  if (isShortSample) {
    const dominantName =
      items.length === 1 ? items[0].name : `${items[0].name} + ${items[1].name}`;
    return {
      huntKey: signatureHash,
      spotId: null,
      displayName: dominantName,
      nameSource: 'short-sample',
      confidence: 'low',
      matchScorePct: Math.round((items[0]?.share ?? 0) * 100),
      signatureHash,
      topMonsters,
      monsterWeights,
      weightedBy,
      totalKills,
      isShortSample: true,
    };
  }

  // 3. Curated catalog matching
  const catalog = input.catalog ?? HUNT_SIGNATURE_CATALOG;
  const sessionMap = new Map(items.map((item) => [item.key, item]));
  const scored = catalog
    .map((entry) => ({
      entry,
      score: scoreCatalogEntry(entry, items, sessionMap),
    }))
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score);

  const best = scored[0];
  const second = scored[1];
  const margin = best ? best.score - (second?.score ?? 0) : 0;

  if (best && best.score >= 0.55) {
    const confidence: HuntConfidence =
      best.score >= 0.78 && margin >= 0.12 ? 'high' : 'medium';
    return {
      huntKey: best.entry.id,
      spotId: best.entry.id,
      displayName: best.entry.name,
      nameSource: 'auto-catalog',
      confidence,
      matchScorePct: Math.round(best.score * 100),
      signatureHash,
      topMonsters,
      monsterWeights,
      weightedBy,
      totalKills,
      isShortSample: false,
      typicalBox: best.entry.typicalBox,
    };
  }

  // 4. Fallback: dominant monsters (>= 70% combined weight for top 1–2) or mixed session
  const topTwoShare = (items[0]?.share ?? 0) + (items[1]?.share ?? 0);
  if (topTwoShare >= 0.7) {
    const fallbackName =
      items.length === 1 || (items[0]?.share ?? 0) >= 0.75
        ? items[0].name
        : `${items[0].name} + ${items[1].name}`;
    return {
      huntKey: signatureHash,
      spotId: null,
      displayName: fallbackName,
      nameSource: 'auto-dominant',
      confidence: 'low',
      matchScorePct: Math.round(topTwoShare * 100),
      signatureHash,
      topMonsters,
      monsterWeights,
      weightedBy,
      totalKills,
      isShortSample: false,
    };
  }

  return {
    huntKey: signatureHash,
    spotId: null,
    displayName: `${items[0].name} · Mista`,
    nameSource: 'mixed-session',
    confidence: 'low',
    matchScorePct: Math.round((items[0]?.share ?? 0) * 100),
    signatureHash,
    topMonsters,
    monsterWeights,
    weightedBy,
    totalKills,
    isShortSample: false,
  };
}

/**
 * Protects user-renamed metadata from ever being overwritten by automated re-analysis.
 */
export function resolveHuntMetaPreservingUserName<
  T extends { nameSource: HuntNameSource; displayName: string },
>(
  existing: { nameSource: HuntNameSource; displayName: string } | null | undefined,
  incoming: T,
): T | { nameSource: HuntNameSource; displayName: string } {
  if (existing && existing.nameSource === 'user-renamed') {
    return existing;
  }
  return incoming;
}
