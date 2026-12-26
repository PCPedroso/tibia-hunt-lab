import type { PlanTier } from '@/lib/plans';

export type StorageScope = 'local-only' | 'local-now-cloud-pro';

export type StorageCapabilityId =
  | 'user-settings'
  | 'hunt-aliases'
  | 'report-hunt-links'
  | 'hunt-rtc-profiles'
  | 'hunt-aggregates'
  | 'creature-bestiary-cache'
  | 'hunt-match-scores'
  | 'equipment-loadouts'
  | 'equipment-recommender-prefs';

export interface StorageCapabilitySpec {
  id: StorageCapabilityId;
  storage: StorageScope;
  minCloudTier: 'pro' | 'elite' | null;
  localStorageKey: string | null;
  scopedByUid: boolean;
  plannedFirestorePath: string | null;
  status: 'cache-only' | 'ready-for-sync' | 'memory-only';
  notes: string;
}

export const STORAGE_CAPABILITIES: Record<
  StorageCapabilityId,
  StorageCapabilitySpec
> = {
  'user-settings': {
    id: 'user-settings',
    storage: 'local-now-cloud-pro',
    minCloudTier: 'pro',
    localStorageKey: 'thl-user-settings-v1',
    scopedByUid: true,
    plannedFirestorePath: 'users/{uid}/preferences/settings',
    status: 'ready-for-sync',
    notes: 'Already gated by canSyncUserSettingsToCloud(planTier) in lib/userSettings.ts.',
  },
  'hunt-aliases': {
    id: 'hunt-aliases',
    storage: 'local-now-cloud-pro',
    minCloudTier: 'pro',
    localStorageKey: 'thl-hunt-aliases-v1',
    scopedByUid: true,
    plannedFirestorePath: 'users/{uid}/huntAliases/{signatureHash}',
    status: 'ready-for-sync',
    notes:
      'Small account-wide mapping of monster signature -> user-confirmed hunt name. High value across devices.',
  },
  'report-hunt-links': {
    id: 'report-hunt-links',
    storage: 'local-now-cloud-pro',
    minCloudTier: 'pro',
    localStorageKey: 'thl-report-hunt-meta-v1',
    scopedByUid: true,
    plannedFirestorePath: 'users/{uid}/simulations/{reportSimId} (optional fields) or users/{uid}/huntMeta/reports',
    status: 'ready-for-sync',
    notes:
      'Local metadata linking reportId to recognized hunt spot, confidence, and userRenamed lock. Keep compact to respect Firestore rules expression budget.',
  },
  'hunt-rtc-profiles': {
    id: 'hunt-rtc-profiles',
    storage: 'local-now-cloud-pro',
    minCloudTier: 'pro',
    localStorageKey: 'thl-rtc-hunt-profiles-v1',
    scopedByUid: true,
    plannedFirestorePath: 'users/{uid}/rtcHuntProfiles/{huntKey}',
    status: 'ready-for-sync',
    notes:
      'Local RTC Caster draft profiles derived from KilledMonsters + Bestiary. Separate from official PLAN_LIMITS combat simulations until promoted.',
  },
  'hunt-aggregates': {
    id: 'hunt-aggregates',
    storage: 'local-now-cloud-pro',
    minCloudTier: 'pro',
    localStorageKey: 'thl-hunt-aggregates-v1',
    scopedByUid: true,
    plannedFirestorePath: 'users/{uid}/huntAggregates/{huntKey}',
    status: 'ready-for-sync',
    notes:
      'Planned: rolling XP/h, profit/h, kills/h, and cumulative bestiary progress per hunt. Product may tighten minCloudTier to elite later.',
  },
  'creature-bestiary-cache': {
    id: 'creature-bestiary-cache',
    storage: 'local-only',
    minCloudTier: null,
    localStorageKey: 'thl-creature-bestiary-cache-v1',
    scopedByUid: false,
    plannedFirestorePath: null,
    status: 'cache-only',
    notes:
      'Public TibiaWiki bestiary cache (14d TTL, rebuildable). Never sync per user to Firestore to avoid wasting quota.',
  },
  'hunt-match-scores': {
    id: 'hunt-match-scores',
    storage: 'local-only',
    minCloudTier: null,
    localStorageKey: null,
    scopedByUid: false,
    plannedFirestorePath: null,
    status: 'memory-only',
    notes:
      'Intermediate matching scores and rankings are deterministic and recomputed in memory.',
  },
  'equipment-loadouts': {
    id: 'equipment-loadouts',
    storage: 'local-now-cloud-pro',
    minCloudTier: 'pro',
    localStorageKey: 'thl-equipment-loadouts-v1',
    scopedByUid: false,
    plannedFirestorePath: 'users/{uid}/equipmentLoadouts/{slotId}',
    status: 'ready-for-sync',
    notes: 'Tech debt: currently not scoped by :uid in localStorage.',
  },
  'equipment-recommender-prefs': {
    id: 'equipment-recommender-prefs',
    storage: 'local-now-cloud-pro',
    minCloudTier: 'pro',
    localStorageKey: 'thl-equipment-recommender-prefs-v1',
    scopedByUid: false,
    plannedFirestorePath: 'users/{uid}/preferences/equipmentRecommender',
    status: 'ready-for-sync',
    notes: 'Tech debt: currently not scoped by :uid in localStorage.',
  },
};

export const STORAGE_CAPABILITY_LIST: StorageCapabilitySpec[] =
  Object.values(STORAGE_CAPABILITIES);

export function buildScopedStorageKey(
  baseKey: string,
  uid?: string | null,
): string {
  const cleanUid = typeof uid === 'string' ? uid.trim() : '';
  return cleanUid ? `${baseKey}:${cleanUid}` : `${baseKey}:visitor`;
}

export function canSyncCapabilityToCloud(
  capabilityId: StorageCapabilityId,
  planTier: PlanTier,
): boolean {
  const spec = STORAGE_CAPABILITIES[capabilityId];
  if (spec.storage !== 'local-now-cloud-pro' || !spec.minCloudTier) {
    return false;
  }
  if (spec.minCloudTier === 'elite') {
    return planTier === 'elite';
  }
  return planTier === 'pro' || planTier === 'elite';
}
