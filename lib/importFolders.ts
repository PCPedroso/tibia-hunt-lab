export type ImportFolderKind = 'images' | 'huntSession';

export const RUBINOT_DEFAULT_HUNT_SESSION_PATH = 'C:\\Program Files (x86)\\RubinOT 2.0\\bin';
export const RUBINOT_DEFAULT_IMAGES_PATH = 'C:\\Program Files (x86)\\RubinOT 2.0\\bin\\screenshots';

export function getRubinOtDefaultFolder(kind: ImportFolderKind): string {
  return kind === 'images' ? RUBINOT_DEFAULT_IMAGES_PATH : RUBINOT_DEFAULT_HUNT_SESSION_PATH;
}

export function getOtherImportKind(kind: ImportFolderKind): ImportFolderKind {
  return kind === 'images' ? 'huntSession' : 'images';
}

export function normalizeFolderPath(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  let normalized = trimmed.replace(/\\/g, '/').replace(/\/+/g, '/');
  if (normalized.length > 1 && !/^[a-zA-Z]:\/$/.test(normalized)) {
    normalized = normalized.replace(/\/+$/, '');
  }
  const looksWindows = /^[a-zA-Z]:\//.test(normalized) || raw.includes('\\');
  return looksWindows ? normalized.toLowerCase() : normalized;
}

export function extractFolderLeafName(raw: string): string {
  const normalized = normalizeFolderPath(raw);
  if (!normalized) return '';
  const parts = normalized.split('/').filter(Boolean);
  return parts[parts.length - 1] ?? normalized;
}

export function areFolderPathsEqual(a: string, b: string): boolean {
  const na = normalizeFolderPath(a);
  const nb = normalizeFolderPath(b);
  if (!na || !nb) return false;
  return na === nb;
}

export function isFullFolderPath(raw: string): boolean {
  const trimmed = raw.trim();
  return trimmed.includes('/') || trimmed.includes('\\');
}

export interface FolderReference {
  pathOrName: string;
  handle?: FileSystemDirectoryHandle | null;
}

export type FolderDecisionOutcome =
  | 'collides_with_other'
  | 'empty_configured'
  | 'same_as_configured'
  | 'different_from_configured';

export async function isSameFolderReference(
  a: FolderReference,
  b: FolderReference,
): Promise<boolean> {
  if (
    a.handle &&
    b.handle &&
    typeof a.handle.isSameEntry === 'function'
  ) {
    try {
      return await a.handle.isSameEntry(b.handle);
    } catch {
      // Fall back to path comparison when handles cannot be compared
    }
  }

  const aPath = a.pathOrName.trim();
  const bPath = b.pathOrName.trim();
  if (!aPath || !bPath) return false;

  if (isFullFolderPath(aPath) && isFullFolderPath(bPath)) {
    return areFolderPathsEqual(aPath, bPath);
  }

  if (!isFullFolderPath(aPath) && !isFullFolderPath(bPath)) {
    return aPath.toLowerCase() === bPath.toLowerCase();
  }

  // Um lado tem apenas o nome da pasta (ex: 'screenshots' do DirectoryHandle/webkitdirectory)
  // e o outro tem o caminho completo (ex: 'C:\...\screenshots').
  const aLeaf = extractFolderLeafName(aPath).toLowerCase();
  const bLeaf = extractFolderLeafName(bPath).toLowerCase();
  return Boolean(aLeaf && bLeaf && aLeaf === bLeaf);
}

/**
 * Avalia todas as variacoes possiveis ao escolher ou informar uma pasta durante a importacao:
 * 1. collides_with_other: mesma pasta ja configurada para o outro tipo (Imagem vs Hunting_Session)
 * 2. empty_configured: configuracao atual em branco -> pedir se quer definir como padrao
 * 3. same_as_configured: igual ao padrao configurado -> prosseguir sem perguntar
 * 4. different_from_configured: diferente do padrao configurado -> pedir se quer atualizar
 */
