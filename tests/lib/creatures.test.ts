import { describe, expect, it } from 'vitest';
import {
  type CreatureBestiaryInfo,
  computeHuntBestiarySummary,
  parseTibiaWikiCreatureWikitext,
  recommendHuntRotation,
  sanitizeCreatureQueryName,
} from '@/lib/creatures';
import type { CombatSimPayload } from '@/lib/firebase/workspaceSync';
import { DEFAULT_POTIONS } from '@/lib/potions';
import { DEFAULT_COMBAT_STATS } from '@/lib/spells';

const EXOTIC_BAT_WIKITEXT = `{{Infobox Creature|List={{{1|}}}
| name = Exotic Bat
| hp = 1500
| exp = 1200
| armor = 28
| mitigation = 1.90
| maxdmg = 240
| bestiaryclass = Mammal
| bestiarylevel = Medium
| physicalDmgMod = 100%
| earthDmgMod = 70%
| fireDmgMod = 110%
| deathDmgMod = 100%
| energyDmgMod = 100%
| holyDmgMod = 100%
| iceDmgMod = 100%
| healMod = 100%
}}`;

const EXOTIC_CAVE_SPIDER_WIKITEXT = `{{Infobox Creature|List={{{1|}}}
| name = Exotic Cave Spider
| hp = 1900
| exp = 1400
| armor = 32
| mitigation = 2.40
| maxdmg = 310
| bestiaryclass = Vermin
| bestiarylevel = Medium
| physicalDmgMod = 100%
| earthDmgMod = 0%
| fireDmgMod = 110%
| deathDmgMod = 100%
| energyDmgMod = 100%
| holyDmgMod = 100%
| iceDmgMod = 100%
| healMod = 100%
}}`;

describe('creatures bestiary parsing & sanitization', () => {
  it('sanitizes valid creature names and rejects unsafe payloads', () => {
    expect(sanitizeCreatureQueryName('  Exotic   Bat  ')).toBe('Exotic Bat');
    expect(sanitizeCreatureQueryName("Demon (Boss) - 'Test'")).toBe(
      "Demon (Boss) - 'Test'",
    );
    expect(sanitizeCreatureQueryName('')).toBeNull();
    expect(sanitizeCreatureQueryName('<script>alert(1)</script>')).toBeNull();
    expect(sanitizeCreatureQueryName('https://evil.example/foo')).toBeNull();
  });

  it('rejects path slashes and overly long creature names', () => {
    expect(sanitizeCreatureQueryName('../etc/passwd')).toBeNull();
    expect(sanitizeCreatureQueryName('a'.repeat(81))).toBeNull();
  });

  it('parses TibiaWiki Infobox Creature wikitext accurately', () => {
    const bat = parseTibiaWikiCreatureWikitext(
      'Exotic Bat',
      'Exotic Bat',
      EXOTIC_BAT_WIKITEXT,
      1000,
    );
    expect(bat).not.toBeNull();
    expect(bat).toMatchObject({
      name: 'Exotic Bat',
      canonicalName: 'Exotic Bat',
      hp: 1500,
      exp: 1200,
      armor: 28,
      mitigationPct: 1.9,
      maxDmg: 240,
      bestiaryClass: 'Mammal',
      bestiaryLevel: 'Medium',
      bestiaryKills: 1000,
      charmPoints: 25,
      source: 'tibiawiki',
      elements: {
        Physical: 100,
        Earth: 70,
        Fire: 110,
        Ice: 100,
      },
    });

    expect(
      parseTibiaWikiCreatureWikitext('Foo', 'Foo', 'Not a creature page'),
    ).toBeNull();
    expect(
      parseTibiaWikiCreatureWikitext('Foo', 'Foo', '{{Infobox Creature|hp = ?}}'),
    ).toBeNull();
  });
});

