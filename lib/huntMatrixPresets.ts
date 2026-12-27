import {
  type CreatureBestiaryInfo,
  computeHuntBestiarySummary,
  normalizeCreatureLookupKey,
} from '@/lib/creatures';
import type { ReportHuntMetaEntry } from '@/lib/huntLocalStore';
import {
  type HuntAliasEntry,
  type HuntNameSource,
  recognizeHuntFromMonsters,
} from '@/lib/huntRecognizer';
import type { RealHuntReport, ReportMonsterEntry } from '@/lib/realReports';
import type { ElementSensitivities } from '@/lib/spells';
import type { RubinotHuntRecord } from '@/lib/firebase/huntCatalogSync';

export const HUNT_MATRIX_PRESET_PREFIX = 'hunt:';
export const HUNT_FINDER_CATALOG_PREFIX = 'catalog:';

export interface CatalogHuntMeta {
  location: string;
  minLevel: number;
  xpPerHourMin: number;
  xpPerHourMax: number;
  lootPerHourMin: number;
  lootPerHourMax: number;
  captureTimestamp?: string;
}

export interface DerivedHuntCreatureBreakdown {
  name: string;
  count: number;
  hp: number | null;
  totalHp: number;
  weightPct: number;
  matched: boolean;
}

export interface DerivedHuntMatrixPreset {
  id: string;
  huntKey: string;
  displayName: string;
  nameSource: HuntNameSource;
  reportCount: number;
  characterCount: number;
  totalKills: number;
  matchedCreatures: number;
  totalCreatures: number;
  weightedElements: ElementSensitivities;
  weightedMitigationPct: number;
  bestElements: Array<{ element: keyof ElementSensitivities; pct: number }>;
  avoidElements: Array<{ element: keyof ElementSensitivities; pct: number }>;
  topCreatures: Array<{ name: string; count: number }>;
  breakdown: DerivedHuntCreatureBreakdown[];
  latestReportAtMs: number;
  /** Distinguishes real JSON report hunts from Hunt Finder catalog reference entries. */
  sourceKind?: 'real-reports' | 'hunt-finder-catalog';
  catalogMeta?: CatalogHuntMeta;
}

export interface BuildHuntMatrixPresetsInput {
  reports: RealHuntReport[];
  creatureMap: Record<string, CreatureBestiaryInfo>;
  reportHuntMetaMap: Record<string, ReportHuntMetaEntry>;
  userAliases: HuntAliasEntry[];
}

export function isDerivedHuntPresetId(presetId: string): boolean {
  return (
    presetId.startsWith(HUNT_MATRIX_PRESET_PREFIX) ||
    presetId.startsWith(HUNT_FINDER_CATALOG_PREFIX)
  );
}

export function isCatalogHuntPresetId(presetId: string): boolean {
  return presetId.startsWith(HUNT_FINDER_CATALOG_PREFIX);
}

/**
 * Converts a verified Hunt Finder catalog entry into an HP-weighted matrix preset
 * (count = 1 per listed creature, clearly marked as reference/prep — not real session kills).
 */
export function buildCatalogHuntMatrixPreset(
  record: RubinotHuntRecord,
  creatureMap: Record<string, CreatureBestiaryInfo>,
): DerivedHuntMatrixPreset {
  const monsters: ReportMonsterEntry[] = record.creatures.map((name) => ({
    name,
    count: 1,
  }));

  const summary = computeHuntBestiarySummary(monsters, creatureMap, 1, 0, 0);

  const totalWeight = summary.rows.reduce(
    (acc, r) => acc + (r.bestiary ? Math.max(1, r.totalHp) : 0),
    0,
  );

  const sortedRows = [...summary.rows].sort((a, b) => b.totalHp - a.totalHp);
  const topCreatures = sortedRows.slice(0, 3).map((r) => ({ name: r.name, count: 1 }));

  const breakdown: DerivedHuntCreatureBreakdown[] = sortedRows.map((r) => ({
    name: r.bestiary?.canonicalName || r.name,
    count: 1,
    hp: r.bestiary?.hp ?? null,
    totalHp: r.totalHp,
    weightPct:
      r.bestiary && totalWeight > 0
        ? (Math.max(1, r.totalHp) / totalWeight) * 100
        : 0,
    matched: Boolean(r.bestiary),
  }));

  return {
    id: `${HUNT_FINDER_CATALOG_PREFIX}${record.id}`,
    huntKey: record.id,
    displayName: record.name,
    nameSource: 'auto-catalog',
    reportCount: 0,
    characterCount: 0,
    totalKills: record.creatures.length,
    matchedCreatures: summary.matchedCount,
    totalCreatures: summary.totalCreatures,
    weightedElements: summary.weightedElements,
    weightedMitigationPct: summary.weightedMitigationPct,
    bestElements: summary.bestElements,
    avoidElements: summary.avoidElements,
    topCreatures,
    breakdown,
    latestReportAtMs: record.updatedAtMs ?? record.createdAtMs ?? 0,
    sourceKind: 'hunt-finder-catalog',
    catalogMeta: {
      location: record.location,
      minLevel: record.minLevel,
      xpPerHourMin: record.xpPerHourMin,
      xpPerHourMax: record.xpPerHourMax,
      lootPerHourMin: record.lootPerHourMin,
      lootPerHourMax: record.lootPerHourMax,
      captureTimestamp: record.captureTimestamp,
    },
  };
}

