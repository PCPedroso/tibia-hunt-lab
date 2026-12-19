'use client';

import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { useOptionalAuth } from '@/lib/firebase/auth-context';
import {
  USER_SETTINGS_STORAGE_EVENT,
  type UserSettings,
  getUserSettingsStorageKey,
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

function getServerSnapshot(): string | null {
  return null;
}

export function useUserSettings() {
  const authCtx = useOptionalAuth();
  const uid = authCtx?.user?.uid ?? null;
  const storageKey = getUserSettingsStorageKey(uid);

  const getClientSnapshot = useCallback(() => {
    try {
      return window.localStorage.getItem(storageKey);
    } catch {
      return null;
    }
  }, [storageKey]);

  const raw = useSyncExternalStore(
    subscribeUserSettings,
    getClientSnapshot,
    getServerSnapshot,
  );

  const settings = useMemo<UserSettings>(() => parseUserSettings(raw), [raw]);

  const updateSettings = useCallback(
    (patch: Partial<UserSettings>) => {
      return updateUserSettingsInStorage(patch, uid);
    },
    [uid],
  );

  const resetSettings = useCallback(() => {
    return resetUserSettingsInStorage(uid);
  }, [uid]);

  return {
    uid,
    settings,
    updateSettings,
    resetSettings,
  };
}
