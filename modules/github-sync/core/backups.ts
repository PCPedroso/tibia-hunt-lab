import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { BackupSnapshotMeta, RollbackResponse } from '../types';
import { SyncHttpError } from '../types';
import { readRawAnchorFile } from './anchor';
import {
  DEFAULT_ANCHOR_FILE_NAME,
  DEFAULT_BACKUP_DIR_NAME,
  isSafeRelativeRepoPath,
} from './policies';

export const DEFAULT_MAX_BACKUPS = 10;
const SNAPSHOT_ID_REGEX = /^[A-Za-z0-9_-]{4,80}$/;

const activeWorkspaceLocks = new Set<string>();

/**
 * Serializes mutating sync operations per resolved workspace root inside the Node process.
 */
export async function withWorkspaceLock<T>(
  rootDir: string,
  fn: () => Promise<T>,
): Promise<T> {
  const key = path.resolve(rootDir);
  if (activeWorkspaceLocks.has(key)) {
    throw new SyncHttpError(
      409,
      'Outra operação de sincronização já está em andamento neste workspace. Aguarde a conclusão.',
      'WORKSPACE_BUSY',
    );
  }
  activeWorkspaceLocks.add(key);
  try {
    return await fn();
  } finally {
    activeWorkspaceLocks.delete(key);
  }
}

