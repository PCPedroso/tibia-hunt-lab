'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import { Check, X } from 'lucide-react';
import type { CharacterProfile } from '@/lib/characters';
import { useI18n } from '@/lib/i18n/context';
import { formatNumber } from '@/lib/potions';
import { VOCATION_META } from '@/lib/spells';
import { SERVER_PRESETS } from '@/lib/theme';

export interface ReportCharacterPickerModalProps {
  characters: CharacterProfile[];
  activeCharacterSlotId?: string;
  initialSelectedSlotId?: string;
  onSelect: (character: CharacterProfile) => void;
  onClose: () => void;
}

function getPrimarySkillLabel(character: CharacterProfile): string {
  if (character.vocation === 'ek') return `Melee ${character.meleeSkill}`;
  if (character.vocation === 'em') return `Fist ${character.meleeSkill}`;
  if (character.vocation === 'rp') return `Dist ${character.distanceSkill}`;
  return `ML ${character.magicLevel}`;
}

function getServerLabel(preset: CharacterProfile['serverPreset']): string {
  return SERVER_PRESETS.find((item) => item.id === preset)?.mobileLabel ?? preset;
}

export function ReportCharacterPickerModal({
  characters,
  activeCharacterSlotId,
  initialSelectedSlotId,
  onSelect,
  onClose,
}: ReportCharacterPickerModalProps) {
  const { locale, dict } = useI18n();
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
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const selectedCharacter =
    characters.find((c) => c.slotId === selectedSlotId) ?? characters[0] ?? null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-char-picker-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl border border-[var(--thl-border)] bg-[var(--thl-surface)] text-[var(--thl-text)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[var(--thl-border)] p-5">
          <div>
            <h2
              id="report-char-picker-title"
              className="text-base font-semibold tracking-tight text-[var(--thl-text)]"
            >
              {dict.reports.charPickerTitle}
            </h2>
            <p className="mt-1 text-xs text-[var(--thl-text-muted)]">
              {dict.reports.charPickerSubtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={dict.common.close}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--thl-border)] text-[var(--thl-text-muted)] transition-colors hover:text-[var(--thl-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--thl-accent)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="max-h-[55vh] space-y-2 overflow-y-auto p-5">
          {characters.map((char) => {
            const isSelected = char.slotId === selectedCharacter?.slotId;
            const isActive = char.slotId === activeCharacterSlotId;
            const vocMeta = VOCATION_META[char.vocation];
            return (
              <button
                key={char.slotId}
                type="button"
                onClick={() => setSelectedSlotId(char.slotId)}
                className={`flex min-h-[56px] w-full items-center gap-3 rounded-lg border px-3.5 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--thl-accent)] ${
                  isSelected
                    ? 'border-[var(--thl-accent)] bg-[var(--thl-accent)]/10'
                    : 'border-[var(--thl-border)] bg-[var(--thl-bg)] hover:border-[var(--thl-text-muted)]/50'
                }`}
              >
                <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-[var(--thl-border)] bg-[var(--thl-surface)]">
                  <Image
                    src={vocMeta.iconSrc}
                    alt={vocMeta.label}
                    fill
                    sizes="40px"
                    className="object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2">
                    <span className="truncate text-sm font-semibold text-[var(--thl-text)]">
                      {char.name}
                    </span>
                    {isActive ? (
                      <span className="shrink-0 text-[11px] font-medium text-[var(--thl-accent)]">
                        {dict.reports.charPickerActiveLabel}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-0.5 truncate font-mono text-xs tabular-nums text-[var(--thl-text-muted)]">
                    {vocMeta.short} · Lv {formatNumber(char.level, 0, locale)} ·{' '}
                    {getPrimarySkillLabel(char)} · {getServerLabel(char.serverPreset)}
                  </p>
                </div>
                <span
                  aria-hidden="true"
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                    isSelected
                      ? 'border-[var(--thl-accent)] bg-[var(--thl-accent)] text-[var(--thl-on-accent)]'
                      : 'border-[var(--thl-border)]'
                  }`}
                >
                  {isSelected ? <Check className="h-3 w-3" /> : null}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-[var(--thl-border)] p-4">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] whitespace-nowrap rounded-lg border border-[var(--thl-border)] px-4 py-2 text-xs font-medium text-[var(--thl-text-muted)] transition-colors hover:text-[var(--thl-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--thl-accent)]"
          >
            {dict.common.cancel}
          </button>
          <button
            type="button"
            disabled={!selectedCharacter}
            onClick={() => {
              if (selectedCharacter) onSelect(selectedCharacter);
            }}
            className="min-h-[40px] whitespace-nowrap rounded-lg bg-[var(--thl-accent)] px-4 py-2 text-xs font-semibold text-[var(--thl-on-accent)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--thl-accent)]"
          >
            {dict.reports.charPickerConfirmBtn}
          </button>
        </div>
      </div>
    </div>
  );
}
