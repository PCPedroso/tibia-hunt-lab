'use client';

import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, EyeOff, X } from 'lucide-react';
import { EquipmentSpriteImage } from '@/components/EquipmentSpriteImage';
import { useUserSettings } from '@/hooks/useUserSettings';
import {
  EQUIPMENT_ELEMENTS,
  type EquipmentItem,
  type EquipmentSlotId,
  shouldShowSpritePendingBadge,
} from '@/lib/equipment';
import type { SlotUpgradeCandidate } from '@/lib/equipment-recommender';
import { useI18n } from '@/lib/i18n/context';

interface UpgradeComparisonModalProps {
  slot: EquipmentSlotId;
  currentItem: EquipmentItem;
  candidate: SlotUpgradeCandidate;
  onClose: () => void;
  onEquip: () => void;
  onSkip: () => void;
}

interface CompareRow {
  key: string;
  label: string;
  currentText: string;
  nextText: string;
  diffText: string;
  diffTone: 'positive' | 'negative' | 'neutral';
  isDifferent: boolean;
}

interface CompareSection {
  id: string;
  title: string;
  rows: CompareRow[];
}

function fmtNum(val: number, suffix = ''): string {
  const rounded = Number(val.toFixed(1));
  return `${rounded}${suffix}`;
}

function makeNumericRow(
  key: string,
  label: string,
  currentVal: number,
  nextVal: number,
  options?: { suffix?: string; neutralDiff?: boolean; showIfZero?: boolean },
): CompareRow | null {
  const suffix = options?.suffix ?? '';
  const cur = Number((currentVal || 0).toFixed(1));
  const next = Number((nextVal || 0).toFixed(1));
  if (!options?.showIfZero && cur === 0 && next === 0) return null;

  const diff = Number((next - cur).toFixed(1));
  const isDifferent = diff !== 0;
  const diffText =
    diff === 0 ? '—' : `${diff > 0 ? '+' : ''}${fmtNum(diff, suffix)}`;
  const diffTone: CompareRow['diffTone'] = options?.neutralDiff
    ? 'neutral'
    : diff > 0
      ? 'positive'
      : diff < 0
        ? 'negative'
        : 'neutral';

  return {
    key,
    label,
    currentText: fmtNum(cur, suffix),
    nextText: fmtNum(next, suffix),
    diffText,
    diffTone,
    isDifferent,
  };
}

function makeTextRow(
  key: string,
  label: string,
  currentVal?: string,
  nextVal?: string,
): CompareRow | null {
  const cur = currentVal?.trim() || '';
  const next = nextVal?.trim() || '';
  if (!cur && !next) return null;
  const isDifferent = cur !== next;
  return {
    key,
    label,
    currentText: cur || '—',
    nextText: next || '—',
    diffText: isDifferent ? '≠' : '—',
    diffTone: 'neutral',
    isDifferent,
  };
}

