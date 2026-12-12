'use client';

import { useMemo, useState } from 'react';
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
  Skull,
  Snowflake,
  Sparkles,
  Sun,
  Swords,
  Timer,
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
  DEFAULT_RUNE_PRICES,
  EXAMPLE_CREATURE_SENSITIVITIES,
  type ElementSensitivities,
  type ElementalWeaponType,
  type KnightWeaponMode,
  NEUTRAL_ELEMENT_SENSITIVITIES,
  type RunePriceKey,
  SPELL_CATALOG,
  type SpellTargetType,
  VOCATION_META,
  type VocationId,
  buildOptimalRotationIds,
  computeSpellDamage,
  simulateFixedTurnCycle,
  simulateRtcCasterRotation,
} from '@/lib/spells';
import { useI18n } from '@/lib/i18n/context';
import { CharacterBar } from '@/components/CharacterBar';
import { SavedSimulationsBar } from '@/components/SavedSimulationsBar';
import { HUNT_CREATURE_PRESETS } from '@/lib/hunts';
import type { CharacterProfile } from '@/lib/characters';
import type { SubscriptionPlan } from '@/lib/plans';
import type {
  CombatSimPayload,
  SavedSimulation,
} from '@/lib/firebase/workspaceSync';
import { formatGpCompact } from '@/lib/potions';

interface SpellDamageCalculatorProps {
  potions: PotionItem[];
  stats: CharacterCombatStats;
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
}

type SpellSortKey = 'avg-desc' | 'dps-desc' | 'eff-desc' | 'level-asc';
type RotationMode = 'rtc' | 'fixed';
type MobileSimTab = 'attributes' | 'spells' | 'rtc';

const BESTIARY_ELEMENT_ORDER: Array<{
  key: keyof ElementSensitivities;
  label: string;
  Icon: typeof Swords;
  iconColor: string;
}> = [
  {
    key: 'Physical',
    label: 'Physical',
    Icon: Swords,
    iconColor: 'text-rose-500 dark:text-rose-300',
  },
  {
    key: 'Earth',
    label: 'Earth',
    Icon: Leaf,
    iconColor: 'text-emerald-600 dark:text-emerald-400',
  },
  {
    key: 'Fire',
    label: 'Fire',
    Icon: Flame,
    iconColor: 'text-orange-500 dark:text-orange-400',
  },
  {
    key: 'Death',
    label: 'Death',
    Icon: Skull,
    iconColor: 'text-zinc-500 dark:text-zinc-300',
  },
  {
    key: 'Energy',
    label: 'Energy',
    Icon: Zap,
    iconColor: 'text-violet-600 dark:text-violet-400',
  },
  {
    key: 'Holy',
    label: 'Holy',
    Icon: Sun,
    iconColor: 'text-amber-500 dark:text-amber-300',
  },
  {
    key: 'Ice',
    label: 'Ice',
    Icon: Snowflake,
    iconColor: 'text-sky-600 dark:text-sky-400',
  },
  {
    key: 'Healing',
    label: 'Healing',
    Icon: Heart,
    iconColor: 'text-blue-600 dark:text-blue-400',
  },
];

