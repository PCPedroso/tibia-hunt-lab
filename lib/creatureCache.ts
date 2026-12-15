'use client';

import {
  type CreatureBestiaryInfo,
  normalizeCreatureLookupKey,
  sanitizeCreatureQueryName,
} from '@/lib/creatures';

const CREATURE_CACHE_KEY = 'thl-creature-bestiary-cache-v1';
const CLIENT_CACHE_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days
const CLIENT_MISS_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours for unmatched custom mobs
const MAX_CLIENT_CACHE_ENTRIES = 250;

interface StoredCreatureEntry {
  expiresAtMs: number;
  info: CreatureBestiaryInfo | null;
}

type StoredCacheMap = Record<string, StoredCreatureEntry>;

const inMemoryClientCache = new Map<string, StoredCreatureEntry>();
const inflightRequests = new Map<
  string,
  Promise<Record<string, CreatureBestiaryInfo>>
>();

function readLocalStore(): StoredCacheMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(CREATURE_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as StoredCacheMap;
  } catch {
    return {};
  }
}

function writeLocalStore(map: StoredCacheMap): void {
  if (typeof window === 'undefined') return;
  try {
    const entries = Object.entries(map);
    if (entries.length > MAX_CLIENT_CACHE_ENTRIES) {
      entries.sort((a, b) => a[1].expiresAtMs - b[1].expiresAtMs);
      const trimmed = entries.slice(entries.length - MAX_CLIENT_CACHE_ENTRIES);
      window.localStorage.setItem(
        CREATURE_CACHE_KEY,
        JSON.stringify(Object.fromEntries(trimmed)),
      );
      return;
    }
    window.localStorage.setItem(CREATURE_CACHE_KEY, JSON.stringify(map));
  } catch {
    // Ignore localStorage quota errors
  }
}

export function clearClientCreatureCache(): void {
  inMemoryClientCache.clear();
  inflightRequests.clear();
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(CREATURE_CACHE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
}

export function getCachedCreaturesSnapshot(
  names: string[],
): Record<string, CreatureBestiaryInfo> {
  const now = Date.now();
  const stored = readLocalStore();
  const result: Record<string, CreatureBestiaryInfo> = {};

  for (const raw of names) {
    const clean = sanitizeCreatureQueryName(raw);
    if (!clean) continue;
    const key = normalizeCreatureLookupKey(clean);
    const mem = inMemoryClientCache.get(key);
    if (mem && mem.expiresAtMs > now) {
      if (mem.info) result[key] = mem.info;
      continue;
    }
    const local = stored[key];
    if (local && local.expiresAtMs > now) {
      inMemoryClientCache.set(key, local);
      if (local.info) result[key] = local.info;
    }
  }

  return result;
}

export async function fetchCreaturesBestiary(
  names: string[],
): Promise<Record<string, CreatureBestiaryInfo>> {
  const now = Date.now();
  const stored = readLocalStore();
  const result: Record<string, CreatureBestiaryInfo> = {};
  const missingNames: string[] = [];
  const seenKeys = new Set<string>();

  for (const raw of names) {
    const clean = sanitizeCreatureQueryName(raw);
    if (!clean) continue;
    const key = normalizeCreatureLookupKey(clean);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    const mem = inMemoryClientCache.get(key);
    if (mem && mem.expiresAtMs > now) {
      if (mem.info) result[key] = mem.info;
      continue;
    }

    const local = stored[key];
    if (local && local.expiresAtMs > now) {
      inMemoryClientCache.set(key, local);
      if (local.info) result[key] = local.info;
      continue;
    }

    missingNames.push(clean);
  }

  if (missingNames.length === 0) {
    return result;
  }

  const batchKey = missingNames
    .map((n) => normalizeCreatureLookupKey(n))
    .sort()
    .join('|');

  let pending = inflightRequests.get(batchKey);
  if (!pending) {
    pending = (async () => {
      try {
        const chunks: string[][] = [];
        for (let i = 0; i < missingNames.length; i += 25) {
          chunks.push(missingNames.slice(i, i + 25));
        }

        const fetched: Record<string, CreatureBestiaryInfo> = {};
        const nextStore = readLocalStore();
        const fetchTime = Date.now();

        for (const chunk of chunks) {
          const url = `/api/creatures?names=${encodeURIComponent(
            chunk.join(','),
          )}`;
          const res = await fetch(url, { method: 'GET' });
          if (!res.ok) continue;

          const body = (await res.json()) as {
            creatures?: Record<string, CreatureBestiaryInfo>;
            partial?: boolean;
          };
          const creatures = body.creatures ?? {};

          for (const name of chunk) {
            const k = normalizeCreatureLookupKey(name);
            const info = creatures[k] ?? null;
            if (info) {
              fetched[k] = info;
              const entry: StoredCreatureEntry = {
                expiresAtMs: fetchTime + CLIENT_CACHE_TTL_MS,
                info,
              };
              inMemoryClientCache.set(k, entry);
              nextStore[k] = entry;
            } else if (!body.partial) {
              const missEntry: StoredCreatureEntry = {
                expiresAtMs: fetchTime + CLIENT_MISS_TTL_MS,
                info: null,
              };
              inMemoryClientCache.set(k, missEntry);
              nextStore[k] = missEntry;
            }
          }
        }

        writeLocalStore(nextStore);
        return fetched;
      } catch {
        return {};
      } finally {
        inflightRequests.delete(batchKey);
      }
    })();

    inflightRequests.set(batchKey, pending);
  }

  const fetchedMissing = await pending;
  return { ...result, ...fetchedMissing };
}
