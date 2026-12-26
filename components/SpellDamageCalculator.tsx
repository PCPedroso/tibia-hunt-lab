'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Image from 'next/image';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ExternalLink,
  Flame,
  Heart,
  Leaf,
  RotateCcw,
  ScanLine,
  Search,
  Skull,
  Snowflake,
  Sparkles,
  Sun,
  Swords,
  X,
  Zap,
} from 'lucide-react';
import {
  type PotionItem,
  computePotionMetrics,
  formatNumber,
  formatUnitCost,
} from '@/lib/potions';
import {
  type CharacterCombatStats,
  DEFAULT_PULL_SCENARIOS,
  DEFAULT_RUNE_PRICES,
  EXAMPLE_CREATURE_SENSITIVITIES,
  type ElementSensitivities,
  type ElementalWeaponType,
  type KnightWeaponMode,
  NEUTRAL_ELEMENT_SENSITIVITIES,
  type PullScenarioBand,
  type PullScenarioId,
  type PullScenarioMode,
  type RtcPrioritySlot,
  type RunePriceKey,
  SPELL_CATALOG,
  type SpellTargetType,
  VOCATION_META,
  type VocationId,
  buildOptimalRtcSlots,
  computeSpellDamage,
  normalizePullScenarios,
  simulateFixedTurnCycle,
  simulateRtcCasterScenarios,
} from '@/lib/spells';
import type { ServerPresetId } from '@/lib/theme';
import { useI18n } from '@/lib/i18n/context';
import { CharacterBar } from '@/components/CharacterBar';
import { SavedSimulationsBar } from '@/components/SavedSimulationsBar';
import {
  ElementalMatrixPanel,
  type RotationApplyReceipt,
} from '@/components/ElementalMatrixPanel';
import type { CharacterProfile } from '@/lib/characters';
import type { SubscriptionPlan } from '@/lib/plans';
import {
  type CombatSimPayload,
  type SavedSimulation,
  extractCombatCharacterSnapshot,
} from '@/lib/firebase/workspaceSync';
import {
  COMBAT_ROTATION_DRAFT_EVENT,
  COMBAT_ROTATION_DRAFT_KEY,
  type CombatRotationDraft,
  type RealHuntReport,
} from '@/lib/realReports';
import {
  type HuntBestiarySummary,
  recommendHuntRotation,
} from '@/lib/creatures';
import { upsertLocalRtcHuntProfile } from '@/lib/huntLocalStore';
import type { DerivedHuntMatrixPreset } from '@/lib/huntMatrixPresets';
import { formatGpCompact } from '@/lib/potions';
import { useUserSettings } from '@/hooks/useUserSettings';
import { applySkillsToCombatStats, type SkillsCapture } from '@/lib/analyserImage';
import { SkillsPrintImportPanel } from '@/components/SkillsPrintImportPanel';
import { NumericInput } from '@/components/NumericInput';

interface SpellDamageCalculatorProps {
  potions: PotionItem[];
  stats: CharacterCombatStats;
  serverPreset?: ServerPresetId;
  onChangeStats: (next: CharacterCombatStats) => void;
  onResetStats: () => void;
  onOpenSources?: () => void;
  isSignedIn: boolean;
  plan: SubscriptionPlan;
  characters: CharacterProfile[];
  activeCharacterSlot: string;
  currentCharacterPreview: CharacterProfile;
  onSelectCharacter: (slotId: string) => void;
  onRequestNewCharacter: () => void;
  onRequestEditCharacter: (char: CharacterProfile) => void;
  onRequestDeleteCharacter: (slotId: string) => void;
  onOpenPlans: () => void;
  simulations: SavedSimulation[];
  onSaveSimulation: (
    tool: 'combat',
    title: string,
    summaryMetric: string,
    payload: CombatSimPayload,
    existingSim?: SavedSimulation,
  ) => Promise<SavedSimulation | void>;
  onDeleteSimulation: (simId: string) => Promise<void>;
  onRequireAuth: () => void;
  reports?: RealHuntReport[];
  userId?: string | null;
}

type SpellSortKey = 'avg-desc' | 'dps-desc' | 'eff-desc' | 'level-asc';
type RotationMode = 'rtc' | 'fixed';
type MobileSimTab = 'attributes' | 'spells' | 'rtc';

const CREATURE_THRESHOLD_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8] as const;

function getElementIconMeta(elementLabel: string) {
  const lower = elementLabel.toLowerCase();
  if (lower.includes('fire')) {
    return { Icon: Flame, color: 'text-orange-500 dark:text-orange-400' };
  }
  if (lower.includes('ice')) {
    return { Icon: Snowflake, color: 'text-sky-600 dark:text-sky-400' };
  }
  if (lower.includes('earth')) {
    return { Icon: Leaf, color: 'text-emerald-600 dark:text-emerald-400' };
  }
  if (lower.includes('energy')) {
    return { Icon: Zap, color: 'text-violet-600 dark:text-violet-400' };
  }
  if (lower.includes('holy')) {
    return { Icon: Sun, color: 'text-amber-500 dark:text-amber-300' };
  }
  if (lower.includes('death')) {
    return { Icon: Skull, color: 'text-zinc-500 dark:text-zinc-300' };
  }
  if (lower.includes('heal')) {
    return { Icon: Heart, color: 'text-blue-600 dark:text-blue-400' };
  }
  return { Icon: Swords, color: 'text-rose-500 dark:text-rose-300' };
}

function getSensitivityColorClass(pct: number): string {
  if (pct === 0) return 'text-rose-600 dark:text-rose-400';
  if (pct < 100) return 'text-amber-600 dark:text-amber-300';
  if (pct > 100) return 'text-emerald-600 dark:text-emerald-400';
  return 'text-[var(--thl-text-muted)]';
}

function subscribeCombatDraft(onStoreChange: () => void) {
  window.addEventListener('storage', onStoreChange);
  window.addEventListener(COMBAT_ROTATION_DRAFT_EVENT, onStoreChange);
  return () => {
    window.removeEventListener('storage', onStoreChange);
    window.removeEventListener(COMBAT_ROTATION_DRAFT_EVENT, onStoreChange);
  };
}

function getCombatDraftSnapshot(): string | null {
  try {
    return window.localStorage.getItem(COMBAT_ROTATION_DRAFT_KEY);
  } catch {
    return null;
  }
}

function getServerNullDraft(): string | null {
  return null;
}

