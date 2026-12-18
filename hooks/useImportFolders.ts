'use client';

import { useCallback, useEffect, useState } from 'react';
import { useUserSettings } from '@/hooks/useUserSettings';
import {
  type FolderDecisionOutcome,
  type ImportFolderKind,
  evaluateFolderSelection,
  getOtherImportKind,
  isSameFolderReference,
  loadFolderHandle,
  removeFolderHandle,
  saveFolderHandle,
  subscribeFolderHandles,
} from '@/lib/importFolders';

export function useImportFolders() {
  const { uid, settings, updateSettings } = useUserSettings();
  const [handles, setHandles] = useState<{
    images: FileSystemDirectoryHandle | null;
    huntSession: FileSystemDirectoryHandle | null;
  }>({ images: null, huntSession: null });

  const refreshHandles = useCallback(async () => {
    const [images, huntSession] = await Promise.all([
      loadFolderHandle(uid, 'images'),
      loadFolderHandle(uid, 'huntSession'),
    ]);
    setHandles({ images, huntSession });
  }, [uid]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      const [images, huntSession] = await Promise.all([
        loadFolderHandle(uid, 'images'),
        loadFolderHandle(uid, 'huntSession'),
      ]);
      if (active) setHandles({ images, huntSession });
    };
    void load();
    const unsubscribe = subscribeFolderHandles(() => {
      void load();
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [uid]);

  const getConfiguredPath = useCallback(
    (kind: ImportFolderKind) =>
      kind === 'images'
        ? settings.defaultImageImportFolder
        : settings.defaultHuntSessionImportFolder,
    [settings.defaultHuntSessionImportFolder, settings.defaultImageImportFolder],
  );

  const getConfiguredHandle = useCallback(
    (kind: ImportFolderKind) =>
      kind === 'images' ? handles.images : handles.huntSession,
    [handles.huntSession, handles.images],
  );

  const setDefaultFolder = useCallback(
    async (
      kind: ImportFolderKind,
      pathOrName: string,
      handle?: FileSystemDirectoryHandle | null,
    ): Promise<{ ok: true } | { ok: false; reason: 'collides_with_other' }> => {
      const trimmed = pathOrName.trim();
      const otherKind = getOtherImportKind(kind);
      const otherPath = getConfiguredPath(otherKind);
      const otherHandle = getConfiguredHandle(otherKind);

      if (trimmed || handle) {
        const hasOther = Boolean(otherPath.trim()) || Boolean(otherHandle);
        if (
          hasOther &&
          (await isSameFolderReference(
            { pathOrName: trimmed, handle: handle ?? null },
            { pathOrName: otherPath, handle: otherHandle },
          ))
        ) {
          return { ok: false, reason: 'collides_with_other' };
        }
      }

      if (kind === 'images') {
        updateSettings({ defaultImageImportFolder: trimmed });
      } else {
        updateSettings({ defaultHuntSessionImportFolder: trimmed });
      }

      if (handle) {
        await saveFolderHandle(uid, kind, handle);
      } else if (!trimmed) {
        await removeFolderHandle(uid, kind);
      } else {
        // Se usuario digitou manualmente um caminho diferente do handle antigo, limpa handle antigo divergente
        const existingHandle = getConfiguredHandle(kind);
        if (
          existingHandle &&
          !(await isSameFolderReference(
            { pathOrName: trimmed },
            { pathOrName: existingHandle.name, handle: existingHandle },
          ))
        ) {
          await removeFolderHandle(uid, kind);
        }
      }

      await refreshHandles();
      return { ok: true };
    },
    [
      getConfiguredHandle,
      getConfiguredPath,
      refreshHandles,
      uid,
      updateSettings,
    ],
  );

  const clearDefaultFolder = useCallback(
    async (kind: ImportFolderKind) => {
      if (kind === 'images') {
        updateSettings({ defaultImageImportFolder: '' });
      } else {
        updateSettings({ defaultHuntSessionImportFolder: '' });
      }
      await removeFolderHandle(uid, kind);
      await refreshHandles();
    },
    [refreshHandles, uid, updateSettings],
  );

  const evaluateCandidate = useCallback(
    async (
      kind: ImportFolderKind,
      pathOrName: string,
      handle?: FileSystemDirectoryHandle | null,
    ): Promise<FolderDecisionOutcome> => {
      const otherKind = getOtherImportKind(kind);
      return evaluateFolderSelection({
        candidate: { pathOrName, handle: handle ?? null },
        currentConfigured: {
          pathOrName: getConfiguredPath(kind),
          handle: getConfiguredHandle(kind),
        },
        otherConfigured: {
          pathOrName: getConfiguredPath(otherKind),
          handle: getConfiguredHandle(otherKind),
        },
      });
    },
    [getConfiguredHandle, getConfiguredPath],
  );

  return {
    uid,
    settings,
    handles,
    getConfiguredPath,
    getConfiguredHandle,
    setDefaultFolder,
    clearDefaultFolder,
    evaluateCandidate,
  };
}
