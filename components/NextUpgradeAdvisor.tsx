'use client';

import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Coins,
  Eye,
  HeartPulse,
  RotateCcw,
  Shield,
  SkipForward,
  Sparkles,
  Swords,
  TrendingUp,
} from 'lucide-react';
import { EquipmentSpriteImage } from '@/components/EquipmentSpriteImage';
import { UpgradeComparisonModal } from '@/components/UpgradeComparisonModal';
import { useUserSettings } from '@/hooks/useUserSettings';
import {
  type EquipmentItem,
  type EquipmentSlotId,
  shouldShowSpritePendingBadge,
} from '@/lib/equipment';
import type {
  KnightMeleeClass,
  PaladinWeaponClass,
  PlaystyleMode,
  SlotUpgradeCandidate,
  StatDeltaBadge,
  UpgradeFocus,
  UpgradeRecommendationResult,
} from '@/lib/equipment-recommender';
import { useI18n } from '@/lib/i18n/context';
import { formatGoldByPreference } from '@/lib/userSettings';
import type { VocationId } from '@/lib/spells';

interface NextUpgradeAdvisorProps {
  result: UpgradeRecommendationResult;
  vocation: VocationId;
  level: number;
  focus: UpgradeFocus;
  playstyle: PlaystyleMode;
  knightWeaponClass: KnightMeleeClass;
  paladinWeaponClass: PaladinWeaponClass;
  skippedCount: number;
  onChangeFocus: (focus: UpgradeFocus) => void;
  onChangePlaystyle: (playstyle: PlaystyleMode) => void;
  onChangeKnightWeaponClass: (cls: KnightMeleeClass) => void;
  onChangePaladinWeaponClass: (cls: PaladinWeaponClass) => void;
  onOpenSlotPicker: (slot: EquipmentSlotId) => void;
  onEquipSuggestedItem: (slot: EquipmentSlotId, item: EquipmentItem) => void;
  onSkipItem: (itemId: string) => void;
  onRestoreSkipped: () => void;
}

const KNIGHT_CLASSES: Array<{ id: KnightMeleeClass; label: string }> = [
  { id: 'axe', label: 'Axe' },
  { id: 'sword', label: 'Sword' },
  { id: 'club', label: 'Mace (Club)' },
];

const PALADIN_CLASSES: Array<{ id: PaladinWeaponClass; label: string }> = [
  { id: 'bow', label: 'Bow' },
  { id: 'crossbow', label: 'Crossbow' },
];

function translateDeltaLabel(
  deltaKey: string,
  fallback: string,
  eq: ReturnType<typeof useI18n>['dict']['equipment'],
): string {
  switch (deltaKey) {
    case 'armor':
      return eq.statDeltaArmor;
    case 'attack':
    case 'atkMod':
      return eq.statDeltaAttack;
    case 'defense':
      return eq.statDeltaDefense;
    case 'ml':
      return eq.statDeltaMl;
    case 'skill':
      return eq.statDeltaSkill;
    case 'physical':
      return eq.statDeltaPhysical;
    case 'leech':
      return eq.statDeltaLeech;
    case 'imbues':
      return eq.statDeltaImbues;
    case 'crit':
      return eq.statDeltaCrit;
    case 'speed':
      return eq.statDeltaSpeed;
    case 'shielding':
      return eq.statDeltaShielding;
    case 'critExtra':
      return eq.statDeltaCritExtra;
    case 'augment':
      return eq.statDeltaAugment;
    case 'augmentCd':
      return eq.statDeltaCooldown;
    default:
      return fallback;
  }
}

function DeltaRow({
  deltas,
  eq,
}: {
  deltas: StatDeltaBadge[];
  eq: ReturnType<typeof useI18n>['dict']['equipment'];
}) {
  if (deltas.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums">
      {deltas.map((d) => {
        const sign = d.delta > 0 ? '+' : '';
        const tone =
          d.delta > 0
            ? 'text-emerald-600 dark:text-emerald-400'
            : 'text-rose-500 dark:text-rose-400';
        return (
          <span key={d.key} className={tone}>
            {translateDeltaLabel(d.key, d.label, eq)} {sign}
            {d.delta}
            {d.unit}
          </span>
        );
      })}
    </div>
  );
}

