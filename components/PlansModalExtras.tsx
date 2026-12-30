'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Gift,
  Info,
  Loader2,
  QrCode,
  RefreshCw,
  X,
} from 'lucide-react';
import { useI18n } from '@/lib/i18n/context';
import { useAuth } from '@/lib/firebase/auth-context';
import {
  type BillingDurationDays,
  type BillingTier,
  formatBrl,
  formatExpirationDate,
  isValidPromoCodeFormat,
  normalizePromoCode,
} from '@/lib/billing';
import {
  type RedeemPromoErrorCode,
  redeemPromoCode,
} from '@/lib/firebase/adminService';
import type { SubscriptionPlan } from '@/lib/plans';

export type PixActivationMode = 'auto_robot' | 'manual_starter_tier';

export type PixActivationStatus =
  | 'activated'
  | 'already_activated'
  | 'not_paid'
  | 'manual_required'
  | 'error';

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
  activationMode?: PixActivationMode;
  activated?: boolean;
  alreadyActivated?: boolean;
  activationStatus?: PixActivationStatus;
  activationReason?: string;
  expiresAtMs?: number | null;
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

const POLL_FAST_MS = 5_000;
const POLL_STEADY_MS = 12_000;
const POLL_FAST_WINDOW_MS = 120_000;
const POLL_MAX_BACKOFF_MS = 45_000;

