import {
  type CharacterCombatStats,
  type ElementSensitivities,
  type ElementalWeaponType,
  type RtcPrioritySlot,
  SPELL_CATALOG,
  type SpellElement,
  buildOptimalRtcSlots,
  computeSpellDamage,
  normalizePullScenarios,
  simulateFixedTurnCycle,
  simulateRtcCasterScenarios,
} from '@/lib/spells';
import { type PotionItem, computePotionMetrics } from '@/lib/potions';
import type { CombatSimPayload } from '@/lib/firebase/workspaceSync';
import type { ReportMonsterEntry } from '@/lib/realReports';

export interface CreatureBestiaryInfo {
  name: string;
  canonicalName: string;
  hp: number;
  exp: number;
  armor: number;
  mitigationPct: number;
  maxDmg: number;
  bestiaryClass: string;
  bestiaryLevel: string;
  bestiaryKills: number;
  charmPoints: number;
  elements: ElementSensitivities;
  source: 'tibiawiki';
  fetchedAtMs: number;
}

export interface CreatureKillAudit {
  name: string;
  count: number;
  killsPerHour: number;
  bestiary: CreatureBestiaryInfo | null;
  totalHp: number;
  totalExp: number;
  bestiaryProgressPct: number | null;
  estimatedHoursToFinish: number | null;
  topElement: { element: keyof ElementSensitivities; pct: number } | null;
  worstElement: { element: keyof ElementSensitivities; pct: number } | null;
}

export interface HuntBestiarySummary {
  matchedCount: number;
  totalCreatures: number;
  unmatchedNames: string[];
  weightedElements: ElementSensitivities;
  weightedMitigationPct: number;
  theoreticalTotalHp: number;
  theoreticalBaseExp: number;
  damageToHpRatio: number | null;
  rawXpToBaseXpRatio: number | null;
  bestElements: Array<{ element: keyof ElementSensitivities; pct: number }>;
  avoidElements: Array<{ element: keyof ElementSensitivities; pct: number }>;
  rows: CreatureKillAudit[];
}

export interface HuntRotationIneffectiveAlert {
  spellName: string;
  element: string;
  sensitivityPct: number;
}

export interface HuntRotationRecommendation {
  hasMatch: boolean;
  vocation: CharacterCombatStats['vocation'];
  rotationMode: 'rtc' | 'fixed';
  suggestedSpellSlots: RtcPrioritySlot[];
  suggestedRuneSlots: RtcPrioritySlot[];
  suggestedOrderNames: string[];
  suggestedDpsAoe: number;
  suggestedGpPerHour: number;
  linkedDpsOnHunt: number | null;
  linkedGpPerHour: number | null;
  dpsGainPct: number | null;
  suggestedKnightWeaponElement: ElementalWeaponType | null;
  currentKnightWeaponElement: ElementalWeaponType | null;
  knightElementDpsGainPct: number | null;
  ineffectiveAlerts: HuntRotationIneffectiveAlert[];
  weightedElements: ElementSensitivities;
  weightedMitigationPct: number;
}

