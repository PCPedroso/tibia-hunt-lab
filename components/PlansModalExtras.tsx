'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Gift,
  Info,
  Loader2,
  Lock,
  QrCode,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useI18n } from '@/lib/i18n/context';
import { useAuth } from '@/lib/firebase/auth-context';
import { savePixOrderMetadata } from '@/lib/firebase/pixOrderService';
import {
  type BillingDurationDays,
  type BillingTier,
  formatBrl,
  formatExpirationDate,
  getBillingOffer,
  isValidPromoCodeFormat,
  normalizePromoCode,
} from '@/lib/billing';
import {
  type RedeemPromoErrorCode,
  redeemPromoCode,
} from '@/lib/firebase/adminService';
import type { SubscriptionPlan } from '@/lib/plans';

export interface ActivePixOrderState {
  orderId: string;
  tier: BillingTier;
  durationDays: BillingDurationDays;
  amountBrl: number;
  status: string;
  statusDetail?: string;
  paid: boolean;
  closed?: boolean;
  cancelable?: boolean;
  qrCode: string | null;
  qrCodeBase64: string | null;
  ticketUrl: string | null;
  expiresAt: string | null;
  activationMode?: 'auto_robot' | 'manual_starter_tier';
  activated?: boolean;
  alreadyActivated?: boolean;
  refunded?: boolean;
  refundRolledBack?: boolean;
  alreadyRefunded?: boolean;
  activationStatus?:
    | 'activated'
    | 'already_activated'
    | 'rolled_back'
    | 'already_refunded'
    | 'not_paid'
    | 'manual_required'
    | 'error';
  activationReason?: string;
  expiresAtMs?: number | null;
  planTier?: string;
}

interface PixCheckoutPanelProps {
  order: ActivePixOrderState | null;
  loading: boolean;
  cancelling: boolean;
  errorMsg: string | null;
  noticeMsg: string | null;
  pendingSwitchTarget: { tier: BillingTier; durationDays: BillingDurationDays; priceLabel: string } | null;
  onDismissSwitch: () => void;
  onConfirmCancelAndSwitch: () => void;
  onCancelActive: () => void;
  onClose: () => void;
  onStatusChange: (next: Partial<ActivePixOrderState>) => void;
}

