import { beforeEach, describe, expect, it } from 'vitest';
import {
  EQUIPMENT_CATALOG_BY_SLOT,
  getEquipmentItem,
  resolveEquipmentSpriteSrc,
  shouldShowSpritePendingBadge,
} from '@/lib/equipment';
import { resolveOriginalPotionSpriteUrl } from '@/lib/potions';
import {
  DEFAULT_USER_SETTINGS,
  USER_SETTINGS_STORAGE_KEY,
  canSyncUserSettingsToCloud,
  clearSelectiveLocalCache,
  formatGoldByPreference,
  getLocalCacheDiagnostics,
  parseUserSettings,
  readUserSettingsFromStorage,
  resetUserSettingsInStorage,
  sanitizeUserSettings,
  updateUserSettingsInStorage,
  writeUserSettingsToStorage,
} from '@/lib/userSettings';

describe('lib/userSettings', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('starts with safe defaults including autoSyncEquipmentBonuses OFF and tibia sprites', () => {
    expect(DEFAULT_USER_SETTINGS.itemSpriteStyle).toBe('tibia');
    expect(DEFAULT_USER_SETTINGS.goldFormat).toBe('compact');
    expect(DEFAULT_USER_SETTINGS.autoSyncEquipmentBonuses).toBe(false);
    expect(DEFAULT_USER_SETTINGS.defaultRecommenderFocus).toBe('defense');
    expect(DEFAULT_USER_SETTINGS.defaultRecommenderPlaystyle).toBe('solo');
    expect(DEFAULT_USER_SETTINGS.defaultKnightWeaponClass).toBe('sword');
    expect(DEFAULT_USER_SETTINGS.defaultPaladinWeaponClass).toBe('bow');
    expect(DEFAULT_USER_SETTINGS.defaultSupplyPriceSource).toBe('npc');
    expect(DEFAULT_USER_SETTINGS.defaultRtcHumanDelaySec).toBe(0);
    expect(DEFAULT_USER_SETTINGS.defaultHuntMinutes).toBe(60);
    expect(DEFAULT_USER_SETTINGS.defaultImageImportFolder).toBe('');
    expect(DEFAULT_USER_SETTINGS.defaultHuntSessionImportFolder).toBe('');
    expect(DEFAULT_USER_SETTINGS.reportTitleTimeRef).toBe('range');
  });

  it('sanitizes malformed values and clamps numeric bounds safely', () => {
    expect(sanitizeUserSettings(null)).toEqual(DEFAULT_USER_SETTINGS);
    expect(parseUserSettings('{invalid json')).toEqual(DEFAULT_USER_SETTINGS);

    const sanitized = sanitizeUserSettings({
      itemSpriteStyle: 'custom',
      goldFormat: 'exact',
      autoSyncEquipmentBonuses: true,
      defaultRecommenderFocus: 'healing',
      defaultRecommenderPlaystyle: 'party',
      defaultKnightWeaponClass: 'axe',
      defaultPaladinWeaponClass: 'crossbow',
      defaultSupplyPriceSource: 'market',
      defaultRtcHumanDelaySec: 9.4,
      defaultHuntMinutes: 999,
      defaultImageImportFolder: '  C:\\Program Files (x86)\\RubinOT 2.0\\bin\\screenshots  ',
      defaultHuntSessionImportFolder: '  C:\\Program Files (x86)\\RubinOT 2.0\\bin  ',
      reportTitleTimeRef: 'start',
    });

    expect(sanitized).toEqual({
      itemSpriteStyle: 'custom',
      goldFormat: 'exact',
      autoSyncEquipmentBonuses: true,
      defaultRecommenderFocus: 'healing',
      defaultRecommenderPlaystyle: 'party',
      defaultKnightWeaponClass: 'axe',
      defaultPaladinWeaponClass: 'crossbow',
      defaultSupplyPriceSource: 'market',
      defaultRtcHumanDelaySec: 2,
      defaultHuntMinutes: 480,
      defaultImageImportFolder: 'C:\\Program Files (x86)\\RubinOT 2.0\\bin\\screenshots',
      defaultHuntSessionImportFolder: 'C:\\Program Files (x86)\\RubinOT 2.0\\bin',
      reportTitleTimeRef: 'start',
    });

    const lowClamped = sanitizeUserSettings({
      defaultRtcHumanDelaySec: -3,
      defaultHuntMinutes: 2,
      reportTitleTimeRef: 'invalid' as 'range',
    });
    expect(lowClamped.defaultRtcHumanDelaySec).toBe(0);
    expect(lowClamped.defaultHuntMinutes).toBe(15);
    expect(lowClamped.reportTitleTimeRef).toBe('range');
  });

  it('reads, writes, patches, and resets UserSettings in localStorage', () => {
    expect(readUserSettingsFromStorage()).toEqual(DEFAULT_USER_SETTINGS);

    writeUserSettingsToStorage({
      ...DEFAULT_USER_SETTINGS,
      itemSpriteStyle: 'custom',
      goldFormat: 'exact',
    });
    expect(window.localStorage.getItem(USER_SETTINGS_STORAGE_KEY)).toContain(
      '"itemSpriteStyle":"custom"',
    );
    expect(readUserSettingsFromStorage().goldFormat).toBe('exact');

    const updated = updateUserSettingsInStorage({ autoSyncEquipmentBonuses: true });
    expect(updated.itemSpriteStyle).toBe('custom');
    expect(updated.autoSyncEquipmentBonuses).toBe(true);

    const reset = resetUserSettingsInStorage();
    expect(reset).toEqual(DEFAULT_USER_SETTINGS);
    expect(readUserSettingsFromStorage()).toEqual(DEFAULT_USER_SETTINGS);
  });

  it('isolates UserSettings and default import folders per user UID', () => {
    updateUserSettingsInStorage(
      {
        defaultImageImportFolder: 'C:\\PrintsA',
        defaultHuntSessionImportFolder: 'C:\\SessionsA',
      },
      'user-alpha',
    );
    updateUserSettingsInStorage(
      {
        defaultImageImportFolder: 'D:\\PrintsB',
        defaultHuntSessionImportFolder: 'D:\\SessionsB',
      },
      'user-beta',
    );

    expect(readUserSettingsFromStorage('user-alpha').defaultImageImportFolder).toBe('C:\\PrintsA');
    expect(readUserSettingsFromStorage('user-beta').defaultImageImportFolder).toBe('D:\\PrintsB');
    expect(readUserSettingsFromStorage(null).defaultImageImportFolder).toBe('');
  });

  it('enforces Pro+ tier gate for future cloud sync eligibility', () => {
    expect(canSyncUserSettingsToCloud('visitor')).toBe(false);
    expect(canSyncUserSettingsToCloud('free')).toBe(false);
    expect(canSyncUserSettingsToCloud('pro')).toBe(true);
    expect(canSyncUserSettingsToCloud('elite')).toBe(true);
  });

  it('formats gold in compact or exact mode according to user preference', () => {
    const compactPt = formatGoldByPreference(125400, 'compact', 'pt-BR');
    const exactPt = formatGoldByPreference(125400, 'exact', 'pt-BR');
    expect(compactPt).toMatch(/125[,.]4k/);
    expect(exactPt).toBe('125.400 gp');
  });

  it('inspects and selectively clears browser cache buckets', () => {
    window.localStorage.setItem(
      'thl-equipment-loadouts-v1',
      JSON.stringify({ slot1: {}, slot2: {} }),
    );
    window.localStorage.setItem(
      'thl-equipment-recommender-prefs-v1',
      JSON.stringify({ slot1: { skippedItemIds: ['a', 'b'] } }),
    );
    window.localStorage.setItem(
      'thl-creature-bestiary-cache-v1',
      JSON.stringify({ roshamuul: {} }),
    );

    expect(getLocalCacheDiagnostics()).toEqual({
      equippedLoadoutProfiles: 2,
      recommenderProfiles: 1,
      skippedRecommenderItems: 2,
      cachedCreaturesCount: 1,
    });

    clearSelectiveLocalCache('loadouts');
    clearSelectiveLocalCache('recommender');
    clearSelectiveLocalCache('creatures');

    expect(getLocalCacheDiagnostics()).toEqual({
      equippedLoadoutProfiles: 0,
      recommenderProfiles: 0,
      skippedRecommenderItems: 0,
      cachedCreaturesCount: 0,
    });
  });

  it('resolves TibiaWiki original sprites for all equipment items and standard potions in tibia mode', () => {
    const allEquipment = Object.values(EQUIPMENT_CATALOG_BY_SLOT).flat();
    expect(allEquipment.length).toBeGreaterThanOrEqual(1312);
    const missingOriginals = allEquipment.filter((item) => !item.originalSpriteUrl);
    expect(missingOriginals).toHaveLength(0);

    const coif = getEquipmentItem('helmet', 'falcon_coif');
    expect(coif).toBeDefined();
    expect(resolveEquipmentSpriteSrc(coif, 'helmet', 'custom')).toBe(
      '/equipment/helmets/falcon_coif.png',
    );
    expect(resolveEquipmentSpriteSrc(coif, 'helmet', 'tibia')).toMatch(
      /^https:\/\/(static\.wikia\.nocookie\.net|tibia\.fandom\.com)\//,
    );

    const pendingWeapon = EQUIPMENT_CATALOG_BY_SLOT.weapon.find(
      (w) => w.hasSprite === false,
    );
    expect(pendingWeapon).toBeDefined();
    expect(resolveEquipmentSpriteSrc(pendingWeapon, 'weapon', 'custom')).toBe(
      pendingWeapon?.originalSpriteUrl,
    );
    expect(shouldShowSpritePendingBadge(pendingWeapon, 'custom')).toBe(true);
    expect(shouldShowSpritePendingBadge(pendingWeapon, 'tibia')).toBe(false);

    expect(resolveOriginalPotionSpriteUrl('ultimate-mana-potion')).toMatch(
      /Ultimate_Mana_Potion\.gif/,
    );
  });
});
