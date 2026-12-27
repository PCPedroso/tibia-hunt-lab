'use client';

import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { auth, db } from '@/lib/firebase/client';
import { handleFirestoreError, OperationType } from '@/lib/firebase/errors';
import { slugifyHuntName } from '@/lib/huntFinderImage';

export const RUBINOT_HUNTS_COLLECTION = 'rubinot_hunts';
export const RUBINOT_HUNTS_CACHE_KEY = 'thl-rubinot-hunts-cache-v1';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export interface RubinotHuntRecord {
  id: string;
  name: string;
  location: string;
  minLevel: number;
  xpPerHourMin: number;
  xpPerHourMax: number;
  lootPerHourMin: number;
  lootPerHourMax: number;
  creatures: string[];
  source: 'rubinot-hunt-finder';
  submittedBy: string;
  verifiedPng: true;
  captureTimestamp: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface PublishRubinotHuntInput {
  name: string;
  location: string;
  minLevel: number;
  xpPerHourMin: number;
  xpPerHourMax: number;
  lootPerHourMin: number;
  lootPerHourMax: number;
  creatures: string[];
  captureTimestamp: string;
}

interface CachedRubinotHuntsPayload {
  cachedAtMs: number;
  items: RubinotHuntRecord[];
}

function isValidRecordShape(value: unknown): value is RubinotHuntRecord {
  if (!value || typeof value !== 'object') return false;
  const r = value as Partial<RubinotHuntRecord>;
  return (
    typeof r.id === 'string' &&
    r.id.length >= 2 &&
    typeof r.name === 'string' &&
    r.name.length >= 2 &&
    typeof r.location === 'string' &&
    r.location.length >= 2 &&
    typeof r.minLevel === 'number' &&
    typeof r.xpPerHourMin === 'number' &&
    typeof r.xpPerHourMax === 'number' &&
    typeof r.lootPerHourMin === 'number' &&
    typeof r.lootPerHourMax === 'number' &&
    Array.isArray(r.creatures) &&
    r.creatures.length >= 1 &&
    r.source === 'rubinot-hunt-finder' &&
    r.verifiedPng === true
  );
}

export function readCachedRubinotHunts(): RubinotHuntRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RUBINOT_HUNTS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Partial<CachedRubinotHuntsPayload>;
    if (
      !parsed ||
      typeof parsed.cachedAtMs !== 'number' ||
      !Array.isArray(parsed.items)
    ) {
      return [];
    }
    return parsed.items.filter(isValidRecordShape);
  } catch {
    return [];
  }
}

