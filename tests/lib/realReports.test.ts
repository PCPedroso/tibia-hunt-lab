import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_POTIONS } from '@/lib/potions';
import { DEFAULT_COMBAT_STATS, DEFAULT_RUNE_PRICES, NEUTRAL_ELEMENT_SENSITIVITIES } from '@/lib/spells';
import type { CombatSimPayload } from '@/lib/firebase/workspaceSync';
import {
  COMBAT_ROTATION_DRAFT_KEY,
  buildActiveCombatSimPayload,
  computeCombatSimulationElementShares,
  computeSessionDurationSeconds,
  createDemoRealReport,
  formatDurationExact,
  formatReportTitleFromSession,
  getReportRecencyMs,
  normalizeHuntReport,
  sortReportsByRecency,
  parseHuntAnalyserInput,
  parseSupplyAndDamageText,
  parseTibiaInteger,
  readCombatRotationDraft,
  resolveSupplyItems,
  computeSustainCoverage,
  listKnownSupplyNames,
} from '@/lib/realReports';

describe('lib/realReports', () => {
  afterEach(() => {
    window.localStorage.clear();
  });

  describe('parseTibiaInteger', () => {
    it('parses numbers, Brazilian/US formatted strings, negatives, and invalid values', () => {
      expect(parseTibiaInteger(1234.6)).toBe(1235);
      expect(parseTibiaInteger(Number.NaN)).toBe(0);
      expect(parseTibiaInteger('3,279,000')).toBe(3_279_000);
      expect(parseTibiaInteger('3.279.000')).toBe(3_279_000);
      expect(parseTibiaInteger('-45,120')).toBe(-45_120);
      expect(parseTibiaInteger('  ')).toBe(0);
      expect(parseTibiaInteger('abc')).toBe(0);
      expect(parseTibiaInteger(null)).toBe(0);
    });

    it('understands the client "k" abbreviation (XP Gain / XP/h in the Hunt Analyser panel)', () => {
      expect(parseTibiaInteger('6,250k')).toBe(6_250_000);
      expect(parseTibiaInteger('19,954K')).toBe(19_954_000);
      expect(parseTibiaInteger('-3,698k')).toBe(-3_698_000);
      // sem o sufixo nada muda
      expect(parseTibiaInteger('6,250')).toBe(6_250);
    });
  });

  describe('duration helpers & normalizeHuntReport', () => {
    it('computes exact seconds from SessionStart/End, falls back to SessionLength, or defaults to 600s', () => {
      expect(
        computeSessionDurationSeconds(
          '2026-12-12, 01:21:35',
          '2026-12-12, 01:32:09',
          '00:10h',
        ),
      ).toBe(634);
      expect(computeSessionDurationSeconds('', '', '01:30h')).toBe(5400);
      expect(computeSessionDurationSeconds('', '', '00:15:30')).toBe(930);
      expect(computeSessionDurationSeconds('', '', '')).toBe(600);
    });

    it('formats exact duration strings cleanly', () => {
      expect(formatDurationExact(45)).toBe('45s');
      expect(formatDurationExact(634)).toBe('10m 34s');
      expect(formatDurationExact(3665)).toBe('1h 01m 05s');
    });

    it('projects short-session totals linearly to 1 hour and computes cost per 1kk XP', () => {
      const report = createDemoRealReport();
      // demo report is 634s (< 3600s)
      const norm = normalizeHuntReport(report);
      const factor = 3600 / 634;

      expect(norm.isShortSession).toBe(true);
      expect(norm.durationFormatted).toBe('10m 34s');
      expect(norm.xpPerHourReal).toBeCloseTo(3_279_000 * factor, 2);
      expect(norm.suppliesPerHourReal).toBeCloseTo(17_559 * factor, 2);
      expect(norm.dpsAvgReal).toBeCloseTo(184_776 / 634, 4);
      expect(norm.totalKills).toBe(224);
      expect(norm.costPer1kkXpReal).toBeCloseTo(
        norm.suppliesPerHourReal / norm.xpPerHourKkReal,
        2,
      );
    });
  });

  describe('parseHuntAnalyserInput', () => {
    it('parses Tibia Hunt Analyser JSON export accurately', () => {
      const jsonInput = JSON.stringify({
        SessionStart: '2026-12-12, 10:00:00',
        SessionEnd: '2026-12-12, 10:30:00',
        SessionLength: '00:30h',
        RawXPGain: '1,200,000',
        XPGain: '1,800,000',
        XPGainHour: '3,600,000',
        RawXPGainHour: '2,400,000',
        Loot: '500,000',
        Supplies: '200,000',
        Damage: '900,000',
        DamageHour: '1,800,000',
        Healing: '150,000',
        HealingHour: '300,000',
        KilledMonsters: [{ Name: 'Rotten Golem', Count: '120' }],
        LootedItems: [{ Name: 'platinum coin', Count: '1,500' }],
      });

      const report = parseHuntAnalyserInput(jsonInput);
      expect(report.sourceFormat).toBe('json');
      expect(report.durationSeconds).toBe(1800);
      expect(report.xpGain).toBe(1_800_000);
      expect(report.balance).toBe(300_000); // computed fallback loot - supplies
      expect(report.killedMonsters).toEqual([{ name: 'Rotten Golem', count: 120 }]);
      expect(report.lootedItems).toEqual([{ name: 'platinum coin', count: 1500 }]);
      expect(report.title).toBe('12/12/26 · 10:00 → 10:30');
    });

    it('parses Tibia Hunt Analyser TXT export accurately', () => {
      const txtInput = `
        Session data: From 2026-12-12, 01:00:00 to 2026-12-12, 02:00:00
        Session length: 01:00h
        Raw XP Gain: 2,500,000
        XP Gain: 3,750,000
        XP/h: 3,750,000
        Raw XP/h: 2,500,000
        Loot: 820,000
        Supplies: 320,000
        Balance: 500,000
        Damage: 1,400,000
        Damage/h: 1,400,000
        Healing: 220,000
        Healing/h: 220,000
        Killed Monsters:
          300x Cobra Vizier
          150x Cobra Assassin
        Looted Items:
          2,400x platinum coin
      `;

      const report = parseHuntAnalyserInput(txtInput);
      expect(report.sourceFormat).toBe('txt');
      expect(report.durationSeconds).toBe(3600);
      expect(report.xpGain).toBe(3_750_000);
      expect(report.balance).toBe(500_000);
      expect(report.killedMonsters).toHaveLength(2);
      expect(report.lootedItems).toEqual([{ name: 'platinum coin', count: 2400 }]);
    });

    it('throws specific error codes on empty, malformed JSON, or unrecognized payloads', () => {
      expect(() => parseHuntAnalyserInput('   ')).toThrow('EMPTY_INPUT');
      expect(() => parseHuntAnalyserInput('{ invalid')).toThrow('INVALID_JSON');
      expect(() => parseHuntAnalyserInput('{"foo":"bar"}')).toThrow('UNRECOGNIZED_JSON');
      expect(() => parseHuntAnalyserInput('random chat log line')).toThrow('UNRECOGNIZED_TEXT');
    });

    it('respects titleTimeRef and locale options without overriding an explicit defaultTitle', () => {
      const jsonInput = JSON.stringify({
        SessionStart: '2026-12-23, 16:56:00',
        SessionEnd: '2026-12-23, 17:56:00',
        XPGain: '100,000',
      });

      expect(parseHuntAnalyserInput(jsonInput, { titleTimeRef: 'range', locale: 'pt-BR' }).title).toBe(
        '23/12/26 · 16:56 → 17:56',
      );
      expect(parseHuntAnalyserInput(jsonInput, { titleTimeRef: 'end', locale: 'en-US' }).title).toBe(
        '12/23/26 · → 17:56',
      );
      expect(
        parseHuntAnalyserInput(jsonInput, {
          defaultTitle: 'Custom Hunt Name',
          titleTimeRef: 'range',
          locale: 'en-US',
        }).title,
      ).toBe('Custom Hunt Name');
    });

    it('derives the end time from SessionLength when SessionEnd is missing', () => {
      const jsonWithoutEnd = JSON.stringify({
        SessionStart: '2026-12-23, 08:25:00',
        SessionLength: '00:25:03',
        XPGain: '100,000',
      });

      expect(parseHuntAnalyserInput(jsonWithoutEnd, { locale: 'pt-BR' }).title).toBe(
        '23/12/26 · 08:25 → 08:50',
      );
      expect(parseHuntAnalyserInput(jsonWithoutEnd, { titleTimeRef: 'end', locale: 'pt-BR' }).title).toBe(
        '23/12/26 · → 08:50',
      );
    });
  });

  describe('formatReportTitleFromSession', () => {
    it('formats start, end, and same-day range with 2-digit year in pt-BR, en-US (24h), and es-ES', () => {
      expect(formatReportTitleFromSession('2026-12-23, 16:56:00', '2026-12-23, 17:56:00', 'start', 'pt-BR')).toBe(
        '23/12/26 · 16:56 →',
      );
      expect(formatReportTitleFromSession('2026-12-23, 16:56:00', '2026-12-23, 17:56:00', 'end', 'pt-BR')).toBe(
        '23/12/26 · → 17:56',
      );
      expect(formatReportTitleFromSession('2026-12-23, 16:56:00', '2026-12-23, 17:56:00', 'range', 'pt-BR')).toBe(
        '23/12/26 · 16:56 → 17:56',
      );
      expect(formatReportTitleFromSession('2026-12-23, 16:56:00', '2026-12-23, 17:56:00', 'start', 'en-US')).toBe(
        '12/23/26 · 16:56 →',
      );
      expect(formatReportTitleFromSession('2026-12-23, 16:56:00', '2026-12-23, 17:56:00', 'end', 'en-US')).toBe(
        '12/23/26 · → 17:56',
      );
      expect(formatReportTitleFromSession('2026-12-23, 16:56:00', '2026-12-23, 17:56:00', 'range', 'en-US')).toBe(
        '12/23/26 · 16:56 → 17:56',
      );
      expect(formatReportTitleFromSession('2026-12-23, 16:56:00', '2026-12-23, 17:56:00', 'start', 'es-ES')).toBe(
        '23/12/26 · 16:56 →',
      );
    });

    it('appends a short end date when a range crosses midnight', () => {
      expect(formatReportTitleFromSession('2026-12-23, 23:40:00', '2026-12-24, 00:35:00', 'range', 'pt-BR')).toBe(
        '23/12/26 · 23:40 → 24/12 00:35',
      );
      expect(formatReportTitleFromSession('2026-12-23, 23:40:00', '2026-12-24, 00:35:00', 'range', 'en-US')).toBe(
        '12/23/26 · 23:40 → 12/24 00:35',
      );
      expect(formatReportTitleFromSession('2026-12-23, 23:40:00', '', 'range', 'pt-BR', 3300)).toBe(
        '23/12/26 · 23:40 → 24/12 00:35',
      );
    });

    it('returns null when timestamps are missing or invalid', () => {
      expect(formatReportTitleFromSession('', '', 'start', 'pt-BR')).toBeNull();
      expect(formatReportTitleFromSession('invalid', '', 'range', 'pt-BR')).toBeNull();
    });
  });

  describe('parseSupplyAndDamageText & resolveSupplyItems', () => {
    it('parses Supply Analyser and Impact Analyser (EN & PT-BR element labels)', () => {
      const rawText = `
        Supply Analyser
        Gold Value: 17,569
        Per Hour: 75,343
        74x Great Mana Potion
        69x Avalanche Rune
        Burst Arrow: 203

        Impact Analyser
        Total: 184,776
        Max-DPS: 3,578 (at 01:25:10)
        All-Time High: 511
        Damage Types:
        Físico: 74,167 (40.1%)
        Holy: 91,774 (49.7%)
        Gelo: 18,835 (10.2%)

        Healing:
        Total: 17,868
        Max-HPS: 670
        All-Time High: 438
      `;

      const parsed = parseSupplyAndDamageText(rawText);
      expect(parsed.goldValue).toBe(17_569);
      expect(parsed.perHour).toBe(75_343);
      expect(parsed.suppliesUsed).toEqual([
        { name: 'Great Mana Potion', count: 74 },
        { name: 'Avalanche Rune', count: 69 },
        { name: 'Burst Arrow', count: 203 },
      ]);
      expect(parsed.damageTotal).toBe(184_776);
      expect(parsed.maxDps).toBe(3_578);
      expect(parsed.allTimeHighDamage).toBe(511);
      expect(parsed.damageByElement).toEqual({
        Physical: 74_167,
        Holy: 91_774,
        Ice: 18_835,
      });
      expect(parsed.healingTotal).toBe(17_868);
      expect(parsed.maxHps).toBe(670);
      expect(parsed.allTimeHighHealing).toBe(438);
    });

    it('resolves supply unit prices in priority order: custom > potions > runes > ammo > unknown', () => {
      const items = resolveSupplyItems(
        [
          { name: 'Great Mana Potion', count: 100 }, // overridden by custom price
          { name: 'SMP', count: 50 }, // potion alias -> 108 gp
          { name: 'Avalanche Rune', count: 200 }, // rune price -> 64 gp
          { name: 'Diamond Arrows', count: 300 }, // ammo -> 100 gp
          { name: 'Mystery Ring', count: 2 }, // unknown
        ],
        1800, // 0.5h -> factor 2x
        DEFAULT_POTIONS,
        DEFAULT_RUNE_PRICES,
        { 'great mana potion': 145 },
      );

      expect(items[0]).toMatchObject({
        unitPriceGp: 145,
        priceSource: 'custom',
        totalGp: 14_500,
        perHourGp: 29_000,
      });
      expect(items[1]).toMatchObject({
        unitPriceGp: 108,
        priceSource: 'potions',
        totalGp: 5_400,
      });
      expect(items[2]).toMatchObject({
        unitPriceGp: 64,
        priceSource: 'runes',
        totalGp: 12_800,
      });
      expect(items[3]).toMatchObject({
        unitPriceGp: 100,
        priceSource: 'ammo',
        totalGp: 30_000,
      });
      expect(items[4]).toMatchObject({
        unitPriceGp: null,
        priceSource: 'unknown',
        totalGp: 0,
      });
    });
  });

  describe('computeCombatSimulationElementShares & draft helpers', () => {
    it('computes 50/50 elemental imbuement split for EK fixed cycle', () => {
      const ekSim: CombatSimPayload = {
        rotationMode: 'fixed',
        humanDelaySec: 0,
        aoeTargets: 8,
        monsterMitigationPct: 0,
        creaturePresetId: 'custom',
        elementSensitivities: { ...NEUTRAL_ELEMENT_SENSITIVITIES },
        rotationIds: ['ek-exori-gran', 'ek-exori', 'ek-exori-mas', 'ek-exori'],
        runePrices: { ...DEFAULT_RUNE_PRICES },
        dpsAoe: 0,
        totalGpPerHour: 0,
        characterSnapshot: {
          vocation: 'ek',
          level: 400,
          magicLevel: 11,
          meleeSkill: 115,
          distanceSkill: 10,
          weaponAttack: 54,
          knightWeaponMode: 'imbuement-50',
          knightWeaponElement: 'Ice',
          critChancePct: 10,
          critExtraDmgPct: 50,
          wheelBonusPct: 0,
          serverMultiplierPct: 100,
          referenceManaPotionId: 'mana-potion',
        },
      };

      const res = computeCombatSimulationElementShares(
        ekSim,
        DEFAULT_POTIONS,
        DEFAULT_COMBAT_STATS,
      );
      expect(res.vocation).toBe('ek');
      expect(res.hasCharacterSnapshot).toBe(true);
      expect(res.dpsAoe).toBeGreaterThan(0);

      const phys = res.elementShares.find((s) => s.element === 'Physical');
      const ice = res.elementShares.find((s) => s.element === 'Ice');
      expect(phys?.sharePct).toBeCloseTo(50, 2);
      expect(ice?.sharePct).toBeCloseTo(50, 2);
    });

    it('reads localStorage rotation draft safely and builds active combat payload without undefined values', () => {
      window.localStorage.setItem(
        COMBAT_ROTATION_DRAFT_KEY,
        JSON.stringify({
          vocation: 'ms',
          rotationMode: 'rtc',
          humanDelaySec: 0.25,
          creaturePresetId: 'asura-mirror',
          manualRtcState: null,
        }),
      );

      const draft = readCombatRotationDraft();
      expect(draft?.vocation).toBe('ms');
      expect(draft?.humanDelaySec).toBe(0.25);

      const payload = buildActiveCombatSimPayload(
        DEFAULT_POTIONS,
        { ...DEFAULT_COMBAT_STATS, vocation: 'ms' },
        true,
        draft,
      );
      expect(payload.rotationMode).toBe('rtc');
      expect(payload.dpsAoe).toBeGreaterThan(0);
      expect(payload.characterSnapshot?.vocation).toBe('ms');
      expect(payload.rtcSlots?.length).toBeGreaterThan(0);
    });
  });
});

