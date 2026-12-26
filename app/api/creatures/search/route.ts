import { NextRequest, NextResponse } from 'next/server';
import { normalizeCreatureLookupKey, sanitizeCreatureQueryName } from '@/lib/creatures';

const TIBIAWIKI_API_ORIGIN = 'https://tibia.fandom.com/api.php';
const INDEX_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const MAX_PAGES_TO_FETCH = 6;
const MAX_SUGGESTIONS = 12;
const MIN_QUERY_LENGTH = 3;

interface CategoryMembersResponse {
  continue?: { cmcontinue?: string };
  query?: {
    categorymembers?: Array<{ title?: string }>;
  };
}

let cachedCreatureIndex: { names: string[]; expiresAtMs: number } | null = null;
let inflightIndexPromise: Promise<string[]> | null = null;

function isExcludedWikiTitle(title: string): boolean {
  if (!title || title.includes('/')) return true;
  if (title === 'Free Account Bestiary') return true;
  if (/^(list of|category:|bestiary|creatures\b)/i.test(title)) return true;
  return false;
}

async function fetchBestiaryCreatureIndex(): Promise<string[]> {
  const seen = new Set<string>();
  const names: string[] = [];
  let cmcontinue = '';

  for (let i = 0; i < MAX_PAGES_TO_FETCH; i += 1) {
    const apiUrl = new URL(TIBIAWIKI_API_ORIGIN);
    apiUrl.searchParams.set('action', 'query');
    apiUrl.searchParams.set('list', 'categorymembers');
    apiUrl.searchParams.set('cmtitle', 'Category:Bestiary_Creatures');
    apiUrl.searchParams.set('cmtype', 'page');
    apiUrl.searchParams.set('cmlimit', '500');
    apiUrl.searchParams.set('format', 'json');
    if (cmcontinue) {
      apiUrl.searchParams.set('cmcontinue', cmcontinue);
    }

    const upstream = await fetch(apiUrl.toString(), {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'TibiaHuntLab/1.0 (+https://tibia.fandom.com)',
      },
      signal: AbortSignal.timeout(7000),
      next: { revalidate: 86400 },
    });

    if (!upstream.ok) {
      throw new Error(`TibiaWiki upstream error: ${upstream.status}`);
    }

    const data = (await upstream.json()) as CategoryMembersResponse;
    for (const member of data.query?.categorymembers ?? []) {
      const title = member.title?.trim() ?? '';
      if (isExcludedWikiTitle(title)) continue;
      const key = normalizeCreatureLookupKey(title);
      if (seen.has(key)) continue;
      seen.add(key);
      names.push(title);
    }

    cmcontinue = data.continue?.cmcontinue ?? '';
    if (!cmcontinue) break;
  }

  return names.sort((a, b) => a.localeCompare(b));
}

async function getBestiaryCreatureIndex(now: number): Promise<string[]> {
  if (cachedCreatureIndex && cachedCreatureIndex.expiresAtMs > now) {
    return cachedCreatureIndex.names;
  }

  if (!inflightIndexPromise) {
    inflightIndexPromise = fetchBestiaryCreatureIndex()
      .then((names) => {
        if (names.length > 0) {
          cachedCreatureIndex = {
            names,
            expiresAtMs: Date.now() + INDEX_CACHE_TTL_MS,
          };
        }
        return names;
      })
      .finally(() => {
        inflightIndexPromise = null;
      });
  }

  try {
    return await inflightIndexPromise;
  } catch (err) {
    // Serve stale in-memory index if upstream is temporarily unavailable
    if (cachedCreatureIndex && cachedCreatureIndex.names.length > 0) {
      return cachedCreatureIndex.names;
    }
    throw err;
  }
}

function rankCreatureMatches(names: string[], rawQuery: string): string[] {
  const q = normalizeCreatureLookupKey(rawQuery);
  if (!q) return [];

  const scored: Array<{ name: string; score: number }> = [];
  for (const name of names) {
    const key = normalizeCreatureLookupKey(name);
    const idx = key.indexOf(q);
    if (idx === -1) continue;

    let score = 3;
    if (key === q) {
      score = 0;
    } else if (idx === 0) {
      score = 1;
    } else if (key[idx - 1] === ' ' || key[idx - 1] === '-') {
      score = 2;
    }

    scored.push({ name, score });
  }

  scored.sort((a, b) => {
    if (a.score !== b.score) return a.score - b.score;
    if (a.name.length !== b.name.length) return a.name.length - b.name.length;
    return a.name.localeCompare(b.name);
  });

  return scored.slice(0, MAX_SUGGESTIONS).map((entry) => entry.name);
}

export async function GET(req: NextRequest) {
  const rawQuery = req.nextUrl.searchParams.get('q') ?? '';
  const cleanQuery = sanitizeCreatureQueryName(rawQuery);

  if (!cleanQuery || cleanQuery.length < MIN_QUERY_LENGTH) {
    return NextResponse.json(
      { suggestions: [] },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store' },
      },
    );
  }

  try {
    const index = await getBestiaryCreatureIndex(Date.now());
    const suggestions = rankCreatureMatches(index, cleanQuery);

    return NextResponse.json(
      { suggestions },
      {
        status: 200,
        headers: {
          'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
        },
      },
    );
  } catch {
    return NextResponse.json(
      { suggestions: [], partial: true },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store' },
      },
    );
  }
}
