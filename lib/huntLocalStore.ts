'use client';

import type {
  HuntAliasEntry,
  HuntConfidence,
  HuntNameSource,
  HuntRecognitionResult,
} from '@/lib/huntRecognizer';
import {
  STORAGE_CAPABILITIES,
  buildScopedStorageKey,
} from '@/lib/storageCapabilities';
import type {
  ElementSensitivities,
  ElementalWeaponType,
  RtcPrioritySlot,
  VocationId,
} from '@/lib/spells';
import type { HuntRotationIneffectiveAlert } from '@/lib/creatures';

export const HUNT_LOCAL_STORE_EVENT = 'thl-hunt-local-store-change';

const ALIASES_BASE_KEY = STORAGE_CAPABILITIES['hunt-aliases'].localStorageKey!;
const REPORT_META_BASE_KEY =
  STORAGE_CAPABILITIES['report-hunt-links'].localStorageKey!;
const RTC_PROFILES_BASE_KEY =
  STORAGE_CAPABILITIES['hunt-rtc-profiles'].localStorageKey!;

const MAX_ALIASES = 150;
const MAX_REPORT_META = 200;
const MAX_RTC_PROFILES = 100;

export interface ReportHuntMetaEntry {
  reportId: string;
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
  updatedAtMs: number;
}

export interface LocalRtcHuntProfile {
  huntKey: string;
  displayName: string;
  vocation: VocationId;
  rotationMode: 'rtc' | 'fixed';
  weightedElements: ElementSensitivities;
  weightedMitigationPct: number;
  maxMonsterDmg: number;
  suggestedSpellSlots: RtcPrioritySlot[];
  suggestedRuneSlots: RtcPrioritySlot[];
  suggestedOrderNames: string[];
  suggestedDpsAoe: number;
  suggestedGpPerHour: number;
  suggestedKnightWeaponElement: ElementalWeaponType | null;
  ineffectiveAlerts: HuntRotationIneffectiveAlert[];
  matchedCount: number;
  totalCreatures: number;
  pullAssumed: number;
  source: 'hunt-local-draft';
  updatedAtMs: number;
}

function emitStoreChange(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(HUNT_LOCAL_STORE_EVENT));
  }
}

function safeReadMap<T>(storageKey: string): Record<string, T> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, T>;
  } catch {
    return {};
  }
}

function safeWriteTrimmedMap<T extends { updatedAtMs: number }>(
  storageKey: string,
  map: Record<string, T>,
  maxEntries: number,
): void {
  if (typeof window === 'undefined') return;
  try {
    const entries = Object.entries(map);
    const finalMap =
      entries.length > maxEntries
        ? Object.fromEntries(
            entries
              .sort((a, b) => (a[1]?.updatedAtMs ?? 0) - (b[1]?.updatedAtMs ?? 0))
              .slice(entries.length - maxEntries),
          )
        : map;
    window.localStorage.setItem(storageKey, JSON.stringify(finalMap));
    emitStoreChange();
  } catch {
    // Ignore localStorage quota errors
  }
}

// --- Hunt Aliases ---

export function readHuntAliases(uid?: string | null): HuntAliasEntry[] {
  const key = buildScopedStorageKey(ALIASES_BASE_KEY, uid);
  const map = safeReadMap<HuntAliasEntry>(key);
  return Object.values(map).filter(
    (entry) =>
      entry &&
      typeof entry.signatureHash === 'string' &&
      typeof entry.displayName === 'string' &&
      entry.displayName.trim().length > 0 &&
      entry.monsterWeights &&
      typeof entry.monsterWeights === 'object',
  );
}

export function upsertHuntAlias(
  entry: HuntAliasEntry,
  uid?: string | null,
): void {
  const cleanName = entry.displayName.trim();
  if (!entry.signatureHash || !cleanName) return;
  const key = buildScopedStorageKey(ALIASES_BASE_KEY, uid);
  const map = safeReadMap<HuntAliasEntry>(key);
  map[entry.signatureHash] = {
    ...entry,
    displayName: cleanName.slice(0, 80),
    updatedAtMs: entry.updatedAtMs || Date.now(),
  };
  safeWriteTrimmedMap(key, map, MAX_ALIASES);
}

// --- Report Hunt Metadata ---

export function readReportHuntMetaMap(
  uid?: string | null,
): Record<string, ReportHuntMetaEntry> {
  const key = buildScopedStorageKey(REPORT_META_BASE_KEY, uid);
  return safeReadMap<ReportHuntMetaEntry>(key);
}

