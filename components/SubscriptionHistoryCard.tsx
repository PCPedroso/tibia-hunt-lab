'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  LifeBuoy,
  Loader2,
  ReceiptText,
  RefreshCw,
  RotateCcw,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '@/lib/firebase/auth-context';
import {
  type SupportTicketRecord,
  createRefundSupportTicket,
  fetchMySupportTickets,
} from '@/lib/firebase/supportTicketService';
import { useI18n } from '@/lib/i18n/context';
import {
  type BillingDurationDays,
  type BillingTier,
  formatBrl,
} from '@/lib/billing';

interface UserPaymentHistoryItem {
  orderId: string;
  status: string;
  statusDetail: string;
  paid: boolean;
  refunded: boolean;
  refundedAmount: number;
  closed: boolean;
  amountBrl: number;
  currency: string;
  createdAt: string | null;
  tier: BillingTier | null;
  durationDays: BillingDurationDays | null;
  paymentMethodId?: string | null;
  paymentTypeId?: string | null;
  installments?: number | null;
  refundEligible: boolean;
  refundDeadlineIso: string | null;
}

interface SubscriptionHistoryCardProps {
  onRefreshPlan?: () => Promise<void> | void;
  planTier?: string;
  planExpiresAtMs?: number | null;
}

function formatDateTimeShort(iso: string | null, locale: string): string {
  if (!iso) return '—';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '—';
  try {
    return new Intl.DateTimeFormat(locale, {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return iso.slice(0, 16);
  }
}

export function SubscriptionHistoryCard({
  onRefreshPlan,
  planTier,
  planExpiresAtMs,
}: SubscriptionHistoryCardProps) {
  const { user } = useAuth();
  const { locale, dict, formatMsg } = useI18n();
  const s = dict.settings;

  const [orders, setOrders] = useState<UserPaymentHistoryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'error';
    message: string;
    createdAtMs: number;
    failedRefund?: {
      orderId: string;
      amountBrl: number;
      errorCode: string | null;
      xRequestId: string | null;
      reasonHint: string;
    };
  } | null>(null);
  const [refundTarget, setRefundTarget] =
    useState<UserPaymentHistoryItem | null>(null);
  const [refundReason, setRefundReason] = useState('');
  const [refundBusy, setRefundBusy] = useState(false);
  const [myTickets, setMyTickets] = useState<SupportTicketRecord[]>([]);
  const [ticketModal, setTicketModal] = useState<{
    orderId: string;
    amountBrl: number;
    errorCode: string | null;
    xRequestId: string | null;
  } | null>(null);
  const [ticketMessage, setTicketMessage] = useState('');
  const [ticketBusy, setTicketBusy] = useState(false);
  const [ticketError, setTicketError] = useState<string | null>(null);

  const inFlightRef = useRef(false);
  const lastFetchAtRef = useRef(0);
  const onRefreshPlanRef = useRef(onRefreshPlan);

  useEffect(() => {
    onRefreshPlanRef.current = onRefreshPlan;
  }, [onRefreshPlan]);

  const loadHistory = useCallback(
    async (options?: { silent?: boolean; force?: boolean }) => {
      if (!user || inFlightRef.current) return;
      const silent = Boolean(options?.silent);
      const force = Boolean(options?.force);
      const now = Date.now();
      if (!force && silent && now - lastFetchAtRef.current < 4000) return;

      inFlightRef.current = true;
      lastFetchAtRef.current = now;
      if (!silent) {
        setLoading(true);
        setLoadError(null);
      }
      try {
        const token = await user.getIdToken();
        const res = await fetch('/api/payments/history', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        if (!res.ok) {
          if (!silent) setLoadError(s.billingErrorLabel);
          return;
        }
        const data = (await res.json()) as {
          orders?: UserPaymentHistoryItem[];
          syncedPlan?: boolean;
        };
        if (!silent) setLoadError(null);
        setOrders(Array.isArray(data.orders) ? data.orders : []);
        if (data.syncedPlan) {
          void onRefreshPlanRef.current?.();
        }
      } catch {
        if (!silent) setLoadError(s.billingErrorLabel);
      } finally {
        inFlightRef.current = false;
        if (!silent) setLoading(false);
      }
    },
    [user, s.billingErrorLabel],
  );

  // Initial load and automatic reload whenever the live plan changes via Firestore listener.
  useEffect(() => {
    if (!user) return;
    const timerId = window.setTimeout(() => {
      void loadHistory({ silent: true, force: true });
    }, 0);
    return () => window.clearTimeout(timerId);
  }, [user, planTier, planExpiresAtMs, loadHistory]);

  const hasActiveWatchableOrder = orders.some(
    (order) => (!order.paid && !order.closed) || order.refundEligible,
  );

  // Keep payment & refund statuses fresh on tab focus and via light polling when orders are active/refundable.
  useEffect(() => {
    if (!user) return;
    const onFocusOrVisible = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void loadHistory({ silent: true });
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);

    const intervalMs = hasActiveWatchableOrder ? 12000 : 0;
    const intervalId =
      intervalMs > 0
        ? window.setInterval(() => {
            if (typeof document !== 'undefined' && document.hidden) return;
            void loadHistory({ silent: true });
          }, intervalMs)
        : null;

    return () => {
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
      if (intervalId !== null) window.clearInterval(intervalId);
    };
  }, [user, hasActiveWatchableOrder, loadHistory]);

  if (!user) return null;

  const handleManualRefresh = async () => {
    setFeedback(null);
    await Promise.all([loadHistory(), Promise.resolve(onRefreshPlan?.())]);
  };

  const handleCopyId = async (orderId: string) => {
    try {
      await navigator.clipboard?.writeText(orderId);
      setCopiedId(orderId);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Ignore clipboard permission errors in restricted contexts.
    }
  };

  const handleConfirmRefund = async () => {
    if (!refundTarget) return;
    setRefundBusy(true);
    setFeedback(null);
    try {
      const token = await user.getIdToken();
      const res = await fetch(
        `/api/payments/${encodeURIComponent(refundTarget.orderId)}/refund`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            reason: refundReason.trim() || undefined,
          }),
          cache: 'no-store',
        },
      );
      const data = (await res.json().catch(() => ({}))) as {
        outcome?: string;
        message?: string;
        code?: string;
        xRequestId?: string | null;
        rollbackStatus?: string;
        planTier?: string;
      };
      if (!res.ok) {
        const suffix = data.code ? ` (${data.code})` : '';
        const failedMeta = {
          orderId: refundTarget.orderId,
          amountBrl: refundTarget.amountBrl,
          errorCode: data.code ?? `http_${res.status}`,
          xRequestId: data.xRequestId ?? null,
          reasonHint: refundReason.trim(),
        };
        setFeedback({
          kind: 'error',
          message: `${data.message || s.billingRefundErrorGeneric}${suffix}`,
          createdAtMs: Date.now(),
          failedRefund: failedMeta,
        });
        setRefundTarget(null);
        // Load user's existing tickets only after a real refund failure (zero reads on happy path).
        void fetchMySupportTickets(user.uid).then((list) => setMyTickets(list));
        return;
      }

      setOrders((prev) =>
        prev.map((item) =>
          item.orderId === refundTarget.orderId
            ? {
                ...item,
                status: 'refunded',
                paid: false,
                refunded: true,
                refundedAmount: item.amountBrl,
                closed: true,
                refundEligible: false,
              }
            : item,
        ),
      );

      const rollbackOk =
        !data.rollbackStatus ||
        data.rollbackStatus === 'rolled_back' ||
        data.rollbackStatus === 'already_refunded';

      if (!rollbackOk) {
        const code = data.rollbackStatus ?? 'rollback_pending';
        setFeedback({
          kind: 'error',
          message: formatMsg(s.billingRefundRollbackPendingToast, { code }),
          createdAtMs: Date.now(),
          failedRefund: {
            orderId: refundTarget.orderId,
            amountBrl: refundTarget.amountBrl,
            errorCode: code,
            xRequestId: data.xRequestId ?? null,
            reasonHint: refundReason.trim(),
          },
        });
        void fetchMySupportTickets(user.uid).then((list) => setMyTickets(list));
      } else if (data.planTier === 'pro' || data.planTier === 'elite') {
        const tierLabel =
          data.planTier === 'elite'
            ? dict.plans.tierEliteTitle
            : dict.plans.tierProTitle;
        setFeedback({
          kind: 'success',
          message: formatMsg(s.billingRefundKeptPlanToast, { tier: tierLabel }),
          createdAtMs: Date.now(),
        });
      } else {
        setFeedback({
          kind: 'success',
          message:
            data.outcome === 'already_refunded'
              ? s.billingRefundAlreadyDoneToast
              : s.billingRefundSuccessToast,
          createdAtMs: Date.now(),
        });
      }
      setRefundTarget(null);
      setRefundReason('');
      await onRefreshPlan?.();
    } catch {
      const failedMeta = {
        orderId: refundTarget.orderId,
        amountBrl: refundTarget.amountBrl,
        errorCode: 'network_error',
        xRequestId: null,
        reasonHint: refundReason.trim(),
      };
      setFeedback({
        kind: 'error',
        message: s.billingRefundErrorGeneric,
        createdAtMs: Date.now(),
        failedRefund: failedMeta,
      });
      setRefundTarget(null);
      void fetchMySupportTickets(user.uid).then((list) => setMyTickets(list));
    } finally {
      setRefundBusy(false);
    }
  };

  const handleSubmitTicket = async () => {
    if (!ticketModal || !ticketMessage.trim()) return;
    setTicketBusy(true);
    setTicketError(null);
    try {
      const created = await createRefundSupportTicket(user, {
        orderId: ticketModal.orderId,
        amountBrl: ticketModal.amountBrl,
        errorCode: ticketModal.errorCode,
        xRequestId: ticketModal.xRequestId,
        reason: ticketMessage,
      });
      setMyTickets((prev) => [created, ...prev]);
      setTicketModal(null);
      setTicketMessage('');
      setFeedback({
        kind: 'success',
        message: formatMsg(s.billingTicketCreatedToast, {
          id: created.ticketId,
        }),
        createdAtMs: Date.now(),
      });
    } catch {
      setTicketError(s.billingTicketErrorToast);
    } finally {
      setTicketBusy(false);
    }
  };

  // Auto-hide stale refund error alerts once the order is refunded or a newer order exists.
  const visibleFeedback = (() => {
    if (!feedback) return null;
    if (feedback.kind === 'error' && feedback.failedRefund) {
      const failedOrderId = feedback.failedRefund.orderId;
      const isRollbackIssue =
        feedback.failedRefund.errorCode === 'rollback_error' ||
        feedback.failedRefund.errorCode === 'manual_required' ||
        feedback.failedRefund.errorCode === 'amount_mismatch' ||
        feedback.failedRefund.errorCode === 'currency_mismatch' ||
        feedback.failedRefund.errorCode === 'unrecognized_plan_reference' ||
        feedback.failedRefund.errorCode === 'missing_target_user' ||
        feedback.failedRefund.errorCode === 'bot_uid_mismatch' ||
        feedback.failedRefund.errorCode === 'rollback_pending';
      if (!isRollbackIssue) {
        const matched = orders.find((o) => o.orderId === failedOrderId);
        if (matched?.refunded) return null;
      }
      const hasNewerOrder = orders.some((o) => {
        if (o.orderId === failedOrderId || !o.createdAt) return false;
        const createdMs = Date.parse(o.createdAt);
        return Number.isFinite(createdMs) && createdMs > feedback.createdAtMs;
      });
      if (hasNewerOrder) return null;
    }
    return feedback;
  })();

  const existingOpenTicket = visibleFeedback?.failedRefund
    ? myTickets.find(
        (t) =>
          t.orderId === visibleFeedback.failedRefund?.orderId &&
          t.status !== 'resolved',
      ) ?? null
    : null;

  return (
    <section
      aria-label={s.sectionBillingTitle}
      className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-5 flex flex-col gap-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--thl-border)] pb-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-[var(--thl-accent-soft)] border border-[var(--thl-accent)]/30 text-[var(--thl-accent)] flex items-center justify-center shrink-0 mt-0.5">
            <ReceiptText className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-[var(--thl-text)]">
              {s.sectionBillingTitle}
            </h2>
            <p className="text-xs text-[var(--thl-text-muted)] mt-0.5 leading-relaxed">
              {s.sectionBillingSub}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void handleManualRefresh()}
          className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-xs font-semibold text-[var(--thl-text)] cursor-pointer disabled:opacity-50 shrink-0 self-start sm:self-center"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 text-[var(--thl-accent)] ${loading ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>{s.billingRefreshBtn}</span>
        </button>
      </div>

      {visibleFeedback && (
        <div
          role={visibleFeedback.kind === 'error' ? 'alert' : 'status'}
          className={`rounded-lg px-3.5 py-3 text-xs flex flex-col gap-2.5 border ${
            visibleFeedback.kind === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/40 text-rose-300'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2 min-w-0">
              {visibleFeedback.kind === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <span className="leading-relaxed">{visibleFeedback.message}</span>
            </div>
            <button
              type="button"
              aria-label={s.billingDismissAlertBtn}
              onClick={() => setFeedback(null)}
              className="p-0.5 rounded hover:bg-white/10 opacity-75 hover:opacity-100 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {visibleFeedback.kind === 'error' && visibleFeedback.failedRefund && (
            <div className="flex flex-wrap items-center gap-2 pl-6">
              {existingOpenTicket ? (
                <span className="text-[11px] text-rose-200/90">
                  {formatMsg(s.billingTicketAlreadyOpen, {
                    id: existingOpenTicket.ticketId,
                  })}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    const meta = visibleFeedback.failedRefund;
                    if (!meta) return;
                    setTicketError(null);
                    setTicketMessage(meta.reasonHint);
                    setTicketModal({
                      orderId: meta.orderId,
                      amountBrl: meta.amountBrl,
                      errorCode: meta.errorCode,
                      xRequestId: meta.xRequestId,
                    });
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[32px] px-3 rounded-lg bg-rose-500/20 border border-rose-400/50 hover:bg-rose-500/30 text-[11px] font-semibold text-rose-100 cursor-pointer"
                >
                  <LifeBuoy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{s.billingOpenTicketBtn}</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {loadError && (
        <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/35 rounded-lg px-3 py-2">
          {loadError}
        </p>
      )}

      {loading && orders.length === 0 ? (
        <div className="flex items-center gap-2 py-4 text-xs text-[var(--thl-text-muted)]">
          <Loader2
            className="w-4 h-4 animate-spin text-[var(--thl-accent)]"
            aria-hidden="true"
          />
          <span>{s.billingLoadingLabel}</span>
        </div>
      ) : orders.length === 0 ? (
        <p className="text-xs text-[var(--thl-text-muted)] py-2">
          {s.billingEmptyLabel}
        </p>
      ) : (
        <div className="divide-y divide-[var(--thl-border)]">
          {orders.map((order) => {
            const tierLabel = order.tier
              ? order.tier === 'elite'
                ? dict.plans.tierEliteTitle
                : dict.plans.tierProTitle
              : '—';
            const durationText = order.durationDays
              ? `${order.durationDays}d`
              : '';
            return (
              <div
                key={order.orderId}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-[var(--thl-text)]">
                      {tierLabel} {durationText}
                    </span>
                    <span className="font-mono font-bold text-[var(--thl-accent)] tabular-nums">
                      {formatBrl(order.amountBrl)}
                    </span>
                    {order.refunded ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-purple-500/15 text-purple-300 font-semibold">
                        <RotateCcw className="w-3 h-3" aria-hidden="true" />
                        <span>{s.billingStatusRefunded}</span>
                      </span>
                    ) : order.paid ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-semibold">
                        <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                        <span>{s.billingStatusPaid}</span>
                      </span>
                    ) : order.closed ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-500/20 text-zinc-300 font-semibold">
                        <XCircle className="w-3 h-3" aria-hidden="true" />
                        <span>{s.billingStatusClosed}</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 font-semibold">
                        <Clock className="w-3 h-3" aria-hidden="true" />
                        <span>{s.billingStatusPending}</span>
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--thl-text-muted)]">
                    <button
                      type="button"
                      title={s.billingCopyOrderIdTitle}
                      onClick={() => void handleCopyId(order.orderId)}
                      className="inline-flex items-center gap-1 font-mono hover:text-[var(--thl-accent)] cursor-pointer break-all text-left"
                    >
                      <span>ID: {order.orderId}</span>
                      {copiedId === order.orderId ? (
                        <Check
                          className="w-3 h-3 text-emerald-300 shrink-0"
                          aria-hidden="true"
                        />
                      ) : (
                        <Copy className="w-3 h-3 shrink-0" aria-hidden="true" />
                      )}
                    </button>
                    <span>{formatDateTimeShort(order.createdAt, locale)}</span>
                    {(() => {
                      const methodLabel =
                        order.paymentTypeId === 'credit_card'
                          ? `${s.billingMethodCreditCard}${
                              order.installments && order.installments > 1
                                ? ` (${order.installments}x)`
                                : ''
                            }`
                          : order.paymentTypeId === 'debit_card'
                            ? s.billingMethodDebitCard
                            : order.paymentMethodId &&
                                order.paymentMethodId.toLowerCase() !== 'pix'
                              ? s.billingMethodCard
                              : s.billingMethodPix;
                      return <span>{methodLabel}</span>;
                    })()}
                    {order.paid && !order.refunded && order.refundDeadlineIso && (
                      <span>
                        {order.refundEligible
                          ? formatMsg(s.billingRefundEligibleUntil, {
                              date: formatDateTimeShort(
                                order.refundDeadlineIso,
                                locale,
                              ),
                            })
                          : s.billingRefundWindowClosed}
                      </span>
                    )}
                  </div>
                </div>

                {order.refundEligible && (
                  <button
                    type="button"
                    disabled={refundBusy}
                    onClick={() => {
                      setFeedback(null);
                      setRefundReason('');
                      setRefundTarget(order);
                    }}
                    className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-lg bg-rose-500/10 border border-rose-500/35 hover:border-rose-400 text-xs font-medium text-rose-300 cursor-pointer disabled:opacity-50 shrink-0 self-start sm:self-center"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{s.billingRefundBtn}</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {refundTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="thl-refund-dialog-title"
        >
          <div className="w-full max-w-md rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-5 space-y-4 shadow-xl">
            <div className="space-y-1.5">
              <h3
                id="thl-refund-dialog-title"
                className="font-display text-base font-semibold text-[var(--thl-text)]"
              >
                {s.billingRefundConfirmTitle}
              </h3>
              <p className="text-xs text-[var(--thl-text-muted)] leading-relaxed">
                {formatMsg(s.billingRefundConfirmBody, {
                  amount: formatBrl(refundTarget.amountBrl),
                })}
              </p>
              <p className="font-mono text-[11px] text-[var(--thl-text-muted)]">
                ID: {refundTarget.orderId}
              </p>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="thl-refund-reason-input"
                className="block text-xs font-medium text-[var(--thl-text)]"
              >
                {s.billingRefundReasonLabel}
              </label>
              <input
                id="thl-refund-reason-input"
                type="text"
                maxLength={200}
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                placeholder={s.billingRefundReasonPlaceholder}
                className="w-full min-h-[38px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
              />
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={refundBusy}
                onClick={() => setRefundTarget(null)}
                className="min-h-[36px] px-3.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs font-medium text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] cursor-pointer disabled:opacity-50"
              >
                {dict.common.cancel}
              </button>
              <button
                type="button"
                disabled={refundBusy}
                onClick={() => void handleConfirmRefund()}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 rounded-lg bg-rose-500 text-white text-xs font-semibold hover:bg-rose-400 cursor-pointer disabled:opacity-50"
              >
                {refundBusy && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                )}
                <span>
                  {refundBusy
                    ? s.billingRefundProcessingBtn
                    : s.billingRefundConfirmBtn}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {ticketModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="thl-ticket-dialog-title"
        >
          <div className="w-full max-w-md rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-5 space-y-4 shadow-xl">
            <div className="space-y-1.5">
              <h3
                id="thl-ticket-dialog-title"
                className="font-display text-base font-semibold text-[var(--thl-text)] inline-flex items-center gap-2"
              >
                <LifeBuoy className="w-4 h-4 text-[var(--thl-accent)]" aria-hidden="true" />
                <span>{s.billingTicketModalTitle}</span>
              </h3>
              <p className="text-xs text-[var(--thl-text-muted)] leading-relaxed">
                {formatMsg(s.billingTicketModalBody, {
                  orderId: ticketModal.orderId,
                  amount: formatBrl(ticketModal.amountBrl),
                })}
              </p>
              {(ticketModal.errorCode || ticketModal.xRequestId) && (
                <p className="font-mono text-[11px] text-[var(--thl-text-muted)] break-all">
                  {ticketModal.errorCode ? `code: ${ticketModal.errorCode}` : ''}
                  {ticketModal.errorCode && ticketModal.xRequestId ? ' · ' : ''}
                  {ticketModal.xRequestId ? `x-request-id: ${ticketModal.xRequestId}` : ''}
                </p>
              )}
            </div>

            {ticketError && (
              <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/35 rounded-lg px-3 py-2">
                {ticketError}
              </p>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="thl-ticket-message-input"
                className="block text-xs font-medium text-[var(--thl-text)]"
              >
                {s.billingTicketMessageLabel}
              </label>
              <textarea
                id="thl-ticket-message-input"
                rows={3}
                maxLength={600}
                value={ticketMessage}
                onChange={(e) => setTicketMessage(e.target.value)}
                placeholder={s.billingTicketMessagePlaceholder}
                className="w-full px-3 py-2 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)] resize-none"
              />
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={ticketBusy}
                onClick={() => setTicketModal(null)}
                className="min-h-[36px] px-3.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs font-medium text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] cursor-pointer disabled:opacity-50"
              >
                {dict.common.cancel}
              </button>
              <button
                type="button"
                disabled={ticketBusy || !ticketMessage.trim()}
                onClick={() => void handleSubmitTicket()}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-xs font-semibold hover:opacity-90 cursor-pointer disabled:opacity-50"
              >
                {ticketBusy && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                )}
                <span>
                  {ticketBusy ? s.billingTicketSubmittingBtn : s.billingTicketSubmitBtn}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