export async function evaluateFolderSelection(params: {
  candidate: FolderReference;
  currentConfigured: FolderReference;
  otherConfigured: FolderReference;
}): Promise<FolderDecisionOutcome> {
  const { candidate, currentConfigured, otherConfigured } = params;

  const hasOther =
    Boolean(otherConfigured.pathOrName.trim()) || Boolean(otherConfigured.handle);
  if (hasOther && (await isSameFolderReference(candidate, otherConfigured))) {
    return 'collides_with_other';
  }

  const hasCurrent =
    Boolean(currentConfigured.pathOrName.trim()) || Boolean(currentConfigured.handle);
  if (!hasCurrent) {
    return 'empty_configured';
  }

  if (await isSameFolderReference(candidate, currentConfigured)) {
    return 'same_as_configured';
  }

  return 'different_from_configured';
}

export function isInsideIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export interface DirectoryPickerSupport {
  hasApi: boolean;
  blockedByIframe: boolean;
  canUseNativeDirectoryPicker: boolean;
}

type WindowWithDirectoryPicker = Window & {
  showDirectoryPicker?: (options?: { mode?: 'read' | 'readwrite'; id?: string }) => Promise<FileSystemDirectoryHandle>;
};

export function getDirectoryPickerSupport(): DirectoryPickerSupport {
  if (typeof window === 'undefined') {
    return { hasApi: false, blockedByIframe: false, canUseNativeDirectoryPicker: false };
  }
  const hasApi = typeof (window as WindowWithDirectoryPicker).showDirectoryPicker === 'function';
  const blockedByIframe = isInsideIframe();
  return {
    hasApi,
    blockedByIframe,
    canUseNativeDirectoryPicker: hasApi && !blockedByIframe,
  };
}

export function isCompatibleImportFile(file: File, kind: ImportFolderKind): boolean {
  const lower = file.name.toLowerCase();
  if (kind === 'images') {
    return lower.endsWith('.png') || file.type === 'image/png';
  }
  return (
    lower.endsWith('.json') ||
    lower.endsWith('.txt') ||
    file.type === 'application/json' ||
    file.type === 'text/plain'
  );
}

export function filterCompatibleImportFiles(
  files: Iterable<File>,
  kind: ImportFolderKind,
  maxItems = 15,
): File[] {
  const matched: File[] = [];
  for (const file of files) {
    // Quando vem de webkitdirectory, ignorar subpastas (ex: bin/screenshots/*.png nao mistura com bin/*.json)
    const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
    if (rel && rel.split('/').length > 2) {
      continue;
    }
    if (isCompatibleImportFile(file, kind)) {
      matched.push(file);
    }
  }

  matched.sort((a, b) => {
    if (kind === 'huntSession') {
      const aIsSession = a.name.toLowerCase().startsWith('hunting_session');
      const bIsSession = b.name.toLowerCase().startsWith('hunting_session');
      if (aIsSession !== bIsSession) return aIsSession ? -1 : 1;
    }
    return b.lastModified - a.lastModified;
  });

  return matched.slice(0, maxItems);
}

export async function pickDirectoryHandleNative(
  kind: ImportFolderKind,
): Promise<
  | { status: 'picked'; handle: FileSystemDirectoryHandle; folderName: string }
  | { status: 'cancelled' }
  | { status: 'blocked'; reason: 'iframe' | 'unsupported' | 'system_folder_blocked' }
> {
  const support = getDirectoryPickerSupport();
  if (!support.hasApi) {
    return { status: 'blocked', reason: 'unsupported' };
  }
  if (support.blockedByIframe) {
    return { status: 'blocked', reason: 'iframe' };
  }
  try {
    const picker = (window as WindowWithDirectoryPicker).showDirectoryPicker!;
    const handle = await picker({
      mode: 'read',
      id: kind === 'images' ? 'thl-images' : 'thl-hunt-session',
    });
    return { status: 'picked', handle, folderName: handle.name };
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'AbortError') {
      return { status: 'cancelled' };
    }
    // SecurityError / NotAllowedError inclui bloqueios do Chrome para C:\Program Files (x86)\...
    return { status: 'blocked', reason: 'system_folder_blocked' };
  }
}

export type HandlePermissionState = 'granted' | 'prompt' | 'denied';

