import type { FileLockEntry, LockStore, SyncRuntimeConfig } from '../types';
import { SyncHttpError } from '../types';
import {
  createBlob,
  createCommit,
  createRef,
  createTree,
  fetchBlobBuffer,
  fetchCommitInfo,
  fetchRecursiveTree,
  getRef,
  updateRef,
} from './githubClient';

export const DEFAULT_LOCK_REF = 'refs/notes/sync-locks';
export const DEFAULT_LOCK_TTL_MINUTES = 120;
export const MIN_LOCK_TTL_MINUTES = 5;
export const MAX_LOCK_TTL_MINUTES = 1440;
export const MAX_LOCK_REASON_LENGTH = 200;
const MAX_CAS_RETRIES = 3;
const LOCKS_BLOB_FILENAME = 'locks.json';

interface LockStorePayload {
  version: 1;
  updatedAtIso: string;
  locks: FileLockEntry[];
}

export function clampLockTtlMinutes(raw: number | undefined, fallback = DEFAULT_LOCK_TTL_MINUTES): number {
  const num = typeof raw === 'number' && Number.isFinite(raw) ? Math.round(raw) : fallback;
  return Math.min(MAX_LOCK_TTL_MINUTES, Math.max(MIN_LOCK_TTL_MINUTES, num));
}

export function sanitizeLockReason(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw.replace(/[\r\n\x00-\x1f\x7f]/g, ' ').trim().slice(0, MAX_LOCK_REASON_LENGTH);
  return cleaned.length > 0 ? cleaned : undefined;
}

function normalizeOwner(owner: string): string {
  return owner.trim().toLowerCase();
}

function pruneExpiredLocks(locks: FileLockEntry[], nowMs: number): FileLockEntry[] {
  return locks
    .filter((entry) => {
      if (!entry || typeof entry.path !== 'string' || typeof entry.owner !== 'string') {
        return false;
      }
      const exp = Date.parse(entry.expiresAtIso);
      return Number.isFinite(exp) && exp > nowMs;
    })
    .sort((a, b) => a.path.localeCompare(b.path));
}

function parseLockPayload(raw: string, nowMs: number): FileLockEntry[] {
  try {
    const parsed = JSON.parse(raw) as Partial<LockStorePayload>;
    if (!parsed || !Array.isArray(parsed.locks)) return [];
    return pruneExpiredLocks(parsed.locks, nowMs);
  } catch {
    return [];
  }
}

function isCasRetryableError(err: unknown): boolean {
  if (!(err instanceof SyncHttpError) || err.status !== 422) return false;
  return err.code === 'GITHUB_NON_FAST_FORWARD' || err.code === 'GITHUB_REF_EXISTS';
}

function stripRefsPrefix(fullRef: string): string {
  const trimmed = fullRef.trim();
  if (trimmed.startsWith('refs/')) return trimmed.slice('refs/'.length);
  return trimmed;
}

function ensureRefsPrefix(fullRef: string): string {
  const trimmed = fullRef.trim();
  if (trimmed.startsWith('refs/')) return trimmed;
  return `refs/${trimmed}`;
}

/**
 * GitHub-native lock store backed by a hidden Git ref (default `refs/notes/sync-locks`).
 * Uses optimistic concurrency (CAS via PATCH force: false) with automatic retry on races.
 */
export class GitHubRefLockStore implements LockStore {
  private readonly config: SyncRuntimeConfig;
  private readonly fetchImpl: typeof fetch;
  private readonly fullRef: string;
  private readonly refWithoutPrefix: string;
  private readonly now: () => number;

  constructor(options: {
    config: SyncRuntimeConfig;
    fetchImpl?: typeof fetch;
    lockRef?: string;
    now?: () => number;
  }) {
    this.config = options.config;
    this.fetchImpl = options.fetchImpl ?? fetch;
    const rawRef = options.lockRef?.trim() || DEFAULT_LOCK_REF;
    this.fullRef = ensureRefsPrefix(rawRef);
    this.refWithoutPrefix = stripRefsPrefix(this.fullRef);
    this.now = options.now ?? (() => Date.now());
  }

