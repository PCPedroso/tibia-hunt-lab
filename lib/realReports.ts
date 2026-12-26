import { type PotionItem, computePotionMetrics } from '@/lib/potions';
import {
  type CharacterCombatStats,
  type ComputedSpellDamage,
  type RtcPrioritySlot,
  type RunePrices,
  SPELL_CATALOG,
  type VocationId,
  buildOptimalRotationIds,
  buildOptimalRtcSlots,
  computeSpellDamage,
  normalizePullScenarios,
  simulateFixedTurnCycle,
  simulateRtcCasterRotation,
  simulateRtcCasterScenarios,
} from '@/lib/spells';
import type {
  CombatCharacterSnapshot,
  CombatSimPayload,
} from '@/lib/firebase/workspaceSync';

export type AnalyserElementType =
  | 'Physical'
  | 'Holy'
  | 'Ice'
  | 'Fire'
  | 'Energy'
  | 'Earth'
  | 'Death';

export const ANALYSER_ELEMENTS: AnalyserElementType[] = [
  'Physical',
  'Holy',
  'Ice',
  'Fire',
  'Energy',
  'Earth',
  'Death',
];

export interface ReportMonsterEntry {
  name: string;
  count: number;
}

export interface ReportLootItem {
  name: string;
  count: number;
}

export interface ReportSupplyUsageEntry {
  name: string;
  count: number;
}

export type AnalyserExtraSource = 'text' | 'manual' | 'ocr';

export interface AnalyserExtraData {
  goldValue?: number;
  perHour?: number;
  suppliesUsed: ReportSupplyUsageEntry[];
  damageTotal?: number;
  maxDps?: number;
  allTimeHighDamage?: number;
  damageByElement: Partial<Record<AnalyserElementType, number>>;
  healingTotal?: number;
  maxHps?: number;
  allTimeHighHealing?: number;
  /** Loot Analyser (lido do print): Gold Value. O custo/loot "oficial" continua vindo do .json/.txt. */
  lootGoldValue?: number;
  /** Loot Analyser: valor por hora informado pelo cliente (não confiável; recalcule pela duração, ADR-04). */
  lootPerHour?: number;
  /** Input Analyser (lido do print): dano total recebido. */
  damageReceivedTotal?: number;
  /** Input Analyser: maior DPS recebido. */
  maxDamageReceivedDps?: number;
  sourceMode?: AnalyserExtraSource;
}

export interface RealHuntReport {
  id: string;
  title: string;
  characterSlotId?: string;
  characterName?: string;
  vocation?: VocationId;
  sourceFormat: 'json' | 'txt';
  sessionStart: string;
  sessionEnd: string;
  sessionLengthRaw: string;
  durationSeconds: number;
  rawXpGain: number;
  xpGain: number;
  xpHourGame: number;
  rawXpHourGame: number;
  loot: number;
  supplies: number;
  balance: number;
  damage: number;
  damageHourGame: number;
  healing: number;
  healingHourGame: number;
  killedMonsters: ReportMonsterEntry[];
  lootedItems: ReportLootItem[];
  analyserExtra?: AnalyserExtraData;
  customItemPrices?: Record<string, number>;
  linkedCombatSimId?: string;
  linkedHuntSimId?: string;
  linkedCombatSnapshot?: CombatSimPayload;
  linkedCombatTitle?: string;
  linkedCombatChanged?: boolean;
  createdAtMs: number;
}

export interface NormalizedReportMetrics {
  durationSeconds: number;
  durationFormatted: string;
  isShortSession: boolean;
  xpPerHourReal: number;
  xpPerHourKkReal: number;
  rawXpPerHourReal: number;
  rawXpPerHourKkReal: number;
  lootPerHourReal: number;
  suppliesPerHourReal: number;
  balancePerHourReal: number;
  damagePerHourReal: number;
  dpsAvgReal: number;
  healingPerHourReal: number;
  hpsAvgReal: number;
  totalKills: number;
  killsPerHourReal: number;
  costPer1kkXpReal: number;
}

export interface ResolvedSupplyItem {
  name: string;
  count: number;
  unitPriceGp: number | null;
  priceSource: 'potions' | 'runes' | 'ammo' | 'custom' | 'unknown';
  totalGp: number;
  perHourCount: number;
  perHourGp: number;
}

export interface SimulatedElementShare {
  element: AnalyserElementType;
  damagePerHour: number;
  sharePct: number;
}

export function parseTibiaInteger(value: unknown): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? Math.round(value) : 0;
  }
  if (typeof value !== 'string') return 0;
  const trimmed = value.trim();
  if (!trimmed) return 0;

  const isNeg = trimmed.startsWith('-');
  // O Hunt Analyser abrevia valores grandes com "k" (ex.: "6,250k" = 6.250.000).
  const multiplier = /\d\s*k$/i.test(trimmed) ? 1000 : 1;
  const digitsOnly = trimmed.replace(/[^\d]/g, '');
  if (!digitsOnly) return 0;
  const parsed = Number.parseInt(digitsOnly, 10) * multiplier;
  if (!Number.isFinite(parsed)) return 0;
  return isNeg ? -parsed : parsed;
}

