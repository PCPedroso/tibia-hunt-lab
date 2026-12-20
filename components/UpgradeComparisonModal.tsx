'use client';

import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, Scale, SkipForward, X } from 'lucide-react';
import { EquipmentSpriteImage } from '@/components/EquipmentSpriteImage';
import type {
  EquipmentElement,
  EquipmentItem,
  EquipmentSlotId,
} from '@/lib/equipment';
import type { SlotUpgradeCandidate } from '@/lib/equipment-recommender';
import { useI18n } from '@/lib/i18n/context';

export interface UpgradeComparisonModalProps {
  slot: EquipmentSlotId;
  currentItem: EquipmentItem | null;
  candidate: SlotUpgradeCandidate;
  onClose: () => void;
  onEquip: () => void;
  onSkip: () => void;
}

interface CompareRow {
  key: string;
  label: string;
  currentText: string;
  candidateText: string;
  diffText: string;
  diffTone: 'better' | 'worse' | 'neutral';
  changed: boolean;
}

interface CompareSection {
  id: string;
  title: string;
  rows: CompareRow[];
}

const RESIST_ELEMENTS: EquipmentElement[] = [
  'Physical',
  'Fire',
  'Ice',
  'Energy',
  'Earth',
  'Death',
  'Holy',
  'LifeDrain',
  'ManaDrain',
];

function makeNumericRow(params: {
  key: string;
  label: string;
  currentVal?: number | null;
  candidateVal?: number | null;
  unit?: string;
  lowerIsBetter?: boolean;
  hideWhenBothZero?: boolean;
}): CompareRow | null {
  const {
    key,
    label,
    currentVal,
    candidateVal,
    unit = '',
    lowerIsBetter = false,
    hideWhenBothZero = true,
  } = params;
  const a = currentVal ?? 0;
  const b = candidateVal ?? 0;
  if (hideWhenBothZero && a === 0 && b === 0) return null;
  const delta = Number((b - a).toFixed(2));
  const changed = delta !== 0;
  let diffTone: CompareRow['diffTone'] = 'neutral';
  if (changed) {
    const isPositive = lowerIsBetter ? delta < 0 : delta > 0;
    diffTone = isPositive ? 'better' : 'worse';
  }
  const diffText = changed
    ? `${delta > 0 ? '+' : ''}${delta}${unit}`
    : '—';
  return {
    key,
    label,
    currentText: a !== 0 || currentVal !== undefined ? `${a}${unit}` : '—',
    candidateText: b !== 0 || candidateVal !== undefined ? `${b}${unit}` : '—',
    diffText,
    diffTone,
    changed,
  };
}

