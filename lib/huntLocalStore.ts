import type {
  ElementSensitivities,
  ElementalWeaponType,
  RtcPrioritySlot,
  VocationId,
} from '@/lib/spells';
import type { HuntRotationIneffectiveAlert } from '@/lib/creatures';

export const HUNT_LOCAL_STORE_EVENT = 'thl:hunt-local-store-changed';

export type HuntNameSource =
  | 'user-renamed'
  | 'auto-catalog'
  | 'dominant-monster'
  | 'short-sample'
  | 'mixed-session';

export type HuntConfidence = 'high' | 'medium' | 'low';

export interface ReportHuntMetaEntry {
  huntKey: string;
  displayName: string;
  nameSource: HuntNameSource;
  confidence: HuntConfidence;
  matchScorePct: number;
  weightedBy: 'hp' | 'kills';
  signatureHash: string;
  monsterWeights: Record<string, number>;
  typicalBox?: number;
  updatedAtMs: number;
}

export interface HuntAliasEntry {
  signatureHash: string;
  displayName: string;
  monsterKeys: string[];
  monsterWeights: Record<string, number>;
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

function scopeKey(base: string, userId?: string | null): string {
  const cleanUser = userId?.trim();
  return cleanUser ? `${base}:${cleanUser}` : `${base}:guest`;
}

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

function readJsonRecord<T>(key: string): Record<string, T> {
  if (!isBrowser()) return {};
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, T>;
  } catch {
    return {};
  }
}

function writeJsonRecord<T>(key: string, value: Record<string, T>): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    window.dispatchEvent(new CustomEvent(HUNT_LOCAL_STORE_EVENT));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function readReportHuntMetaMap(
  userId?: string | null,
): Record<string, ReportHuntMetaEntry> {
  return readJsonRecord<ReportHuntMetaEntry>(
    scopeKey('thl-report-hunt-meta-v1', userId),
  );
}

export function saveReportHuntMeta(
  reportId: string,
  entry: ReportHuntMetaEntry,
  userId?: string | null,
  options?: { preserveUserRenamed?: boolean },
): ReportHuntMetaEntry {
  const key = scopeKey('thl-report-hunt-meta-v1', userId);
  const current = readJsonRecord<ReportHuntMetaEntry>(key);
  const existing = current[reportId];
  if (
    options?.preserveUserRenamed !== false &&
    existing?.nameSource === 'user-renamed' &&
    entry.nameSource !== 'user-renamed'
  ) {
    return existing;
  }
  const next: ReportHuntMetaEntry = {
    ...entry,
    updatedAtMs: entry.updatedAtMs || Date.now(),
  };
  current[reportId] = next;
  writeJsonRecord(key, current);
  return next;
}

export function removeReportHuntMeta(
  reportId: string,
  userId?: string | null,
): void {
  const key = scopeKey('thl-report-hunt-meta-v1', userId);
  const current = readJsonRecord<ReportHuntMetaEntry>(key);
  if (!(reportId in current)) return;
  delete current[reportId];
  writeJsonRecord(key, current);
}

export function pruneOrphanedReportHuntMeta(
  validReportIds: string[],
  userId?: string | null,
): void {
  const key = scopeKey('thl-report-hunt-meta-v1', userId);
  const current = readJsonRecord<ReportHuntMetaEntry>(key);
  const allowed = new Set(validReportIds);
  let changed = false;
  for (const id of Object.keys(current)) {
    if (!allowed.has(id)) {
      delete current[id];
      changed = true;
    }
  }
  if (changed) {
    writeJsonRecord(key, current);
  }
}

export function readHuntAliases(
  userId?: string | null,
): HuntAliasEntry[] {
  const record = readJsonRecord<HuntAliasEntry>(
    scopeKey('thl-hunt-aliases-v1', userId),
  );
  return Object.values(record).filter(
    (entry): entry is HuntAliasEntry =>
      Boolean(entry && typeof entry.signatureHash === 'string' && entry.displayName),
  );
}

export function upsertHuntAlias(
  alias: HuntAliasEntry,
  userId?: string | null,
): HuntAliasEntry {
  const key = scopeKey('thl-hunt-aliases-v1', userId);
  const current = readJsonRecord<HuntAliasEntry>(key);
  const next: HuntAliasEntry = {
    ...alias,
    updatedAtMs: alias.updatedAtMs || Date.now(),
  };
  current[alias.signatureHash] = next;
  writeJsonRecord(key, current);
  return next;
}

export function readLocalRtcHuntProfiles(
  userId?: string | null,
): Record<string, LocalRtcHuntProfile> {
  return readJsonRecord<LocalRtcHuntProfile>(
    scopeKey('thl-rtc-hunt-profiles-v1', userId),
  );
}

export function upsertLocalRtcHuntProfile(
  profile: LocalRtcHuntProfile,
  userId?: string | null,
): LocalRtcHuntProfile {
  const key = scopeKey('thl-rtc-hunt-profiles-v1', userId);
  const current = readJsonRecord<LocalRtcHuntProfile>(key);
  const next: LocalRtcHuntProfile = {
    ...profile,
    updatedAtMs: profile.updatedAtMs || Date.now(),
  };
  current[profile.huntKey] = next;
  writeJsonRecord(key, current);
  return next;
}
