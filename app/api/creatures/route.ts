import { NextRequest, NextResponse } from 'next/server';
import {
  type CreatureBestiaryInfo,
  normalizeCreatureLookupKey,
  parseTibiaWikiCreatureWikitext,
  sanitizeCreatureQueryName,
} from '@/lib/creatures';
import {
  getServerCreatureCacheEntry,
  setServerCreatureCacheEntry,
} from '@/lib/creatureServerCache';

const TIBIAWIKI_API_ORIGIN = 'https://tibia.fandom.com/api.php';
const MAX_NAMES_PER_REQUEST = 25;

function toWikiTitle(name: string): string {
  return name.trim().replace(/\s+/g, '_');
}

interface MediaWikiQueryResponse {
  query?: {
    normalized?: Array<{ from?: string; to?: string }>;
    redirects?: Array<{ from?: string; to?: string }>;
    pages?: Record<
      string,
      {
        title?: string;
        missing?: boolean;
        revisions?: Array<{
          slots?: {
            main?: {
              '*'?: string;
            };
          };
        }>;
      }
    >;
  };
}

export async function GET(req: NextRequest) {
  const rawNames = req.nextUrl.searchParams.get('names') ?? '';
  const requestedParts = rawNames
    .split(',')
    .map((part) => sanitizeCreatureQueryName(part))
    .filter((part): part is string => Boolean(part));

  const uniqueRequested: string[] = [];
  const seenKeys = new Set<string>();
  for (const name of requestedParts) {
    const key = normalizeCreatureLookupKey(name);
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      uniqueRequested.push(name);
    }
    if (uniqueRequested.length >= MAX_NAMES_PER_REQUEST) break;
  }

  if (uniqueRequested.length === 0) {
    return NextResponse.json(
      { creatures: {}, partial: false },
      {
        status: 400,
        headers: { 'Cache-Control': 'no-store' },
      },
    );
  }

  const now = Date.now();
  const resultMap: Record<string, CreatureBestiaryInfo> = {};
  const toFetch: string[] = [];

  for (const name of uniqueRequested) {
    const key = normalizeCreatureLookupKey(name);
    const cached = getServerCreatureCacheEntry(key, now);
    if (cached.hit) {
      if (cached.data) {
        resultMap[key] = cached.data;
      }
    } else {
      toFetch.push(name);
    }
  }

  let partial = false;

  if (toFetch.length > 0) {
    try {
      const apiUrl = new URL(TIBIAWIKI_API_ORIGIN);
      apiUrl.searchParams.set('action', 'query');
      apiUrl.searchParams.set(
        'titles',
        toFetch.map(toWikiTitle).join('|'),
      );
      apiUrl.searchParams.set('prop', 'revisions');
      apiUrl.searchParams.set('rvprop', 'content');
      apiUrl.searchParams.set('rvslots', 'main');
      apiUrl.searchParams.set('redirects', '1');
      apiUrl.searchParams.set('format', 'json');

      const upstream = await fetch(apiUrl.toString(), {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'TibiaHuntLab/1.0 (+https://tibia.fandom.com)',
        },
        signal: AbortSignal.timeout(6000),
        next: { revalidate: 86400 },
      });

      if (!upstream.ok) {
        partial = true;
      } else {
        const json = (await upstream.json()) as MediaWikiQueryResponse;
        const normalizedMap = new Map<string, string>();
        for (const n of json.query?.normalized ?? []) {
          if (n.from && n.to) {
            normalizedMap.set(normalizeCreatureLookupKey(n.from), n.to);
          }
        }
        const redirectMap = new Map<string, string>();
        for (const r of json.query?.redirects ?? []) {
          if (r.from && r.to) {
            redirectMap.set(normalizeCreatureLookupKey(r.from), r.to);
          }
        }

        const pagesByTitle = new Map<
          string,
          { title: string; wikitext: string }
        >();
        for (const page of Object.values(json.query?.pages ?? {})) {
          if (page.missing || !page.title) continue;
          const wikitext = page.revisions?.[0]?.slots?.main?.['*'] ?? '';
          if (wikitext) {
            pagesByTitle.set(normalizeCreatureLookupKey(page.title), {
              title: page.title,
              wikitext,
            });
          }
        }

        for (const reqName of toFetch) {
          const reqKey = normalizeCreatureLookupKey(reqName);
          const step1 = normalizedMap.get(reqKey) ?? reqName;
          const step2 =
            redirectMap.get(normalizeCreatureLookupKey(step1)) ?? step1;
          const page =
            pagesByTitle.get(normalizeCreatureLookupKey(step2)) ??
            pagesByTitle.get(reqKey);

          if (!page) {
            setServerCreatureCacheEntry(reqKey, null, now);
            continue;
          }

          const parsed = parseTibiaWikiCreatureWikitext(
            reqName,
            page.title,
            page.wikitext,
            now,
          );
          setServerCreatureCacheEntry(reqKey, parsed, now);
          if (parsed) {
            resultMap[reqKey] = parsed;
          }
        }
      }
    } catch {
      partial = true;
    }
  }

  return NextResponse.json(
    { creatures: resultMap, partial },
    {
      status: 200,
      headers: {
        'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800',
      },
    },
  );
}