function formatCountdown(expiresAtIso: string | null, nowMs: number): string | null {
  if (!expiresAtIso) return null;
  const target = Date.parse(expiresAtIso);
  if (!Number.isFinite(target)) return null;
  const remainingSec = Math.max(0, Math.floor((target - nowMs) / 1000));
  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function PixCheckoutPanel({
  order,
  loading,
  cancelling,
  errorMsg,
  noticeMsg,
  pendingSwitchTarget,
  onDismissSwitch,
  onConfirmCancelAndSwitch,
  onCancelActive,
  onClose,
  onStatusChange,
}: PixCheckoutPanelProps) {
  const { locale, dict, formatMsg } = useI18n();
  const { user } = useAuth();
  const [copied, setCopied] = useState(false);
  const [checking, setChecking] = useState(false);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const inFlightRef = useRef(false);
  const onStatusChangeRef = useRef(onStatusChange);
  const orderRef = useRef(order);

  useEffect(() => {
    onStatusChangeRef.current = onStatusChange;
  }, [onStatusChange]);

  useEffect(() => {
    orderRef.current = order;
  }, [order]);

  const isActivePending = Boolean(order && !order.paid && !order.closed);
  const activeOrderId = isActivePending ? order?.orderId ?? null : null;

  useEffect(() => {
    if (!order?.expiresAt || order.paid || order.closed) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [order?.expiresAt, order?.paid, order?.closed]);

  const checkOrderStatus = useCallback(
    async (silent: boolean) => {
      const currentOrder = orderRef.current;
      if (!currentOrder || !user || inFlightRef.current) return;
      inFlightRef.current = true;
      if (!silent) {
        setChecking(true);
        setCheckError(null);
      }
      try {
        const idToken = await user.getIdToken();
        const res = await fetch(
          `/api/payments/${encodeURIComponent(currentOrder.orderId)}`,
          {
            headers: { Authorization: `Bearer ${idToken}` },
            cache: 'no-store',
          },
        );
        if (!res.ok) {
          if (!silent) setCheckError(dict.plans.pixErrorGeneric);
          return;
        }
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
        const nextPaid = Boolean(data.paid);
        const nextRefunded = Boolean(data.refunded);
        const nextClosed = Boolean(data.closed);
        const nextStatus = data.status ?? currentOrder.status;
        const nextStatusDetail = data.statusDetail ?? currentOrder.statusDetail;
        const statusChanged =
          nextPaid !== currentOrder.paid ||
          nextRefunded !== Boolean(currentOrder.refunded) ||
          nextClosed !== currentOrder.closed ||
          nextStatus !== currentOrder.status ||
          nextStatusDetail !== currentOrder.statusDetail ||
          Boolean(data.activated) ||
          Boolean(data.refundRolledBack);

        if (!silent || statusChanged) {
          onStatusChangeRef.current({
            status: nextStatus,
            statusDetail: nextStatusDetail,
            paid: nextPaid,
            refunded: nextRefunded,
            closed: nextClosed,
            cancelable:
              typeof data.cancelable === 'boolean'
                ? data.cancelable
                : currentOrder.cancelable,
            expiresAt: data.expiresAt ?? currentOrder.expiresAt,
            activationMode: data.activationMode ?? currentOrder.activationMode,
            activated: Boolean(data.activated),
            alreadyActivated: Boolean(data.alreadyActivated),
            refundRolledBack: Boolean(data.refundRolledBack),
            alreadyRefunded: Boolean(data.alreadyRefunded),
            activationStatus: data.activationStatus,
            activationReason: data.activationReason,
            expiresAtMs: data.expiresAtMs ?? null,
            planTier: data.planTier,
          });
        }
      } catch {
        if (!silent) setCheckError(dict.plans.pixErrorGeneric);
      } finally {
        inFlightRef.current = false;
        if (!silent) setChecking(false);
      }
    },
    [user, dict.plans.pixErrorGeneric],
  );

  // Automatically poll live Mercado Pago status while a Pix order is awaiting payment.
  useEffect(() => {
    if (!activeOrderId || !user) return;
    const poll = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void checkOrderStatus(true);
    };
    const intervalId = window.setInterval(poll, 4000);
    const onVisibilityOrFocus = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void checkOrderStatus(true);
    };
    window.addEventListener('focus', onVisibilityOrFocus);
    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', onVisibilityOrFocus);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
    };
  }, [activeOrderId, user, checkOrderStatus]);

  if (!loading && !errorMsg && !noticeMsg && !order) return null;

  const handleCopy = async () => {
    if (!order?.qrCode) return;
    try {
      await navigator.clipboard.writeText(order.qrCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleCheckStatus = async () => {
    await checkOrderStatus(false);
  };

  const countdown = isActivePending && order ? formatCountdown(order.expiresAt, nowMs) : null;
  const tierDisplay = order
    ? order.tier === 'elite'
      ? dict.plans.tierEliteTitle
      : dict.plans.tierProTitle
    : '';
  const safeBase64 =
    isActivePending && order?.qrCodeBase64 && /^[A-Za-z0-9+/=]+$/.test(order.qrCodeBase64)
      ? order.qrCodeBase64
      : null;

  return (
    <div
      id="thl-active-pix-panel"
      className="rounded-xl bg-[var(--thl-bg)] border border-[var(--thl-accent)]/50 p-4 space-y-3"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <QrCode className="w-4 h-4 text-[var(--thl-accent)] shrink-0" aria-hidden="true" />
          <span className="font-display text-sm font-bold text-[var(--thl-text)] truncate">
            {order
              ? formatMsg(dict.plans.pixTitle, {
                  tier: tierDisplay,
                  days: order.durationDays,
                })
              : dict.plans.pixGenerating}
          </span>
        </div>
        <button
          type="button"
          onClick={() => {
            setConfirmingCancel(false);
            onClose();
          }}
          aria-label={dict.plans.pixCloseBtn}
          className="w-7 h-7 rounded-md border border-[var(--thl-border)] flex items-center justify-center text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      {loading && (
        <div className="flex items-center gap-2 py-3 text-xs text-[var(--thl-text-muted)]">
          <Loader2 className="w-4 h-4 animate-spin text-[var(--thl-accent)]" aria-hidden="true" />
          <span>{dict.plans.pixGenerating}</span>
        </div>
      )}

      {!loading && noticeMsg && (
        <p className="text-xs text-[var(--thl-accent)] bg-[var(--thl-accent-soft)] border border-[var(--thl-accent)]/30 rounded-lg px-3 py-2 leading-relaxed">
          {noticeMsg}
        </p>
      )}

      {!loading && errorMsg && (
        <p className="text-xs text-amber-300 leading-relaxed">{errorMsg}</p>
      )}

      {!loading && pendingSwitchTarget && order && isActivePending && (
        <div className="rounded-lg bg-amber-500/10 border border-amber-500/40 p-3 flex flex-col gap-2.5 text-xs">
          <p className="text-amber-200 leading-relaxed">
            Você já tem um Pix em aberto ({tierDisplay} · {order.durationDays}d). Para trocar para{' '}
            <strong className="font-semibold text-white">
              {pendingSwitchTarget.tier === 'elite' ? dict.plans.tierEliteTitle : dict.plans.tierProTitle}{' '}
              ({pendingSwitchTarget.durationDays}d · {pendingSwitchTarget.priceLabel})
            </strong>
            , primeiro cancele o Pix atual no Mercado Pago.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={cancelling}
              onClick={onConfirmCancelAndSwitch}
              className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-lg bg-amber-500 text-zinc-950 font-semibold hover:opacity-90 cursor-pointer disabled:opacity-50"
            >
              {cancelling && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
              <span>{cancelling ? 'Cancelando Pix atual...' : 'Cancelar atual e gerar novo'}</span>
            </button>
            <button
              type="button"
              disabled={cancelling}
              onClick={onDismissSwitch}
              className="inline-flex items-center min-h-[34px] px-3 rounded-lg bg-[var(--thl-card)] border border-[var(--thl-border)] text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] cursor-pointer"
            >
              Manter Pix atual
            </button>
          </div>
        </div>
      )}

      {!loading && order && order.paid && (
        <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/35 p-4 flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-300">
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              <span>{dict.plans.pixPaidLabel}</span>
            </span>
            <span className="font-mono text-base font-bold text-[var(--thl-accent)] tabular-nums">
              {formatBrl(order.amountBrl)}
            </span>
          </div>
          <p className="font-mono text-[11px] text-[var(--thl-text-muted)]">
            ID: {order.orderId}
          </p>
          <p className="flex items-start gap-1.5 text-xs text-[var(--thl-text-muted)] leading-relaxed">
            <Info className="w-3.5 h-3.5 text-[var(--thl-accent)] shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              {order.activated ||
              order.alreadyActivated ||
              order.activationStatus === 'activated' ||
              order.activationStatus === 'already_activated'
                ? order.expiresAtMs
                  ? formatMsg(dict.plans.pixActivatedWithDateNotice, {
                      date: formatExpirationDate(order.expiresAtMs, locale),
                    })
                  : dict.plans.pixActivatedNotice
                : order.activationMode === 'manual_starter_tier' ||
                    order.activationStatus === 'manual_required' ||
                    order.activationStatus === 'error'
                  ? dict.plans.pixManualNotice
                  : dict.plans.pixActivationPendingNote}
            </span>
          </p>
        </div>
      )}

      {!loading && order && !order.paid && order.closed && (
        <div className="rounded-lg bg-[var(--thl-card)] border border-[var(--thl-border)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[var(--thl-text)]">
              Este Pix foi cancelado ou expirou ({order.status}).
            </p>
            <p className="font-mono text-[11px] text-[var(--thl-text-muted)]">
              ID: {order.orderId}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center min-h-[34px] px-3 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-xs font-semibold cursor-pointer shrink-0"
          >
            Escolher plano
          </button>
        </div>
      )}

      {!loading && order && isActivePending && (
        <div className="grid grid-cols-1 sm:grid-cols-[140px_1fr] gap-4 items-center">
          {safeBase64 ? (
            <div className="bg-white rounded-lg p-2 w-[140px] h-[140px] flex items-center justify-center mx-auto sm:mx-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`data:image/png;base64,${safeBase64}`}
                alt={dict.plans.pixCopyBtn}
                className="w-full h-full object-contain"
              />
            </div>
          ) : (
            <div className="rounded-lg border border-[var(--thl-border)] bg-[var(--thl-card)] w-[140px] h-[140px] flex items-center justify-center mx-auto sm:mx-0 text-[var(--thl-text-muted)]">
              <QrCode className="w-10 h-10" aria-hidden="true" />
            </div>
          )}

          <div className="flex flex-col gap-2.5 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-mono text-base font-bold text-[var(--thl-accent)] tabular-nums">
                {formatBrl(order.amountBrl)}
              </span>
              <span className="text-[var(--thl-text-muted)]">
                {dict.plans.pixPendingLabel}
                {countdown ? ` · ${formatMsg(dict.plans.pixExpiresInLabel, { time: countdown })}` : ''}
              </span>
            </div>

            {order.qrCode && (
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  readOnly
                  aria-label={dict.plans.pixCopyBtn}
                  value={order.qrCode}
                  className="flex-1 min-w-0 min-h-[36px] px-2.5 rounded-lg bg-[var(--thl-card)] border border-[var(--thl-border)] font-mono text-[11px] text-[var(--thl-text-muted)]"
                />
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[36px] px-3 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-xs font-semibold hover:opacity-90 cursor-pointer shrink-0"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{copied ? dict.plans.pixCopiedBtn : dict.plans.pixCopyBtn}</span>
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={checking || cancelling}
                onClick={() => void handleCheckStatus()}
                className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-lg bg-[var(--thl-card)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-xs font-medium text-[var(--thl-text)] cursor-pointer disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>
                  {checking ? dict.plans.pixCheckingBtn : dict.plans.pixCheckStatusBtn}
                </span>
              </button>

              {!confirmingCancel ? (
                <button
                  type="button"
                  disabled={cancelling || checking}
                  onClick={() => setConfirmingCancel(true)}
                  className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-lg bg-rose-500/10 border border-rose-500/30 hover:border-rose-400 text-xs font-medium text-rose-300 cursor-pointer disabled:opacity-50"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Cancelar Pix</span>
                </button>
              ) : (
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={cancelling}
                    onClick={() => {
                      setConfirmingCancel(false);
                      onCancelActive();
                    }}
                    className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-lg bg-rose-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {cancelling && <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />}
                    <span>Confirmar cancelamento</span>
                  </button>
                  <button
                    type="button"
                    disabled={cancelling}
                    onClick={() => setConfirmingCancel(false)}
                    className="min-h-[34px] px-2.5 rounded-lg border border-[var(--thl-border)] text-xs text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] cursor-pointer"
                  >
                    Voltar
                  </button>
                </div>
              )}

              <span className="font-mono text-[11px] text-[var(--thl-text-muted)] truncate">
                ID: {order.orderId}
              </span>
            </div>

            {checkError && <p className="text-[11px] text-rose-400">{checkError}</p>}

            <p className="flex items-start gap-1.5 text-[11px] text-[var(--thl-text-muted)] leading-relaxed">
              <Info className="w-3.5 h-3.5 text-[var(--thl-accent)] shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                {order.activationMode === 'manual_starter_tier'
                  ? dict.plans.pixManualNotice
                  : dict.plans.pixAutoNotice}
              </span>
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

interface PromoCodeRedeemCardProps {
  initialCode?: string;
  onRequestSignIn: () => void;
  onCloseModal: () => void;
  onRedeemed?: (plan: SubscriptionPlan) => void;
}

function resolvePromoError(
  code: RedeemPromoErrorCode,
  plansDict: ReturnType<typeof useI18n>['dict']['plans'],
): string {
  switch (code) {
    case 'sign_in_required':
      return plansDict.promoSignInRequired;
    case 'invalid_format':
      return plansDict.promoInvalidFormat;
    case 'not_found':
      return plansDict.promoNotFound;
    case 'inactive':
      return plansDict.promoInactive;
    case 'expired':
      return plansDict.promoExpired;
    case 'sold_out':
      return plansDict.promoSoldOut;
    case 'already_redeemed':
      return plansDict.promoAlreadyRedeemed;
    case 'higher_plan_active':
      return plansDict.promoHigherPlanActive;
    default:
      return plansDict.promoErrorGeneric;
  }
}

export function PromoCodeRedeemCard({
  initialCode = '',
  onRequestSignIn,
  onCloseModal,
  onRedeemed,
}: PromoCodeRedeemCardProps) {
  const { dict, formatMsg } = useI18n();
  const { user } = useAuth();
  const [codeInput, setCodeInput] = useState(initialCode);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!user) {
      onCloseModal();
      onRequestSignIn();
      return;
    }

    const normalized = normalizePromoCode(codeInput);
    if (!isValidPromoCodeFormat(normalized)) {
      setErrorMsg(dict.plans.promoInvalidFormat);
      return;
    }

    setSubmitting(true);
    try {
      const result = await redeemPromoCode(user, normalized);
      if (!result.ok) {
        setErrorMsg(resolvePromoError(result.error, dict.plans));
        return;
      }
      const tierLabel =
        result.tier === 'elite' ? dict.plans.tierEliteTitle : dict.plans.tierProTitle;
      setSuccessMsg(
        formatMsg(dict.plans.promoSuccessMsg, {
          code: result.code,
          tier: tierLabel,
          days: result.durationDays,
        }),
      );
      setCodeInput('');
      onRedeemed?.(result.plan);
    } catch {
      setErrorMsg(dict.plans.promoErrorGeneric);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-xl bg-[var(--thl-bg)] border border-[var(--thl-border)] px-4 py-3.5 space-y-2.5">
      <div className="flex items-start gap-2.5">
        <Gift className="w-4 h-4 text-[var(--thl-accent)] shrink-0 mt-0.5" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-[var(--thl-text)]">
            {dict.plans.promoTitle}
          </p>
          <p className="text-[11px] text-[var(--thl-text-muted)]">
            {dict.plans.promoSubtitle}
          </p>
        </div>
      </div>

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="flex flex-col sm:flex-row gap-2"
      >
        <input
          type="text"
          maxLength={32}
          autoCapitalize="characters"
          autoComplete="off"
          placeholder={dict.plans.promoPlaceholder}
          value={codeInput}
          onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
          className="flex-1 min-w-0 min-h-[38px] px-3 rounded-lg bg-[var(--thl-card)] border border-[var(--thl-border)] font-mono text-xs tracking-wider text-[var(--thl-text)] uppercase focus:outline-none focus:border-[var(--thl-accent)]"
        />
        <button
          type="submit"
          disabled={submitting}
          className="min-h-[38px] px-4 rounded-lg bg-[var(--thl-card)] border border-[var(--thl-accent)]/60 hover:bg-[var(--thl-accent)] hover:text-[var(--thl-on-accent)] text-xs font-semibold text-[var(--thl-accent)] transition-colors cursor-pointer disabled:opacity-50 shrink-0"
        >
          {submitting ? dict.plans.promoRedeemingBtn : dict.plans.promoRedeemBtn}
        </button>
      </form>

      {errorMsg && <p className="text-[11px] text-rose-400">{errorMsg}</p>}
      {successMsg && (
        <p className="text-[11px] text-emerald-300 flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{successMsg}</span>
        </p>
      )}
    </div>
  );
}

interface MpBrickController {
  unmount: () => Promise<void> | void;
}

interface MpBricksBuilder {
  create: (
    brickType: 'cardPayment',
    containerId: string,
    settings: Record<string, unknown>,
  ) => Promise<MpBrickController>;
}

interface MpSdkInstance {
  bricks: () => MpBricksBuilder;
}

interface MpSdkConstructor {
  new (publicKey: string, options?: { locale?: string }): MpSdkInstance;
}

interface MpCardFormData {
  token?: string;
  payment_method_id?: string;
  payment_type_id?: string;
  installments?: number;
  payer?: {
    email?: string;
    identification?: {
      type?: string;
      number?: string;
    };
  };
}

interface MpCardAdditionalData {
  paymentTypeId?: string;
}

declare global {
  interface Window {
    MercadoPago?: MpSdkConstructor;
  }
}

const MP_SDK_SCRIPT_URL = 'https://sdk.mercadopago.com/js/v2';
const CARD_BRICK_CONTAINER_ID = 'thl-mp-card-payment-brick';
let mpSdkLoadPromise: Promise<MpSdkConstructor> | null = null;

function loadMercadoPagoSdk(): Promise<MpSdkConstructor> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('MercadoPago SDK requires a browser context.'));
  }
  if (window.MercadoPago) {
    return Promise.resolve(window.MercadoPago);
  }
  if (mpSdkLoadPromise) {
    return mpSdkLoadPromise;
  }
  mpSdkLoadPromise = new Promise<MpSdkConstructor>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${MP_SDK_SCRIPT_URL}"]`,
    );
    const handleLoad = () => {
      if (window.MercadoPago) {
        resolve(window.MercadoPago);
      } else {
        mpSdkLoadPromise = null;
        reject(new Error('MercadoPago SDK loaded without global constructor.'));
      }
    };
    const handleError = () => {
      mpSdkLoadPromise = null;
      reject(new Error('Failed to load MercadoPago SDK script.'));
    };
    if (existing) {
      existing.addEventListener('load', handleLoad, { once: true });
      existing.addEventListener('error', handleError, { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = MP_SDK_SCRIPT_URL;
    script.async = true;
    script.addEventListener('load', handleLoad, { once: true });
    script.addEventListener('error', handleError, { once: true });
    document.head.appendChild(script);
  });
  return mpSdkLoadPromise;
}

export interface CardOrderResult {
  orderId: string;
  tier: BillingTier;
  durationDays: BillingDurationDays;
  amountBrl: number;
  status: string;
  statusDetail: string;
  paid: boolean;
  closed: boolean;
  paymentMethodId?: string | null;
  paymentTypeId?: string | null;
  installments?: number | null;
  activationMode?: 'auto_robot' | 'manual_starter_tier';
  activated?: boolean;
  alreadyActivated?: boolean;
  activationStatus?: ActivePixOrderState['activationStatus'];
  activationReason?: string;
  expiresAtMs?: number | null;
  planTier?: string;
}

function resolveCardDeclinedMessage(
  statusDetail: string | undefined,
  plansDict: ReturnType<typeof useI18n>['dict']['plans'],
): string {
  const code = (statusDetail ?? '').trim().toLowerCase();
  if (code.includes('insufficient_amount') || code.includes('insufficient_funds')) {
    return plansDict.cardDeclinedInsufficient;
  }
  if (code.includes('security_code') || code.includes('cvv')) {
    return plansDict.cardDeclinedSecurityCode;
  }
  if (
    code.includes('bad_filled') ||
    code.includes('invalid') ||
    code.includes('expired') ||
    code.includes('card_number') ||
    code.includes('date')
  ) {
    return plansDict.cardDeclinedData;
  }
  if (code.includes('high_risk') || code.includes('fraud') || code.includes('blacklist')) {
    return plansDict.cardDeclinedHighRisk;
  }
  return plansDict.cardDeclinedGeneric;
}

function resolveMpLocale(locale: string): string {
  if (locale === 'en') return 'en-US';
  if (locale === 'es') return 'es-AR';
  return 'pt-BR';
}

interface CardCheckoutPanelProps {
  tier: BillingTier;
  durationDays: BillingDurationDays;
  onClose: () => void;
  onSwitchToPix: () => void;
  onRefreshPlan?: () => Promise<void> | void;
}

export function CardCheckoutPanel({
  tier,
  durationDays,
  onClose,
  onSwitchToPix,
  onRefreshPlan,
}: CardCheckoutPanelProps) {
  const { locale, dict, formatMsg } = useI18n();
  const { user } = useAuth();
  const offer = getBillingOffer(tier, durationDays);
  const publicKey = (process.env.NEXT_PUBLIC_MP_PUBLIC_KEY ?? '').trim();

  const [sdkStatus, setSdkStatus] = useState<'loading' | 'ready' | 'missing_key' | 'error'>(
    () => (publicKey ? 'loading' : 'missing_key'),
  );
  const [brickAttempt, setBrickAttempt] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [checking, setChecking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<CardOrderResult | null>(null);

  const controllerRef = useRef<MpBrickController | null>(null);
  const inFlightPollRef = useRef(false);
  const resultRef = useRef<CardOrderResult | null>(null);
  const onRefreshPlanRef = useRef(onRefreshPlan);

  useEffect(() => {
    resultRef.current = result;
  }, [result]);

  useEffect(() => {
    onRefreshPlanRef.current = onRefreshPlan;
  }, [onRefreshPlan]);

  const tierDisplay =
    tier === 'elite' ? dict.plans.tierEliteTitle : dict.plans.tierProTitle;
  const shouldMountBrick = Boolean(publicKey) && !result;

  useEffect(() => {
    if (!publicKey || !shouldMountBrick) return;

    let disposed = false;

    const mountBrick = async () => {
      try {
        const MercadoPagoCtor = await loadMercadoPagoSdk();
        if (disposed) return;

        const container = document.getElementById(CARD_BRICK_CONTAINER_ID);
        if (!container) return;
        container.innerHTML = '';

        const mp = new MercadoPagoCtor(publicKey, {
          locale: resolveMpLocale(locale),
        });
        const bricksBuilder = mp.bricks();

        const controller = await bricksBuilder.create(
          'cardPayment',
          CARD_BRICK_CONTAINER_ID,
          {
            initialization: {
              amount: offer.amountBrl,
              payer: {
                email: user?.email ?? undefined,
              },
            },
            customization: {
              visual: {
                style: {
                  theme: 'dark',
                },
              },
              paymentMethods: {
                maxInstallments: 12,
              },
            },
            callbacks: {
              onReady: () => {
                if (!disposed) setSdkStatus('ready');
              },
              onError: () => {
                if (!disposed) {
                  setErrorMsg(dict.plans.cardErrorGeneric);
                  setSdkStatus((prev) => (prev === 'loading' ? 'error' : prev));
                }
              },
              onSubmit: (
                formData: MpCardFormData,
                additionalData?: MpCardAdditionalData,
              ) =>
                new Promise<void>((resolve, reject) => {
                  void (async () => {
                    if (!user) {
                      reject(new Error('auth_required'));
                      return;
                    }
                    setSubmitting(true);
                    setErrorMsg(null);
                    try {
                      const idToken = await user.getIdToken();
                      const rawType =
                        additionalData?.paymentTypeId ??
                        formData.payment_type_id ??
                        'credit_card';
                      const paymentTypeId =
                        rawType === 'debit_card' ? 'debit_card' : 'credit_card';

                      const res = await fetch('/api/payments/card', {
                        method: 'POST',
                        headers: {
                          'Content-Type': 'application/json',
                          Authorization: `Bearer ${idToken}`,
                        },
                        body: JSON.stringify({
                          tier,
                          durationDays,
                          token: formData.token ?? '',
                          paymentMethodId: formData.payment_method_id ?? '',
                          paymentTypeId,
                          installments:
                            paymentTypeId === 'debit_card'
                              ? 1
                              : Number(formData.installments ?? 1),
                          identification: formData.payer?.identification,
                        }),
                        cache: 'no-store',
                      });

                      if (res.status === 503) {
                        setErrorMsg(dict.plans.cardNotConfiguredMsg);
                        reject(new Error('not_configured'));
                        return;
                      }
                      if (!res.ok) {
                        setErrorMsg(dict.plans.cardErrorGeneric);
                        reject(new Error('card_order_failed'));
                        return;
                      }

                      const data = (await res.json()) as CardOrderResult & {
                        externalReference?: string;
                      };
                      setResult(data);

                      if (
                        data.orderId &&
                        !data.activated &&
                        !data.alreadyActivated &&
                        !(data.closed && !data.paid)
                      ) {
                        void savePixOrderMetadata(user, {
                          orderId: data.orderId,
                          tier: data.tier,
                          durationDays: data.durationDays,
                          amountBrl: data.amountBrl,
                          externalReference: data.externalReference,
                        }).catch(() => {
                          // Best-effort metadata record; never block card checkout.
                        });
                      }

                      if (data.activated || data.alreadyActivated) {
                        void onRefreshPlanRef.current?.();
                      }
                      resolve();
                    } catch {
                      setErrorMsg(dict.plans.cardErrorGeneric);
                      reject(new Error('network_error'));
                    } finally {
                      setSubmitting(false);
                    }
                  })();
                }),
            },
          },
        );

        if (disposed) {
          await controller.unmount();
          return;
        }
        controllerRef.current = controller;
        setSdkStatus('ready');
      } catch {
        if (!disposed) {
          setSdkStatus('error');
        }
      }
    };

    void mountBrick();

    return () => {
      disposed = true;
      const current = controllerRef.current;
      controllerRef.current = null;
      if (current) {
        void Promise.resolve(current.unmount()).catch(() => {
          // Ignore unmount race during modal close
        });
      }
      const container = document.getElementById(CARD_BRICK_CONTAINER_ID);
      if (container) container.innerHTML = '';
    };
  }, [
    publicKey,
    shouldMountBrick,
    brickAttempt,
    tier,
    durationDays,
    offer.amountBrl,
    locale,
    user,
    dict.plans.cardErrorGeneric,
    dict.plans.cardNotConfiguredMsg,
  ]);

  const checkPendingOrder = useCallback(
    async (silent: boolean) => {
      const current = resultRef.current;
      if (!current || current.paid || current.closed || !user || inFlightPollRef.current) {
        return;
      }
      inFlightPollRef.current = true;
      if (!silent) {
        setChecking(true);
        setErrorMsg(null);
      }
      try {
        const idToken = await user.getIdToken();
        const res = await fetch(
          `/api/payments/${encodeURIComponent(current.orderId)}`,
          {
            headers: { Authorization: `Bearer ${idToken}` },
            cache: 'no-store',
          },
        );
        if (!res.ok) {
          if (!silent) setErrorMsg(dict.plans.cardErrorGeneric);
          return;
        }
        const data = (await res.json()) as Partial<CardOrderResult>;
        const merged: CardOrderResult = {
          ...current,
          status: data.status ?? current.status,
          statusDetail: data.statusDetail ?? current.statusDetail,
          paid: Boolean(data.paid),
          closed: Boolean(data.closed),
          activationMode: data.activationMode ?? current.activationMode,
          activated: Boolean(data.activated),
          alreadyActivated: Boolean(data.alreadyActivated),
          activationStatus: data.activationStatus,
          activationReason: data.activationReason,
          expiresAtMs: data.expiresAtMs ?? null,
          planTier: data.planTier,
        };
        if (
          !silent ||
          merged.paid !== current.paid ||
          merged.closed !== current.closed ||
          merged.status !== current.status ||
          merged.activated
        ) {
          setResult(merged);
        }
        if (merged.activated || merged.alreadyActivated) {
          void onRefreshPlanRef.current?.();
        }
      } catch {
        if (!silent) setErrorMsg(dict.plans.cardErrorGeneric);
      } finally {
        inFlightPollRef.current = false;
        if (!silent) setChecking(false);
      }
    },
    [user, dict.plans.cardErrorGeneric],
  );

  const pendingOrderId =
    result && !result.paid && !result.closed ? result.orderId : null;

  useEffect(() => {
    if (!pendingOrderId || !user) return;
    const intervalId = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void checkPendingOrder(true);
    }, 5000);
    return () => window.clearInterval(intervalId);
  }, [pendingOrderId, user, checkPendingOrder]);

  return (
    <div
      id="thl-card-checkout-panel"
      className="rounded-xl bg-[var(--thl-bg)] border border-[var(--thl-accent)]/50 p-4 space-y-3"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <CreditCard className="w-4 h-4 text-[var(--thl-accent)] shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <span className="font-display text-sm font-bold text-[var(--thl-text)] block truncate">
              {formatMsg(dict.plans.cardTitle, {
                tier: tierDisplay,
                days: durationDays,
              })}
            </span>
            <span className="font-mono text-xs font-semibold text-[var(--thl-accent)] tabular-nums">
              {formatBrl(offer.amountBrl)}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onSwitchToPix}
            className="min-h-[28px] px-2.5 rounded-md bg-[var(--thl-card)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-[11px] font-medium text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] cursor-pointer"
          >
            {dict.plans.cardSwitchToPixBtn}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={dict.plans.cardCloseBtn}
            className="w-7 h-7 rounded-md border border-[var(--thl-border)] flex items-center justify-center text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {sdkStatus === 'missing_key' && (
        <div className="rounded-lg bg-amber-500/10 border border-amber-500/35 px-3.5 py-3 text-xs text-amber-200 flex items-start gap-2">
          <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" aria-hidden="true" />
          <span className="leading-relaxed">{dict.plans.cardNotConfiguredMsg}</span>
        </div>
      )}

      {sdkStatus === 'error' && !result && (
        <div className="rounded-lg bg-rose-500/10 border border-rose-500/35 px-3.5 py-3 text-xs text-rose-200 flex flex-col gap-2">
          <div className="flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" aria-hidden="true" />
            <span className="leading-relaxed">{dict.plans.cardSdkErrorMsg}</span>
          </div>
          <div className="flex flex-wrap gap-2 pl-6">
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setSdkStatus('loading');
                setBrickAttempt((n) => n + 1);
              }}
              className="min-h-[32px] px-3 rounded-lg bg-[var(--thl-card)] border border-[var(--thl-border)] text-xs font-medium text-[var(--thl-text)] cursor-pointer"
            >
              {dict.plans.cardRetryBtn}
            </button>
            <button
              type="button"
              onClick={onSwitchToPix}
              className="min-h-[32px] px-3 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-xs font-semibold cursor-pointer"
            >
              {dict.plans.cardSwitchToPixBtn}
            </button>
          </div>
        </div>
      )}

      {errorMsg && (
        <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/35 rounded-lg px-3 py-2">
          {errorMsg}
        </p>
      )}

      {result && result.paid && (
        <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/35 p-4 flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-300">
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              <span>{dict.plans.cardPaidLabel}</span>
            </span>
            <span className="font-mono text-base font-bold text-[var(--thl-accent)] tabular-nums">
              {formatBrl(result.amountBrl)}
            </span>
          </div>
          <p className="font-mono text-[11px] text-[var(--thl-text-muted)]">
            ID: {result.orderId}
          </p>
          <p className="flex items-start gap-1.5 text-xs text-[var(--thl-text-muted)] leading-relaxed">
            <Info className="w-3.5 h-3.5 text-[var(--thl-accent)] shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              {result.activated ||
              result.alreadyActivated ||
              result.activationStatus === 'activated' ||
              result.activationStatus === 'already_activated'
                ? result.expiresAtMs
                  ? formatMsg(dict.plans.pixActivatedWithDateNotice, {
                      date: formatExpirationDate(result.expiresAtMs, locale),
                    })
                  : dict.plans.pixActivatedNotice
                : result.activationMode === 'manual_starter_tier' ||
                    result.activationStatus === 'manual_required' ||
                    result.activationStatus === 'error'
                  ? dict.plans.pixManualNotice
                  : dict.plans.pixActivationPendingNote}
            </span>
          </p>
        </div>
      )}

      {result && !result.paid && !result.closed && (
        <div className="rounded-lg bg-amber-500/10 border border-amber-500/35 p-4 flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-amber-200">
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              <span>{dict.plans.cardPendingLabel}</span>
            </span>
            <span className="font-mono text-xs text-[var(--thl-text-muted)]">
              ID: {result.orderId}
            </span>
          </div>
          <p className="text-xs text-[var(--thl-text-muted)] leading-relaxed">
            {dict.plans.cardPendingNotice}
          </p>
          <div>
            <button
              type="button"
              disabled={checking}
              onClick={() => void checkPendingOrder(false)}
              className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-lg bg-[var(--thl-card)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-xs font-medium text-[var(--thl-text)] cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>
                {checking ? dict.plans.pixCheckingBtn : dict.plans.pixCheckStatusBtn}
              </span>
            </button>
          </div>
        </div>
      )}

      {result && !result.paid && result.closed && (
        <div className="rounded-lg bg-rose-500/10 border border-rose-500/35 p-4 flex flex-col gap-2.5">
          <div className="flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-xs font-semibold text-rose-200">
                {dict.plans.cardDeclinedTitle}
              </p>
              <p className="text-xs text-[var(--thl-text-muted)] leading-relaxed">
                {resolveCardDeclinedMessage(result.statusDetail, dict.plans)}
              </p>
              <p className="font-mono text-[11px] text-[var(--thl-text-muted)]">
                ID: {result.orderId}
                {result.statusDetail ? ` · ${result.statusDetail}` : ''}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 pl-6">
            <button
              type="button"
              onClick={() => {
                setResult(null);
                setErrorMsg(null);
                setSdkStatus('loading');
                setBrickAttempt((n) => n + 1);
              }}
              className="min-h-[34px] px-3 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-xs font-semibold cursor-pointer"
            >
              {dict.plans.cardRetryBtn}
            </button>
            <button
              type="button"
              onClick={onSwitchToPix}
              className="min-h-[34px] px-3 rounded-lg bg-[var(--thl-card)] border border-[var(--thl-border)] text-xs font-medium text-[var(--thl-text)] cursor-pointer"
            >
              {dict.plans.cardSwitchToPixBtn}
            </button>
          </div>
        </div>
      )}

      {shouldMountBrick && sdkStatus !== 'error' && (
        <div className="space-y-2">
          {(sdkStatus === 'loading' || submitting) && (
            <div className="flex items-center gap-2 py-2 text-xs text-[var(--thl-text-muted)]">
              <Loader2 className="w-4 h-4 animate-spin text-[var(--thl-accent)]" aria-hidden="true" />
              <span>
                {submitting ? dict.plans.cardProcessing : dict.plans.cardLoadingSdk}
              </span>
            </div>
          )}
          <div
            id={CARD_BRICK_CONTAINER_ID}
            className="min-h-[240px] rounded-lg overflow-hidden"
          />
        </div>
      )}

      <p className="flex items-start gap-1.5 text-[11px] text-[var(--thl-text-muted)] leading-relaxed">
        <Lock className="w-3.5 h-3.5 text-[var(--thl-accent)] shrink-0 mt-0.5" aria-hidden="true" />
        <span>{dict.plans.cardSecurityNote}</span>
      </p>
    </div>
  );
}