  private async readState(): Promise<{ commitSha: string | null; locks: FileLockEntry[] }> {
    const nowMs = this.now();
    const refData = await getRef(this.config, this.refWithoutPrefix, this.fetchImpl);
    if (!refData) {
      return { commitSha: null, locks: [] };
    }
    const commitSha = refData.object.sha;
    const commitInfo = await fetchCommitInfo(this.config, commitSha, this.fetchImpl);
    const treeItems = await fetchRecursiveTree(this.config, commitInfo.treeSha, this.fetchImpl);
    const lockItem = treeItems.find(
      (item) => item.type === 'blob' && item.path === LOCKS_BLOB_FILENAME,
    );
    if (!lockItem) {
      return { commitSha, locks: [] };
    }
    const buf = await fetchBlobBuffer(
      this.config,
      lockItem.sha,
      LOCKS_BLOB_FILENAME,
      this.fetchImpl,
      512 * 1024,
    );
    return {
      commitSha,
      locks: parseLockPayload(buf.toString('utf8'), nowMs),
    };
  }

  private async writeState(
    prevCommitSha: string | null,
    locks: FileLockEntry[],
    message: string,
  ): Promise<void> {
    if (!this.config.tokenConfigured) {
      throw new SyncHttpError(
        400,
        'GITHUB_TOKEN é obrigatório para criar ou alterar reservas de arquivos.',
      );
    }
    const payload: LockStorePayload = {
      version: 1,
      updatedAtIso: new Date(this.now()).toISOString(),
      locks,
    };
    const blob = await createBlob(
      this.config,
      Buffer.from(`${JSON.stringify(payload, null, 2)}\n`, 'utf8'),
      this.fetchImpl,
    );
    const tree = await createTree(
      this.config,
      [
        {
          path: LOCKS_BLOB_FILENAME,
          mode: '100644',
          type: 'blob',
          sha: blob.sha,
        },
      ],
      this.fetchImpl,
    );
    const commit = await createCommit(
      this.config,
      {
        message,
        treeSha: tree.sha,
        parents: prevCommitSha ? [prevCommitSha] : [],
      },
      this.fetchImpl,
    );
    if (!prevCommitSha) {
      await createRef(this.config, this.fullRef, commit.sha, this.fetchImpl);
    } else {
      await updateRef(this.config, this.refWithoutPrefix, commit.sha, this.fetchImpl, false);
    }
  }

  private async mutate<R>(
    message: string,
    transform: (
      current: FileLockEntry[],
      nowMs: number,
    ) => { next: FileLockEntry[]; changed: boolean; result: R },
  ): Promise<R> {
    for (let attempt = 0; attempt < MAX_CAS_RETRIES; attempt += 1) {
      const { commitSha, locks } = await this.readState();
      const nowMs = this.now();
      const { next, changed, result } = transform(locks, nowMs);
      if (!changed) {
        return result;
      }
      try {
        await this.writeState(commitSha, pruneExpiredLocks(next, nowMs), message);
        return result;
      } catch (err) {
        if (isCasRetryableError(err) && attempt < MAX_CAS_RETRIES - 1) {
          continue;
        }
        throw err;
      }
    }
    throw new SyncHttpError(
      409,
      'Não foi possível atualizar as reservas devido a alterações simultâneas. Tente novamente.',
      'LOCK_CAS_CONFLICT',
    );
  }

  async listLocks(): Promise<FileLockEntry[]> {
    const state = await this.readState();
    return state.locks;
  }

