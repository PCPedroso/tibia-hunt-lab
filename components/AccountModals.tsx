'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Cloud,
  CreditCard,
  Crown,
  QrCode,
  ScanLine,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-react';
import { useI18n } from '@/lib/i18n/context';
import { resolveAuthErrorMessage, useAuth } from '@/lib/firebase/auth-context';
import { savePixOrderMetadata } from '@/lib/firebase/pixOrderService';
import type { CharacterProfile } from '@/lib/characters';
import type { SubscriptionPlan } from '@/lib/plans';
import {
  BILLING_DURATIONS,
  type BillingDurationDays,
  type BillingTier,
  formatBrl,
  formatExpirationDate,
  getBillingOffer,
} from '@/lib/billing';
import {
  type ActivePixOrderState,
  CardCheckoutPanel,
  PixCheckoutPanel,
  PromoCodeRedeemCard,
} from '@/components/PlansModalExtras';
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
  initialPromoCode?: string;
  onRefreshPlan?: () => Promise<void> | void;
  onPlanUpdated?: (plan: SubscriptionPlan) => void;
}

function getInitialPlanStartIndex(
  tier: 'visitor' | 'free' | 'pro' | 'elite',
  totalTiers: number,
): number {
  const maxStart = Math.max(0, totalTiers - 2);
  if (tier === 'visitor') return 0;
  if (tier === 'free') return Math.min(1, maxStart);
  if (tier === 'pro') return Math.min(2, maxStart);
  return maxStart;
}

export function PlansModal({
  isOpen,
  onClose,
  isSignedIn,
  plan,
  charactersCount,
  simulationsCount,
  onRequestSignIn,
  initialPromoCode = '',
  onRefreshPlan,
  onPlanUpdated,
}: PlansModalProps) {
  if (!isOpen) return null;

  const currentTier = !isSignedIn ? 'visitor' : plan.tier;

  return (
    <PlansModalContent
      key={`${currentTier}_${initialPromoCode}`}
      currentTier={currentTier}
      isSignedIn={isSignedIn}
      plan={plan}
      charactersCount={charactersCount}
      simulationsCount={simulationsCount}
      onClose={onClose}
      onRequestSignIn={onRequestSignIn}
      initialPromoCode={initialPromoCode}
      onRefreshPlan={onRefreshPlan}
      onPlanUpdated={onPlanUpdated}
    />
  );
}

interface PlansModalContentProps {
  currentTier: 'visitor' | 'free' | 'pro' | 'elite';
  isSignedIn: boolean;
  plan: SubscriptionPlan;
  charactersCount: number;
  simulationsCount: number;
  onClose: () => void;
  onRequestSignIn: () => void;
  initialPromoCode: string;
  onRefreshPlan?: () => Promise<void> | void;
  onPlanUpdated?: (plan: SubscriptionPlan) => void;
}

const ACTIVE_PIX_STORAGE_PREFIX = 'thl_active_pix_order_';
const PIX_ACTION_COOLDOWN_MS = 10_000;

function getNowMs(): number {
  return Date.now();
}

