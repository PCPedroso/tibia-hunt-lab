'use client';

import { useMemo, useState } from 'react';
import Image from 'next/image';
import {
  Droplet,
  Heart,
  Plus,
  RotateCcw,
  Scale,
  Search,
  Trash2,
} from 'lucide-react';
import {
  DEFAULT_POTIONS,
  type PotionItem,
  type VocationKey,
  computePotionMetrics,
  formatDurationSeconds,
  formatNumber,
  formatUnitCost,
} from '@/lib/potions';
import { PotionVialThumb } from '@/components/PotionVialThumb';
import { ImbuementsEconomyPanel } from '@/components/ImbuementsEconomyPanel';
import { SavedSimulationsBar } from '@/components/SavedSimulationsBar';
import { useUserSettings } from '@/hooks/useUserSettings';
import { useI18n } from '@/lib/i18n/context';
import { formatGoldByPreference } from '@/lib/userSettings';
import type { SubscriptionPlan } from '@/lib/plans';
import type {
  SavedSimulation,
  SuppliesSimPayload,
} from '@/lib/firebase/workspaceSync';

interface SuppliesLabProps {
  potions: PotionItem[];
  onUpdatePotion: (
    id: string,
    updates: Partial<
      Pick<PotionItem, 'priceGp' | 'manaMin' | 'manaMax' | 'hpMin' | 'hpMax'>
    >,
  ) => void;
  onRemoveCustomPotion: (id: string) => void;
  onResetDefaults: () => void;
  onOpenNewPotionModal: () => void;
  isSignedIn: boolean;
  plan: SubscriptionPlan;
  simulations: SavedSimulation[];
  onSaveSimulation: (
    tool: 'supplies',
    title: string,
    summaryMetric: string,
    payload: SuppliesSimPayload,
    existingSim?: SavedSimulation,
  ) => Promise<SavedSimulation | void>;
  onDeleteSimulation: (simId: string) => Promise<void>;
  onRequireAuth: () => void;
  onOpenPlans: () => void;
}

type SuppliesMainTab = 'imbuements' | 'potions';
type SuppliesSubTab = 'calc' | 'table' | 'cap';
type PriceSource = 'npc' | 'market';
type CapSimMode = 'by-cap' | 'by-target';

