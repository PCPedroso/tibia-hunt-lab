'use client';

import { useCallback, useMemo, useSyncExternalStore } from 'react';
import {
  USER_SETTINGS_STORAGE_EVENT,
  USER_SETTINGS_STORAGE_KEY,
  type UserSettings,
  parseUserSettings,
  resetUserSettingsInStorage,
  updateUserSettingsInStorage,
} from '@/lib/userSettings';

function subscribeUserSettings(onStoreChange: () => void): () => void {
  window.addEventListener('storage', onStoreChange);
  window.addEventListener(USER_SETTINGS_STORAGE_EVENT, onStoreChange);
  return () => {
    window.removeEventListener('storage', onStoreChange);
    window.removeEventListener(USER_SETTINGS_STORAGE_EVENT, onStoreChange);
  };
}

function getClientSnapshot(): string | null {
  try {
    return window.localStorage.getItem(USER_SETTINGS_STORAGE_KEY);
  } catch {
    return null;
  }
}

function getServerSnapshot(): string | null {
  return null;
}

export function useUserSettings() {
  const raw = useSyncExternalStore(
    subscribeUserSettings,
    getClientSnapshot,
    getServerSnapshot,
  );

  const settings = useMemo<UserSettings>(() => parseUserSettings(raw), [raw]);

  const updateSettings = useCallback((patch: Partial<UserSettings>) => {
    return updateUserSettingsInStorage(patch);
  }, []);

  const resetSettings = useCallback(() => {
    return resetUserSettingsInStorage();
  }, []);

  return {
    settings,
    updateSettings,
    resetSettings,
  };
}