function readStoredPixOrder(uid: string | undefined): ActivePixOrderState | null {
  if (!uid || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${ACTIVE_PIX_STORAGE_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ActivePixOrderState;
    if (!parsed || typeof parsed.orderId !== 'string' || !parsed.orderId) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeStoredPixOrder(
  uid: string | undefined,
  order: ActivePixOrderState | null,
): void {
  if (!uid || typeof window === 'undefined') return;
  try {
    const key = `${ACTIVE_PIX_STORAGE_PREFIX}${uid}`;
    if (!order || order.closed) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, JSON.stringify(order));
    }
  } catch {
    // Ignore storage quota errors
  }
}

function PlansModalContent({
  currentTier,
  isSignedIn,
  plan,
  charactersCount,
  simulationsCount,
  onClose,
  onRequestSignIn,
  initialPromoCode,
  onRefreshPlan,
  onPlanUpdated,
}: PlansModalContentProps) {
  const { locale, dict, formatMsg } = useI18n();
  const { user } = useAuth();
  const uid = user?.uid;
  const [selectedDuration, setSelectedDuration] = useState<BillingDurationDays>(30);
  const [pixOrder, setPixOrder] = useState<ActivePixOrderState | null>(() =>
    readStoredPixOrder(uid),
  );
  const [pixLoading, setPixLoading] = useState(false);
  const [pixCancelling, setPixCancelling] = useState(false);
  const [pixError, setPixError] = useState<string | null>(null);
  const [pixNotice, setPixNotice] = useState<string | null>(null);
  const [pendingSwitchTarget, setPendingSwitchTarget] = useState<{
    tier: BillingTier;
    durationDays: BillingDurationDays;
    priceLabel: string;
  } | null>(null);
  const [cardCheckoutTier, setCardCheckoutTier] = useState<BillingTier | null>(null);
  const cooldownUntilRef = useRef<number>(0);

  const proOffer = getBillingOffer('pro', selectedDuration);
  const eliteOffer = getBillingOffer('elite', selectedDuration);

  const updatePixOrder = (next: ActivePixOrderState | null) => {
    setPixOrder(next);
    writeStoredPixOrder(uid, next);
  };

  // Re-verify persisted active order on mount so paid/expired/cancelled orders reflect live MP state.
  useEffect(() => {
    const stored = readStoredPixOrder(uid);
    if (!stored || stored.closed || stored.paid || !user) return;
    let cancelled = false;
    void user
      .getIdToken()
      .then((token) =>
        fetch(`/api/payments/${encodeURIComponent(stored.orderId)}`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        }),
      )
      .then(async (res) => {
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          status?: string;
          statusDetail?: string;
          paid?: boolean;
          refunded?: boolean;
          closed?: boolean;
          cancelable?: boolean;
          expiresAt?: string | null;
          activationMode?: 'auto_robot' | 'manual_starter_tier';
          activated?: boolean;
          alreadyActivated?: boolean;
          refundRolledBack?: boolean;
          alreadyRefunded?: boolean;
          activationStatus?: ActivePixOrderState['activationStatus'];
          activationReason?: string;
          expiresAtMs?: number | null;
          planTier?: string;
        };
        if (cancelled) return;
        const updated: ActivePixOrderState = {
          ...stored,
          status: data.status ?? stored.status,
          statusDetail: data.statusDetail ?? stored.statusDetail,
          paid: Boolean(data.paid),
          refunded: Boolean(data.refunded),
          closed: Boolean(data.closed),
          cancelable:
            typeof data.cancelable === 'boolean' ? data.cancelable : stored.cancelable,
          expiresAt: data.expiresAt ?? stored.expiresAt,
          activationMode: data.activationMode ?? stored.activationMode,
          activated: Boolean(data.activated),
          alreadyActivated: Boolean(data.alreadyActivated),
          refundRolledBack: Boolean(data.refundRolledBack),
          alreadyRefunded: Boolean(data.alreadyRefunded),
          activationStatus: data.activationStatus,
          activationReason: data.activationReason,
          expiresAtMs: data.expiresAtMs ?? null,
          planTier: data.planTier,
        };
        setPixOrder(updated);
        writeStoredPixOrder(uid, updated);
        if (
          data.activated ||
          data.alreadyActivated ||
          data.refundRolledBack ||
          data.alreadyRefunded
        ) {
          void onRefreshPlan?.();
        }
      })
      .catch(() => {
        // Keep cached order visible if transient network issue occurs
      });
    return () => {
      cancelled = true;
    };
  }, [uid, user, onRefreshPlan]);

  const scrollToPixPanel = () => {
    if (typeof document === 'undefined') return;
    window.setTimeout(() => {
      document
        .getElementById('thl-active-pix-panel')
        ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
  };

  const createNewPixOrder = async (
    tier: BillingTier,
    durationDays: BillingDurationDays,
    existingOrderId?: string,
  ) => {
    if (!user?.email) {
      onClose();
      onRequestSignIn();
      return;
    }
    setPixLoading(true);
    setPixError(null);
    setPixNotice(null);
    setPendingSwitchTarget(null);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/payments/pix', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          tier,
          durationDays,
          existingOrderId: existingOrderId ?? undefined,
        }),
      });
      if (res.status === 503) {
        setPixError(dict.plans.pixNotConfiguredMsg);
        return;
      }
      if (res.status === 409) {
        const conflict = (await res.json()) as {
          error?: string;
          activeOrder?: ActivePixOrderState;
        };
        if (conflict.activeOrder) {
          updatePixOrder(conflict.activeOrder);
          setPixNotice(
            conflict.error === 'existing_order_paid'
              ? 'Seu Pix anterior já foi confirmado no Mercado Pago.'
              : 'Você já possui um Pix ativo. Conclua ou cancele o atual antes de gerar outro.',
          );
          scrollToPixPanel();
        }
        return;
      }
      if (!res.ok) {
        setPixError(dict.plans.pixErrorGeneric);
        return;
      }
      const data = (await res.json()) as ActivePixOrderState & {
        externalReference?: string;
      };
      updatePixOrder(data);
      scrollToPixPanel();
      if (user) {
        void savePixOrderMetadata(user, {
          orderId: data.orderId,
          tier: data.tier,
          durationDays: data.durationDays,
          amountBrl: data.amountBrl,
          externalReference: data.externalReference,
        }).catch(() => {
          // Best-effort metadata record; never block Pix checkout if rules are pending deploy.
        });
      }
    } catch {
      setPixError(dict.plans.pixErrorGeneric);
    } finally {
      setPixLoading(false);
    }
  };

  const scrollToCardPanel = () => {
    if (typeof document === 'undefined') return;
    window.setTimeout(() => {
      document
        .getElementById('thl-card-checkout-panel')
        ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
  };

  const handleStartCardCheckout = (tier: BillingTier) => {
    if (!user?.email) {
      onClose();
      onRequestSignIn();
      return;
    }
    setCardCheckoutTier(tier);
    setPendingSwitchTarget(null);
    setPixError(null);
    setPixNotice(null);
    scrollToCardPanel();
  };

  const handleStartPixCheckout = async (tier: BillingTier) => {
    if (!user?.email) {
      onClose();
      onRequestSignIn();
      return;
    }
    setCardCheckoutTier(null);

    if (pixOrder && !pixOrder.paid && !pixOrder.closed) {
      if (pixOrder.tier === tier && pixOrder.durationDays === selectedDuration) {
        setPendingSwitchTarget(null);
        setPixError(null);
        setPixNotice(
          'Você já tem um Pix em aberto para este plano. Finalize o pagamento ou cancele o código abaixo para gerar um novo.',
        );
        scrollToPixPanel();
        return;
      }
      const targetOffer = getBillingOffer(tier, selectedDuration);
      setPixNotice(null);
      setPixError(null);
      setPendingSwitchTarget({
        tier,
        durationDays: selectedDuration,
        priceLabel: formatBrl(targetOffer.amountBrl),
      });
      scrollToPixPanel();
      return;
    }

    const now = getNowMs();
    if (now < cooldownUntilRef.current) {
      const waitSec = Math.max(1, Math.ceil((cooldownUntilRef.current - now) / 1000));
      setPixError(`Aguarde ${waitSec}s antes de gerar um novo código Pix.`);
      scrollToPixPanel();
      return;
    }

    await createNewPixOrder(tier, selectedDuration, pixOrder?.orderId);
  };

  const cancelCurrentOrderOnServer = async (
    orderToCancel: ActivePixOrderState,
  ): Promise<'cancelled' | 'already_paid' | 'already_closed' | 'error'> => {
    setPixCancelling(true);
    setPixError(null);
    setPixNotice(null);
    try {
      if (!user) {
        onClose();
        onRequestSignIn();
        return 'error';
      }
      const idToken = await user.getIdToken();
      const res = await fetch(
        `/api/payments/${encodeURIComponent(orderToCancel.orderId)}/cancel`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${idToken}` },
          cache: 'no-store',
        },
      );
      if (!res.ok) {
        setPixError(
          'Não foi possível cancelar o Pix atual no Mercado Pago. Verifique o status antes de tentar novamente.',
        );
        return 'error';
      }
      const data = (await res.json()) as {
        outcome?: 'cancelled' | 'already_paid' | 'already_closed';
        status?: string;
        statusDetail?: string;
        paid?: boolean;
        closed?: boolean;
        cancelable?: boolean;
      };
      if (data.outcome === 'already_paid' || data.paid) {
        updatePixOrder({
          ...orderToCancel,
          status: data.status ?? orderToCancel.status,
          statusDetail: data.statusDetail ?? orderToCancel.statusDetail,
          paid: true,
          closed: false,
          cancelable: false,
        });
        setPendingSwitchTarget(null);
        setPixNotice('Não cancelamos porque o pagamento já foi confirmado no Mercado Pago.');
        return 'already_paid';
      }
      updatePixOrder(null);
      cooldownUntilRef.current = getNowMs() + PIX_ACTION_COOLDOWN_MS;
      return data.outcome === 'already_closed' ? 'already_closed' : 'cancelled';
    } catch {
      setPixError('Erro de conexão ao tentar cancelar o Pix. Tente novamente.');
      return 'error';
    } finally {
      setPixCancelling(false);
    }
  };

  const handleCancelActiveOnly = async () => {
    if (!pixOrder || pixOrder.paid || pixOrder.closed) return;
    const outcome = await cancelCurrentOrderOnServer(pixOrder);
    if (outcome === 'cancelled' || outcome === 'already_closed') {
      setPendingSwitchTarget(null);
      setPixNotice('Pix anterior cancelado no Mercado Pago. Você já pode gerar um novo.');
    }
  };

  const handleConfirmCancelAndSwitch = async () => {
    if (!pixOrder || !pendingSwitchTarget) return;
    const target = pendingSwitchTarget;
    const outcome = await cancelCurrentOrderOnServer(pixOrder);
    if (outcome === 'cancelled' || outcome === 'already_closed') {
      setPendingSwitchTarget(null);
      await createNewPixOrder(target.tier, target.durationDays);
    }
  };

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
      compareIncluded: false,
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
      compareIncluded: false,
    },
    {
      id: 'pro' as const,
      title: dict.plans.tierProTitle,
      price: formatBrl(proOffer.amountBrl),
      priceSub:
        selectedDuration > 30
          ? formatMsg(dict.plans.perMonthEquivalent, {
              price: formatBrl(proOffer.monthlyEquivalentBrl),
            })
          : null,
      offer: proOffer,
      desc: dict.plans.tierProDesc,
      storage: dict.plans.valCloudLocal,
      chars: dict.plans.valFiveChars,
      sims: dict.plans.valTwentyFiveSims,
      compare: dict.plans.valIncluded,
      compareIncluded: true,
    },
    {
      id: 'elite' as const,
      title: dict.plans.tierEliteTitle,
      price: formatBrl(eliteOffer.amountBrl),
      priceSub:
        selectedDuration > 30
          ? formatMsg(dict.plans.perMonthEquivalent, {
              price: formatBrl(eliteOffer.monthlyEquivalentBrl),
            })
          : null,
      offer: eliteOffer,
      desc: dict.plans.tierEliteDesc,
      storage: dict.plans.valCloudLocal,
      chars: dict.plans.valFifteenChars,
      sims: dict.plans.valHundredSims,
      compare: dict.plans.valIncluded,
      compareIncluded: true,
    },
  ];

  const maxStartIndex = Math.max(0, tiers.length - 2);
  const [startIndex, setStartIndex] = useState<number>(() =>
    getInitialPlanStartIndex(currentTier, tiers.length),
  );

  const visibleTiers = tiers.slice(startIndex, startIndex + 2);
  const maxSimsTotal = plan.maxSimsPerTool * 4;
  const charsPct =
    isSignedIn && plan.maxCharacters > 0
      ? Math.min(100, Math.round((charactersCount / plan.maxCharacters) * 100))
      : 0;
  const simsPct =
    isSignedIn && maxSimsTotal > 0
      ? Math.min(100, Math.round((simulationsCount / maxSimsTotal) * 100))
      : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="plans-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[960px] bg-[var(--thl-card)] border border-[var(--thl-border)] rounded-2xl p-5 md:p-6 flex flex-col gap-5 shadow-2xl my-auto">
        {/* 1. Modal Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <span className="w-10 h-10 rounded-lg bg-[var(--thl-accent-soft)] border border-[var(--thl-accent)]/25 flex items-center justify-center shrink-0">
              <Crown className="w-5 h-5 text-[var(--thl-accent)]" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h3
                id="plans-modal-title"
                className="font-display text-lg md:text-2xl font-bold text-[var(--thl-text)] leading-tight"
              >
                {dict.plans.modalTitle}
              </h3>
              <p className="text-xs md:text-sm text-[var(--thl-text-muted)] mt-0.5">
                {dict.plans.modalSubtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={dict.common.close}
            className="w-9 h-9 rounded-lg border border-[var(--thl-border)] flex items-center justify-center text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] hover:border-[var(--thl-text-muted)]/60 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* 2. Compact Current Usage Summary Bar */}
        <div
          aria-label="Resumo de uso atual"
          className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-0 sm:divide-x divide-[var(--thl-border)] rounded-xl bg-[var(--thl-bg)] border border-[var(--thl-border)] px-5 py-3.5"
        >
          <div className="flex flex-col justify-center gap-0.5 sm:pr-5">
            <span className="text-xs text-[var(--thl-text-muted)]">
              {dict.plans.currentPlanLabel}
            </span>
            <span className="font-display text-base md:text-lg font-bold text-[var(--thl-accent)]">
              {currentBadgeLabel}
            </span>
            {isSignedIn && plan.expiresAtMs && !plan.expired && (
              <span className="text-[11px] font-mono text-[var(--thl-text-muted)]">
                {formatMsg(dict.plans.expiresAtLabel, {
                  date: formatExpirationDate(plan.expiresAtMs, locale),
                })}
              </span>
            )}
            {isSignedIn && plan.expiresAtMs && plan.expired && (
              <span className="text-[11px] text-amber-300">
                {formatMsg(dict.plans.expiredNotice, {
                  date: formatExpirationDate(plan.expiresAtMs, locale),
                })}
              </span>
            )}
          </div>

          <div className="flex flex-col justify-center gap-2 sm:px-5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs text-[var(--thl-text-muted)]">
                {dict.plans.usageCharsLabel}
              </span>
              <span className="font-mono text-xs font-semibold tabular-nums text-[var(--thl-text)]">
                {isSignedIn ? `${charactersCount} / ${plan.maxCharacters}` : '0 / 0'}
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-[var(--thl-border)]/70 overflow-hidden">
              <div
                className="h-full rounded-full bg-[var(--thl-accent)] transition-[width] duration-300"
                style={{ width: `${charsPct}%` }}
              />
            </div>
          </div>

          <div className="flex flex-col justify-center gap-2 sm:pl-5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs text-[var(--thl-text-muted)]">
                {dict.plans.usageSimsLabel}
              </span>
              <span className="font-mono text-xs font-semibold tabular-nums text-[var(--thl-text)]">
                {isSignedIn ? `${simulationsCount} / ${maxSimsTotal}` : '0 / 0'}
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-[var(--thl-border)]/70 overflow-hidden">
              <div
                className="h-full rounded-full bg-[var(--thl-accent)] transition-[width] duration-300"
                style={{ width: `${simsPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* 3. 2-Card Plan Carousel */}
        <div className="flex flex-col gap-3">
          {/* Carousel Indicator Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <div
              className="flex flex-wrap items-center gap-2"
              role="tablist"
              aria-label="Navegar pelos planos"
            >
              {tiers.map((tier, idx) => {
                const isCurrent = currentTier === tier.id;
                const isVisible = idx === startIndex || idx === startIndex + 1;
                const targetStart = Math.min(idx, maxStartIndex);
                return (
                  <div key={tier.id} className="inline-flex items-center gap-2">
                    {idx > 0 && (
                      <span
                        className="text-[var(--thl-text-muted)]/50 select-none"
                        aria-hidden="true"
                      >
                        ·
                      </span>
                    )}
                    <button
                      type="button"
                      role="tab"
                      aria-selected={isVisible}
                      onClick={() => setStartIndex(targetStart)}
                      className={`text-xs transition-colors cursor-pointer whitespace-nowrap ${
                        isCurrent
                          ? 'text-[var(--thl-accent)] font-semibold'
                          : isVisible
                            ? 'text-[var(--thl-text)] font-medium'
                            : 'text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
                      }`}
                    >
                      {tier.title}
                      {isCurrent ? ' (Atual)' : ''}
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                className="inline-flex items-center rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-0.5"
                role="group"
                aria-label="Período pré-pago"
              >
                {BILLING_DURATIONS.map((days) => {
                  const active = selectedDuration === days;
                  const label =
                    days === 30
                      ? dict.plans.period30Label
                      : days === 90
                        ? dict.plans.period90Label
                        : dict.plans.period365Label;
                  const savings = getBillingOffer('pro', days).savingsPct;
                  return (
                    <button
                      key={days}
                      type="button"
                      onClick={() => setSelectedDuration(days)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer inline-flex items-center gap-1 ${
                        active
                          ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)]'
                          : 'text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
                      }`}
                    >
                      <span>{label}</span>
                      {savings > 0 && (
                        <span
                          className={`font-mono text-[10px] ${
                            active ? 'opacity-90' : 'text-[var(--thl-accent)]'
                          }`}
                        >
                          {formatMsg(dict.plans.savingsBadge, { pct: savings })}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              <span className="font-mono text-xs tabular-nums text-[var(--thl-text-muted)] whitespace-nowrap">
                {startIndex + 1}–{startIndex + visibleTiers.length}/{tiers.length}
              </span>
            </div>
          </div>

          {/* Flanking Arrows + 2 Spacious Plan Cards */}
          <div className="flex items-center gap-3 md:gap-4">
            <button
              type="button"
              onClick={() => setStartIndex((prev) => Math.max(0, prev - 1))}
              disabled={startIndex === 0}
              aria-label="Planos anteriores"
              className="w-10 h-10 rounded-full border border-[var(--thl-border)] bg-[var(--thl-bg)] text-[var(--thl-text)] hover:border-[var(--thl-accent)] hover:text-[var(--thl-accent)] disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:border-[var(--thl-border)] disabled:hover:text-[var(--thl-text)] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
            >
              <ChevronLeft className="w-5 h-5" aria-hidden="true" />
            </button>

            <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch min-w-0">
              {visibleTiers.map((t) => {
                const isCurrent = currentTier === t.id;
                return (
                  <article
                    key={t.id}
                    className={`rounded-xl border p-5 md:p-6 h-full flex flex-col justify-between gap-5 transition-colors ${
                      isCurrent
                        ? 'bg-[var(--thl-accent)]/[0.06] border-[var(--thl-accent)] shadow-[0_0_28px_rgba(229,184,92,0.08)]'
                        : 'bg-[var(--thl-bg)] border-[var(--thl-border)]'
                    }`}
                  >
                    <div className="flex flex-col gap-4">
                      <div className="flex flex-col gap-1">
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2 min-w-0">
                            <h4 className="font-display text-lg font-bold text-[var(--thl-text)] truncate">
                              {t.title}
                            </h4>
                            {isCurrent && (
                              <span className="px-2 py-0.5 rounded-full bg-[var(--thl-accent-soft)] text-[var(--thl-accent)] text-[11px] font-semibold shrink-0">
                                Atual
                              </span>
                            )}
                          </div>
                          <div className="text-right shrink-0">
                            <span className="font-mono text-xs font-semibold text-[var(--thl-accent)] whitespace-nowrap block">
                              {t.price}
                            </span>
                            {'priceSub' in t && t.priceSub && (
                              <span className="font-mono text-[10px] text-[var(--thl-text-muted)] whitespace-nowrap block">
                                {t.priceSub}
                              </span>
                            )}
                          </div>
                        </div>
                        <p className="text-xs text-[var(--thl-text-muted)] leading-relaxed">
                          {t.desc}
                        </p>
                      </div>

                      <div className="h-px bg-[var(--thl-border)]" />

                      <dl className="flex flex-col gap-2.5 text-xs tabular-nums">
                        <div className="flex items-center justify-between gap-4">
                          <dt className="text-[var(--thl-text-muted)] whitespace-nowrap">
                            {dict.plans.featStorage}
                          </dt>
                          <dd className="font-semibold text-[var(--thl-text)] whitespace-nowrap">
                            {t.storage}
                          </dd>
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <dt className="text-[var(--thl-text-muted)] whitespace-nowrap">
                            {dict.plans.featCharacters}
                          </dt>
                          <dd className="font-mono font-semibold text-[var(--thl-text)] whitespace-nowrap">
                            {t.chars}
                          </dd>
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <dt className="text-[var(--thl-text-muted)] whitespace-nowrap">
                            {dict.plans.featSimsPerTool}
                          </dt>
                          <dd className="font-mono font-semibold text-[var(--thl-text)] whitespace-nowrap">
                            {t.sims}
                          </dd>
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <dt className="text-[var(--thl-text-muted)] whitespace-nowrap">
                            {dict.plans.featCompare}
                          </dt>
                          <dd className="whitespace-nowrap">
                            {t.compareIncluded ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-[var(--thl-accent)]">
                                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>{t.compare}</span>
                              </span>
                            ) : (
                              <span className="font-mono text-[var(--thl-text-muted)]">
                                {t.compare}
                              </span>
                            )}
                          </dd>
                        </div>
                      </dl>
                    </div>

                    {isCurrent && (t.id !== 'pro' && t.id !== 'elite') ? (
                      <div className="w-full min-h-[42px] px-4 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-sm font-semibold flex items-center justify-center gap-1.5">
                        <Check className="w-4 h-4" aria-hidden="true" />
                        <span>{dict.plans.ctaCurrentPlan}</span>
                      </div>
                    ) : t.id === 'free' && !isSignedIn ? (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onRequestSignIn();
                        }}
                        className="w-full min-h-[42px] px-4 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer"
                      >
                        {dict.plans.ctaSignInFree}
                      </button>
                    ) : t.id === 'pro' || t.id === 'elite' ? (
                      isSignedIn ? (
                        <div className="flex flex-col gap-2">
                          <button
                            type="button"
                            disabled={pixLoading || pixCancelling}
                            onClick={() => void handleStartPixCheckout(t.id)}
                            className="w-full min-h-[42px] px-4 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-60 inline-flex items-center justify-center gap-1.5"
                          >
                            <QrCode className="w-4 h-4" aria-hidden="true" />
                            <span>
                              {pixOrder && !pixOrder.paid && !pixOrder.closed && pixOrder.tier === t.id && pixOrder.durationDays === selectedDuration
                                ? 'Ver Pix ativo'
                                : formatMsg(dict.plans.ctaPayWithPix, { price: t.price })}
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={pixLoading || pixCancelling}
                            onClick={() => handleStartCardCheckout(t.id)}
                            className={`w-full min-h-[38px] px-4 rounded-lg border text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 inline-flex items-center justify-center gap-1.5 ${
                              cardCheckoutTier === t.id
                                ? 'bg-[var(--thl-accent-soft)] border-[var(--thl-accent)] text-[var(--thl-accent)]'
                                : 'bg-[var(--thl-card)] border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-[var(--thl-text)]'
                            }`}
                          >
                            <CreditCard className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{dict.plans.ctaPayWithCard}</span>
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onRequestSignIn();
                          }}
                          className="w-full min-h-[42px] px-4 rounded-lg bg-[var(--thl-card)] border border-[var(--thl-accent)]/60 hover:bg-[var(--thl-accent)] hover:text-[var(--thl-on-accent)] text-sm font-semibold text-[var(--thl-accent)] transition-colors cursor-pointer"
                        >
                          {dict.plans.ctaSignInToBuy}
                        </button>
                      )
                    ) : (
                      <div className="w-full min-h-[42px] px-4 rounded-lg bg-[var(--thl-card)] border border-[var(--thl-border)] text-sm font-medium text-[var(--thl-text-muted)] flex items-center justify-center gap-1.5">
                        <span>{t.price}</span>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setStartIndex((prev) => Math.min(maxStartIndex, prev + 1))}
              disabled={startIndex >= maxStartIndex}
              aria-label="Próximos planos"
              className="w-10 h-10 rounded-full border border-[var(--thl-border)] bg-[var(--thl-bg)] text-[var(--thl-text)] hover:border-[var(--thl-accent)] hover:text-[var(--thl-accent)] disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:border-[var(--thl-border)] disabled:hover:text-[var(--thl-text)] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
            >
              <ChevronRight className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* 3b. Active Card Checkout Panel */}
        {isSignedIn && cardCheckoutTier && (
          <CardCheckoutPanel
            key={`${cardCheckoutTier}_${selectedDuration}`}
            tier={cardCheckoutTier}
            durationDays={selectedDuration}
            onClose={() => setCardCheckoutTier(null)}
            onSwitchToPix={() => {
              const tier = cardCheckoutTier;
              setCardCheckoutTier(null);
              void handleStartPixCheckout(tier);
            }}
            onRefreshPlan={onRefreshPlan}
          />
        )}

        {/* 3c. Active Pix Checkout Panel */}
        {!cardCheckoutTier && (
          <PixCheckoutPanel
            order={pixOrder}
            loading={pixLoading}
            cancelling={pixCancelling}
            errorMsg={pixError}
            noticeMsg={pixNotice}
            pendingSwitchTarget={pendingSwitchTarget}
            onDismissSwitch={() => setPendingSwitchTarget(null)}
            onConfirmCancelAndSwitch={() => void handleConfirmCancelAndSwitch()}
            onCancelActive={() => void handleCancelActiveOnly()}
            onClose={() => {
              setPendingSwitchTarget(null);
              setPixError(null);
              setPixNotice(null);
              if (!pixOrder || pixOrder.paid || pixOrder.closed) {
                updatePixOrder(null);
              }
            }}
            onStatusChange={(next) => {
              if (!pixOrder) return;
              const merged = { ...pixOrder, ...next };
              updatePixOrder(merged);
              if (merged.paid) {
                setPendingSwitchTarget(null);
                setPixNotice(null);
              }
              if (
                next.activated ||
                next.alreadyActivated ||
                next.refundRolledBack ||
                next.alreadyRefunded
              ) {
                void onRefreshPlan?.();
              }
            }}
          />
        )}

        {/* 3d. Discord Promo Code Redemption */}
        <PromoCodeRedeemCard
          initialCode={initialPromoCode}
          onRequestSignIn={onRequestSignIn}
          onCloseModal={onClose}
          onRedeemed={(nextPlan) => {
            onPlanUpdated?.(nextPlan);
          }}
        />

        {/* 4. Footer Info Banner */}
        <div className="rounded-xl bg-[var(--thl-bg)] border border-[var(--thl-border)] px-4 py-3 flex items-start gap-2.5 text-xs text-[var(--thl-text-muted)]">
          <Sparkles className="w-4 h-4 text-[var(--thl-accent)] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="flex flex-col gap-0.5">
            <span className="font-semibold text-[var(--thl-text)] text-sm">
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
