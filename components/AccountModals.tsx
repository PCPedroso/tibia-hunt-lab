'use client';

import { useState } from 'react';
import { Check, Cloud, Crown, Lock, ScanLine, Sparkles, UserPlus, X } from 'lucide-react';
import { useI18n } from '@/lib/i18n/context';
import { resolveAuthErrorMessage, useAuth } from '@/lib/firebase/auth-context';
import type { CharacterProfile } from '@/lib/characters';
import type { SubscriptionPlan } from '@/lib/plans';
import { DEFAULT_COMBAT_STATS, VOCATION_META, type VocationId } from '@/lib/spells';
import { SERVER_PRESETS, type ServerPresetId } from '@/lib/theme';
import { applySkillsToCombatStats, type SkillsCapture } from '@/lib/analyserImage';
import { SkillsPrintImportPanel } from '@/components/SkillsPrintImportPanel';

interface VisitorAuthPromptModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAuthenticated?: () => void;
}

export function VisitorAuthPromptModal({
  isOpen,
  onClose,
  onAuthenticated,
}: VisitorAuthPromptModalProps) {
  const { dict } = useI18n();
  const { signInWithGoogle, authLoading, authErrorCode, clearAuthError } = useAuth();
  const authErrorMessage = resolveAuthErrorMessage(authErrorCode, dict.auth);

  if (!isOpen) return null;

  const handleGoogle = async () => {
    clearAuthError();
    const res = await signInWithGoogle();
    if (res) {
      onClose();
      onAuthenticated?.();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="visitor-prompt-title"
    >
      <div className="w-full max-w-md bg-[var(--thl-card)] border border-[var(--thl-border)] rounded-xl p-6 space-y-5 shadow-xl">
        <div className="flex items-start justify-between gap-3 pb-4 border-b border-[var(--thl-border)]">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-lg bg-[var(--thl-accent-soft)] text-[var(--thl-accent)] flex items-center justify-center shrink-0">
              <Cloud className="w-4 h-4" aria-hidden="true" />
            </span>
            <h3
              id="visitor-prompt-title"
              className="font-display text-lg font-semibold text-[var(--thl-text)] leading-snug"
            >
              {dict.simulations.visitorPromptTitle}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={dict.common.close}
            className="w-9 h-9 rounded-lg flex items-center justify-center text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] hover:bg-[var(--thl-card-high)] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-sm leading-relaxed text-[var(--thl-text-muted)]">
          {dict.simulations.visitorPromptBody}
        </p>

        <ul className="space-y-2 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-3.5 text-xs text-[var(--thl-text)]">
          <li className="flex items-center gap-2">
            <Check className="w-4 h-4 text-[var(--thl-accent)] shrink-0" aria-hidden="true" />
            <span>{dict.simulations.visitorPromptCharNote}</span>
          </li>
          <li className="flex items-center gap-2">
            <Check className="w-4 h-4 text-[var(--thl-accent)] shrink-0" aria-hidden="true" />
            <span>{dict.simulations.visitorPromptSimNote}</span>
          </li>
        </ul>

        {authErrorMessage && (
          <p className="text-xs text-rose-500">{authErrorMessage}</p>
        )}

        <div className="flex flex-col gap-2.5 pt-1">
          <button
            type="button"
            disabled={authLoading}
            onClick={() => void handleGoogle()}
            className="w-full min-h-[46px] px-4 rounded-lg bg-white text-zinc-900 border border-zinc-200 hover:bg-zinc-100 text-sm font-semibold flex items-center justify-center gap-2.5 transition-colors cursor-pointer disabled:opacity-60"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
              />
            </svg>
            <span>
              {authLoading
                ? dict.auth.connectingGoogle
                : dict.auth.continueWithGoogle}
            </span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[44px] px-4 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-xs font-medium text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] transition-colors cursor-pointer"
          >
            {dict.simulations.visitorPromptKeepLocal}
          </button>
        </div>
      </div>
    </div>
  );
}

