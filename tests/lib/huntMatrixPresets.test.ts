import { describe, expect, it } from 'vitest';
import type { CreatureBestiaryInfo } from '@/lib/creatures';
import type { ReportHuntMetaEntry } from '@/lib/huntLocalStore';
import type { HuntAliasEntry } from '@/lib/huntRecognizer';
import {
  HUNT_MATRIX_PRESET_PREFIX,
  buildDerivedHuntMatrixPresets,
  collectUniqueReportMonsterNames,
} from '@/lib/huntMatrixPresets';
import type { RealHuntReport } from '@/lib/realReports';

function makeCreature(
  name: string,
  hp: number,
  mitigationPct: number,
  overrides: Partial<CreatureBestiaryInfo['elements']> = {},
): CreatureBestiaryInfo {
  return {
    name,
    canonicalName: name,
    hp,
    exp: hp,
    armor: 50,
    mitigationPct,
    maxDmg: 500,
    bestiaryClass: 'Demon',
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
      ...overrides,
    },
    source: 'tibiawiki',
    fetchedAtMs: Date.now(),
  };
}

function makeReport(partial: Partial<RealHuntReport> & { id: string }): RealHuntReport {
  return {
    title: '24/12/2026 10:00',
    sourceFormat: 'json',
    sessionStart: '2026-12-24, 10:00:00',
    sessionEnd: '2026-12-24, 11:00:00',
    sessionLengthRaw: '01:00h',
    durationSeconds: 3600,
    rawXpGain: 1_000_000,
    xpGain: 1_500_000,
    xpHourGame: 1_500_000,
    rawXpHourGame: 1_000_000,
    loot: 500_000,
    supplies: 200_000,
    balance: 300_000,
    damage: 2_000_000,
    damageHourGame: 2_000_000,
    healing: 100_000,
    healingHourGame: 100_000,
    killedMonsters: [],
    lootedItems: [],
    createdAtMs: 1_700_000_000_000,
    ...partial,
  };
}

describe('huntMatrixPresets', () => {
  it('merges hunts across different characters and weights elements/mitigation by summed total HP', () => {
    const creatureMap: Record<string, CreatureBestiaryInfo> = {
      'cobra assassin': makeCreature('Cobra Assassin', 1000, 10, { Energy: 120, Earth: 80 }),
      'cobra scout': makeCreature('Cobra Scout', 1000, 20, { Energy: 100, Earth: 60 }),
      'cobra vizier': makeCreature('Cobra Vizier', 4000, 25, { Energy: 110, Earth: 70 }),
    };

    const reports: RealHuntReport[] = [
      makeReport({
        id: 'r1',
        characterSlotId: 'char-1',
        characterName: 'Knight Main',
        killedMonsters: [
          { name: 'Cobra Assassin', count: 100 },
          { name: 'Cobra Scout', count: 100 },
          { name: 'Cobra Vizier', count: 50 },
        ],
        createdAtMs: 1000,
      }),
      makeReport({
        id: 'r2',
        characterSlotId: 'char-2',
        characterName: 'Druid Alt',
        killedMonsters: [
          { name: 'Cobra Assassin', count: 100 },
          { name: 'Cobra Scout', count: 100 },
          { name: 'Cobra Vizier', count: 150 },
        ],
        createdAtMs: 2000,
      }),
    ];

    const presets = buildDerivedHuntMatrixPresets({
      reports,
      creatureMap,
      reportHuntMetaMap: {},
      userAliases: [],
    });

    expect(presets).toHaveLength(1);
    const cobra = presets[0]!;
    expect(cobra.id).toBe(`${HUNT_MATRIX_PRESET_PREFIX}cobra-bastion`);
    expect(cobra.displayName).toBe('Cobra Bastion');
    expect(cobra.reportCount).toBe(2);
    expect(cobra.characterCount).toBe(2);
    expect(cobra.totalKills).toBe(600);
    expect(cobra.weightedElements.Energy).toBe(110);
    expect(cobra.weightedElements.Earth).toBe(70);
    expect(cobra.weightedMitigationPct).toBeCloseTo(21.67, 2);
  });

  it('prioritizes user-renamed alias names and merges similar un-renamed hunts under that alias', () => {
    const creatureMap: Record<string, CreatureBestiaryInfo> = {
      'dawnfire asura': makeCreature('Dawnfire Asura', 2900, 12, { Ice: 115, Fire: 0 }),
      'midnight asura': makeCreature('Midnight Asura', 3100, 14, { Holy: 110, Death: 0 }),
    };

    const userAliases: HuntAliasEntry[] = [
      {
        signatureHash: 'h_custom_mirror',
        displayName: 'Asura Mirror - Subsolo',
        monsterKeys: ['dawnfire asura', 'midnight asura'],
        monsterWeights: { 'dawnfire asura': 0.5, 'midnight asura': 0.5 },
        updatedAtMs: 5000,
      },
    ];

    const reportHuntMetaMap: Record<string, ReportHuntMetaEntry> = {
      r1: {
        reportId: 'r1',
        huntKey: 'h_custom_mirror',
        spotId: null,
        displayName: 'Nome Antigo',
        nameSource: 'user-renamed',
        confidence: 'high',
        matchScorePct: 100,
        topMonsters: ['Dawnfire Asura', 'Midnight Asura'],
        weightedBy: 'hp',
        signatureHash: 'h_custom_mirror',
        monsterWeights: { 'dawnfire asura': 0.5, 'midnight asura': 0.5 },
        totalKills: 100,
        isShortSample: false,
        updatedAtMs: 3000,
      },
    };

    const reports: RealHuntReport[] = [
      makeReport({
        id: 'r1',
        killedMonsters: [
          { name: 'Dawnfire Asura', count: 50 },
          { name: 'Midnight Asura', count: 50 },
        ],
      }),
      makeReport({
        id: 'r2',
        characterSlotId: 'char-2',
        killedMonsters: [
          { name: 'Dawnfire Asura', count: 60 },
          { name: 'Midnight Asura', count: 40 },
        ],
      }),
    ];

    const presets = buildDerivedHuntMatrixPresets({
      reports,
      creatureMap,
      reportHuntMetaMap,
      userAliases,
    });

    expect(presets).toHaveLength(1);
    expect(presets[0]!.displayName).toBe('Asura Mirror - Subsolo');
    expect(presets[0]!.nameSource).toBe('user-renamed');
    expect(presets[0]!.reportCount).toBe(2);
    expect(presets[0]!.totalKills).toBe(200);
  });

  it('tracks partial bestiary coverage and collects unique monster names cleanly', () => {
    const reports: RealHuntReport[] = [
      makeReport({
        id: 'r1',
        killedMonsters: [
          { name: 'Custom Boss', count: 10 },
          { name: 'Werelion', count: 90 },
        ],
      }),
      makeReport({
        id: 'r2',
        killedMonsters: [{ name: 'werelion', count: 10 }],
      }),
    ];

    expect(collectUniqueReportMonsterNames(reports)).toEqual(['Custom Boss', 'Werelion']);

    const presets = buildDerivedHuntMatrixPresets({
      reports,
      creatureMap: { werelion: makeCreature('Werelion', 2800, 15, { Ice: 120 }) },
      reportHuntMetaMap: {},
      userAliases: [],
    });

    expect(presets[0]!.matchedCreatures).toBe(1);
    expect(presets[0]!.totalCreatures).toBe(2);
    expect(presets[0]!.weightedElements.Ice).toBe(120);
  });
});
