'use client';

import { useMemo } from 'react';
import Image from 'next/image';
import {
  ArrowRight,
  FlaskConical,
  Map as MapIcon,
  Sparkles,
  Swords,
  Zap,
} from 'lucide-react';
import {
  type PotionItem,
  computePotionMetrics,
  formatGpCompact,
  formatNumber,
} from '@/lib/potions';
import {
  type CharacterCombatStats,
  SPELL_CATALOG,
  VOCATION_META,
  type VocationId,
  buildOptimalRotationIds,
  computeSpellDamage,
  simulateFixedTurnCycle,
  simulateRtcCasterRotation,
} from '@/lib/spells';
import { HUNT_CREATURE_PRESETS, evaluateHuntSession } from '@/lib/hunts';
import { SERVER_PRESETS, type ServerPresetId } from '@/lib/theme';
import { useI18n } from '@/lib/i18n/context';

export type WorkspaceSection =
  | 'home'
  | 'potions'
  | 'spells'
  | 'equipment'
  | 'hunt'
  | 'reports'
  | 'sources'
  | 'settings'
  | 'admin';

interface DecisionHubProps {
  potions: PotionItem[];
  combatStats: CharacterCombatStats;
  serverPreset: ServerPresetId;
  animatedCover: boolean;
  onToggleAnimatedCover: () => void;
  onSelectVocation: (voc: VocationId) => void;
  onSelectServer: (server: ServerPresetId) => void;
  onNavigate: (section: WorkspaceSection) => void;
}

const VOCATIONS: Array<{ id: VocationId; label: string }> = [
  { id: 'ms', label: 'MS' },
  { id: 'ed', label: 'ED' },
  { id: 'ek', label: 'EK' },
  { id: 'rp', label: 'RP' },
  { id: 'em', label: 'EM' },
];