export function UpgradeComparisonModal({
  slot,
  currentItem,
  candidate,
  onClose,
  onEquip,
  onSkip,
}: UpgradeComparisonModalProps) {
  const { dict, formatMsg } = useI18n();
  const { settings: userSettings } = useUserSettings();
  const eq = dict.equipment;
  const [diffOnly, setDiffOnly] = useState(true);

  const nextItem = candidate.item;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const sections = useMemo<CompareSection[]>(() => {
    const baseRows = [
      makeNumericRow('level', eq.compareLabelLevel, currentItem.levelRequired, nextItem.levelRequired, {
        neutralDiff: true,
        showIfZero: true,
      }),
      makeNumericRow('class', eq.compareLabelClass, currentItem.upgradeClass, nextItem.upgradeClass),
      makeNumericRow('imbues', eq.compareLabelImbues, currentItem.imbueSlots, nextItem.imbueSlots),
      makeNumericRow('weight', eq.compareLabelWeight, currentItem.weightOz, nextItem.weightOz, {
        suffix: ' oz',
        neutralDiff: true,
      }),
      makeTextRow(
        'hands',
        eq.compareLabelHands,
        currentItem.hands ? `${currentItem.hands}H` : undefined,
        nextItem.hands ? `${nextItem.hands}H` : undefined,
      ),
      makeNumericRow('range', eq.compareLabelRange, currentItem.range ?? 0, nextItem.range ?? 0),
      makeNumericRow('volume', eq.compareLabelVolume, currentItem.volume ?? 0, nextItem.volume ?? 0),
    ].filter((r): r is CompareRow => r !== null);

    const combatRows = [
      makeNumericRow('armor', eq.statDeltaArmor, currentItem.armor, nextItem.armor),
      makeNumericRow(
        'atkPhys',
        eq.compareLabelAtkPhys,
        currentItem.attackPhysical ?? 0,
        nextItem.attackPhysical ?? 0,
      ),
      makeNumericRow(
        'atkElem',
        eq.compareLabelAtkElem,
        currentItem.attackElement ?? 0,
        nextItem.attackElement ?? 0,
      ),
      makeNumericRow(
        'atkMod',
        eq.compareLabelAtkMod,
        currentItem.atkMod ?? 0,
        nextItem.atkMod ?? 0,
      ),
      makeNumericRow(
        'hitMod',
        eq.compareLabelHitMod,
        currentItem.hitMod ?? 0,
        nextItem.hitMod ?? 0,
        { suffix: '%' },
      ),
      makeTextRow('dmgRange', eq.compareLabelDmgRange, currentItem.damageRange, nextItem.damageRange),
      makeNumericRow(
        'defense',
        eq.compareLabelDef,
        currentItem.defense ?? 0,
        nextItem.defense ?? 0,
      ),
      makeNumericRow(
        'defMod',
        eq.compareLabelDefMod,
        currentItem.defenseMod ?? 0,
        nextItem.defenseMod ?? 0,
      ),
    ].filter((r): r is CompareRow => r !== null);

    const bonusRows = [
      makeNumericRow(
        'ml',
        eq.statDeltaMl,
        currentItem.bonuses.magicLevel ?? 0,
        nextItem.bonuses.magicLevel ?? 0,
      ),
      makeNumericRow(
        'melee',
        eq.compareLabelMelee,
        currentItem.bonuses.meleeSkill ?? 0,
        nextItem.bonuses.meleeSkill ?? 0,
      ),
      makeNumericRow(
        'sword',
        eq.compareLabelSword,
        currentItem.bonuses.swordSkill ?? 0,
        nextItem.bonuses.swordSkill ?? 0,
      ),
      makeNumericRow(
        'axe',
        eq.compareLabelAxe,
        currentItem.bonuses.axeSkill ?? 0,
        nextItem.bonuses.axeSkill ?? 0,
      ),
      makeNumericRow(
        'club',
        eq.compareLabelClub,
        currentItem.bonuses.clubSkill ?? 0,
        nextItem.bonuses.clubSkill ?? 0,
      ),
      makeNumericRow(
        'distance',
        eq.compareLabelDistance,
        currentItem.bonuses.distanceSkill ?? 0,
        nextItem.bonuses.distanceSkill ?? 0,
      ),
      makeNumericRow(
        'fist',
        eq.compareLabelFist,
        currentItem.bonuses.fistSkill ?? 0,
        nextItem.bonuses.fistSkill ?? 0,
      ),
      makeNumericRow(
        'shielding',
        eq.statDeltaShielding,
        currentItem.bonuses.shielding ?? 0,
        nextItem.bonuses.shielding ?? 0,
      ),
      makeNumericRow(
        'critChance',
        eq.compareLabelCritChance,
        currentItem.bonuses.critChancePct ?? 0,
        nextItem.bonuses.critChancePct ?? 0,
        { suffix: '%' },
      ),
      makeNumericRow(
        'critExtra',
        eq.compareLabelCritExtra,
        currentItem.bonuses.critExtraDmgPct ?? 0,
        nextItem.bonuses.critExtraDmgPct ?? 0,
        { suffix: '%' },
      ),
      makeNumericRow(
        'lifeLeech',
        eq.compareLabelLifeLeech,
        currentItem.bonuses.lifeLeechPct ?? 0,
        nextItem.bonuses.lifeLeechPct ?? 0,
        { suffix: '%' },
      ),
      makeNumericRow(
        'manaLeech',
        eq.compareLabelManaLeech,
        currentItem.bonuses.manaLeechPct ?? 0,
        nextItem.bonuses.manaLeechPct ?? 0,
        { suffix: '%' },
      ),
      makeNumericRow(
        'perfectShot',
        eq.compareLabelPerfectShot,
        currentItem.bonuses.perfectShot ?? 0,
        nextItem.bonuses.perfectShot ?? 0,
      ),
      makeNumericRow(
        'reflect',
        eq.compareLabelReflect,
        currentItem.bonuses.damageReflection ?? 0,
        nextItem.bonuses.damageReflection ?? 0,
      ),
      makeNumericRow(
        'speed',
        eq.statDeltaSpeed,
        currentItem.bonuses.speed ?? 0,
        nextItem.bonuses.speed ?? 0,
      ),
    ].filter((r): r is CompareRow => r !== null);

    const resistRows = EQUIPMENT_ELEMENTS.map((el) => {
      const label =
        el === 'Physical'
          ? eq.statDeltaPhysical
          : el === 'LifeDrain'
            ? 'Life Drain'
            : el === 'ManaDrain'
              ? 'Mana Drain'
              : el;
      return makeNumericRow(
        `res_${el}`,
        label,
        currentItem.resist[el] ?? 0,
        nextItem.resist[el] ?? 0,
        { suffix: '%' },
      );
    }).filter((r): r is CompareRow => r !== null);

    const list: CompareSection[] = [
      { id: 'base', title: eq.compareSectionBase, rows: baseRows },
      { id: 'combat', title: eq.compareSectionCombat, rows: combatRows },
      { id: 'bonuses', title: eq.compareSectionBonuses, rows: bonusRows },
      { id: 'resists', title: eq.compareSectionResists, rows: resistRows },
    ];

    return list
      .map((sec) => ({
        ...sec,
        rows: diffOnly ? sec.rows.filter((r) => r.isDifferent) : sec.rows,
      }))
      .filter((sec) => sec.rows.length > 0);
  }, [currentItem, nextItem, diffOnly, eq]);

  const hasAugments = Boolean(currentItem.augments?.trim() || nextItem.augments?.trim());
  const currentPendingSprite = shouldShowSpritePendingBadge(
    currentItem,
    userSettings.itemSpriteStyle,
  );
  const nextPendingSprite = shouldShowSpritePendingBadge(
    nextItem,
    userSettings.itemSpriteStyle,
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="upgrade-compare-modal-title"
        className="w-full max-w-2xl max-h-[90vh] overflow-hidden rounded-xl border border-[var(--thl-border)] bg-[var(--thl-card)] text-[var(--thl-text)] flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--thl-border)] px-5 py-4">
          <div className="min-w-0">
            <h3
              id="upgrade-compare-modal-title"
              className="text-base font-semibold text-[var(--thl-text)]"
            >
              {eq.compareModalTitle}
            </h3>
            <p className="mt-0.5 text-xs text-[var(--thl-text-muted)]">
              {eq.slotLabels[slot]}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={eq.compareCloseBtn}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--thl-border)] text-[var(--thl-text-muted)] hover:border-[var(--thl-accent)] hover:text-[var(--thl-text)] cursor-pointer transition-colors"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="overflow-y-auto px-5 py-4 flex flex-col gap-4">
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 pb-3 border-b border-[var(--thl-border)]">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="relative h-11 w-11 shrink-0 rounded-md border border-[#2c333b] bg-[#161a1f] p-1">
                <EquipmentSpriteImage item={currentItem} slot={slot} sizes="44px" />
                {currentPendingSprite && (
                  <span className="absolute bottom-0.5 right-0.5 rounded bg-black/85 px-1 text-[7px] font-mono leading-tight text-zinc-300">
                    {eq.spritePendingTag}
                  </span>
                )}
              </div>
              <div className="min-w-0">
                <span className="block text-[11px] text-[var(--thl-text-muted)]">
                  {eq.compareEquippedLabel}
                </span>
                <p className="truncate text-sm font-semibold text-[var(--thl-text)]">
                  {currentItem.name}
                </p>
                <span className="font-mono text-[11px] tabular-nums text-[var(--thl-text-muted)]">
                  Lvl {currentItem.levelRequired}
                  {currentItem.upgradeClass > 0 ? ` · C${currentItem.upgradeClass}` : ''}
                  {currentItem.imbueSlots > 0 ? ` · ${currentItem.imbueSlots} Imb` : ''}
                </span>
              </div>
            </div>

            <ArrowRight
              className="h-4 w-4 shrink-0 text-[var(--thl-accent)]"
              aria-hidden="true"
            />

            <div className="flex items-center gap-2.5 min-w-0 justify-end text-right">
              <div className="min-w-0">
                <span className="block text-[11px] text-[var(--thl-accent)]">
                  {eq.compareSuggestedLabel} ·{' '}
                  <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {formatMsg(eq.gainVsCurrentLabel, {
                      pct: Math.round(candidate.gainPct),
                    })}
                  </span>
                </span>
                <p className="truncate text-sm font-semibold text-[var(--thl-text)]">
                  {nextItem.name}
                </p>
                <span className="font-mono text-[11px] tabular-nums text-[var(--thl-text-muted)]">
                  Lvl {nextItem.levelRequired}
                  {nextItem.upgradeClass > 0 ? ` · C${nextItem.upgradeClass}` : ''}
                  {nextItem.imbueSlots > 0 ? ` · ${nextItem.imbueSlots} Imb` : ''}
                </span>
              </div>
              <div className="relative h-11 w-11 shrink-0 rounded-md border border-[var(--thl-accent)]/50 bg-[#161a1f] p-1">
                <EquipmentSpriteImage item={nextItem} slot={slot} sizes="44px" />
                {nextPendingSprite && (
                  <span className="absolute bottom-0.5 right-0.5 rounded bg-black/85 px-1 text-[7px] font-mono leading-tight text-zinc-300">
                    {eq.spritePendingTag}
                  </span>
                )}
              </div>
            </div>
          </div>

          {candidate.replacesShieldName && (
            <p className="flex items-center gap-1.5 text-xs text-amber-500">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                {formatMsg(eq.replacesShieldWarning, {
                  shield: candidate.replacesShieldName,
                })}
              </span>
            </p>
          )}

          <div className="flex items-center justify-end">
            <div className="inline-flex items-center gap-1 rounded-lg border border-[var(--thl-border)] bg-[var(--thl-bg)] p-1">
              <button
                type="button"
                aria-pressed={diffOnly}
                onClick={() => setDiffOnly(true)}
                className={`min-h-[28px] rounded-md px-2.5 text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  diffOnly
                    ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] font-semibold'
                    : 'text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
                }`}
              >
                {eq.compareDiffOnlyBtn}
              </button>
              <button
                type="button"
                aria-pressed={!diffOnly}
                onClick={() => setDiffOnly(false)}
                className={`min-h-[28px] rounded-md px-2.5 text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  !diffOnly
                    ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] font-semibold'
                    : 'text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
                }`}
              >
                {eq.compareShowAllBtn}
              </button>
            </div>
          </div>

          {sections.length === 0 ? (
            <p className="py-6 text-center text-xs text-[var(--thl-text-muted)]">
              {eq.compareNoDiff}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--thl-border)] text-[11px] font-medium text-[var(--thl-text-muted)]">
                    <th className="py-2 pr-3 text-left font-medium">{eq.compareAttrColumn}</th>
                    <th className="px-2 py-2 text-right font-medium">{eq.compareEquippedLabel}</th>
                    <th className="px-2 py-2 text-right font-medium">{eq.compareSuggestedLabel}</th>
                    <th className="py-2 pl-2 text-right font-medium">{eq.compareDiffColumn}</th>
                  </tr>
                </thead>
                <tbody>
                  {sections.map((section) => (
                    <SectionRows key={section.id} section={section} />
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {hasAugments && (
            <div className="border-t border-[var(--thl-border)] pt-3 flex flex-col gap-2">
              <span className="text-[11px] font-semibold text-[var(--thl-text-muted)]">
                {eq.compareSectionAugments}
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="block text-[11px] text-[var(--thl-text-muted)] mb-0.5">
                    {eq.compareEquippedLabel}
                  </span>
                  <p className="text-[var(--thl-text)] leading-relaxed">
                    {currentItem.augments?.trim() || '—'}
                  </p>
                </div>
                <div>
                  <span className="block text-[11px] text-[var(--thl-accent)] mb-0.5">
                    {eq.compareSuggestedLabel}
                  </span>
                  <p className="text-[var(--thl-text)] leading-relaxed">
                    {nextItem.augments?.trim() || '—'}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--thl-border)] px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] rounded-lg border border-[var(--thl-border)] bg-[var(--thl-bg)] px-4 text-xs font-medium text-[var(--thl-text-muted)] hover:border-[var(--thl-accent)] hover:text-[var(--thl-text)] cursor-pointer transition-colors"
          >
            {eq.compareCloseBtn}
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onSkip();
                onClose();
              }}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[var(--thl-border)] bg-[var(--thl-bg)] px-3.5 text-xs font-medium text-[var(--thl-text-muted)] hover:border-[var(--thl-accent)] hover:text-[var(--thl-text)] cursor-pointer transition-colors"
            >
              <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{eq.skipSuggestionBtn}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onEquip();
                onClose();
              }}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[var(--thl-accent)] px-4 text-xs font-semibold text-[var(--thl-on-accent)] hover:opacity-90 cursor-pointer transition-opacity"
            >
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{eq.equipSuggestionBtn}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function SectionRows({ section }: { section: CompareSection }) {
  return (
    <>
      <tr className="bg-[var(--thl-bg)]/70">
        <td
          colSpan={4}
          className="px-2 py-1.5 text-[11px] font-semibold text-[var(--thl-text-muted)]"
        >
          {section.title}
        </td>
      </tr>
      {section.rows.map((row) => {
        const toneClass =
          row.diffTone === 'positive'
            ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
            : row.diffTone === 'negative'
              ? 'text-rose-500 dark:text-rose-400 font-semibold'
              : 'text-[var(--thl-text-muted)]';
        return (
          <tr
            key={row.key}
            className="border-t border-[var(--thl-border)]/70 hover:bg-[var(--thl-bg)]/40 transition-colors"
          >
            <td className="py-2 pr-3 text-[var(--thl-text)]">{row.label}</td>
            <td className="px-2 py-2 text-right font-mono tabular-nums text-[var(--thl-text-muted)]">
              {row.currentText}
            </td>
            <td className="px-2 py-2 text-right font-mono tabular-nums text-[var(--thl-text)]">
              {row.nextText}
            </td>
            <td className={`py-2 pl-2 text-right font-mono tabular-nums ${toneClass}`}>
              {row.diffText}
            </td>
          </tr>
        );
      })}
    </>
  );
}
