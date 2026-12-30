'use client';

import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Check,
  CheckCircle2,
  Clock,
  Cloud,
  Copy,
  Loader2,
  Receipt,
  RefreshCw,
  RotateCcw,
  X,
  XCircle,
} from 'lucide-react';
import {
  type BillingDurationDays,
  type BillingTier,
  formatBrl,
  formatExpirationDate,
} from '@/lib/billing';
import { useI18n } from '@/lib/i18n/context';
import { PLAN_LIMITS, type PlanTier, type SubscriptionPlan } from '@/lib/plans';

export interface SettingsPixOrderItem {
  orderId: string;
  tier: BillingTier | null;
  durationDays: BillingDurationDays | null;
  amountBrl: number;
  status: string;
  statusDetail: string;
  paid: boolean;
  closed: boolean;
  createdAtMs: number | null;
  activatedAtMs: number | null;
  refundedAtMs: number | null;
  refundId: string | null;
  refundStatus: 'refunded' | 'processing' | 'charged_back' | 'failed' | null;
  refundReason: string | null;
  refundDeadlineMs: number | null;
  refundable: boolean;
  refundWindowDays: number;
}

interface SettingsSubscriptionPanelProps {
  user: User | null;
  plan: SubscriptionPlan;
  isSignedIn: boolean;
  isProEligible: boolean;
  onOpenPlans: () => void;
  onPlanUpdated?: (plan: SubscriptionPlan) => void;
  onToast: (msg: string) => void;
}