interface PlansModalProps {
  isOpen: boolean;
  onClose: () => void;
  isSignedIn: boolean;
  plan: SubscriptionPlan;
  charactersCount: number;
  simulationsCount: number;
  onRequestSignIn: () => void;
}

export function PlansModal({
  isOpen,
  onClose,
  isSignedIn,
  plan,
  charactersCount,
  simulationsCount,
  onRequestSignIn,
}: PlansModalProps) {
  const { dict } = useI18n();

  if (!isOpen) return null;

  const currentTier = !isSignedIn ? 'visitor' : plan.tier;
  const currentBadgeLabel =
    currentTier === 'visitor'
      ? dict.plans.badgeVisitor
      : currentTier === 'pro'
        ? dict.plans.badgePro
        : currentTier === 'elite'
          ? dict.plans.badgeElite
          : dict.plans.badgeFree;

  const tiers = [
    {
      id: 'visitor' as const,
      title: dict.plans.tierVisitorTitle,
      price: dict.plans.tierVisitorPrice,
      desc: dict.plans.tierVisitorDesc,
      storage: dict.plans.valLocalOnly,
      chars: dict.plans.valZeroCloud,
      sims: dict.plans.valDraftOnly,
      compare: dict.plans.valUnavailable,
    },
    {
      id: 'free' as const,
      title: dict.plans.tierFreeTitle,
      price: dict.plans.tierFreePrice,
      desc: dict.plans.tierFreeDesc,
      storage: dict.plans.valCloudLocal,
      chars: dict.plans.valOneChar,
      sims: dict.plans.valOneSim,
      compare: dict.plans.valUnavailable,
    },
    {
      id: 'pro' as const,
      title: dict.plans.tierProTitle,
      price: dict.plans.tierProPrice,
      desc: dict.plans.tierProDesc,
      storage: dict.plans.valCloudLocal,
      chars: dict.plans.valFiveChars,
      sims: dict.plans.valTwentyFiveSims,
      compare: dict.plans.valIncluded,
      highlight: true,
    },
    {
      id: 'elite' as const,
      title: dict.plans.tierEliteTitle,
      price: dict.plans.tierElitePrice,
      desc: dict.plans.tierEliteDesc,
      storage: dict.plans.valCloudLocal,
      chars: dict.plans.valFifteenChars,
      sims: dict.plans.valHundredSims,
      compare: dict.plans.valIncluded,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="plans-modal-title"
    >
      <div className="w-full max-w-4xl bg-[var(--thl-card)] border border-[var(--thl-border)] rounded-xl p-5 md:p-6 space-y-5 shadow-xl my-auto">
        <div className="flex items-start justify-between gap-3 pb-4 border-b border-[var(--thl-border)]">
          <div>
            <div className="flex items-center gap-2">
              <Crown className="w-5 h-5 text-[var(--thl-accent)]" aria-hidden="true" />
              <h3
                id="plans-modal-title"
                className="font-display text-lg md:text-xl font-semibold text-[var(--thl-text)]"
              >
                {dict.plans.modalTitle}
              </h3>
            </div>
            <p className="text-xs md:text-sm text-[var(--thl-text-muted)] mt-1">
              {dict.plans.modalSubtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={dict.common.close}
            className="w-9 h-9 rounded-lg flex items-center justify-center text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] hover:bg-[var(--thl-card-high)] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Account Usage Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl bg-[var(--thl-bg)] border border-[var(--thl-border)] p-3.5">
          <div>
            <span className="text-xs text-[var(--thl-text-muted)] block">
              {dict.plans.currentPlanLabel}
            </span>
            <span className="font-display text-base font-semibold text-[var(--thl-accent)]">
              {currentBadgeLabel}
            </span>
          </div>
          <div>
            <span className="text-xs text-[var(--thl-text-muted)] block">
              {dict.plans.usageCharsLabel}
            </span>
            <span className="font-mono text-base font-semibold tabular-nums text-[var(--thl-text)]">
              {isSignedIn ? `${charactersCount} / ${plan.maxCharacters}` : '0 / 0'}
            </span>
          </div>
          <div>
            <span className="text-xs text-[var(--thl-text-muted)] block">
              {dict.plans.usageSimsLabel}
            </span>
            <span className="font-mono text-base font-semibold tabular-nums text-[var(--thl-text)]">
              {isSignedIn
                ? `${simulationsCount} / ${plan.maxSimsPerTool * 4}`
                : '0 / 0'}
            </span>
          </div>
        </div>

        {/* Tier Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {tiers.map((t) => {
            const isCurrent = currentTier === t.id;
            return (
              <div
                key={t.id}
                className={`rounded-xl p-4 flex flex-col justify-between gap-4 border ${
                  t.highlight
                    ? 'bg-[var(--thl-card-high)] border-[var(--thl-accent)]'
                    : 'bg-[var(--thl-bg)] border-[var(--thl-border)]'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-base font-semibold text-[var(--thl-text)]">
                      {t.title}
                    </span>
                    <span className="font-mono text-xs font-semibold text-[var(--thl-accent)]">
                      {t.price}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--thl-text-muted)] leading-relaxed">
                    {t.desc}
                  </p>

                  <dl className="space-y-2 pt-2 border-t border-[var(--thl-border)] text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-[var(--thl-text-muted)]">{dict.plans.featStorage}</dt>
                      <dd className="font-medium text-[var(--thl-text)]">{t.storage}</dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-[var(--thl-text-muted)]">{dict.plans.featCharacters}</dt>
                      <dd className="font-mono font-medium tabular-nums text-[var(--thl-text)]">
                        {t.chars}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-[var(--thl-text-muted)]">{dict.plans.featSimsPerTool}</dt>
                      <dd className="font-mono font-medium tabular-nums text-[var(--thl-text)]">
                        {t.sims}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-[var(--thl-text-muted)]">{dict.plans.featCompare}</dt>
                      <dd className="font-medium text-[var(--thl-text)]">{t.compare}</dd>
                    </div>
                  </dl>
                </div>

                {isCurrent ? (
                  <div className="w-full min-h-[40px] rounded-lg bg-[var(--thl-accent-soft)] border border-[var(--thl-accent)]/40 text-xs font-semibold text-[var(--thl-accent)] flex items-center justify-center gap-1.5">
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{dict.plans.ctaCurrentPlan}</span>
                  </div>
                ) : t.id === 'free' && !isSignedIn ? (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onRequestSignIn();
                    }}
                    className="w-full min-h-[40px] rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
                  >
                    {dict.plans.ctaSignInFree}
                  </button>
                ) : (
                  <div className="w-full min-h-[40px] rounded-lg bg-[var(--thl-card)] border border-[var(--thl-border)] text-xs font-medium text-[var(--thl-text-muted)] flex items-center justify-center gap-1.5">
                    {t.id === 'pro' || t.id === 'elite' ? (
                      <>
                        <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{dict.plans.ctaBillingSoon}</span>
                      </>
                    ) : (
                      <span>{t.price}</span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Payment Readiness Notice */}
        <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] px-4 py-3 flex items-start gap-2.5 text-xs text-[var(--thl-text-muted)]">
          <Sparkles className="w-4 h-4 text-[var(--thl-accent)] shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <span className="font-semibold text-[var(--thl-text)] block">
              {dict.plans.checkoutNoticeTitle}
            </span>
            <span>{dict.plans.checkoutNoticeBody}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

interface CharacterEditorModalProps {
  isOpen: boolean;
  mode: 'create' | 'edit';
  initialCharacter: CharacterProfile;
  onClose: () => void;
  onSave: (char: CharacterProfile) => Promise<void> | void;
}

export function CharacterEditorModal({
  isOpen,
  mode,
  initialCharacter,
  onClose,
  onSave,
}: CharacterEditorModalProps) {
  const { dict } = useI18n();
  const [draft, setDraft] = useState<CharacterProfile>(initialCharacter);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [showSkillsImport, setShowSkillsImport] = useState(false);

  if (!isOpen) return null;

  const handleApplySkillsPrint = (capture: SkillsCapture, meta: { characterName?: string }) => {
    const baseStats = {
      ...DEFAULT_COMBAT_STATS,
      vocation: draft.vocation,
      level: draft.level,
      magicLevel: draft.magicLevel,
      meleeSkill: draft.meleeSkill,
      distanceSkill: draft.distanceSkill,
      weaponAttack: draft.weaponAttack,
      knightWeaponMode: draft.knightWeaponMode,
      knightWeaponElement: draft.knightWeaponElement,
      critChancePct: draft.critChancePct,
      critExtraDmgPct: draft.critExtraDmgPct,
      wheelBonusPct: draft.wheelBonusPct,
      serverMultiplierPct: draft.serverMultiplierPct,
      referenceManaPotionId: draft.referenceManaPotionId,
    };
    const { next } = applySkillsToCombatStats(capture, baseStats);
    const trimmedName = draft.name.trim();
    const isGenericName = !trimmedName || /^(MS|ED|EK|RP|EM)\s+(Principal|#\d+)$/i.test(trimmedName);
    setDraft({
      ...draft,
      name: isGenericName && meta.characterName ? meta.characterName.slice(0, 40) : draft.name,
      level: next.level,
      magicLevel: next.magicLevel,
      meleeSkill: next.meleeSkill,
      distanceSkill: next.distanceSkill,
      critChancePct: next.critChancePct,
      critExtraDmgPct: next.critExtraDmgPct,
    });
    setShowSkillsImport(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.name.trim();
    if (!trimmed) {
      setError(dict.characters.errNameRequired);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave({
        ...draft,
        name: trimmed.slice(0, 40),
      });
      onClose();
    } catch {
      setError(dict.auth.errGeneric);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="char-editor-modal-title"
    >
      <div className="w-full max-w-lg bg-[var(--thl-card)] border border-[var(--thl-border)] rounded-xl p-6 space-y-5 shadow-xl">
        <div className="flex items-center justify-between pb-4 border-b border-[var(--thl-border)]">
          <div className="flex items-center gap-2.5">
            <UserPlus className="w-5 h-5 text-[var(--thl-accent)]" aria-hidden="true" />
            <h3
              id="char-editor-modal-title"
              className="font-display text-lg font-semibold text-[var(--thl-text)]"
            >
              {mode === 'create'
                ? dict.characters.modalCreateTitle
                : dict.characters.modalEditTitle}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={dict.common.close}
            className="w-9 h-9 rounded-lg flex items-center justify-center text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] hover:bg-[var(--thl-card-high)] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowSkillsImport((v) => !v)}
              aria-expanded={showSkillsImport}
              className={`inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                showSkillsImport
                  ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] border-[var(--thl-accent)]'
                  : 'bg-[var(--thl-bg)] hover:bg-[var(--thl-card-high)] border-[var(--thl-border)] text-[var(--thl-text)]'
              }`}
            >
              <ScanLine className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{dict.spells.skillsPrintBtn}</span>
            </button>
          </div>

          {showSkillsImport && (
            <SkillsPrintImportPanel
              compact
              vocation={draft.vocation}
              onClose={() => setShowSkillsImport(false)}
              onApply={handleApplySkillsPrint}
            />
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="char-name-input"
                className="block text-xs font-medium text-[var(--thl-text-muted)] mb-1.5"
              >
                {dict.characters.nameLabel}
              </label>
              <input
                id="char-name-input"
                type="text"
                maxLength={40}
                placeholder={dict.characters.namePlaceholder}
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                className="w-full min-h-[44px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-sm text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
              />
            </div>

            <div>
              <label
                htmlFor="char-server-select"
                className="block text-xs font-medium text-[var(--thl-text-muted)] mb-1.5"
              >
                {dict.characters.serverLabel}
              </label>
              <select
                id="char-server-select"
                value={draft.serverPreset}
                onChange={(e) => {
                  const srv = e.target.value as ServerPresetId;
                  const preset = SERVER_PRESETS.find((s) => s.id === srv);
                  setDraft({
                    ...draft,
                    serverPreset: srv,
                    serverMultiplierPct:
                      preset && srv !== 'custom'
                        ? preset.defaultMultiplierPct
                        : draft.serverMultiplierPct,
                  });
                }}
                className="w-full min-h-[44px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-sm text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
              >
                <option value="global">{dict.shell.serverGlobal}</option>
                <option value="rubinot">{dict.shell.serverRubinot}</option>
                <option value="custom">{dict.shell.serverCustom}</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label
                htmlFor="char-vocation-select"
                className="block text-xs font-medium text-[var(--thl-text-muted)] mb-1.5"
              >
                {dict.characters.vocationLabel}
              </label>
              <select
                id="char-vocation-select"
                value={draft.vocation}
                onChange={(e) =>
                  setDraft({ ...draft, vocation: e.target.value as VocationId })
                }
                className="w-full min-h-[44px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-sm text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
              >
                {(['ms', 'ed', 'ek', 'rp', 'em'] as VocationId[]).map((v) => (
                  <option key={v} value={v}>
                    {VOCATION_META[v].short} · {VOCATION_META[v].label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="char-level-input"
                className="block text-xs font-medium text-[var(--thl-text-muted)] mb-1.5"
              >
                {dict.characters.levelLabel}
              </label>
              <input
                id="char-level-input"
                type="number"
                min={1}
                max={5000}
                value={draft.level}
                onChange={(e) =>
                  setDraft({ ...draft, level: Math.max(1, Number(e.target.value) || 1) })
                }
                className="w-full min-h-[44px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono tabular-nums text-sm text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
              />
            </div>

            <div>
              <label
                htmlFor="char-ml-input"
                className="block text-xs font-medium text-[var(--thl-text-muted)] mb-1.5"
              >
                {dict.characters.skillLabelMl}
              </label>
              <input
                id="char-ml-input"
                type="number"
                min={0}
                max={1000}
                value={draft.magicLevel}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    magicLevel: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full min-h-[44px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono tabular-nums text-sm text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
              />
            </div>

            <div>
              <label
                htmlFor="char-skill-input"
                className="block text-xs font-medium text-[var(--thl-text-muted)] mb-1.5"
              >
                {draft.vocation === 'ek'
                  ? dict.characters.skillLabelMelee
                  : draft.vocation === 'em'
                    ? dict.characters.skillLabelFist
                    : draft.vocation === 'rp'
                      ? dict.characters.skillLabelDist
                      : dict.characters.weaponAtkLabel}
              </label>
              <input
                id="char-skill-input"
                type="number"
                min={1}
                max={1000}
                value={
                  draft.vocation === 'ek' || draft.vocation === 'em'
                    ? draft.meleeSkill
                    : draft.vocation === 'rp'
                      ? draft.distanceSkill
                      : draft.weaponAttack
                }
                onChange={(e) => {
                  const val = Math.max(1, Number(e.target.value) || 1);
                  if (draft.vocation === 'ek' || draft.vocation === 'em') {
                    setDraft({ ...draft, meleeSkill: val });
                  } else if (draft.vocation === 'rp') {
                    setDraft({ ...draft, distanceSkill: val });
                  } else {
                    setDraft({ ...draft, weaponAttack: Math.min(500, val) });
                  }
                }}
                className="w-full min-h-[44px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono tabular-nums text-sm text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
              />
            </div>
          </div>

          {error && <p className="text-xs text-rose-500">{error}</p>}

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-[var(--thl-border)]">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 rounded-lg text-sm font-medium text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] hover:bg-[var(--thl-card-high)] transition-colors cursor-pointer"
            >
              {dict.common.cancel}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-4 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-60"
            >
              {dict.characters.saveCharBtn}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