describe('computeHuntBestiarySummary & recommendHuntRotation', () => {
  const bat = parseTibiaWikiCreatureWikitext(
    'Exotic Bat',
    'Exotic Bat',
    EXOTIC_BAT_WIKITEXT,
    1000,
  ) as CreatureBestiaryInfo;
  const spider = parseTibiaWikiCreatureWikitext(
    'Exotic Cave Spider',
    'Exotic Cave Spider',
    EXOTIC_CAVE_SPIDER_WIKITEXT,
    1000,
  ) as CreatureBestiaryInfo;

  const creatureMap: Record<string, CreatureBestiaryInfo> = {
    'exotic bat': bat,
    'exotic cave spider': spider,
  };

  it('computes HP-weighted elemental matrix, mitigation, HP/XP audits, and bestiary ETA', () => {
    const summary = computeHuntBestiarySummary(
      [
        { name: 'Exotic Bat', count: 84 },
        { name: 'Exotic Cave Spider', count: 66 },
        { name: 'Custom Boss', count: 2 },
      ],
      creatureMap,
      600,
      260_000,
      210_000,
    );

    expect(summary.matchedCount).toBe(2);
    expect(summary.totalCreatures).toBe(3);
    expect(summary.unmatchedNames).toEqual(['Custom Boss']);
    expect(summary.theoreticalTotalHp).toBe(84 * 1500 + 66 * 1900);
    expect(summary.theoreticalBaseExp).toBe(84 * 1200 + 66 * 1400);
    expect(summary.weightedElements.Fire).toBe(110);
    expect(summary.weightedElements.Earth).toBe(35);
    expect(summary.weightedMitigationPct).toBeCloseTo(2.15, 2);
    expect(summary.bestElements[0]).toEqual({ element: 'Fire', pct: 110 });
    expect(summary.avoidElements).toContainEqual({ element: 'Earth', pct: 35 });

    const batRow = summary.rows.find((r) => r.name === 'Exotic Bat');
    expect(batRow?.bestiaryProgressPct).toBeCloseTo(8.4, 1);
    expect(batRow?.estimatedHoursToFinish).toBeCloseTo(1000 / (84 * 6), 2);
  });

  it('warns about resisted Earth spells in a linked ED build and recommends optimal Fire/Ice rotation', () => {
    const summary = computeHuntBestiarySummary(
      [
        { name: 'Exotic Bat', count: 84 },
        { name: 'Exotic Cave Spider', count: 66 },
      ],
      creatureMap,
      600,
      250_000,
      195_000,
    );

    const edStats = {
      ...DEFAULT_COMBAT_STATS,
      vocation: 'ed' as const,
      level: 300,
      magicLevel: 95,
    };

    const linkedEarthBuild: CombatSimPayload = {
      rotationMode: 'rtc',
      rotationIds: ['ed-tera-hur', 'ed-frigo-hur', 'ed-gfb'],
      humanDelaySec: 0,
      aoeTargets: 8,
      monsterMitigationPct: 10,
      creaturePresetId: 'custom',
      elementSensitivities: { ...DEFAULT_COMBAT_STATS.elementSensitivities },
      dpsAoe: 2500,
      totalGpPerHour: 120_000,
      manaGpPerHour: 80_000,
      runeGpPerHour: 40_000,
      runePrices: { ...DEFAULT_COMBAT_STATS.runePrices },
      characterSnapshot: edStats,
    };

    const rec = recommendHuntRotation(
      summary,
      edStats,
      DEFAULT_POTIONS,
      true,
      linkedEarthBuild,
    );

    expect(rec.hasMatch).toBe(true);
    expect(rec.weightedElements.Fire).toBe(110);
    expect(rec.weightedElements.Earth).toBe(35);
    expect(rec.suggestedDpsAoe).toBeGreaterThan(0);
    expect(rec.suggestedOrderNames.length).toBeGreaterThan(0);
    expect(rec.ineffectiveAlerts).toContainEqual({
      spellName: 'Terra Wave',
      element: 'Earth',
      sensitivityPct: 35,
    });
  });

  it('suggests the best elemental weapon for EK when current weapon is resisted', () => {
    const summary = computeHuntBestiarySummary(
      [
        { name: 'Exotic Bat', count: 84 },
        { name: 'Exotic Cave Spider', count: 66 },
      ],
      creatureMap,
      600,
      250_000,
      195_000,
    );

    const ekStats = {
      ...DEFAULT_COMBAT_STATS,
      vocation: 'ek' as const,
      level: 300,
      meleeSkill: 110,
      weaponAttack: 52,
      knightWeaponMode: 'elemental-100' as const,
      knightWeaponElement: 'Earth' as const,
    };

    const rec = recommendHuntRotation(summary, ekStats, DEFAULT_POTIONS, true);
    expect(rec.vocation).toBe('ek');
    expect(rec.suggestedKnightWeaponElement).toBe('Fire');
    expect(rec.knightElementDpsGainPct).toBeGreaterThan(5);
  });
});