function computeNextPollDelayMs(elapsedMs: number, consecutiveErrors: number): number {
  if (consecutiveErrors > 0) {
    return Math.min(POLL_MAX_BACKOFF_MS, 15_000 * consecutiveErrors);
  }
  return elapsedMs < POLL_FAST_WINDOW_MS ? POLL_FAST_MS : POLL_STEADY_MS;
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
  const [pollIntervalSec, setPollIntervalSec] = useState<number>(POLL_FAST_MS / 1000);
  const [isTabVisible, setIsTabVisible] = useState<boolean>(() =>
    typeof document === 'undefined' ? true : document.visibilityState === 'visible',
  );

  const inFlightRef = useRef(false);
  const pollFailuresRef = useRef(0);
  const pollStartedAtRef = useRef<number>(0);
  const latestOrderRef = useRef<ActivePixOrderState | null>(order);
  const onStatusChangeRef = useRef(onStatusChange);
  const didFinalExpiredCheckRef = useRef(false);

  useEffect(() => {
    latestOrderRef.current = order;
  }, [order]);

  useEffect(() => {
    onStatusChangeRef.current = onStatusChange;
  }, [onStatusChange]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const handleVisibility = () => {
      setIsTabVisible(document.visibilityState === 'visible');
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  useEffect(() => {
    if (!order?.expiresAt || order.paid || order.closed) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [order?.expiresAt, order?.paid, order?.closed]);

  const checkStatusInternal = useCallback(
    async (silent: boolean): Promise<'ok' | 'stopped' | 'error'> => {
      const currentOrder = latestOrderRef.current;
      if (!currentOrder || !user || inFlightRef.current) return 'stopped';
      inFlightRef.current = true;
      if (!silent) {
        setChecking(true);
        setCheckError(null);
      }
      try {
        const idToken = await user.getIdToken();
        const res = await fetch(`/api/payments/${encodeURIComponent(currentOrder.orderId)}`, {
          headers: { Authorization: `Bearer ${idToken}` },
          cache: 'no-store',
        });
        if (!res.ok) {
          pollFailuresRef.current += 1;
          if (!silent) setCheckError(dict.plans.pixErrorGeneric);
          return 'error';
        }
        const data = (await res.json()) as {
          status?: string;
          statusDetail?: string;
          paid?: boolean;
          closed?: boolean;
          cancelable?: boolean;
          expiresAt?: string | null;
          activationMode?: PixActivationMode;
          activated?: boolean;
          alreadyActivated?: boolean;
          activationStatus?: PixActivationStatus;
          activationReason?: string;
          expiresAtMs?: number | null;
        };
        pollFailuresRef.current = 0;
        if (!silent) setCheckError(null);
        onStatusChangeRef.current({
          status: data.status ?? currentOrder.status,
          statusDetail: data.statusDetail ?? currentOrder.statusDetail,
          paid: Boolean(data.paid),
          closed: Boolean(data.closed),
          cancelable:
            typeof data.cancelable === 'boolean' ? data.cancelable : currentOrder.cancelable,
          expiresAt: data.expiresAt ?? currentOrder.expiresAt,
          activationMode: data.activationMode ?? currentOrder.activationMode,
          activated: typeof data.activated === 'boolean' ? data.activated : currentOrder.activated,
          alreadyActivated:
            typeof data.alreadyActivated === 'boolean'
              ? data.alreadyActivated
              : currentOrder.alreadyActivated,
          activationStatus: data.activationStatus ?? currentOrder.activationStatus,
          activationReason: data.activationReason,
          expiresAtMs:
            typeof data.expiresAtMs === 'number' ? data.expiresAtMs : currentOrder.expiresAtMs,
        });
        return data.paid || data.closed ? 'stopped' : 'ok';
      } catch {
        pollFailuresRef.current += 1;
        if (!silent) setCheckError(dict.plans.pixErrorGeneric);
        return 'error';
      } finally {
        inFlightRef.current = false;
        if (!silent) setChecking(false);
      }
    },
    [user, dict.plans.pixErrorGeneric],
  );

  // Adaptive background polling while the Pix order is active/pending and the tab is visible.
  const pollOrderId = order?.orderId ?? null;
  const pollExpiresAt = order?.expiresAt ?? null;
  const pollIsPending = Boolean(order && !order.paid && !order.closed && !loading && !cancelling);

  const wasHiddenRef = useRef(false);

  useEffect(() => {
    if (!pollOrderId || !pollIsPending || !user) return;
    if (pollStartedAtRef.current === 0) {
      pollStartedAtRef.current = Date.now();
    }
    pollFailuresRef.current = 0;
    didFinalExpiredCheckRef.current = false;

    if (!isTabVisible) {
      wasHiddenRef.current = true;
      return;
    }

    const resumeImmediately = wasHiddenRef.current;
    wasHiddenRef.current = false;

    let cancelled = false;
    let timerId: number | null = null;

    const scheduleNext = (immediate = false) => {
      if (cancelled) return;
      const elapsed = Math.max(0, Date.now() - pollStartedAtRef.current);
      const delayMs = immediate ? 0 : computeNextPollDelayMs(elapsed, pollFailuresRef.current);
      timerId = window.setTimeout(async () => {
        if (cancelled) return;
        const expiresMs = pollExpiresAt ? Date.parse(pollExpiresAt) : NaN;
        const expiredNow = Number.isFinite(expiresMs) && Date.now() >= expiresMs;
        if (expiredNow && didFinalExpiredCheckRef.current) {
          return;
        }
        if (expiredNow) {
          didFinalExpiredCheckRef.current = true;
        }
        const outcome = await checkStatusInternal(true);
        if (cancelled || outcome === 'stopped' || expiredNow) return;
        const nextElapsed = Math.max(0, Date.now() - pollStartedAtRef.current);
        const nextDelayMs = computeNextPollDelayMs(nextElapsed, pollFailuresRef.current);
        setPollIntervalSec(Math.max(1, Math.round(nextDelayMs / 1000)));
        scheduleNext(false);
      }, delayMs);
    };

    scheduleNext(resumeImmediately);

    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [pollOrderId, pollExpiresAt, pollIsPending, isTabVisible, user, checkStatusInternal]);

  if (!loading && !errorMsg && !noticeMsg && !order) return null;

  const isActivePending = Boolean(order && !order.paid && !order.closed);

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
    await checkStatusInternal(false);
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
  const isAutoActivated = Boolean(
    order?.paid &&
      (order.activationStatus === 'activated' ||
        order.activationStatus === 'already_activated' ||
        order.activated ||
        order.alreadyActivated),
  );
  const showManualNotice = Boolean(
    order?.activationMode === 'manual_starter_tier' ||
      order?.activationStatus === 'manual_required' ||
      order?.activationStatus === 'error',
  );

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
              <span>
                {isAutoActivated
                  ? formatMsg(dict.plans.pixAutoActivatedLabel, { tier: tierDisplay })
                  : dict.plans.pixPaidLabel}
              </span>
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
              {isAutoActivated
                ? order.expiresAtMs
                  ? formatMsg(dict.plans.pixAutoActivatedUntilNotice, {
                      date: formatExpirationDate(order.expiresAtMs, locale),
                    })
                  : dict.plans.pixAutoActivatedNotice
                : showManualNotice
                  ? dict.plans.pixManualNotice
                  : dict.plans.pixAutoPendingNotice}
            </span>
          </p>
          {!isAutoActivated && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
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
              {checkError && <p className="text-[11px] text-rose-400">{checkError}</p>}
            </div>
          )}
        </div>
      )}

      {!loading && order && !order.paid && order.closed && (() => {
        const normStatus = order.status.trim().toLowerCase();
        const normDetail = (order.statusDetail ?? '').trim().toLowerCase();
        const isRefunded = normStatus === 'refunded' || normDetail === 'refunded';
        const isChargedBack = normStatus === 'charged_back' || normDetail === 'charged_back';
        return (
          <div className={`rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border ${
            isRefunded || isChargedBack
              ? 'bg-rose-500/10 border-rose-500/35'
              : 'bg-[var(--thl-card)] border-[var(--thl-border)]'
          }`}>
            <div className="space-y-1">
              <p className={`text-xs font-semibold ${
                isRefunded || isChargedBack ? 'text-rose-200' : 'text-[var(--thl-text)]'
              }`}>
                {isRefunded
                  ? 'Este Pix foi reembolsado (estornado no Mercado Pago).'
                  : isChargedBack
                    ? 'Este pagamento sofreu contestação/estorno no Mercado Pago.'
                    : `Este Pix foi cancelado ou expirou (${order.status}).`}
              </p>
              {(isRefunded || isChargedBack) && (
                <p className="text-[11px] text-[var(--thl-text-muted)]">
                  Você pode gerar um novo Pix quando quiser.
                </p>
              )}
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
        );
      })()}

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

            <p className="flex items-center gap-1.5 text-[11px] text-[var(--thl-text-muted)]">
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  isTabVisible ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                }`}
                aria-hidden="true"
              />
              <span>
                {isTabVisible
                  ? formatMsg(dict.plans.pixAutoPollingLabel, { sec: pollIntervalSec })
                  : dict.plans.pixAutoPollingPausedLabel}
              </span>
            </p>

            <p className="flex items-start gap-1.5 text-[11px] text-[var(--thl-text-muted)] leading-relaxed">
              <Info className="w-3.5 h-3.5 text-[var(--thl-accent)] shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                {order.activationMode === 'manual_starter_tier'
                  ? dict.plans.pixManualNotice
                  : dict.plans.pixAutoPendingNotice}
              </span>
            </p>

            <p className="text-[11px] text-[var(--thl-text-muted)]/90 leading-relaxed">
              {dict.plans.pixRefundGuaranteeNote}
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