describe('report recency (session date, not import order)', () => {
  const mk = (id: string, sessionStart: string, createdAtMs: number) => ({
    id,
    sessionStart,
    sessionEnd: sessionStart,
    createdAtMs,
  });

  it('reads the session date from the report itself', () => {
    expect(getReportRecencyMs(mk('a', '2026-12-12, 12:19:00', 1))).toBeGreaterThan(
      getReportRecencyMs(mk('b', '2026-12-12, 01:21:35', 999)),
    );
  });

  it('falls back to SessionEnd and then to the import time', () => {
    const noStart = { id: 'x', sessionStart: '', sessionEnd: '2026-12-12, 05:00:00', createdAtMs: 5 };
    expect(getReportRecencyMs(noStart)).toBe(Date.UTC(2026, 11, 12, 5, 0, 0));
    const none = { id: 'y', sessionStart: 'invalid', sessionEnd: '', createdAtMs: 1234 };
    expect(getReportRecencyMs(none)).toBe(1234);
  });

  it('sorts newest session first even when it was imported first', () => {
    const newestImportedFirst = mk('new-session', '2026-12-12, 12:19:00', 100);
    const oldestImportedLast = mk('old-session', '2026-12-12, 01:21:35', 200);
    expect(
      sortReportsByRecency([oldestImportedLast, newestImportedFirst]).map((r) => r.id),
    ).toEqual(['new-session', 'old-session']);
  });

  it('breaks ties by the most recent import', () => {
    const a = mk('a', '2026-12-12, 10:00:00', 100);
    const b = mk('b', '2026-12-12, 10:00:00', 200);
    expect(sortReportsByRecency([a, b]).map((r) => r.id)).toEqual(['b', 'a']);
  });

  describe('helpers for data read from a game screenshot (ADR-11)', () => {
    it('listKnownSupplyNames only suggests names the app can price', () => {
      const names = listKnownSupplyNames(DEFAULT_POTIONS);
      expect(names).toEqual(expect.arrayContaining(['Great Mana Potion', 'Avalanche Rune', 'Burst Arrow', 'Brown Mushroom']));
      expect(new Set(names).size).toBe(names.length);
      const resolved = resolveSupplyItems(
        names.map((name) => ({ name, count: 1 })),
        600,
        DEFAULT_POTIONS,
        DEFAULT_RUNE_PRICES,
      );
      expect(resolved.filter((r) => r.priceSource === 'unknown').map((r) => r.name)).toEqual([]);
    });

    it('computeSustainCoverage = cura ÷ dano recebido, só quando os dois vêm do print', () => {
      expect(computeSustainCoverage({ suppliesUsed: [], damageByElement: {}, healingTotal: 134_553, damageReceivedTotal: 139_709 })).toBeCloseTo(96.31, 1);
      expect(computeSustainCoverage({ suppliesUsed: [], damageByElement: {}, healingTotal: 0, damageReceivedTotal: 1_000 })).toBe(0);
      expect(computeSustainCoverage({ suppliesUsed: [], damageByElement: {}, healingTotal: 500 })).toBeNull();
      expect(computeSustainCoverage({ suppliesUsed: [], damageByElement: {}, damageReceivedTotal: 0, healingTotal: 500 })).toBeNull();
      expect(computeSustainCoverage(undefined)).toBeNull();
    });
  });
});