  async acquireLocks(input: {
    paths: string[];
    owner: string;
    reason?: string;
    ttlMinutes: number;
  }): Promise<{ acquired: FileLockEntry[]; conflicts: FileLockEntry[]; allLocks: FileLockEntry[] }> {
    const uniquePaths = Array.from(new Set(input.paths));
    const ttl = clampLockTtlMinutes(input.ttlMinutes);
    const reason = sanitizeLockReason(input.reason);
    const ownerNorm = normalizeOwner(input.owner);

    return this.mutate(`sync-locks: acquire ${uniquePaths.length} file(s)`, (current, nowMs) => {
      const byPath = new Map(current.map((l) => [l.path, l]));
      const acquired: FileLockEntry[] = [];
      const conflicts: FileLockEntry[] = [];
      const createdAtIso = new Date(nowMs).toISOString();
      const expiresAtIso = new Date(nowMs + ttl * 60_000).toISOString();
      let changed = false;

      for (const filePath of uniquePaths) {
        const existing = byPath.get(filePath);
        if (existing && normalizeOwner(existing.owner) !== ownerNorm) {
          conflicts.push(existing);
          continue;
        }
        const entry: FileLockEntry = {
          path: filePath,
          owner: input.owner.trim(),
          ...(reason ? { reason } : existing?.reason ? { reason: existing.reason } : {}),
          createdAtIso: existing ? existing.createdAtIso : createdAtIso,
          expiresAtIso,
        };
        byPath.set(filePath, entry);
        acquired.push(entry);
        changed = true;
      }

      const next = Array.from(byPath.values()).sort((a, b) => a.path.localeCompare(b.path));
      return {
        next,
        changed,
        result: { acquired, conflicts, allLocks: next },
      };
    });
  }

  async releaseLocks(input: {
    paths: string[];
    actor: string;
    force?: boolean;
  }): Promise<{ released: string[]; denied: FileLockEntry[]; allLocks: FileLockEntry[] }> {
    const uniquePaths = Array.from(new Set(input.paths));
    const actorNorm = normalizeOwner(input.actor);

    return this.mutate(`sync-locks: release ${uniquePaths.length} file(s)`, (current) => {
      const byPath = new Map(current.map((l) => [l.path, l]));
      const released: string[] = [];
      const denied: FileLockEntry[] = [];
      let changed = false;

      for (const filePath of uniquePaths) {
        const existing = byPath.get(filePath);
        if (!existing) continue;
        if (!input.force && normalizeOwner(existing.owner) !== actorNorm) {
          denied.push(existing);
          continue;
        }
        byPath.delete(filePath);
        released.push(filePath);
        changed = true;
      }

      const next = Array.from(byPath.values()).sort((a, b) => a.path.localeCompare(b.path));
      return {
        next,
        changed,
        result: { released, denied, allLocks: next },
      };
    });
  }

  async renewLocks(input: {
    paths: string[];
    owner: string;
    ttlMinutes: number;
  }): Promise<{ renewed: FileLockEntry[]; allLocks: FileLockEntry[] }> {
    const uniquePaths = Array.from(new Set(input.paths));
    const ttl = clampLockTtlMinutes(input.ttlMinutes);
    const ownerNorm = normalizeOwner(input.owner);

    return this.mutate(`sync-locks: renew ${uniquePaths.length} file(s)`, (current, nowMs) => {
      const byPath = new Map(current.map((l) => [l.path, l]));
      const renewed: FileLockEntry[] = [];
      const expiresAtIso = new Date(nowMs + ttl * 60_000).toISOString();
      let changed = false;

      for (const filePath of uniquePaths) {
        const existing = byPath.get(filePath);
        if (!existing || normalizeOwner(existing.owner) !== ownerNorm) continue;
        const updated: FileLockEntry = { ...existing, expiresAtIso };
        byPath.set(filePath, updated);
        renewed.push(updated);
        changed = true;
      }

      const next = Array.from(byPath.values()).sort((a, b) => a.path.localeCompare(b.path));
      return {
        next,
        changed,
        result: { renewed, allLocks: next },
      };
    });
  }
}

/**
 * In-memory lock store intended for tests and offline/local setups.
 */
export class MemoryLockStore implements LockStore {
  private locks: FileLockEntry[] = [];
  private readonly now: () => number;