export function SpellDamageCalculator({
  potions,
  stats,
  serverPreset = 'global',
  onChangeStats,
  onResetStats,
  onOpenSources,
  isSignedIn,
  plan,
  characters,
  activeCharacterSlot,
  currentCharacterPreview,
  onSelectCharacter,
  onRequestNewCharacter,
  onRequestEditCharacter,
  onRequestDeleteCharacter,
  onOpenPlans,
  simulations,
  onSaveSimulation,
  onDeleteSimulation,
  onRequireAuth,
  reports = [],
  userId = null,
}: SpellDamageCalculatorProps) {
  const { locale, dict, formatMsg } = useI18n();
  const { settings: userSettings } = useUserSettings();
  const isRubinOt = serverPreset === 'rubinot';
  const [sortBy, setSortBy] = useState<SpellSortKey>('dps-desc');
  const [spellSearchQuery, setSpellSearchQuery] = useState('');
  const [mobileTab, setMobileTab] = useState<MobileSimTab>('attributes');
  const [selectedSimId, setSelectedSimId] = useState<string | null>(null);
  const [skillsImportOpen, setSkillsImportOpen] = useState(false);
  const [skillsAppliedNote, setSkillsAppliedNote] = useState<string | null>(null);

  const rawDraftJson = useSyncExternalStore(
    subscribeCombatDraft,
    getCombatDraftSnapshot,
    getServerNullDraft,
  );

  const activeDraft = useMemo<CombatRotationDraft | null>(() => {
    if (!rawDraftJson) return null;
    try {
      const parsed = JSON.parse(rawDraftJson) as Partial<CombatRotationDraft>;
      if (!parsed || parsed.vocation !== stats.vocation) return null;
      return {
        vocation: stats.vocation,
        rotationMode: parsed.rotationMode === 'fixed' ? 'fixed' : 'rtc',
        humanDelaySec:
          typeof parsed.humanDelaySec === 'number' &&
          Number.isFinite(parsed.humanDelaySec)
            ? Math.max(0, Math.min(5, parsed.humanDelaySec))
            : userSettings.defaultRtcHumanDelaySec,
        creaturePresetId:
          typeof parsed.creaturePresetId === 'string'
            ? parsed.creaturePresetId.slice(0, 120)
            : '',
        manualRtcState:
          parsed.manualRtcState &&
          typeof parsed.manualRtcState === 'object' &&
          Array.isArray(parsed.manualRtcState.spellSlots) &&
          Array.isArray(parsed.manualRtcState.runeSlots)
            ? parsed.manualRtcState
            : null,
      };
    } catch {
      return null;
    }
  }, [rawDraftJson, stats.vocation, userSettings.defaultRtcHumanDelaySec]);

  const rotationMode: RotationMode = activeDraft?.rotationMode ?? 'rtc';
  const humanDelaySec =
    activeDraft?.humanDelaySec ?? userSettings.defaultRtcHumanDelaySec;
  const selectedPresetId = activeDraft?.creaturePresetId ?? '';
  const manualRtcState = activeDraft?.manualRtcState ?? null;

  const writeDraftPatch = useCallback(
    (
      patch: Partial<Omit<CombatRotationDraft, 'vocation'>>,
      overrideVoc?: VocationId,
    ) => {
      const voc = overrideVoc ?? stats.vocation;
      const base: CombatRotationDraft =
        activeDraft && activeDraft.vocation === voc
          ? activeDraft
          : {
              vocation: voc,
              rotationMode: 'rtc',
              humanDelaySec: 0,
              creaturePresetId: '',
              manualRtcState: null,
            };
      const next: CombatRotationDraft = {
        ...base,
        ...patch,
        vocation: voc,
      };
      try {
        window.localStorage.setItem(
          COMBAT_ROTATION_DRAFT_KEY,
          JSON.stringify(next),
        );
        window.dispatchEvent(new Event(COMBAT_ROTATION_DRAFT_EVENT));
      } catch {
        // Ignore storage quota errors
      }
    },
    [activeDraft, stats.vocation],
  );

  const [appliedRotationHuntId, setAppliedRotationHuntId] = useState<string | null>(null);
  const [appliedReceipt, setAppliedReceipt] = useState<RotationApplyReceipt | null>(null);
  const [undoSnapshot, setUndoSnapshot] = useState<{
    stats: CharacterCombatStats;
    draft: Partial<Omit<CombatRotationDraft, 'vocation'>>;
    huntId: string;
  } | null>(null);
  const [simulatorHighlighted, setSimulatorHighlighted] = useState(false);
  const pulseTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (pulseTimerRef.current !== null) {
        window.clearTimeout(pulseTimerRef.current);
      }
    };
  }, []);

  const triggerSimulatorPulse = useCallback(() => {
    setSimulatorHighlighted(true);
    if (pulseTimerRef.current !== null) {
      window.clearTimeout(pulseTimerRef.current);
    }
    pulseTimerRef.current = window.setTimeout(() => {
      setSimulatorHighlighted(false);
      pulseTimerRef.current = null;
    }, 2400);
  }, []);

  const handleFocusSimulator = useCallback(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setMobileTab('rtc');
      window.setTimeout(() => {
        document.getElementById('simulador-rotacao-mobile')?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
      }, 60);
    } else {
      document.getElementById('simulador-rotacao')?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
    triggerSimulatorPulse();
  }, [triggerSimulatorPulse]);

  const setRotationMode = (next: RotationMode) =>
    writeDraftPatch({ rotationMode: next });
  const setHumanDelaySec = (next: number) =>
    writeDraftPatch({ humanDelaySec: next });
  const setSelectedPresetId = (next: string) =>
    writeDraftPatch({ creaturePresetId: next });
  const setManualRtcState = (next: CombatRotationDraft['manualRtcState']) =>
    writeDraftPatch({ manualRtcState: next });

  const clearRotationFeedback = () => {
    setAppliedRotationHuntId(null);
    setAppliedReceipt(null);
  };

  const handleApplyBestHuntRotation = (preset: DerivedHuntMatrixPreset) => {
    const prevStats: CharacterCombatStats = {
      ...stats,
      elementSensitivities: { ...stats.elementSensitivities },
    };
    const prevDraft: Partial<Omit<CombatRotationDraft, 'vocation'>> = {
      rotationMode,
      humanDelaySec,
      creaturePresetId: selectedPresetId,
      manualRtcState,
    };

    const refPotion = potions.find((p) => p.id === stats.referenceManaPotionId);
    const costPerMana =
      (refPotion ? computePotionMetrics(refPotion).costPerMana : null) ?? 0.56;
    const beforeSpells = SPELL_CATALOG.filter((s) => s.vocation === stats.vocation).map(
      (sp) => computeSpellDamage(sp, stats, costPerMana),
    );
    const beforeOptimal = buildOptimalRtcSlots(beforeSpells, stats, isRubinOt);
    const beforeManual =
      manualRtcState && manualRtcState.isRubinOt === isRubinOt ? manualRtcState : null;
    const beforeSpellSlots = beforeManual ? beforeManual.spellSlots : beforeOptimal.spellSlots;
    const beforeRuneSlots = beforeManual ? beforeManual.runeSlots : beforeOptimal.runeSlots;
    const beforeCombined = isRubinOt
      ? [...beforeSpellSlots, ...beforeRuneSlots]
      : beforeSpellSlots;
    const beforeEffectiveMode: RotationMode = isRubinOt ? rotationMode : 'fixed';
    const beforeSim =
      beforeEffectiveMode === 'rtc'
        ? simulateRtcCasterScenarios(beforeCombined, beforeSpells, stats)
        : simulateFixedTurnCycle(
            [...beforeCombined]
              .sort((a, b) => {
                if (a.priority !== b.priority) return a.priority - b.priority;
                if (a.kind !== b.kind) return a.kind === 'spell' ? -1 : 1;
                return a.slotId.localeCompare(b.slotId);
              })
              .map((s) => s.spellId)
              .filter((id) => Boolean(id) && id !== 'none'),
            beforeSpells,
            humanDelaySec,
          );

    const summary: HuntBestiarySummary = {
      matchedCount: preset.matchedCreatures,
      totalCreatures: preset.totalCreatures,
      unmatchedNames: preset.breakdown.filter((b) => !b.matched).map((b) => b.name),
      weightedElements: { ...preset.weightedElements },
      weightedMitigationPct: preset.weightedMitigationPct,
      theoreticalTotalHp: 0,
      theoreticalBaseExp: 0,
      damageToHpRatio: null,
      rawXpToBaseXpRatio: null,
      bestElements: preset.bestElements,
      avoidElements: preset.avoidElements,
      rows: [],
    };
    const rec = recommendHuntRotation(summary, stats, potions, isRubinOt);
    const weaponModeChanged =
      stats.vocation === 'ek' &&
      Boolean(rec.suggestedKnightWeaponElement) &&
      stats.knightWeaponMode === 'physical';
    const nextKnightElement =
      stats.vocation === 'ek' && rec.suggestedKnightWeaponElement
        ? rec.suggestedKnightWeaponElement
        : null;

    setUndoSnapshot({
      stats: prevStats,
      draft: prevDraft,
      huntId: preset.id,
    });
    setSelectedPresetId(preset.id);
    onChangeStats({
      ...stats,
      monsterMitigationPct: rec.weightedMitigationPct,
      elementSensitivities: { ...rec.weightedElements },
      ...(stats.vocation === 'ek' && nextKnightElement
        ? {
            knightWeaponMode:
              stats.knightWeaponMode === 'physical'
                ? 'elemental-100'
                : stats.knightWeaponMode,
            knightWeaponElement: nextKnightElement,
          }
        : {}),
    });
    writeDraftPatch({
      rotationMode: rec.rotationMode,
      creaturePresetId: preset.id,
      manualRtcState: {
        isRubinOt,
        spellSlots: rec.suggestedSpellSlots,
        runeSlots: rec.suggestedRuneSlots,
      },
    });
    upsertLocalRtcHuntProfile(
      {
        huntKey: preset.id,
        displayName: preset.displayName,
        vocation: stats.vocation,
        rotationMode: rec.rotationMode,
        weightedElements: { ...rec.weightedElements },
        weightedMitigationPct: rec.weightedMitigationPct,
        maxMonsterDmg: 0,
        suggestedSpellSlots: rec.suggestedSpellSlots,
        suggestedRuneSlots: rec.suggestedRuneSlots,
        suggestedOrderNames: rec.suggestedOrderNames,
        suggestedDpsAoe: rec.suggestedDpsAoe,
        suggestedGpPerHour: rec.suggestedGpPerHour,
        suggestedKnightWeaponElement: rec.suggestedKnightWeaponElement,
        ineffectiveAlerts: rec.ineffectiveAlerts,
        matchedCount: preset.matchedCreatures,
        totalCreatures: preset.totalCreatures,
        pullAssumed: stats.aoeTargets,
        source: 'hunt-local-draft',
        updatedAtMs: Date.now(),
      },
      userId,
    );

    const dpsBefore = Math.round(beforeSim.dpsAoe);
    const dpsAfter = Math.round(rec.suggestedDpsAoe);
    const gpBefore = Math.round(beforeSim.totalGpPerHour);
    const gpAfter = Math.round(rec.suggestedGpPerHour);
    const weaponSwitched =
      stats.vocation === 'ek' &&
      nextKnightElement !== null &&
      (stats.knightWeaponElement !== nextKnightElement || weaponModeChanged);

    setAppliedRotationHuntId(preset.id);
    setAppliedReceipt({
      huntId: preset.id,
      huntName: preset.displayName,
      dpsBefore,
      dpsAfter,
      gpBefore,
      gpAfter,
      rotationMode: rec.rotationMode,
      orderNames: rec.suggestedOrderNames,
      weaponElementFrom:
        stats.vocation === 'ek' ? stats.knightWeaponElement : null,
      weaponElementTo: nextKnightElement,
      weaponModeChanged,
      isAlreadyOptimal: Math.abs(dpsAfter - dpsBefore) <= 1 && !weaponSwitched,
      appliedAtMs: Date.now(),
    });
    triggerSimulatorPulse();
  };

  const handleUndoBestHuntRotation = () => {
    if (!undoSnapshot) return;
    onChangeStats(undoSnapshot.stats);
    writeDraftPatch(undoSnapshot.draft);
    setUndoSnapshot(null);
    clearRotationFeedback();
    triggerSimulatorPulse();
  };

  const manaPotions = useMemo(
    () => potions.filter((p) => p.manaMax > 0),
    [potions],
  );

  const activeManaPotion = useMemo(
    () =>
      manaPotions.find((p) => p.id === stats.referenceManaPotionId) ??
      manaPotions[0] ??
      potions[0],
    [manaPotions, potions, stats.referenceManaPotionId],
  );

  const costPerManaGp = useMemo(() => {
    if (!activeManaPotion) return 0.56;
    const m = computePotionMetrics(activeManaPotion);
    return m.costPerMana ?? 0.56;
  }, [activeManaPotion]);

  const vocationSpells = useMemo(
    () => SPELL_CATALOG.filter((s) => s.vocation === stats.vocation),
    [stats.vocation],
  );

  const vocationNonRuneSpells = useMemo(
    () => vocationSpells.filter((s) => !s.runeType),
    [vocationSpells],
  );

  const vocationAoeRunes = useMemo(
    () => vocationSpells.filter((s) => Boolean(s.runeType) && s.isAoE),
    [vocationSpells],
  );

  const computedSpells = useMemo(() => {
    const list = vocationSpells.map((spell) =>
      computeSpellDamage(spell, stats, costPerManaGp),
    );

    return [...list].sort((a, b) => {
      if (sortBy === 'avg-desc') {
        return b.expectedWithCrit - a.expectedWithCrit;
      }
      if (sortBy === 'eff-desc') {
        return b.damagePerMana - a.damagePerMana;
      }
      if (sortBy === 'level-asc') {
        return a.spell.minLevel - b.spell.minLevel;
      }
      return b.dpsTotal - a.dpsTotal;
    });
  }, [vocationSpells, stats, costPerManaGp, sortBy]);

  const filteredComputedSpells = useMemo(() => {
    const q = spellSearchQuery.trim().toLowerCase();
    if (!q) return computedSpells;
    return computedSpells.filter(
      (row) =>
        row.spell.name.toLowerCase().includes(q) ||
        row.spell.incantation.toLowerCase().includes(q) ||
        row.effectiveElementLabel.toLowerCase().includes(q),
    );
  }, [computedSpells, spellSearchQuery]);

  const pullScenarioMode: PullScenarioMode = stats.pullScenarioMode ?? 'fixed';

  const normalizedPullScenarios = useMemo(
    () => normalizePullScenarios(stats),
    [stats],
  );

  const scenariosTotalPct = useMemo(
    () =>
      normalizedPullScenarios.reduce((sum, band) => sum + band.weightPct, 0),
    [normalizedPullScenarios],
  );

  const weightedAvgTargets = useMemo(() => {
    if (pullScenarioMode !== 'scenarios') return stats.aoeTargets;
    if (scenariosTotalPct <= 0) return stats.aoeTargets;
    return (
      normalizedPullScenarios.reduce(
        (sum, b) => sum + b.targetCount * b.weightPct,
        0,
      ) / scenariosTotalPct
    );
  }, [
    pullScenarioMode,
    normalizedPullScenarios,
    scenariosTotalPct,
    stats.aoeTargets,
  ]);

  const handleVocationChange = (voc: VocationId) => {
    onChangeStats({
      ...stats,
      vocation: voc,
    });
    setManualRtcState(null);
  };

  const updateField = <K extends keyof CharacterCombatStats>(
    key: K,
    value: CharacterCombatStats[K],
  ) => {
    onChangeStats({
      ...stats,
      [key]: value,
    });
  };

  const updatePullScenarioMode = (mode: PullScenarioMode) => {
    onChangeStats({
      ...stats,
      pullScenarioMode: mode,
      pullScenarios: normalizedPullScenarios,
    });
  };

  const updatePullScenarioBand = (
    bandId: PullScenarioId,
    patch: Partial<Pick<PullScenarioBand, 'targetCount' | 'weightPct'>>,
  ) => {
    const next = normalizedPullScenarios.map((b) =>
      b.id === bandId
        ? {
            ...b,
            targetCount:
              patch.targetCount !== undefined
                ? Math.min(20, Math.max(1, Math.round(patch.targetCount)))
                : b.targetCount,
            weightPct:
              patch.weightPct !== undefined
                ? Math.min(100, Math.max(0, Math.round(patch.weightPct)))
                : b.weightPct,
          }
        : b,
    );
    onChangeStats({
      ...stats,
      pullScenarioMode: 'scenarios',
      pullScenarios: next,
    });
  };

  const applyPullScenarioPreset = (preset: 'mixed' | 'fullbox' | 'single') => {
    const next: PullScenarioBand[] =
      preset === 'mixed'
        ? DEFAULT_PULL_SCENARIOS.map((b) => ({ ...b }))
        : preset === 'fullbox'
          ? [
              { id: '7plus', targetCount: 8, weightPct: 100 },
              { id: '4to6', targetCount: 5, weightPct: 0 },
              { id: '2to4', targetCount: 3, weightPct: 0 },
              { id: 'single', targetCount: 1, weightPct: 0 },
            ]
          : [
              { id: '7plus', targetCount: 8, weightPct: 0 },
              { id: '4to6', targetCount: 5, weightPct: 0 },
              { id: '2to4', targetCount: 3, weightPct: 0 },
              { id: 'single', targetCount: 1, weightPct: 100 },
            ];

    onChangeStats({
      ...stats,
      pullScenarioMode: 'scenarios',
      pullScenarios: next,
    });
  };

  const normalizeScenariosTo100 = () => {
    const total = scenariosTotalPct;
    if (total <= 0) {
      applyPullScenarioPreset('mixed');
      return;
    }
    const scaled = normalizedPullScenarios.map((b) => ({
      ...b,
      weightPct: Math.round((b.weightPct / total) * 100),
    }));
    const diff = 100 - scaled.reduce((s, b) => s + b.weightPct, 0);
    if (diff !== 0) {
      const largestIdx = scaled.reduce(
        (bestIdx, b, i, arr) =>
          b.weightPct > arr[bestIdx].weightPct ? i : bestIdx,
        0,
      );
      scaled[largestIdx].weightPct = Math.max(
        0,
        Math.min(100, scaled[largestIdx].weightPct + diff),
      );
    }
    onChangeStats({
      ...stats,
      pullScenarioMode: 'scenarios',
      pullScenarios: scaled,
    });
  };

  const optimalRtcSlots = useMemo(
    () => buildOptimalRtcSlots(computedSpells, stats, isRubinOt),
    [computedSpells, stats, isRubinOt],
  );

  const activeManualSlots =
    manualRtcState && manualRtcState.isRubinOt === isRubinOt
      ? manualRtcState
      : null;

  const isManualMode = activeManualSlots !== null;

  const currentSpellSlots = activeManualSlots
    ? activeManualSlots.spellSlots
    : optimalRtcSlots.spellSlots;
  const currentRuneSlots = activeManualSlots
    ? activeManualSlots.runeSlots
    : optimalRtcSlots.runeSlots;

  const combinedSlots = useMemo(
    () =>
      isRubinOt
        ? [...currentSpellSlots, ...currentRuneSlots]
        : currentSpellSlots,
    [isRubinOt, currentSpellSlots, currentRuneSlots],
  );

  const rtcMultiResult = useMemo(
    () => simulateRtcCasterScenarios(combinedSlots, computedSpells, stats),
    [combinedSlots, computedSpells, stats],
  );

  const activeOrderedIds = useMemo(
    () =>
      [...combinedSlots]
        .sort((a, b) => {
          if (a.priority !== b.priority) return a.priority - b.priority;
          if (a.kind !== b.kind) return a.kind === 'spell' ? -1 : 1;
          return a.slotId.localeCompare(b.slotId);
        })
        .map((s) => s.spellId)
        .filter((id) => Boolean(id) && id !== 'none'),
    [combinedSlots],
  );

  const effectiveRotationMode: RotationMode = isRubinOt
    ? rotationMode
    : 'fixed';

  const fixedResult = useMemo(() => {
    const baseResult = simulateFixedTurnCycle(
      activeOrderedIds,
      computedSpells,
      humanDelaySec,
    );

    if (pullScenarioMode !== 'scenarios' || scenariosTotalPct <= 0) {
      return baseResult;
    }

    const activeScenarios = normalizedPullScenarios.filter(
      (b) => b.weightPct > 0,
    );
    if (activeScenarios.length === 0) return baseResult;

    let dpsAoe = 0;
    let manaPerHour = 0;
    let runesPerHour = 0;
    let manaGpPerHour = 0;
    let runeGpPerHour = 0;
    let totalGpPerHour = 0;

    for (const sc of activeScenarios) {
      const w = sc.weightPct / scenariosTotalPct;
      const scStats: CharacterCombatStats = {
        ...stats,
        aoeTargets: sc.targetCount,
      };
      const scComputed = vocationSpells.map((spell) =>
        computeSpellDamage(spell, scStats, costPerManaGp),
      );
      const scFixed = simulateFixedTurnCycle(
        activeOrderedIds,
        scComputed,
        humanDelaySec,
      );
      dpsAoe += scFixed.dpsAoe * w;
      manaPerHour += scFixed.manaPerHour * w;
      runesPerHour += scFixed.runesPerHour * w;
      manaGpPerHour += scFixed.manaGpPerHour * w;
      runeGpPerHour += scFixed.runeGpPerHour * w;
      totalGpPerHour += scFixed.totalGpPerHour * w;
    }

    return {
      ...baseResult,
      dpsAoe,
      damagePerHourAoe: dpsAoe * 3600,
      manaPerHour,
      runesPerHour,
      manaGpPerHour,
      runeGpPerHour,
      totalGpPerHour,
    };
  }, [
    activeOrderedIds,
    computedSpells,
    humanDelaySec,
    pullScenarioMode,
    scenariosTotalPct,
    normalizedPullScenarios,
    stats,
    vocationSpells,
    costPerManaGp,
  ]);

  const updateSpellSlot = (
    index: number,
    patch: Partial<Pick<RtcPrioritySlot, 'spellId' | 'minCreatures' | 'priority'>>,
  ) => {
    const nextSpells = currentSpellSlots.map((slot, i) =>
      i === index ? { ...slot, ...patch } : slot,
    );
    setManualRtcState({
      isRubinOt,
      spellSlots: nextSpells,
      runeSlots: currentRuneSlots,
    });
  };

  const updateRuneSlot = (
    index: number,
    patch: Partial<Pick<RtcPrioritySlot, 'spellId' | 'minCreatures' | 'priority'>>,
  ) => {
    const nextRunes = currentRuneSlots.map((slot, i) =>
      i === index ? { ...slot, ...patch } : slot,
    );
    setManualRtcState({
      isRubinOt,
      spellSlots: currentSpellSlots,
      runeSlots: nextRunes,
    });
  };

  const moveUnifiedSlot = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= currentSpellSlots.length) return;
    if (target === 0 && currentSpellSlots[index].spellId === 'none') return;
    if (index === 0 && currentSpellSlots[target].spellId === 'none') return;
    const next = currentSpellSlots.map((s) => ({ ...s }));
    const tmp = next[index];
    next[index] = next[target];
    next[target] = tmp;
    const reindexed = next.map((s, idx) => ({ ...s, priority: idx + 1 }));
    setManualRtcState({
      isRubinOt: false,
      spellSlots: reindexed,
      runeSlots: [],
    });
  };

  const applySuggestedRtcOrder = () => {
    if (rtcMultiResult.suggestedSlots.length === 0) return;

    if (!isRubinOt) {
      const suggested = rtcMultiResult.suggestedSlots.slice(0, 4);
      const padded: RtcPrioritySlot[] = [0, 1, 2, 3].map((idx) => {
        const s = suggested[idx];
        return s
          ? { ...s, slotId: `slot-${idx + 1}`, priority: idx + 1 }
          : {
              slotId: `slot-${idx + 1}`,
              kind: 'spell',
              spellId: 'none',
              minCreatures: 1,
              priority: idx + 1,
            };
      });
      setManualRtcState({
        isRubinOt: false,
        spellSlots: padded,
        runeSlots: [],
      });
      return;
    }

    const bySlotId = new Map(
      rtcMultiResult.suggestedSlots.map((s) => [s.slotId, s]),
    );
    let fallbackPrio = rtcMultiResult.suggestedSlots.length + 1;

    const nextSpells = currentSpellSlots.map((s) => {
      const updated = bySlotId.get(s.slotId);
      return updated ? updated : { ...s, priority: fallbackPrio++ };
    });
    const nextRunes = currentRuneSlots.map((s) => {
      const updated = bySlotId.get(s.slotId);
      return updated ? updated : { ...s, priority: fallbackPrio++ };
    });

    setManualRtcState({
      isRubinOt: true,
      spellSlots: nextSpells,
      runeSlots: nextRunes,
    });
  };

  const getLocalizedTargetType = (type: SpellTargetType): string => {
    if (type === 'Alvo único') return dict.spells.targetTypes.single;
    if (type === 'Área (AoE)') return dict.spells.targetTypes.aoe;
    if (type === 'Wave / Beam') return dict.spells.targetTypes.wave;
    return dict.spells.targetTypes.ue;
  };

  const getScenarioBandLabel = (id: PullScenarioId | 'fixed'): string => {
    if (id === '7plus') return dict.spells.scenarioBands.band7plus;
    if (id === '4to6') return dict.spells.scenarioBands.band4to6;
    if (id === '2to4') return dict.spells.scenarioBands.band2to4;
    if (id === 'single') return dict.spells.scenarioBands.band1;
    return `${stats.aoeTargets} ${
      stats.aoeTargets === 1
        ? dict.common.targetSingular
        : dict.common.targetPlural
    }`;
  };

  const localizedRtcConflictMsgs = useMemo(() => {
    return rtcMultiResult.conflicts.map((c) => {
      const blockedNames = c.blockedSlots
        .map(
          (b) =>
            `${b.spell.incantation} (${b.priority}º · ${b.minCreatures}+)`,
        )
        .join(', ');
      return formatMsg(dict.spells.conflictTwoSecMsg, {
        blocker: c.blockerSpell.incantation,
        prio: c.blockerPriority,
        min: c.blockerMinCreatures,
        blocked: blockedNames,
      });
    });
  }, [rtcMultiResult.conflicts, dict.spells.conflictTwoSecMsg, formatMsg]);

  const localizedFixedConflictMsg = useMemo(() => {
    const conflicts = fixedResult.turns.filter((t) => !t.canCast);
    if (conflicts.length === 0) return null;
    const details = conflicts
      .map((c) =>
        formatMsg(dict.spells.fixedTurnConflictItem, {
          turn: c.turnIndex + 1,
          spell: c.spell.incantation,
          remaining: formatNumber(c.remainingCdSec, 1, locale),
          cd: c.spell.cooldownSec,
        }),
      )
      .join(' ');
    return formatMsg(dict.spells.fixedConflictMsg, { details });
  }, [fixedResult.turns, dict.spells, formatMsg, locale]);

  const activeSimSummary =
    effectiveRotationMode === 'rtc' ? rtcMultiResult : fixedResult;

  const showMagicInput =
    stats.vocation === 'ms' ||
    stats.vocation === 'ed' ||
    stats.vocation === 'rp' ||
    stats.vocation === 'em';
  const showMeleeInputs = stats.vocation === 'ek' || stats.vocation === 'em';
  const showDistanceInputs = stats.vocation === 'rp';

  const renderElementalMatrix = (idPrefix: string, compactMobile = false) => (
    <ElementalMatrixPanel
      idPrefix={idPrefix}
      compactMobile={compactMobile}
      elementSensitivities={stats.elementSensitivities}
      selectedPresetId={selectedPresetId}
      reports={reports}
      userId={userId}
      onSelectDerivedHunt={(preset) => {
        if (preset.id !== appliedRotationHuntId) {
          clearRotationFeedback();
        }
        setSelectedPresetId(preset.id);
        onChangeStats({
          ...stats,
          monsterMitigationPct: preset.weightedMitigationPct,
          elementSensitivities: { ...preset.weightedElements },
        });
      }}
      onSelectStaticPreset={(preset) => {
        clearRotationFeedback();
        setSelectedPresetId(preset.id);
        onChangeStats({
          ...stats,
          aoeTargets: preset.aoeTargets,
          monsterMitigationPct: preset.monsterMitigationPct,
          elementSensitivities: { ...preset.elementSensitivities },
        });
      }}
      onSelectCreature={(creature) => {
        clearRotationFeedback();
        setSelectedPresetId('');
        onChangeStats({
          ...stats,
          monsterMitigationPct: creature.mitigationPct,
          elementSensitivities: { ...creature.elements },
        });
      }}
      onSelectNeutral={() => {
        clearRotationFeedback();
        setSelectedPresetId('');
        updateField('elementSensitivities', {
          ...NEUTRAL_ELEMENT_SENSITIVITIES,
        });
      }}
      onSelectExample={() => {
        clearRotationFeedback();
        setSelectedPresetId('');
        updateField('elementSensitivities', {
          ...EXAMPLE_CREATURE_SENSITIVITIES,
        });
      }}
      onChangeElement={(key, nextVal) => {
        clearRotationFeedback();
        if (selectedPresetId) {
          setSelectedPresetId('');
        }
        updateField('elementSensitivities', {
          ...stats.elementSensitivities,
          [key]: nextVal,
        });
      }}
      onApplyBestHuntRotation={handleApplyBestHuntRotation}
      appliedRotationHuntId={appliedRotationHuntId}
      appliedReceipt={appliedReceipt}
      onUndoBestHuntRotation={undoSnapshot ? handleUndoBestHuntRotation : undefined}
      onFocusSimulator={handleFocusSimulator}
    />
  );

  const renderAttributesFields = (idPrefix: string, isMobile = false) => {
    const inputCls = isMobile
      ? 'w-full min-h-[44px] rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-sm tabular-nums px-3 text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]'
      : 'w-full min-h-[40px] rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-[13px] tabular-nums px-3 text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]';

    const selectCls = isMobile
      ? 'w-full min-h-[44px] rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-[13px] px-3 text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]'
      : 'w-full min-h-[40px] rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-[13px] px-3 text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]';

    return (
      <div className="flex flex-col gap-4">
        {/* Vocation Switcher + Reset */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div
            className="inline-flex flex-wrap items-center p-1 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] gap-0.5"
            role="group"
            aria-label={dict.common.vocation}
          >
            {(['ms', 'ed', 'ek', 'rp', 'em'] as const).map((voc) => (
              <button
                key={voc}
                type="button"
                aria-pressed={stats.vocation === voc}
                aria-label={VOCATION_META[voc].label}
                title={VOCATION_META[voc].label}
                onClick={() => handleVocationChange(voc)}
                className={`inline-flex items-center gap-1.5 ${
                  isMobile ? 'min-h-[36px] px-2.5' : 'min-h-[32px] px-2.5'
                } text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  stats.vocation === voc
                    ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] font-semibold'
                    : 'text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
                }`}
              >
                <span className="relative w-5 h-5 rounded-sm overflow-hidden shrink-0 bg-black/20">
                  <Image
                    src={VOCATION_META[voc].iconSrc}
                    alt=""
                    fill
                    sizes="20px"
                    unoptimized
                    className="object-cover"
                  />
                </span>
                <span className="font-mono font-semibold">{VOCATION_META[voc].short}</span>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setSkillsImportOpen((v) => !v);
                setSkillsAppliedNote(null);
              }}
              aria-expanded={skillsImportOpen}
              className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                skillsImportOpen
                  ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] border-[var(--thl-accent)]'
                  : 'bg-[var(--thl-bg)] hover:bg-[var(--thl-card-high)] border-[var(--thl-border)] text-[var(--thl-text)]'
              }`}
            >
              <ScanLine className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{dict.spells.skillsPrintBtn}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onResetStats();
                setManualRtcState(null);
                setSkillsAppliedNote(null);
              }}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg bg-[var(--thl-bg)] hover:bg-[var(--thl-card-high)] border border-[var(--thl-border)] text-xs font-medium text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{dict.spells.resetBuild}</span>
            </button>
          </div>
        </div>

        {skillsAppliedNote && (
          <p className="text-xs font-medium text-emerald-500">{skillsAppliedNote}</p>
        )}

        {skillsImportOpen && (
          <SkillsPrintImportPanel
            vocation={stats.vocation}
            onClose={() => setSkillsImportOpen(false)}
            onApply={(capture: SkillsCapture) => {
              const { next } = applySkillsToCombatStats(capture, stats);
              onChangeStats(next);
              setSkillsImportOpen(false);
              setSkillsAppliedNote(dict.spells.skillsPrintAppliedToast);
            }}
          />
        )}

        {/* Numeric Inputs Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-[var(--thl-text-muted)] truncate">
              {dict.spells.levelShortLabel}
            </span>
            <NumericInput
              id={`${idPrefix}-level`}
              min={1}
              integerOnly
              fallbackValue={1}
              value={stats.level}
              onValueChange={(nextVal) => updateField('level', nextVal)}
              className={inputCls}
            />
          </label>

          {showMagicInput && (
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-[var(--thl-text-muted)] truncate">
                {dict.spells.mlShortLabel}
              </span>
              <NumericInput
                id={`${idPrefix}-ml`}
                min={0}
                integerOnly
                fallbackValue={0}
                value={stats.magicLevel}
                onValueChange={(nextVal) => updateField('magicLevel', nextVal)}
                className={inputCls}
              />
            </label>
          )}

          {showMeleeInputs && (
            <>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium text-[var(--thl-text-muted)] truncate">
                  {stats.vocation === 'em'
                    ? dict.spells.fistSkillLabel
                    : dict.spells.meleeSkillLabel}
                </span>
                <NumericInput
                  id={`${idPrefix}-melee`}
                  min={10}
                  integerOnly
                  fallbackValue={10}
                  value={stats.meleeSkill}
                  onValueChange={(nextVal) => updateField('meleeSkill', nextVal)}
                  className={inputCls}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium text-[var(--thl-text-muted)] truncate">
                  {dict.spells.weaponAtkLabel}
                </span>
                <NumericInput
                  id={`${idPrefix}-atk`}
                  min={1}
                  integerOnly
                  fallbackValue={1}
                  value={stats.weaponAttack}
                  onValueChange={(nextVal) => updateField('weaponAttack', nextVal)}
                  className={inputCls}
                />
              </label>
            </>
          )}

          {showDistanceInputs && (
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-[var(--thl-text-muted)] truncate">
                {dict.spells.distanceSkillLabel}
              </span>
              <NumericInput
                id={`${idPrefix}-dist`}
                min={10}
                integerOnly
                fallbackValue={10}
                value={stats.distanceSkill}
                onValueChange={(nextVal) => updateField('distanceSkill', nextVal)}
                className={inputCls}
              />
            </label>
          )}

          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-[var(--thl-text-muted)] truncate">
              {dict.spells.critChanceLabel}
            </span>
            <NumericInput
              id={`${idPrefix}-crit`}
              min={0}
              max={100}
              step={0.5}
              fallbackValue={0}
              value={stats.critChancePct}
              onValueChange={(nextVal) => updateField('critChancePct', nextVal)}
              className={inputCls}
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-[var(--thl-text-muted)] truncate">
              {dict.spells.aoeTargetsLabel}
            </span>
            <NumericInput
              id={`${idPrefix}-targets`}
              min={1}
              max={20}
              integerOnly
              fallbackValue={1}
              value={stats.aoeTargets}
              onValueChange={(nextVal) => updateField('aoeTargets', nextVal)}
              className={inputCls}
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-[var(--thl-text-muted)] truncate">
              {dict.spells.wheelLabel}
            </span>
            <NumericInput
              id={`${idPrefix}-wheel`}
              min={0}
              max={500}
              step={0.5}
              fallbackValue={0}
              value={stats.wheelBonusPct}
              onValueChange={(nextVal) => updateField('wheelBonusPct', nextVal)}
              className={inputCls}
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-[var(--thl-text-muted)] truncate">
              {dict.spells.mitigationLabel}
            </span>
            <NumericInput
              id={`${idPrefix}-mit`}
              min={0}
              max={80}
              step={0.1}
              fallbackValue={0}
              value={stats.monsterMitigationPct}
              onValueChange={(nextVal) => {
                if (selectedPresetId) {
                  setSelectedPresetId('');
                }
                updateField('monsterMitigationPct', nextVal);
              }}
              className={inputCls}
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-[var(--thl-text-muted)] truncate">
              {dict.spells.critExtraLabel}
            </span>
            <NumericInput
              id={`${idPrefix}-crit-extra`}
              min={0}
              step={0.5}
              fallbackValue={0}
              value={stats.critExtraDmgPct}
              onValueChange={(nextVal) => updateField('critExtraDmgPct', nextVal)}
              className={inputCls}
            />
          </label>
        </div>

        {/* Server Scale + Base Potion + Target Distribution Toggle */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <label className="flex flex-col gap-1 sm:col-span-3">
            <span className="text-xs font-medium text-[var(--thl-text-muted)] truncate">
              {dict.spells.serverScaleLabel}
            </span>
            <NumericInput
              id={`${idPrefix}-srv`}
              min={10}
              integerOnly
              fallbackValue={100}
              value={stats.serverMultiplierPct}
              onValueChange={(nextVal) =>
                updateField('serverMultiplierPct', nextVal)
              }
              className={inputCls}
            />
          </label>

          <label className="flex flex-col gap-1 sm:col-span-5 min-w-0">
            <span className="text-xs font-medium text-[var(--thl-text-muted)] truncate">
              {formatMsg(dict.spells.refPotionLabel, {
                cost: formatUnitCost(costPerManaGp, locale),
              })}
            </span>
            <select
              id={`${idPrefix}-ref-potion`}
              value={activeManaPotion?.id ?? ''}
              onChange={(e) =>
                updateField('referenceManaPotionId', e.target.value)
              }
              className={selectCls}
            >
              {manaPotions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({formatNumber(p.priceGp, 0, locale)}{' '}
                  {dict.spells.gpUnit})
                </option>
              ))}
            </select>
          </label>

          <div className="flex flex-col gap-1 sm:col-span-4">
            <span className="text-xs font-medium text-[var(--thl-text-muted)] truncate">
              {dict.spells.targetModeLabel}
            </span>
            <div
              className={`grid grid-cols-2 gap-1 p-1 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] ${
                isMobile ? 'min-h-[44px]' : 'min-h-[40px]'
              }`}
              role="group"
              aria-label={dict.spells.targetModeLabel}
            >
              <button
                type="button"
                aria-pressed={pullScenarioMode === 'fixed'}
                onClick={() => updatePullScenarioMode('fixed')}
                className={`px-2 rounded text-[11px] font-medium transition-colors whitespace-nowrap truncate cursor-pointer ${
                  pullScenarioMode === 'fixed'
                    ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] font-semibold'
                    : 'text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
                }`}
              >
                {dict.spells.targetModeFixed}
              </button>
              <button
                type="button"
                aria-pressed={pullScenarioMode === 'scenarios'}
                onClick={() => updatePullScenarioMode('scenarios')}
                className={`px-2 rounded text-[11px] font-medium transition-colors whitespace-nowrap truncate cursor-pointer ${
                  pullScenarioMode === 'scenarios'
                    ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] font-semibold'
                    : 'text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
                }`}
              >
                {dict.spells.targetModeScenarios}
              </button>
            </div>
          </div>
        </div>

        {/* EK / EM Weapon Elemental Conversion */}
        {(stats.vocation === 'ek' || stats.vocation === 'em') && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-[var(--thl-border)]">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-[var(--thl-text-muted)]">
                {dict.spells.ekWeaponModeLabel}
              </span>
              <select
                id={`${idPrefix}-ek-mode`}
                value={stats.knightWeaponMode}
                onChange={(e) =>
                  updateField(
                    'knightWeaponMode',
                    e.target.value as KnightWeaponMode,
                  )
                }
                className={selectCls}
              >
                <option value="physical">{dict.spells.ekModePhysical}</option>
                <option value="elemental-100">
                  {dict.spells.ekModeElemental100}
                </option>
                <option value="imbuement-50">
                  {dict.spells.ekModeImbuement50}
                </option>
              </select>
            </label>

            {stats.knightWeaponMode !== 'physical' && (
              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium text-[var(--thl-text-muted)]">
                  {dict.spells.ekWeaponElementLabel}
                </span>
                <select
                  id={`${idPrefix}-ek-elem`}
                  value={stats.knightWeaponElement}
                  onChange={(e) =>
                    updateField(
                      'knightWeaponElement',
                      e.target.value as ElementalWeaponType,
                    )
                  }
                  className={selectCls}
                >
                  <option value="Ice">Ice</option>
                  <option value="Fire">Fire</option>
                  <option value="Energy">Energy</option>
                  <option value="Earth">Earth</option>
                  <option value="Death">Death</option>
                </select>
              </label>
            )}
          </div>
        )}

        {/* Pull Distribution Scenarios (%) — Expanded only when Scenarios mode is active */}
        {pullScenarioMode === 'scenarios' && (
          <div className="pt-3 border-t border-[var(--thl-border)] flex flex-col gap-2.5">
            <div className="min-w-0">
              <span className="text-xs font-medium text-[var(--thl-text-muted)]">
                {dict.spells.scenariosTitle}
              </span>
              <span className="hidden sm:inline text-[11px] text-[var(--thl-text-muted)] ml-2">
                · {dict.spells.scenariosHint}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => applyPullScenarioPreset('mixed')}
                    className="px-2.5 py-1 rounded-md bg-[var(--thl-bg)] hover:bg-[var(--thl-card-high)] border border-[var(--thl-border)] text-[11px] font-medium text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {dict.spells.scenariosPresetMixed}
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPullScenarioPreset('fullbox')}
                    className="px-2.5 py-1 rounded-md bg-[var(--thl-bg)] hover:bg-[var(--thl-card-high)] border border-[var(--thl-border)] text-[11px] font-medium text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {dict.spells.scenariosPresetFullBox}
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPullScenarioPreset('single')}
                    className="px-2.5 py-1 rounded-md bg-[var(--thl-bg)] hover:bg-[var(--thl-card-high)] border border-[var(--thl-border)] text-[11px] font-medium text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {dict.spells.scenariosPresetSingle}
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={`font-mono tabular-nums text-xs font-semibold ${
                      scenariosTotalPct === 100
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {formatMsg(dict.spells.scenariosTotalLabel, {
                      total: scenariosTotalPct,
                    })}
                  </span>
                  {scenariosTotalPct !== 100 && (
                    <button
                      type="button"
                      onClick={normalizeScenariosTo100}
                      className="px-2 py-1 rounded-md bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-[11px] font-semibold whitespace-nowrap cursor-pointer"
                    >
                      {dict.spells.scenariosNormalizeBtn}
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                {normalizedPullScenarios.map((band) => {
                  const bandLabel = getScenarioBandLabel(band.id);
                  return (
                    <div
                      key={band.id}
                      className="px-2.5 py-2 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] flex flex-col gap-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-[var(--thl-text)] truncate">
                          {bandLabel}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <NumericInput
                            id={`${idPrefix}-band-pct-${band.id}`}
                            aria-label={`${bandLabel} %`}
                            min={0}
                            max={100}
                            integerOnly
                            fallbackValue={0}
                            value={band.weightPct}
                            onValueChange={(nextVal) =>
                              updatePullScenarioBand(band.id, {
                                weightPct: nextVal,
                              })
                            }
                            className="w-12 h-7 px-1.5 text-right rounded bg-[var(--thl-card)] border border-[var(--thl-border)] font-mono tabular-nums text-xs font-semibold text-[var(--thl-accent)] focus:outline-none focus:border-[var(--thl-accent)]"
                          />
                          <span className="text-[11px] font-mono text-[var(--thl-text-muted)]">
                            %
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-1 text-[11px] text-[var(--thl-text-muted)]">
                        <span>{dict.spells.scenarioTargetsUnit}:</span>
                        <NumericInput
                          id={`${idPrefix}-band-targets-${band.id}`}
                          aria-label={formatMsg(
                            dict.spells.scenarioTargetsAria,
                            { band: bandLabel },
                          )}
                          min={1}
                          max={20}
                          integerOnly
                          fallbackValue={1}
                          disabled={band.id === 'single'}
                          value={band.targetCount}
                          onValueChange={(nextVal) =>
                            updatePullScenarioBand(band.id, {
                              targetCount: nextVal,
                            })
                          }
                          className="w-11 h-6 px-1 text-right rounded bg-[var(--thl-card)] border border-[var(--thl-border)] font-mono tabular-nums text-[11px] text-[var(--thl-text)] disabled:opacity-60 focus:outline-none focus:border-[var(--thl-accent)]"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
        )}
      </div>
    );
  };

  const renderRtcPanel = (idPrefix: string, isMobile = false) => {
    const selectRowCls = isMobile ? 'min-h-[42px]' : 'min-h-[36px]';
    const turnCount =
      effectiveRotationMode === 'rtc'
        ? rtcMultiResult.timeline.length
        : fixedResult.turns.length;

    return (
      <div className="flex flex-col gap-3.5 h-full">
        {/* Header — single clear title (no duplicated RTC Caster 0ms heading) */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="font-display text-base font-semibold text-[var(--thl-text)] leading-tight">
                {dict.spells.fixedTitle}
              </h2>
              {simulatorHighlighted && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--thl-accent)]/15 border border-[var(--thl-accent)]/40 text-[10px] font-semibold text-[var(--thl-accent)] animate-pulse">
                  {dict.spells.matrixSimUpdatedBadge}
                </span>
              )}
            </div>
            <p className="text-xs text-[var(--thl-text-muted)] mt-0.5 truncate">
              {effectiveRotationMode === 'rtc'
                ? dict.spells.rtcSubtitleRubinot
                : dict.spells.fixedSubtitle}
            </p>
          </div>
          {isManualMode ? (
            <button
              type="button"
              onClick={() => setManualRtcState(null)}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--thl-accent)] hover:underline cursor-pointer whitespace-nowrap shrink-0 mt-0.5"
            >
              <Sparkles className="w-3 h-3" aria-hidden="true" />
              <span>{dict.spells.applyBestDps}</span>
            </button>
          ) : (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400 whitespace-nowrap shrink-0 mt-0.5">
              <Sparkles className="w-3 h-3" aria-hidden="true" />
              <span>{dict.spells.autoBestDps}</span>
            </span>
          )}
        </div>

        {/* Mode Switch (RTC Caster visible only when RubinOT is selected) */}
        {isRubinOt && (
          <div
            className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] w-full"
            role="group"
            aria-label={dict.spells.rtcTitle}
          >
            <button
              type="button"
              aria-pressed={effectiveRotationMode === 'rtc'}
              onClick={() => setRotationMode('rtc')}
              className={`min-h-[32px] px-2.5 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                effectiveRotationMode === 'rtc'
                  ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] font-semibold'
                  : 'text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
              }`}
            >
              {dict.spells.modeRtc}
            </button>
            <button
              type="button"
              aria-pressed={effectiveRotationMode === 'fixed'}
              onClick={() => setRotationMode('fixed')}
              className={`min-h-[32px] px-2.5 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                effectiveRotationMode === 'fixed'
                  ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] font-semibold'
                  : 'text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
              }`}
            >
              {dict.spells.modeFixed}
            </button>
          </div>
        )}

        {/* Prominent KPI Summary Box (top of simulator card) */}
        <div className="rounded-xl bg-[var(--thl-bg)] border border-[var(--thl-border)] px-3.5 py-3 tabular-nums">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-medium text-[var(--thl-text-muted)]">
              {dict.spells.kpiRealDpsShort}
            </span>
            <span className="font-mono text-[26px] leading-none font-semibold text-[var(--thl-accent)]">
              {formatNumber(activeSimSummary.dpsAoe, 0, locale)}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-2.5 mt-2.5 border-t border-[var(--thl-border)] text-xs">
            <div
              className="flex flex-col gap-0.5 min-w-0"
              title={`${formatNumber(activeSimSummary.totalGpPerHour, 0, locale)} ${dict.spells.gpUnit}/h`}
            >
              <span className="text-[11px] text-[var(--thl-text-muted)] truncate">
                {dict.spells.kpiCostPerHourShort}
              </span>
              <span className="font-mono font-semibold text-[var(--thl-text)] truncate">
                {formatGpCompact(activeSimSummary.totalGpPerHour, locale)}
              </span>
            </div>
            <div
              className="flex flex-col gap-0.5 min-w-0"
              title={`${formatNumber(activeSimSummary.manaGpPerHour, 0, locale)} ${dict.spells.gpUnit}/h (${formatNumber(activeSimSummary.manaPerHour, 0, locale)} mana/h)`}
            >
              <span className="text-[11px] text-[var(--thl-text-muted)] truncate">
                {dict.spells.kpiManaPerHourShort}
              </span>
              <span className="font-mono font-semibold text-[var(--thl-text)] truncate">
                {formatGpCompact(activeSimSummary.manaGpPerHour, locale)}
              </span>
            </div>
            <div
              className="flex flex-col gap-0.5 min-w-0"
              title={`${formatNumber(activeSimSummary.runeGpPerHour, 0, locale)} ${dict.spells.gpUnit}/h`}
            >
              <span className="text-[11px] text-[var(--thl-text-muted)] truncate">
                {dict.spells.kpiRunesPerHourShort}
              </span>
              <span className="font-mono font-semibold text-[var(--thl-text)] truncate">
                {formatGpCompact(activeSimSummary.runeGpPerHour, locale)}
              </span>
            </div>
          </div>
        </div>

        {/* Slots Configuration: RubinOT (5 Spells + 2 AoE Runes) vs Global/Custom (4 Slots) */}
        {isRubinOt ? (
          <div className="flex flex-col gap-3">
            {/* 5 Spell Slots */}
            <div className="flex flex-col gap-1.5">
              <div className="grid grid-cols-[minmax(0,1fr)_64px_54px] gap-1.5 px-0.5 text-[11px] font-medium text-[var(--thl-text-muted)]">
                <span>{dict.spells.rtcSpellsSection}</span>
                <span className="text-center">
                  {dict.spells.colCreaturesHeader}
                </span>
                <span className="text-center">
                  {dict.spells.colPriorityHeader}
                </span>
              </div>

              {currentSpellSlots.map((slot, idx) => (
                <div
                  key={slot.slotId}
                  className="grid grid-cols-[minmax(0,1fr)_64px_54px] gap-1.5 items-center"
                >
                  <select
                    id={`${idPrefix}-spell-${idx}`}
                    aria-label={`${dict.spells.rtcSpellsSection} ${idx + 1}`}
                    value={slot.spellId}
                    onChange={(e) =>
                      updateSpellSlot(idx, { spellId: e.target.value })
                    }
                    className={`w-full min-w-0 ${selectRowCls} rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs px-2 text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]`}
                  >
                    <option value="none">{dict.spells.slotOptionalEmpty}</option>
                    {vocationNonRuneSpells.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.incantation} ({s.cooldownSec}s)
                      </option>
                    ))}
                  </select>

                  <select
                    id={`${idPrefix}-spell-min-${idx}`}
                    aria-label={`${dict.spells.colCreaturesHeader} ${idx + 1}`}
                    value={slot.minCreatures}
                    disabled={slot.spellId === 'none'}
                    onChange={(e) =>
                      updateSpellSlot(idx, {
                        minCreatures: Number(e.target.value) || 1,
                      })
                    }
                    className={`w-full ${selectRowCls} rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono tabular-nums text-xs px-1.5 text-[var(--thl-text)] disabled:opacity-40 focus:outline-none focus:border-[var(--thl-accent)]`}
                  >
                    {CREATURE_THRESHOLD_OPTIONS.map((n) => (
                      <option key={n} value={n}>
                        {formatMsg(dict.spells.creaturesOption, { count: n })}
                      </option>
                    ))}
                  </select>

                  <select
                    id={`${idPrefix}-spell-prio-${idx}`}
                    aria-label={`${dict.spells.colPriorityHeader} ${idx + 1}`}
                    value={slot.priority}
                    disabled={slot.spellId === 'none'}
                    onChange={(e) =>
                      updateSpellSlot(idx, {
                        priority: Number(e.target.value) || 1,
                      })
                    }
                    className={`w-full ${selectRowCls} rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono tabular-nums text-xs px-1.5 text-[var(--thl-accent)] font-semibold disabled:opacity-40 focus:outline-none focus:border-[var(--thl-accent)]`}
                  >
                    {[1, 2, 3, 4, 5, 6, 7].map((p) => (
                      <option key={p} value={p}>
                        {p}º
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>

            {/* 2 AoE Rune Slots */}
            <div className="pt-2.5 border-t border-[var(--thl-border)] flex flex-col gap-1.5">
              <div className="grid grid-cols-[minmax(0,1fr)_64px_54px] gap-1.5 px-0.5 text-[11px] font-medium text-[var(--thl-text-muted)]">
                <span>{dict.spells.rtcRunesSection}</span>
                <span className="text-center">
                  {dict.spells.colCreaturesHeader}
                </span>
                <span className="text-center">
                  {dict.spells.colPriorityHeader}
                </span>
              </div>

              {vocationAoeRunes.length === 0 ? (
                <p className="text-xs text-[var(--thl-text-muted)] py-1">
                  {dict.spells.rtcNoAoeRunes}
                </p>
              ) : (
                currentRuneSlots.map((slot, idx) => (
                  <div
                    key={slot.slotId}
                    className="grid grid-cols-[minmax(0,1fr)_64px_54px] gap-1.5 items-center"
                  >
                    <select
                      id={`${idPrefix}-rune-${idx}`}
                      aria-label={`${dict.spells.rtcRunesSection} ${idx + 1}`}
                      value={slot.spellId}
                      onChange={(e) =>
                        updateRuneSlot(idx, { spellId: e.target.value })
                      }
                      className={`w-full min-w-0 ${selectRowCls} rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs px-2 text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]`}
                    >
                      <option value="none">
                        {dict.spells.slotOptionalEmpty}
                      </option>
                      {vocationAoeRunes.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.incantation} ({s.cooldownSec}s)
                        </option>
                      ))}
                    </select>

                    <select
                      id={`${idPrefix}-rune-min-${idx}`}
                      aria-label={`${dict.spells.colCreaturesHeader} Runa ${idx + 1}`}
                      value={slot.minCreatures}
                      disabled={slot.spellId === 'none'}
                      onChange={(e) =>
                        updateRuneSlot(idx, {
                          minCreatures: Number(e.target.value) || 2,
                        })
                      }
                      className={`w-full ${selectRowCls} rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono tabular-nums text-xs px-1.5 text-[var(--thl-text)] disabled:opacity-40 focus:outline-none focus:border-[var(--thl-accent)]`}
                    >
                      {CREATURE_THRESHOLD_OPTIONS.map((n) => (
                        <option key={n} value={n}>
                          {formatMsg(dict.spells.creaturesOption, { count: n })}
                        </option>
                      ))}
                    </select>

                    <select
                      id={`${idPrefix}-rune-prio-${idx}`}
                      aria-label={`${dict.spells.colPriorityHeader} Runa ${idx + 1}`}
                      value={slot.priority}
                      disabled={slot.spellId === 'none'}
                      onChange={(e) =>
                        updateRuneSlot(idx, {
                          priority: Number(e.target.value) || 1,
                        })
                      }
                      className={`w-full ${selectRowCls} rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono tabular-nums text-xs px-1.5 text-[var(--thl-accent)] font-semibold disabled:opacity-40 focus:outline-none focus:border-[var(--thl-accent)]`}
                    >
                      {[1, 2, 3, 4, 5, 6, 7].map((p) => (
                        <option key={p} value={p}>
                          {p}º
                        </option>
                      ))}
                    </select>
                  </div>
                ))
              )}
            </div>

            {effectiveRotationMode === 'rtc' &&
              rtcMultiResult.hasDuplicatePriorities && (
                <p className="text-[11px] text-[var(--thl-text-muted)]">
                  {dict.spells.duplicatePriorityNotice}
                </p>
              )}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {currentSpellSlots.map((slot, idx) => {
              const isOptional = idx > 0;
              const upDisabled =
                idx === 0 || (idx === 1 && slot.spellId === 'none');
              const downDisabled =
                idx === currentSpellSlots.length - 1 ||
                (idx === 0 && currentSpellSlots[1]?.spellId === 'none');

              return (
                <div
                  key={slot.slotId}
                  className="flex items-center justify-between gap-1.5"
                >
                  <span
                    className={`font-mono text-xs tabular-nums w-5 shrink-0 ${
                      idx === 0
                        ? 'text-[var(--thl-accent)] font-semibold'
                        : 'text-[var(--thl-text-muted)]'
                    }`}
                  >
                    {idx + 1}º
                  </span>
                  <select
                    id={`${idPrefix}-slot-${idx}`}
                    aria-label={`${idx + 1}º`}
                    value={
                      slot.spellId && (isOptional || slot.spellId !== 'none')
                        ? slot.spellId
                        : vocationSpells[0]?.id ?? ''
                    }
                    onChange={(e) =>
                      updateSpellSlot(idx, { spellId: e.target.value })
                    }
                    className={`flex-1 min-w-0 ${
                      isMobile ? 'min-h-[44px]' : 'min-h-[38px]'
                    } rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs px-2 text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]`}
                  >
                    {isOptional && (
                      <option value="none">
                        {dict.spells.slotOptionalEmpty}
                      </option>
                    )}
                    {vocationSpells.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.incantation} ({s.cooldownSec}s CD)
                      </option>
                    ))}
                  </select>
                  <div className="flex items-center shrink-0">
                    <button
                      type="button"
                      disabled={upDisabled}
                      onClick={() => moveUnifiedSlot(idx, -1)}
                      aria-label={formatMsg(dict.spells.moveSlotUp, {
                        index: idx + 1,
                      })}
                      className="p-1 rounded text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] disabled:opacity-30 cursor-pointer disabled:cursor-default"
                    >
                      <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={downDisabled}
                      onClick={() => moveUnifiedSlot(idx, 1)}
                      aria-label={formatMsg(dict.spells.moveSlotDown, {
                        index: idx + 1,
                      })}
                      className="p-1 rounded text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] disabled:opacity-30 cursor-pointer disabled:cursor-default"
                    >
                      <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Fixed Mode Human Delay */}
        {effectiveRotationMode === 'fixed' && (
          <div className="flex flex-col gap-2 pt-2 border-t border-[var(--thl-border)]">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <label
                  htmlFor={`${idPrefix}-human-delay`}
                  className="block text-xs font-medium text-[var(--thl-text-muted)]"
                >
                  {dict.spells.humanDelayLabel}
                </label>
                <span className="block text-[11px] text-[var(--thl-text-muted)]">
                  {isRubinOt
                    ? dict.spells.humanDelayHint
                    : dict.spells.humanDelayHintFixed}
                </span>
              </div>
              <NumericInput
                id={`${idPrefix}-human-delay`}
                min={0}
                max={2}
                step={0.1}
                fallbackValue={0}
                value={humanDelaySec}
                onValueChange={(nextVal) => setHumanDelaySec(nextVal)}
                className="w-16 h-9 px-2 text-right rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono tabular-nums text-xs text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)] shrink-0"
              />
            </div>
            {isRubinOt && (
              <p className="text-[11px] text-[var(--thl-text-muted)]">
                {dict.spells.fixedModeConditionNote}
              </p>
            )}
          </div>
        )}

        {/* Non-blocking 2s Priority Conflict Alert */}
        {effectiveRotationMode === 'rtc' &&
          localizedRtcConflictMsgs.length > 0 && (
            <div className="p-3 rounded-lg bg-[var(--thl-bg)] border border-amber-500/60 text-xs flex flex-col gap-2">
              {localizedRtcConflictMsgs.map((msg, i) => (
                <div key={i} className="flex items-start gap-2">
                  <AlertTriangle
                    className="w-4 h-4 text-amber-500 dark:text-amber-400 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span className="text-[var(--thl-text)] leading-relaxed">
                    {msg}
                  </span>
                </div>
              ))}
              <button
                type="button"
                onClick={applySuggestedRtcOrder}
                className="self-start px-3 py-1.5 rounded-md bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                {dict.spells.autoFixOrder}
              </button>
            </div>
          )}

        {effectiveRotationMode === 'fixed' && localizedFixedConflictMsg && (
          <div className="p-3 rounded-lg bg-[var(--thl-bg)] border border-rose-500/60 text-xs flex items-start gap-2">
            <AlertTriangle
              className="w-4 h-4 text-rose-500 dark:text-rose-400 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span className="text-[var(--thl-text)] leading-relaxed">
              {localizedFixedConflictMsg}
            </span>
          </div>
        )}

        {/* Editable Rune Prices — compact 4-column bar */}
        {stats.vocation !== 'ek' && (
          <div className="pt-3 border-t border-[var(--thl-border)] flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-[var(--thl-text-muted)]">
                {dict.spells.runePricesTitle}
              </span>
              <button
                type="button"
                onClick={() =>
                  updateField('runePrices', { ...DEFAULT_RUNE_PRICES })
                }
                className="text-[11px] font-medium text-[var(--thl-text-muted)] hover:text-[var(--thl-accent)] transition-colors cursor-pointer whitespace-nowrap"
              >
                {dict.spells.runePricesReset}
              </button>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  { key: 'avalanche', label: 'Ava' },
                  { key: 'gfb', label: 'GFB' },
                  { key: 'stoneShower', label: 'Stone' },
                  { key: 'sd', label: 'SD' },
                ] as { key: RunePriceKey; label: string }[]
              ).map(({ key, label }) => (
                <label
                  key={key}
                  className="flex flex-col gap-0.5 px-2 py-1.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-[10px]"
                >
                  <span className="text-[var(--thl-text-muted)] truncate">{label}</span>
                  <NumericInput
                    id={`${idPrefix}-rune-${key}`}
                    min={0}
                    integerOnly
                    fallbackValue={0}
                    value={stats.runePrices[key]}
                    onValueChange={(nextVal) =>
                      updateField('runePrices', {
                        ...stats.runePrices,
                        [key]: nextVal,
                      })
                    }
                    className="w-full text-left bg-transparent border-0 p-0 font-mono text-xs font-semibold tabular-nums text-[var(--thl-text)] focus:outline-none"
                  />
                </label>
              ))}
            </div>
          </div>
        )}

        {/* Collapsible Turn Breakdown & Timeline */}
        <details className="group pt-2.5 mt-auto border-t border-[var(--thl-border)]">
          <summary className="flex items-center justify-between gap-2 cursor-pointer list-none text-xs font-medium text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] py-1">
            <span className="truncate">{dict.spells.detailsSummary}</span>
            <span className="inline-flex items-center gap-1.5 shrink-0">
              <span className="font-mono tabular-nums text-[11px] text-[var(--thl-accent)]">
                {formatMsg(dict.spells.turnCountLabel, { count: turnCount })}
              </span>
              <ChevronDown
                className="w-4 h-4 transition-transform duration-150 group-open:rotate-180"
                aria-hidden="true"
              />
            </span>
          </summary>

          {effectiveRotationMode === 'rtc' ? (
            <div className="mt-2.5 flex flex-col gap-3">
              {/* 1-Hour Share */}
              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] font-medium text-[var(--thl-text-muted)]">
                  {dict.spells.breakdownTitle}
                </span>
                <div className="divide-y divide-[var(--thl-border)] rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] px-3">
                  {rtcMultiResult.slotBreakdown.map((item) => {
                    let subLabel = formatMsg(dict.spells.castsPerHourLabel, {
                      casts: formatNumber(item.castsPerHour, 0, locale),
                    });
                    if (item.isStarved) {
                      if (item.neverReachedReason === 'blocked-2s') {
                        subLabel = formatMsg(dict.spells.blockedByLabel, {
                          spell:
                            item.blockedBySpell ?? dict.spells.superiorPriority,
                        });
                      } else if (
                        item.neverReachedReason === 'no-matching-scenario'
                      ) {
                        subLabel = formatMsg(
                          dict.spells.noMatchingScenarioLabel,
                          { min: item.minCreatures },
                        );
                      } else if (
                        item.neverReachedReason === 'fallback-lower-targets'
                      ) {
                        subLabel = formatMsg(
                          dict.spells.fallbackLowerTargetsLabel,
                          { max: item.fallbackMaxCreatures ?? 2 },
                        );
                      } else {
                        subLabel = dict.spells.queueSaturatedLabel;
                      }
                    }

                    const isFallbackInactive =
                      item.isStarved &&
                      item.neverReachedReason === 'fallback-lower-targets';

                    return (
                      <div
                        key={item.slotId}
                        className="py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-[var(--thl-text)] truncate">
                            {item.priority}º {item.spell.incantation}{' '}
                            <span className="font-mono text-[11px] text-[var(--thl-text-muted)]">
                              ({item.minCreatures}+)
                            </span>
                          </p>
                          <p className="text-[11px] text-[var(--thl-text-muted)] font-mono tabular-nums truncate">
                            {subLabel}
                          </p>
                        </div>
                        <span
                          className={`font-mono tabular-nums font-semibold shrink-0 ${
                            isFallbackInactive
                              ? 'text-[var(--thl-text-muted)]'
                              : item.isStarved
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {formatNumber(item.damageSharePct, 1, locale)}%
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Scenario Breakdown when using weighted scenarios */}
              {rtcMultiResult.scenarioBreakdown.length > 1 && (
                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-medium text-[var(--thl-text-muted)]">
                    {dict.spells.scenarioBreakdownTitle}
                  </span>
                  <div className="divide-y divide-[var(--thl-border)] rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] px-3">
                    {rtcMultiResult.scenarioBreakdown.map((sc) => (
                      <div
                        key={sc.id}
                        className="py-1.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-[var(--thl-text)] truncate">
                            {getScenarioBandLabel(sc.id)} ·{' '}
                            <span className="font-mono text-[11px] text-[var(--thl-accent)]">
                              {formatNumber(sc.normalizedWeight * 100, 0, locale)}%
                            </span>
                          </p>
                          {sc.topSpellIncantation && (
                            <p className="text-[11px] text-[var(--thl-text-muted)] truncate">
                              {sc.topSpellIncantation}
                            </p>
                          )}
                        </div>
                        <span className="font-mono tabular-nums text-[var(--thl-text)] shrink-0">
                          {formatNumber(sc.dpsAoe, 0, locale)}{' '}
                          {dict.spells.dpsUnit}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Opening Turns */}
              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] font-medium text-[var(--thl-text-muted)]">
                  {dict.spells.timelineTitle}
                </span>
                <div className="divide-y divide-[var(--thl-border)] rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] px-3">
                  {rtcMultiResult.timeline.slice(0, 6).map((ev, i) => (
                    <div
                      key={`${ev.timeSec}-${i}`}
                      className="py-1.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono tabular-nums text-[var(--thl-accent)] w-6 shrink-0">
                          {ev.timeSec}s
                        </span>
                        <span
                          className={`truncate ${
                            ev.isIdle
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-[var(--thl-text)]'
                          }`}
                        >
                          {ev.isIdle
                            ? dict.spells.waitingCooldown
                            : ev.incantation}
                        </span>
                      </div>
                      <span className="font-mono tabular-nums text-[var(--thl-text-muted)] shrink-0">
                        {ev.isIdle
                          ? '—'
                          : `${formatNumber(ev.damageAoe, 0, locale)} ${dict.spells.dmgUnit}`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="mt-2.5 flex flex-col gap-2">
              {fixedResult.turns.map((turn) => (
                <div
                  key={turn.turnIndex}
                  className={`rounded-lg border px-3 py-2 text-xs ${
                    turn.canCast
                      ? 'bg-[var(--thl-bg)] border-[var(--thl-border)]'
                      : 'bg-rose-500/10 border-rose-500/50'
                  }`}
                >
                  <div className="flex items-center justify-between font-mono tabular-nums text-[11px] text-[var(--thl-text-muted)]">
                    <span>
                      {formatMsg(dict.spells.turnLabel, {
                        turn: turn.turnIndex + 1,
                      })}
                    </span>
                    <span>{formatNumber(turn.timeSec, 1, locale)}s</span>
                  </div>
                  <p className="font-medium text-[var(--thl-text)] truncate mt-0.5">
                    {turn.spell.incantation}
                  </p>
                  <p
                    className={`font-mono tabular-nums text-[11px] mt-0.5 ${
                      turn.canCast
                        ? 'text-[var(--thl-accent)]'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {turn.canCast
                      ? `${formatNumber(turn.damageAoe, 0, locale)} ${dict.spells.dmgUnit} · CD ${turn.spell.cooldownSec}s`
                      : formatMsg(dict.spells.blockedRemainingLabel, {
                          remaining: formatNumber(
                            turn.remainingCdSec,
                            1,
                            locale,
                          ),
                        })}
                  </p>
                </div>
              ))}
            </div>
          )}
        </details>
      </div>
    );
  };

  const renderSortSelect = (id: string) => (
    <div className="flex items-center gap-2 shrink-0">
      <ArrowUpDown
        className="w-3.5 h-3.5 text-[var(--thl-text-muted)]"
        aria-hidden="true"
      />
      <select
        id={id}
        value={sortBy}
        onChange={(e) => setSortBy(e.target.value as SpellSortKey)}
        aria-label={dict.spells.sortAria}
        className="h-9 px-2.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
      >
        <option value="dps-desc">{dict.spells.sortDps}</option>
        <option value="avg-desc">{dict.spells.sortAvg}</option>
        <option value="eff-desc">{dict.spells.sortEff}</option>
        <option value="level-asc">{dict.spells.sortLevel}</option>
      </select>
    </div>
  );

  const renderSourceAnchor = (sourceUrl?: string) => {
    if (sourceUrl) {
      return (
        <a
          href={sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          title={dict.spells.sourceLinkTitle}
          className="inline-flex items-center gap-0.5 text-[var(--thl-accent)] underline hover:opacity-80 whitespace-nowrap"
        >
          <span>{dict.spells.sourceLinkLabel}</span>
          <ExternalLink className="w-3 h-3" aria-hidden="true" />
        </a>
      );
    }
    if (onOpenSources) {
      return (
        <button
          type="button"
          onClick={onOpenSources}
          className="inline-flex items-center gap-0.5 text-[var(--thl-accent)] underline hover:opacity-80 cursor-pointer whitespace-nowrap"
        >
          <span>{dict.spells.sourceLinkLabel}</span>
        </button>
      );
    }
    return <span>—</span>;
  };

  const buildCombatSimPayload = (): CombatSimPayload => ({
    rotationMode: effectiveRotationMode,
    humanDelaySec,
    aoeTargets: stats.aoeTargets,
    monsterMitigationPct: stats.monsterMitigationPct,
    creaturePresetId: selectedPresetId,
    elementSensitivities: stats.elementSensitivities,
    rotationIds: activeOrderedIds.slice(0, 10),
    runePrices: stats.runePrices,
    dpsAoe: Math.round(activeSimSummary.dpsAoe),
    totalGpPerHour: Math.round(activeSimSummary.totalGpPerHour),
    manaGpPerHour: Math.round(activeSimSummary.manaGpPerHour),
    runeGpPerHour: Math.round(activeSimSummary.runeGpPerHour),
    characterSnapshot: extractCombatCharacterSnapshot(stats),
    pullScenarioMode,
    pullScenarios: normalizedPullScenarios,
    rtcSlots: combinedSlots.slice(0, 10),
  });

  const handleSaveNewSim = async (title: string) => {
    const payload = buildCombatSimPayload();
    const summaryMetric = `${formatNumber(payload.dpsAoe, 0, locale)} DPS · ${formatGpCompact(payload.totalGpPerHour, locale)}/h`;
    const saved = await onSaveSimulation('combat', title, summaryMetric, payload);
    if (saved) setSelectedSimId(saved.simId);
  };

  const handleOverwriteSim = async (sim: SavedSimulation, title: string) => {
    const payload = buildCombatSimPayload();
    const summaryMetric = `${formatNumber(payload.dpsAoe, 0, locale)} DPS · ${formatGpCompact(payload.totalGpPerHour, locale)}/h`;
    const saved = await onSaveSimulation(
      'combat',
      title,
      summaryMetric,
      payload,
      sim,
    );
    if (saved) setSelectedSimId(saved.simId);
  };

  const handleLoadSim = (sim: SavedSimulation) => {
    const p = sim.payload as CombatSimPayload;
    const targetVocation = p.characterSnapshot?.vocation ?? stats.vocation;
    setSelectedSimId(sim.simId);

    let nextManualRtc: CombatRotationDraft['manualRtcState'] = null;

    if (Array.isArray(p.rtcSlots) && p.rtcSlots.length > 0) {
      if (isRubinOt) {
        const spellsFromSaved = p.rtcSlots
          .filter((s) => s.kind === 'spell')
          .slice(0, 5);
        const runesFromSaved = p.rtcSlots
          .filter((s) => s.kind === 'rune')
          .slice(0, 2);

        const paddedSpells: RtcPrioritySlot[] = [0, 1, 2, 3, 4].map((idx) => {
          const item = spellsFromSaved[idx];
          return item
            ? { ...item, slotId: `spell-${idx + 1}`, kind: 'spell' }
            : {
                slotId: `spell-${idx + 1}`,
                kind: 'spell',
                spellId: 'none',
                minCreatures: 1,
                priority: idx + 1,
              };
        });
        const paddedRunes: RtcPrioritySlot[] = [0, 1].map((idx) => {
          const item = runesFromSaved[idx];
          return item
            ? { ...item, slotId: `rune-${idx + 1}`, kind: 'rune' }
            : {
                slotId: `rune-${idx + 1}`,
                kind: 'rune',
                spellId: 'none',
                minCreatures: 2,
                priority: 6 + idx,
              };
        });

        nextManualRtc = {
          isRubinOt: true,
          spellSlots: paddedSpells,
          runeSlots: paddedRunes,
        };
      } else {
        const unified: RtcPrioritySlot[] = [0, 1, 2, 3].map((idx) => {
          const item = p.rtcSlots?.[idx];
          return item
            ? { ...item, slotId: `slot-${idx + 1}`, priority: idx + 1 }
            : {
                slotId: `slot-${idx + 1}`,
                kind: 'spell',
                spellId: 'none',
                minCreatures: 1,
                priority: idx + 1,
              };
        });
        nextManualRtc = {
          isRubinOt: false,
          spellSlots: unified,
          runeSlots: [],
        };
      }
    } else if (p.rotationIds.length > 0) {
      const targetAoeRuneIds = new Set(
        SPELL_CATALOG.filter(
          (s) => s.vocation === targetVocation && Boolean(s.runeType) && s.isAoE,
        ).map((s) => s.id),
      );
      if (isRubinOt) {
        const spellsList = p.rotationIds.filter((id) => !targetAoeRuneIds.has(id));
        const runesList = p.rotationIds.filter((id) => targetAoeRuneIds.has(id));
        nextManualRtc = {
          isRubinOt: true,
          spellSlots: [0, 1, 2, 3, 4].map((idx) => ({
            slotId: `spell-${idx + 1}`,
            kind: 'spell',
            spellId: spellsList[idx] ?? 'none',
            minCreatures: 1,
            priority: idx + 1,
          })),
          runeSlots: [0, 1].map((idx) => ({
            slotId: `rune-${idx + 1}`,
            kind: 'rune',
            spellId: runesList[idx] ?? 'none',
            minCreatures: 2,
            priority: 6 + idx,
          })),
        };
      } else {
        nextManualRtc = {
          isRubinOt: false,
          spellSlots: [0, 1, 2, 3].map((idx) => ({
            slotId: `slot-${idx + 1}`,
            kind: 'spell',
            spellId: p.rotationIds[idx] ?? 'none',
            minCreatures: 1,
            priority: idx + 1,
          })),
          runeSlots: [],
        };
      }
    }

    writeDraftPatch(
      {
        rotationMode: p.rotationMode,
        humanDelaySec: p.humanDelaySec,
        creaturePresetId: p.creaturePresetId || '',
        manualRtcState: nextManualRtc,
      },
      targetVocation,
    );

    onChangeStats({
      ...stats,
      ...(p.characterSnapshot ?? {}),
      aoeTargets: p.aoeTargets,
      monsterMitigationPct: p.monsterMitigationPct,
      elementSensitivities: { ...p.elementSensitivities },
      runePrices: { ...p.runePrices },
      pullScenarioMode: p.pullScenarioMode ?? 'fixed',
      pullScenarios: p.pullScenarios ?? DEFAULT_PULL_SCENARIOS.map((b) => ({ ...b })),
    });
  };

  const handleDeleteSim = async (simId: string) => {
    await onDeleteSimulation(simId);
    if (selectedSimId === simId) setSelectedSimId(null);
  };

  return (
    <div className="flex flex-col gap-4 md:gap-6">
      {/* Active Character Selector */}
      <CharacterBar
        isSignedIn={isSignedIn}
        plan={plan}
        characters={characters}
        activeCharacterSlot={activeCharacterSlot}
        currentCharacterPreview={currentCharacterPreview}
        onSelectCharacter={onSelectCharacter}
        onRequestNewCharacter={onRequestNewCharacter}
        onRequestEditCharacter={onRequestEditCharacter}
        onRequestDeleteCharacter={onRequestDeleteCharacter}
        onOpenPlans={onOpenPlans}
      />

      {/* Saved Combat Simulations */}
      <SavedSimulationsBar
        tool="combat"
        isSignedIn={isSignedIn}
        plan={plan}
        simulations={simulations}
        selectedSimId={selectedSimId}
        onSaveNew={handleSaveNewSim}
        onOverwriteSelected={handleOverwriteSim}
        onLoadSimulation={handleLoadSim}
        onDeleteSimulation={handleDeleteSim}
        onRequireAuth={onRequireAuth}
        onOpenPlans={onOpenPlans}
      />

      {/* ==================== MOBILE VIEW (< md): 3-STEP TABS ==================== */}
      <div className="md:hidden flex flex-col gap-4">
        <div
          role="tablist"
          aria-label={dict.spells.mobileTabs.ariaLabel}
          className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)]"
        >
          {(
            [
              { id: 'attributes', label: dict.spells.mobileTabs.attributes },
              { id: 'spells', label: dict.spells.mobileTabs.spells },
              {
                id: 'rtc',
                label: isRubinOt
                  ? dict.spells.mobileTabs.rtc
                  : dict.spells.mobileTabs.fixed,
              },
            ] as const
          ).map(({ id, label }) => {
            const active = mobileTab === id;
            return (
              <button
                key={id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setMobileTab(id)}
                className={`min-h-[44px] px-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap truncate cursor-pointer ${
                  active
                    ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] font-semibold'
                    : 'text-[var(--thl-text-muted)]'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* Mobile Panel 1: Attributes & Elemental Matrix */}
        {mobileTab === 'attributes' && (
          <div className="flex flex-col gap-4">
            <section className="p-4 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)]">
              {renderAttributesFields('m-attr', true)}
            </section>
            <section className="p-4 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)]">
              {renderElementalMatrix('m-mat', true)}
            </section>
          </div>
        )}

        {/* Mobile Panel 2: Stackable Spell Cards */}
        {mobileTab === 'spells' && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 px-1">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--thl-text-muted)] min-w-0">
                <span className="relative w-5 h-5 rounded-sm overflow-hidden shrink-0 border border-[var(--thl-border)]">
                  <Image
                    src={VOCATION_META[stats.vocation].iconSrc}
                    alt=""
                    fill
                    sizes="20px"
                    unoptimized
                    className="object-cover"
                  />
                </span>
                <span className="truncate">
                  {VOCATION_META[stats.vocation].label} ·{' '}
                  {dict.spells.levelShortPrefix} {stats.level}
                </span>
              </span>
              {renderSortSelect('m-spell-sort')}
            </div>

            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-[var(--thl-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={spellSearchQuery}
                onChange={(e) => setSpellSearchQuery(e.target.value)}
                placeholder={dict.spells.filterSpellsPlaceholder}
                aria-label={dict.spells.filterSpellsPlaceholder}
                className="w-full min-h-[42px] pl-9 pr-8 rounded-lg bg-[var(--thl-card)] border border-[var(--thl-border)] text-xs text-[var(--thl-text)] placeholder:text-[var(--thl-text-muted)] focus:outline-none focus:border-[var(--thl-accent)]"
              />
              {spellSearchQuery && (
                <button
                  type="button"
                  onClick={() => setSpellSearchQuery('')}
                  aria-label={dict.spells.clearFilterBtn}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            {filteredComputedSpells.length === 0 ? (
              <div className="p-6 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] text-center flex flex-col items-center gap-2">
                <p className="text-xs text-[var(--thl-text-muted)]">
                  {dict.spells.noSpellsMatchFilter}
                </p>
                <button
                  type="button"
                  onClick={() => setSpellSearchQuery('')}
                  className="text-xs font-medium text-[var(--thl-accent)] hover:underline cursor-pointer"
                >
                  {dict.spells.clearFilterBtn}
                </button>
              </div>
            ) : (
              filteredComputedSpells.map((row) => {
                const isLocked = row.spell.minLevel > stats.level;
                const { Icon: ElementIcon, color: elementIconColor } =
                  getElementIconMeta(row.effectiveElementLabel);
                return (
                  <article
                    key={row.spell.id}
                    className={`p-4 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] flex flex-col gap-1.5 ${
                      isLocked ? 'opacity-60' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <ElementIcon
                          className={`w-4 h-4 shrink-0 ${elementIconColor}`}
                          aria-hidden="true"
                        />
                        <span className="font-semibold text-[15px] text-[var(--thl-text)] truncate">
                          {row.spell.name}
                        </span>
                      </span>
                      <span className="font-mono text-xs font-semibold tabular-nums text-[var(--thl-accent)] whitespace-nowrap shrink-0">
                        {formatNumber(row.dpsTotal, 0, locale)}{' '}
                        {dict.spells.colDpsBox}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs text-[var(--thl-text-muted)]">
                      <span className="truncate">
                        {row.spell.incantation} · {row.effectiveElementLabel} (
                        {formatNumber(row.elementSensitivityPct, 0, locale)}%)
                      </span>
                      <span className="font-mono tabular-nums whitespace-nowrap shrink-0">
                        {row.spell.manaCost > 0
                          ? formatMsg(dict.spells.manaCostShort, {
                              mana: row.spell.manaCost,
                            })
                          : formatMsg(dict.spells.runeCostShort, {
                              cost: formatNumber(row.runeCostGp, 0, locale),
                            })}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 font-mono text-xs tabular-nums text-[var(--thl-text-muted)] pt-1 border-t border-[var(--thl-border)]">
                      <span>
                        {formatNumber(row.finalMin, 0, locale)}~
                        {formatNumber(row.finalMax, 0, locale)} · Crit{' '}
                        {formatNumber(row.expectedWithCrit, 0, locale)}
                      </span>
                      <span className="inline-flex items-center gap-1.5 shrink-0">
                        <span>BP {row.spell.basePower ?? '—'}</span>
                        <span aria-hidden="true">·</span>
                        {renderSourceAnchor(row.spell.sourceUrl)}
                      </span>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        )}

        {/* Mobile Panel 3: RTC Caster */}
        {mobileTab === 'rtc' && (
          <section
            id="simulador-rotacao-mobile"
            className={`p-4 rounded-xl bg-[var(--thl-card)] border transition-all duration-300 ${
              simulatorHighlighted
                ? 'border-[var(--thl-accent)] ring-2 ring-[var(--thl-accent)]/50 shadow-[0_0_24px_rgba(245,158,11,0.22)]'
                : 'border-[var(--thl-border)]'
            }`}
          >
            {renderRtcPanel('m-rtc', true)}
          </section>
        )}
      </div>

      {/* ==================== DESKTOP VIEW (>= md): TOP 8/4 SPLIT + FULL-WIDTH TABLE ==================== */}
      <div className="hidden md:flex md:flex-col gap-5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Left Column (8 cols): Attributes + Elemental Matrix */}
          <section className="lg:col-span-8 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-5 xl:p-6 flex flex-col gap-5 min-w-0">
            {renderAttributesFields('d-attr', false)}
            <div className="pt-4 border-t border-[var(--thl-border)]">
              {renderElementalMatrix('d-mat', false)}
            </div>
          </section>

          {/* Right Column (4 cols): Simulador de Rotação */}
          <aside
            id="simulador-rotacao"
            className={`lg:col-span-4 rounded-xl bg-[var(--thl-card)] border p-5 xl:p-6 flex flex-col min-w-0 transition-all duration-300 ${
              simulatorHighlighted
                ? 'border-[var(--thl-accent)] ring-2 ring-[var(--thl-accent)]/50 shadow-[0_0_28px_rgba(245,158,11,0.24)]'
                : 'border-[var(--thl-border)]'
            }`}
          >
            {renderRtcPanel('d-rtc', false)}
          </aside>
        </div>

        {/* Bottom Full-Width Section: Magias e Runas */}
        <section className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-5 xl:p-6 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 min-w-0">
              <h2 className="font-display text-base font-semibold text-[var(--thl-text)] leading-tight whitespace-nowrap">
                {dict.spells.blockBTitle}
              </h2>
              <span className="inline-flex items-center gap-1.5 text-xs text-[var(--thl-text-muted)]">
                <span className="relative w-4 h-4 rounded-sm overflow-hidden shrink-0 border border-[var(--thl-border)]">
                  <Image
                    src={VOCATION_META[stats.vocation].iconSrc}
                    alt=""
                    fill
                    sizes="16px"
                    unoptimized
                    className="object-cover"
                  />
                </span>
                <span className="whitespace-nowrap">
                  {VOCATION_META[stats.vocation].label} ·{' '}
                  {dict.spells.levelShortPrefix} {stats.level} ·{' '}
                  {formatNumber(
                    weightedAvgTargets,
                    pullScenarioMode === 'scenarios' ? 1 : 0,
                    locale,
                  )}{' '}
                  {Math.round(weightedAvgTargets) === 1
                    ? dict.common.targetSingular
                    : dict.common.targetPlural}
                </span>
              </span>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <div className="relative w-52 sm:w-60">
                <Search
                  className="w-3.5 h-3.5 text-[var(--thl-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={spellSearchQuery}
                  onChange={(e) => setSpellSearchQuery(e.target.value)}
                  placeholder={dict.spells.filterSpellsPlaceholder}
                  aria-label={dict.spells.filterSpellsPlaceholder}
                  className="w-full h-9 pl-8 pr-7 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs text-[var(--thl-text)] placeholder:text-[var(--thl-text-muted)] focus:outline-none focus:border-[var(--thl-accent)]"
                />
                {spellSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setSpellSearchQuery('')}
                    aria-label={dict.spells.clearFilterBtn}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
              {renderSortSelect('d-spell-sort')}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--thl-border)] text-xs font-medium text-[var(--thl-text-muted)]">
                  <th className="py-2.5 pr-4 whitespace-nowrap">
                    {dict.spells.colSpellRune}
                  </th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">
                    {dict.spells.colMinMax}
                  </th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">
                    {dict.spells.colAvgCrit}
                  </th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">
                    {dict.spells.colDpsBox}
                  </th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">
                    {dict.spells.colDmgMana}
                  </th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">
                    {dict.spells.colGp1k}
                  </th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">
                    {dict.spells.colBase}
                  </th>
                  <th className="py-2.5 pl-3 text-right whitespace-nowrap">
                    {dict.spells.colSource}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--thl-border)] font-mono text-xs tabular-nums">
                {filteredComputedSpells.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="py-8 text-center font-sans text-xs text-[var(--thl-text-muted)]"
                    >
                      <p>{dict.spells.noSpellsMatchFilter}</p>
                      <button
                        type="button"
                        onClick={() => setSpellSearchQuery('')}
                        className="mt-1.5 text-xs font-medium text-[var(--thl-accent)] hover:underline cursor-pointer"
                      >
                        {dict.spells.clearFilterBtn}
                      </button>
                    </td>
                  </tr>
                ) : (
                  filteredComputedSpells.map((row) => {
                    const isLocked = row.spell.minLevel > stats.level;
                    const { Icon: ElementIcon, color: elementIconColor } =
                      getElementIconMeta(row.effectiveElementLabel);
                    const sensitivityColor = getSensitivityColorClass(
                      row.elementSensitivityPct,
                    );

                    return (
                      <tr
                        key={row.spell.id}
                        className={`transition-colors hover:bg-[var(--thl-card-high)]/60 ${
                          isLocked ? 'opacity-50' : ''
                        }`}
                      >
                        <td className="py-3 pr-4 font-sans">
                          <div className="flex items-start gap-2.5">
                            <ElementIcon
                              className={`w-4 h-4 shrink-0 mt-0.5 ${elementIconColor}`}
                              aria-hidden="true"
                            />
                            <div className="min-w-0">
                              <div className="text-[13px] font-medium text-[var(--thl-text)] leading-tight">
                                {row.spell.name}
                              </div>
                              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[var(--thl-text-muted)] mt-0.5">
                                <span>{row.spell.incantation}</span>
                                <span aria-hidden="true">·</span>
                                <span>
                                  {getLocalizedTargetType(row.spell.targetType)}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono">
                                  CD {row.spell.cooldownSec}s
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>
                                  {dict.spells.levelShortPrefix}{' '}
                                  {row.spell.minLevel}+
                                </span>
                                {isLocked && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="text-amber-600 dark:text-amber-400">
                                      {dict.spells.insufficientLevel}
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-3 text-right whitespace-nowrap text-[var(--thl-text)]">
                          {formatNumber(row.finalMin, 0, locale)} ~{' '}
                          {formatNumber(row.finalMax, 0, locale)}
                        </td>

                        <td className="py-3 px-3 text-right whitespace-nowrap font-semibold text-[var(--thl-text)]">
                          {formatNumber(row.expectedWithCrit, 0, locale)}
                          {!row.spell.isAoE && (
                            <span className="block font-sans text-[10px] font-normal text-[var(--thl-text-muted)]">
                              {dict.spells.singleTargetNote}
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-3 text-right whitespace-nowrap font-semibold text-[var(--thl-accent)]">
                          {formatNumber(row.dpsTotal, 0, locale)}
                        </td>

                        <td className="py-3 px-3 text-right whitespace-nowrap text-[var(--thl-text)]">
                          {row.spell.manaCost > 0
                            ? formatNumber(row.damagePerMana, 1, locale)
                            : '—'}
                        </td>

                        <td className="py-3 px-3 text-right whitespace-nowrap text-[var(--thl-text)]">
                          {row.totalCastCostGp > 0
                            ? `${formatNumber(row.gpPer1kDamage, 0, locale)} ${dict.spells.gpUnit}`
                            : '—'}
                        </td>

                        <td
                          className="py-3 px-3 text-right whitespace-nowrap"
                          title={`Base Power: ${row.spell.basePower ?? '—'} · ${row.effectiveElementLabel}`}
                        >
                          <span className={`font-semibold ${sensitivityColor}`}>
                            {formatNumber(row.elementSensitivityPct, 0, locale)}%
                          </span>
                          <span className="block font-sans text-[10px] text-[var(--thl-text-muted)]">
                            BP {row.spell.basePower ?? '—'}
                          </span>
                        </td>

                        <td className="py-3 pl-3 text-right whitespace-nowrap font-sans">
                          {renderSourceAnchor(row.spell.sourceUrl)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