function SuggestionCard({
  title,
  subtitle,
  candidate,
  highlighted,
  onCompare,
  onEquip,
  onSkip,
}: {
  title: string;
  subtitle: string;
  candidate: SlotUpgradeCandidate;
  highlighted?: boolean;
  onCompare: () => void;
  onEquip: () => void;
  onSkip: () => void;
}) {
  const { locale, dict, formatMsg } = useI18n();
  const { settings: userSettings } = useUserSettings();
  const eq = dict.equipment;
  const pendingSprite = shouldShowSpritePendingBadge(
    candidate.item,
    userSettings.itemSpriteStyle,
  );

  return (
    <div
      className={`rounded-lg border p-3.5 flex flex-col justify-between gap-3 ${
        highlighted
          ? 'border-[var(--thl-accent)]/60 bg-[var(--thl-bg)]'
          : 'border-[var(--thl-border)] bg-[var(--thl-bg)]'
      }`}
    >
      <div className="flex flex-col gap-2.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="text-xs font-semibold text-[var(--thl-text)] block">
              {title}
            </span>
            <span className="text-[11px] text-[var(--thl-text-muted)] block">
              {subtitle}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
              {formatMsg(eq.gainVsCurrentLabel, {
                pct: Math.round(candidate.gainPct),
              })}
            </span>
            <button
              type="button"
              onClick={onCompare}
              aria-label={`${eq.compareItemBtn}: ${candidate.item.name}`}
              title={eq.compareItemBtn}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[var(--thl-border)] text-[var(--thl-text-muted)] hover:border-[var(--thl-accent)] hover:text-[var(--thl-accent)] cursor-pointer transition-colors"
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex items-start gap-2.5">
          <div className="relative w-11 h-11 rounded-md bg-[#161a1f] border border-[#2c333b] shrink-0 p-1">
            <EquipmentSpriteImage
              item={candidate.item}
              slot={candidate.slot}
              sizes="44px"
            />
            {pendingSprite && (
              <span className="absolute bottom-0.5 right-0.5 px-1 rounded bg-black/85 text-[7px] font-mono text-zinc-300 leading-tight">
                {eq.spritePendingTag}
              </span>
            )}
          </div>

          <div className="flex-1 min-w-0">
            <h4 className="text-sm font-semibold text-[var(--thl-text)] truncate">
              {candidate.item.name}
            </h4>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono text-[var(--thl-text-muted)] tabular-nums mt-0.5">
              <span>Lvl {candidate.item.levelRequired}</span>
              {candidate.item.upgradeClass > 0 && (
                <span>C{candidate.item.upgradeClass}</span>
              )}
              {candidate.item.imbueSlots > 0 && (
                <span>{candidate.item.imbueSlots} Imb</span>
              )}
              {candidate.item.hands && <span>{candidate.item.hands}H</span>}
            </div>
          </div>
        </div>

        <DeltaRow deltas={candidate.deltas} eq={eq} />

        {candidate.replacesShieldName && (
          <p className="text-[11px] text-amber-500 flex items-center gap-1">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>
              {formatMsg(eq.replacesShieldWarning, {
                shield: candidate.replacesShieldName,
              })}
            </span>
          </p>
        )}

        {typeof candidate.consumableCostPerHourGp === 'number' &&
          candidate.consumableCostPerHourGp > 0 && (
            <p className="text-[11px] font-mono text-amber-400 flex items-center gap-1 tabular-nums">
              <Coins className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>
                {formatMsg(eq.consumableCostBadge, {
                  cost: formatGoldByPreference(
                    candidate.consumableCostPerHourGp,
                    userSettings.goldFormat,
                    locale,
                  ),
                })}
              </span>
            </p>
          )}
      </div>

      <div className="flex items-center gap-2 pt-2 border-t border-[var(--thl-border)]">
        <button
          type="button"
          onClick={onEquip}
          className={`flex-1 inline-flex items-center justify-center gap-1.5 min-h-[34px] px-3 rounded-lg text-xs font-semibold cursor-pointer transition-opacity hover:opacity-90 ${
            highlighted
              ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)]'
              : 'bg-[var(--thl-card-high)] border border-[var(--thl-border)] text-[var(--thl-text)] hover:border-[var(--thl-accent)]'
          }`}
        >
          <Check
            className={`w-3.5 h-3.5 ${
              highlighted ? '' : 'text-emerald-600 dark:text-emerald-400'
            }`}
            aria-hidden="true"
          />
          <span>{eq.equipSuggestionBtn}</span>
        </button>

        <button
          type="button"
          onClick={onSkip}
          className="inline-flex items-center justify-center gap-1 min-h-[34px] px-2.5 rounded-lg border border-[var(--thl-border)] text-[11px] font-medium text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] hover:border-[var(--thl-accent)] cursor-pointer transition-colors"
        >
          <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{eq.skipSuggestionBtn}</span>
        </button>
      </div>
    </div>
  );
}