function writeCachedRubinotHunts(items: RubinotHuntRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: CachedRubinotHuntsPayload = {
      cachedAtMs: Date.now(),
      items,
    };
    window.localStorage.setItem(RUBINOT_HUNTS_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

function isCacheFresh(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem(RUBINOT_HUNTS_CACHE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Partial<CachedRubinotHuntsPayload>;
    return (
      typeof parsed.cachedAtMs === 'number' &&
      Date.now() - parsed.cachedAtMs < CACHE_TTL_MS &&
      Array.isArray(parsed.items)
    );
  } catch {
    return false;
  }
}

function toTimestampMs(value: unknown): number | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const maybe = value as { toMillis?: () => number; seconds?: number };
  if (typeof maybe.toMillis === 'function') return maybe.toMillis();
  if (typeof maybe.seconds === 'number') return maybe.seconds * 1000;
  return undefined;
}

/**
 * Fetches verified RubinOT Hunt Finder catalog entries once (24h localStorage cache).
 * Quota-safe: bounded query with explicit verifiedPng filter + limit(150).
 */
export async function fetchRubinotHuntsCatalog(options?: {
  forceRefresh?: boolean;
}): Promise<RubinotHuntRecord[]> {
  if (!options?.forceRefresh && isCacheFresh()) {
    return readCachedRubinotHunts();
  }

  try {
    const q = query(
      collection(db, RUBINOT_HUNTS_COLLECTION),
      where('verifiedPng', '==', true),
      limit(150),
    );
    const snap = await getDocs(q);
    const items: RubinotHuntRecord[] = [];
    for (const d of snap.docs) {
      const raw = d.data();
      const record: RubinotHuntRecord = {
        id: d.id,
        name: String(raw.name ?? ''),
        location: String(raw.location ?? ''),
        minLevel: Number(raw.minLevel ?? 0),
        xpPerHourMin: Number(raw.xpPerHourMin ?? 0),
        xpPerHourMax: Number(raw.xpPerHourMax ?? 0),
        lootPerHourMin: Number(raw.lootPerHourMin ?? 0),
        lootPerHourMax: Number(raw.lootPerHourMax ?? 0),
        creatures: Array.isArray(raw.creatures)
          ? raw.creatures.map((c) => String(c)).filter(Boolean)
          : [],
        source: 'rubinot-hunt-finder',
        submittedBy: String(raw.submittedBy ?? ''),
        verifiedPng: true,
        captureTimestamp: String(raw.captureTimestamp ?? ''),
        createdAtMs: toTimestampMs(raw.createdAt),
        updatedAtMs: toTimestampMs(raw.updatedAt),
      };
      if (isValidRecordShape(record)) {
        items.push(record);
      }
    }
    items.sort((a, b) => a.minLevel - b.minLevel || a.name.localeCompare(b.name));
    writeCachedRubinotHunts(items);
    return items;
  } catch (error) {
    // Fall back gracefully when offline or rules aren't deployed yet.
    console.warn(
      'Unable to load RubinOT Hunt Finder catalog:',
      error instanceof Error ? error.message : String(error),
    );
    return readCachedRubinotHunts();
  }
}

/**
 * Publishes a verified RubinOT Hunt Finder entry directly to `/rubinot_hunts/{huntSlug}`
 * and updates the local cache immediately.
 */
export async function publishRubinotHunt(
  input: PublishRubinotHuntInput,
): Promise<RubinotHuntRecord> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Authentication required to publish hunts.');
  }

  const cleanName = input.name.trim().slice(0, 80);
  const cleanLocation = input.location.trim().slice(0, 80);
  const slug = slugifyHuntName(cleanName);
  const cleanCreatures = Array.from(
    new Set(
      input.creatures
        .map((c) => c.trim().slice(0, 60))
        .filter((c) => c.length >= 2),
    ),
  ).slice(0, 30);

  if (cleanName.length < 2 || cleanLocation.length < 2 || cleanCreatures.length === 0) {
    throw new Error('Invalid hunt payload.');
  }

  const xpMin = Math.max(0, Math.min(500_000_000, Math.round(input.xpPerHourMin)));
  const xpMax = Math.max(xpMin, Math.min(500_000_000, Math.round(input.xpPerHourMax)));
  const lootMin = Math.max(0, Math.min(500_000_000, Math.round(input.lootPerHourMin)));
  const lootMax = Math.max(lootMin, Math.min(500_000_000, Math.round(input.lootPerHourMax)));
  const minLevel = Math.max(0, Math.min(5000, Math.round(input.minLevel)));
  const captureTimestamp = input.captureTimestamp.trim().slice(0, 40);

  const docPath = `${RUBINOT_HUNTS_COLLECTION}/${slug}`;
  const docRef = doc(db, RUBINOT_HUNTS_COLLECTION, slug);

  try {
    const existingSnap = await getDoc(docRef);
    const exists = existingSnap.exists();

    if (exists) {
      await setDoc(
        docRef,
        {
          id: slug,
          name: cleanName,
          location: cleanLocation,
          minLevel,
          xpPerHourMin: xpMin,
          xpPerHourMax: xpMax,
          lootPerHourMin: lootMin,
          lootPerHourMax: lootMax,
          creatures: cleanCreatures,
          source: 'rubinot-hunt-finder',
          submittedBy: existingSnap.data()?.submittedBy ?? user.uid,
          verifiedPng: true,
          captureTimestamp,
          createdAt: existingSnap.data()?.createdAt ?? serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: false },
      );
    } else {
      await setDoc(docRef, {
        id: slug,
        name: cleanName,
        location: cleanLocation,
        minLevel,
        xpPerHourMin: xpMin,
        xpPerHourMax: xpMax,
        lootPerHourMin: lootMin,
        lootPerHourMax: lootMax,
        creatures: cleanCreatures,
        source: 'rubinot-hunt-finder',
        submittedBy: user.uid,
        verifiedPng: true,
        captureTimestamp,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const record: RubinotHuntRecord = {
      id: slug,
      name: cleanName,
      location: cleanLocation,
      minLevel,
      xpPerHourMin: xpMin,
      xpPerHourMax: xpMax,
      lootPerHourMin: lootMin,
      lootPerHourMax: lootMax,
      creatures: cleanCreatures,
      source: 'rubinot-hunt-finder',
      submittedBy: exists ? String(existingSnap.data()?.submittedBy ?? user.uid) : user.uid,
      verifiedPng: true,
      captureTimestamp,
      updatedAtMs: Date.now(),
      createdAtMs: exists ? toTimestampMs(existingSnap.data()?.createdAt) : Date.now(),
    };

    const current = readCachedRubinotHunts().filter((item) => item.id !== slug);
    const next = [...current, record].sort(
      (a, b) => a.minLevel - b.minLevel || a.name.localeCompare(b.name),
    );
    writeCachedRubinotHunts(next);

    return record;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}
