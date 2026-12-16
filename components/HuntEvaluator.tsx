'use client';

import { useMemo, useState, useSyncExternalStore } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Coins,
  Compass,
  Gauge,
  Scale,
  Sparkles,
} from 'lucide-react';
import { useI18n } from '@/lib/i18n/context';
import {
  type PotionItem,
  computePotionMetrics,
  formatNumber,
} from '@/lib/potions';
import {
  type CharacterCombatStats,
  SPELL_CATALOG,
  VOCATION_META,
  buildOptimalRotationIds,
  computeSpellDamage,
  simulateRtcCasterRotation,
} from '@/lib/spells';
import {
  HUNT_CREATURE_PRESETS,
  type HuntCreaturePreset,
  evaluateHuntSession,
} from '@/lib/hunts';
import type { CharacterProfile } from '@/lib/characters';
import type { SubscriptionPlan } from '@/lib/plans';
import type {
  CombatSimPayload,
  HuntSimPayload,
  SavedSimulation,
} from '@/lib/firebase/workspaceSync';
import { computeCombatSimulationElementShares } from '@/lib/realReports';
import {
  EQUIPMENT_LOADOUTS_STORAGE_EVENT,
  EQUIPMENT_LOADOUTS_STORAGE_KEY,
  computeEquipmentAggregateStats,
  getEquipmentLoadoutForSlot,
  parseEquipmentLoadoutsMap,
} from '@/lib/equipment';
import { CharacterBar } from '@/components/CharacterBar';
import { SavedSimulationsBar } from '@/components/SavedSimulationsBar';
import { useUserSettings } from '@/hooks/useUserSettings';
import { formatGoldByPreference } from '@/lib/userSettings';

const HUNT_DRAFT_KEY = 'thl-hunt-draft-v1';
const HUNT_DRAFT_EVENT = 'thl-hunt-draft-storage';

interface HuntDraftState {
  presetId: string;
  huntName: string;
  grossXpPerHourKk: number;
  grossLootPerHourGp: number;
  extraCostPerHourGp: number;
  huntMinutes: number;
  availableCapOz: number;
  supplyPotionId: string;
  linkedCombatSimId?: string;
}

const DEFAULT_HUNT_DRAFT: HuntDraftState = {
  presetId: 'asura-mirror',
  huntName: 'Asura Mirror',
  grossXpPerHourKk: 5.4,
  grossLootPerHourGp: 980_000,
  extraCostPerHourGp: 110_000,
  huntMinutes: 120,
  availableCapOz: 3200,
  supplyPotionId: 'great-mana-potion',
  linkedCombatSimId: undefined,
};

function subscribeDraft(cb: () => void) {
  window.addEventListener('storage', cb);
  window.addEventListener(HUNT_DRAFT_EVENT, cb);
  return () => {
    window.removeEventListener('storage', cb);
    window.removeEventListener(HUNT_DRAFT_EVENT, cb);
  };
}

function getDraftSnapshot(): string | null {
  try {
    return window.localStorage.getItem(HUNT_DRAFT_KEY);
  } catch {
    return null;
  }
}

function writeDraft(next: HuntDraftState) {
  try {
    window.localStorage.setItem(HUNT_DRAFT_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event(HUNT_DRAFT_EVENT));
  } catch {
    // Ignore storage quota errors
  }
}

function subscribeEquipmentStorage(cb: () => void) {
  window.addEventListener('storage', cb);
  window.addEventListener(EQUIPMENT_LOADOUTS_STORAGE_EVENT, cb);
  return () => {
    window.removeEventListener('storage', cb);
    window.removeEventListener(EQUIPMENT_LOADOUTS_STORAGE_EVENT, cb);
  };
}

function getEquipmentStorageSnapshot(): string | null {
  try {
    return window.localStorage.getItem(EQUIPMENT_LOADOUTS_STORAGE_KEY);
  } catch {
    return null;
  }
}

interface HuntEvaluatorProps {
  potions: PotionItem[];
  combatStats: CharacterCombatStats;
  onChangeCombatStats: (next: CharacterCombatStats) => void;
  onOpenCombat: () => void;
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
    tool: 'hunt',
    title: string,
    summaryMetric: string,
    payload: HuntSimPayload,
    existingSim?: SavedSimulation,
  ) => Promise<SavedSimulation | void>;
  onDeleteSimulation: (simId: string) => Promise<void>;
  onRequireAuth: () => void;
}