export function DecisionHub({
  potions,
  combatStats,
  serverPreset,
  animatedCover,
  onToggleAnimatedCover,
  onSelectVocation,
  onSelectServer,
  onNavigate,
}: DecisionHubProps) {
  const { locale, dict, formatMsg } = useI18n();
  const isRubinOt = serverPreset === 'rubinot';
  // Best mana potion for the active vocation (real-time from potions state)
  const bestSupply = useMemo(() => {
    const tagMap: Record<VocationId, 'mage' | 'knight' | 'paladin' | 'monk'> = {
      ms: 'mage',
      ed: 'mage',
      ek: 'knight',
      rp: 'paladin',
      em: 'monk',
    };
    const vocTag = tagMap[combatStats.vocation];
    const manaCandidates = potions
      .map((potion) => ({
        potion,
        metrics: computePotionMetrics(potion),
      }))
      .filter((x) => x.metrics.costPerMana !== null);

    const eligible = manaCandidates.filter((x) =>
      x.potion.vocationTags.includes(vocTag),
    );
    const pool = eligible.length > 0 ? eligible : manaCandidates;

    return [...pool].sort(
      (a, b) =>
        (a.metrics.costPerMana ?? Infinity) -
        (b.metrics.costPerMana ?? Infinity),
    )[0];
  }, [potions, combatStats.vocation]);

  // Reference mana cost per point for spell cost calculation
  const referenceCostPerMana = useMemo(() => {
    const refPotion = potions.find(
      (p) => p.id === combatStats.referenceManaPotionId,
    );
    if (refPotion) {
      const m = computePotionMetrics(refPotion);
      if (m.costPerMana !== null) return m.costPerMana;
    }
    return bestSupply?.metrics.costPerMana ?? 0.56;
  }, [potions, combatStats.referenceManaPotionId, bestSupply]);

  // Real-time optimal rotation preview for active vocation & server preset
  const combatSummary = useMemo(() => {
    const vocationSpells = SPELL_CATALOG.filter(
      (s) => s.vocation === combatStats.vocation,
    );
    const computedSpells = vocationSpells.map((spell) =>
      computeSpellDamage(spell, combatStats, referenceCostPerMana),
    );
    const optimalIds = buildOptimalRotationIds(computedSpells, combatStats);
    return isRubinOt
      ? simulateRtcCasterRotation(optimalIds, computedSpells)
      : simulateFixedTurnCycle(optimalIds, computedSpells, 0);
  }, [combatStats, referenceCostPerMana, isRubinOt]);

  // Real-time Hunt Evaluator preview for active character on top spot (Asura Mirror)
  const huntPreview = useMemo(() => {
    const preset = HUNT_CREATURE_PRESETS[0];
    const supplyPotion =
      potions.find((p) => p.id === combatStats.referenceManaPotionId) ??
      bestSupply?.potion ??
      potions[0];
    return evaluateHuntSession({
      presetId: preset.id,
      huntName: preset.name,
      vocation: combatStats.vocation,
      grossXpPerHourKk: preset.suggestedXpKk,
      grossLootPerHourGp: preset.suggestedLootGp,
      extraCostPerHourGp: preset.suggestedExtraCostGp,
      huntMinutes: 120,
      availableCapOz: 3200,
      supplyPotion,
      manaCostPerHourGp: combatSummary.manaGpPerHour,
      runeCostPerHourGp: combatSummary.runeGpPerHour,
      dpsAoe: combatSummary.dpsAoe,
    });
  }, [potions, combatStats, bestSupply, combatSummary]);

  const bestManaCostFormatted =
    bestSupply?.metrics.costPerMana !== null &&
    bestSupply?.metrics.costPerMana !== undefined
      ? `${bestSupply.metrics.costPerMana.toLocaleString(locale, {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })} gp/mana`
      : '—';

  const bestSupplySubDesktop = bestSupply
    ? `${bestSupply.potion.name} · ${bestSupply.potion.priceGp} gp ${dict.hub.cardSuppliesNpcTag} · ${formatNumber(bestSupply.metrics.avgMana, 0, locale)} ${dict.common.manaUnit}`
    : dict.hub.cardSuppliesConfigure;

  const bestSupplySubMobile = bestSupply
    ? `${bestSupply.potion.name} · ${bestSupply.potion.priceGp} gp ${dict.hub.cardSuppliesNpcTag}`
    : dict.hub.cardSuppliesCtaDesktop;

  const getMobileServerLabel = (id: ServerPresetId) => {
    if (id === 'global') return dict.shell.serverGlobalShort;
    if (id === 'rubinot') return dict.shell.serverRubinot;
    return dict.shell.serverCustom;
  };

  return (
    <div className="flex flex-col gap-4 md:gap-8">
      {/* Compact Hero with Optional Animated Cover Background */}
      <section
        aria-label={dict.hub.ariaSummary}
        className={`relative overflow-hidden rounded-xl md:rounded-2xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4 md:p-8 ${
          animatedCover ? 'arcane-cover-active' : ''
        }`}
      >
        <div className="arcane-mist absolute inset-0" aria-hidden="true" />

        <div className="relative z-10 flex flex-col gap-4 md:gap-6">
          {/* Top Kicker + Animated Cover Switch */}
          <div className="flex items-center justify-between gap-3">
            <span className="md:hidden text-xs font-medium text-[var(--thl-accent)]">
              {dict.hub.kickerMobile}
            </span>
            <span className="hidden md:inline text-xs font-medium text-[var(--thl-accent)]">
              {dict.hub.kickerDesktop}
            </span>

            {/* Mobile compact toggle */}
            <button
              type="button"
              role="switch"
              aria-checked={animatedCover}
              aria-label={dict.hub.coverToggleAria}
              onClick={onToggleAnimatedCover}
              className="md:hidden inline-flex items-center gap-1.5 min-h-[32px] px-3 rounded-full bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs font-medium text-[var(--thl-text-muted)] cursor-pointer transition-colors duration-100"
            >
              <Sparkles
                className="w-3.5 h-3.5 text-[var(--thl-accent)]"
                aria-hidden="true"
              />
              <span>{dict.hub.coverToggleMobile}</span>
            </button>

            {/* Desktop switch */}
            <div className="hidden md:inline-flex items-center gap-2.5">
              <span className="text-xs font-medium text-[var(--thl-text-muted)]">
                {dict.hub.coverToggleDesktop}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={animatedCover}
                aria-label={dict.hub.coverToggleAria}
                onClick={onToggleAnimatedCover}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors duration-100 cursor-pointer ${
                  animatedCover
                    ? 'bg-[var(--thl-accent)]'
                    : 'bg-[var(--thl-card-high)] border border-[var(--thl-border)]'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 rounded-full transition-transform duration-100 ${
                    animatedCover
                      ? 'translate-x-6 bg-[var(--thl-on-accent)]'
                      : 'translate-x-1 bg-[var(--thl-text-muted)]'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Hero Split: Headline + Illustrated Vocation Selector Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 md:gap-6 items-center">
            <div className="lg:col-span-6 flex flex-col gap-3">
              <h1 className="font-display text-[26px] leading-[32px] md:text-[36px] md:leading-[42px] font-bold tracking-[-0.02em] text-[var(--thl-text)] text-balance">
                {dict.hub.headline}
              </h1>
              <p className="hidden md:block text-[14px] leading-[20px] text-[var(--thl-text-muted)] text-pretty max-w-prose">
                {dict.hub.subtitle}
              </p>

              <div className="hidden md:flex items-center pt-1">
                <button
                  type="button"
                  onClick={() => onNavigate('spells')}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-6 py-2 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-sm font-semibold hover:opacity-90 transition-opacity duration-100 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Zap className="w-4 h-4" aria-hidden="true" />
                  <span>{dict.hub.simulateRotationCta}</span>
                </button>
              </div>
            </div>

            <div className="lg:col-span-6 flex flex-col gap-2.5 pt-3 lg:pt-0 border-t lg:border-t-0 border-[var(--thl-border)]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--thl-text-muted)]">
                  {dict.common.vocation}:{' '}
                  <span className="text-[var(--thl-text)] font-semibold">
                    {VOCATION_META[combatStats.vocation].label}
                  </span>
                </span>
              </div>

              <div
                role="tablist"
                aria-label={dict.hub.ariaVocation}
                className="grid grid-cols-5 gap-1.5 sm:gap-2.5"
              >
                {VOCATIONS.map((voc) => {
                  const meta = VOCATION_META[voc.id];
                  const selected = combatStats.vocation === voc.id;

                  return (
                    <button
                      key={voc.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      aria-label={`${voc.label} — ${meta.label}`}
                      onClick={() => onSelectVocation(voc.id)}
                      className={`group relative aspect-[3/4] rounded-xl overflow-hidden text-left transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--thl-accent)] bg-[var(--thl-bg)] ${
                        selected
                          ? 'border-2 border-[var(--thl-accent)] shadow-[0_0_20px_-6px_var(--thl-accent)] opacity-100'
                          : 'border border-[var(--thl-border)] opacity-75 hover:opacity-100 hover:border-[var(--thl-text-muted)]/60'
                      }`}
                    >
                      <Image
                        src={meta.imageSrc}
                        alt={meta.label}
                        fill
                        sizes="(max-width: 768px) 19vw, 130px"
                        unoptimized
                        className={`object-cover object-top transition-transform duration-200 ${
                          selected ? 'scale-[1.03]' : 'group-hover:scale-105'
                        }`}
                      />
                      <div
                        className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/30 to-transparent"
                        aria-hidden="true"
                      />
                      <div className="absolute inset-x-0 bottom-0 p-2 md:p-2.5 flex flex-col">
                        <span
                          className={`font-mono text-xs sm:text-sm font-bold tracking-wide leading-none ${
                            selected ? 'text-[var(--thl-accent)]' : 'text-white'
                          }`}
                        >
                          {voc.label}
                        </span>
                        <span className="hidden sm:block text-[10px] leading-tight text-zinc-200/90 truncate mt-1">
                          {meta.label}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Mobile Server Preset Row */}
              <div
                role="group"
                aria-label={dict.hub.ariaServer}
                className="grid grid-cols-3 gap-1.5 md:hidden pt-0.5"
              >
                {SERVER_PRESETS.map((srv) => {
                  const selected = serverPreset === srv.id;
                  return (
                    <button
                      key={srv.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => onSelectServer(srv.id)}
                      className={`min-h-[44px] px-2 rounded text-xs font-medium transition-colors duration-100 cursor-pointer whitespace-nowrap truncate ${
                        selected
                          ? 'bg-[var(--thl-card-high)] text-[var(--thl-accent)] border border-[var(--thl-accent)]'
                          : 'bg-[var(--thl-bg)] text-[var(--thl-text-muted)] border border-[var(--thl-border)]'
                      }`}
                    >
                      {getMobileServerLabel(srv.id)}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3 Real-Time Summary / Action Shortcut Cards */}
      <section
        aria-label={dict.hub.ariaRealtimeCards}
        className="grid grid-cols-1 lg:grid-cols-3 gap-4 md:gap-6 items-stretch"
      >
        {/* Card 1: Eficiência de Suprimentos */}
        <article className="h-full flex flex-col justify-between gap-3 md:gap-4 p-4 md:p-6 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)]">
          <header className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[var(--thl-text)] leading-snug">
                {dict.hub.cardSuppliesTitle}
              </h2>
              <p className="hidden md:block text-[13px] text-[var(--thl-text-muted)]">
                {dict.hub.cardSuppliesSub}
              </p>
            </div>
            <FlaskConical
              className="w-5 h-5 text-[var(--thl-accent)] shrink-0"
              aria-hidden="true"
            />
          </header>

          {/* Desktop Metric */}
          <div className="hidden md:flex flex-col gap-1 py-2">
            <p className="font-mono text-[22px] leading-[28px] font-semibold tabular-nums text-[var(--thl-accent)]">
              {bestManaCostFormatted}
            </p>
            <p className="text-[13px] text-[var(--thl-text-muted)]">
              {bestSupplySubDesktop}
            </p>
          </div>

          {/* Mobile Metric + Inline Link */}
          <div className="md:hidden flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-mono text-[22px] leading-[28px] font-semibold tabular-nums text-[var(--thl-accent)]">
                {bestManaCostFormatted}
              </span>
              <button
                type="button"
                onClick={() => onNavigate('potions')}
                className="inline-flex items-center gap-1 min-h-[36px] text-xs font-medium text-[var(--thl-text-muted)] hover:text-[var(--thl-accent)] cursor-pointer whitespace-nowrap"
              >
                <span>{dict.hub.cardSuppliesCtaMobile}</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
            <p className="text-[13px] text-[var(--thl-text-muted)]">
              {bestSupplySubMobile}
            </p>
          </div>

          <footer className="hidden md:flex pt-3 border-t border-[var(--thl-border)] items-center justify-between">
            <span className="text-xs font-medium text-[var(--thl-text-muted)]">
              {dict.hub.cardSuppliesFooterLeft}
            </span>
            <button
              type="button"
              onClick={() => onNavigate('potions')}
              className="inline-flex items-center gap-1.5 min-h-[36px] text-sm font-medium text-[var(--thl-accent)] hover:underline underline-offset-4 cursor-pointer whitespace-nowrap"
            >
              <span>{dict.hub.cardSuppliesCtaDesktop}</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </footer>
        </article>

        {/* Card 2: Simulador de Combate */}
        <article className="h-full flex flex-col justify-between gap-3 md:gap-4 p-4 md:p-6 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)]">
          <header className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[var(--thl-text)] leading-snug">
                {isRubinOt
                  ? dict.hub.cardCombatTitle
                  : dict.hub.cardCombatTitleStandard}
              </h2>
              <p className="hidden md:block text-[13px] text-[var(--thl-text-muted)]">
                {formatMsg(dict.hub.cardCombatSub, {
                  count: combatStats.aoeTargets,
                  targetWord:
                    combatStats.aoeTargets === 1
                      ? dict.common.targetSingular
                      : dict.common.targetPlural,
                })}
              </p>
            </div>
            <Swords
              className="w-5 h-5 text-[var(--thl-accent)] shrink-0"
              aria-hidden="true"
            />
          </header>

          {/* Desktop Metric */}
          <div className="hidden md:flex flex-col gap-1 py-2">
            <p className="font-mono text-[22px] leading-[28px] font-semibold tabular-nums text-[var(--thl-text)]">
              {formatNumber(Math.round(combatSummary.dpsAoe), 0, locale)} DPS
            </p>
            <p className="text-[13px] text-[var(--thl-text-muted)] tabular-nums">
              {formatMsg(dict.hub.cardCombatCost, {
                cost: formatNumber(
                  Math.round(combatSummary.totalGpPerHour),
                  0,
                  locale,
                ),
              })}
            </p>
          </div>

          {/* Mobile Metric + Inline Link */}
          <div className="md:hidden flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-mono text-[22px] leading-[28px] font-semibold tabular-nums text-[var(--thl-text)]">
                {formatNumber(Math.round(combatSummary.dpsAoe), 0, locale)} DPS
              </span>
              <button
                type="button"
                onClick={() => onNavigate('spells')}
                className="inline-flex items-center gap-1 min-h-[36px] text-xs font-medium text-[var(--thl-accent)] hover:underline cursor-pointer whitespace-nowrap"
              >
                <span>{dict.hub.cardCombatCtaMobile}</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
            <p className="text-[13px] text-[var(--thl-text-muted)] tabular-nums">
              {formatMsg(dict.hub.cardCombatCost, {
                cost: formatNumber(
                  Math.round(combatSummary.totalGpPerHour),
                  0,
                  locale,
                ),
              })}
            </p>
          </div>

          <footer className="hidden md:flex pt-3 border-t border-[var(--thl-border)] items-center justify-between">
            <span className="text-xs font-medium text-[var(--thl-text-muted)]">
              {isRubinOt
                ? dict.hub.cardCombatFooterLeft
                : dict.hub.cardCombatFooterLeftStandard}
            </span>
            <button
              type="button"
              onClick={() => onNavigate('spells')}
              className="inline-flex items-center gap-1.5 min-h-[36px] text-sm font-medium text-[var(--thl-accent)] hover:underline underline-offset-4 cursor-pointer whitespace-nowrap"
            >
              <span>{dict.hub.cardCombatCtaDesktop}</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </footer>
        </article>

        {/* Card 3: Avaliador de Hunt (Live) */}
        <article className="h-full flex flex-col justify-between gap-3 md:gap-4 p-4 md:p-6 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)]">
          <header className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[var(--thl-text)] leading-snug">
                {dict.hub.cardHuntTitle}
              </h2>
              <p className="hidden md:block text-[13px] text-[var(--thl-text-muted)]">
                {dict.hub.cardHuntSub}
              </p>
            </div>
            <MapIcon
              className="w-5 h-5 text-[var(--thl-accent)] shrink-0"
              aria-hidden="true"
            />
          </header>

          {/* Desktop Metric */}
          <div className="hidden md:flex flex-col gap-1 py-2">
            <p
              className={`font-mono text-[22px] leading-[28px] font-semibold tabular-nums ${
                huntPreview.netProfitPerHourGp >= 0
                  ? 'text-emerald-400'
                  : 'text-rose-400'
              }`}
            >
              {huntPreview.netProfitPerHourGp >= 0 ? '+' : ''}
              {formatGpCompact(huntPreview.netProfitPerHourGp, locale)}/h
            </p>
            <p className="text-[13px] text-[var(--thl-text-muted)] tabular-nums">
              Asura Mirror ·{' '}
              {formatMsg(dict.hub.cardHuntCostPerXp, {
                cost: formatGpCompact(huntPreview.costPer1kkXpGp, locale),
              })}
            </p>
          </div>

          {/* Mobile Metric + Inline Link */}
          <div className="md:hidden flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <span
                className={`font-mono text-[22px] leading-[28px] font-semibold tabular-nums ${
                  huntPreview.netProfitPerHourGp >= 0
                    ? 'text-emerald-400'
                    : 'text-rose-400'
                }`}
              >
                {huntPreview.netProfitPerHourGp >= 0 ? '+' : ''}
                {formatGpCompact(huntPreview.netProfitPerHourGp, locale)}/h
              </span>
              <button
                type="button"
                onClick={() => onNavigate('hunt')}
                className="inline-flex items-center gap-1 min-h-[36px] text-xs font-medium text-[var(--thl-accent)] hover:underline cursor-pointer whitespace-nowrap"
              >
                <span>{dict.hub.cardHuntCtaMobile}</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
            <p className="text-[13px] text-[var(--thl-text-muted)] tabular-nums">
              Asura Mirror ·{' '}
              {formatMsg(dict.hub.cardHuntCostPerXp, {
                cost: formatGpCompact(huntPreview.costPer1kkXpGp, locale),
              })}
            </p>
          </div>

          <footer className="hidden md:flex pt-3 border-t border-[var(--thl-border)] items-center justify-between">
            <span className="text-xs font-medium text-[var(--thl-text-muted)]">
              {dict.hub.cardHuntFooterLeft}
            </span>
            <button
              type="button"
              onClick={() => onNavigate('hunt')}
              className="inline-flex items-center gap-1.5 min-h-[36px] text-sm font-medium text-[var(--thl-accent)] hover:underline underline-offset-4 cursor-pointer whitespace-nowrap"
            >
              <span>{dict.hub.cardHuntCtaDesktop}</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </footer>
        </article>
      </section>

      {/* Recommended 3-Step Flow */}
      <section
        aria-label={dict.hub.ariaFlow}
        className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4 md:p-6"
      >
        <div className="flex items-center justify-between mb-3 md:mb-4">
          <h2 className="font-display text-lg font-semibold text-[var(--thl-text)]">
            <span className="md:hidden">{dict.hub.flowTitleMobile}</span>
            <span className="hidden md:inline">
              {dict.hub.flowTitleDesktop}
            </span>
          </h2>
          <span className="hidden md:inline text-xs font-medium text-[var(--thl-text-muted)]">
            {dict.hub.flowSubtitle}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-6 divide-y md:divide-y-0 md:divide-x divide-[var(--thl-border)]">
          <div className="pt-1 md:pt-0 md:pr-4 flex flex-col gap-1">
            <span className="font-mono text-xs font-medium text-[var(--thl-accent)]">
              <span className="md:hidden">{dict.hub.step1LabelMobile}</span>
              <span className="hidden md:inline">
                {dict.hub.step1LabelDesktop}
              </span>
            </span>
            <h3 className="hidden md:block text-base font-semibold text-[var(--thl-text)]">
              {dict.hub.step1Title}
            </h3>
            <p className="text-[13px] leading-[18px] text-[var(--thl-text-muted)]">
              <span className="md:hidden">{dict.hub.step1BodyMobile}</span>
              <span className="hidden md:inline">
                {dict.hub.step1BodyDesktop}
              </span>
            </p>
          </div>

          <div className="pt-3 md:pt-0 md:px-4 flex flex-col gap-1">
            <span className="font-mono text-xs font-medium text-[var(--thl-accent)]">
              <span className="md:hidden">{dict.hub.step2LabelMobile}</span>
              <span className="hidden md:inline">
                {dict.hub.step2LabelDesktop}
              </span>
            </span>
            <h3 className="hidden md:block text-base font-semibold text-[var(--thl-text)]">
              {dict.hub.step2Title}
            </h3>
            <p className="text-[13px] leading-[18px] text-[var(--thl-text-muted)]">
              <span className="md:hidden">{dict.hub.step2BodyMobile}</span>
              <span className="hidden md:inline">
                {dict.hub.step2BodyDesktop}
              </span>
            </p>
          </div>

          <div className="pt-3 md:pt-0 md:pl-4 flex flex-col gap-1">
            <span className="font-mono text-xs font-medium text-[var(--thl-accent)]">
              <span className="md:hidden">
                {isRubinOt
                  ? dict.hub.step3LabelMobile
                  : dict.hub.step3LabelMobileStandard}
              </span>
              <span className="hidden md:inline">
                {dict.hub.step3LabelDesktop}
              </span>
            </span>
            <h3 className="hidden md:block text-base font-semibold text-[var(--thl-text)]">
              {isRubinOt ? dict.hub.step3Title : dict.hub.step3TitleStandard}
            </h3>
            <p className="text-[13px] leading-[18px] text-[var(--thl-text-muted)]">
              <span className="md:hidden">{dict.hub.step3BodyMobile}</span>
              <span className="hidden md:inline">
                {dict.hub.step3BodyDesktop}
              </span>
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