type PermissionCapableHandle = FileSystemDirectoryHandle & {
  queryPermission?: (desc?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (desc?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
  values?: () => AsyncIterableIterator<FileSystemHandle>;
};

export async function queryDirectoryReadPermission(
  handle: FileSystemDirectoryHandle,
): Promise<HandlePermissionState> {
  const h = handle as PermissionCapableHandle;
  if (typeof h.queryPermission !== 'function') return 'granted';
  try {
    const state = await h.queryPermission({ mode: 'read' });
    return state === 'granted' ? 'granted' : state === 'denied' ? 'denied' : 'prompt';
  } catch {
    return 'prompt';
  }
}

export async function requestDirectoryReadPermission(
  handle: FileSystemDirectoryHandle,
): Promise<HandlePermissionState> {
  const h = handle as PermissionCapableHandle;
  if (typeof h.requestPermission !== 'function') return 'granted';
  try {
    const state = await h.requestPermission({ mode: 'read' });
    return state === 'granted' ? 'granted' : state === 'denied' ? 'denied' : 'prompt';
  } catch {
    return 'denied';
  }
}

export async function listFilesFromDirectoryHandle(
  handle: FileSystemDirectoryHandle,
  kind: ImportFolderKind,
  maxItems = 15,
): Promise<
  | { ok: true; files: File[] }
  | { ok: false; reason: 'permission_required' | 'not_found' | 'error' }
> {
  const perm = await queryDirectoryReadPermission(handle);
  if (perm !== 'granted') {
    return { ok: false, reason: 'permission_required' };
  }

  const h = handle as PermissionCapableHandle;
  if (typeof h.values !== 'function') {
    return { ok: false, reason: 'error' };
  }

  try {
    const files: File[] = [];
    for await (const entry of h.values()) {
      if (entry.kind === 'file') {
        const file = await (entry as FileSystemFileHandle).getFile();
        if (isCompatibleImportFile(file, kind)) {
          files.push(file);
        }
      }
    }
    return { ok: true, files: filterCompatibleImportFiles(files, kind, maxItems) };
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'NotFoundError') {
      return { ok: false, reason: 'not_found' };
    }
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      return { ok: false, reason: 'permission_required' };
    }
    return { ok: false, reason: 'error' };
  }
}

// --- IndexedDB para persistir FileSystemDirectoryHandle por usuario (uid) ---

const IDB_NAME = 'thl-import-folders-v1';
const IDB_STORE = 'handles';
const HANDLE_EVENT = 'thl-import-folder-handle-updated';

function makeHandleKey(uid: string | null | undefined, kind: ImportFolderKind): string {
  const cleanUid = typeof uid === 'string' && uid.trim() ? uid.trim() : 'local';
  return `${cleanUid}:${kind}`;
}

function openHandlesDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof window.indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export function subscribeFolderHandles(onChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(HANDLE_EVENT, onChange);
  return () => window.removeEventListener(HANDLE_EVENT, onChange);
}

function notifyHandleUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(HANDLE_EVENT));
  }
}

export async function saveFolderHandle(
  uid: string | null | undefined,
  kind: ImportFolderKind,
  handle: FileSystemDirectoryHandle,
): Promise<boolean> {
  const db = await openHandlesDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(handle, makeHandleKey(uid, kind));
      tx.oncomplete = () => {
        db.close();
        notifyHandleUpdated();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

export async function loadFolderHandle(
  uid: string | null | undefined,
  kind: ImportFolderKind,
): Promise<FileSystemDirectoryHandle | null> {
  const db = await openHandlesDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(makeHandleKey(uid, kind));
      req.onsuccess = () => {
        db.close();
        resolve((req.result as FileSystemDirectoryHandle | undefined) ?? null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function removeFolderHandle(
  uid: string | null | undefined,
  kind: ImportFolderKind,
): Promise<void> {
  const db = await openHandlesDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.delete(makeHandleKey(uid, kind));
      tx.oncomplete = () => {
        db.close();
        notifyHandleUpdated();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function clearUserFolderHandles(uid: string | null | undefined): Promise<void> {
  await Promise.all([
    removeFolderHandle(uid, 'images'),
    removeFolderHandle(uid, 'huntSession'),
  ]);
}
