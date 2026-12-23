import type {
  KnightMeleeClass,
  PaladinWeaponClass,
  PlaystyleMode,
  UpgradeFocus,
} from '@/lib/equipment-recommender';
import type { LocaleId } from '@/lib/i18n/types';
import type { PlanTier } from '@/lib/plans';
import { formatGpCompact, formatNumber } from '@/lib/potions';

export type ItemSpriteStyle = 'custom' | 'tibia';
export type GoldDisplayFormat = 'compact' | 'exact';
export type DefaultSupplyPriceSource = 'npc' | 'market';
export type ReportTitleTimeRef = 'start' | 'end' | 'range';
export type LocalCacheTarget = 'settings' | 'loadouts' | 'recommender' | 'creatures';

export interface UserSettings {
  itemSpriteStyle: ItemSpriteStyle;
  goldFormat: GoldDisplayFormat;
  autoSyncEquipmentBonuses: boolean;
  defaultRecommenderFocus: UpgradeFocus;
  defaultRecommenderPlaystyle: PlaystyleMode;
  defaultKnightWeaponClass: KnightMeleeClass;
  defaultPaladinWeaponClass: PaladinWeaponClass;
  defaultSupplyPriceSource: DefaultSupplyPriceSource;
  defaultRtcHumanDelaySec: number;
  defaultHuntMinutes: number;
  defaultImageImportFolder: string;
  defaultHuntSessionImportFolder: string;
  reportTitleTimeRef: ReportTitleTimeRef;
}

export const USER_SETTINGS_STORAGE_KEY = 'thl-user-settings-v1';
export const USER_SETTINGS_STORAGE_EVENT = 'thl-user-settings-storage';

export function getUserSettingsStorageKey(uid?: string | null): string {
  const cleanUid = typeof uid === 'string' ? uid.trim() : '';
  return cleanUid ? `${USER_SETTINGS_STORAGE_KEY}:${cleanUid}` : USER_SETTINGS_STORAGE_KEY;
}

function sanitizeFolderPathString(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, 260);
}

export const DEFAULT_USER_SETTINGS: UserSettings = {
  itemSpriteStyle: 'tibia',
  goldFormat: 'compact',
  autoSyncEquipmentBonuses: false,
  defaultRecommenderFocus: 'defense',
  defaultRecommenderPlaystyle: 'solo',
  defaultKnightWeaponClass: 'sword',
  defaultPaladinWeaponClass: 'bow',
  defaultSupplyPriceSource: 'npc',
  defaultRtcHumanDelaySec: 0,
  defaultHuntMinutes: 60,
  defaultImageImportFolder: '',
  defaultHuntSessionImportFolder: '',
  reportTitleTimeRef: 'range',
};

export function sanitizeUserSettings(raw: unknown): UserSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_USER_SETTINGS };
  }
  const obj = raw as Partial<UserSettings>;

  const itemSpriteStyle: ItemSpriteStyle =
    obj.itemSpriteStyle === 'custom' ? 'custom' : 'tibia';

  const goldFormat: GoldDisplayFormat =
    obj.goldFormat === 'exact' ? 'exact' : 'compact';

  const autoSyncEquipmentBonuses = obj.autoSyncEquipmentBonuses === true;

  const defaultRecommenderFocus: UpgradeFocus =
    obj.defaultRecommenderFocus === 'attack' ||
    obj.defaultRecommenderFocus === 'healing'
      ? obj.defaultRecommenderFocus
      : 'defense';

  const defaultRecommenderPlaystyle: PlaystyleMode =
    obj.defaultRecommenderPlaystyle === 'party' ? 'party' : 'solo';

  const defaultKnightWeaponClass: KnightMeleeClass =
    obj.defaultKnightWeaponClass === 'axe' ||
    obj.defaultKnightWeaponClass === 'club'
      ? obj.defaultKnightWeaponClass
      : 'sword';

  const defaultPaladinWeaponClass: PaladinWeaponClass =
    obj.defaultPaladinWeaponClass === 'crossbow' ? 'crossbow' : 'bow';

  const defaultSupplyPriceSource: DefaultSupplyPriceSource =
    obj.defaultSupplyPriceSource === 'market' ? 'market' : 'npc';

  const rawDelay = Number(obj.defaultRtcHumanDelaySec);
  const defaultRtcHumanDelaySec = Number.isFinite(rawDelay)
    ? Math.max(0, Math.min(2, Number(rawDelay.toFixed(1))))
    : DEFAULT_USER_SETTINGS.defaultRtcHumanDelaySec;

  const rawMinutes = Number(obj.defaultHuntMinutes);
  const defaultHuntMinutes = Number.isFinite(rawMinutes)
    ? Math.max(15, Math.min(480, Math.round(rawMinutes)))
    : DEFAULT_USER_SETTINGS.defaultHuntMinutes;

  const defaultImageImportFolder = sanitizeFolderPathString(obj.defaultImageImportFolder);
  const defaultHuntSessionImportFolder = sanitizeFolderPathString(obj.defaultHuntSessionImportFolder);

  const reportTitleTimeRef: ReportTitleTimeRef =
    obj.reportTitleTimeRef === 'start' || obj.reportTitleTimeRef === 'end'
      ? obj.reportTitleTimeRef
      : 'range';

  return {
    itemSpriteStyle,
    goldFormat,
    autoSyncEquipmentBonuses,
    defaultRecommenderFocus,
    defaultRecommenderPlaystyle,
    defaultKnightWeaponClass,
    defaultPaladinWeaponClass,
    defaultSupplyPriceSource,
    defaultRtcHumanDelaySec,
    defaultHuntMinutes,
    defaultImageImportFolder,
    defaultHuntSessionImportFolder,
    reportTitleTimeRef,
  };
}