export async function writeFileAtomic(
  absTarget: string,
  data: Buffer | string,
): Promise<void> {
  const dir = path.dirname(absTarget);
  const tmpName = `.gs-tmp-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
  const tmpPath = path.join(dir, tmpName);
  await fs.writeFile(tmpPath, data);
  try {
    await fs.rename(tmpPath, absTarget);
  } catch (err) {
    await fs.unlink(tmpPath).catch(() => undefined);
    throw err;
  }
}

/**
 * Checks existing ancestor directories and leaf file without creating directories,
 * rejecting symlink escapes or directory targets before any write or backup happens.
 */
export async function assertTargetPreWriteSafe(
  rootDir: string,
  realRoot: string,
  relPath: string,
): Promise<string> {
  if (!isSafeRelativeRepoPath(relPath, rootDir)) {
    throw new SyncHttpError(400, `Caminho fora do workspace: "${relPath}".`);
  }
  const resolvedRoot = path.resolve(rootDir);
  const absTarget = path.resolve(resolvedRoot, relPath);
  if (!absTarget.startsWith(`${resolvedRoot}${path.sep}`)) {
    throw new SyncHttpError(400, `Caminho fora do workspace: "${relPath}".`);
  }

  // Walk upward to the closest existing ancestor directory and verify realpath confinement
  let probe = path.dirname(absTarget);
  while (probe !== resolvedRoot && probe.startsWith(`${resolvedRoot}${path.sep}`)) {
    try {
      const realProbe = await fs.realpath(probe);
      if (realProbe !== realRoot && !realProbe.startsWith(`${realRoot}${path.sep}`)) {
        throw new SyncHttpError(
          400,
          `Diretório destino inválido (link simbólico externo): "${relPath}".`,
        );
      }
      break;
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
        probe = path.dirname(probe);
        continue;
      }
      throw err;
    }
  }

  try {
    const st = await fs.lstat(absTarget);
    if (st.isSymbolicLink() || st.isDirectory()) {
      throw new SyncHttpError(
        400,
        `Destino protegido (symlink ou diretório): "${relPath}".`,
      );
    }
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') {
      throw err;
    }
  }

  return absTarget;
}

export async function assertConfinedFileTarget(
  rootDir: string,
  realRoot: string,
  relPath: string,
): Promise<string> {
  const absTarget = await assertTargetPreWriteSafe(rootDir, realRoot, relPath);
  const parentDir = path.dirname(absTarget);
  await fs.mkdir(parentDir, { recursive: true });
  const realParent = await fs.realpath(parentDir);
  if (realParent !== realRoot && !realParent.startsWith(`${realRoot}${path.sep}`)) {
    throw new SyncHttpError(
      400,
      `Diretório destino inválido (link simbólico externo): "${relPath}".`,
    );
  }
  try {
    const st = await fs.lstat(absTarget);
    if (st.isSymbolicLink() || st.isDirectory()) {
      throw new SyncHttpError(
        400,
        `Destino protegido (symlink ou diretório): "${relPath}".`,
      );
    }
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') {
      throw err;
    }
  }
  return absTarget;
}

export async function assertConfinedDeleteTarget(
  rootDir: string,
  realRoot: string,
  relPath: string,
): Promise<string> {
  if (!isSafeRelativeRepoPath(relPath, rootDir)) {
    throw new SyncHttpError(400, `Caminho fora do workspace: "${relPath}".`);
  }
  const resolvedRoot = path.resolve(rootDir);
  const absTarget = path.resolve(resolvedRoot, relPath);
  if (!absTarget.startsWith(`${resolvedRoot}${path.sep}`)) {
    throw new SyncHttpError(400, `Caminho fora do workspace: "${relPath}".`);
  }
  const st = await fs.lstat(absTarget);
  if (st.isSymbolicLink() || !st.isFile()) {
    throw new SyncHttpError(
      400,
      `Arquivo local inválido para remoção: "${relPath}".`,
    );
  }
  const realParent = await fs.realpath(path.dirname(absTarget));
  if (realParent !== realRoot && !realParent.startsWith(`${realRoot}${path.sep}`)) {
    throw new SyncHttpError(
      400,
      `Diretório inválido para remoção: "${relPath}".`,
    );
  }
  return absTarget;
}

interface BackupManifestFile {
  path: string;
  existed: boolean;
  blobFile?: string;
  sizeBytes: number;
  intent: 'overwrite' | 'create' | 'delete';
}

interface BackupManifest extends BackupSnapshotMeta {
  version: 1;
  hasAnchorFile: boolean;
  files: BackupManifestFile[];
}

function getBackupRoot(rootDir: string, backupDirName: string): string {
  if (
    !backupDirName ||
    backupDirName.includes('/') ||
    backupDirName.includes('\\') ||
    backupDirName === '.' ||
    backupDirName === '..'
  ) {
    throw new SyncHttpError(400, 'Nome de diretório de backup inválido.');
  }
  return path.join(path.resolve(rootDir), backupDirName);
}

function makeSnapshotId(reason: 'pull' | 'rollback'): string {
  const now = new Date();
  const stamp = now
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');
  const suffix = crypto.randomBytes(3).toString('hex');
  return `${reason}-${stamp}-${suffix}`;
}

export async function createBackupSnapshot(params: {
  rootDir: string;
  actorEmail: string;
  branch: string;
  targetCommitSha: string;
  reason: 'pull' | 'rollback';
  anchorCommitBefore: string | null;
  anchorBeforeRaw: string | null;
  entries: Array<{ path: string; intent: 'overwrite' | 'create' | 'delete' }>;
  backupDirName?: string;
}): Promise<BackupSnapshotMeta> {
  const backupDirName = params.backupDirName ?? DEFAULT_BACKUP_DIR_NAME;
  const resolvedRoot = path.resolve(params.rootDir);
  const backupRoot = getBackupRoot(resolvedRoot, backupDirName);
  const id = makeSnapshotId(params.reason);
  const snapshotDir = path.join(backupRoot, id);
  const filesDir = path.join(snapshotDir, 'files');

  await fs.mkdir(filesDir, { recursive: true });

  const manifestFiles: BackupManifestFile[] = [];
  let totalBytes = 0;
  let overwritten = 0;
  let created = 0;
  let deleted = 0;

  let index = 0;
  for (const item of params.entries) {
    if (!isSafeRelativeRepoPath(item.path, resolvedRoot)) {
      throw new SyncHttpError(400, `Caminho inválido para backup: "${item.path}".`);
    }
    const absFile = path.resolve(resolvedRoot, item.path);
    let existed = false;
    let sizeBytes = 0;
    let blobFile: string | undefined;

    try {
      const st = await fs.lstat(absFile);
      if (st.isFile()) {
        const content = await fs.readFile(absFile);
        existed = true;
        sizeBytes = content.length;
        totalBytes += sizeBytes;
        blobFile = `${index}.bin`;
        await fs.writeFile(path.join(filesDir, blobFile), content);
      }
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') {
        throw err;
      }
    }

    if (item.intent === 'overwrite') overwritten += 1;
    else if (item.intent === 'create') created += 1;
    else deleted += 1;

    manifestFiles.push({
      path: item.path,
      existed,
      ...(blobFile ? { blobFile } : {}),
      sizeBytes,
      intent: item.intent,
    });
    index += 1;
  }

  let hasAnchorFile = false;
  if (params.anchorBeforeRaw !== null) {
    hasAnchorFile = true;
    await fs.writeFile(
      path.join(snapshotDir, 'anchor.json'),
      params.anchorBeforeRaw,
      'utf8',
    );
  }

  const meta: BackupSnapshotMeta = {
    id,
    createdAtIso: new Date().toISOString(),
    actorEmail: params.actorEmail,
    branch: params.branch,
    targetCommitSha: params.targetCommitSha,
    shortCommitSha: params.targetCommitSha.slice(0, 7),
    reason: params.reason,
    counts: { overwritten, created, deleted },
    totalBytes,
    anchorCommitBefore: params.anchorCommitBefore,
  };

  const manifest: BackupManifest = {
    ...meta,
    version: 1,
    hasAnchorFile,
    files: manifestFiles,
  };

  await writeFileAtomic(
    path.join(snapshotDir, 'manifest.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );

  return meta;
}

export async function listBackupSnapshots(
  rootDir: string,
  backupDirName: string = DEFAULT_BACKUP_DIR_NAME,
): Promise<BackupSnapshotMeta[]> {
  const backupRoot = getBackupRoot(rootDir, backupDirName);
  let entries: Array<{ name: string; isDirectory: () => boolean }>;
  try {
    entries = await fs.readdir(backupRoot, { withFileTypes: true });
  } catch {
    return [];
  }

  const snapshots: BackupSnapshotMeta[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || !SNAPSHOT_ID_REGEX.test(entry.name)) continue;
    try {
      const raw = await fs.readFile(
        path.join(backupRoot, entry.name, 'manifest.json'),
        'utf8',
      );
      const parsed = JSON.parse(raw) as Partial<BackupManifest>;
      if (parsed && parsed.id === entry.name && typeof parsed.createdAtIso === 'string') {
        snapshots.push({
          id: parsed.id,
          createdAtIso: parsed.createdAtIso,
          actorEmail: String(parsed.actorEmail ?? ''),
          branch: String(parsed.branch ?? 'main'),
          targetCommitSha: String(parsed.targetCommitSha ?? ''),
          shortCommitSha: String(
            parsed.shortCommitSha ?? String(parsed.targetCommitSha ?? '').slice(0, 7),
          ),
          reason: parsed.reason === 'rollback' ? 'rollback' : 'pull',
          counts: {
            overwritten: Number(parsed.counts?.overwritten ?? 0),
            created: Number(parsed.counts?.created ?? 0),
            deleted: Number(parsed.counts?.deleted ?? 0),
          },
          totalBytes: Number(parsed.totalBytes ?? 0),
          anchorCommitBefore:
            typeof parsed.anchorCommitBefore === 'string'
              ? parsed.anchorCommitBefore
              : null,
        });
      }
    } catch {
      // Ignore corrupt or incomplete backup entries
    }
  }

  snapshots.sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
  return snapshots;
}

export async function pruneBackups(
  rootDir: string,
  maxBackups: number = DEFAULT_MAX_BACKUPS,
  backupDirName: string = DEFAULT_BACKUP_DIR_NAME,
): Promise<void> {
  const limit = Math.max(1, maxBackups);
  const snapshots = await listBackupSnapshots(rootDir, backupDirName);
  if (snapshots.length <= limit) return;
  const backupRoot = getBackupRoot(rootDir, backupDirName);
  for (const old of snapshots.slice(limit)) {
    await fs.rm(path.join(backupRoot, old.id), { recursive: true, force: true }).catch(() => undefined);
  }
}

export async function restoreBackupSnapshot(
  rootDir: string,
  snapshotId: string,
  options: {
    actorEmail?: string;
    createSafetyBackup?: boolean;
    backupDirName?: string;
    anchorFileName?: string;
    maxBackups?: number;
  } = {},
): Promise<RollbackResponse> {
  if (!snapshotId || !SNAPSHOT_ID_REGEX.test(snapshotId)) {
    throw new SyncHttpError(400, 'Identificador de backup inválido.');
  }
  const backupDirName = options.backupDirName ?? DEFAULT_BACKUP_DIR_NAME;
  const anchorFileName = options.anchorFileName ?? DEFAULT_ANCHOR_FILE_NAME;
  const resolvedRoot = path.resolve(rootDir);
  const backupRoot = getBackupRoot(resolvedRoot, backupDirName);
  const snapshotDir = path.resolve(backupRoot, snapshotId);
  if (!snapshotDir.startsWith(`${backupRoot}${path.sep}`)) {
    throw new SyncHttpError(400, 'Caminho de backup inválido.');
  }

  let manifest: BackupManifest;
  try {
    const raw = await fs.readFile(path.join(snapshotDir, 'manifest.json'), 'utf8');
    manifest = JSON.parse(raw) as BackupManifest;
  } catch {
    throw new SyncHttpError(404, `Backup "${snapshotId}" não encontrado.`);
  }

  if (!manifest || !Array.isArray(manifest.files)) {
    throw new SyncHttpError(400, `Manifesto do backup "${snapshotId}" está inválido.`);
  }

  const realRoot = await fs.realpath(resolvedRoot);

  // Pre-validate every path in the snapshot
  for (const entry of manifest.files) {
    if (!isSafeRelativeRepoPath(entry.path, resolvedRoot)) {
      throw new SyncHttpError(400, `Caminho inválido no backup: "${entry.path}".`);
    }
    if (entry.existed) {
      await assertTargetPreWriteSafe(resolvedRoot, realRoot, entry.path);
    }
  }

  let safetyBackupId: string | null = null;
  if (options.createSafetyBackup) {
    const currentAnchorRaw = await readRawAnchorFile(resolvedRoot, anchorFileName);
    let currentAnchorCommit: string | null = null;
    if (currentAnchorRaw) {
      try {
        const parsed = JSON.parse(currentAnchorRaw) as { commitHash?: string };
        currentAnchorCommit = typeof parsed.commitHash === 'string' ? parsed.commitHash : null;
      } catch {
        currentAnchorCommit = null;
      }
    }
    const safetyMeta = await createBackupSnapshot({
      rootDir: resolvedRoot,
      actorEmail: options.actorEmail ?? 'system',
      branch: manifest.branch,
      targetCommitSha: manifest.targetCommitSha,
      reason: 'rollback',
      anchorCommitBefore: currentAnchorCommit,
      anchorBeforeRaw: currentAnchorRaw,
      entries: manifest.files.map((f) => ({
        path: f.path,
        intent: f.existed ? 'overwrite' : 'delete',
      })),
      backupDirName,
    });
    safetyBackupId = safetyMeta.id;
  }

  let restoredFilesCount = 0;
  let removedFilesCount = 0;

  for (const entry of manifest.files) {
    if (entry.existed) {
      if (!entry.blobFile || !/^\d+\.bin$/.test(entry.blobFile)) {
        throw new SyncHttpError(400, `Referência de blob inválida no backup para "${entry.path}".`);
      }
      const data = await fs.readFile(path.join(snapshotDir, 'files', entry.blobFile));
      const absTarget = await assertConfinedFileTarget(resolvedRoot, realRoot, entry.path);
      await writeFileAtomic(absTarget, data);
      restoredFilesCount += 1;
    } else {
      const absTarget = path.resolve(resolvedRoot, entry.path);
      try {
        await assertConfinedDeleteTarget(resolvedRoot, realRoot, entry.path);
        await fs.unlink(absTarget);
        removedFilesCount += 1;
      } catch (err) {
        if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') {
          throw err;
        }
      }
    }
  }

  const anchorPath = path.join(resolvedRoot, anchorFileName);
  if (manifest.hasAnchorFile) {
    const anchorRaw = await fs.readFile(path.join(snapshotDir, 'anchor.json'), 'utf8');
    await writeFileAtomic(anchorPath, anchorRaw);
  } else {
    await fs.unlink(anchorPath).catch(() => undefined);
  }

  if (options.createSafetyBackup) {
    await pruneBackups(resolvedRoot, options.maxBackups ?? DEFAULT_MAX_BACKUPS, backupDirName);
  }

  return {
    ok: true,
    restoredSnapshotId: manifest.id,
    safetyBackupId,
    restoredFilesCount,
    removedFilesCount,
    restoredAnchorCommit: manifest.anchorCommitBefore,
  };
}