export function collectUniqueReportMonsterNames(
  reports: RealHuntReport[],
): string[] {
  const seen = new Set<string>();
  const names: string[] = [];

  for (const report of reports) {
    for (const entry of report.killedMonsters ?? []) {
      if (!entry || typeof entry.name !== 'string') continue;
      const clean = entry.name.trim();
      if (!clean) continue;
      const key = normalizeCreatureLookupKey(clean);
      if (seen.has(key)) continue;
      seen.add(key);
      names.push(clean);
    }
  }

  return names;
}

interface MutableHuntGroup {
  huntKey: string;
  displayName: string;
  nameSource: HuntNameSource;
  reportCount: number;
  characterKeys: Set<string>;
  totalKills: number;
  totalDurationSeconds: number;
  totalActualDamage: number;
  totalActualRawXp: number;
  latestReportAtMs: number;
  latestNameUpdatedAtMs: number;
  monsters: Map<string, { name: string; count: number }>;
}

function getNameSourcePriority(source: HuntNameSource): number {
  switch (source) {
    case 'user-renamed':
      return 5;
    case 'auto-catalog':
      return 4;
    case 'auto-dominant':
      return 3;
    case 'mixed-session':
      return 2;
    case 'short-sample':
      return 1;
    default:
      return 0;
  }
}