export function NextUpgradeAdvisor({
  result,
  vocation,
  level,
  focus,
  playstyle,
  knightWeaponClass,
  paladinWeaponClass,
  skippedCount,
  onChangeFocus,
  onChangePlaystyle,
  onChangeKnightWeaponClass,
  onChangePaladinWeaponClass,
  onOpenSlotPicker,
  onEquipSuggestedItem,
  onSkipItem,
  onRestoreSkipped,
}: NextUpgradeAdvisorProps) {
  const { dict, formatMsg } = useI18n();
  const eq = dict.equipment;
  const [comparisonTarget, setComparisonTarget] = useState<{
    slot: EquipmentSlotId;
    currentItem: EquipmentItem;
    candidate: SlotUpgradeCandidate;
  } | null>(null);

  const focusOptions: Array<{
    id: UpgradeFocus;
    label: string;
    Icon: typeof Shield;
  }> = [
    { id: 'defense', label: eq.focusDefense, Icon: Shield },
    { id: 'attack', label: eq.focusAttack, Icon: Swords },
    { id: 'healing', label: eq.focusHealing, Icon: HeartPulse },
  ];

  const anchor = result.anchorSlot;
  const isSameNextAndBest = Boolean(
    anchor?.nextUpgrade &&
      anchor?.bestForLevel &&
      anchor.nextUpgrade.item.id === anchor.bestForLevel.item.id,
  );

  return (
    <section
      aria-label={eq.recommenderTitle}
      className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4 md:p-5 flex flex-col gap-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[var(--thl-text)] flex items-center gap-2">
            <TrendingUp
              className="w-4 h-4 text-[var(--thl-accent)]"
              aria-hidden="true"
            />
            <span>{eq.recommenderTitle}</span>
          </h2>
          <p className="text-xs text-[var(--thl-text-muted)] mt-0.5">
            {eq.recommenderSubtitle}
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-[var(--thl-border)] bg-[var(--thl-bg)] p-1 self-start shrink-0">
          {(['solo', 'party'] as PlaystyleMode[]).map((mode) => {
            const active = playstyle === mode;
            return (
              <button
                key={mode}
                type="button"
                aria-pressed={active}
                onClick={() => onChangePlaystyle(mode)}
                className={`min-h-[30px] px-2.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                  active
                    ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] font-semibold'
                    : 'text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
                }`}
              >
                {mode === 'solo' ? eq.playstyleSolo : eq.playstyleParty}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div
          role="group"
          aria-label={eq.focusLabel}
          className="grid grid-cols-3 gap-1.5 flex-1"
        >
          {focusOptions.map(({ id, label, Icon }) => {
            const active = focus === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={active}
                onClick={() => onChangeFocus(id)}
                className={`inline-flex items-center justify-center gap-1.5 min-h-[36px] px-2.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                  active
                    ? 'bg-[var(--thl-accent)] border-[var(--thl-accent)] text-[var(--thl-on-accent)] font-semibold'
                    : 'bg-[var(--thl-bg)] border-[var(--thl-border)] text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] hover:border-[var(--thl-accent)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>

        {vocation === 'ek' && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span className="text-[11px] font-medium text-[var(--thl-text-muted)]">
              {eq.weaponTypePrompt}
            </span>
            <div
              role="group"
              aria-label={eq.knightWeaponClassLabel}
              className="flex items-center gap-1 rounded-lg border border-[var(--thl-border)] bg-[var(--thl-bg)] p-1"
            >
              {KNIGHT_CLASSES.map((cls) => {
                const active = knightWeaponClass === cls.id;
                return (
                  <button
                    key={cls.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onChangeKnightWeaponClass(cls.id)}
                    className={`min-h-[28px] px-2 rounded text-[11px] font-mono font-medium cursor-pointer transition-colors ${
                      active
                        ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] font-semibold'
                        : 'text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
                    }`}
                  >
                    {cls.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {vocation === 'rp' && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span className="text-[11px] font-medium text-[var(--thl-text-muted)]">
              {eq.weaponTypePrompt}
            </span>
            <div
              role="group"
              aria-label={eq.paladinWeaponClassLabel}
              className="flex items-center gap-1 rounded-lg border border-[var(--thl-border)] bg-[var(--thl-bg)] p-1"
            >
              {PALADIN_CLASSES.map((cls) => {
                const active = paladinWeaponClass === cls.id;
                return (
                  <button
                    key={cls.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onChangePaladinWeaponClass(cls.id)}
                    className={`min-h-[28px] px-2.5 rounded text-[11px] font-mono font-medium cursor-pointer transition-colors ${
                      active
                        ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] font-semibold'
                        : 'text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
                    }`}
                  >
                    {cls.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {(vocation === 'ed' || vocation === 'ms' || vocation === 'em') && (
          <span className="font-mono text-[11px] text-[var(--thl-text-muted)] px-2.5 py-1.5 rounded-lg border border-[var(--thl-border)] bg-[var(--thl-bg)] shrink-0">
            {vocation === 'ed'
              ? eq.vocationRuleRodBook
              : vocation === 'ms'
                ? eq.vocationRuleWandBook
                : eq.vocationRuleFist}
          </span>
        )}
      </div>

      {result.emptyCombatSlots.length > 0 && (
        <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 flex flex-col gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-500 dark:text-amber-300">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>
              {formatMsg(eq.emptySlotsTitle, {
                count: result.emptyCombatSlots.length,
              })}
            </span>
          </div>
          <p className="text-[11px] text-[var(--thl-text-muted)]">
            {eq.emptySlotsBody}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {result.emptyCombatSlots.map((slot) => (
              <button
                key={slot}
                type="button"
                onClick={() => onOpenSlotPicker(slot)}
                className="min-h-[30px] px-2.5 rounded-md border border-amber-500/40 bg-[var(--thl-bg)] text-[11px] font-medium text-[var(--thl-text)] hover:border-[var(--thl-accent)] cursor-pointer transition-colors"
              >
                {formatMsg(eq.emptySlotEquipBtn, {
                  slot: eq.slotLabels[slot],
                })}
              </button>
            ))}
          </div>
        </div>
      )}

      {result.equippedCombatCount === 0 ? (
        <div className="rounded-lg border border-[var(--thl-border)] bg-[var(--thl-bg)] p-4 text-center flex flex-col gap-1">
          <p className="text-sm font-semibold text-[var(--thl-text)]">
            {eq.noGearTitle}
          </p>
          <p className="text-xs text-[var(--thl-text-muted)]">{eq.noGearBody}</p>
        </div>
      ) : result.allSlotsAtLevelCap ? (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-4 flex flex-col gap-1.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{formatMsg(eq.allCappedTitle, { lvl: level })}</span>
          </div>
          <p className="text-xs text-[var(--thl-text-muted)]">
            {eq.allCappedBody}
          </p>
          {result.nextLevelUnlockHint && (
            <p className="text-xs font-mono text-[var(--thl-accent)] tabular-nums mt-0.5">
              {formatMsg(eq.nextUnlockHint, {
                item: result.nextLevelUnlockHint.item.name,
                slot: eq.slotLabels[result.nextLevelUnlockHint.slot],
                reqLvl: result.nextLevelUnlockHint.item.levelRequired,
                diff: result.nextLevelUnlockHint.levelsRemaining,
              })}
            </p>
          )}
        </div>
      ) : anchor && anchor.nextUpgrade ? (
        <div className="flex flex-col gap-3">
          <div className="rounded-lg border border-[var(--thl-border)] bg-[var(--thl-bg)] p-3 flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-[var(--thl-text-muted)]">
                  {eq.weakestAnchorLabel}:
                </span>
                <span className="font-semibold text-[var(--thl-accent)]">
                  {eq.slotLabels[anchor.slot]}
                </span>
                <span className="text-[var(--thl-text-muted)] truncate">
                  ({formatMsg(eq.currentVsRecommended, {
                    current: anchor.currentItem.name,
                  })})
                </span>
              </div>
              <span className="font-mono text-xs font-semibold text-[var(--thl-text)] tabular-nums shrink-0">
                {formatMsg(eq.maturityLabel, {
                  pct: anchor.maturityPct,
                  lvl: level,
                })}
              </span>
            </div>

            <div className="h-1.5 w-full rounded-full bg-[var(--thl-border)] overflow-hidden">
              <div
                className="h-full rounded-full bg-[var(--thl-accent)] transition-all duration-200"
                style={{ width: `${Math.max(4, anchor.maturityPct)}%` }}
              />
            </div>

            {result.slotRankings.length > 1 && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-[11px] font-mono text-[var(--thl-text-muted)] tabular-nums">
                {result.slotRankings.slice(0, 4).map((entry) => (
                  <span
                    key={entry.slot}
                    className={
                      entry.slot === anchor.slot
                        ? 'text-[var(--thl-accent)] font-semibold'
                        : ''
                    }
                  >
                    {eq.slotLabels[entry.slot]} {entry.maturityPct}%
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <SuggestionCard
              title={eq.optionNextTitle}
              subtitle={
                isSameNextAndBest
                  ? eq.optionSameAsNextNote
                  : eq.optionNextSub
              }
              candidate={anchor.nextUpgrade}
              highlighted={!result.crossSlotOpportunity}
              onCompare={() =>
                setComparisonTarget({
                  slot: anchor.slot,
                  currentItem: anchor.currentItem,
                  candidate: anchor.nextUpgrade!,
                })
              }
              onEquip={() =>
                onEquipSuggestedItem(anchor.slot, anchor.nextUpgrade!.item)
              }
              onSkip={() => onSkipItem(anchor.nextUpgrade!.item.id)}
            />

            {anchor.bestForLevel && !isSameNextAndBest && (
              <SuggestionCard
                title={formatMsg(eq.optionBestLevelTitle, { lvl: level })}
                subtitle={formatMsg(eq.optionBestLevelSub, {
                  slot: eq.slotLabels[anchor.slot],
                })}
                candidate={anchor.bestForLevel}
                onCompare={() =>
                  setComparisonTarget({
                    slot: anchor.slot,
                    currentItem: anchor.currentItem,
                    candidate: anchor.bestForLevel!,
                  })
                }
                onEquip={() =>
                  onEquipSuggestedItem(anchor.slot, anchor.bestForLevel!.item)
                }
                onSkip={() => onSkipItem(anchor.bestForLevel!.item.id)}
              />
            )}
          </div>

          {result.crossSlotOpportunity && (
            <div className="rounded-lg border border-[var(--thl-accent)]/60 bg-[var(--thl-accent-mist-fade)] p-3.5 flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--thl-accent)]">
                    <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{eq.crossSlotBadge}</span>
                  </span>
                  <span className="font-mono text-[11px] text-[var(--thl-text-muted)] tabular-nums">
                    {eq.slotLabels[result.crossSlotOpportunity.secondarySlot]}{' '}
                    {result.crossSlotOpportunity.secondaryMaturityPct}%
                  </span>
                </div>
                <h3 className="text-sm font-semibold text-[var(--thl-text)]">
                  {formatMsg(eq.crossSlotTitle, {
                    slot: eq.slotLabels[result.crossSlotOpportunity.secondarySlot],
                  })}
                </h3>
                <p className="text-xs text-[var(--thl-text-muted)] leading-relaxed">
                  {formatMsg(eq.crossSlotExplain, {
                    current: result.crossSlotOpportunity.secondaryCurrentItem.name,
                    item: result.crossSlotOpportunity.candidate.item.name,
                    slot: eq.slotLabels[result.crossSlotOpportunity.secondarySlot],
                    advantagePct: result.crossSlotOpportunity.advantagePctOverAnchorNext,
                    anchorSlot: eq.slotLabels[anchor.slot],
                    anchorNext: anchor.nextUpgrade.item.name,
                  })}{' '}
                  {result.crossSlotOpportunity.beatsAnchorBestInLevel &&
                    anchor.bestForLevel &&
                    formatMsg(eq.crossSlotBeatsBestNote, {
                      anchorSlot: eq.slotLabels[anchor.slot],
                      bestItem: anchor.bestForLevel.item.name,
                    })}{' '}
                  <span className="text-[var(--thl-text)]/80">
                    {formatMsg(eq.crossSlotAnchorRuleNote, {
                      anchorSlot: eq.slotLabels[anchor.slot],
                    })}
                  </span>
                </p>
              </div>

              <SuggestionCard
                title={formatMsg(eq.crossSlotTitle, {
                  slot: eq.slotLabels[result.crossSlotOpportunity.secondarySlot],
                })}
                subtitle={formatMsg(eq.currentVsRecommended, {
                  current: result.crossSlotOpportunity.secondaryCurrentItem.name,
                })}
                candidate={result.crossSlotOpportunity.candidate}
                highlighted
                onCompare={() =>
                  setComparisonTarget({
                    slot: result.crossSlotOpportunity!.secondarySlot,
                    currentItem: result.crossSlotOpportunity!.secondaryCurrentItem,
                    candidate: result.crossSlotOpportunity!.candidate,
                  })
                }
                onEquip={() =>
                  onEquipSuggestedItem(
                    result.crossSlotOpportunity!.secondarySlot,
                    result.crossSlotOpportunity!.candidate.item,
                  )
                }
                onSkip={() =>
                  onSkipItem(result.crossSlotOpportunity!.candidate.item.id)
                }
              />
            </div>
          )}
        </div>
      ) : null}

      {skippedCount > 0 && (
        <div className="pt-2 border-t border-[var(--thl-border)] flex items-center justify-between gap-2 text-xs">
          <span className="font-mono text-[var(--thl-text-muted)] tabular-nums">
            {formatMsg(eq.skippedCountLabel, { count: skippedCount })}
          </span>
          <button
            type="button"
            onClick={onRestoreSkipped}
            className="inline-flex items-center gap-1.5 min-h-[30px] px-2.5 rounded-lg border border-[var(--thl-border)] bg-[var(--thl-bg)] text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] hover:border-[var(--thl-accent)] cursor-pointer transition-colors"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            <span>{eq.restoreSkippedBtn}</span>
          </button>
        </div>
      )}

      {comparisonTarget && (
        <UpgradeComparisonModal
          slot={comparisonTarget.slot}
          currentItem={comparisonTarget.currentItem}
          candidate={comparisonTarget.candidate}
          scoringContext={{
            vocation,
            focus,
            playstyle,
            knightWeaponClass: result.effectiveKnightWeaponClass,
          }}
          onClose={() => setComparisonTarget(null)}
          onEquip={() =>
            onEquipSuggestedItem(
              comparisonTarget.slot,
              comparisonTarget.candidate.item,
            )
          }
          onSkip={() => onSkipItem(comparisonTarget.candidate.item.id)}
        />
      )}
    </section>
  );
}