export function parseSessionTimestampUtcMs(raw: string): number | null {
  if (!raw) return null;
  const match = raw
    .trim()
    .match(/^(\d{4})-(\d{2})-(\d{2})[,\s]+(\d{2}):(\d{2}):(\d{2})$/);
  if (!match) return null;
  const [, y, m, d, hh, mm, ss] = match;
  const ms = Date.UTC(
    Number(y),
    Number(m) - 1,
    Number(d),
    Number(hh),
    Number(mm),
    Number(ss),
  );
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Instante em que a sessão de jogo aconteceu, lido do próprio relatório
 * (SessionStart, com SessionEnd e a hora da importação como reserva).
 * NÃO é a hora em que o relatório foi importado: serve para saber qual sessão é
 * a mais recente, independentemente da ordem em que os arquivos foram colados.
 */
export function getReportRecencyMs(
  report: Pick<RealHuntReport, 'sessionStart' | 'sessionEnd' | 'createdAtMs'>,
): number {
  return (
    parseSessionTimestampUtcMs(report.sessionStart) ??
    parseSessionTimestampUtcMs(report.sessionEnd) ??
    report.createdAtMs
  );
}

/** Ordena do mais recente para o mais antigo pela data da sessão (empate: importado por último). */
export function sortReportsByRecency<
  T extends Pick<RealHuntReport, 'sessionStart' | 'sessionEnd' | 'createdAtMs'>,
>(reports: readonly T[]): T[] {
  return [...reports].sort(
    (a, b) =>
      getReportRecencyMs(b) - getReportRecencyMs(a) || b.createdAtMs - a.createdAtMs,
  );
}

export function computeSessionDurationSeconds(
  sessionStart: string,
  sessionEnd: string,
  sessionLengthRaw?: string,
): number {
  const startMs = parseSessionTimestampUtcMs(sessionStart);
  const endMs = parseSessionTimestampUtcMs(sessionEnd);
  if (startMs !== null && endMs !== null && endMs > startMs) {
    const diffSec = Math.round((endMs - startMs) / 1000);
    if (diffSec > 0) return diffSec;
  }

  if (sessionLengthRaw) {
    const hmMatch = sessionLengthRaw.trim().match(/^(\d{1,3}):(\d{2})(?::(\d{2}))?h?$/i);
    if (hmMatch) {
      const hrs = Number(hmMatch[1]) || 0;
      const mins = Number(hmMatch[2]) || 0;
      const secs = Number(hmMatch[3]) || 0;
      const total = hrs * 3600 + mins * 60 + secs;
      if (total > 0) return total;
    }
  }

  return 600;
}

export function formatDurationExact(durationSeconds: number): string {
  const safe = Math.max(1, Math.round(durationSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
  }
  if (mins > 0) {
    return `${mins}m ${String(secs).padStart(2, '0')}s`;
  }
  return `${secs}s`;
}

export function normalizeHuntReport(report: RealHuntReport): NormalizedReportMetrics {
  const durationSeconds = Math.max(1, report.durationSeconds || 1);
  const hourFactor = 3600 / durationSeconds;

  const xpPerHourReal = report.xpGain * hourFactor;
  const rawXpPerHourReal = report.rawXpGain * hourFactor;
  const lootPerHourReal = report.loot * hourFactor;
  const suppliesPerHourReal = report.supplies * hourFactor;
  const balancePerHourReal = report.balance * hourFactor;
  const damagePerHourReal = report.damage * hourFactor;
  const dpsAvgReal = report.damage / durationSeconds;
  const healingPerHourReal = report.healing * hourFactor;
  const hpsAvgReal = report.healing / durationSeconds;
  const totalKills = report.killedMonsters.reduce((acc, m) => acc + Math.max(0, m.count), 0);
  const killsPerHourReal = totalKills * hourFactor;

  const xpPerHourKkReal = xpPerHourReal / 1_000_000;
  const rawXpPerHourKkReal = rawXpPerHourReal / 1_000_000;
  const costPer1kkXpReal =
    xpPerHourKkReal > 0 ? suppliesPerHourReal / xpPerHourKkReal : 0;

  return {
    durationSeconds,
    durationFormatted: formatDurationExact(durationSeconds),
    isShortSession: durationSeconds < 3600,
    xpPerHourReal,
    xpPerHourKkReal,
    rawXpPerHourReal,
    rawXpPerHourKkReal,
    lootPerHourReal,
    suppliesPerHourReal,
    balancePerHourReal,
    damagePerHourReal,
    dpsAvgReal,
    healingPerHourReal,
    hpsAvgReal,
    totalKills,
    killsPerHourReal,
    costPer1kkXpReal,
  };
}

interface SessionWallClock {
  year: string;
  month: string;
  day: string;
  hh: string;
  mm: string;
}

function parseSessionWallClock(raw: string): SessionWallClock | null {
  if (!raw) return null;
  const match = raw
    .trim()
    .match(/^(\d{4})-(\d{2})-(\d{2})[,\s]+(\d{2}):(\d{2})(?::\d{2})?$/);
  if (!match) return null;
  const [, year, month, day, hh, mm] = match;
  return { year, month, day, hh, mm };
}

function formatWallDate(parts: SessionWallClock, locale: string, includeYear: boolean): string {
  const shortYear = parts.year.slice(-2);
  const isMonthFirst = locale.toLowerCase().startsWith('en');
  if (isMonthFirst) {
    return includeYear ? `${parts.month}/${parts.day}/${shortYear}` : `${parts.month}/${parts.day}`;
  }
  return includeYear ? `${parts.day}/${parts.month}/${shortYear}` : `${parts.day}/${parts.month}`;
}

function deriveEndWallClock(
  start: SessionWallClock,
  durationSeconds?: number,
): SessionWallClock | null {
  if (!durationSeconds || !Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    return null;
  }
  const startMs = Date.UTC(
    Number(start.year),
    Number(start.month) - 1,
    Number(start.day),
    Number(start.hh),
    Number(start.mm),
    0,
  );
  if (!Number.isFinite(startMs)) return null;
  const endDate = new Date(startMs + Math.round(durationSeconds) * 1000);
  return {
    year: String(endDate.getUTCFullYear()).padStart(4, '0'),
    month: String(endDate.getUTCMonth() + 1).padStart(2, '0'),
    day: String(endDate.getUTCDate()).padStart(2, '0'),
    hh: String(endDate.getUTCHours()).padStart(2, '0'),
    mm: String(endDate.getUTCMinutes()).padStart(2, '0'),
  };
}

/**
 * Formats a default report title purely from the session wall-clock timestamps
 * (no timezone shift), obeying the active locale's date order, 2-digit year,
 * and keeping 24h time to match native game client logs:
 *   - 'start': `23/12/26 · 16:56 →`  (en-US: `12/23/26 · 16:56 →`)
 *   - 'end':   `23/12/26 · → 17:56`  (en-US: `12/23/26 · → 17:56`)
 *   - 'range': `23/12/26 · 16:56 → 17:56` (midnight wrap adds short end date)
 * When `sessionEnd` is missing, falls back to `start + durationSeconds` so
 * 'range' and 'end' always fill in the ending timestamp.
 */
export function formatReportTitleFromSession(
  sessionStart: string,
  sessionEnd: string,
  timeRef: 'start' | 'end' | 'range' = 'range',
  locale = 'pt-BR',
  durationSeconds?: number,
): string | null {
  const start = parseSessionWallClock(sessionStart);
  const parsedEnd = parseSessionWallClock(sessionEnd);
  const end = parsedEnd ?? (start ? deriveEndWallClock(start, durationSeconds) : null);
  if (!start && !end) return null;

  if (timeRef === 'end') {
    const target = end ?? start!;
    return `${formatWallDate(target, locale, true)} · → ${target.hh}:${target.mm}`.slice(0, 60);
  }

  if (timeRef === 'range' && start && end) {
    const sameDay =
      start.year === end.year && start.month === end.month && start.day === end.day;
    const endLabel = sameDay
      ? `${end.hh}:${end.mm}`
      : `${formatWallDate(end, locale, false)} ${end.hh}:${end.mm}`;
    return `${formatWallDate(start, locale, true)} · ${start.hh}:${start.mm} → ${endLabel}`.slice(0, 60);
  }

  const target = start ?? end!;
  return `${formatWallDate(target, locale, true)} · ${target.hh}:${target.mm} →`.slice(0, 60);
}

function buildDefaultReportTitle(
  monsters: ReportMonsterEntry[],
  sessionStart: string,
  sessionEnd: string,
  fallbackTitle?: string,
  options?: { titleTimeRef?: 'start' | 'end' | 'range'; locale?: string },
  durationSeconds?: number,
): string {
  if (fallbackTitle && fallbackTitle.trim().length > 0) {
    return fallbackTitle.trim().slice(0, 60);
  }
  const formatted = formatReportTitleFromSession(
    sessionStart,
    sessionEnd,
    options?.titleTimeRef ?? 'range',
    options?.locale ?? 'pt-BR',
    durationSeconds,
  );
  if (formatted) return formatted;

  const sorted = [...monsters].sort((a, b) => b.count - a.count);
  const topMonster = sorted[0]?.name?.trim();
  const datePart = sessionStart.split(',')[0]?.trim() ?? '';
  if (topMonster && datePart) {
    return `${topMonster} · ${datePart}`.slice(0, 60);
  }
  if (topMonster) return topMonster.slice(0, 60);
  return datePart ? `Hunt ${datePart}`.slice(0, 60) : 'Hunt Session';
}

function makeReportId(): string {
  return `rep_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function parseHuntAnalyserInput(
  rawInput: string,
  options?: {
    defaultTitle?: string;
    titleTimeRef?: 'start' | 'end' | 'range';
    locale?: string;
  },
): RealHuntReport {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error('EMPTY_INPUT');
  }

  if (trimmed.startsWith('{')) {
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(trimmed) as Record<string, unknown>;
    } catch {
      throw new Error('INVALID_JSON');
    }

    if (
      !('SessionStart' in parsed) &&
      !('XPGain' in parsed) &&
      !('Damage' in parsed)
    ) {
      throw new Error('UNRECOGNIZED_JSON');
    }

    const sessionStart = String(parsed.SessionStart ?? '').trim();
    const sessionEnd = String(parsed.SessionEnd ?? '').trim();
    const sessionLengthRaw = String(parsed.SessionLength ?? '').trim();
    const durationSeconds = computeSessionDurationSeconds(
      sessionStart,
      sessionEnd,
      sessionLengthRaw,
    );

    const rawMonsters = Array.isArray(parsed.KilledMonsters)
      ? parsed.KilledMonsters
      : [];
    const killedMonsters: ReportMonsterEntry[] = rawMonsters
      .map((item) => {
        const obj = item as Record<string, unknown>;
        return {
          name: String(obj?.Name ?? '').trim(),
          count: parseTibiaInteger(obj?.Count ?? 0),
        };
      })
      .filter((m) => m.name.length > 0 && m.count > 0);

    const rawLoot = Array.isArray(parsed.LootedItems) ? parsed.LootedItems : [];
    const lootedItems: ReportLootItem[] = rawLoot
      .map((item) => {
        const obj = item as Record<string, unknown>;
        return {
          name: String(obj?.Name ?? '').trim(),
          count: parseTibiaInteger(obj?.Count ?? 0),
        };
      })
      .filter((i) => i.name.length > 0 && i.count > 0);

    const loot = parseTibiaInteger(parsed.Loot);
    const supplies = parseTibiaInteger(parsed.Supplies);
    const balance =
      parsed.Balance !== undefined ? parseTibiaInteger(parsed.Balance) : loot - supplies;

    return {
      id: makeReportId(),
      title: buildDefaultReportTitle(
        killedMonsters,
        sessionStart,
        sessionEnd,
        options?.defaultTitle,
        options,
        durationSeconds,
      ),
      sourceFormat: 'json',
      sessionStart,
      sessionEnd,
      sessionLengthRaw,
      durationSeconds,
      rawXpGain: parseTibiaInteger(parsed.RawXPGain),
      xpGain: parseTibiaInteger(parsed.XPGain),
      xpHourGame: parseTibiaInteger(parsed.XPGainHour),
      rawXpHourGame: parseTibiaInteger(parsed.RawXPGainHour),
      loot,
      supplies,
      balance,
      damage: parseTibiaInteger(parsed.Damage),
      damageHourGame: parseTibiaInteger(parsed.DamageHour),
      healing: parseTibiaInteger(parsed.Healing),
      healingHourGame: parseTibiaInteger(parsed.HealingHour),
      killedMonsters,
      lootedItems,
      createdAtMs: Date.now(),
    };
  }

  const lines = trimmed.split(/\r?\n/);
  let sessionStart = '';
  let sessionEnd = '';
  let sessionLengthRaw = '';
  let rawXpGain = 0;
  let xpGain = 0;
  let xpHourGame = 0;
  let rawXpHourGame = 0;
  let loot = 0;
  let supplies = 0;
  let balance: number | null = null;
  let damage = 0;
  let damageHourGame = 0;
  let healing = 0;
  let healingHourGame = 0;
  const killedMonsters: ReportMonsterEntry[] = [];
  const lootedItems: ReportLootItem[] = [];

  let section: 'none' | 'monsters' | 'loot' = 'none';
  let foundCoreField = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (/^Killed Monsters:/i.test(line)) {
      section = 'monsters';
      foundCoreField = true;
      continue;
    }
    if (/^Looted Items:/i.test(line)) {
      section = 'loot';
      foundCoreField = true;
      continue;
    }

    const sessionMatch = line.match(
      /^Session data:\s*From\s+(.+?)\s+to\s+(.+)$/i,
    );
    if (sessionMatch) {
      sessionStart = sessionMatch[1].trim();
      sessionEnd = sessionMatch[2].trim();
      section = 'none';
      foundCoreField = true;
      continue;
    }

    const kvMatch = line.match(/^([^:]+):\s*(.+)$/);
    if (kvMatch && section === 'none') {
      const key = kvMatch[1].trim().toLowerCase();
      const val = kvMatch[2].trim();
      if (key === 'session length') {
        sessionLengthRaw = val;
        foundCoreField = true;
      } else if (key === 'raw xp gain') {
        rawXpGain = parseTibiaInteger(val);
        foundCoreField = true;
      } else if (key === 'xp gain') {
        xpGain = parseTibiaInteger(val);
        foundCoreField = true;
      } else if (key === 'xp/h') {
        xpHourGame = parseTibiaInteger(val);
        foundCoreField = true;
      } else if (key === 'raw xp/h') {
        rawXpHourGame = parseTibiaInteger(val);
        foundCoreField = true;
      } else if (key === 'loot') {
        loot = parseTibiaInteger(val);
        foundCoreField = true;
      } else if (key === 'supplies') {
        supplies = parseTibiaInteger(val);
        foundCoreField = true;
      } else if (key === 'balance') {
        balance = parseTibiaInteger(val);
        foundCoreField = true;
      } else if (key === 'damage') {
        damage = parseTibiaInteger(val);
        foundCoreField = true;
      } else if (key === 'damage/h') {
        damageHourGame = parseTibiaInteger(val);
        foundCoreField = true;
      } else if (key === 'healing') {
        healing = parseTibiaInteger(val);
        foundCoreField = true;
      } else if (key === 'healing/h') {
        healingHourGame = parseTibiaInteger(val);
        foundCoreField = true;
      }
      continue;
    }

    if (section === 'monsters' || section === 'loot') {
      const itemMatch = line.match(/^([\d.,]+)\s*x\s+(.+)$/i);
      if (itemMatch) {
        const count = parseTibiaInteger(itemMatch[1]);
        const name = itemMatch[2].trim();
        if (count > 0 && name) {
          if (section === 'monsters') {
            killedMonsters.push({ name, count });
          } else {
            lootedItems.push({ name, count });
          }
        }
      }
    }
  }

  if (!foundCoreField) {
    throw new Error('UNRECOGNIZED_TEXT');
  }

  const durationSeconds = computeSessionDurationSeconds(
    sessionStart,
    sessionEnd,
    sessionLengthRaw,
  );

  return {
    id: makeReportId(),
    title: buildDefaultReportTitle(
      killedMonsters,
      sessionStart,
      sessionEnd,
      options?.defaultTitle,
      options,
      durationSeconds,
    ),
    sourceFormat: 'txt',
    sessionStart,
    sessionEnd,
    sessionLengthRaw,
    durationSeconds,
    rawXpGain,
    xpGain,
    xpHourGame,
    rawXpHourGame,
    loot,
    supplies,
    balance: balance !== null ? balance : loot - supplies,
    damage,
    damageHourGame,
    healing,
    healingHourGame,
    killedMonsters,
    lootedItems,
    createdAtMs: Date.now(),
  };
}

const ELEMENT_KEY_MAP: Record<string, AnalyserElementType> = {
  physical: 'Physical',
  fisico: 'Physical',
  físico: 'Physical',
  holy: 'Holy',
  sagrado: 'Holy',
  ice: 'Ice',
  gelo: 'Ice',
  fire: 'Fire',
  fogo: 'Fire',
  energy: 'Energy',
  energia: 'Energy',
  earth: 'Earth',
  terra: 'Earth',
  death: 'Death',
  morte: 'Death',
};

/**
 * @deprecated ADR-11: a Colagem de Texto saiu da interface (pouco confiável). Os dados extras agora vêm
 * da leitura de print (`lib/analyserImage.ts`) ou dos Campos Manuais. Mantida apenas para compatibilidade/testes.
 */
export function parseSupplyAndDamageText(rawText: string): AnalyserExtraData {
  const lines = rawText.split(/\r?\n/);
  const result: AnalyserExtraData = {
    suppliesUsed: [],
    damageByElement: {},
    sourceMode: 'text',
  };

  let section: 'supplies' | 'damage' | 'damageTypes' | 'healing' = 'supplies';

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || /^[-\s_=]+$/.test(line)) continue;

    if (/^(sup+lies|supply\s*analyser)$/i.test(line)) {
      section = 'supplies';
      continue;
    }
    if (/^(damage|impact\s*analyser)$/i.test(line)) {
      section = 'damage';
      continue;
    }
    if (/^damage\s*types?:?$/i.test(line)) {
      section = 'damageTypes';
      continue;
    }
    if (/^healing:?$/i.test(line)) {
      section = 'healing';
      continue;
    }

    const kv = line.match(/^([^:]+):\s*(.+)$/);
    if (kv) {
      const keyRaw = kv[1].trim();
      const key = keyRaw.toLowerCase();
      const valNum = parseTibiaInteger(kv[2].replace(/\(.*?\)/g, ''));

      if (key === 'gold value') {
        result.goldValue = valNum;
        continue;
      }
      if (key === 'per hour') {
        result.perHour = valNum;
        continue;
      }

      if (section === 'damage' || section === 'damageTypes') {
        if (key === 'total') {
          result.damageTotal = valNum;
          continue;
        }
        if (key === 'max dps' || key === 'max-dps') {
          result.maxDps = valNum;
          continue;
        }
        if (key === 'all time high' || key === 'all-time high') {
          result.allTimeHighDamage = valNum;
          continue;
        }
        const elem = ELEMENT_KEY_MAP[key];
        if (elem) {
          result.damageByElement[elem] = valNum;
          section = 'damageTypes';
          continue;
        }
      }

      if (section === 'healing') {
        if (key === 'total') {
          result.healingTotal = valNum;
          continue;
        }
        if (key === 'max-hps' || key === 'max hps') {
          result.maxHps = valNum;
          continue;
        }
        if (key === 'all time high' || key === 'all-time high') {
          result.allTimeHighHealing = valNum;
          continue;
        }
      }

      const maybeElem = ELEMENT_KEY_MAP[key];
      if (maybeElem) {
        result.damageByElement[maybeElem] = valNum;
        continue;
      }

      if (valNum > 0) {
        result.suppliesUsed.push({ name: keyRaw, count: valNum });
      }
      continue;
    }

    const qtyFirst = line.match(/^([\d.,]+)\s*x\s+(.+)$/i);
    if (qtyFirst && section === 'supplies') {
      const count = parseTibiaInteger(qtyFirst[1]);
      const name = qtyFirst[2].trim();
      if (count > 0 && name) {
        result.suppliesUsed.push({ name, count });
      }
    }
  }

  return result;
}

const KNOWN_AMMO_AND_FOOD_PRICES: Array<{ patterns: string[]; priceGp: number }> = [
  { patterns: ['brown mushroom', 'brown mushrooms'], priceGp: 10 },
  { patterns: ['fire mushroom', 'fire mushrooms'], priceGp: 120 },
  { patterns: ['white mushroom', 'white mushrooms'], priceGp: 6 },
  { patterns: ['green mushroom', 'green mushrooms'], priceGp: 100 },
  { patterns: ['burst arrow', 'burst arrows'], priceGp: 10 },
  { patterns: ['diamond arrow', 'diamond arrows'], priceGp: 100 },
  { patterns: ['crystalline arrow', 'crystalline arrows'], priceGp: 20 },
  { patterns: ['envenomed arrow', 'envenomed arrows'], priceGp: 12 },
  { patterns: ['onyx arrow', 'onyx arrows'], priceGp: 7 },
  { patterns: ['prismatic bolt', 'prismatic bolts'], priceGp: 20 },
  { patterns: ['spectral bolt', 'spectral bolts'], priceGp: 70 },
  { patterns: ['drill bolt', 'drill bolts'], priceGp: 12 },
  { patterns: ['infernal bolt', 'infernal bolts'], priceGp: 40 },
  { patterns: ['assassin star', 'assassin stars'], priceGp: 100 },
  { patterns: ['arrow', 'arrows'], priceGp: 3 },
  { patterns: ['bolt', 'bolts'], priceGp: 4 },
];

const POTION_ALIAS_TO_ID: Record<string, string> = {
  mp: 'mana-potion',
  'mana potion': 'mana-potion',
  smp: 'strong-mana-potion',
  'strong mana potion': 'strong-mana-potion',
  gmp: 'great-mana-potion',
  'great mana potion': 'great-mana-potion',
  ump: 'ultimate-mana-potion',
  'ultimate mana potion': 'ultimate-mana-potion',
  hp: 'health-potion',
  'health potion': 'health-potion',
  shp: 'strong-health-potion',
  'strong health potion': 'strong-health-potion',
  ghp: 'great-health-potion',
  'great health potion': 'great-health-potion',
  uhp: 'ultimate-health-potion',
  'ultimate health potion': 'ultimate-health-potion',
  shp2: 'supreme-health-potion',
  'supreme health potion': 'supreme-health-potion',
  gsp: 'great-spirit-potion',
  'great spirit potion': 'great-spirit-potion',
  usp: 'ultimate-spirit-potion',
  'ultimate spirit potion': 'ultimate-spirit-potion',
};

function normalizeItemKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

const KNOWN_RUNE_SUPPLY_NAMES = [
  'Avalanche Rune',
  'Great Fireball Rune',
  'Stone Shower Rune',
  'Sudden Death Rune',
  'Thunderstorm Rune',
];

function titleCase(value: string): string {
  return value.replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Nomes de itens com preço conhecido pelo app (poções do catálogo, runas, munições e comidas).
 * Usado como sugestão ao nomear os ícones do Supply Analyser: o nome certo já sai com preço.
 */
export function listKnownSupplyNames(potions: PotionItem[]): string[] {
  const names = new Set<string>();
  for (const p of potions) names.add(p.name);
  for (const r of KNOWN_RUNE_SUPPLY_NAMES) names.add(r);
  for (const a of KNOWN_AMMO_AND_FOOD_PRICES) {
    const first = a.patterns[0];
    if (first) names.add(titleCase(first));
  }
  return [...names].sort((a, b) => a.localeCompare(b));
}

/**
 * Quanto da cura cobriu o dano recebido (Input Analyser × Impact Analyser), em %.
 * Só existe quando os dois totais vêm do mesmo print.
 */
export function computeSustainCoverage(extra?: AnalyserExtraData): number | null {
  const received = extra?.damageReceivedTotal;
  const healing = extra?.healingTotal;
  if (!received || received <= 0 || healing === undefined || healing < 0) return null;
  return (healing / received) * 100;
}

export function resolveSupplyItems(
  suppliesUsed: ReportSupplyUsageEntry[],
  durationSeconds: number,
  potions: PotionItem[],
  runePrices: RunePrices,
  customItemPrices?: Record<string, number>,
): ResolvedSupplyItem[] {
  const hourFactor = 3600 / Math.max(1, durationSeconds);
  const potionsByNormName = new Map<string, PotionItem>();
  const potionsById = new Map<string, PotionItem>();
  for (const p of potions) {
    potionsByNormName.set(normalizeItemKey(p.name), p);
    potionsById.set(p.id, p);
  }

  return suppliesUsed.map((entry) => {
    const norm = normalizeItemKey(entry.name);
    const singularNorm = norm.endsWith('s') ? norm.slice(0, -1) : norm;

    let unitPriceGp: number | null = null;
    let priceSource: ResolvedSupplyItem['priceSource'] = 'unknown';

    if (customItemPrices) {
      const directCustom = customItemPrices[norm] ?? customItemPrices[entry.name];
      if (typeof directCustom === 'number' && Number.isFinite(directCustom) && directCustom >= 0) {
        unitPriceGp = directCustom;
        priceSource = 'custom';
      }
    }

    if (unitPriceGp === null) {
      const aliasId = POTION_ALIAS_TO_ID[norm] ?? POTION_ALIAS_TO_ID[singularNorm];
      const matchedPotion =
        potionsByNormName.get(norm) ??
        potionsByNormName.get(singularNorm) ??
        (aliasId ? potionsById.get(aliasId) : undefined);
      if (matchedPotion) {
        unitPriceGp = matchedPotion.priceGp;
        priceSource = 'potions';
      }
    }

    if (unitPriceGp === null) {
      if (norm.includes('avalanche')) {
        unitPriceGp = runePrices.avalanche;
        priceSource = 'runes';
      } else if (norm.includes('great fireball') || norm === 'gfb') {
        unitPriceGp = runePrices.gfb;
        priceSource = 'runes';
      } else if (norm.includes('stone shower')) {
        unitPriceGp = runePrices.stoneShower;
        priceSource = 'runes';
      } else if (norm.includes('sudden death') || norm === 'sd') {
        unitPriceGp = runePrices.sd;
        priceSource = 'runes';
      } else if (norm.includes('thunderstorm')) {
        unitPriceGp = 47;
        priceSource = 'runes';
      }
    }

    if (unitPriceGp === null) {
      const ammoMatch = KNOWN_AMMO_AND_FOOD_PRICES.find((a) =>
        a.patterns.some((p) => norm === p || singularNorm === p),
      );
      if (ammoMatch) {
        unitPriceGp = ammoMatch.priceGp;
        priceSource = 'ammo';
      }
    }

    const totalGp = unitPriceGp !== null ? entry.count * unitPriceGp : 0;
    const perHourCount = entry.count * hourFactor;
    const perHourGp = totalGp * hourFactor;

    return {
      name: entry.name,
      count: entry.count,
      unitPriceGp,
      priceSource,
      totalGp,
      perHourCount,
      perHourGp,
    };
  });
}

function inferVocationFromSim(
  sim: CombatSimPayload,
  fallback: VocationId,
): VocationId {
  const candidates = [
    ...(sim.rtcSlots?.map((s) => s.spellId) ?? []),
    ...(sim.rotationIds ?? []),
  ];
  for (const id of candidates) {
    if (!id || id === 'none') continue;
    const prefix = id.split('-')[0] as VocationId;
    if (
      prefix === 'ms' ||
      prefix === 'ed' ||
      prefix === 'ek' ||
      prefix === 'rp' ||
      prefix === 'em'
    ) {
      return prefix;
    }
  }
  return fallback;
}

function accumulateComputedSpellElements(
  computed: ComputedSpellDamage,
  damageContribution: number,
  stats: CharacterCombatStats,
  bucket: Record<AnalyserElementType, number>,
) {
  if (damageContribution <= 0) return;

  if (
    stats.vocation === 'ek' &&
    computed.spell.scaling === 'skill' &&
    computed.spell.element === 'Physical'
  ) {
    const elem = stats.knightWeaponElement as AnalyserElementType;
    if (stats.knightWeaponMode === 'elemental-100') {
      bucket[elem] = (bucket[elem] ?? 0) + damageContribution;
      return;
    }
    if (stats.knightWeaponMode === 'imbuement-50') {
      bucket.Physical = (bucket.Physical ?? 0) + damageContribution * 0.5;
      bucket[elem] = (bucket[elem] ?? 0) + damageContribution * 0.5;
      return;
    }
  }

  const elem = computed.spell.element as AnalyserElementType;
  bucket[elem] = (bucket[elem] ?? 0) + damageContribution;
}

export interface EvaluatedCombatSimulation {
  vocation: VocationId;
  resolvedStats: CharacterCombatStats;
  hasCharacterSnapshot: boolean;
  elementShares: SimulatedElementShare[];
  totalDamagePerHour: number;
  dpsAoe: number;
  manaGpPerHour: number;
  runeGpPerHour: number;
  totalGpPerHour: number;
}

export function computeCombatSimulationElementShares(
  sim: CombatSimPayload,
  potions: PotionItem[],
  fallbackStats: CharacterCombatStats,
): EvaluatedCombatSimulation {
  const hasCharacterSnapshot = Boolean(sim.characterSnapshot);
  const vocation =
    sim.characterSnapshot?.vocation ??
    inferVocationFromSim(sim, fallbackStats.vocation);
  const simStats: CharacterCombatStats = {
    ...fallbackStats,
    ...(sim.characterSnapshot ?? {}),
    vocation,
    aoeTargets: sim.aoeTargets,
    monsterMitigationPct: sim.monsterMitigationPct,
    elementSensitivities: { ...sim.elementSensitivities },
    runePrices: { ...sim.runePrices },
    pullScenarioMode: sim.pullScenarioMode ?? fallbackStats.pullScenarioMode,
    pullScenarios: sim.pullScenarios ?? fallbackStats.pullScenarios,
  };

  const refPotion = potions.find((p) => p.id === simStats.referenceManaPotionId);
  const costPerMana =
    (refPotion ? computePotionMetrics(refPotion).costPerMana : null) ?? 0.56;

  const vocSpells = SPELL_CATALOG.filter((s) => s.vocation === vocation);
  const computedSpells = vocSpells.map((sp) =>
    computeSpellDamage(sp, simStats, costPerMana),
  );
  const byId = new Map(computedSpells.map((c) => [c.spell.id, c]));

  const dmgByElement: Record<AnalyserElementType, number> = {
    Physical: 0,
    Holy: 0,
    Ice: 0,
    Fire: 0,
    Energy: 0,
    Earth: 0,
    Death: 0,
  };

  let totalDmgHour = 0;
  let dpsAoe = 0;
  let manaGpPerHour = 0;
  let runeGpPerHour = 0;
  let totalGpPerHour = 0;

  if (sim.rotationMode === 'rtc') {
    if (sim.rtcSlots && sim.rtcSlots.length > 0) {
      const res = simulateRtcCasterScenarios(sim.rtcSlots, computedSpells, simStats);
      totalDmgHour = res.damagePerHourAoe;
      dpsAoe = res.dpsAoe;
      manaGpPerHour = res.manaGpPerHour;
      runeGpPerHour = res.runeGpPerHour;
      totalGpPerHour = res.totalGpPerHour;
      for (const slot of res.slotBreakdown) {
        const comp = byId.get(slot.spell.id);
        if (!comp) continue;
        const dmg = (slot.damageSharePct / 100) * res.damagePerHourAoe;
        accumulateComputedSpellElements(comp, dmg, simStats, dmgByElement);
      }
    } else {
      const ids =
        sim.rotationIds && sim.rotationIds.some((id) => id !== 'none')
          ? sim.rotationIds
          : buildOptimalRotationIds(computedSpells, simStats);
      const res = simulateRtcCasterRotation(ids, computedSpells);
      totalDmgHour = res.damagePerHourAoe;
      dpsAoe = res.dpsAoe;
      manaGpPerHour = res.manaGpPerHour;
      runeGpPerHour = res.runeGpPerHour;
      totalGpPerHour = res.totalGpPerHour;
      for (const slot of res.slotBreakdown) {
        const comp = byId.get(slot.spell.id);
        if (!comp) continue;
        const dmg = slot.castsPerHour * comp.totalAoeAvg;
        accumulateComputedSpellElements(comp, dmg, simStats, dmgByElement);
      }
    }
  } else {
    const ids =
      sim.rotationIds && sim.rotationIds.some((id) => id !== 'none')
        ? sim.rotationIds
        : buildOptimalRotationIds(computedSpells, simStats);
    const activeBands =
      simStats.pullScenarioMode === 'scenarios'
        ? normalizePullScenarios(simStats).filter((b) => b.weightPct > 0)
        : [];
    const totalWeight = activeBands.reduce((acc, b) => acc + b.weightPct, 0);

    if (activeBands.length > 0 && totalWeight > 0) {
      for (const band of activeBands) {
        const w = band.weightPct / totalWeight;
        const scStats: CharacterCombatStats = {
          ...simStats,
          aoeTargets: band.targetCount,
        };
        const scComputed = vocSpells.map((sp) =>
          computeSpellDamage(sp, scStats, costPerMana),
        );
        const scById = new Map(scComputed.map((c) => [c.spell.id, c]));
        const scRes = simulateFixedTurnCycle(ids, scComputed, sim.humanDelaySec);
        dpsAoe += scRes.dpsAoe * w;
        totalDmgHour += scRes.damagePerHourAoe * w;
        manaGpPerHour += scRes.manaGpPerHour * w;
        runeGpPerHour += scRes.runeGpPerHour * w;
        totalGpPerHour += scRes.totalGpPerHour * w;
        const activeTurnTotal = scRes.turns.reduce((acc, t) => acc + t.damageAoe, 0);
        for (const turn of scRes.turns) {
          if (!turn.canCast || turn.damageAoe <= 0) continue;
          const comp = scById.get(turn.spell.id);
          if (!comp) continue;
          const weighted =
            activeTurnTotal > 0
              ? (turn.damageAoe / activeTurnTotal) * scRes.damagePerHourAoe * w
              : 0;
          accumulateComputedSpellElements(comp, weighted, scStats, dmgByElement);
        }
      }
    } else {
      const res = simulateFixedTurnCycle(ids, computedSpells, sim.humanDelaySec);
      totalDmgHour = res.damagePerHourAoe;
      dpsAoe = res.dpsAoe;
      manaGpPerHour = res.manaGpPerHour;
      runeGpPerHour = res.runeGpPerHour;
      totalGpPerHour = res.totalGpPerHour;
      const activeTurnTotal = res.turns.reduce((acc, t) => acc + t.damageAoe, 0);
      for (const turn of res.turns) {
        if (!turn.canCast || turn.damageAoe <= 0) continue;
        const comp = byId.get(turn.spell.id);
        if (!comp) continue;
        const weighted =
          activeTurnTotal > 0 ? (turn.damageAoe / activeTurnTotal) * res.damagePerHourAoe : 0;
        accumulateComputedSpellElements(comp, weighted, simStats, dmgByElement);
      }
    }
  }

  const sumElem = ANALYSER_ELEMENTS.reduce(
    (acc, el) => acc + (dmgByElement[el] ?? 0),
    0,
  );
  const denom = sumElem > 0 ? sumElem : 1;

  const elementShares: SimulatedElementShare[] = ANALYSER_ELEMENTS.map((el) => ({
    element: el,
    damagePerHour: dmgByElement[el] ?? 0,
    sharePct: sumElem > 0 ? ((dmgByElement[el] ?? 0) / denom) * 100 : 0,
  })).filter((item) => item.damagePerHour > 0);

  const resolvedDps = dpsAoe > 0 ? dpsAoe : sim.dpsAoe;
  const resolvedTotalGp =
    totalGpPerHour > 0 || dpsAoe > 0 ? totalGpPerHour : sim.totalGpPerHour;
  const resolvedManaGp =
    manaGpPerHour > 0 || dpsAoe > 0
      ? manaGpPerHour
      : (sim.manaGpPerHour ?? sim.totalGpPerHour);
  const resolvedRuneGp =
    runeGpPerHour > 0 || dpsAoe > 0 ? runeGpPerHour : (sim.runeGpPerHour ?? 0);

  return {
    vocation,
    resolvedStats: simStats,
    hasCharacterSnapshot,
    elementShares,
    totalDamagePerHour: totalDmgHour > 0 ? totalDmgHour : resolvedDps * 3600,
    dpsAoe: resolvedDps,
    manaGpPerHour: resolvedManaGp,
    runeGpPerHour: resolvedRuneGp,
    totalGpPerHour: resolvedTotalGp,
  };
}

export const COMBAT_ROTATION_DRAFT_KEY = 'thl-combat-rotation-draft-v1';
export const COMBAT_ROTATION_DRAFT_EVENT = 'thl-combat-rotation-draft-storage';

export interface CombatRotationDraft {
  vocation: VocationId;
  rotationMode: CombatSimPayload['rotationMode'];
  humanDelaySec: number;
  creaturePresetId: string;
  manualRtcState: {
    isRubinOt: boolean;
    spellSlots: RtcPrioritySlot[];
    runeSlots: RtcPrioritySlot[];
  } | null;
}

export function readCombatRotationDraft(): CombatRotationDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(COMBAT_ROTATION_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CombatRotationDraft>;
    if (!parsed || typeof parsed !== 'object' || !parsed.vocation) return null;
    return {
      vocation: parsed.vocation,
      rotationMode: parsed.rotationMode === 'fixed' ? 'fixed' : 'rtc',
      humanDelaySec:
        typeof parsed.humanDelaySec === 'number' &&
        Number.isFinite(parsed.humanDelaySec)
          ? Math.max(0, Math.min(5, parsed.humanDelaySec))
          : 0,
      creaturePresetId:
        typeof parsed.creaturePresetId === 'string'
          ? parsed.creaturePresetId.slice(0, 60)
          : '',
      manualRtcState:
        parsed.manualRtcState &&
        typeof parsed.manualRtcState === 'object' &&
        Array.isArray(parsed.manualRtcState.spellSlots) &&
        Array.isArray(parsed.manualRtcState.runeSlots)
          ? {
              isRubinOt: Boolean(parsed.manualRtcState.isRubinOt),
              spellSlots: parsed.manualRtcState.spellSlots,
              runeSlots: parsed.manualRtcState.runeSlots,
            }
          : null,
    };
  } catch {
    return null;
  }
}

export function buildActiveCombatSimPayload(
  potions: PotionItem[],
  stats: CharacterCombatStats,
  isRubinOt: boolean,
  draft?: CombatRotationDraft | null,
): CombatSimPayload {
  const refPotion = potions.find((p) => p.id === stats.referenceManaPotionId);
  const costPerMana =
    (refPotion ? computePotionMetrics(refPotion).costPerMana : null) ?? 0.56;

  const vocSpells = SPELL_CATALOG.filter((s) => s.vocation === stats.vocation);
  const computedSpells = vocSpells.map((sp) =>
    computeSpellDamage(sp, stats, costPerMana),
  );

  const optimalSlots = buildOptimalRtcSlots(computedSpells, stats, isRubinOt);
  const canUseManualDraft =
    Boolean(draft?.manualRtcState) &&
    draft?.vocation === stats.vocation &&
    draft?.manualRtcState?.isRubinOt === isRubinOt;

  const spellSlots = canUseManualDraft
    ? (draft?.manualRtcState?.spellSlots ?? optimalSlots.spellSlots)
    : optimalSlots.spellSlots;
  const runeSlots = canUseManualDraft
    ? (draft?.manualRtcState?.runeSlots ?? optimalSlots.runeSlots)
    : optimalSlots.runeSlots;

  const combinedSlots = isRubinOt
    ? [...spellSlots, ...runeSlots]
    : spellSlots;

  const activeOrderedIds = [...combinedSlots]
    .sort((a, b) => {
      if (a.priority !== b.priority) return a.priority - b.priority;
      if (a.kind !== b.kind) return a.kind === 'spell' ? -1 : 1;
      return a.slotId.localeCompare(b.slotId);
    })
    .map((s) => s.spellId)
    .filter((id) => Boolean(id) && id !== 'none');

  const rotationMode: CombatSimPayload['rotationMode'] = isRubinOt
    ? (draft?.rotationMode ?? 'rtc')
    : 'fixed';
  const humanDelaySec =
    draft && draft.vocation === stats.vocation ? draft.humanDelaySec : 0;

  let dpsAoe = 0;
  let manaGpPerHour = 0;
  let runeGpPerHour = 0;
  let totalGpPerHour = 0;

  if (rotationMode === 'rtc') {
    const rtcRes = simulateRtcCasterScenarios(combinedSlots, computedSpells, stats);
    dpsAoe = rtcRes.dpsAoe;
    manaGpPerHour = rtcRes.manaGpPerHour;
    runeGpPerHour = rtcRes.runeGpPerHour;
    totalGpPerHour = rtcRes.totalGpPerHour;
  } else {
    const pullMode = stats.pullScenarioMode ?? 'fixed';
    const bands =
      pullMode === 'scenarios'
        ? normalizePullScenarios(stats).filter((b) => b.weightPct > 0)
        : [];
    const totalWeight = bands.reduce((acc, b) => acc + b.weightPct, 0);

    if (bands.length > 0 && totalWeight > 0) {
      for (const band of bands) {
        const w = band.weightPct / totalWeight;
        const scStats: CharacterCombatStats = {
          ...stats,
          aoeTargets: band.targetCount,
        };
        const scComputed = vocSpells.map((sp) =>
          computeSpellDamage(sp, scStats, costPerMana),
        );
        const scFixed = simulateFixedTurnCycle(
          activeOrderedIds,
          scComputed,
          humanDelaySec,
        );
        dpsAoe += scFixed.dpsAoe * w;
        manaGpPerHour += scFixed.manaGpPerHour * w;
        runeGpPerHour += scFixed.runeGpPerHour * w;
        totalGpPerHour += scFixed.totalGpPerHour * w;
      }
    } else {
      const fixed = simulateFixedTurnCycle(
        activeOrderedIds,
        computedSpells,
        humanDelaySec,
      );
      dpsAoe = fixed.dpsAoe;
      manaGpPerHour = fixed.manaGpPerHour;
      runeGpPerHour = fixed.runeGpPerHour;
      totalGpPerHour = fixed.totalGpPerHour;
    }
  }

  const characterSnapshot: CombatCharacterSnapshot = {
    vocation: stats.vocation,
    level: stats.level,
    magicLevel: stats.magicLevel,
    meleeSkill: stats.meleeSkill,
    distanceSkill: stats.distanceSkill,
    weaponAttack: stats.weaponAttack,
    knightWeaponMode: stats.knightWeaponMode,
    knightWeaponElement: stats.knightWeaponElement,
    critChancePct: stats.critChancePct,
    critExtraDmgPct: stats.critExtraDmgPct,
    wheelBonusPct: stats.wheelBonusPct,
    serverMultiplierPct: stats.serverMultiplierPct,
    referenceManaPotionId: stats.referenceManaPotionId,
  };

  return {
    rotationMode,
    humanDelaySec,
    aoeTargets: stats.aoeTargets,
    monsterMitigationPct: stats.monsterMitigationPct,
    creaturePresetId: draft?.creaturePresetId ?? '',
    elementSensitivities: { ...stats.elementSensitivities },
    rotationIds: activeOrderedIds.slice(0, 10),
    runePrices: { ...stats.runePrices },
    dpsAoe: Math.round(dpsAoe),
    totalGpPerHour: Math.round(totalGpPerHour),
    manaGpPerHour: Math.round(manaGpPerHour),
    runeGpPerHour: Math.round(runeGpPerHour),
    characterSnapshot,
    pullScenarioMode: stats.pullScenarioMode ?? 'fixed',
    pullScenarios: normalizePullScenarios(stats),
    rtcSlots: combinedSlots.slice(0, 10),
  };
}

export function createDemoRealReport(): RealHuntReport {
  return {
    id: makeReportId(),
    title: 'Stonerefiner · 2026-12-12 (Exemplo)',
    vocation: 'rp',
    sourceFormat: 'json',
    sessionStart: '2026-12-12, 01:21:35',
    sessionEnd: '2026-12-12, 01:32:09',
    sessionLengthRaw: '00:10h',
    durationSeconds: 634,
    rawXpGain: 109_300,
    xpGain: 3_279_000,
    xpHourGame: 18_641_302,
    rawXpHourGame: 621_376,
    loot: 46_830,
    supplies: 17_559,
    balance: 29_271,
    damage: 184_776,
    damageHourGame: 184_776,
    healing: 17_868,
    healingHourGame: 17_868,
    killedMonsters: [{ name: 'Stonerefiner', count: 224 }],
    lootedItems: [
      { name: 'platinum coin', count: 285 },
      { name: 'rare earth', count: 104 },
      { name: 'coal', count: 62 },
      { name: 'glob of acid slime', count: 58 },
      { name: 'poisonous slime', count: 44 },
      { name: "stonerefiner's skull", count: 40 },
      { name: 'half-digested stones', count: 28 },
    ],
    analyserExtra: {
      goldValue: 17_569,
      perHour: 75_343,
      suppliesUsed: [
        { name: 'Brown Mushrooms', count: 3 },
        { name: 'Burst Arrow', count: 203 },
        { name: 'Great Mana Potion', count: 74 },
        { name: 'Avalanche Rune', count: 69 },
      ],
      damageTotal: 184_776,
      maxDps: 3_578,
      allTimeHighDamage: 511,
      damageByElement: {
        Physical: 74_167,
        Holy: 91_774,
        Ice: 18_835,
      },
      healingTotal: 17_868,
      maxHps: 670,
      allTimeHighHealing: 438,
      sourceMode: 'text',
    },
    createdAtMs: Date.now(),
  };
}

/**
 * Canonical owner key identifying which character a hunt report belongs to.
 * Uses `characterSlotId` when bound, otherwise falls back to legacy vocation scope
 * so reports from different characters or vocations are never mixed together.
 */
export function getReportCharacterKey(
  report: Pick<RealHuntReport, 'characterSlotId' | 'vocation'>,
): string {
  const slotId = report.characterSlotId?.trim();
  if (slotId) return `slot:${slotId}`;
  if (report.vocation) return `voc:${report.vocation}`;
  return 'legacy:unknown';
}

/**
 * Checks whether two hunt reports belong to the same character
 * and can safely be compared against each other.
 */
export function areReportsSameCharacter(
  a: Pick<RealHuntReport, 'characterSlotId' | 'vocation'>,
  b: Pick<RealHuntReport, 'characterSlotId' | 'vocation'>,
): boolean {
  return getReportCharacterKey(a) === getReportCharacterKey(b);
}