export function parseUserSettings(raw: string | null): UserSettings {
  if (!raw) return { ...DEFAULT_USER_SETTINGS };
  try {
    return sanitizeUserSettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_USER_SETTINGS };
  }
}

export function readUserSettingsFromStorage(uid?: string | null): UserSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_USER_SETTINGS };
  try {
    const key = getUserSettingsStorageKey(uid);
    return parseUserSettings(window.localStorage.getItem(key));
  } catch {
    return { ...DEFAULT_USER_SETTINGS };
  }
}

export function writeUserSettingsToStorage(next: UserSettings, uid?: string | null): void {
  if (typeof window === 'undefined') return;
  const clean = sanitizeUserSettings(next);
  try {
    const key = getUserSettingsStorageKey(uid);
    window.localStorage.setItem(key, JSON.stringify(clean));
    window.dispatchEvent(new Event(USER_SETTINGS_STORAGE_EVENT));
  } catch {
    // Ignore localStorage quota errors
  }
}

export function updateUserSettingsInStorage(
  patch: Partial<UserSettings>,
  uid?: string | null,
): UserSettings {
  const current = readUserSettingsFromStorage(uid);
  const next = sanitizeUserSettings({ ...current, ...patch });
  writeUserSettingsToStorage(next, uid);
  return next;
}

export function resetUserSettingsInStorage(uid?: string | null): UserSettings {
  const next = { ...DEFAULT_USER_SETTINGS };
  writeUserSettingsToStorage(next, uid);
  return next;
}

/**
 * Cloud sync for UserSettings is gated to Pro and Elite accounts.
 * Currently UserSettings remains in browser localStorage; when billing/plans launch,
 * Firestore rules and workspaceSync must enforce `planTier in ['pro', 'elite']`.
 */
export function canSyncUserSettingsToCloud(planTier: PlanTier): boolean {
  return planTier === 'pro' || planTier === 'elite';
}

export function formatGoldByPreference(
  gp: number,
  format: GoldDisplayFormat,
  locale: LocaleId = 'pt-BR',
): string {
  if (format === 'exact') {
    return `${formatNumber(Math.round(Number.isFinite(gp) ? gp : 0), 0, locale)} gp`;
  }
  return formatGpCompact(gp, locale);
}

export interface LocalCacheDiagnostics {
  equippedLoadoutProfiles: number;
  recommenderProfiles: number;
  skippedRecommenderItems: number;
  cachedCreaturesCount: number;
}

export function getLocalCacheDiagnostics(): LocalCacheDiagnostics {
  if (typeof window === 'undefined') {
    return {
      equippedLoadoutProfiles: 0,
      recommenderProfiles: 0,
      skippedRecommenderItems: 0,
      cachedCreaturesCount: 0,
    };
  }

  let equippedLoadoutProfiles = 0;
  let recommenderProfiles = 0;
  let skippedRecommenderItems = 0;
  let cachedCreaturesCount = 0;

  try {
    const loadoutsRaw = window.localStorage.getItem('thl-equipment-loadouts-v1');
    if (loadoutsRaw) {
      const parsed = JSON.parse(loadoutsRaw) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object') {
        equippedLoadoutProfiles = Object.keys(parsed).length;
      }
    }
  } catch {
    // ignore malformed storage
  }

  try {
    const recRaw = window.localStorage.getItem('thl-equipment-recommender-prefs-v1');
    if (recRaw) {
      const parsed = JSON.parse(recRaw) as Record<string, { skippedItemIds?: unknown[] }>;
      if (parsed && typeof parsed === 'object') {
        const entries = Object.values(parsed);
        recommenderProfiles = entries.length;
        skippedRecommenderItems = entries.reduce(
          (sum, entry) =>
            sum + (Array.isArray(entry?.skippedItemIds) ? entry.skippedItemIds.length : 0),
          0,
        );
      }
    }
  } catch {
    // ignore malformed storage
  }

  try {
    const creaturesRaw = window.localStorage.getItem('thl-creature-bestiary-cache-v1');
    if (creaturesRaw) {
      const parsed = JSON.parse(creaturesRaw) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object') {
        cachedCreaturesCount = Object.keys(parsed).length;
      }
    }
  } catch {
    // ignore malformed storage
  }

  return {
    equippedLoadoutProfiles,
    recommenderProfiles,
    skippedRecommenderItems,
    cachedCreaturesCount,
  };
}

export function clearSelectiveLocalCache(target: LocalCacheTarget): void {
  if (typeof window === 'undefined') return;
  try {
    if (target === 'settings') {
      resetUserSettingsInStorage();
      return;
    }
    if (target === 'loadouts') {
      window.localStorage.removeItem('thl-equipment-loadouts-v1');
      window.dispatchEvent(new Event('thl-equipment-loadouts-storage'));
      return;
    }
    if (target === 'recommender') {
      window.localStorage.removeItem('thl-equipment-recommender-prefs-v1');
      window.dispatchEvent(new Event('thl-equipment-recommender-prefs-storage'));
      return;
    }
    if (target === 'creatures') {
      window.localStorage.removeItem('thl-creature-bestiary-cache-v1');
    }
  } catch {
    // Ignore storage removal errors
  }
}