export function SuppliesLab({
  potions,
  onUpdatePotion,
  onRemoveCustomPotion,
  onResetDefaults,
  onOpenNewPotionModal,
  isSignedIn,
  plan,
  simulations,
  onSaveSimulation,
  onDeleteSimulation,
  onRequireAuth,
  onOpenPlans,
}: SuppliesLabProps) {
  const { locale, dict, formatMsg } = useI18n();
  const { settings: userSettings } = useUserSettings();
  const [mainTab, setMainTab] = useState<SuppliesMainTab>('imbuements');
  const [subTab, setSubTab] = useState<SuppliesSubTab>('calc');
  const [selectedSimId, setSelectedSimId] = useState<string | null>(null);

  // Panel 1: Calculadora Rápida state
  const [calcPotionId, setCalcPotionId] = useState<string>('great-mana-potion');
  const [calcQty, setCalcQty] = useState<number>(600);
  const [priceSource, setPriceSource] = useState<PriceSource>(
    userSettings.defaultSupplyPriceSource,
  );
  const [customUnitPrice, setCustomUnitPrice] = useState<number | null>(null);
  const [appliedShortName, setAppliedShortName] = useState<string | null>(null);

  // Panel 2: Comparativo NPC/Market state
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [vocationFilter, setVocationFilter] = useState<VocationKey>('all');

  // Panel 3: Simulador de Carga/Cap state
  const [capMode, setCapMode] = useState<CapSimMode>('by-cap');
  const [capOz, setCapOz] = useState<number>(3200);
  const [huntHours, setHuntHours] = useState<number>(2);
  const [targetPoints, setTargetPoints] = useState<number>(100_000);
  const [simPotionAId, setSimPotionAId] = useState<string>(
    'great-mana-potion',
  );
  const [simPotionBId, setSimPotionBId] = useState<string>(
    'ultimate-mana-potion',
  );

  const npcBaselineById = useMemo(
    () => new Map(DEFAULT_POTIONS.map((p) => [p.id, p.priceGp])),
    [],
  );

  // Highlight KPIs
  const summaryStats = useMemo(() => {
    const withMetrics = potions.map((potion) => ({
      potion,
      metrics: computePotionMetrics(potion),
    }));

    const bestMana = withMetrics
      .filter((x) => x.metrics.costPerMana !== null)
      .sort(
        (a, b) =>
          (a.metrics.costPerMana ?? Infinity) -
          (b.metrics.costPerMana ?? Infinity),
      )[0];

    const bestHealth = withMetrics
      .filter((x) => x.metrics.costPerHp !== null)
      .sort(
        (a, b) =>
          (a.metrics.costPerHp ?? Infinity) -
          (b.metrics.costPerHp ?? Infinity),
      )[0];

    const bestOz = [...withMetrics].sort(
      (a, b) => b.metrics.pointsPerOz - a.metrics.pointsPerOz,
    )[0];

    return { bestMana, bestHealth, bestOz };
  }, [potions]);

  // Panel 1 computations
  const calcPotion = useMemo(
    () => potions.find((p) => p.id === calcPotionId) ?? potions[0],
    [potions, calcPotionId],
  );
  const calcMetrics = useMemo(
    () => computePotionMetrics(calcPotion),
    [calcPotion],
  );

  const npcPrice = npcBaselineById.get(calcPotion.id) ?? calcPotion.priceGp;
  const effectiveUnitPrice =
    customUnitPrice !== null
      ? customUnitPrice
      : priceSource === 'npc'
        ? npcPrice
        : calcPotion.priceGp;

  const safeQty = Math.max(0, calcQty);
  const totalInvestmentGp = safeQty * effectiveUnitPrice;
  const totalManaRecovered = safeQty * calcMetrics.avgMana;
  const totalHpRecovered = safeQty * calcMetrics.avgHp;
  const totalCombinedPts = safeQty * calcMetrics.avgCombined;
  const totalWeightOz = safeQty * calcPotion.weightOz;
  const effectiveCostPerPoint =
    calcMetrics.avgCombined > 0
      ? effectiveUnitPrice / calcMetrics.avgCombined
      : null;

  const handleSelectCalcPotion = (id: string) => {
    setCalcPotionId(id);
    setCustomUnitPrice(null);
    setAppliedShortName(null);
  };

  const handleSelectPriceSource = (src: PriceSource) => {
    setPriceSource(src);
    setCustomUnitPrice(null);
    setAppliedShortName(null);
  };

  const handleApplyCalcPriceToTable = () => {
    onUpdatePotion(calcPotion.id, { priceGp: Math.max(0, effectiveUnitPrice) });
    setCustomUnitPrice(null);
    setAppliedShortName(calcPotion.shortName);
  };

  // Panel 2 filtering
  const filteredPotions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return potions
      .map((potion) => ({
        potion,
        metrics: computePotionMetrics(potion),
        npcPrice: npcBaselineById.get(potion.id) ?? potion.priceGp,
      }))
      .filter(({ potion }) => {
        if (
          vocationFilter !== 'all' &&
          !potion.vocationTags.includes(vocationFilter)
        ) {
          return false;
        }
        if (q) {
          const hay = `${potion.name} ${potion.shortName} ${potion.vocations.join(' ')}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort(
        (a, b) =>
          (a.metrics.costPerPoint ?? Infinity) -
          (b.metrics.costPerPoint ?? Infinity),
      );
  }, [potions, searchQuery, vocationFilter, npcBaselineById]);

  const formatVocationLabel = (potion: PotionItem) => {
    if (potion.isCustom) return dict.supplies.vocationCustom;
    const hasM = potion.vocationTags.includes('mage');
    const hasK = potion.vocationTags.includes('knight');
    const hasP = potion.vocationTags.includes('paladin');
    const hasMonk = potion.vocationTags.includes('monk');
    if (hasM && hasK && hasP && hasMonk) return dict.supplies.vocationAll;
    const parts: string[] = [];
    if (hasM) parts.push('MS · ED');
    if (hasK) parts.push('EK');
    if (hasP) parts.push('RP');
    if (hasMonk) parts.push('EM');
    return parts.join(' · ');
  };

  // Panel 3 computations
  const simPotionA = useMemo(
    () => potions.find((p) => p.id === simPotionAId) ?? potions[0],
    [potions, simPotionAId],
  );
  const simPotionB = useMemo(
    () =>
      potions.find((p) => p.id === simPotionBId) ?? potions[1] ?? potions[0],
    [potions, simPotionBId],
  );

  const computeCapSlot = (potion: PotionItem) => {
    const metrics = computePotionMetrics(potion);
    const safeOz = Math.max(1, capOz);
    const safeHours = Math.max(0.25, huntHours);
    const weight = potion.weightOz > 0 ? potion.weightOz : 1;

    const flasks =
      capMode === 'by-cap'
        ? Math.floor(safeOz / weight)
        : metrics.avgCombined > 0
          ? Math.ceil(Math.max(0, targetPoints) / metrics.avgCombined)
          : 0;

    const totalPts = flasks * metrics.avgCombined;
    const totalMana = flasks * metrics.avgMana;
    const totalHp = flasks * metrics.avgHp;
    const totalCostGp = flasks * potion.priceGp;
    const totalWeightOz = flasks * weight;
    const ptsPerHour = Math.round(totalPts / safeHours);

    return {
      potion,
      metrics,
      flasks,
      totalPts,
      totalMana,
      totalHp,
      totalCostGp,
      totalWeightOz,
      ptsPerHour,
      totalSeconds: flasks,
    };
  };

  const simResA = computeCapSlot(simPotionA);
  const simResB = computeCapSlot(simPotionB);
  const gpDiff = simResB.totalCostGp - simResA.totalCostGp;
  const ptsDiff = simResA.totalPts - simResB.totalPts;

  const formatRecoveryDisplay = () => {
    if (totalManaRecovered > 0 && totalHpRecovered > 0) {
      return `${formatNumber(totalManaRecovered, 0, locale)} ${dict.common.manaUnit} · ${formatNumber(totalHpRecovered, 0, locale)} ${dict.common.hpUnit}`;
    }
    if (totalHpRecovered > 0) {
      return `${formatNumber(totalHpRecovered, 0, locale)} ${dict.common.hpUnit}`;
    }
    return `${formatNumber(totalManaRecovered, 0, locale)} ${dict.common.manaUnit}`;
  };

  const buildSuppliesPayload = (): SuppliesSimPayload => ({
    calcPotionId: calcPotion.id,
    calcQty: safeQty,
    priceSource,
    customUnitPrice: customUnitPrice !== null ? customUnitPrice : -1,
    capMode,
    capOz,
    huntHours,
    targetPoints,
    simPotionAId: simPotionA.id,
    simPotionBId: simPotionB.id,
  });

  const handleSaveNewSim = async (title: string) => {
    const payload = buildSuppliesPayload();
    const summaryMetric = `${safeQty}× ${calcPotion.shortName} · ${formatGoldByPreference(totalInvestmentGp, userSettings.goldFormat, locale)}`;
    const saved = await onSaveSimulation('supplies', title, summaryMetric, payload);
    if (saved) setSelectedSimId(saved.simId);
  };

  const handleOverwriteSim = async (sim: SavedSimulation, title: string) => {
    const payload = buildSuppliesPayload();
    const summaryMetric = `${safeQty}× ${calcPotion.shortName} · ${formatGoldByPreference(totalInvestmentGp, userSettings.goldFormat, locale)}`;
    const saved = await onSaveSimulation(
      'supplies',
      title,
      summaryMetric,
      payload,
      sim,
    );
    if (saved) setSelectedSimId(saved.simId);
  };

  const handleLoadSim = (sim: SavedSimulation) => {
    const p = sim.payload as SuppliesSimPayload;
    setSelectedSimId(sim.simId);
    setCalcPotionId(p.calcPotionId);
    setCalcQty(p.calcQty);
    setPriceSource(p.priceSource);
    setCustomUnitPrice(p.customUnitPrice >= 0 ? p.customUnitPrice : null);
    setCapMode(p.capMode);
    setCapOz(p.capOz);
    setHuntHours(p.huntHours);
    setTargetPoints(p.targetPoints);
    setSimPotionAId(p.simPotionAId);
    setSimPotionBId(p.simPotionBId);
  };

  const handleDeleteSim = async (simId: string) => {
    await onDeleteSimulation(simId);
    if (selectedSimId === simId) setSelectedSimId(null);
  };

  return (
    <div className="flex flex-col gap-4 md:gap-6">
      {/* Desktop Page Heading & Primary Action */}
      <div className="hidden md:flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-2xl leading-[30px] font-semibold tracking-[-0.015em] text-[var(--thl-text)]">
            {dict.supplies.pageTitle}
          </h1>
          <p className="text-sm text-[var(--thl-text-muted)]">
            {dict.supplies.pageSubtitle}
          </p>
        </div>

        {mainTab === 'potions' && (
          <button
            type="button"
            onClick={onOpenNewPotionModal}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-sm font-semibold hover:opacity-90 transition-opacity duration-100 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>{dict.supplies.newPotionCta}</span>
          </button>
        )}
      </div>

      {/* Level-1 Primary Tool Tabs (Imbuements vs Poções) */}
      <div
        role="tablist"
        aria-label={dict.supplies.pageTitle}
        className="grid grid-cols-2 md:inline-flex md:self-start gap-1 p-1 rounded-lg bg-[var(--thl-card)] border border-[var(--thl-border)]"
      >
        {(
          [
            {
              id: 'imbuements',
              desktop: dict.supplies.tabImbuementsDesktop,
              mobile: dict.supplies.tabImbuementsMobile,
            },
            {
              id: 'potions',
              desktop: dict.supplies.tabPotions,
              mobile: dict.supplies.tabPotions,
            },
          ] as const
        ).map((t) => {
          const selected = mainTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setMainTab(t.id)}
              className={`min-h-[44px] md:min-h-[40px] px-3 md:px-6 py-1.5 rounded text-xs md:text-sm font-medium transition-colors duration-100 cursor-pointer whitespace-nowrap truncate ${
                selected
                  ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] font-semibold'
                  : 'text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
              }`}
            >
              <span className="md:hidden">{t.mobile}</span>
              <span className="hidden md:inline">{t.desktop}</span>
            </button>
          );
        })}
      </div>

      {/* PRIMARY VIEW 1: Imbuements (Gold vs Gold Token) */}
      {mainTab === 'imbuements' && <ImbuementsEconomyPanel />}

      {/* PRIMARY VIEW 2: Poções */}
      {mainTab === 'potions' && (
        <div className="flex flex-col gap-4 md:gap-6">
          {/* 3 Fixed Highlight KPIs */}
          <section aria-label={dict.supplies.ariaKpis}>
            {/* Mobile compact 3-col KPI strip */}
            <div className="grid grid-cols-3 gap-1.5 md:hidden">
          <div className="p-2.5 rounded-lg bg-[var(--thl-card)] border border-[var(--thl-border)]">
            <span className="block text-[11px] font-medium text-[var(--thl-text-muted)]">
              {dict.supplies.kpiBestManaMobile}
            </span>
            <span className="block font-mono text-base font-semibold tabular-nums text-[var(--thl-accent)] mt-0.5">
              {summaryStats.bestMana?.metrics.costPerMana !== null &&
              summaryStats.bestMana?.metrics.costPerMana !== undefined
                ? formatNumber(
                    summaryStats.bestMana.metrics.costPerMana,
                    2,
                    locale,
                  )
                : '—'}
            </span>
            <span className="block text-[11px] text-[var(--thl-text-muted)] truncate">
              {summaryStats.bestMana?.potion.shortName ?? '—'}
            </span>
          </div>

          <div className="p-2.5 rounded-lg bg-[var(--thl-card)] border border-[var(--thl-border)]">
            <span className="block text-[11px] font-medium text-[var(--thl-text-muted)]">
              {dict.supplies.kpiBestHpMobile}
            </span>
            <span className="block font-mono text-base font-semibold tabular-nums text-[var(--thl-text)] mt-0.5">
              {summaryStats.bestHealth?.metrics.costPerHp !== null &&
              summaryStats.bestHealth?.metrics.costPerHp !== undefined
                ? formatNumber(
                    summaryStats.bestHealth.metrics.costPerHp,
                    2,
                    locale,
                  )
                : '—'}
            </span>
            <span className="block text-[11px] text-[var(--thl-text-muted)] truncate">
              {summaryStats.bestHealth?.potion.shortName ?? '—'}
            </span>
          </div>

          <div className="p-2.5 rounded-lg bg-[var(--thl-card)] border border-[var(--thl-border)]">
            <span className="block text-[11px] font-medium text-[var(--thl-text-muted)]">
              {dict.supplies.kpiBestDensityMobile}
            </span>
            <span className="block font-mono text-base font-semibold tabular-nums text-[var(--thl-text)] mt-0.5">
              {summaryStats.bestOz
                ? formatNumber(summaryStats.bestOz.metrics.pointsPerOz, 1, locale)
                : '—'}
            </span>
            <span className="block text-[11px] text-[var(--thl-text-muted)] truncate">
              {summaryStats.bestOz?.potion.shortName ?? '—'}
            </span>
          </div>
        </div>

        {/* Desktop 3 KPI cards */}
        <div className="hidden md:grid grid-cols-3 gap-4 items-stretch">
          <article className="h-full flex flex-col gap-1.5 p-6 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[var(--thl-text-muted)]">
                {dict.supplies.kpiBestManaDesktop}
              </span>
              <Droplet
                className="w-4 h-4 text-[var(--thl-accent)]"
                aria-hidden="true"
              />
            </div>
            <p className="font-mono text-[22px] leading-[28px] font-semibold tabular-nums text-[var(--thl-accent)]">
              {summaryStats.bestMana?.metrics.costPerMana !== null &&
              summaryStats.bestMana?.metrics.costPerMana !== undefined
                ? `${formatNumber(summaryStats.bestMana.metrics.costPerMana, 2, locale)} gp`
                : '—'}
            </p>
            <span className="text-[13px] text-[var(--thl-text-muted)]">
              {summaryStats.bestMana
                ? `${summaryStats.bestMana.potion.name} · ${summaryStats.bestMana.potion.priceGp} gp`
                : '—'}
            </span>
          </article>

          <article className="h-full flex flex-col gap-1.5 p-6 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[var(--thl-text-muted)]">
                {dict.supplies.kpiBestHpDesktop}
              </span>
              <Heart className="w-4 h-4 text-emerald-500" aria-hidden="true" />
            </div>
            <p className="font-mono text-[22px] leading-[28px] font-semibold tabular-nums text-[var(--thl-text)]">
              {summaryStats.bestHealth?.metrics.costPerHp !== null &&
              summaryStats.bestHealth?.metrics.costPerHp !== undefined
                ? `${formatNumber(summaryStats.bestHealth.metrics.costPerHp, 2, locale)} gp`
                : '—'}
            </p>
            <span className="text-[13px] text-[var(--thl-text-muted)]">
              {summaryStats.bestHealth
                ? `${summaryStats.bestHealth.potion.name} · ${summaryStats.bestHealth.potion.priceGp} gp`
                : '—'}
            </span>
          </article>

          <article className="h-full flex flex-col gap-1.5 p-6 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[var(--thl-text-muted)]">
                {dict.supplies.kpiBestDensityDesktop}
              </span>
              <Scale
                className="w-4 h-4 text-[var(--thl-accent)]"
                aria-hidden="true"
              />
            </div>
            <p className="font-mono text-[22px] leading-[28px] font-semibold tabular-nums text-[var(--thl-text)]">
              {summaryStats.bestOz
                ? `${formatNumber(summaryStats.bestOz.metrics.pointsPerOz, 1, locale)} pts/oz`
                : '—'}
            </p>
            <span className="text-[13px] text-[var(--thl-text-muted)]">
              {summaryStats.bestOz
                ? `${summaryStats.bestOz.potion.name} · ${formatNumber(summaryStats.bestOz.potion.weightOz, 2, locale)} oz`
                : '—'}
            </span>
          </article>
        </div>
      </section>

      {/* Saved Supplies Simulations */}
      <SavedSimulationsBar
        tool="supplies"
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

      {/* Level-2 Clean Underline Sub-Tabs inside Poções */}
      <div className="flex flex-col gap-4 md:gap-6">
        <div
          role="tablist"
          aria-label={dict.supplies.ariaSubTabs}
          className="border-b border-[var(--thl-border)] flex flex-wrap items-center gap-4 md:gap-7"
        >
          {(
            [
              {
                id: 'calc',
                desktop: dict.supplies.tabCalcDesktop,
                mobile: dict.supplies.tabCalcMobile,
              },
              {
                id: 'table',
                desktop: dict.supplies.tabTableDesktop,
                mobile: dict.supplies.tabTableMobile,
              },
              {
                id: 'cap',
                desktop: dict.supplies.tabCapDesktop,
                mobile: dict.supplies.tabCapMobile,
              },
            ] as const
          ).map((t) => {
            const selected = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setSubTab(t.id)}
                className={`min-h-[44px] pb-2.5 border-b-2 text-xs md:text-sm font-medium transition-colors duration-100 cursor-pointer whitespace-nowrap ${
                  selected
                    ? 'border-[var(--thl-accent)] text-[var(--thl-accent)] font-semibold'
                    : 'border-transparent text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
                }`}
              >
                <span className="md:hidden">{t.mobile}</span>
                <span className="hidden md:inline">{t.desktop}</span>
              </button>
            );
          })}
        </div>

        {/* PANEL 1: Calculadora Rápida */}
        {subTab === 'calc' && (
          <section
            role="tabpanel"
            aria-label={dict.supplies.tabCalcDesktop}
            className="grid grid-cols-1 lg:grid-cols-12 gap-4 md:gap-6 items-start"
          >
            <div className="lg:col-span-7 p-4 md:p-6 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] flex flex-col gap-4">
              <div className="hidden md:flex items-center justify-between gap-3">
                <h2 className="font-display text-lg font-semibold text-[var(--thl-text)]">
                  {dict.supplies.batchCalcTitle}
                </h2>
                <div className="flex items-center gap-2">
                  <PotionVialThumb
                    potionId={calcPotion.id}
                    category={calcPotion.category}
                    name={calcPotion.name}
                    size="sm"
                  />
                  <span className="text-xs font-mono text-[var(--thl-text-muted)]">
                    {formatNumber(calcPotion.weightOz, 1, locale)}{' '}
                    {dict.supplies.unitOzShort}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:gap-4">
                <label className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-[var(--thl-text-muted)]">
                    {dict.supplies.potionLabel}
                  </span>
                  <select
                    value={calcPotion.id}
                    onChange={(e) => handleSelectCalcPotion(e.target.value)}
                    className="min-h-[44px] rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-sm text-[var(--thl-text)] px-3 focus:outline-none focus:border-[var(--thl-accent)]"
                  >
                    {potions.map((p) => {
                      const m = computePotionMetrics(p);
                      const detail =
                        m.avgMana > 0 && m.avgHp > 0
                          ? `${formatNumber(m.avgMana, 0, locale)} ${dict.common.manaUnit} / ${formatNumber(m.avgHp, 0, locale)} ${dict.common.hpUnit}`
                          : m.avgHp > 0
                            ? `${formatNumber(m.avgHp, 0, locale)} ${dict.common.hpUnit}`
                            : `${formatNumber(m.avgMana, 0, locale)} ${dict.common.manaUnit}`;
                      return (
                        <option key={p.id} value={p.id}>
                          {p.name} ({detail})
                        </option>
                      );
                    })}
                  </select>
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-[var(--thl-text-muted)]">
                    {dict.supplies.qtyLabel}
                  </span>
                  <input
                    type="number"
                    min={1}
                    step={50}
                    value={calcQty}
                    onChange={(e) =>
                      setCalcQty(Math.max(0, Number(e.target.value) || 0))
                    }
                    className="min-h-[44px] rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-sm tabular-nums text-[var(--thl-text)] px-3 focus:outline-none focus:border-[var(--thl-accent)]"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-[var(--thl-text-muted)]">
                    {dict.supplies.priceSourceLabel}
                  </span>
                  <select
                    value={priceSource}
                    onChange={(e) =>
                      handleSelectPriceSource(e.target.value as PriceSource)
                    }
                    className="min-h-[44px] rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-sm text-[var(--thl-text)] px-3 focus:outline-none focus:border-[var(--thl-accent)]"
                  >
                    <option value="npc">
                      {formatMsg(dict.supplies.priceSourceNpc, {
                        price: npcPrice,
                      })}
                    </option>
                    <option value="market">
                      {formatMsg(dict.supplies.priceSourceMarket, {
                        price: calcPotion.priceGp,
                      })}
                    </option>
                  </select>
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-[var(--thl-text-muted)]">
                    {dict.supplies.unitPriceLabel}
                  </span>
                  <input
                    type="number"
                    min={0}
                    value={effectiveUnitPrice}
                    onChange={(e) => {
                      setCustomUnitPrice(Math.max(0, Number(e.target.value) || 0));
                      setAppliedShortName(null);
                    }}
                    className="min-h-[44px] rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-sm tabular-nums text-[var(--thl-text)] px-3 focus:outline-none focus:border-[var(--thl-accent)]"
                  />
                </label>
              </div>

              {(effectiveUnitPrice !== calcPotion.priceGp ||
                appliedShortName) && (
                <div className="pt-2 border-t border-[var(--thl-border)] flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-[var(--thl-text-muted)]">
                    {appliedShortName
                      ? formatMsg(dict.supplies.priceUpdatedHint, {
                          shortName: appliedShortName,
                        })
                      : formatMsg(dict.supplies.priceDiffersHint, {
                          price: calcPotion.priceGp,
                        })}
                  </span>
                  {effectiveUnitPrice !== calcPotion.priceGp && (
                    <button
                      type="button"
                      onClick={handleApplyCalcPriceToTable}
                      className="min-h-[36px] px-3 rounded-lg bg-[var(--thl-card-high)] border border-[var(--thl-border)] text-xs font-medium text-[var(--thl-accent)] hover:border-[var(--thl-accent)] transition-colors cursor-pointer"
                    >
                      {dict.supplies.applyToTableBtn}
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Resumo do Lote */}
            <div className="lg:col-span-5 p-4 md:p-6 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] flex flex-col gap-3 md:gap-4 tabular-nums">
              <h3 className="hidden md:block text-base font-semibold text-[var(--thl-text)]">
                {dict.supplies.batchSummaryTitle}
              </h3>

              {/* Mobile compact summary */}
              <div className="md:hidden flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] text-[var(--thl-text-muted)]">
                    {dict.supplies.batchMobileCost}
                  </span>
                  <span className="font-mono text-[22px] leading-[28px] font-semibold text-[var(--thl-accent)]">
                    {formatNumber(totalInvestmentGp, 0, locale)} gp
                  </span>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-[var(--thl-border)]">
                  <span className="text-[13px] text-[var(--thl-text-muted)]">
                    {dict.supplies.batchMobileRecoveryWeight}
                  </span>
                  <span className="font-mono text-xs text-[var(--thl-text)]">
                    {formatNumber(totalCombinedPts, 0, locale)} ·{' '}
                    {formatNumber(totalWeightOz, 1, locale)} oz
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[13px] text-[var(--thl-text-muted)]">
                    {dict.supplies.batchEffectiveCost}
                  </span>
                  <span className="font-mono text-xs text-[var(--thl-text-muted)]">
                    {effectiveCostPerPoint !== null
                      ? `${formatUnitCost(effectiveCostPerPoint, locale)}/pt`
                      : '—'}
                  </span>
                </div>
              </div>

              {/* Desktop detailed rows */}
              <div className="hidden md:flex flex-col gap-2.5 divide-y divide-[var(--thl-border)]">
                <div className="flex items-center justify-between pt-1">
                  <span className="text-[13px] text-[var(--thl-text-muted)]">
                    {dict.supplies.batchTotalInvest}
                  </span>
                  <span className="font-mono text-lg font-semibold text-[var(--thl-accent)]">
                    {formatNumber(totalInvestmentGp, 0, locale)} gp
                  </span>
                </div>
                <div className="flex items-center justify-between pt-2.5">
                  <span className="text-[13px] text-[var(--thl-text-muted)]">
                    {dict.supplies.batchTotalRecovery}
                  </span>
                  <span className="font-mono text-sm text-[var(--thl-text)]">
                    {formatRecoveryDisplay()}
                  </span>
                </div>
                <div className="flex items-center justify-between pt-2.5">
                  <span className="text-[13px] text-[var(--thl-text-muted)]">
                    {dict.supplies.batchTotalWeight}
                  </span>
                  <span className="font-mono text-sm text-[var(--thl-text)]">
                    {formatNumber(totalWeightOz, 1, locale)} oz
                  </span>
                </div>
                <div className="flex items-center justify-between pt-2.5">
                  <span className="text-[13px] text-[var(--thl-text-muted)]">
                    {dict.supplies.batchEffectiveCost}
                  </span>
                  <span className="font-mono text-sm text-[var(--thl-text)]">
                    {effectiveCostPerPoint !== null
                      ? `${formatUnitCost(effectiveCostPerPoint, locale)}/pt`
                      : '—'}
                  </span>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* PANEL 2: Comparativo NPC/Market */}
        {subTab === 'table' && (
          <section
            role="tabpanel"
            aria-label={dict.supplies.tabTableDesktop}
            className="flex flex-col gap-4"
          >
            {/* Filter & Search Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-3 md:p-4 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)]">
              <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                <Search
                  className="w-4 h-4 text-[var(--thl-text-muted)] shrink-0"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  placeholder={dict.supplies.searchPlaceholder}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full min-h-[44px] md:min-h-[40px] rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-sm text-[var(--thl-text)] px-3 focus:outline-none focus:border-[var(--thl-accent)]"
                />
                <button
                  type="button"
                  onClick={onOpenNewPotionModal}
                  className="md:hidden min-h-[44px] px-3 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {dict.supplies.newPotionMobile}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div
                  className="flex flex-wrap items-center gap-1"
                  role="group"
                  aria-label={dict.supplies.ariaFilterVocation}
                >
                  {(
                    [
                      { id: 'all', label: dict.supplies.filterAll, icons: [] },
                      {
                        id: 'mage',
                        label: dict.supplies.filterMages,
                        icons: ['/assets/icons/ms.png', '/assets/icons/ed.png'],
                      },
                      {
                        id: 'knight',
                        label: dict.supplies.filterKnight,
                        icons: ['/assets/icons/ek.png'],
                      },
                      {
                        id: 'paladin',
                        label: dict.supplies.filterPaladin,
                        icons: ['/assets/icons/rp.png'],
                      },
                      {
                        id: 'monk',
                        label: dict.supplies.filterMonk,
                        icons: ['/assets/icons/monk.png'],
                      },
                    ] as const
                  ).map((voc) => {
                    const active = vocationFilter === voc.id;
                    return (
                      <button
                        key={voc.id}
                        type="button"
                        onClick={() => setVocationFilter(voc.id)}
                        className={`inline-flex items-center gap-1.5 min-h-[36px] px-2.5 rounded text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] font-semibold'
                            : 'text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
                        }`}
                      >
                        {voc.icons.length > 0 && (
                          <span className="inline-flex items-center -space-x-1 shrink-0">
                            {voc.icons.map((src) => (
                              <span
                                key={src}
                                className="relative w-4 h-4 rounded-sm overflow-hidden border border-black/40 bg-black/20"
                              >
                                <Image
                                  src={src}
                                  alt=""
                                  fill
                                  sizes="16px"
                                  unoptimized
                                  className="object-cover"
                                />
                              </span>
                            ))}
                          </span>
                        )}
                        <span>{voc.label}</span>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={onResetDefaults}
                  title={dict.supplies.resetNpcTitle}
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs font-medium text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{dict.supplies.resetNpcBtn}</span>
                </button>
              </div>
            </div>

            {filteredPotions.length === 0 ? (
              <div className="p-8 text-center rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] space-y-3">
                <p className="text-sm text-[var(--thl-text-muted)]">
                  {dict.supplies.emptyTableText}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setVocationFilter('all');
                  }}
                  className="min-h-[40px] px-4 rounded-lg bg-[var(--thl-card-high)] border border-[var(--thl-border)] text-xs font-medium text-[var(--thl-text)] cursor-pointer"
                >
                  {dict.supplies.clearFiltersBtn}
                </button>
              </div>
            ) : (
              <>
                {/* Mobile Stackable Potion Cards (Zero Horizontal Scroll) */}
                <div className="flex flex-col gap-2.5 md:hidden">
                  {filteredPotions.map(({ potion, metrics, npcPrice: npc }) => (
                    <article
                      key={potion.id}
                      className="p-4 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] flex flex-col gap-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <PotionVialThumb
                            potionId={potion.id}
                            category={potion.category}
                            name={potion.name}
                            size="sm"
                          />
                          <span className="text-sm font-semibold text-[var(--thl-text)] truncate">
                            {potion.name}
                          </span>
                        </div>
                        <span className="text-xs font-medium text-[var(--thl-text-muted)] shrink-0">
                          {formatVocationLabel(potion)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--thl-border)] font-mono text-xs tabular-nums">
                        <div className="flex items-center gap-2 text-[var(--thl-text-muted)]">
                          <span>NPC {npc} gp</span>
                          <span>·</span>
                          <label className="inline-flex items-center gap-1">
                            <span>{dict.supplies.activeLabel}</span>
                            <input
                              type="number"
                              min={0}
                              aria-label={formatMsg(
                                dict.supplies.activePriceAria,
                                { name: potion.name },
                              )}
                              value={potion.priceGp}
                              onChange={(e) =>
                                onUpdatePotion(potion.id, {
                                  priceGp: Math.max(
                                    0,
                                    Number(e.target.value) || 0,
                                  ),
                                })
                              }
                              className="w-14 h-8 px-1.5 rounded bg-[var(--thl-bg)] border border-[var(--thl-border)] text-right text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
                            />
                          </label>
                        </div>

                        <span className="font-semibold text-[var(--thl-accent)]">
                          {metrics.costPerPoint !== null
                            ? `${formatNumber(metrics.costPerPoint, 2, locale)} gp/pt`
                            : '—'}
                        </span>
                      </div>
                    </article>
                  ))}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)]">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--thl-border)] text-xs font-medium text-[var(--thl-text-muted)]">
                        <th className="py-3 px-4">{dict.supplies.colPotion}</th>
                        <th className="py-3 px-4">
                          {dict.supplies.colVocation}
                        </th>
                        <th className="py-3 px-4 text-right">
                          {dict.supplies.colNpc}
                        </th>
                        <th className="py-3 px-4 text-right">
                          {dict.supplies.colMarketActive}
                        </th>
                        <th className="py-3 px-4 text-right">
                          {dict.supplies.colAvgPts}
                        </th>
                        <th className="py-3 px-4 text-right">
                          {dict.supplies.colWeight}
                        </th>
                        <th className="py-3 px-4 text-right">
                          {dict.supplies.colGpPt}
                        </th>
                        <th className="py-3 px-4 text-right">
                          {dict.supplies.colPtsOz}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--thl-border)] font-mono text-xs tabular-nums">
                      {filteredPotions.map(
                        ({ potion, metrics, npcPrice: npc }) => (
                          <tr
                            key={potion.id}
                            className="hover:bg-[var(--thl-card-high)]/60 transition-colors"
                          >
                            <td className="py-2.5 px-4 font-sans text-[13px] text-[var(--thl-text)]">
                              <div className="flex items-center gap-2.5">
                                <PotionVialThumb
                                  potionId={potion.id}
                                  category={potion.category}
                                  name={potion.name}
                                  size="sm"
                                />
                                <span className="font-medium">
                                  {potion.name}
                                </span>
                                {potion.isCustom && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onRemoveCustomPotion(potion.id)
                                    }
                                    aria-label={formatMsg(
                                      dict.supplies.removePotionAria,
                                      { name: potion.name },
                                    )}
                                    className="p-1 text-[var(--thl-text-muted)] hover:text-rose-400 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 px-4 font-sans text-xs text-[var(--thl-text-muted)]">
                              {formatVocationLabel(potion)}
                            </td>
                            <td className="py-2.5 px-4 text-right text-[var(--thl-text-muted)]">
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdatePotion(potion.id, { priceGp: npc })
                                }
                                title={dict.supplies.applyNpcPriceTitle}
                                className="hover:text-[var(--thl-text)] cursor-pointer"
                              >
                                {npc}
                              </button>
                            </td>
                            <td className="py-2.5 px-4 text-right">
                              <input
                                type="number"
                                min={0}
                                aria-label={formatMsg(
                                  dict.supplies.activePriceAria,
                                  { name: potion.name },
                                )}
                                value={potion.priceGp}
                                onChange={(e) =>
                                  onUpdatePotion(potion.id, {
                                    priceGp: Math.max(
                                      0,
                                      Number(e.target.value) || 0,
                                    ),
                                  })
                                }
                                className="w-20 h-8 px-2 rounded bg-[var(--thl-bg)] border border-[var(--thl-border)] text-right text-[var(--thl-accent)] font-semibold focus:outline-none focus:border-[var(--thl-accent)]"
                              />
                            </td>
                            <td className="py-2.5 px-4 text-right text-[var(--thl-text)]">
                              {formatNumber(metrics.avgCombined, 0, locale)}
                            </td>
                            <td className="py-2.5 px-4 text-right text-[var(--thl-text)]">
                              {formatNumber(potion.weightOz, 1, locale)}
                            </td>
                            <td className="py-2.5 px-4 text-right text-[var(--thl-text)]">
                              {metrics.costPerPoint !== null
                                ? formatNumber(metrics.costPerPoint, 2, locale)
                                : '—'}
                            </td>
                            <td className="py-2.5 px-4 text-right text-[var(--thl-text)]">
                              {formatNumber(metrics.pointsPerOz, 1, locale)}
                            </td>
                          </tr>
                        ),
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
        )}

        {/* PANEL 3: Simulador de Carga/Cap */}
        {subTab === 'cap' && (
          <section
            role="tabpanel"
            aria-label={dict.supplies.tabCapDesktop}
            className="flex flex-col gap-4"
          >
            {/* Controls Bar */}
            <div className="p-4 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] flex flex-wrap items-center justify-between gap-4">
              <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-3 md:gap-5 w-full sm:w-auto">
                {capMode === 'by-cap' ? (
                  <label className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2">
                    <span className="text-xs font-medium text-[var(--thl-text-muted)]">
                      {dict.supplies.capFreeOzLabel}
                    </span>
                    <input
                      type="number"
                      min={10}
                      step={100}
                      value={capOz}
                      onChange={(e) =>
                        setCapOz(Math.max(1, Number(e.target.value) || 0))
                      }
                      className="w-full sm:w-28 min-h-[44px] sm:min-h-[40px] rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-sm tabular-nums text-[var(--thl-text)] px-3 focus:outline-none focus:border-[var(--thl-accent)]"
                    />
                  </label>
                ) : (
                  <label className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2">
                    <span className="text-xs font-medium text-[var(--thl-text-muted)]">
                      {dict.supplies.targetPtsLabel}
                    </span>
                    <input
                      type="number"
                      min={1000}
                      step={5000}
                      value={targetPoints}
                      onChange={(e) =>
                        setTargetPoints(
                          Math.max(100, Number(e.target.value) || 0),
                        )
                      }
                      className="w-full sm:w-32 min-h-[44px] sm:min-h-[40px] rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-sm tabular-nums text-[var(--thl-text)] px-3 focus:outline-none focus:border-[var(--thl-accent)]"
                    />
                  </label>
                )}

                <label className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2">
                  <span className="text-xs font-medium text-[var(--thl-text-muted)]">
                    {dict.supplies.huntDurationLabel}
                  </span>
                  <input
                    type="number"
                    min={0.5}
                    max={12}
                    step={0.5}
                    value={huntHours}
                    onChange={(e) =>
                      setHuntHours(
                        Math.max(0.25, Number(e.target.value) || 1),
                      )
                    }
                    className="w-full sm:w-24 min-h-[44px] sm:min-h-[40px] rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-sm tabular-nums text-[var(--thl-text)] px-3 focus:outline-none focus:border-[var(--thl-accent)]"
                  />
                </label>
              </div>

              <div
                role="group"
                aria-label={dict.supplies.ariaSimMode}
                className="inline-flex p-1 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)]"
              >
                <button
                  type="button"
                  onClick={() => setCapMode('by-cap')}
                  className={`min-h-[34px] px-3 rounded text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    capMode === 'by-cap'
                      ? 'bg-[var(--thl-card-high)] text-[var(--thl-accent)] font-semibold'
                      : 'text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
                  }`}
                >
                  {dict.supplies.modeByCap}
                </button>
                <button
                  type="button"
                  onClick={() => setCapMode('by-target')}
                  className={`min-h-[34px] px-3 rounded text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    capMode === 'by-target'
                      ? 'bg-[var(--thl-card-high)] text-[var(--thl-accent)] font-semibold'
                      : 'text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
                  }`}
                >
                  {dict.supplies.modeByTarget}
                </button>
              </div>
            </div>

            {/* Side-by-side Option A & Option B */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-6">
              {[
                {
                  label: dict.supplies.optionA,
                  selectedId: simPotionA.id,
                  onChange: setSimPotionAId,
                  res: simResA,
                },
                {
                  label: dict.supplies.optionB,
                  selectedId: simPotionB.id,
                  onChange: setSimPotionBId,
                  res: simResB,
                },
              ].map((slot) => (
                <article
                  key={slot.label}
                  className="p-4 md:p-6 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] flex flex-col gap-4"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-[var(--thl-accent)]">
                      {slot.label}
                    </span>
                    <select
                      value={slot.selectedId}
                      onChange={(e) => slot.onChange(e.target.value)}
                      aria-label={formatMsg(
                        dict.supplies.ariaSelectPotionSlot,
                        { slot: slot.label },
                      )}
                      className="min-h-[40px] max-w-[240px] rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-sm text-[var(--thl-text)] px-3 focus:outline-none focus:border-[var(--thl-accent)]"
                    >
                      {potions.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-col gap-1 font-mono text-xs tabular-nums">
                    <div className="flex justify-between py-2 border-b border-[var(--thl-border)]">
                      <span className="font-sans text-[var(--thl-text-muted)]">
                        {capMode === 'by-cap'
                          ? dict.supplies.maxInCap
                          : dict.supplies.neededFlasks}
                      </span>
                      <span className="text-[var(--thl-text)]">
                        {formatNumber(slot.res.flasks, 0, locale)}{' '}
                        {dict.common.unitShort}
                      </span>
                    </div>
                    <div className="flex justify-between py-2 border-b border-[var(--thl-border)]">
                      <span className="font-sans text-[var(--thl-text-muted)]">
                        {dict.supplies.totalManaHp}
                      </span>
                      <span className="text-[var(--thl-text)]">
                        {formatNumber(slot.res.totalPts, 0, locale)}
                      </span>
                    </div>
                    <div className="flex justify-between py-2 border-b border-[var(--thl-border)]">
                      <span className="font-sans text-[var(--thl-text-muted)]">
                        {dict.supplies.sustainPerHour}
                      </span>
                      <span className="text-[var(--thl-text)]">
                        {formatNumber(slot.res.ptsPerHour, 0, locale)} /h
                      </span>
                    </div>
                    <div className="flex justify-between py-2 border-b border-[var(--thl-border)]">
                      <span className="font-sans text-[var(--thl-text-muted)]">
                        {dict.supplies.weightContinuousTime}
                      </span>
                      <span className="text-[var(--thl-text)]">
                        {formatNumber(slot.res.totalWeightOz, 1, locale)} oz ·{' '}
                        {formatDurationSeconds(slot.res.totalSeconds)}
                      </span>
                    </div>
                    <div className="flex justify-between pt-2">
                      <span className="font-sans text-[var(--thl-text-muted)]">
                        {dict.supplies.totalCost}
                      </span>
                      <span className="font-semibold text-[var(--thl-accent)]">
                        {formatNumber(slot.res.totalCostGp, 0, locale)} gp
                      </span>
                    </div>
                  </div>
                </article>
              ))}
            </div>

            {simPotionA.id !== simPotionB.id && (
              <div className="p-4 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[var(--thl-text-muted)]">
                <span>
                  {gpDiff === 0
                    ? dict.supplies.sameCostSummary
                    : formatMsg(dict.supplies.cheaperSummary, {
                        winner:
                          gpDiff > 0 ? simPotionA.name : simPotionB.name,
                        loser: gpDiff > 0 ? simPotionB.name : simPotionA.name,
                        compact: formatGoldByPreference(
                          Math.abs(gpDiff),
                          userSettings.goldFormat,
                          locale,
                        ),
                        exact: formatNumber(Math.abs(gpDiff), 0, locale),
                      })}
                </span>
                <span className="font-mono tabular-nums">
                  {formatMsg(dict.supplies.pointsBalance, {
                    diff: `${ptsDiff >= 0 ? '+' : ''}${formatNumber(ptsDiff, 0, locale)}`,
                  })}
                </span>
              </div>
            )}
          </section>
        )}
      </div>
        </div>
      )}
    </div>
  );
}