const VALID_CREATURE_NAME_REGEX = /^[a-zA-Z0-9 '\-.,()]{1,80}$/;

const NEUTRAL_SENSITIVITIES: ElementSensitivities = {
  Physical: 100,
  Earth: 100,
  Fire: 100,
  Death: 100,
  Energy: 100,
  Holy: 100,
  Ice: 100,
  Healing: 100,
};

const COMBAT_ELEMENT_KEYS: Array<
  Exclude<keyof ElementSensitivities, 'Healing'>
> = ['Physical', 'Earth', 'Fire', 'Death', 'Energy', 'Holy', 'Ice'];

const KNIGHT_WEAPON_ELEMENTS: ElementalWeaponType[] = [
  'Fire',
  'Ice',
  'Energy',
  'Earth',
  'Death',
];

export function normalizeCreatureLookupKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function sanitizeCreatureQueryName(raw: string): string | null {
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (!cleaned || cleaned.length > 80) return null;
  if (!VALID_CREATURE_NAME_REGEX.test(cleaned)) return null;
  return cleaned;
}

function parseInfoboxNumber(wikitext: string, fieldNames: string[]): number | null {
  for (const field of fieldNames) {
    const regex = new RegExp(`\\|\\s*${field}\\s*=\\s*([^|\\n}]+)`, 'i');
    const match = wikitext.match(regex);
    if (!match) continue;
    const raw = match[1].trim();
    if (!raw || raw === '--' || raw === '?' || raw.toLowerCase() === 'unknown') {
      continue;
    }
    const numMatch = raw.replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
    if (!numMatch) continue;
    const parsed = Number.parseFloat(numMatch[0]);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return null;
}

function parseInfoboxString(wikitext: string, fieldNames: string[]): string {
  for (const field of fieldNames) {
    const regex = new RegExp(`\\|\\s*${field}\\s*=\\s*([^|\\n}]+)`, 'i');
    const match = wikitext.match(regex);
    if (!match) continue;
    const raw = match[1]
      .replace(/\[\[|\]\]/g, '')
      .replace(/<!--[\s\S]*?-->/g, '')
      .trim();
    if (raw && raw !== '--' && raw !== '?') {
      return raw.slice(0, 60);
    }
  }
  return '';
}

function mapBestiaryTargets(levelRaw: string): {
  kills: number;
  charmPoints: number;
} {
  const norm = levelRaw.trim().toLowerCase();
  if (norm === 'harmless') return { kills: 25, charmPoints: 1 };
  if (norm === 'trivial') return { kills: 250, charmPoints: 5 };
  if (norm === 'easy') return { kills: 500, charmPoints: 15 };
  if (norm === 'medium') return { kills: 1000, charmPoints: 25 };
  if (norm === 'hard') return { kills: 2500, charmPoints: 50 };
  if (norm === 'challenging') return { kills: 5000, charmPoints: 100 };
  return { kills: 0, charmPoints: 0 };
}

function clampSensitivity(val: number | null): number {
  if (val === null || !Number.isFinite(val)) return 100;
  return Math.max(0, Math.min(300, Math.round(val)));
}

export function parseTibiaWikiCreatureWikitext(
  requestedName: string,
  canonicalTitle: string,
  wikitext: string,
  fetchedAtMs = Date.now(),
): CreatureBestiaryInfo | null {
  if (!wikitext || !/Infobox[_ ]Creature/i.test(wikitext)) {
    return null;
  }

  const hp = parseInfoboxNumber(wikitext, ['hp']);
  const exp = parseInfoboxNumber(wikitext, ['exp']);
  if (hp === null || hp <= 0) {
    return null;
  }

  const armor = Math.max(0, parseInfoboxNumber(wikitext, ['armor']) ?? 0);
  const mitigationRaw = parseInfoboxNumber(wikitext, ['mitigation']) ?? 0;
  const mitigationPct = Math.max(
    0,
    Math.min(95, Number(mitigationRaw.toFixed(2))),
  );
  const maxDmg = Math.max(0, Math.round(parseInfoboxNumber(wikitext, ['maxdmg']) ?? 0));

  const bestiaryClass = parseInfoboxString(wikitext, [
    'bestiaryclass',
    'creatureclass',
  ]);
  const bestiaryLevel = parseInfoboxString(wikitext, ['bestiarylevel']);
  const mappedBestiary = mapBestiaryTargets(bestiaryLevel);
  const explicitCharm = parseInfoboxNumber(wikitext, ['charmpoints']);

  const elements: ElementSensitivities = {
    Physical: clampSensitivity(parseInfoboxNumber(wikitext, ['physicalDmgMod'])),
    Earth: clampSensitivity(parseInfoboxNumber(wikitext, ['earthDmgMod'])),
    Fire: clampSensitivity(parseInfoboxNumber(wikitext, ['fireDmgMod'])),
    Death: clampSensitivity(parseInfoboxNumber(wikitext, ['deathDmgMod'])),
    Energy: clampSensitivity(parseInfoboxNumber(wikitext, ['energyDmgMod'])),
    Holy: clampSensitivity(parseInfoboxNumber(wikitext, ['holyDmgMod'])),
    Ice: clampSensitivity(parseInfoboxNumber(wikitext, ['iceDmgMod'])),
    Healing: clampSensitivity(parseInfoboxNumber(wikitext, ['healMod'])),
  };

  return {
    name: requestedName,
    canonicalName: canonicalTitle || requestedName,
    hp: Math.round(hp),
    exp: Math.max(0, Math.round(exp ?? 0)),
    armor: Math.round(armor),
    mitigationPct,
    maxDmg,
    bestiaryClass,
    bestiaryLevel,
    bestiaryKills: mappedBestiary.kills,
    charmPoints:
      explicitCharm !== null && explicitCharm > 0
        ? Math.round(explicitCharm)
        : mappedBestiary.charmPoints,
    elements,
    source: 'tibiawiki',
    fetchedAtMs,
  };
}

export function computeHuntBestiarySummary(
  killedMonsters: ReportMonsterEntry[],
  creatureMap: Record<string, CreatureBestiaryInfo>,
  durationSeconds: number,
  actualDamage: number,
  actualRawXp: number,
): HuntBestiarySummary {
  const safeDuration = Math.max(1, durationSeconds);
  const hourFactor = 3600 / safeDuration;

  let matchedCount = 0;
  const unmatchedNames: string[] = [];
  let theoreticalTotalHp = 0;
  let theoreticalBaseExp = 0;
  let mitigationWeightedSum = 0;

  const elementWeightedSums: ElementSensitivities = {
    Physical: 0,
    Earth: 0,
    Fire: 0,
    Death: 0,
    Energy: 0,
    Holy: 0,
    Ice: 0,
    Healing: 0,
  };

  const rows: CreatureKillAudit[] = killedMonsters.map((entry) => {
    const key = normalizeCreatureLookupKey(entry.name);
    const info = creatureMap[key] ?? null;
    const killsPerHour = entry.count * hourFactor;

    if (!info) {
      unmatchedNames.push(entry.name);
      return {
        name: entry.name,
        count: entry.count,
        killsPerHour,
        bestiary: null,
        totalHp: 0,
        totalExp: 0,
        bestiaryProgressPct: null,
        estimatedHoursToFinish: null,
        topElement: null,
        worstElement: null,
      };
    }

    matchedCount += 1;
    const totalHp = entry.count * info.hp;
    const totalExp = entry.count * info.exp;
    const weight = Math.max(1, totalHp);

    theoreticalTotalHp += totalHp;
    theoreticalBaseExp += totalExp;
    mitigationWeightedSum += info.mitigationPct * weight;

    (Object.keys(elementWeightedSums) as Array<keyof ElementSensitivities>).forEach(
      (el) => {
        elementWeightedSums[el] += (info.elements[el] ?? 100) * weight;
      },
    );

    const sortedCombatEls = COMBAT_ELEMENT_KEYS.map((el) => ({
      element: el,
      pct: info.elements[el] ?? 100,
    })).sort((a, b) => b.pct - a.pct);

    const topElement = sortedCombatEls[0] ?? null;
    const worstElement = sortedCombatEls[sortedCombatEls.length - 1] ?? null;

    const bestiaryProgressPct =
      info.bestiaryKills > 0
        ? Math.min(100, (entry.count / info.bestiaryKills) * 100)
        : null;
    const estimatedHoursToFinish =
      info.bestiaryKills > 0 && killsPerHour > 0
        ? info.bestiaryKills / killsPerHour
        : null;

    return {
      name: entry.name,
      count: entry.count,
      killsPerHour,
      bestiary: info,
      totalHp,
      totalExp,
      bestiaryProgressPct,
      estimatedHoursToFinish,
      topElement,
      worstElement,
    };
  });

  const totalWeight = rows.reduce(
    (acc, r) => acc + (r.bestiary ? Math.max(1, r.totalHp) : 0),
    0,
  );

  const weightedElements: ElementSensitivities =
    totalWeight > 0
      ? {
          Physical: Math.round(elementWeightedSums.Physical / totalWeight),
          Earth: Math.round(elementWeightedSums.Earth / totalWeight),
          Fire: Math.round(elementWeightedSums.Fire / totalWeight),
          Death: Math.round(elementWeightedSums.Death / totalWeight),
          Energy: Math.round(elementWeightedSums.Energy / totalWeight),
          Holy: Math.round(elementWeightedSums.Holy / totalWeight),
          Ice: Math.round(elementWeightedSums.Ice / totalWeight),
          Healing: Math.round(elementWeightedSums.Healing / totalWeight),
        }
      : { ...NEUTRAL_SENSITIVITIES };

  const weightedMitigationPct =
    totalWeight > 0
      ? Number((mitigationWeightedSum / totalWeight).toFixed(2))
      : 0;

  const rankedElements = COMBAT_ELEMENT_KEYS.map((element) => ({
    element,
    pct: weightedElements[element],
  })).sort((a, b) => b.pct - a.pct);

  const bestElements = rankedElements.filter((e) => e.pct >= 105).slice(0, 3);
  if (bestElements.length === 0 && rankedElements[0]) {
    bestElements.push(rankedElements[0]);
  }

  const avoidElements = [...rankedElements]
    .reverse()
    .filter((e) => e.pct <= 85)
    .slice(0, 3);

  return {
    matchedCount,
    totalCreatures: killedMonsters.length,
    unmatchedNames,
    weightedElements,
    weightedMitigationPct,
    theoreticalTotalHp,
    theoreticalBaseExp,
    damageToHpRatio:
      theoreticalTotalHp > 0 && actualDamage > 0
        ? actualDamage / theoreticalTotalHp
        : null,
    rawXpToBaseXpRatio:
      theoreticalBaseExp > 0 && actualRawXp > 0
        ? actualRawXp / theoreticalBaseExp
        : null,
    bestElements,
    avoidElements,
    rows,
  };
}

function getEffectiveSpellElementForStats(
  element: SpellElement,
  stats: CharacterCombatStats,
): string {
  if (stats.vocation !== 'ek' || element !== 'Physical') {
    return element;
  }
  if (stats.knightWeaponMode === 'elemental-100') {
    return stats.knightWeaponElement;
  }
  if (stats.knightWeaponMode === 'imbuement-50') {
    return `Physical/${stats.knightWeaponElement}`;
  }
  return 'Physical';
}

function evaluateSlotsForStats(
  spellSlots: RtcPrioritySlot[],
  runeSlots: RtcPrioritySlot[],
  stats: CharacterCombatStats,
  costPerManaGp: number,
  isRubinOt: boolean,
  rotationMode: 'rtc' | 'fixed',
  humanDelaySec = 0,
): { dpsAoe: number; totalGpPerHour: number } {
  const vocSpells = SPELL_CATALOG.filter((s) => s.vocation === stats.vocation);
  const computedSpells = vocSpells.map((sp) =>
    computeSpellDamage(sp, stats, costPerManaGp),
  );
  const combinedSlots = isRubinOt
    ? [...spellSlots, ...runeSlots]
    : spellSlots;

  if (rotationMode === 'rtc') {
    const res = simulateRtcCasterScenarios(combinedSlots, computedSpells, stats);
    return {
      dpsAoe: res.dpsAoe,
      totalGpPerHour: res.totalGpPerHour,
    };
  }

  const orderedIds = [...combinedSlots]
    .sort((a, b) => a.priority - b.priority)
    .map((s) => s.spellId)
    .filter((id) => Boolean(id) && id !== 'none');

  const bands =
    stats.pullScenarioMode === 'scenarios'
      ? normalizePullScenarios(stats).filter((b) => b.weightPct > 0)
      : [];
  const totalWeight = bands.reduce((acc, b) => acc + b.weightPct, 0);

  if (bands.length > 0 && totalWeight > 0) {
    let dpsAoe = 0;
    let totalGpPerHour = 0;
    for (const band of bands) {
      const w = band.weightPct / totalWeight;
      const scStats = { ...stats, aoeTargets: band.targetCount };
      const scComputed = vocSpells.map((sp) =>
        computeSpellDamage(sp, scStats, costPerManaGp),
      );
      const fixed = simulateFixedTurnCycle(orderedIds, scComputed, humanDelaySec);
      dpsAoe += fixed.dpsAoe * w;
      totalGpPerHour += fixed.totalGpPerHour * w;
    }
    return { dpsAoe, totalGpPerHour };
  }

  const fixed = simulateFixedTurnCycle(orderedIds, computedSpells, humanDelaySec);
  return {
    dpsAoe: fixed.dpsAoe,
    totalGpPerHour: fixed.totalGpPerHour,
  };
}

export function recommendHuntRotation(
  summary: HuntBestiarySummary,
  baseStats: CharacterCombatStats,
  potions: PotionItem[],
  isRubinOt: boolean,
  linkedCombatPayload?: CombatSimPayload | null,
): HuntRotationRecommendation {
  const resolvedStatsBase: CharacterCombatStats = {
    ...baseStats,
    ...(linkedCombatPayload?.characterSnapshot ?? {}),
    aoeTargets: linkedCombatPayload?.aoeTargets ?? baseStats.aoeTargets,
    runePrices: linkedCombatPayload?.runePrices ?? baseStats.runePrices,
    pullScenarioMode:
      linkedCombatPayload?.pullScenarioMode ?? baseStats.pullScenarioMode ?? 'fixed',
    pullScenarios:
      linkedCombatPayload?.pullScenarios ?? baseStats.pullScenarios,
    monsterMitigationPct: summary.weightedMitigationPct,
    elementSensitivities: { ...summary.weightedElements },
  };

  const rotationMode: 'rtc' | 'fixed' = isRubinOt
    ? (linkedCombatPayload?.rotationMode ?? 'rtc')
    : 'fixed';
  const humanDelaySec = linkedCombatPayload?.humanDelaySec ?? 0;

  const refPotion = potions.find(
    (p) => p.id === resolvedStatsBase.referenceManaPotionId,
  );
  const costPerManaGp =
    (refPotion ? computePotionMetrics(refPotion).costPerMana : null) ?? 0.56;

  // Evaluate best Knight weapon element if vocation is EK
  let bestStats = resolvedStatsBase;
  let suggestedKnightWeaponElement: ElementalWeaponType | null = null;
  let currentKnightWeaponElement: ElementalWeaponType | null = null;
  let knightElementDpsGainPct: number | null = null;

  if (resolvedStatsBase.vocation === 'ek') {
    currentKnightWeaponElement = resolvedStatsBase.knightWeaponElement;
    const currentEvalSpells = SPELL_CATALOG.filter(
      (s) => s.vocation === 'ek',
    ).map((sp) => computeSpellDamage(sp, resolvedStatsBase, costPerManaGp));
    const currentOptimal = buildOptimalRtcSlots(
      currentEvalSpells,
      resolvedStatsBase,
      isRubinOt,
    );
    const currentRes = evaluateSlotsForStats(
      currentOptimal.spellSlots,
      currentOptimal.runeSlots,
      resolvedStatsBase,
      costPerManaGp,
      isRubinOt,
      rotationMode,
      humanDelaySec,
    );

    let bestEkStats = resolvedStatsBase;
    let bestEkDps = currentRes.dpsAoe;

    const testMode =
      resolvedStatsBase.knightWeaponMode === 'physical'
        ? 'elemental-100'
        : resolvedStatsBase.knightWeaponMode;

    for (const elem of KNIGHT_WEAPON_ELEMENTS) {
      const candidateStats: CharacterCombatStats = {
        ...resolvedStatsBase,
        knightWeaponMode: testMode,
        knightWeaponElement: elem,
      };
      const candSpells = SPELL_CATALOG.filter((s) => s.vocation === 'ek').map(
        (sp) => computeSpellDamage(sp, candidateStats, costPerManaGp),
      );
      const candSlots = buildOptimalRtcSlots(
        candSpells,
        candidateStats,
        isRubinOt,
      );
      const candRes = evaluateSlotsForStats(
        candSlots.spellSlots,
        candSlots.runeSlots,
        candidateStats,
        costPerManaGp,
        isRubinOt,
        rotationMode,
        humanDelaySec,
      );
      if (candRes.dpsAoe > bestEkDps + 0.5) {
        bestEkDps = candRes.dpsAoe;
        bestEkStats = candidateStats;
        suggestedKnightWeaponElement = elem;
      }
    }

    if (
      suggestedKnightWeaponElement &&
      suggestedKnightWeaponElement !== currentKnightWeaponElement &&
      currentRes.dpsAoe > 0
    ) {
      bestStats = bestEkStats;
      knightElementDpsGainPct =
        ((bestEkDps - currentRes.dpsAoe) / currentRes.dpsAoe) * 100;
    } else {
      suggestedKnightWeaponElement = currentKnightWeaponElement;
    }
  }

  const vocSpells = SPELL_CATALOG.filter((s) => s.vocation === bestStats.vocation);
  const computedSpells = vocSpells.map((sp) =>
    computeSpellDamage(sp, bestStats, costPerManaGp),
  );
  const optimal = buildOptimalRtcSlots(computedSpells, bestStats, isRubinOt);
  const suggestedEval = evaluateSlotsForStats(
    optimal.spellSlots,
    optimal.runeSlots,
    bestStats,
    costPerManaGp,
    isRubinOt,
    rotationMode,
    humanDelaySec,
  );

  const spellById = new Map(vocSpells.map((s) => [s.id, s]));
  const combinedSuggested = [
    ...(isRubinOt
      ? [...optimal.spellSlots, ...optimal.runeSlots]
      : optimal.spellSlots),
  ]
    .sort((a, b) => a.priority - b.priority)
    .filter((s) => s.spellId && s.spellId !== 'none');

  const suggestedOrderNames = combinedSuggested
    .map((s) => spellById.get(s.spellId)?.incantation || spellById.get(s.spellId)?.name)
    .filter((n): n is string => Boolean(n));

  // Evaluate linked combat simulation on THIS hunt's weighted matrix
  let linkedDpsOnHunt: number | null = null;
  let linkedGpPerHour: number | null = null;
  let dpsGainPct: number | null = null;
  const ineffectiveAlerts: HuntRotationIneffectiveAlert[] = [];

  if (linkedCombatPayload) {
    const linkedSlotsRaw =
      linkedCombatPayload.rtcSlots && linkedCombatPayload.rtcSlots.length > 0
        ? linkedCombatPayload.rtcSlots
        : linkedCombatPayload.rotationIds
            .filter((id) => Boolean(id) && id !== 'none')
            .map((id, idx) => {
              const sp = spellById.get(id);
              return {
                slotId: `slot-${idx + 1}`,
                kind: (sp?.runeType ? 'rune' : 'spell') as 'rune' | 'spell',
                spellId: id,
                minCreatures: 1,
                priority: idx + 1,
              };
            });

    const linkedSpellSlots = linkedSlotsRaw.filter((s) => s.kind !== 'rune');
    const linkedRuneSlots = linkedSlotsRaw.filter((s) => s.kind === 'rune');

    const linkedEval = evaluateSlotsForStats(
      linkedSpellSlots,
      linkedRuneSlots,
      resolvedStatsBase,
      costPerManaGp,
      isRubinOt,
      linkedCombatPayload.rotationMode ?? rotationMode,
      linkedCombatPayload.humanDelaySec ?? 0,
    );

    linkedDpsOnHunt = Math.round(linkedEval.dpsAoe);
    linkedGpPerHour = Math.round(linkedEval.totalGpPerHour);
    if (linkedEval.dpsAoe > 0) {
      dpsGainPct =
        ((suggestedEval.dpsAoe - linkedEval.dpsAoe) / linkedEval.dpsAoe) * 100;
    }

    const seenAlerts = new Set<string>();
    for (const slot of linkedSlotsRaw) {
      const sp = spellById.get(slot.spellId);
      if (!sp || seenAlerts.has(sp.id)) continue;
      const computed = computeSpellDamage(sp, resolvedStatsBase, costPerManaGp);
      if (computed.elementSensitivityPct <= 60) {
        seenAlerts.add(sp.id);
        ineffectiveAlerts.push({
          spellName: sp.name,
          element: getEffectiveSpellElementForStats(sp.element, resolvedStatsBase),
          sensitivityPct: Math.round(computed.elementSensitivityPct),
        });
      }
    }
  }

  return {
    hasMatch: summary.matchedCount > 0,
    vocation: bestStats.vocation,
    rotationMode,
    suggestedSpellSlots: optimal.spellSlots,
    suggestedRuneSlots: optimal.runeSlots,
    suggestedOrderNames,
    suggestedDpsAoe: Math.round(suggestedEval.dpsAoe),
    suggestedGpPerHour: Math.round(suggestedEval.totalGpPerHour),
    linkedDpsOnHunt,
    linkedGpPerHour,
    dpsGainPct,
    suggestedKnightWeaponElement,
    currentKnightWeaponElement,
    knightElementDpsGainPct,
    ineffectiveAlerts,
    weightedElements: summary.weightedElements,
    weightedMitigationPct: summary.weightedMitigationPct,
  };
}
