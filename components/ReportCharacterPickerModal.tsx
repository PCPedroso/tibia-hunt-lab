'use client';

import { useEffect, useState } from 'react';
import { Check, UserCheck, X } from 'lucide-react';
import type { CharacterProfile } from '@/lib/characters';
import { useI18n } from '@/lib/i18n/context';
import { VOCATION_META } from '@/lib/spells';

export interface ReportCharacterPickerModalProps {
  characters: CharacterProfile[];
  activeCharacterSlotId?: string;
  initialSelectedSlotId?: string;
  title?: string;
  subtitle?: string;
  confirmLabel?: string;
  onClose: () => void;
  onSelect: (chosen: CharacterProfile) => void;
}

function getPrimarySkillLabel(char: CharacterProfile): string {
  if (char.vocation === 'ek') return `Melee ${char.meleeSkill}`;
  if (char.vocation === 'em') return `Fist ${char.meleeSkill}`;
  if (char.vocation === 'rp') return `Dist ${char.distanceSkill}`;
  return `ML ${char.magicLevel}`;
}

export function ReportCharacterPickerModal({
  characters,
  activeCharacterSlotId,
  initialSelectedSlotId,
  title,
  subtitle,
  confirmLabel,
  onClose,
  onSelect,
}: ReportCharacterPickerModalProps) {
  const { dict } = useI18n();
  const [selectedSlotId, setSelectedSlotId] = useState<string>(() => {
    if (
      initialSelectedSlotId &&
      characters.some((c) => c.slotId === initialSelectedSlotId)
    ) {
      return initialSelectedSlotId;
    }
    if (
      activeCharacterSlotId &&
      characters.some((c) => c.slotId === activeCharacterSlotId)
    ) {
      return activeCharacterSlotId;
    }
    return characters[0]?.slotId ?? '';
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const selectedCharacter =
    characters.find((c) => c.slotId === selectedSlotId) ?? characters[0] ?? null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-char-picker-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-2xl border border-[var(--thl-border)] bg-[var(--thl-surface)] shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-[var(--thl-border)]">
          <div className="space-y-1">
            <h2
              id="report-char-picker-title"
              className="flex items-center gap-2 text-base font-semibold text-[var(--thl-text)]"
            >
              <UserCheck className="w-4 h-4 text-[var(--thl-accent)] shrink-0" aria-hidden="true" />
              <span>{title ?? dict.reports.charPickerTitle}</span>
            </h2>
            <p className="text-xs text-[var(--thl-text-muted)] leading-relaxed">
              {subtitle ?? dict.reports.charPickerSubtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={dict.common.close}
            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border border-[var(--thl-border)] bg-[var(--thl-bg)] text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-4 flex flex-col gap-2">
          {characters.map((char) => {
            const meta = VOCATION_META[char.vocation];
            const isSelected = char.slotId === selectedCharacter?.slotId;
            const isActive = char.slotId === activeCharacterSlotId;
            return (
              <button
                key={char.slotId}
                type="button"
                onClick={() => setSelectedSlotId(char.slotId)}
                className={`w-full text-left flex items-center gap-3 p-3 rounded-xl border transition-colors cursor-pointer ${
                  isSelected
                    ? 'border-[var(--thl-accent)] bg-[var(--thl-accent)]/10'
                    : 'border-[var(--thl-border)] bg-[var(--thl-bg)] hover:border-[var(--thl-accent)]/50'
                }`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={meta.iconSrc}
                  alt={meta.short}
                  className="w-9 h-9 rounded-lg object-contain bg-[var(--thl-surface)] border border-[var(--thl-border)] p-1 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-sm text-[var(--thl-text)] truncate">
                      {char.name}
                    </span>
                    <span className="text-[11px] font-mono text-[var(--thl-text-muted)]">
                      {meta.short}
                    </span>
                    {isActive && (
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--thl-accent)]">
                        {dict.reports.charPickerActiveLabel}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[var(--thl-text-muted)] font-mono tabular-nums">
                    <span>Lvl {char.level}</span>
                    <span>{getPrimarySkillLabel(char)}</span>
                    <span className="capitalize">{char.serverPreset}</span>
                  </div>
                </div>
                <span
                  className={`w-5 h-5 rounded-full border inline-flex items-center justify-center shrink-0 ${
                    isSelected
                      ? 'border-[var(--thl-accent)] bg-[var(--thl-accent)] text-[var(--thl-on-accent)]'
                      : 'border-[var(--thl-border)]'
                  }`}
                  aria-hidden="true"
                >
                  {isSelected && <Check className="w-3 h-3" />}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-[var(--thl-border)] bg-[var(--thl-bg)]/50">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 rounded-lg border border-[var(--thl-border)] bg-[var(--thl-surface)] text-xs font-medium text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] cursor-pointer transition-colors"
          >
            {dict.common.cancel}
          </button>
          <button
            type="button"
            disabled={!selectedCharacter}
            onClick={() => {
              if (selectedCharacter) onSelect(selectedCharacter);
            }}
            className="min-h-[40px] px-4 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-xs font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer transition-opacity"
          >
            {confirmLabel ?? dict.reports.charPickerConfirmBtn}
          </button>
        </div>
      </div>
    </div>
  );
}