function formatDateTimeShort(ms: number | null, locale: string): string {
  if (!ms || !Number.isFinite(ms)) return '—';
  const dateLocale = locale === 'en' ? 'en-US' : locale === 'es' ? 'es-ES' : 'pt-BR';
  try {
    return new Intl.DateTimeFormat(dateLocale, {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toISOString().slice(0, 16);
  }
}

export function SettingsSubscriptionPanel({
  user,
  plan,
  isSignedIn,
  isProEligible,
  onOpenPlans,
  onPlanUpdated,
  onToast,
}: SettingsSubscriptionPanelProps) {
  const { locale, dict, formatMsg } = useI18n();
  const s = dict.settings;
  const [orders, setOrders] = useState<SettingsPixOrderItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [refundTarget, setRefundTarget] = useState<SettingsPixOrderItem | null>(null);
  const [refundReason, setRefundReason] = useState('');
  const [submittingRefund, setSubmittingRefund] = useState(false);
  const [refundError, setRefundError] = useState<string | null>(null);
  const [lastProtocol, setLastProtocol] = useState<{
    orderId: string;
    refundId: string | null;
    status: 'refunded' | 'processing';
    atMs: number;
  } | null>(null);

  const loadMyOrders = useCallback(async () => {
    if (!user) {
      setOrders([]);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/payments/my-orders', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      if (!res.ok) {
        setLoadError(dict.plans.pixErrorGeneric);
        return;
      }
      const data = (await res.json()) as { orders?: SettingsPixOrderItem[] };
      setOrders(Array.isArray(data.orders) ? data.orders : []);
    } catch {
      setLoadError(dict.plans.pixErrorGeneric);
    } finally {
      setLoading(false);
    }
  }, [user, dict.plans.pixErrorGeneric]);

  useEffect(() => {
    if (!isSignedIn || !user) return;
    let cancelled = false;
    void user
      .getIdToken()
      .then((token) =>
        fetch('/api/payments/my-orders', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        }),
      )
      .then(async (res) => {
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { orders?: SettingsPixOrderItem[] };
        if (!cancelled) {
          setOrders(Array.isArray(data.orders) ? data.orders : []);
        }
      })
      .catch(() => {
        // Keep silent on background mount load
      });
    return () => {
      cancelled = true;
    };
  }, [isSignedIn, user]);

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard?.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Ignore clipboard errors in restricted frames
    }
  };

  const handleConfirmRefund = async () => {
    if (!user || !refundTarget) return;
    setSubmittingRefund(true);
    setRefundError(null);
    try {
      const token = await user.getIdToken();
      const res = await fetch(
        `/api/payments/${encodeURIComponent(refundTarget.orderId)}/refund`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ reason: refundReason.trim() || undefined }),
          cache: 'no-store',
        },
      );
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        message?: string;
        upstreamStatus?: number;
        codes?: string[];
        outcome?: 'refunded' | 'processing' | 'already_refunded';
        refundId?: string | null;
        refundStatus?: 'refunded' | 'processing' | 'charged_back' | 'failed';
        refundedAtMs?: number;
        planUpdated?: boolean;
        nextTier?: PlanTier | null;
        nextExpiresAtMs?: number | null;
      };

      if (!res.ok) {
        if (data.error === 'refund_window_expired') {
          setRefundError(s.billingRefundErrorWindow);
        } else if (data.error === 'forbidden') {
          setRefundError('Este pedido não pertence à conta conectada (403).');
        } else if (data.error === 'already_refunded') {
          setRefundError('Este pedido já foi reembolsado.');
        } else if (data.error === 'not_paid') {
          setRefundError('Apenas pedidos Pix pagos podem ser reembolsados.');
        } else if (data.error === 'unrecognized_plan_reference') {
          setRefundError('Não foi possível identificar o plano vinculado a este pedido.');
        } else if (data.error === 'not_configured') {
          setRefundError('Credenciais do Mercado Pago não configuradas no servidor.');
        } else {
          const suffixParts: string[] = [];
          if (data.upstreamStatus) suffixParts.push(`HTTP ${data.upstreamStatus}`);
          if (data.codes && data.codes.length > 0) suffixParts.push(data.codes.join(', '));
          const detailText =
            data.message || (data.error ? `Código: ${data.error}` : '');
          const metaText = suffixParts.length > 0 ? ` [${suffixParts.join(' · ')}]` : '';
          setRefundError(
            detailText
              ? `${s.billingRefundErrorGeneric} (${detailText}${metaText})`
              : `${s.billingRefundErrorGeneric}${metaText}`,
          );
        }
        return;
      }

      const protocol = data.refundId || refundTarget.orderId;
      const isProcessing = data.outcome === 'processing' || data.refundStatus === 'processing';
      const atMs = typeof data.refundedAtMs === 'number' ? data.refundedAtMs : Date.now();

      setLastProtocol({
        orderId: refundTarget.orderId,
        refundId: data.refundId ?? null,
        status: isProcessing ? 'processing' : 'refunded',
        atMs,
      });

      setOrders((prev) =>
        prev.map((item) =>
          item.orderId === refundTarget.orderId
            ? {
                ...item,
                paid: false,
                closed: !isProcessing,
                refundable: false,
                status: isProcessing ? 'processing' : 'refunded',
                refundStatus: isProcessing ? 'processing' : 'refunded',
                refundId: data.refundId ?? item.refundId,
                refundedAtMs: atMs,
                refundReason: refundReason.trim() || item.refundReason,
              }
            : item,
        ),
      );

      if (data.planUpdated && data.nextTier) {
        const base = PLAN_LIMITS[data.nextTier];
        onPlanUpdated?.({
          ...base,
          expiresAtMs:
            typeof data.nextExpiresAtMs === 'number' ? data.nextExpiresAtMs : null,
          expired: false,
          source: 'mercadopago_pix',
        });
      }

      onToast(
        formatMsg(
          isProcessing ? s.billingRefundProcessingToast : s.billingRefundSuccessToast,
          { protocol },
        ),
      );
      setRefundTarget(null);
      setRefundReason('');
    } catch {
      setRefundError(s.billingRefundErrorGeneric);
    } finally {
      setSubmittingRefund(false);
    }
  };

  const renderStatusBadge = (item: SettingsPixOrderItem) => {
    if (item.refundStatus === 'processing') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 font-semibold">
          <Clock className="w-3 h-3" aria-hidden="true" />
          <span>{s.billingStatusProcessing}</span>
        </span>
      );
    }
    if (item.refundStatus === 'refunded' || item.status.trim().toLowerCase() === 'refunded') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 font-semibold">
          <RotateCcw className="w-3 h-3" aria-hidden="true" />
          <span>{s.billingStatusRefunded}</span>
        </span>
      );
    }
    if (
      item.refundStatus === 'charged_back' ||
      item.status.trim().toLowerCase() === 'charged_back'
    ) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 font-semibold">
          <XCircle className="w-3 h-3" aria-hidden="true" />
          <span>{s.billingStatusChargedBack}</span>
        </span>
      );
    }
    if (item.paid) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-semibold">
          <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
          <span>{s.billingStatusPaid}</span>
        </span>
      );
    }
    if (item.closed) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-500/20 text-zinc-300 font-semibold">
          <XCircle className="w-3 h-3" aria-hidden="true" />
          <span>{s.billingStatusClosed}</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 font-semibold">
        <Clock className="w-3 h-3" aria-hidden="true" />
        <span>{s.billingStatusPending}</span>
      </span>
    );
  };

  const currentTierLabel =
    !isSignedIn || plan.tier === 'visitor'
      ? dict.plans.badgeVisitor
      : plan.tier === 'pro'
        ? dict.plans.badgePro
        : plan.tier === 'elite'
          ? dict.plans.badgeElite
          : dict.plans.badgeFree;

  return (
    <>
      <section
        aria-label={s.cloudNoticeTitle}
        className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4 sm:p-5 flex flex-col gap-5"
      >
        {/* Top Summary Row (existing panel upgraded with plan expiry) */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[var(--thl-accent-soft)] border border-[var(--thl-accent)]/30 text-[var(--thl-accent)] flex items-center justify-center shrink-0 mt-0.5">
              <Cloud className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-[var(--thl-text)]">
                  {s.cloudNoticeTitle}
                </h2>
                <span className="text-[11px] font-mono font-semibold text-[var(--thl-accent)]">
                  {currentTierLabel}
                </span>
                {isSignedIn && plan.expiresAtMs && !plan.expired && (
                  <span className="text-[11px] font-mono text-[var(--thl-text-muted)]">
                    ·{' '}
                    {formatMsg(dict.plans.expiresAtLabel, {
                      date: formatExpirationDate(plan.expiresAtMs, locale),
                    })}
                  </span>
                )}
                <span className="text-[11px] font-mono text-[var(--thl-text-muted)]">
                  · {s.cloudBadgeProRequired}
                </span>
              </div>
              <p className="text-xs text-[var(--thl-text-muted)] leading-relaxed max-w-3xl">
                {isProEligible ? s.cloudNoticeProActive : s.cloudNoticeBody}
              </p>
              <p className="text-[11px] text-[var(--thl-text-muted)]/90">
                {s.cloudNoticeFreeKeepNote}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenPlans}
            className="min-h-[40px] px-4 rounded-lg bg-[var(--thl-card-high)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-xs font-semibold text-[var(--thl-text)] transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start lg:self-center"
          >
            {s.managePlansBtn}
          </button>
        </div>

        {/* Subscription Payment History & Self-Service Refund (inside the same top panel) */}
        <div className="border-t border-[var(--thl-border)] pt-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-start gap-2 min-w-0">
              <Receipt
                className="w-4 h-4 text-[var(--thl-accent)] shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <h3 className="text-xs font-semibold text-[var(--thl-text)]">
                  {s.billingHistoryTitle}
                </h3>
                <p className="text-[11px] text-[var(--thl-text-muted)] leading-relaxed">
                  {s.billingHistorySubtitle}
                </p>
              </div>
            </div>

            {isSignedIn && user && (
              <button
                type="button"
                disabled={loading}
                onClick={() => void loadMyOrders()}
                className="inline-flex items-center gap-1.5 min-h-[32px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-[11px] font-medium text-[var(--thl-text)] cursor-pointer disabled:opacity-50 shrink-0"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{s.billingRefreshBtn}</span>
              </button>
            )}
          </div>

          {lastProtocol && (
            <div
              role="status"
              className="rounded-lg bg-emerald-500/10 border border-emerald-500/35 px-3.5 py-2.5 text-xs text-emerald-200 flex flex-wrap items-center justify-between gap-2"
            >
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
                <span>
                  {lastProtocol.status === 'processing'
                    ? s.billingStatusProcessing
                    : s.billingStatusRefunded}
                </span>
                <span className="font-mono text-[11px] text-[var(--thl-text)]">
                  {s.billingRefundProtocolLabel}: {lastProtocol.refundId || lastProtocol.orderId}
                </span>
                <span className="text-[11px] text-[var(--thl-text-muted)]">
                  ({formatDateTimeShort(lastProtocol.atMs, locale)})
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  void handleCopy(lastProtocol.refundId || lastProtocol.orderId, 'protocol')
                }
                className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-300 hover:underline cursor-pointer"
              >
                {copiedKey === 'protocol' ? (
                  <Check className="w-3 h-3" aria-hidden="true" />
                ) : (
                  <Copy className="w-3 h-3" aria-hidden="true" />
                )}
                <span>{s.billingRefundCopyIdLabel}</span>
              </button>
            </div>
          )}

          {!isSignedIn || !user ? (
            <p className="text-xs text-[var(--thl-text-muted)]">{s.billingSignInHint}</p>
          ) : loadError ? (
            <p className="text-xs text-rose-400">{loadError}</p>
          ) : loading && orders.length === 0 ? (
            <div className="flex items-center gap-2 text-xs text-[var(--thl-text-muted)] py-2">
              <Loader2 className="w-4 h-4 animate-spin text-[var(--thl-accent)]" aria-hidden="true" />
              <span>...</span>
            </div>
          ) : orders.length === 0 ? (
            <p className="text-xs text-[var(--thl-text-muted)]">{s.billingEmptyState}</p>
          ) : (
            <div className="divide-y divide-[var(--thl-border)] rounded-lg border border-[var(--thl-border)] bg-[var(--thl-bg)]">
              {orders.map((item) => {
                const tierLabel =
                  item.tier === 'elite'
                    ? dict.plans.tierEliteTitle
                    : item.tier === 'pro'
                      ? dict.plans.tierProTitle
                      : '—';
                const daysText = item.durationDays ? `${item.durationDays}d` : '';
                return (
                  <div
                    key={item.orderId}
                    className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-[var(--thl-text)]">
                          {tierLabel} {daysText}
                        </span>
                        <span className="font-mono font-bold text-[var(--thl-accent)] tabular-nums">
                          {formatBrl(item.amountBrl)}
                        </span>
                        {renderStatusBadge(item)}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--thl-text-muted)]">
                        <span>{formatDateTimeShort(item.createdAtMs, locale)}</span>
                        <button
                          type="button"
                          onClick={() => void handleCopy(item.orderId, `ord:${item.orderId}`)}
                          className="inline-flex items-center gap-1 font-mono hover:text-[var(--thl-accent)] cursor-pointer"
                        >
                          <span>{item.orderId}</span>
                          {copiedKey === `ord:${item.orderId}` ? (
                            <Check className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                          ) : (
                            <Copy className="w-3 h-3" aria-hidden="true" />
                          )}
                        </button>
                        {item.refundId && (
                          <span className="font-mono text-rose-300/90">
                            {s.billingRefundProtocolLabel}: {item.refundId}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {item.refundable ? (
                        <div className="flex flex-wrap items-center gap-2">
                          {item.refundDeadlineMs && (
                            <span className="text-[11px] text-[var(--thl-text-muted)]">
                              {formatMsg(s.billingRefundUntilLabel, {
                                date: formatExpirationDate(item.refundDeadlineMs, locale),
                              })}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setRefundError(null);
                              setRefundReason('');
                              setRefundTarget(item);
                            }}
                            className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-lg bg-rose-500/10 border border-rose-500/35 hover:border-rose-400 text-[11px] font-semibold text-rose-300 cursor-pointer transition-colors"
                          >
                            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{s.billingRefundBtn}</span>
                          </button>
                        </div>
                      ) : item.paid && !item.refundStatus ? (
                        <span className="text-[11px] text-[var(--thl-text-muted)]">
                          {s.billingRefundExpiredLabel}
                        </span>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Confirmation Popup Modal for User Self-Service Refund */}
      {refundTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="settings-refund-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !submittingRefund) {
              setRefundTarget(null);
              setRefundError(null);
            }
          }}
        >
          <div className="w-full max-w-md rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-5 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-[var(--thl-border)] pb-3">
              <div className="flex items-center gap-2 min-w-0">
                <RotateCcw className="w-5 h-5 text-rose-400 shrink-0" aria-hidden="true" />
                <h3
                  id="settings-refund-modal-title"
                  className="font-display text-base font-bold text-[var(--thl-text)]"
                >
                  {s.billingRefundModalTitle}
                </h3>
              </div>
              <button
                type="button"
                disabled={submittingRefund}
                onClick={() => {
                  setRefundTarget(null);
                  setRefundError(null);
                }}
                aria-label={dict.common.close}
                className="w-8 h-8 rounded-lg border border-[var(--thl-border)] flex items-center justify-center text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-2.5 text-xs text-[var(--thl-text-muted)] leading-relaxed">
              <p className="text-[var(--thl-text)]">
                {formatMsg(s.billingRefundModalBody, {
                  amount: formatBrl(refundTarget.amountBrl),
                })}
              </p>
              <p>
                {formatMsg(s.billingRefundSubtractNote, {
                  days: refundTarget.durationDays ?? 30,
                })}
              </p>
              <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] px-3 py-2 font-mono text-[11px] text-[var(--thl-text)] break-all">
                ID: {refundTarget.orderId}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="settings-refund-reason"
                className="text-xs font-medium text-[var(--thl-text)]"
              >
                {s.billingRefundReasonLabel}
              </label>
              <input
                id="settings-refund-reason"
                type="text"
                maxLength={200}
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                placeholder={s.billingRefundReasonPlaceholder}
                className="w-full min-h-[38px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
              />
            </div>

            {refundError && <p className="text-xs text-rose-400">{refundError}</p>}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[var(--thl-border)]">
              <button
                type="button"
                disabled={submittingRefund}
                onClick={() => {
                  setRefundTarget(null);
                  setRefundError(null);
                }}
                className="min-h-[38px] px-4 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs font-medium text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] cursor-pointer disabled:opacity-50"
              >
                {dict.common.cancel}
              </button>
              <button
                type="button"
                disabled={submittingRefund}
                onClick={() => void handleConfirmRefund()}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-4 rounded-lg bg-rose-500 text-white text-xs font-semibold hover:bg-rose-600 transition-colors cursor-pointer disabled:opacity-60"
              >
                {submittingRefund && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                )}
                <span>
                  {submittingRefund
                    ? s.billingRefundProcessingBtn
                    : s.billingRefundConfirmBtn}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