function makeTextRow(params: {
  key: string;
  label: string;
  currentText?: string | null;
  candidateText?: string | null;
}): CompareRow | null {
  const a = params.currentText?.trim() || '';
  const b = params.candidateText?.trim() || '';
  if (!a && !b) return null;
  const changed = a !== b;
  return {
    key: params.key,
    label: params.label,
    currentText: a || '—',
    candidateText: b || '—',
    diffText: changed ? '≠' : '—',
    diffTone: 'neutral',
    changed,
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
  const { dict } = useI18n();
  const eq = dict.equipment;
  const [diffOnly, setDiffOnly] = useState(true);
  const nextItem = candidate.item;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const sections = useMemo<CompareSection[]>(() => {
    const baseRows = [
      makeNumericRow({
        key: 'levelRequired',
        label: eq.compareLabelLevel,
        currentVal: currentItem?.levelRequired,
        candidateVal: nextItem.levelRequired,
        lowerIsBetter: true,
        hideWhenBothZero: false,
      }),
      makeNumericRow({
        key: 'upgradeClass',
        label: eq.compareLabelClass,
        currentVal: currentItem?.upgradeClass,
        candidateVal: nextItem.upgradeClass,
      }),
      makeNumericRow({
        key: 'imbueSlots',
        label: eq.compareLabelImbues,
        currentVal: currentItem?.imbueSlots,
        candidateVal: nextItem.imbueSlots,
      }),
      makeNumericRow({
        key: 'weightOz',
        label: eq.compareLabelWeight,
        currentVal: currentItem?.weightOz,
        candidateVal: nextItem.weightOz,
        unit: ' oz',
        lowerIsBetter: true,
      }),
      makeNumericRow({
        key: 'hands',
        label: eq.compareLabelHands,
        currentVal: currentItem?.hands,
        candidateVal: nextItem.hands,
        lowerIsBetter: true,
      }),
      makeNumericRow({
        key: 'range',
        label: eq.compareLabelRange,
        currentVal: currentItem?.range,
        candidateVal: nextItem.range,
      }),
      makeNumericRow({
        key: 'volume',
        label: eq.compareLabelVolume,
        currentVal: currentItem?.volume,
        candidateVal: nextItem.volume,
      }),
    ].filter((r): r is CompareRow => r !== null);

    const combatRows = [
      makeNumericRow({
        key: 'armor',
        label: eq.statLabels.armor,
        currentVal: currentItem?.armor,
        candidateVal: nextItem.armor,
      }),
      makeNumericRow({
        key: 'attackPhysical',
        label: eq.compareLabelAtkPhys,
        currentVal: currentItem?.attackPhysical,
        candidateVal: nextItem.attackPhysical,
      }),
      makeNumericRow({
        key: 'attackElement',
        label: eq.compareLabelAtkElem,
        currentVal: currentItem?.attackElement,
        candidateVal: nextItem.attackElement,
      }),
      makeNumericRow({
        key: 'atkMod',
        label: eq.compareLabelAtkMod,
        currentVal: currentItem?.atkMod,
        candidateVal: nextItem.atkMod,
      }),
      makeNumericRow({
        key: 'hitMod',
        label: eq.compareLabelHitMod,
        currentVal: currentItem?.hitMod,
        candidateVal: nextItem.hitMod,
        unit: '%',
      }),
      makeTextRow({
        key: 'damageRange',
        label: eq.compareLabelDmgRange,
        currentText: currentItem?.damageRange,
        candidateText: nextItem.damageRange,
      }),
      makeNumericRow({
        key: 'defense',
        label: eq.compareLabelDef,
        currentVal: currentItem?.defense,
        candidateVal: nextItem.defense,
      }),
      makeNumericRow({
        key: 'defenseMod',
        label: eq.compareLabelDefMod,
        currentVal: currentItem?.defenseMod,
        candidateVal: nextItem.defenseMod,
      }),
    ].filter((r): r is CompareRow => r !== null);

    const bonusRows = [
      makeNumericRow({
        key: 'magicLevel',
        label: eq.statLabels.ml,
        currentVal: currentItem?.bonuses.magicLevel,
        candidateVal: nextItem.bonuses.magicLevel,
      }),
      makeNumericRow({
        key: 'meleeSkill',
        label: eq.compareLabelMelee,
        currentVal: currentItem?.bonuses.meleeSkill,
        candidateVal: nextItem.bonuses.meleeSkill,
      }),
      makeNumericRow({
        key: 'swordSkill',
        label: eq.compareLabelSword,
        currentVal: currentItem?.bonuses.swordSkill,
        candidateVal: nextItem.bonuses.swordSkill,
      }),
      makeNumericRow({
        key: 'axeSkill',
        label: eq.compareLabelAxe,
        currentVal: currentItem?.bonuses.axeSkill,
        candidateVal: nextItem.bonuses.axeSkill,
      }),
      makeNumericRow({
        key: 'clubSkill',
        label: eq.compareLabelClub,
        currentVal: currentItem?.bonuses.clubSkill,
        candidateVal: nextItem.bonuses.clubSkill,
      }),
      makeNumericRow({
        key: 'distanceSkill',
        label: eq.compareLabelDistance,
        currentVal: currentItem?.bonuses.distanceSkill,
        candidateVal: nextItem.bonuses.distanceSkill,
      }),
      makeNumericRow({
        key: 'fistSkill',
        label: eq.compareLabelFist,
        currentVal: currentItem?.bonuses.fistSkill,
        candidateVal: nextItem.bonuses.fistSkill,
      }),
      makeNumericRow({
        key: 'shielding',
        label: eq.statLabels.shielding,
        currentVal: currentItem?.bonuses.shielding,
        candidateVal: nextItem.bonuses.shielding,
      }),
      makeNumericRow({
        key: 'critChancePct',
        label: eq.compareLabelCritChance,
        currentVal: currentItem?.bonuses.critChancePct,
        candidateVal: nextItem.bonuses.critChancePct,
        unit: '%',
      }),
      makeNumericRow({
        key: 'critExtraDmgPct',
        label: eq.compareLabelCritExtra,
        currentVal: currentItem?.bonuses.critExtraDmgPct,
        candidateVal: nextItem.bonuses.critExtraDmgPct,
        unit: '%',
      }),
      makeNumericRow({
        key: 'lifeLeechPct',
        label: eq.compareLabelLifeLeech,
        currentVal: currentItem?.bonuses.lifeLeechPct,
        candidateVal: nextItem.bonuses.lifeLeechPct,
        unit: '%',
      }),
      makeNumericRow({
        key: 'manaLeechPct',
        label: eq.compareLabelManaLeech,
        currentVal: currentItem?.bonuses.manaLeechPct,
        candidateVal: nextItem.bonuses.manaLeechPct,
        unit: '%',
      }),
      makeNumericRow({
        key: 'speed',
        label: eq.statLabels.speed,
        currentVal: currentItem?.bonuses.speed,
        candidateVal: nextItem.bonuses.speed,
      }),
      makeNumericRow({
        key: 'damageReflection',
        label: eq.compareLabelReflect,
        currentVal: currentItem?.bonuses.damageReflection,
        candidateVal: nextItem.bonuses.damageReflection,
      }),
      makeNumericRow({
        key: 'perfectShot',
        label: eq.compareLabelPerfectShot,
        currentVal: currentItem?.bonuses.perfectShot,
        candidateVal: nextItem.bonuses.perfectShot,
      }),
    ].filter((r): r is CompareRow => r !== null);

    const resistRows = RESIST_ELEMENTS.map((element) =>
      makeNumericRow({
        key: `resist_${element}`,
        label: element,
        currentVal: currentItem?.resist[element],
        candidateVal: nextItem.resist[element],
        unit: '%',
      }),
    ).filter((r): r is CompareRow => r !== null);

    const augmentRows = [
      makeTextRow({
        key: 'augments',
        label: eq.compareSectionAugments,
        currentText: currentItem?.augments,
        candidateText: nextItem.augments,
      }),
    ].filter((r): r is CompareRow => r !== null);

    return [
      { id: 'base', title: eq.compareSectionBase, rows: baseRows },
      { id: 'combat', title: eq.compareSectionCombat, rows: combatRows },
      { id: 'bonuses', title: eq.compareSectionBonuses, rows: bonusRows },
      { id: 'resists', title: eq.compareSectionResists, rows: resistRows },
      { id: 'augments', title: eq.compareSectionAugments, rows: augmentRows },
    ];
  }, [currentItem, nextItem, eq]);

  const visibleSections = sections
    .map((sec) => ({
      ...sec,
      rows: diffOnly ? sec.rows.filter((r) => r.changed) : sec.rows,
    }))
    .filter((sec) => sec.rows.length > 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upgrade-compare-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl border border-[var(--thl-border)] bg-[var(--thl-surface)] shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-[var(--thl-border)]">
          <div className="space-y-1">
            <h2
              id="upgrade-compare-modal-title"
              className="flex items-center gap-2 text-base font-semibold text-[var(--thl-text)]"
            >
              <Scale className="w-4 h-4 text-[var(--thl-accent)] shrink-0" aria-hidden="true" />
              <span>{eq.compareModalTitle}</span>
              <span className="text-xs font-normal text-[var(--thl-text-muted)]">
                · {eq.slotLabels[slot]}
              </span>
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDiffOnly((v) => !v)}
              className="min-h-[34px] px-3 rounded-lg border border-[var(--thl-border)] bg-[var(--thl-bg)] text-xs font-medium text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] cursor-pointer transition-colors"
            >
              {diffOnly ? eq.compareShowAllBtn : eq.compareDiffOnlyBtn}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={eq.compareCloseBtn}
              className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg border border-[var(--thl-border)] bg-[var(--thl-bg)] text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 px-5 py-3.5 border-b border-[var(--thl-border)] bg-[var(--thl-bg)]/40">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-lg border border-[var(--thl-border)] bg-[var(--thl-surface)] flex items-center justify-center shrink-0">
              <EquipmentSpriteImage
                item={currentItem}
                slot={slot}
                sizes="40px"
                alt={currentItem?.name ?? eq.slotEmptyLabel}
                className="w-8 h-8 object-contain"
              />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] uppercase tracking-wide text-[var(--thl-text-muted)]">
                {eq.compareEquippedLabel}
              </div>
              <div className="text-xs font-semibold text-[var(--thl-text)] truncate">
                {currentItem?.name ?? eq.slotEmptyLabel}
              </div>
            </div>
          </div>

          <ArrowRight className="w-4 h-4 text-[var(--thl-accent)] shrink-0" aria-hidden="true" />

          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-lg border border-[var(--thl-accent)]/50 bg-[var(--thl-accent)]/10 flex items-center justify-center shrink-0">
              <EquipmentSpriteImage
                item={nextItem}
                slot={slot}
                sizes="40px"
                alt={nextItem.name}
                className="w-8 h-8 object-contain"
              />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] uppercase tracking-wide text-[var(--thl-accent)]">
                {eq.compareSuggestedLabel}
              </div>
              <div className="text-xs font-semibold text-[var(--thl-text)] truncate">
                {nextItem.name}
              </div>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {visibleSections.length === 0 ? (
            <p className="text-center text-xs text-[var(--thl-text-muted)] py-8">
              {eq.compareNoDiff}
            </p>
          ) : (
            visibleSections.map((section) => (
              <div key={section.id} className="space-y-1.5">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--thl-text-muted)]">
                  {section.title}
                </h3>
                <div className="rounded-xl border border-[var(--thl-border)] overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="bg-[var(--thl-bg)]/70 text-[10px] uppercase tracking-wide text-[var(--thl-text-muted)]">
                      <tr>
                        <th className="text-left px-3 py-2 font-medium">
                          {eq.compareAttrColumn}
                        </th>
                        <th className="text-right px-3 py-2 font-medium">
                          {eq.compareEquippedLabel}
                        </th>
                        <th className="text-right px-3 py-2 font-medium">
                          {eq.compareSuggestedLabel}
                        </th>
                        <th className="text-right px-3 py-2 font-medium">
                          {eq.compareDiffColumn}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--thl-border)]/70">
                      {section.rows.map((row) => (
                        <tr key={row.key} className="bg-[var(--thl-surface)]">
                          <td className="px-3 py-2 text-[var(--thl-text)]">
                            {row.label}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-[var(--thl-text-muted)]">
                            {row.currentText}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-[var(--thl-text)] font-medium">
                            {row.candidateText}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-mono tabular-nums font-semibold ${
                              row.diffTone === 'better'
                                ? 'text-emerald-400'
                                : row.diffTone === 'worse'
                                  ? 'text-rose-400'
                                  : 'text-[var(--thl-text-muted)]'
                            }`}
                          >
                            {row.diffText}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-t border-[var(--thl-border)] bg-[var(--thl-bg)]/50">
          <button
            type="button"
            onClick={() => {
              onSkip();
              onClose();
            }}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-lg border border-[var(--thl-border)] bg-[var(--thl-surface)] text-xs font-medium text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] cursor-pointer transition-colors"
          >
            <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{eq.skipSuggestionBtn}</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-4 rounded-lg border border-[var(--thl-border)] bg-[var(--thl-surface)] text-xs font-medium text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] cursor-pointer transition-colors"
            >
              {eq.compareCloseBtn}
            </button>
            <button
              type="button"
              onClick={() => {
                onEquip();
                onClose();
              }}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-xs font-semibold hover:opacity-90 cursor-pointer transition-opacity"
            >
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{eq.equipSuggestionBtn}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