  constructor(initialLocks: FileLockEntry[] = [], now: () => number = () => Date.now()) {
    this.locks = [...initialLocks];
    this.now = now;
  }

  async listLocks(): Promise<FileLockEntry[]> {
    this.locks = pruneExpiredLocks(this.locks, this.now());
    return [...this.locks];
  }

  async acquireLocks(input: {
    paths: string[];
    owner: string;
    reason?: string;
    ttlMinutes: number;
  }): Promise<{ acquired: FileLockEntry[]; conflicts: FileLockEntry[]; allLocks: FileLockEntry[] }> {
    const nowMs = this.now();
    this.locks = pruneExpiredLocks(this.locks, nowMs);
    const byPath = new Map(this.locks.map((l) => [l.path, l]));
    const ownerNorm = normalizeOwner(input.owner);
    const ttl = clampLockTtlMinutes(input.ttlMinutes);
    const reason = sanitizeLockReason(input.reason);
    const createdAtIso = new Date(nowMs).toISOString();
    const expiresAtIso = new Date(nowMs + ttl * 60_000).toISOString();
    const acquired: FileLockEntry[] = [];
    const conflicts: FileLockEntry[] = [];

    for (const filePath of new Set(input.paths)) {
      const existing = byPath.get(filePath);
      if (existing && normalizeOwner(existing.owner) !== ownerNorm) {
        conflicts.push(existing);
        continue;
      }
      const entry: FileLockEntry = {
        path: filePath,
        owner: input.owner.trim(),
        ...(reason ? { reason } : existing?.reason ? { reason: existing.reason } : {}),
        createdAtIso: existing ? existing.createdAtIso : createdAtIso,
        expiresAtIso,
      };
      byPath.set(filePath, entry);
      acquired.push(entry);
    }

    this.locks = Array.from(byPath.values()).sort((a, b) => a.path.localeCompare(b.path));
    return { acquired, conflicts, allLocks: [...this.locks] };
  }

  async releaseLocks(input: {
    paths: string[];
    actor: string;
    force?: boolean;
  }): Promise<{ released: string[]; denied: FileLockEntry[]; allLocks: FileLockEntry[] }> {
    const nowMs = this.now();
    this.locks = pruneExpiredLocks(this.locks, nowMs);
    const byPath = new Map(this.locks.map((l) => [l.path, l]));
    const actorNorm = normalizeOwner(input.actor);
    const released: string[] = [];
    const denied: FileLockEntry[] = [];

    for (const filePath of new Set(input.paths)) {
      const existing = byPath.get(filePath);
      if (!existing) continue;
      if (!input.force && normalizeOwner(existing.owner) !== actorNorm) {
        denied.push(existing);
        continue;
      }
      byPath.delete(filePath);
      released.push(filePath);
    }

    this.locks = Array.from(byPath.values()).sort((a, b) => a.path.localeCompare(b.path));
    return { released, denied, allLocks: [...this.locks] };
  }

  async renewLocks(input: {
    paths: string[];
    owner: string;
    ttlMinutes: number;
  }): Promise<{ renewed: FileLockEntry[]; allLocks: FileLockEntry[] }> {
    const nowMs = this.now();
    this.locks = pruneExpiredLocks(this.locks, nowMs);
    const byPath = new Map(this.locks.map((l) => [l.path, l]));
    const ownerNorm = normalizeOwner(input.owner);
    const ttl = clampLockTtlMinutes(input.ttlMinutes);
    const expiresAtIso = new Date(nowMs + ttl * 60_000).toISOString();
    const renewed: FileLockEntry[] = [];

    for (const filePath of new Set(input.paths)) {
      const existing = byPath.get(filePath);
      if (!existing || normalizeOwner(existing.owner) !== ownerNorm) continue;
      const updated: FileLockEntry = { ...existing, expiresAtIso };
      byPath.set(filePath, updated);
      renewed.push(updated);
    }

    this.locks = Array.from(byPath.values()).sort((a, b) => a.path.localeCompare(b.path));
    return { renewed, allLocks: [...this.locks] };
  }
}
