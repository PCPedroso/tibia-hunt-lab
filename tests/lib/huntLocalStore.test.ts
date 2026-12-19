import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearScopedHuntCaches,
  countScopedHuntCacheEntries,
  pruneOrphanedReportHuntMeta,
  readHuntAliases,
  readLocalRtcHuntProfiles,
  readReportHuntMetaMap,
  removeReportHuntMeta,
  saveReportHuntMeta,
  upsertHuntAlias,
  upsertLocalRtcHuntProfile,
} from '@/lib/huntLocalStore';
import { recognizeHuntFromMonsters } from '@/lib/huntRecognizer';

describe('huntLocalStore', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('isolates aliases, report meta, and RTC profiles by uid', () => {
    const rec = recognizeHuntFromMonsters({
      durationSeconds: 3600,
      killedMonsters: [
        { name: 'Cobra Assassin', count: 200 },
        { name: 'Cobra Scout', count: 180 },
        { name: 'Cobra Vizier', count: 120 },
      ],
    })!;

    upsertHuntAlias(
      {
        signatureHash: rec.signatureHash,
        displayName: 'Cobra User A',
        monsterKeys: Object.keys(rec.monsterWeights),
        monsterWeights: rec.monsterWeights,
        updatedAtMs: Date.now(),
      },
      'user-a',
    );
    saveReportHuntMeta('rep-1', { ...rec, displayName: 'Cobra User A', nameSource: 'user-renamed' }, 'user-a');
    upsertLocalRtcHuntProfile(
      {
        huntKey: rec.huntKey,
        displayName: 'Cobra User A',
        vocation: 'ek',
        rotationMode: 'rtc',
        weightedElements: {
          Physical: 90,
          Earth: 95,
          Fire: 105,
          Death: 100,
          Energy: 110,
          Holy: 100,
          Ice: 100,
          Healing: 100,
        },
        weightedMitigationPct: 14,
        maxMonsterDmg: 1200,
        suggestedSpellSlots: [],
        suggestedRuneSlots: [],
        suggestedOrderNames: ['exori gran', 'exori'],
        suggestedDpsAoe: 2400,
        suggestedGpPerHour: 150000,
        suggestedKnightWeaponElement: 'Energy',
        ineffectiveAlerts: [],
        matchedCount: 3,
        totalCreatures: 3,
        pullAssumed: 8,
        source: 'hunt-local-draft',
        updatedAtMs: Date.now(),
      },
      'user-a',
    );

    expect(readHuntAliases('user-a')).toHaveLength(1);
    expect(readHuntAliases('user-b')).toHaveLength(0);
    expect(Object.keys(readReportHuntMetaMap('user-a'))).toEqual(['rep-1']);
    expect(Object.keys(readReportHuntMetaMap('user-b'))).toEqual([]);
    expect(Object.keys(readLocalRtcHuntProfiles('user-a'))).toEqual(['cobra-bastion']);
    expect(Object.keys(readLocalRtcHuntProfiles('user-b'))).toEqual([]);
  });

  it('preserves user-renamed entries, prunes orphans, and upserts RTC profiles idempotently', () => {
    const rec = recognizeHuntFromMonsters({
      durationSeconds: 3600,
      killedMonsters: [
        { name: 'Flimsy Lost Soul', count: 300 },
        { name: 'Mean Lost Soul', count: 120 },
      ],
    })!;

    saveReportHuntMeta(
      'rep-1',
      { ...rec, displayName: 'Flimsy Port Hope (Meu)', nameSource: 'user-renamed' },
      'u1',
    );
    const reanalyzed = saveReportHuntMeta(
      'rep-1',
      { ...rec, displayName: 'Flimsy Lost Soul (Jakundaf / Venore)', nameSource: 'auto-catalog' },
      'u1',
    );
    expect(reanalyzed.displayName).toBe('Flimsy Port Hope (Meu)');
    expect(reanalyzed.nameSource).toBe('user-renamed');

    saveReportHuntMeta('rep-orphan', rec, 'u1');
    expect(pruneOrphanedReportHuntMeta(['rep-1'], 'u1')).toBe(1);
    expect(Object.keys(readReportHuntMetaMap('u1'))).toEqual(['rep-1']);

    removeReportHuntMeta('rep-1', 'u1');
    expect(countScopedHuntCacheEntries('u1').reportHuntMetaCount).toBe(0);

    clearScopedHuntCaches('u1');
    expect(countScopedHuntCacheEntries('u1')).toEqual({
      huntAliasesCount: 0,
      reportHuntMetaCount: 0,
      rtcHuntProfilesCount: 0,
    });
  });

  it('survives malformed JSON in localStorage without throwing', () => {
    window.localStorage.setItem('thl-hunt-aliases-v1:u-bad', '{not-json');
    expect(readHuntAliases('u-bad')).toEqual([]);
  });
});