export function buildDerivedHuntMatrixPresets(
  input: BuildHuntMatrixPresetsInput,
): DerivedHuntMatrixPreset[] {
  const { reports, creatureMap, reportHuntMetaMap, userAliases } = input;
  if (!reports || reports.length === 0) return [];

  const aliasByHash = new Map<string, HuntAliasEntry>();
  for (const alias of userAliases) {
    if (alias?.signatureHash && alias.displayName) {
      aliasByHash.set(alias.signatureHash, alias);
    }
  }

  const groups = new Map<string, MutableHuntGroup>();
  const groupKeyBySignature = new Map<string, string>();

  for (const report of reports) {
    const validMonsters = (report.killedMonsters ?? []).filter(
      (m) =>
        m &&
        typeof m.name === 'string' &&
        m.name.trim().length > 0 &&
        Number.isFinite(m.count) &&
        m.count > 0,
    );
    if (validMonsters.length === 0) continue;

    const existingMeta = reportHuntMetaMap[report.id];
    const recognized = recognizeHuntFromMonsters({
      killedMonsters: validMonsters,
      durationSeconds: report.durationSeconds,
      creatureMap,
      userAliases,
    });

    let huntKey: string;
    let displayName: string;
    let nameSource: HuntNameSource;
    let signatureHash = '';
    let nameUpdatedAtMs = 0;

    if (existingMeta?.nameSource === 'user-renamed') {
      const latestAlias = aliasByHash.get(existingMeta.signatureHash);
      huntKey = existingMeta.huntKey || existingMeta.signatureHash;
      displayName = latestAlias?.displayName || existingMeta.displayName;
      nameSource = 'user-renamed';
      signatureHash = existingMeta.signatureHash;
      nameUpdatedAtMs = Math.max(
        existingMeta.updatedAtMs || 0,
        latestAlias?.updatedAtMs || 0,
      );
    } else if (recognized) {
      huntKey = recognized.huntKey;
      displayName = recognized.displayName;
      nameSource = recognized.nameSource;
      signatureHash = recognized.signatureHash;
      nameUpdatedAtMs = aliasByHash.get(recognized.signatureHash)?.updatedAtMs || 0;
    } else if (existingMeta) {
      huntKey = existingMeta.huntKey;
      displayName = existingMeta.displayName;
      nameSource = existingMeta.nameSource;
      signatureHash = existingMeta.signatureHash;
      nameUpdatedAtMs = existingMeta.updatedAtMs || 0;
    } else {
      continue;
    }

    if (!huntKey || !displayName.trim()) continue;

    const existingGroupKeyForSig = signatureHash
      ? groupKeyBySignature.get(signatureHash)
      : undefined;
    if (existingGroupKeyForSig && existingGroupKeyForSig !== huntKey) {
      const existingGroup = groups.get(existingGroupKeyForSig);
      if (
        existingGroup &&
        getNameSourcePriority(existingGroup.nameSource) >=
          getNameSourcePriority(nameSource)
      ) {
        huntKey = existingGroupKeyForSig;
      } else if (existingGroup) {
        groups.delete(existingGroupKeyForSig);
        existingGroup.huntKey = huntKey;
        existingGroup.displayName = displayName.trim();
        existingGroup.nameSource = nameSource;
        existingGroup.latestNameUpdatedAtMs = nameUpdatedAtMs;
        groups.set(huntKey, existingGroup);
      }
    }

    if (signatureHash) {
      groupKeyBySignature.set(signatureHash, huntKey);
    }

    let group = groups.get(huntKey);
    if (!group) {
      group = {
        huntKey,
        displayName: displayName.trim(),
        nameSource,
        reportCount: 0,
        characterKeys: new Set<string>(),
        totalKills: 0,
        totalDurationSeconds: 0,
        totalActualDamage: 0,
        totalActualRawXp: 0,
        latestReportAtMs: 0,
        latestNameUpdatedAtMs: nameUpdatedAtMs,
        monsters: new Map<string, { name: string; count: number }>(),
      };
      groups.set(huntKey, group);
    } else {
      const currentPrio = getNameSourcePriority(group.nameSource);
      const nextPrio = getNameSourcePriority(nameSource);
      if (
        nextPrio > currentPrio ||
        (nextPrio === currentPrio && nameUpdatedAtMs >= group.latestNameUpdatedAtMs)
      ) {
        group.displayName = displayName.trim();
        group.nameSource = nameSource;
        group.latestNameUpdatedAtMs = nameUpdatedAtMs;
      }
    }

    group.reportCount += 1;
    const charKey =
      report.characterSlotId?.trim() ||
      report.characterName?.trim().toLowerCase() ||
      'unassigned';
    group.characterKeys.add(charKey);
    group.totalDurationSeconds += Math.max(0, report.durationSeconds || 0);
    group.totalActualDamage += Math.max(0, report.damage || 0);
    group.totalActualRawXp += Math.max(0, report.rawXpGain || 0);
    group.latestReportAtMs = Math.max(
      group.latestReportAtMs,
      report.createdAtMs || 0,
    );

    for (const entry of validMonsters) {
      const key = normalizeCreatureLookupKey(entry.name);
      const bestiary = creatureMap[key];
      const canonicalName = bestiary?.canonicalName || entry.name.trim();
      const existing = group.monsters.get(key);
      if (existing) {
        existing.count += entry.count;
        if (bestiary?.canonicalName) {
          existing.name = bestiary.canonicalName;
        }
      } else {
        group.monsters.set(key, { name: canonicalName, count: entry.count });
      }
      group.totalKills += entry.count;
    }
  }

  const presets: DerivedHuntMatrixPreset[] = [];

  for (const group of groups.values()) {
    const aggregatedMonsters: ReportMonsterEntry[] = Array.from(
      group.monsters.values(),
    );
    const summary = computeHuntBestiarySummary(
      aggregatedMonsters,
      creatureMap,
      Math.max(1, group.totalDurationSeconds),
      group.totalActualDamage,
      group.totalActualRawXp,
    );

    const totalWeight = summary.rows.reduce(
      (acc, r) => acc + (r.bestiary ? Math.max(1, r.totalHp) : 0),
      0,
    );

    const sortedRows = [...summary.rows].sort((a, b) => {
      if (b.totalHp !== a.totalHp) return b.totalHp - a.totalHp;
      return b.count - a.count;
    });

    const topCreatures = sortedRows
      .slice(0, 3)
      .map((r) => ({ name: r.name, count: r.count }));

    const breakdown: DerivedHuntCreatureBreakdown[] = sortedRows.map((r) => ({
      name: r.bestiary?.canonicalName || r.name,
      count: r.count,
      hp: r.bestiary?.hp ?? null,
      totalHp: r.totalHp,
      weightPct:
        r.bestiary && totalWeight > 0
          ? (Math.max(1, r.totalHp) / totalWeight) * 100
          : 0,
      matched: Boolean(r.bestiary),
    }));

    presets.push({
      id: `${HUNT_MATRIX_PRESET_PREFIX}${group.huntKey}`,
      huntKey: group.huntKey,
      displayName: group.displayName,
      nameSource: group.nameSource,
      reportCount: group.reportCount,
      characterCount: group.characterKeys.size,
      totalKills: group.totalKills,
      matchedCreatures: summary.matchedCount,
      totalCreatures: summary.totalCreatures,
      weightedElements: summary.weightedElements,
      weightedMitigationPct: summary.weightedMitigationPct,
      bestElements: summary.bestElements,
      avoidElements: summary.avoidElements,
      topCreatures,
      breakdown,
      latestReportAtMs: group.latestReportAtMs,
      sourceKind: 'real-reports',
    });
  }

  return presets.sort((a, b) => {
    const aRenamed = a.nameSource === 'user-renamed' ? 1 : 0;
    const bRenamed = b.nameSource === 'user-renamed' ? 1 : 0;
    if (bRenamed !== aRenamed) return bRenamed - aRenamed;
    if (b.totalKills !== a.totalKills) return b.totalKills - a.totalKills;
    return b.latestReportAtMs - a.latestReportAtMs;
  });
}