export function HuntEvaluator({
  potions,
  combatStats,
  onChangeCombatStats,
  onOpenCombat,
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
}: HuntEvaluatorProps) {
  const { locale, dict, formatMsg } = useI18n();
  const { settings: userSettings } = useUserSettings();
  const [selectedSimId, setSelectedSimId] = useState<string | null>(null);
  const [appliedPresetNotice, setAppliedPresetNotice] = useState<string | null>(null);
  const [syncedEquipmentNotice, setSyncedEquipmentNotice] = useState(false);

  const rawDraft = useSyncExternalStore(
    subscribeDraft,
    getDraftSnapshot,
    () => null,
  );

  const rawEquipmentJson = useSyncExternalStore(
    subscribeEquipmentStorage,
    getEquipmentStorageSnapshot,
    () => null,
  );

  const equipmentAggregate = useMemo(() => {
    const map = parseEquipmentLoadoutsMap(rawEquipmentJson);
    const slotKey = isSignedIn ? activeCharacterSlot : 'local';
    const loadout = getEquipmentLoadoutForSlot(map, slotKey);
    return computeEquipmentAggregateStats(loadout);
  }, [rawEquipmentJson, isSignedIn, activeCharacterSlot]);

  const draft = useMemo<HuntDraftState>(() => {
    const baseDraft: HuntDraftState = {
      ...DEFAULT_HUNT_DRAFT,
      huntMinutes: userSettings.defaultHuntMinutes,
    };
    if (!rawDraft) return baseDraft;
    try {
      const parsed = JSON.parse(rawDraft) as Partial<HuntDraftState>;
      return {
        ...baseDraft,
        ...parsed,
      };
    } catch {
      return baseDraft;
    }
  }, [rawDraft, userSettings.defaultHuntMinutes]);

  const manaPotions = useMemo(
    () => potions.filter((p) => p.manaMax > 0),
    [potions],
  );

  const activePotion = useMemo(
    () =>
      manaPotions.find((p) => p.id === draft.supplyPotionId) ??
      manaPotions.find((p) => p.id === combatStats.referenceManaPotionId) ??
      manaPotions[0] ??
      potions[0],
    [manaPotions, potions, draft.supplyPotionId, combatStats.referenceManaPotionId],
  );

  const costPerManaGp = useMemo(() => {
    if (!activePotion) return 0.56;
    return computePotionMetrics(activePotion).costPerMana ?? 0.56;
  }, [activePotion]);

  const combatSims = useMemo(
    () =>
      simulations.filter(
        (s): s is SavedSimulation<CombatSimPayload> => s.tool === 'combat',
      ),
    [simulations],
  );

  const linkedCombatSim = useMemo(() => {
    if (!draft.linkedCombatSimId) return null;
    return combatSims.find((s) => s.simId === draft.linkedCombatSimId) ?? null;
  }, [combatSims, draft]);

  const combatSim = useMemo(() => {
    if (linkedCombatSim) {
      return computeCombatSimulationElementShares(
        linkedCombatSim.payload,
        potions,
        combatStats,
      );
    }
    const vocSpells = SPELL_CATALOG.filter(
      (s) => s.vocation === combatStats.vocation,
    );
    const computed = vocSpells.map((sp) =>
      computeSpellDamage(sp, combatStats, costPerManaGp),
    );
    const optimalIds = buildOptimalRotationIds(computed, combatStats);
    const res = simulateRtcCasterRotation(optimalIds, computed);
    return {
      vocation: combatStats.vocation,
      resolvedStats: combatStats,
      hasCharacterSnapshot: true,
      elementShares: [],
      totalDamagePerHour: res.damagePerHourAoe,
      dpsAoe: res.dpsAoe,
      manaGpPerHour: res.manaGpPerHour,
      runeGpPerHour: res.runeGpPerHour,
      totalGpPerHour: res.totalGpPerHour,
    };
  }, [linkedCombatSim, potions, combatStats, costPerManaGp]);

  const evaluation = useMemo(
    () =>
      evaluateHuntSession({
        presetId: draft.presetId,
        huntName: draft.huntName,
        vocation: combatSim.vocation,
        grossXpPerHourKk: draft.grossXpPerHourKk,
        grossLootPerHourGp: draft.grossLootPerHourGp,
        extraCostPerHourGp: draft.extraCostPerHourGp,
        huntMinutes: draft.huntMinutes,
        availableCapOz: draft.availableCapOz,
        supplyPotion: activePotion,
        manaCostPerHourGp: combatSim.manaGpPerHour,
        runeCostPerHourGp: combatSim.runeGpPerHour,
        dpsAoe: combatSim.dpsAoe,
      }),
    [draft, activePotion, combatSim],
  );

  const handleSelectPreset = (preset: HuntCreaturePreset, syncCombatMatrix: boolean) => {
    writeDraft({
      ...draft,
      presetId: preset.id,
      huntName: preset.name,
      grossXpPerHourKk: preset.suggestedXpKk,
      grossLootPerHourGp: preset.suggestedLootGp,
      extraCostPerHourGp: preset.suggestedExtraCostGp,
    });
    if (syncCombatMatrix) {
      onChangeCombatStats({
        ...combatStats,
        aoeTargets: preset.aoeTargets,
        monsterMitigationPct: preset.monsterMitigationPct,
        elementSensitivities: { ...preset.elementSensitivities },
      });
      setAppliedPresetNotice(preset.name);
      window.setTimeout(() => setAppliedPresetNotice(null), 2400);
    }
  };

  const buildCurrentPayload = (): HuntSimPayload => ({
    presetId: draft.presetId,
    huntName: draft.huntName.trim() || 'Custom Hunt',
    vocation: combatSim.vocation,
    grossXpPerHourKk: draft.grossXpPerHourKk,
    grossLootPerHourGp: draft.grossLootPerHourGp,
    extraCostPerHourGp: draft.extraCostPerHourGp,
    huntMinutes: draft.huntMinutes,
    availableCapOz: draft.availableCapOz,
    supplyPotionId: activePotion.id,
    rotationCostPerHourGp: Math.round(evaluation.rotationCostPerHourGp),
    dpsAoe: Math.round(combatSim.dpsAoe),
    netProfitPerHourGp: Math.round(evaluation.netProfitPerHourGp),
    costPer1kkXpGp: Math.round(evaluation.costPer1kkXpGp),
    ...(linkedCombatSim ? { linkedCombatSimId: linkedCombatSim.simId } : {}),
  });

  const handleSaveNew = async (title: string) => {
    const payload = buildCurrentPayload();
    const prefix = payload.netProfitPerHourGp >= 0 ? '+' : '';
    const summaryMetric = `${payload.grossXpPerHourKk.toFixed(1)}kk/h · ${prefix}${formatGoldByPreference(payload.netProfitPerHourGp, userSettings.goldFormat, locale)}/h`;
    const saved = await onSaveSimulation('hunt', title, summaryMetric, payload);
    if (saved) {
      setSelectedSimId(saved.simId);
    }
  };

  const handleOverwrite = async (sim: SavedSimulation, title: string) => {
    const payload = buildCurrentPayload();
    const prefix = payload.netProfitPerHourGp >= 0 ? '+' : '';
    const summaryMetric = `${payload.grossXpPerHourKk.toFixed(1)}kk/h · ${prefix}${formatGoldByPreference(payload.netProfitPerHourGp, userSettings.goldFormat, locale)}/h`;
    const saved = await onSaveSimulation(
      'hunt',
      title,
      summaryMetric,
      payload,
      sim,
    );
    if (saved) {
      setSelectedSimId(saved.simId);
    }
  };

  const handleLoadSim = (sim: SavedSimulation) => {
    const p = sim.payload as HuntSimPayload;
    setSelectedSimId(sim.simId);
    writeDraft({
      presetId: p.presetId || '',
      huntName: p.huntName,
      grossXpPerHourKk: p.grossXpPerHourKk,
      grossLootPerHourGp: p.grossLootPerHourGp,
      extraCostPerHourGp: p.extraCostPerHourGp,
      huntMinutes: p.huntMinutes,
      availableCapOz: p.availableCapOz,
      supplyPotionId: p.supplyPotionId,
      linkedCombatSimId: p.linkedCombatSimId,
    });
  };

  const handleDeleteSim = async (simId: string) => {
    await onDeleteSimulation(simId);
    if (selectedSimId === simId) {
      setSelectedSimId(null);
    }
  };

  const isCapEnough =
    evaluation.autonomyMinutes === null ||
    evaluation.autonomyMinutes >= draft.huntMinutes;

  return (
    <div className="flex flex-col gap-5 md:gap-6">
      {/* Page Title */}
      <header className="flex flex-col gap-1">
        <h1 className="font-display text-2xl md:text-3xl font-bold text-[var(--thl-text)] tracking-tight">
          {dict.hunt.pageTitle}
        </h1>
        <p className="text-xs md:text-sm text-[var(--thl-text-muted)] max-w-2xl">
          {dict.hunt.pageSubtitle}
        </p>
      </header>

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

      {/* Saved Hunt Simulations */}
      <SavedSimulationsBar
        tool="hunt"
        isSignedIn={isSignedIn}
        plan={plan}
        simulations={simulations}
        selectedSimId={selectedSimId}
        onSaveNew={handleSaveNew}
        onOverwriteSelected={handleOverwrite}
        onLoadSimulation={handleLoadSim}
        onDeleteSimulation={handleDeleteSim}
        onRequireAuth={onRequireAuth}
        onOpenPlans={onOpenPlans}
      />

      {/* 4 Live KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 md:gap-4">
        <article className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4 flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2 text-xs text-[var(--thl-text-muted)]">
            <span>{dict.hunt.kpiNetProfit}</span>
            <Coins className="w-4 h-4 text-[var(--thl-accent)]" aria-hidden="true" />
          </div>
          <p
            className={`font-mono text-2xl font-bold tabular-nums ${
              evaluation.netProfitPerHourGp >= 0
                ? 'text-emerald-400'
                : 'text-rose-400'
            }`}
          >
            {evaluation.netProfitPerHourGp >= 0 ? '+' : ''}
            {formatGoldByPreference(evaluation.netProfitPerHourGp, userSettings.goldFormat, locale)}/h
          </p>
          <span className="font-mono text-[11px] text-[var(--thl-text-muted)] tabular-nums">
            {formatNumber(Math.round(evaluation.netProfitPerHourGp), 0, locale)} gp/h
          </span>
        </article>

        <article className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4 flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2 text-xs text-[var(--thl-text-muted)]">
            <span>{dict.hunt.kpiTotalCost}</span>
            <Sparkles className="w-4 h-4 text-[var(--thl-accent)]" aria-hidden="true" />
          </div>
          <p className="font-mono text-2xl font-bold tabular-nums text-[var(--thl-text)]">
            {formatGoldByPreference(evaluation.totalCostPerHourGp, userSettings.goldFormat, locale)}/h
          </p>
          <span className="font-mono text-[11px] text-[var(--thl-text-muted)] tabular-nums">
            {formatGoldByPreference(evaluation.rotationCostPerHourGp, userSettings.goldFormat, locale)} rot. +{' '}
            {formatGoldByPreference(draft.extraCostPerHourGp, userSettings.goldFormat, locale)} extra
          </span>
        </article>

        <article className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4 flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2 text-xs text-[var(--thl-text-muted)]">
            <span>{dict.hunt.kpiCostPer1kkXp}</span>
            <Gauge className="w-4 h-4 text-[var(--thl-accent)]" aria-hidden="true" />
          </div>
          <p className="font-mono text-2xl font-bold tabular-nums text-[var(--thl-accent)]">
            {formatGoldByPreference(evaluation.costPer1kkXpGp, userSettings.goldFormat, locale)}
          </p>
          <span className="font-mono text-[11px] text-[var(--thl-text-muted)] tabular-nums">
            {draft.grossXpPerHourKk.toFixed(1)}kk XP/h ·{' '}
            {formatNumber(Math.round(combatSim.dpsAoe), 0, locale)} DPS
          </span>
        </article>

        <article className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4 flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2 text-xs text-[var(--thl-text-muted)]">
            <span>{dict.hunt.kpiCapAutonomy}</span>
            <Scale className="w-4 h-4 text-[var(--thl-accent)]" aria-hidden="true" />
          </div>
          <p
            className={`font-mono text-2xl font-bold tabular-nums ${
              isCapEnough ? 'text-[var(--thl-text)]' : 'text-amber-400'
            }`}
          >
            {evaluation.autonomyMinutes !== null
              ? `${Math.round(evaluation.autonomyMinutes)} ${dict.hunt.autonomyMinutesUnit}`
              : '—'}
          </p>
          <span className="font-mono text-[11px] text-[var(--thl-text-muted)] tabular-nums">
            {formatNumber(Math.round(evaluation.flasksPerHour), 0, locale)} {activePotion.shortName}/h
          </span>
        </article>
      </section>

      {/* Main Grid: Presets & Form + Session Forecast */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 flex flex-col gap-4 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4 md:p-6">
          {/* Quick Presets */}
          <div className="flex flex-col gap-2 pb-4 border-b border-[var(--thl-border)]">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[var(--thl-text)] flex items-center gap-2">
                  <Compass className="w-4 h-4 text-[var(--thl-accent)]" aria-hidden="true" />
                  <span>{dict.hunt.presetsTitle}</span>
                </h2>
                <p className="text-xs text-[var(--thl-text-muted)]">
                  {dict.hunt.presetsSubtitle}
                </p>
              </div>
              {appliedPresetNotice && (
                <span className="text-xs font-medium text-[var(--thl-accent)]">
                  {appliedPresetNotice}
                </span>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5 pt-1">
              {HUNT_CREATURE_PRESETS.map((preset) => {
                const active = draft.presetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectPreset(preset, true)}
                    className={`min-h-[36px] px-3 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] border-[var(--thl-accent)] font-semibold'
                        : 'bg-[var(--thl-bg)] text-[var(--thl-text-muted)] border-[var(--thl-border)] hover:text-[var(--thl-text)] hover:border-[var(--thl-accent)]'
                    }`}
                  >
                    {preset.name}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Inputs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label
                htmlFor="hunt-combat-build-select"
                className="block text-xs font-medium text-[var(--thl-text-muted)] mb-1.5"
              >
                {dict.hunt.rotationSourceLabel}
              </label>
              <select
                id="hunt-combat-build-select"
                value={linkedCombatSim?.simId ?? ''}
                onChange={(e) => {
                  const nextSimId = e.target.value || undefined;
                  const targetSim = nextSimId
                    ? combatSims.find((s) => s.simId === nextSimId)
                    : undefined;
                  const snapPotionId =
                    targetSim?.payload.characterSnapshot?.referenceManaPotionId;
                  const validSnapPotion =
                    snapPotionId && manaPotions.some((p) => p.id === snapPotionId)
                      ? snapPotionId
                      : draft.supplyPotionId;
                  writeDraft({
                    ...draft,
                    linkedCombatSimId: nextSimId,
                    supplyPotionId: validSnapPotion,
                  });
                }}
                className="w-full min-h-[44px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-sm text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)] cursor-pointer"
              >
                <option value="">{dict.hunt.rotationSourceAuto}</option>
                {combatSims.map((sim) => (
                  <option key={sim.simId} value={sim.simId}>
                    {sim.title} ({sim.summaryMetric})
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="hunt-name-input"
                className="block text-xs font-medium text-[var(--thl-text-muted)] mb-1.5"
              >
                {dict.hunt.huntNameLabel}
              </label>
              <input
                id="hunt-name-input"
                type="text"
                maxLength={60}
                placeholder={dict.hunt.huntNamePlaceholder}
                value={draft.huntName}
                onChange={(e) => writeDraft({ ...draft, huntName: e.target.value })}
                className="w-full min-h-[44px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-sm text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
              />
            </div>

            <div>
              <label
                htmlFor="hunt-xp-input"
                className="block text-xs font-medium text-[var(--thl-text-muted)] mb-1.5"
              >
                {dict.hunt.grossXpLabel}
              </label>
              <input
                id="hunt-xp-input"
                type="number"
                min={0}
                step={0.1}
                value={draft.grossXpPerHourKk}
                onChange={(e) =>
                  writeDraft({
                    ...draft,
                    grossXpPerHourKk: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full min-h-[44px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono tabular-nums text-sm text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
              />
            </div>

            <div>
              <label
                htmlFor="hunt-loot-input"
                className="block text-xs font-medium text-[var(--thl-text-muted)] mb-1.5"
              >
                {dict.hunt.grossLootLabel}
              </label>
              <input
                id="hunt-loot-input"
                type="number"
                min={0}
                step={10000}
                value={draft.grossLootPerHourGp}
                onChange={(e) =>
                  writeDraft({
                    ...draft,
                    grossLootPerHourGp: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full min-h-[44px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono tabular-nums text-sm text-emerald-400 focus:outline-none focus:border-[var(--thl-accent)]"
              />
            </div>

            <div>
              <label
                htmlFor="hunt-extra-input"
                className="block text-xs font-medium text-[var(--thl-text-muted)] mb-1.5"
              >
                {dict.hunt.extraCostLabel}
              </label>
              <input
                id="hunt-extra-input"
                type="number"
                min={0}
                step={5000}
                value={draft.extraCostPerHourGp}
                onChange={(e) =>
                  writeDraft({
                    ...draft,
                    extraCostPerHourGp: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full min-h-[44px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono tabular-nums text-sm text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
              />
              {equipmentAggregate.consumableHourlyCostGp > 0 && (
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="text-[var(--thl-text-muted)] tabular-nums">
                    {formatMsg(dict.hunt.equipmentConsumableNote, {
                      items: equipmentAggregate.consumableBreakdown
                        .map((item) => item.itemName)
                        .join(' + '),
                      cost: formatGoldByPreference(
                        equipmentAggregate.consumableHourlyCostGp,
                        userSettings.goldFormat,
                        locale,
                      ),
                    })}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      writeDraft({
                        ...draft,
                        extraCostPerHourGp:
                          equipmentAggregate.consumableHourlyCostGp,
                      });
                      setSyncedEquipmentNotice(true);
                      window.setTimeout(
                        () => setSyncedEquipmentNotice(false),
                        2400,
                      );
                    }}
                    className="font-medium text-[var(--thl-accent)] hover:underline underline-offset-4 cursor-pointer shrink-0"
                  >
                    {syncedEquipmentNotice
                      ? dict.hunt.syncedEquipmentCostToast
                      : dict.hunt.syncEquipmentCostBtn}
                  </button>
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor="hunt-potion-select"
                className="block text-xs font-medium text-[var(--thl-text-muted)] mb-1.5"
              >
                {dict.hunt.supplyPotionLabel}
              </label>
              <select
                id="hunt-potion-select"
                value={activePotion.id}
                onChange={(e) =>
                  writeDraft({ ...draft, supplyPotionId: e.target.value })
                }
                className="w-full min-h-[44px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-sm text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
              >
                {manaPotions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.priceGp} gp)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="hunt-duration-input"
                className="block text-xs font-medium text-[var(--thl-text-muted)] mb-1.5"
              >
                {dict.hunt.durationMinLabel}
              </label>
              <input
                id="hunt-duration-input"
                type="number"
                min={10}
                max={1440}
                step={15}
                value={draft.huntMinutes}
                onChange={(e) =>
                  writeDraft({
                    ...draft,
                    huntMinutes: Math.max(1, Number(e.target.value) || 60),
                  })
                }
                className="w-full min-h-[44px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono tabular-nums text-sm text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
              />
            </div>

            <div>
              <label
                htmlFor="hunt-cap-input"
                className="block text-xs font-medium text-[var(--thl-text-muted)] mb-1.5"
              >
                {dict.hunt.availableCapLabel}
              </label>
              <input
                id="hunt-cap-input"
                type="number"
                min={10}
                step={100}
                value={draft.availableCapOz}
                onChange={(e) =>
                  writeDraft({
                    ...draft,
                    availableCapOz: Math.max(1, Number(e.target.value) || 100),
                  })
                }
                className="w-full min-h-[44px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono tabular-nums text-sm text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
              />
            </div>
          </div>
        </div>

        {/* Right Panel: Session Forecast & Combat Link */}
        <aside className="lg:col-span-5 flex flex-col gap-4 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4 md:p-6">
          <h2 className="text-base font-semibold text-[var(--thl-text)]">
            {dict.hunt.sessionSectionTitle}
          </h2>

          <dl className="divide-y divide-[var(--thl-border)] text-sm">
            <div className="py-2.5 flex items-center justify-between gap-2">
              <dt className="text-[var(--thl-text-muted)]">{dict.hunt.sessionXpLabel}</dt>
              <dd className="font-mono font-semibold tabular-nums text-[var(--thl-text)]">
                {evaluation.sessionXpKk.toFixed(2)}kk XP
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <dt className="text-[var(--thl-text-muted)]">{dict.hunt.sessionProfitLabel}</dt>
              <dd
                className={`font-mono font-semibold tabular-nums ${
                  evaluation.sessionProfitGp >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {evaluation.sessionProfitGp >= 0 ? '+' : ''}
                {formatGoldByPreference(evaluation.sessionProfitGp, userSettings.goldFormat, locale)}
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <dt className="text-[var(--thl-text-muted)]">{dict.hunt.flasksPerHourLabel}</dt>
              <dd className="font-mono font-semibold tabular-nums text-[var(--thl-text)]">
                {formatNumber(Math.round(evaluation.flasksPerHour), 0, locale)}{' '}
                {activePotion.shortName}
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <dt className="text-[var(--thl-text-muted)]">{dict.hunt.requiredCapLabel}</dt>
              <dd className="font-mono font-semibold tabular-nums text-[var(--thl-text)]">
                {formatNumber(Math.round(evaluation.requiredCapOz), 0, locale)} oz
              </dd>
            </div>
          </dl>

          <div
            className={`rounded-lg border p-3 flex items-start gap-2 text-xs ${
              isCapEnough
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
            }`}
          >
            {isCapEnough ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            )}
            <span>{isCapEnough ? dict.hunt.capOk : dict.hunt.capWarning}</span>
          </div>

          <div className="pt-2 border-t border-[var(--thl-border)] flex flex-col gap-2.5">
            {linkedCombatSim ? (
              <div className="flex flex-col gap-1 text-xs text-[var(--thl-text-muted)]">
                <p className="text-[var(--thl-text)] font-medium">
                  {formatMsg(dict.hunt.rotationSourceLinkedNote, {
                    title: linkedCombatSim.title,
                    dps: formatNumber(Math.round(combatSim.dpsAoe), 0, locale),
                    cost: formatGoldByPreference(
                      combatSim.totalGpPerHour,
                      userSettings.goldFormat,
                      locale,
                    ),
                  })}
                </p>
                <p className="font-mono text-[11px] tabular-nums">
                  {VOCATION_META[combatSim.vocation].short} · Lv{' '}
                  {combatSim.resolvedStats.level} ·{' '}
                  {combatSim.vocation === 'ek'
                    ? `Skill ${combatSim.resolvedStats.meleeSkill}`
                    : combatSim.vocation === 'rp'
                      ? `Dist ${combatSim.resolvedStats.distanceSkill} / ML ${combatSim.resolvedStats.magicLevel}`
                      : combatSim.vocation === 'em'
                        ? `Fist ${combatSim.resolvedStats.meleeSkill} / ML ${combatSim.resolvedStats.magicLevel}`
                        : `ML ${combatSim.resolvedStats.magicLevel}`}{' '}
                  · Crit {combatSim.resolvedStats.critChancePct}%
                </p>
                <p className="text-[11px]">
                  {combatSim.hasCharacterSnapshot
                    ? dict.hunt.rotationSnapshotBadge
                    : dict.hunt.rotationFallbackBadge}
                </p>
              </div>
            ) : (
              <p className="text-xs text-[var(--thl-text-muted)]">
                {formatMsg(dict.hunt.rotationSourceNote, {
                  dps: formatNumber(Math.round(combatSim.dpsAoe), 0, locale),
                })}
              </p>
            )}
            <button
              type="button"
              onClick={onOpenCombat}
              className="min-h-[42px] px-4 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-xs font-medium text-[var(--thl-accent)] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <span>{dict.hunt.editRotationLink}</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
