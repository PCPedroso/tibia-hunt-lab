import type { CreatureBestiaryInfo } from '@/lib/creatures';

const SERVER_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_SERVER_CACHE_ENTRIES = 500;

interface CacheEntry {
  expiresAtMs: number;
  data: CreatureBestiaryInfo | null;
}

const serverCreatureCache = new Map<string, CacheEntry>();

export function getServerCreatureCacheEntry(
  key: string,
  now = Date.now(),
): { hit: true; data: CreatureBestiaryInfo | null } | { hit: false } {
  const cached = serverCreatureCache.get(key);
  if (cached && cached.expiresAtMs > now) {
    return { hit: true, data: cached.data };
  }
  return { hit: false };
}

export function setServerCreatureCacheEntry(
  key: string,
  data: CreatureBestiaryInfo | null,
  now = Date.now(),
): void {
  if (serverCreatureCache.size >= MAX_SERVER_CACHE_ENTRIES) {
    const oldestKey = serverCreatureCache.keys().next().value;
    if (oldestKey) serverCreatureCache.delete(oldestKey);
  }
  serverCreatureCache.set(key, {
    expiresAtMs: now + SERVER_CACHE_TTL_MS,
    data,
  });
}

export function clearServerCreatureCacheForTests(): void {
  serverCreatureCache.clear();
}
