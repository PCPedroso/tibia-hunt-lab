import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from '@/app/api/creatures/route';
import { clearServerCreatureCacheForTests } from '@/lib/creatureServerCache';

const MOCK_WIKI_RESPONSE = {
  query: {
    pages: {
      '101': {
        title: 'Exotic Bat',
        revisions: [
          {
            slots: {
              main: {
                '*': `{{Infobox Creature
| hp = 1500
| exp = 1200
| armor = 28
| mitigation = 1.90
| bestiaryclass = Mammal
| bestiarylevel = Medium
| physicalDmgMod = 100%
| earthDmgMod = 70%
| fireDmgMod = 110%
| deathDmgMod = 100%
| energyDmgMod = 100%
| holyDmgMod = 100%
| iceDmgMod = 100%
}}`,
              },
            },
          },
        ],
      },
      '102': {
        title: 'Exotic Cave Spider',
        revisions: [
          {
            slots: {
              main: {
                '*': `{{Infobox Creature
| hp = 1900
| exp = 1400
| armor = 32
| mitigation = 2.40
| bestiaryclass = Vermin
| bestiarylevel = Medium
| physicalDmgMod = 100%
| earthDmgMod = 0%
| fireDmgMod = 110%
| deathDmgMod = 100%
| energyDmgMod = 100%
| holyDmgMod = 100%
| iceDmgMod = 100%
}}`,
              },
            },
          },
        ],
      },
    },
  },
};

describe('GET /api/creatures', () => {
  beforeEach(() => {
    clearServerCreatureCacheForTests();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('returns 400 when names parameter is missing or contains only invalid characters', async () => {
    const resEmpty = await GET(
      new NextRequest('http://localhost:3000/api/creatures'),
    );
    expect(resEmpty.status).toBe(400);

    const resInvalid = await GET(
      new NextRequest(
        'http://localhost:3000/api/creatures?names=%3Cscript%3E,https://bad.host',
      ),
    );
    expect(resInvalid.status).toBe(400);
  });

  it('fetches from fixed tibia.fandom.com origin and serves subsequent requests from server memory cache', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => MOCK_WIKI_RESPONSE,
    });
    vi.stubGlobal('fetch', fetchMock);

    const req1 = new NextRequest(
      'http://localhost:3000/api/creatures?names=Exotic%20Bat,Exotic%20Cave%20Spider',
    );
    const res1 = await GET(req1);
    expect(res1.status).toBe(200);
    const body1 = (await res1.json()) as {
      creatures: Record<string, { hp: number; exp: number; elements: { Earth: number; Fire: number } }>;
      partial: boolean;
    };

    expect(body1.partial).toBe(false);
    expect(body1.creatures['exotic bat']?.hp).toBe(1500);
    expect(body1.creatures['exotic cave spider']?.elements.Earth).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const calledUrl = new URL(String(fetchMock.mock.calls[0][0]));
    expect(calledUrl.origin).toBe('https://tibia.fandom.com');
    expect(calledUrl.pathname).toBe('/api.php');

    // Second request must be served completely from in-memory cache
    const req2 = new NextRequest(
      'http://localhost:3000/api/creatures?names=Exotic%20Bat,Exotic%20Cave%20Spider',
    );
    const res2 = await GET(req2);
    expect(res2.status).toBe(200);
    const body2 = (await res2.json()) as {
      creatures: Record<string, { hp: number }>;
      partial: boolean;
    };
    expect(body2.creatures['exotic bat']?.hp).toBe(1500);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('caps lookup batch at 25 unique creature names per request', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ query: { pages: {} } }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const names = Array.from({ length: 32 }, (_, i) => `Creature ${i + 1}`).join(
      ',',
    );
    const res = await GET(
      new NextRequest(
        `http://localhost:3000/api/creatures?names=${encodeURIComponent(names)}`,
      ),
    );
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const calledUrl = new URL(String(fetchMock.mock.calls[0][0]));
    const titlesParam = calledUrl.searchParams.get('titles') ?? '';
    expect(titlesParam.split('|')).toHaveLength(25);
  });

  it('returns partial: true gracefully when upstream TibiaWiki fails', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 503,
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await GET(
      new NextRequest('http://localhost:3000/api/creatures?names=Exotic%20Bat'),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      creatures: Record<string, unknown>;
      partial: boolean;
    };
    expect(body.partial).toBe(true);
    expect(body.creatures).toEqual({});
  });
});
