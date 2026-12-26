import { describe, expect, it } from 'vitest';
import type { CreatureBestiaryInfo } from '@/lib/creatures';
import {
  HUNT_SIGNATURE_CATALOG,
} from '@/lib/huntCatalog';
import {
  recognizeHuntFromMonsters,
  resolveHuntMetaPreservingUserName,
} from '@/lib/huntRecognizer';
import {
  buildScopedStorageKey,
  canSyncCapabilityToCloud,
} from '@/lib/storageCapabilities';

function makeCreature(name: string, hp: number): CreatureBestiaryInfo {
  return {
    name,
    canonicalName: name,
    hp,
    exp: hp,
    armor: 0,
    mitigationPct: 0,
    maxDmg: 500,
    bestiaryClass: '',
    bestiaryLevel: 'Hard',
    bestiaryKills: 2500,
    charmPoints: 50,
    elements: {
      Physical: 100,
      Earth: 100,
      Fire: 100,
      Death: 100,
      Energy: 100,
      Holy: 100,
      Ice: 100,
      Healing: 100,
    },
    source: 'tibiawiki',
    fetchedAtMs: Date.now(),
  };
}

describe('huntCatalog & storageCapabilities', () => {
  it('has unique hunt IDs across the curated catalog', () => {
    const ids = HUNT_SIGNATURE_CATALOG.map((h) => h.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('gates cloud sync capabilities to Pro and Elite only', () => {
    expect(canSyncCapabilityToCloud('hunt-aliases', 'visitor')).toBe(false);
    expect(canSyncCapabilityToCloud('hunt-aliases', 'free')).toBe(false);
    expect(canSyncCapabilityToCloud('hunt-aliases', 'pro')).toBe(true);
    expect(canSyncCapabilityToCloud('hunt-aliases', 'elite')).toBe(true);
    expect(canSyncCapabilityToCloud('creature-bestiary-cache', 'elite')).toBe(false);
    expect(canSyncCapabilityToCloud('hunt-match-scores', 'pro')).toBe(false);
    expect(buildScopedStorageKey('thl-hunt-aliases-v1', 'u123')).toBe(
      'thl-hunt-aliases-v1:u123',
    );
    expect(buildScopedStorageKey('thl-hunt-aliases-v1', null)).toBe(
      'thl-hunt-aliases-v1:visitor',
    );
  });
});

describe('recognizeHuntFromMonsters', () => {
  it('recognizes Asura Mirror and distinguishes it from Asura Palace and True Asuras', () => {
    const mirror = recognizeHuntFromMonsters({
      durationSeconds: 3600,
      killedMonsters: [
        { name: 'Dawnfire Asura', count: 240 },
        { name: 'Midnight Asura', count: 220 },
        { name: 'Frost Flower Asura', count: 160 },
        { name: 'Hellspawn', count: 40 },
        { name: 'Rat', count: 1 }, // walk-through noise
      ],
    });
    expect(mirror).not.toBeNull();
    expect(mirror?.spotId).toBe('asura-mirror');
    expect(mirror?.nameSource).toBe('auto-catalog');
    expect(mirror?.confidence).toBe('high');

    const palace = recognizeHuntFromMonsters({
      durationSeconds: 3600,
      killedMonsters: [
        { name: 'Dawnfire Asura', count: 210 },
        { name: 'Midnight Asura', count: 190 },
        { name: 'Hellspawn', count: 110 },
      ],
    });
    expect(palace?.spotId).toBe('asura-palace');

    const trueAsuras = recognizeHuntFromMonsters({
      durationSeconds: 3600,
      killedMonsters: [
        { name: 'True Dawnfire Asura', count: 180 },
        { name: 'True Midnight Asura', count: 170 },
        { name: 'True Frost Flower Asura', count: 160 },
      ],
    });
    expect(trueAsuras?.spotId).toBe('true-asuras');
  });

  it('weights by count * hp when Bestiary data is available', () => {
    const res = recognizeHuntFromMonsters({
      durationSeconds: 3600,
      killedMonsters: [
        { name: 'Cobra Assassin', count: 80 },
        { name: 'Cobra Scout', count: 70 },
        { name: 'Cobra Vizier', count: 65 },
        { name: 'Rat', count: 30 }, // many kills, tiny HP -> filtered out by HP weight
      ],
      creatureMap: {
        'cobra assassin': makeCreature('Cobra Assassin', 8200),
        'cobra scout': makeCreature('Cobra Scout', 8500),
        'cobra vizier': makeCreature('Cobra Vizier', 8500),
        rat: makeCreature('Rat', 20),
      },
    });
    expect(res?.weightedBy).toBe('hp');
    expect(res?.spotId).toBe('cobra-bastion');
    expect(res?.confidence).toBe('high');
    expect(res?.monsterWeights).not.toHaveProperty('rat');
  });

  it('flags short samples when kills < 20 or duration < 5 min', () => {
    const shortKills = recognizeHuntFromMonsters({
      durationSeconds: 1800,
      killedMonsters: [{ name: 'Flimsy Lost Soul', count: 8 }],
    });
    expect(shortKills?.nameSource).toBe('short-sample');
    expect(shortKills?.isShortSample).toBe(true);
    expect(shortKills?.confidence).toBe('low');

    const shortTime = recognizeHuntFromMonsters({
      durationSeconds: 120,
      killedMonsters: [
        { name: 'Dawnfire Asura', count: 30 },
        { name: 'Midnight Asura', count: 30 },
      ],
    });
    expect(shortTime?.nameSource).toBe('short-sample');
    expect(shortTime?.isShortSample).toBe(true);
  });

  it('uses fallback dominant name for custom RubinOT mobs and learns user aliases', () => {
    const initial = recognizeHuntFromMonsters({
      durationSeconds: 3600,
      killedMonsters: [
        { name: 'Rubinot Shadow Fiend', count: 250 },
        { name: 'Rubinot Void Stalker', count: 190 },
      ],
    });
    expect(initial?.nameSource).toBe('auto-dominant');
    expect(initial?.displayName).toBe('Rubinot Shadow Fiend + Rubinot Void Stalker');

    const withAlias = recognizeHuntFromMonsters({
      durationSeconds: 3600,
      killedMonsters: [
        { name: 'Rubinot Shadow Fiend', count: 260 },
        { name: 'Rubinot Void Stalker', count: 180 },
      ],
      userAliases: [
        {
          signatureHash: initial!.signatureHash,
          displayName: 'Shadow Cave -3 (Custom)',
          monsterKeys: ['rubinot shadow fiend', 'rubinot void stalker'],
          monsterWeights: initial!.monsterWeights,
          updatedAtMs: Date.now(),
        },
      ],
    });
    expect(withAlias?.nameSource).toBe('user-renamed');
    expect(withAlias?.displayName).toBe('Shadow Cave -3 (Custom)');
    expect(withAlias?.confidence).toBe('high');
  });

  it('detects mixed sessions when unrelated monsters are spread evenly', () => {
    const res = recognizeHuntFromMonsters({
      durationSeconds: 3600,
      killedMonsters: [
        { name: 'Custom Mob A', count: 40 },
        { name: 'Custom Mob B', count: 38 },
        { name: 'Custom Mob C', count: 36 },
        { name: 'Custom Mob D', count: 34 },
      ],
    });
    expect(res?.nameSource).toBe('mixed-session');
    expect(res?.confidence).toBe('low');
  });

  it('never overwrites user-renamed metadata during re-analysis', () => {
    const existing = {
      nameSource: 'user-renamed' as const,
      displayName: 'Meu Mirror -1',
    };
    const incoming = {
      nameSource: 'auto-catalog' as const,
      displayName: 'Asura Mirror',
    };
    expect(resolveHuntMetaPreservingUserName(existing, incoming)).toEqual(existing);
    expect(resolveHuntMetaPreservingUserName(null, incoming)).toEqual(incoming);
  });
});
