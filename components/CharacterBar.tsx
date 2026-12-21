'use client';

import { useState } from 'react';
import Image from 'next/image';
import { Crown, Lock, Pencil, Plus, Trash2 } from 'lucide-react';
import { useI18n } from '@/lib/i18n/context';
import type { CharacterProfile } from '@/lib/characters';
import type { SubscriptionPlan } from '@/lib/plans';
import { VOCATION_META } from '@/lib/spells';
import { formatNumber } from '@/lib/potions';

interface CharacterBarProps {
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
}

export function CharacterBar({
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
}: CharacterBarProps) {
  const { locale, dict, formatMsg } = useI18n();
  const [confirmDeleteSlot, setConfirmDeleteSlot] = useState<string | null>(null);

  const activeChar =
    characters.find((c) => c.slotId === activeCharacterSlot) ??
    characters[0] ??
    currentCharacterPreview;

  const isActiveReadOnly =
    isSignedIn && activeChar.slotIndex > plan.maxCharacters;
  const hasOverLimitSlots =
    isSignedIn && characters.some((c) => c.slotIndex > plan.maxCharacters);

  const skillSummary =
    activeChar.vocation === 'ek'
      ? `Skill ${activeChar.meleeSkill}`
      : activeChar.vocation === 'em'
        ? `Fist ${activeChar.meleeSkill} · ML ${activeChar.magicLevel}`
        : activeChar.vocation === 'rp'
          ? `Dist ${activeChar.distanceSkill} · ML ${activeChar.magicLevel}`
          : `ML ${activeChar.magicLevel}`;

  return (
    <section
      aria-label={dict.characters.barLabel}
      className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-3.5 md:p-4 flex flex-col gap-3"
    >
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="relative w-10 h-10 rounded-lg overflow-hidden bg-[var(--thl-bg)] border border-[var(--thl-accent)]/60 shrink-0">
            <Image
              src={VOCATION_META[activeChar.vocation].iconSrc}
              alt={VOCATION_META[activeChar.vocation].label}
              fill
              sizes="40px"
              unoptimized
              className="object-cover"
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-medium text-[var(--thl-text-muted)]">
                {dict.characters.barLabel}
              </span>
              <span className="text-[var(--thl-text-muted)]" aria-hidden="true">
                ·
              </span>
              <span className="font-mono text-xs text-[var(--thl-text-muted)] tabular-nums">
                {isSignedIn
                  ? formatMsg(dict.characters.quotaText, {
                      used: characters.length,
                      max: plan.maxCharacters,
                    })
                  : dict.characters.localDraftBadge}
              </span>
              {isActiveReadOnly && (
                <>
                  <span className="text-[var(--thl-text-muted)]" aria-hidden="true">
                    ·
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-500">
                    <Lock className="w-3 h-3" aria-hidden="true" />
                    {dict.characters.readOnlyBadge}
                  </span>
                </>
              )}
            </div>
            <p className="font-mono text-xs md:text-sm font-semibold tabular-nums text-[var(--thl-text)] truncate mt-0.5">
              {activeChar.name} · {VOCATION_META[activeChar.vocation].short} · Lv{' '}
              {formatNumber(activeChar.level, 0, locale)} · {skillSummary}
            </p>
          </div>
        </div>

        <div className="flex items-center flex-wrap sm:flex-nowrap gap-2 shrink-0">
          {isSignedIn && characters.length > 0 && (
            <select
              aria-label={dict.characters.barLabel}
              value={activeChar.slotId}
              onChange={(e) => {
                setConfirmDeleteSlot(null);
                onSelectCharacter(e.target.value);
              }}
              className="min-h-[40px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs font-medium text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)] cursor-pointer"
            >
              {characters.map((c) => {
                const locked = c.slotIndex > plan.maxCharacters;
                return (
                  <option key={c.slotId} value={c.slotId}>
                    {c.name} ({VOCATION_META[c.vocation].short} {c.level})
                    {locked ? ` [${dict.characters.readOnlyBadge}]` : ''}
                  </option>
                );
              })}
            </select>
          )}

          {isSignedIn && characters.length > 0 && !isActiveReadOnly && (
            <button
              type="button"
              onClick={() => onRequestEditCharacter(activeChar)}
              title={dict.characters.editCharacterBtn}
              aria-label={dict.characters.editCharacterBtn}
              className="min-h-[40px] w-[40px] rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-[var(--thl-text)] inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <Pencil className="w-4 h-4 text-[var(--thl-accent)]" aria-hidden="true" />
            </button>
          )}

          {isSignedIn && characters.length > 1 && (
            confirmDeleteSlot === activeChar.slotId ? (
              <button
                type="button"
                onClick={() => {
                  setConfirmDeleteSlot(null);
                  onRequestDeleteCharacter(activeChar.slotId);
                }}
                className="min-h-[40px] px-3 rounded-lg bg-rose-500/15 border border-rose-500/40 text-xs font-semibold text-rose-500 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{dict.simulations.deleteBtn}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteSlot(activeChar.slotId)}
                title={dict.characters.deleteCharacterBtn}
                aria-label={dict.characters.deleteCharacterBtn}
                className="min-h-[40px] w-[40px] rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] hover:border-rose-500/60 text-[var(--thl-text-muted)] hover:text-rose-500 inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
              </button>
            )
          )}

          <button
            type="button"
            onClick={onRequestNewCharacter}
            title={dict.characters.newCharacterBtn.replace(/^\+\s*/, '')}
            aria-label={dict.characters.newCharacterBtn.replace(/^\+\s*/, '')}
            className="min-h-[40px] w-[40px] rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] inline-flex items-center justify-center hover:opacity-90 transition-opacity cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onOpenPlans}
            title={dict.plans.managePlansBtn}
            aria-label={dict.plans.managePlansBtn}
            className="min-h-[40px] w-[40px] rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <Crown className="w-4 h-4 text-[var(--thl-accent)]" aria-hidden="true" />
          </button>
        </div>
      </div>

      {!isSignedIn && (
        <p className="text-xs text-[var(--thl-text-muted)] border-t border-[var(--thl-border)] pt-2">
          {dict.characters.visitorHint}
        </p>
      )}

      {hasOverLimitSlots && (
        <p className="text-xs text-amber-500 border-t border-[var(--thl-border)] pt-2">
          {dict.characters.downgradeNotice}
        </p>
      )}
    </section>
  );
}