export function saveReportHuntMeta(
  reportId: string,
  result: HuntRecognitionResult,
  uid?: string | null,
  options?: { preserveUserRenamed?: boolean },
): ReportHuntMetaEntry {
  const key = buildScopedStorageKey(REPORT_META_BASE_KEY, uid);
  const map = safeReadMap<ReportHuntMetaEntry>(key);
  const existing = map[reportId];

  if (
    options?.preserveUserRenamed !== false &&
    existing &&
    existing.nameSource === 'user-renamed' &&
    result.nameSource !== 'user-renamed'
  ) {
    return existing;
  }

  const nextEntry: ReportHuntMetaEntry = {
    reportId,
    huntKey: result.huntKey,
    spotId: result.spotId,
    displayName: result.displayName,
    nameSource: result.nameSource,
    confidence: result.confidence,
    matchScorePct: result.matchScorePct,
    signatureHash: result.signatureHash,
    topMonsters: result.topMonsters,
    monsterWeights: result.monsterWeights,
    weightedBy: result.weightedBy,
    totalKills: result.totalKills,
    isShortSample: result.isShortSample,
    typicalBox: result.typicalBox,
    updatedAtMs: Date.now(),
  };

  map[reportId] = nextEntry;
  safeWriteTrimmedMap(key, map, MAX_REPORT_META);
  return nextEntry;
}

export function removeReportHuntMeta(
  reportId: string,
  uid?: string | null,
): void {
  const key = buildScopedStorageKey(REPORT_META_BASE_KEY, uid);
  const map = safeReadMap<ReportHuntMetaEntry>(key);
  if (!(reportId in map)) return;
  delete map[reportId];
  safeWriteTrimmedMap(key, map, MAX_REPORT_META);
}

export function pruneOrphanedReportHuntMeta(
  validReportIds: string[],
  uid?: string | null,
): number {
  const key = buildScopedStorageKey(REPORT_META_BASE_KEY, uid);
  const map = safeReadMap<ReportHuntMetaEntry>(key);
  const validSet = new Set(validReportIds);
  let removed = 0;
  for (const id of Object.keys(map)) {
    if (!validSet.has(id)) {
      delete map[id];
      removed += 1;
    }
  }
  if (removed > 0) {
    safeWriteTrimmedMap(key, map, MAX_REPORT_META);
  }
  return removed;
}

// --- Local RTC Caster Hunt Profiles ---

export function readLocalRtcHuntProfiles(
  uid?: string | null,
): Record<string, LocalRtcHuntProfile> {
  const key = buildScopedStorageKey(RTC_PROFILES_BASE_KEY, uid);
  return safeReadMap<LocalRtcHuntProfile>(key);
}

export function upsertLocalRtcHuntProfile(
  profile: LocalRtcHuntProfile,
  uid?: string | null,
): LocalRtcHuntProfile {
  const key = buildScopedStorageKey(RTC_PROFILES_BASE_KEY, uid);
  const map = safeReadMap<LocalRtcHuntProfile>(key);
  const cleanProfile: LocalRtcHuntProfile = {
    ...profile,
    displayName: profile.displayName.trim().slice(0, 80) || profile.huntKey,
    source: 'hunt-local-draft',
    updatedAtMs: Date.now(),
  };
  map[cleanProfile.huntKey] = cleanProfile;
  safeWriteTrimmedMap(key, map, MAX_RTC_PROFILES);
  return cleanProfile;
}

export function removeLocalRtcHuntProfile(
  huntKey: string,
  uid?: string | null,
): void {
  const key = buildScopedStorageKey(RTC_PROFILES_BASE_KEY, uid);
  const map = safeReadMap<LocalRtcHuntProfile>(key);
  if (!(huntKey in map)) return;
  delete map[huntKey];
  safeWriteTrimmedMap(key, map, MAX_RTC_PROFILES);
}

export function countScopedHuntCacheEntries(uid?: string | null): {
  huntAliasesCount: number;
  reportHuntMetaCount: number;
  rtcHuntProfilesCount: number;
} {
  return {
    huntAliasesCount: Object.keys(
      safeReadMap(buildScopedStorageKey(ALIASES_BASE_KEY, uid)),
    ).length,
    reportHuntMetaCount: Object.keys(
      safeReadMap(buildScopedStorageKey(REPORT_META_BASE_KEY, uid)),
    ).length,
    rtcHuntProfilesCount: Object.keys(
      safeReadMap(buildScopedStorageKey(RTC_PROFILES_BASE_KEY, uid)),
    ).length,
  };
}

export function clearScopedHuntCaches(uid?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(buildScopedStorageKey(ALIASES_BASE_KEY, uid));
    window.localStorage.removeItem(
      buildScopedStorageKey(REPORT_META_BASE_KEY, uid),
    );
    window.localStorage.removeItem(
      buildScopedStorageKey(RTC_PROFILES_BASE_KEY, uid),
    );
    emitStoreChange();
  } catch {
    // Ignore storage removal errors
  }
}