export function SpellDamageCalculator({
  potions,
  stats,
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
}: SpellDamageCalculatorProps) {
  const { locale, dict, formatMsg } = useI18n();
  const [sortBy, setSortBy] = useState<SpellSortKey>('dps-desc');
  const [rotationMode, setRotationMode] = useState<RotationMode>('rtc');
  const [mobileTab, setMobileTab] = useState<MobileSimTab>('attributes');
  const [manualRotationIds, setManualRotationIds] = useState<string[] | null>(
    null,
  );
  const [humanDelaySec, setHumanDelaySec] = useState<number>(0);
  const [selectedSimId, setSelectedSimId] = useState<string | null>(null);
  const [selectedPresetId, setSelectedPresetId] = useState<string>('');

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

  const handleVocationChange = (voc: VocationId) => {
    onChangeStats({
      ...stats,
      vocation: voc,
    });
    setManualRotationIds(null);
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

  const optimalRotationIds = useMemo(
    () => buildOptimalRotationIds(computedSpells, stats),
    [computedSpells, stats],
  );

  const rotationIds = manualRotationIds ?? optimalRotationIds;

  const activeRotationIds = useMemo(
    () => rotationIds.filter((id) => Boolean(id) && id !== 'none'),
    [rotationIds],
  );

  const rtcResult = useMemo(
    () => simulateRtcCasterRotation(activeRotationIds, computedSpells),
    [activeRotationIds, computedSpells],
  );

  const fixedResult = useMemo(
    () =>
      simulateFixedTurnCycle(
        activeRotationIds,
        computedSpells,
        humanDelaySec,
      ),
    [activeRotationIds, computedSpells, humanDelaySec],
  );

  const moveRotationSlot = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= rotationIds.length) return;
    if (target === 0 && rotationIds[index] === 'none') return;
    if (index === 0 && rotationIds[target] === 'none') return;
    const next = [...rotationIds];
    const tmp = next[index];
    next[index] = next[target];
    next[target] = tmp;
    setManualRotationIds(next);
  };

  const applySuggestedRtcOrder = () => {
    if (rtcResult.suggestedOrderIds.length === 0) return;
    const suggested = rtcResult.suggestedOrderIds;
    setManualRotationIds([
      suggested[0] ?? vocationSpells[0]?.id ?? 'none',
      suggested[1] ?? 'none',
      suggested[2] ?? 'none',
      suggested[3] ?? 'none',
    ]);
  };

  const getLocalizedTargetType = (type: SpellTargetType): string => {
    if (type === 'Alvo único') return dict.spells.targetTypes.single;
    if (type === 'Área (AoE)') return dict.spells.targetTypes.aoe;
    if (type === 'Wave / Beam') return dict.spells.targetTypes.wave;
    return dict.spells.targetTypes.ue;
  };

  const localizedRtcWarnings = useMemo(() => {
    const starvedSlots = rtcResult.slotBreakdown.filter((s) => s.isStarved);
    let starvationMsg: string | null = null;
    if (starvedSlots.length > 0) {
      const twoSecBlocker = rtcResult.slotBreakdown.find(
        (s) => s.spell.cooldownSec <= 2,
      );
      if (twoSecBlocker) {
        const starvedNames = starvedSlots
          .map((s) => `${s.spell.incantation} (${s.spell.cooldownSec}s)`)
          .join(', ');
        starvationMsg = formatMsg(dict.spells.starvationBlockerMsg, {
          blocker: twoSecBlocker.spell.incantation,
          blockerCd: twoSecBlocker.spell.cooldownSec,
          starved: starvedNames,
        });
      } else {
        const starvedNames = starvedSlots
          .map((s) => s.spell.incantation)
          .join(', ');
        starvationMsg = formatMsg(dict.spells.starvationQueueMsg, {
          starved: starvedNames,
        });
      }
    }

    let efficiencyMsg: string | null = null;
    if (rtcResult.idleSecondsPerHour > 0) {
      const aboveGlobal = rtcResult.slotBreakdown.filter(
        (s) => s.spell.cooldownSec > 2,
      );
      if (aboveGlobal.length > 0) {
        const spellNames = aboveGlobal
          .map((s) => `${s.spell.incantation} (${s.spell.cooldownSec}s)`)
          .join(', ');
        const idlePct = Math.round((rtcResult.idleSecondsPerHour / 3600) * 100);
        efficiencyMsg = formatMsg(dict.spells.efficiencyLossMsg, {
          spells: spellNames,
          idle: formatNumber(rtcResult.idleSecondsPerHour, 0, locale),
          pct: idlePct,
        });
      }
    }

    return { starvationMsg, efficiencyMsg };
  }, [rtcResult, dict.spells, formatMsg, locale]);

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

  const activeSimSummary = rotationMode === 'rtc' ? rtcResult : fixedResult;

  const showMagicInput =
    stats.vocation === 'ms' ||
    stats.vocation === 'ed' ||
    stats.vocation === 'rp';
  const showMeleeInputs = stats.vocation === 'ek';
  const showDistanceInputs = stats.vocation === 'rp';

  const getElementStatus = (val: number) => {
    if (val === 0) {
      return {
        text: dict.spells.statusImmune,
        color: 'text-rose-600 dark:text-rose-400',
        inputColor: 'text-rose-600 dark:text-rose-400',
      };
    }
    if (val < 100) {
      return {
        text: formatMsg(dict.spells.statusResist, { delta: val - 100 }),
        color: 'text-amber-600 dark:text-amber-300',
        inputColor: 'text-amber-600 dark:text-amber-300',
      };
    }
    if (val > 100) {
      return {
        text: formatMsg(dict.spells.statusWeak, { delta: val - 100 }),
        color: 'text-emerald-600 dark:text-emerald-400',
        inputColor: 'text-emerald-600 dark:text-emerald-400',
      };
    }
    return {
      text: dict.spells.statusNeutral,
      color: 'text-[var(--thl-text-muted)]',
      inputColor: 'text-[var(--thl-text)]',
    };
  };

  const renderElementalMatrix = (idPrefix: string, compactMobile = false) => (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col sm:flex-row sm:items-baseline gap-0.5 sm:gap-2 min-w-0">
          <span className="text-xs font-medium text-[var(--thl-text-muted)]">
            {dict.spells.matrixTitle}
          </span>
          <span className="hidden sm:inline text-[11px] text-[var(--thl-text-muted)]">
            · {dict.spells.matrixHint}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {HUNT_CREATURE_PRESETS.slice(0, 3).map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                setSelectedPresetId(preset.id);
                onChangeStats({
                  ...stats,
                  aoeTargets: preset.aoeTargets,
                  monsterMitigationPct: preset.monsterMitigationPct,
                  elementSensitivities: { ...preset.elementSensitivities },
                });
              }}
              className={`px-2 py-1 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                selectedPresetId === preset.id
                  ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] border-[var(--thl-accent)]'
                  : 'bg-[var(--thl-bg)] hover:bg-[var(--thl-card-high)] border-[var(--thl-border)] text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
              }`}
            >
              {preset.name}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setSelectedPresetId('');
              updateField('elementSensitivities', {
                ...NEUTRAL_ELEMENT_SENSITIVITIES,
              });
            }}
            className="px-2.5 py-1 rounded-md bg-[var(--thl-bg)] hover:bg-[var(--thl-card-high)] border border-[var(--thl-border)] text-[11px] font-medium text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] transition-colors whitespace-nowrap cursor-pointer"
          >
            {dict.spells.matrixNeutralBtn}
          </button>
          <button
            type="button"
            onClick={() => {
              setSelectedPresetId('');
              updateField('elementSensitivities', {
                ...EXAMPLE_CREATURE_SENSITIVITIES,
              });
            }}
            className="px-2.5 py-1 rounded-md bg-[var(--thl-bg)] hover:bg-[var(--thl-card-high)] border border-[var(--thl-border)] text-[11px] font-medium text-[var(--thl-accent)] transition-colors whitespace-nowrap cursor-pointer"
          >
            {dict.spells.matrixExampleBtn}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {BESTIARY_ELEMENT_ORDER.map(({ key, label, Icon, iconColor }) => {
          const val = stats.elementSensitivities[key] ?? 100;
          const status = getElementStatus(val);

          return (
            <div
              key={key}
              className={`bg-[var(--thl-bg)] border border-[var(--thl-border)] rounded-lg flex items-center justify-between gap-1.5 ${
                compactMobile ? 'px-2.5 py-2' : 'px-3 py-2.5'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${iconColor}`}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <label
                    htmlFor={`${idPrefix}-elem-${key}`}
                    className="block text-xs font-medium text-[var(--thl-text)] truncate"
                  >
                    {label}
                  </label>
                  <span
                    className={`block text-[11px] leading-tight truncate ${status.color}`}
                  >
                    {status.text}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <input
                  id={`${idPrefix}-elem-${key}`}
                  type="number"
                  min={0}
                  max={300}
                  value={val}
                  onChange={(e) => {
                    const nextVal = Math.min(
                      300,
                      Math.max(0, Number(e.target.value) || 0),
                    );
                    updateField('elementSensitivities', {
                      ...stats.elementSensitivities,
                      [key]: nextVal,
                    });
                  }}
                  className={`${
                    compactMobile ? 'w-11 h-8 px-1' : 'w-14 h-8 px-1.5'
                  } text-right rounded bg-[var(--thl-card)] border border-[var(--thl-border)] font-mono tabular-nums text-xs font-semibold focus:outline-none focus:border-[var(--thl-accent)] ${status.inputColor}`}
                />
                <span className="text-[11px] font-mono text-[var(--thl-text-muted)]">
                  %
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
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
            className="inline-flex items-center p-1 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)]"
            role="group"
            aria-label={dict.common.vocation}
          >
            {(['ms', 'ed', 'ek', 'rp'] as const).map((voc) => (
              <button
                key={voc}
                type="button"
                aria-pressed={stats.vocation === voc}
                onClick={() => handleVocationChange(voc)}
                className={`${
                  isMobile ? 'min-h-[36px] px-3' : 'min-h-[32px] px-3'
                } text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  stats.vocation === voc
                    ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] font-semibold'
                    : 'text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
                }`}
              >
                {VOCATION_META[voc].label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              onResetStats();
              setManualRotationIds(null);
            }}
            className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg bg-[var(--thl-bg)] hover:bg-[var(--thl-card-high)] border border-[var(--thl-border)] text-xs font-medium text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{dict.spells.resetBuild}</span>
          </button>
        </div>

        {/* Numeric Inputs Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-[var(--thl-text-muted)] truncate">
              {dict.spells.levelShortLabel}
            </span>
            <input
              id={`${idPrefix}-level`}
              type="number"
              min={1}
              value={stats.level}
              onChange={(e) =>
                updateField('level', Math.max(1, Number(e.target.value) || 1))
              }
              className={inputCls}
            />
          </label>

          {showMagicInput && (
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-[var(--thl-text-muted)] truncate">
                {dict.spells.mlShortLabel}
              </span>
              <input
                id={`${idPrefix}-ml`}
                type="number"
                min={0}
                value={stats.magicLevel}
                onChange={(e) =>
                  updateField(
                    'magicLevel',
                    Math.max(0, Number(e.target.value) || 0),
                  )
                }
                className={inputCls}
              />
            </label>
          )}

          {showMeleeInputs && (
            <>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium text-[var(--thl-text-muted)] truncate">
                  {dict.spells.meleeSkillLabel}
                </span>
                <input
                  id={`${idPrefix}-melee`}
                  type="number"
                  min={10}
                  value={stats.meleeSkill}
                  onChange={(e) =>
                    updateField(
                      'meleeSkill',
                      Math.max(10, Number(e.target.value) || 10),
                    )
                  }
                  className={inputCls}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium text-[var(--thl-text-muted)] truncate">
                  {dict.spells.weaponAtkLabel}
                </span>
                <input
                  id={`${idPrefix}-atk`}
                  type="number"
                  min={1}
                  value={stats.weaponAttack}
                  onChange={(e) =>
                    updateField(
                      'weaponAttack',
                      Math.max(1, Number(e.target.value) || 1),
                    )
                  }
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
              <input
                id={`${idPrefix}-dist`}
                type="number"
                min={10}
                value={stats.distanceSkill}
                onChange={(e) =>
                  updateField(
                    'distanceSkill',
                    Math.max(10, Number(e.target.value) || 10),
                  )
                }
                className={inputCls}
              />
            </label>
          )}

          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-[var(--thl-text-muted)] truncate">
              {dict.spells.critChanceLabel}
            </span>
            <input
              id={`${idPrefix}-crit`}
              type="number"
              min={0}
              max={100}
              value={stats.critChancePct}
              onChange={(e) =>
                updateField(
                  'critChancePct',
                  Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                )
              }
              className={inputCls}
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-[var(--thl-text-muted)] truncate">
              {dict.spells.aoeTargetsLabel}
            </span>
            <input
              id={`${idPrefix}-targets`}
              type="number"
              min={1}
              max={20}
              value={stats.aoeTargets}
              onChange={(e) =>
                updateField(
                  'aoeTargets',
                  Math.min(20, Math.max(1, Number(e.target.value) || 1)),
                )
              }
              className={inputCls}
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-[var(--thl-text-muted)] truncate">
              {dict.spells.wheelLabel}
            </span>
            <input
              id={`${idPrefix}-wheel`}
              type="number"
              min={0}
              max={100}
              value={stats.wheelBonusPct}
              onChange={(e) =>
                updateField(
                  'wheelBonusPct',
                  Math.max(0, Number(e.target.value) || 0),
                )
              }
              className={inputCls}
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-[var(--thl-text-muted)] truncate">
              {dict.spells.mitigationLabel}
            </span>
            <input
              id={`${idPrefix}-mit`}
              type="number"
              min={0}
              max={80}
              value={stats.monsterMitigationPct}
              onChange={(e) =>
                updateField(
                  'monsterMitigationPct',
                  Math.min(80, Math.max(0, Number(e.target.value) || 0)),
                )
              }
              className={inputCls}
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-[var(--thl-text-muted)] truncate">
              {dict.spells.critExtraLabel}
            </span>
            <input
              id={`${idPrefix}-crit-extra`}
              type="number"
              min={0}
              value={stats.critExtraDmgPct}
              onChange={(e) =>
                updateField(
                  'critExtraDmgPct',
                  Math.max(0, Number(e.target.value) || 0),
                )
              }
              className={inputCls}
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-[var(--thl-text-muted)] truncate">
              {dict.spells.serverScaleLabel}
            </span>
            <input
              id={`${idPrefix}-srv`}
              type="number"
              min={10}
              max={300}
              value={stats.serverMultiplierPct}
              onChange={(e) =>
                updateField(
                  'serverMultiplierPct',
                  Math.max(10, Number(e.target.value) || 100),
                )
              }
              className={inputCls}
            />
          </label>

          <label className="flex flex-col gap-1 col-span-2">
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
        </div>

        {/* EK Weapon Elemental Conversion */}
        {stats.vocation === 'ek' && (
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
      </div>
    );
  };

  const renderRtcPanel = (idPrefix: string, isMobile = false) => (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-display text-lg font-semibold text-[var(--thl-text)] leading-tight">
            {dict.spells.rtcTitle}
          </h2>
          <p className="text-[13px] text-[var(--thl-text-muted)] mt-0.5">
            {rotationMode === 'rtc'
              ? dict.spells.rtcSubtitle
              : dict.spells.fixedSubtitle}
          </p>
        </div>
        <Timer
          className="w-5 h-5 text-[var(--thl-accent)] shrink-0 mt-0.5"
          aria-hidden="true"
        />
      </div>

      {/* Mode Switch + Auto Best DPS */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] w-full"
          role="group"
          aria-label={dict.spells.rtcTitle}
        >
          <button
            type="button"
            aria-pressed={rotationMode === 'rtc'}
            onClick={() => setRotationMode('rtc')}
            className={`min-h-[34px] px-2.5 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              rotationMode === 'rtc'
                ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] font-semibold'
                : 'text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
            }`}
          >
            {dict.spells.modeRtc}
          </button>
          <button
            type="button"
            aria-pressed={rotationMode === 'fixed'}
            onClick={() => setRotationMode('fixed')}
            className={`min-h-[34px] px-2.5 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              rotationMode === 'fixed'
                ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] font-semibold'
                : 'text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
            }`}
          >
            {dict.spells.modeFixed}
          </button>
        </div>

        <div className="flex items-center justify-between w-full">
          {manualRotationIds !== null ? (
            <button
              type="button"
              onClick={() => setManualRotationIds(null)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--thl-accent)] hover:underline cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{dict.spells.applyBestDps}</span>
            </button>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{dict.spells.autoBestDps}</span>
            </span>
          )}
        </div>
      </div>

      {/* 4 Priority Slots */}
      <div className="flex flex-col gap-2">
        {rotationIds.map((slotId, idx) => {
          const isOptional = idx > 0;
          const upDisabled = idx === 0 || (idx === 1 && slotId === 'none');
          const downDisabled =
            idx === rotationIds.length - 1 ||
            (idx === 0 && rotationIds[1] === 'none');

          return (
            <div
              key={idx}
              className="flex items-center justify-between gap-2"
            >
              <span
                className={`font-mono text-xs tabular-nums w-6 shrink-0 ${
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
                  slotId && (isOptional || slotId !== 'none')
                    ? slotId
                    : vocationSpells[0]?.id ?? ''
                }
                onChange={(e) => {
                  const next = [...rotationIds];
                  next[idx] = e.target.value;
                  setManualRotationIds(next);
                }}
                className={`flex-1 min-w-0 ${
                  isMobile ? 'min-h-[44px]' : 'min-h-[40px]'
                } rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-[13px] px-2.5 text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]`}
              >
                {isOptional && (
                  <option value="none">{dict.spells.slotOptionalEmpty}</option>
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
                  onClick={() => moveRotationSlot(idx, -1)}
                  aria-label={formatMsg(dict.spells.moveSlotUp, {
                    index: idx + 1,
                  })}
                  className="p-1.5 rounded text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] disabled:opacity-30 cursor-pointer disabled:cursor-default"
                >
                  <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  disabled={downDisabled}
                  onClick={() => moveRotationSlot(idx, 1)}
                  aria-label={formatMsg(dict.spells.moveSlotDown, {
                    index: idx + 1,
                  })}
                  className="p-1.5 rounded text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] disabled:opacity-30 cursor-pointer disabled:cursor-default"
                >
                  <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Fixed Mode Human Delay */}
      {rotationMode === 'fixed' && (
        <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--thl-border)]">
          <div className="min-w-0">
            <label
              htmlFor={`${idPrefix}-human-delay`}
              className="block text-xs font-medium text-[var(--thl-text-muted)]"
            >
              {dict.spells.humanDelayLabel}
            </label>
            <span className="block text-[11px] text-[var(--thl-text-muted)]">
              {dict.spells.humanDelayHint}
            </span>
          </div>
          <input
            id={`${idPrefix}-human-delay`}
            type="number"
            min={0}
            max={2}
            step={0.1}
            value={humanDelaySec}
            onChange={(e) =>
              setHumanDelaySec(
                Math.min(2, Math.max(0, Number(e.target.value) || 0)),
              )
            }
            className="w-16 h-9 px-2 text-right rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono tabular-nums text-xs text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)] shrink-0"
          />
        </div>
      )}

      {/* Cooldown / Starvation / Efficiency Alert Banner */}
      {rotationMode === 'rtc' && localizedRtcWarnings.starvationMsg && (
        <div className="p-3 rounded-lg bg-[var(--thl-bg)] border border-amber-500/60 text-xs flex flex-col gap-2">
          <div className="flex items-start gap-2">
            <AlertTriangle
              className="w-4 h-4 text-amber-500 dark:text-amber-400 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span className="text-[var(--thl-text)] leading-relaxed">
              {localizedRtcWarnings.starvationMsg}
            </span>
          </div>
          <button
            type="button"
            onClick={applySuggestedRtcOrder}
            className="self-start px-3 py-1.5 rounded-md bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            {dict.spells.autoFixOrder}
          </button>
        </div>
      )}

      {rotationMode === 'rtc' &&
        !localizedRtcWarnings.starvationMsg &&
        localizedRtcWarnings.efficiencyMsg && (
          <div className="p-3 rounded-lg bg-[var(--thl-bg)] border border-amber-500/50 text-xs flex items-start gap-2">
            <AlertTriangle
              className="w-4 h-4 text-amber-500 dark:text-amber-400 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span className="text-[var(--thl-text)] leading-relaxed">
              {localizedRtcWarnings.efficiencyMsg}
            </span>
          </div>
        )}

      {rotationMode === 'fixed' && localizedFixedConflictMsg && (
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

      {/* Editable Rune Prices */}
      {stats.vocation !== 'ek' && (
        <div className="pt-3 border-t border-[var(--thl-border)] flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--thl-text-muted)]">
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
          <div className="grid grid-cols-2 gap-2">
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
                className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs"
              >
                <span className="text-[var(--thl-text-muted)]">{label}</span>
                <input
                  id={`${idPrefix}-rune-${key}`}
                  type="number"
                  min={0}
                  value={stats.runePrices[key]}
                  onChange={(e) =>
                    updateField('runePrices', {
                      ...stats.runePrices,
                      [key]: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-14 text-right bg-transparent border-0 p-0 font-mono text-xs font-semibold tabular-nums text-[var(--thl-text)] focus:outline-none"
                />
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Result Panel */}
      <div className="pt-3 border-t border-[var(--thl-border)] flex flex-col gap-1.5 tabular-nums">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[13px] text-[var(--thl-text-muted)]">
            {dict.spells.kpiRealDps}
          </span>
          <span className="font-mono text-[22px] leading-tight font-semibold text-[var(--thl-accent)]">
            {formatNumber(activeSimSummary.dpsAoe, 0, locale)}{' '}
            {dict.spells.dpsUnit}
          </span>
        </div>

        <div className="flex justify-between text-[13px]">
          <span className="text-[var(--thl-text-muted)]">
            {dict.spells.kpiManaPerHour}
          </span>
          <span className="font-mono text-[var(--thl-text)]">
            {formatNumber(activeSimSummary.manaPerHour, 0, locale)}
          </span>
        </div>

        <div className="flex justify-between text-[13px]">
          <span className="text-[var(--thl-text-muted)]">
            {dict.spells.kpiManaCostPerHour}
          </span>
          <span className="font-mono text-[var(--thl-text)]">
            {formatNumber(activeSimSummary.manaGpPerHour, 0, locale)}{' '}
            {dict.spells.gpUnit}
          </span>
        </div>

        <div className="flex justify-between text-[13px]">
          <span className="text-[var(--thl-text-muted)]">
            {dict.spells.kpiRuneCostPerHour}
          </span>
          <span className="font-mono text-[var(--thl-text)]">
            {formatNumber(activeSimSummary.runeGpPerHour, 0, locale)}{' '}
            {dict.spells.gpUnit}
          </span>
        </div>

        <div className="flex justify-between items-baseline pt-2 mt-1 border-t border-[var(--thl-border)] text-base font-semibold">
          <span className="text-[var(--thl-text)]">
            {dict.spells.kpiTotalCostPerHour}
          </span>
          <span className="font-mono text-[var(--thl-accent)]">
            {formatNumber(activeSimSummary.totalGpPerHour, 0, locale)}{' '}
            {dict.spells.gpUnit}
          </span>
        </div>
      </div>

      {/* Collapsible Turn Breakdown & Timeline */}
      <details className="group pt-2 border-t border-[var(--thl-border)]">
        <summary className="flex items-center justify-between cursor-pointer list-none text-xs font-medium text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] py-1">
          <span>{dict.spells.detailsSummary}</span>
          <ChevronDown
            className="w-4 h-4 transition-transform duration-150 group-open:rotate-180"
            aria-hidden="true"
          />
        </summary>

        {rotationMode === 'rtc' ? (
          <div className="mt-2.5 flex flex-col gap-3">
            {/* 1-Hour Share */}
            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-[var(--thl-text-muted)]">
                {dict.spells.breakdownTitle}
              </span>
              <div className="divide-y divide-[var(--thl-border)] rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] px-3">
                {rtcResult.slotBreakdown.map((item) => (
                  <div
                    key={item.spell.id}
                    className="py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-[var(--thl-text)] truncate">
                        {item.slotIndex + 1}º {item.spell.incantation}
                      </p>
                      <p className="text-[11px] text-[var(--thl-text-muted)] font-mono tabular-nums truncate">
                        {item.isStarved
                          ? formatMsg(dict.spells.blockedByLabel, {
                              spell:
                                item.starvedBySpell ??
                                dict.spells.superiorPriority,
                            })
                          : formatMsg(dict.spells.castsPerHourLabel, {
                              casts: formatNumber(
                                item.castsPerHour,
                                0,
                                locale,
                              ),
                            })}
                      </p>
                    </div>
                    <span
                      className={`font-mono tabular-nums font-semibold shrink-0 ${
                        item.isStarved
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {formatNumber(item.damageSharePct, 1, locale)}%
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Opening Turns */}
            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-[var(--thl-text-muted)]">
                {dict.spells.timelineTitle}
              </span>
              <div className="divide-y divide-[var(--thl-border)] rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] px-3">
                {rtcResult.timeline.slice(0, 6).map((ev, i) => (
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
    rotationMode,
    humanDelaySec,
    aoeTargets: stats.aoeTargets,
    monsterMitigationPct: stats.monsterMitigationPct,
    creaturePresetId: selectedPresetId,
    elementSensitivities: stats.elementSensitivities,
    rotationIds: rotationIds.slice(0, 10),
    runePrices: stats.runePrices,
    dpsAoe: Math.round(activeSimSummary.dpsAoe),
    totalGpPerHour: Math.round(activeSimSummary.totalGpPerHour),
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
    setSelectedSimId(sim.simId);
    setRotationMode(p.rotationMode);
    setHumanDelaySec(p.humanDelaySec);
    setSelectedPresetId(p.creaturePresetId || '');
    setManualRotationIds(
      p.rotationIds.length > 0 ? p.rotationIds : null,
    );
    onChangeStats({
      ...stats,
      aoeTargets: p.aoeTargets,
      monsterMitigationPct: p.monsterMitigationPct,
      elementSensitivities: { ...p.elementSensitivities },
      runePrices: { ...p.runePrices },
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
              { id: 'rtc', label: dict.spells.mobileTabs.rtc },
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
              <span className="text-xs font-medium text-[var(--thl-text-muted)]">
                {VOCATION_META[stats.vocation].label} ·{' '}
                {dict.spells.levelShortPrefix} {stats.level}
              </span>
              {renderSortSelect('m-spell-sort')}
            </div>

            {computedSpells.map((row) => {
              const isLocked = row.spell.minLevel > stats.level;
              return (
                <article
                  key={row.spell.id}
                  className={`p-4 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] flex flex-col gap-1.5 ${
                    isLocked ? 'opacity-60' : ''
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-semibold text-[15px] text-[var(--thl-text)] truncate">
                      {row.spell.name}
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
            })}
          </div>
        )}

        {/* Mobile Panel 3: RTC Caster */}
        {mobileTab === 'rtc' && (
          <section className="p-4 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)]">
            {renderRtcPanel('m-rtc', true)}
          </section>
        )}
      </div>

      {/* ==================== DESKTOP VIEW (>= md): 8/4 SPLIT ==================== */}
      <div className="hidden md:grid md:grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column (8 cols): Bloco A + Bloco B */}
        <div className="lg:col-span-8 flex flex-col gap-6 min-w-0">
          {/* Bloco A — Personagem & Criatura */}
          <details
            open
            className="group rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-6"
          >
            <summary className="flex items-center justify-between cursor-pointer list-none gap-4">
              <div className="min-w-0">
                <h1 className="font-display text-lg font-semibold text-[var(--thl-text)] leading-tight">
                  {dict.spells.blockATitle}
                </h1>
                <p className="text-[13px] text-[var(--thl-text-muted)] mt-0.5">
                  {dict.spells.blockASubtitle}
                </p>
              </div>
              <ChevronDown
                className="w-5 h-5 text-[var(--thl-text-muted)] shrink-0 transition-transform duration-150 group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>

            <div className="mt-4 pt-4 border-t border-[var(--thl-border)] flex flex-col gap-5">
              {renderAttributesFields('d-attr', false)}
              <div className="pt-4 border-t border-[var(--thl-border)]">
                {renderElementalMatrix('d-mat', false)}
              </div>
            </div>
          </details>

          {/* Bloco B — Magias e Runas */}
          <details
            open
            className="group rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-6"
          >
            <summary className="flex items-center justify-between cursor-pointer list-none gap-4">
              <div className="min-w-0">
                <h2 className="font-display text-lg font-semibold text-[var(--thl-text)] leading-tight">
                  {dict.spells.blockBTitle}
                </h2>
                <p className="text-[13px] text-[var(--thl-text-muted)] mt-0.5">
                  {dict.spells.blockBSubtitle}
                </p>
              </div>
              <ChevronDown
                className="w-5 h-5 text-[var(--thl-text-muted)] shrink-0 transition-transform duration-150 group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>

            <div className="mt-4 pt-4 border-t border-[var(--thl-border)] flex flex-col gap-3">
              <div className="flex items-center justify-between gap-4">
                <span className="text-xs text-[var(--thl-text-muted)]">
                  {VOCATION_META[stats.vocation].label} ·{' '}
                  {dict.spells.levelShortPrefix} {stats.level} ·{' '}
                  {stats.aoeTargets}{' '}
                  {stats.aoeTargets === 1
                    ? dict.common.targetSingular
                    : dict.common.targetPlural}
                </span>
                {renderSortSelect('d-spell-sort')}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--thl-border)] text-xs font-medium text-[var(--thl-text-muted)]">
                      <th className="py-2.5 pr-3 whitespace-nowrap">
                        {dict.spells.colSpellRune}
                      </th>
                      <th className="py-2.5 px-2.5 text-right whitespace-nowrap">
                        {dict.spells.colMinMax}
                      </th>
                      <th className="py-2.5 px-2.5 text-right whitespace-nowrap">
                        {dict.spells.colAvgCrit}
                      </th>
                      <th className="py-2.5 px-2.5 text-right whitespace-nowrap">
                        {dict.spells.colDpsBox}
                      </th>
                      <th className="py-2.5 px-2.5 text-right whitespace-nowrap">
                        {dict.spells.colDmgMana}
                      </th>
                      <th className="py-2.5 px-2.5 text-right whitespace-nowrap">
                        {dict.spells.colGp1k}
                      </th>
                      <th className="py-2.5 pl-2.5 text-right whitespace-nowrap">
                        {dict.spells.colBaseSource}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--thl-border)] font-mono text-xs tabular-nums">
                    {computedSpells.map((row) => {
                      const isLocked = row.spell.minLevel > stats.level;

                      return (
                        <tr
                          key={row.spell.id}
                          className={`transition-colors hover:bg-[var(--thl-card-high)]/60 ${
                            isLocked ? 'opacity-50' : ''
                          }`}
                        >
                          <td className="py-2.5 pr-3 font-sans min-w-[210px]">
                            <div className="flex items-baseline gap-1.5">
                              <span className="text-[13px] font-medium text-[var(--thl-text)]">
                                {row.spell.name}
                              </span>
                              <span className="text-[11px] text-[var(--thl-text-muted)]">
                                · {row.spell.incantation}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--thl-text-muted)] mt-0.5">
                              <span>
                                {row.effectiveElementLabel} (
                                {formatNumber(
                                  row.elementSensitivityPct,
                                  0,
                                  locale,
                                )}
                                %)
                              </span>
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
                          </td>

                          <td className="py-2.5 px-2.5 text-right whitespace-nowrap text-[var(--thl-text)]">
                            {formatNumber(row.finalMin, 0, locale)}~
                            {formatNumber(row.finalMax, 0, locale)}
                          </td>

                          <td className="py-2.5 px-2.5 text-right whitespace-nowrap font-semibold text-[var(--thl-text)]">
                            {formatNumber(row.expectedWithCrit, 0, locale)}
                            {!row.spell.isAoE && (
                              <span className="block font-sans text-[10px] font-normal text-[var(--thl-text-muted)]">
                                {dict.spells.singleTargetNote}
                              </span>
                            )}
                          </td>

                          <td className="py-2.5 px-2.5 text-right whitespace-nowrap font-semibold text-[var(--thl-accent)]">
                            {formatNumber(row.dpsTotal, 0, locale)}
                          </td>

                          <td className="py-2.5 px-2.5 text-right whitespace-nowrap text-[var(--thl-text)]">
                            {row.spell.manaCost > 0
                              ? formatNumber(row.damagePerMana, 1, locale)
                              : '—'}
                          </td>

                          <td className="py-2.5 px-2.5 text-right whitespace-nowrap text-[var(--thl-text)]">
                            {row.totalCastCostGp > 0
                              ? `${formatNumber(row.gpPer1kDamage, 0, locale)} ${dict.spells.gpUnit}`
                              : '—'}
                          </td>

                          <td className="py-2.5 pl-2.5 text-right whitespace-nowrap text-[var(--thl-text)]">
                            <span>{row.spell.basePower ?? '—'}</span>{' '}
                            <span
                              className="text-[var(--thl-text-muted)]"
                              aria-hidden="true"
                            >
                              ·
                            </span>{' '}
                            <span className="font-sans">
                              {renderSourceAnchor(row.spell.sourceUrl)}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </details>
        </div>

        {/* Right Column (4 cols, Sticky): Bloco C — RTC Caster 0ms */}
        <aside className="lg:col-span-4 lg:sticky lg:top-6 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-6">
          {renderRtcPanel('d-rtc', false)}
        </aside>
      </div>
    </div>
  );
}
