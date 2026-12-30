'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Mail,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import { useI18n } from '@/lib/i18n/context';
import {
  type BillingDurationDays,
  type BillingTier,
  REFUND_MP_MAX_DAYS,
  formatBrl,
  isWithinRefundWindow,
} from '@/lib/billing';
import {
  canModifyUserPlan,
  normalizeEmail,
  recordAdminPixRefundAudit,
  setUserPlanByEmail,
} from '@/lib/firebase/adminService';
import {
  type PixOrderMetadataRecord,
  fetchPixOrderMetadataMap,
  markPixOrderActivated,
} from '@/lib/firebase/pixOrderService';

export interface AdminPixOrderItem {
  orderId: string;
  externalReference: string;
  status: string;
  statusDetail: string;
  paid: boolean;
  closed: boolean;
  cancelable: boolean;
  amountBrl: number;
  currency: string;
  createdAt: string | null;
  expiresAt: string | null;
  payerEmail: string | null;
  description: string | null;
  paymentId: string | null;
  paymentMethodId: string | null;
  ticketUrl: string | null;
  tier: BillingTier | null;
  durationDays: BillingDurationDays | null;
  ownerUid?: string | null;
  emailSource?: 'firestore' | 'mercadopago' | null;
  activatedAtMs?: number | null;
  activatedBy?: string | null;
  refundedAtMs?: number | null;
  refundedBy?: string | null;
  refundId?: string | null;
  refundStatus?: 'refunded' | 'processing' | 'charged_back' | 'failed' | null;
  refundReason?: string | null;
}

interface AdminPixOrdersTabProps {
  currentUser: User;
  onToast: (msg: string) => void;
  onError: (msg: string) => void;
  onPlanActivated?: () => Promise<void> | void;
  onPrefillGrant: (params: {
    email: string;
    tier: BillingTier;
    durationDays: BillingDurationDays;
    orderId: string;
  }) => void;
}

type OrderStatusFilter =
  | 'all'
  | 'pending'
  | 'paid_pending_activation'
  | 'paid_activated'
  | 'refunded'
  | 'closed';

function getNowMs(): number {
  return Date.now();
}

function formatShortDateTime(iso: string | null, locale: string): string {
  if (!iso) return '—';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '—';
  try {
    return new Intl.DateTimeFormat(locale, {
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return iso.slice(0, 16);
  }
}

function csvEscape(val: unknown): string {
  const str = String(val ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function mergeOrderWithMeta(
  order: AdminPixOrderItem,
  meta: PixOrderMetadataRecord | undefined,
): AdminPixOrderItem {
  const emailFromMeta = meta?.payerEmail || null;
  const emailFromMp = order.payerEmail || null;
  const resolvedEmail = emailFromMeta ?? emailFromMp;
  const emailSource: 'firestore' | 'mercadopago' | null = emailFromMeta
    ? 'firestore'
    : emailFromMp
      ? 'mercadopago'
      : null;

  return {
    ...order,
    payerEmail: resolvedEmail,
    emailSource,
    ownerUid: meta?.ownerId ?? null,
    tier: order.tier ?? meta?.tier ?? null,
    durationDays: order.durationDays ?? meta?.durationDays ?? null,
    activatedAtMs: meta?.activatedAtMs ?? null,
    activatedBy: meta?.activatedBy ?? null,
    refundedAtMs: meta?.refundedAtMs ?? null,
    refundedBy: meta?.refundedBy ?? null,
    refundId: meta?.refundId ?? null,
    refundStatus: meta?.refundStatus ?? null,
    refundReason: meta?.refundReason ?? null,
  };
}

export function AdminPixOrdersTab({
  currentUser,
  onToast,
  onError,
  onPlanActivated,
  onPrefillGrant,
}: AdminPixOrdersTabProps) {
  const { locale } = useI18n();
  const actorEmail = normalizeEmail(currentUser.email ?? '');
  const [days, setDays] = useState<7 | 14 | 30>(30);
  const [orders, setOrders] = useState<AdminPixOrderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<OrderStatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState<null | 'verify' | 'cancel' | 'activate'>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [confirmBulkAction, setConfirmBulkAction] = useState<null | 'cancel' | 'activate'>(null);
  const [refundTarget, setRefundTarget] = useState<AdminPixOrderItem | null>(null);
  const [refundReason, setRefundReason] = useState('');
  const [refundBusy, setRefundBusy] = useState(false);
  const [refundModalError, setRefundModalError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadOrders = useCallback(
    async (windowDays: number) => {
      setLoading(true);
      setLoadError(null);
      try {
        const [token, metaMap] = await Promise.all([
          currentUser.getIdToken(),
          fetchPixOrderMetadataMap(),
        ]);
        const res = await fetch(`/api/admin/pix-orders?days=${windowDays}`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        if (res.status === 503) {
          setLoadError('MP_ACCESS_TOKEN não está configurado no servidor.');
          setOrders([]);
          return;
        }
        if (!res.ok) {
          const payload = (await res.json().catch(() => ({}))) as {
            detail?: string;
            error?: string;
          };
          setLoadError(
            payload.detail ||
              payload.error ||
              'Não foi possível carregar os pedidos Pix do Mercado Pago.',
          );
          setOrders([]);
          return;
        }
        const data = (await res.json()) as { orders?: AdminPixOrderItem[] };
        const raw = Array.isArray(data.orders) ? data.orders : [];
        const merged = raw.map((o) => mergeOrderWithMeta(o, metaMap.get(o.orderId)));
        setOrders(merged);
        setSelectedIds(new Set());
      } catch {
        setLoadError('Erro de conexão ao consultar pedidos no Mercado Pago.');
        setOrders([]);
      } finally {
        setLoading(false);
      }
    },
    [currentUser],
  );

  useEffect(() => {
    let cancelled = false;
    Promise.all([currentUser.getIdToken(), fetchPixOrderMetadataMap()])
      .then(([token, metaMap]) =>
        fetch(`/api/admin/pix-orders?days=${days}`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        }).then((res) => ({ res, metaMap })),
      )
      .then(async ({ res, metaMap }) => {
        if (cancelled) return;
        if (res.status === 503) {
          setLoadError('MP_ACCESS_TOKEN não está configurado no servidor.');
          setOrders([]);
          return;
        }
        if (!res.ok) {
          const payload = (await res.json().catch(() => ({}))) as {
            detail?: string;
            error?: string;
          };
          if (cancelled) return;
          setLoadError(
            payload.detail ||
              payload.error ||
              'Não foi possível carregar os pedidos Pix do Mercado Pago.',
          );
          setOrders([]);
          return;
        }
        const data = (await res.json()) as { orders?: AdminPixOrderItem[] };
        if (cancelled) return;
        const raw = Array.isArray(data.orders) ? data.orders : [];
        setLoadError(null);
        setOrders(raw.map((o) => mergeOrderWithMeta(o, metaMap.get(o.orderId))));
        setSelectedIds(new Set());
      })
      .catch(() => {
        if (cancelled) return;
        setLoadError('Erro de conexão ao consultar pedidos no Mercado Pago.');
        setOrders([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [days, currentUser]);

  const counts = useMemo(() => {
    let paid = 0;
    let paidPending = 0;
    let pending = 0;
    let closed = 0;
    let totalPaidBrl = 0;
    for (const o of orders) {
      if (o.paid) {
        paid += 1;
        totalPaidBrl += o.amountBrl;
        if (!o.activatedAtMs) paidPending += 1;
      } else if (o.closed) {
        closed += 1;
      } else {
        pending += 1;
      }
    }
    return { total: orders.length, paid, paidPending, pending, closed, totalPaidBrl };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter === 'paid_pending_activation' && (!o.paid || Boolean(o.activatedAtMs))) {
        return false;
      }
      if (statusFilter === 'paid_activated' && (!o.paid || !o.activatedAtMs)) {
        return false;
      }
      if (statusFilter === 'refunded') {
        const s = o.status.trim().toLowerCase();
        if (s !== 'refunded' && s !== 'charged_back' && o.refundStatus !== 'refunded' && o.refundStatus !== 'processing') {
          return false;
        }
      }
      if (statusFilter === 'closed' && (!o.closed || o.paid)) return false;
      if (statusFilter === 'pending' && (o.paid || o.closed)) return false;
      if (!q) return true;
      return (
        o.orderId.toLowerCase().includes(q) ||
        o.externalReference.toLowerCase().includes(q) ||
        (o.payerEmail ?? '').toLowerCase().includes(q) ||
        (o.ownerUid ?? '').toLowerCase().includes(q) ||
        (o.paymentId ?? '').toLowerCase().includes(q)
      );
    });
  }, [orders, statusFilter, searchQuery]);

  const selectedOrders = useMemo(
    () => filteredOrders.filter((o) => selectedIds.has(o.orderId)),
    [filteredOrders, selectedIds],
  );
  const selectedCancelable = useMemo(
    () => selectedOrders.filter((o) => !o.paid && !o.closed),
    [selectedOrders],
  );
  const selectedActivatable = useMemo(
    () =>
      selectedOrders.filter(
        (o) =>
          o.paid &&
          !o.activatedAtMs &&
          Boolean(o.payerEmail) &&
          Boolean(o.tier) &&
          Boolean(o.durationDays) &&
          canModifyUserPlan(actorEmail, o.payerEmail ?? ''),
      ),
    [selectedOrders, actorEmail],
  );

  const allFilteredSelected =
    filteredOrders.length > 0 &&
    filteredOrders.every((o) => selectedIds.has(o.orderId));

  const toggleSelectAllFiltered = () => {
    if (allFilteredSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredOrders.map((o) => o.orderId)));
    }
  };

  const toggleSelectOne = (orderId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(orderId)) next.delete(orderId);
      else next.add(orderId);
      return next;
    });
  };

  const copyText = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      onError('Não foi possível copiar para a área de transferência.');
    }
  };

  const handleRefreshOne = async (
    orderId: string,
  ): Promise<{ item: AdminPixOrderItem | null; activated: boolean; alreadyActivated: boolean }> => {
    setBusyId(`check:${orderId}`);
    try {
      const token = await currentUser.getIdToken();
      const res = await fetch(`/api/payments/${encodeURIComponent(orderId)}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      if (!res.ok) {
        onError('Falha ao reconsultar pedido no Mercado Pago.');
        return { item: null, activated: false, alreadyActivated: false };
      }
      const data = (await res.json()) as {
        status?: string;
        statusDetail?: string;
        paid?: boolean;
        closed?: boolean;
        cancelable?: boolean;
        expiresAt?: string | null;
        activated?: boolean;
        alreadyActivated?: boolean;
      };
      const wasActivated = Boolean(data.activated);
      const wasAlreadyActivated = Boolean(data.alreadyActivated);
      const shouldReloadMeta = wasActivated || wasAlreadyActivated;
      const metaRecord = shouldReloadMeta
        ? (await fetchPixOrderMetadataMap().catch(() => new Map<string, PixOrderMetadataRecord>())).get(orderId)
        : undefined;
      const fallbackNowMs = getNowMs();
      let updatedItem: AdminPixOrderItem | null = null;
      setOrders((prev) =>
        prev.map((item) => {
          if (item.orderId !== orderId) return item;
          updatedItem = {
            ...item,
            status: data.status ?? item.status,
            statusDetail: data.statusDetail ?? item.statusDetail,
            paid: Boolean(data.paid),
            closed: Boolean(data.closed),
            cancelable:
              typeof data.cancelable === 'boolean' ? data.cancelable : item.cancelable,
            expiresAt: data.expiresAt ?? item.expiresAt,
            ...(shouldReloadMeta
              ? {
                  activatedAtMs:
                    metaRecord?.activatedAtMs ?? item.activatedAtMs ?? fallbackNowMs,
                  activatedBy:
                    metaRecord?.activatedBy ?? item.activatedBy ?? 'bot:mercadopago_pix',
                }
              : {}),
          };
          return updatedItem;
        }),
      );
      if (shouldReloadMeta) {
        await onPlanActivated?.();
      }
      return {
        item: updatedItem,
        activated: wasActivated,
        alreadyActivated: wasAlreadyActivated,
      };
    } catch {
      onError('Erro de conexão ao consultar pedido.');
      return { item: null, activated: false, alreadyActivated: false };
    } finally {
      setBusyId(null);
    }
  };

  const handleCancelOne = async (orderId: string) => {
    setBusyId(`cancel:${orderId}`);
    setConfirmCancelId(null);
    try {
      const token = await currentUser.getIdToken();
      const res = await fetch(
        `/api/admin/pix-orders/${encodeURIComponent(orderId)}/cancel`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        },
      );
      if (!res.ok) {
        onError('Não foi possível cancelar o pedido no Mercado Pago.');
        return;
      }
      const data = (await res.json()) as {
        outcome?: 'cancelled' | 'already_paid' | 'already_closed';
        status?: string;
        statusDetail?: string;
        paid?: boolean;
        closed?: boolean;
        cancelable?: boolean;
      };
      setOrders((prev) =>
        prev.map((item) =>
          item.orderId === orderId
            ? {
                ...item,
                status: data.status ?? item.status,
                statusDetail: data.statusDetail ?? item.statusDetail,
                paid: Boolean(data.paid),
                closed: Boolean(data.closed),
                cancelable:
                  typeof data.cancelable === 'boolean' ? data.cancelable : false,
              }
            : item,
        ),
      );
      if (data.outcome === 'already_paid' || data.paid) {
        onToast(`Pedido ${orderId} não foi cancelado porque já consta como pago.`);
      } else {
        onToast(`Pedido ${orderId} cancelado no Mercado Pago.`);
      }
    } catch {
      onError('Erro de conexão ao cancelar pedido.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmAdminRefund = async () => {
    if (!refundTarget) return;
    setRefundBusy(true);
    setRefundModalError(null);
    try {
      const token = await currentUser.getIdToken();
      const res = await fetch(
        `/api/admin/pix-orders/${encodeURIComponent(refundTarget.orderId)}/refund`,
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
        error?: string;
        message?: string;
        upstreamStatus?: number;
        codes?: string[];
        outcome?: 'refunded' | 'processing' | 'already_refunded';
        refundId?: string | null;
        refundStatus?: 'refunded' | 'processing' | 'charged_back' | 'failed';
        refundedAtMs?: number;
        planUpdated?: boolean;
        nextTier?: string | null;
        remainingDaysAfter?: number;
      };
      if (!res.ok) {
        const suffixParts: string[] = [];
        if (data.upstreamStatus) suffixParts.push(`HTTP ${data.upstreamStatus}`);
        if (data.codes && data.codes.length > 0) suffixParts.push(data.codes.join(', '));
        const metaText = suffixParts.length > 0 ? ` [${suffixParts.join(' · ')}]` : '';
        setRefundModalError(
          `${data.message || data.error || 'Não foi possível concluir o reembolso no Mercado Pago.'}${metaText}`,
        );
        return;
      }
      const isProcessing = data.outcome === 'processing' || data.refundStatus === 'processing';
      const atMs = typeof data.refundedAtMs === 'number' ? data.refundedAtMs : getNowMs();
      const reasonSaved = refundReason.trim() || null;

      setOrders((prev) =>
        prev.map((item) =>
          item.orderId === refundTarget.orderId
            ? {
                ...item,
                paid: false,
                closed: !isProcessing,
                cancelable: false,
                status: isProcessing ? 'processing' : 'refunded',
                statusDetail: isProcessing ? 'processing' : 'refunded',
                refundedAtMs: atMs,
                refundedBy: actorEmail,
                refundId: data.refundId ?? item.refundId,
                refundStatus: isProcessing ? 'processing' : 'refunded',
                refundReason: reasonSaved ?? item.refundReason,
              }
            : item,
        ),
      );

      void recordAdminPixRefundAudit(
        actorEmail,
        refundTarget.payerEmail ?? 'unknown@tibiahuntlab.local',
        `Pix ${refundTarget.orderId} (${formatBrl(refundTarget.amountBrl)})${data.refundId ? ` · ref=${data.refundId}` : ''}${reasonSaved ? ` · ${reasonSaved}` : ''}`,
      );

      await onPlanActivated?.();
      const protocol = data.refundId || refundTarget.orderId;
      onToast(
        isProcessing
          ? `Reembolso em processamento no Mercado Pago (Protocolo: ${protocol}).`
          : `Pedido ${refundTarget.orderId} reembolsado (Protocolo: ${protocol})${
              data.planUpdated && data.nextTier
                ? ` · Plano ajustado para ${data.nextTier.toUpperCase()}${
                    data.remainingDaysAfter ? ` (${data.remainingDaysAfter}d restantes)` : ''
                  }.`
                : '.'
            }`,
      );
      setRefundTarget(null);
      setRefundReason('');
    } catch {
      setRefundModalError('Erro de conexão ao solicitar reembolso.');
    } finally {
      setRefundBusy(false);
    }
  };

  const handleBulkVerify = async () => {
    if (selectedOrders.length === 0) return;
    setBulkBusy('verify');
    let paidCount = 0;
    let closedCount = 0;
    let pendingCount = 0;
    let newlyActivatedCount = 0;
    const activatedOrderIds = new Set<string>();
    try {
      const token = await currentUser.getIdToken();
      for (const order of selectedOrders) {
        const res = await fetch(
          `/api/payments/${encodeURIComponent(order.orderId)}`,
          {
            headers: { Authorization: `Bearer ${token}` },
            cache: 'no-store',
          },
        );
        if (!res.ok) continue;
        const data = (await res.json()) as {
          status?: string;
          statusDetail?: string;
          paid?: boolean;
          closed?: boolean;
          cancelable?: boolean;
          expiresAt?: string | null;
          activated?: boolean;
          alreadyActivated?: boolean;
        };
        if (data.paid) paidCount += 1;
        else if (data.closed) closedCount += 1;
        else pendingCount += 1;
        if (data.activated) newlyActivatedCount += 1;
        if (data.activated || data.alreadyActivated) {
          activatedOrderIds.add(order.orderId);
        }
        setOrders((prev) =>
          prev.map((item) =>
            item.orderId === order.orderId
              ? {
                  ...item,
                  status: data.status ?? item.status,
                  statusDetail: data.statusDetail ?? item.statusDetail,
                  paid: Boolean(data.paid),
                  closed: Boolean(data.closed),
                  cancelable:
                    typeof data.cancelable === 'boolean'
                      ? data.cancelable
                      : item.cancelable,
                  expiresAt: data.expiresAt ?? item.expiresAt,
                }
              : item,
          ),
        );
      }
      if (activatedOrderIds.size > 0) {
        const metaMap = await fetchPixOrderMetadataMap().catch(
          () => new Map<string, PixOrderMetadataRecord>(),
        );
        const fallbackNowMs = getNowMs();
        setOrders((prev) =>
          prev.map((item) => {
            if (!activatedOrderIds.has(item.orderId)) return item;
            const meta = metaMap.get(item.orderId);
            return {
              ...item,
              activatedAtMs:
                meta?.activatedAtMs ?? item.activatedAtMs ?? fallbackNowMs,
              activatedBy:
                meta?.activatedBy ?? item.activatedBy ?? 'bot:mercadopago_pix',
            };
          }),
        );
        await onPlanActivated?.();
      }
      onToast(
        `Verificação em massa concluída: ${paidCount} pago(s), ${pendingCount} aguardando, ${closedCount} encerrado(s)` +
          (newlyActivatedCount > 0
            ? `, ${newlyActivatedCount} ativado(s) automaticamente.`
            : '.'),
      );
    } finally {
      setBulkBusy(null);
    }
  };

  const handleBulkCancel = async () => {
    setConfirmBulkAction(null);
    if (selectedCancelable.length === 0) return;
    setBulkBusy('cancel');
    let cancelled = 0;
    let alreadyPaid = 0;
    let failed = 0;
    try {
      const token = await currentUser.getIdToken();
      for (const order of selectedCancelable) {
        try {
          const res = await fetch(
            `/api/admin/pix-orders/${encodeURIComponent(order.orderId)}/cancel`,
            {
              method: 'POST',
              headers: { Authorization: `Bearer ${token}` },
              cache: 'no-store',
            },
          );
          if (!res.ok) {
            failed += 1;
            continue;
          }
          const data = (await res.json()) as {
            outcome?: 'cancelled' | 'already_paid' | 'already_closed';
            status?: string;
            statusDetail?: string;
            paid?: boolean;
            closed?: boolean;
          };
          if (data.outcome === 'already_paid' || data.paid) {
            alreadyPaid += 1;
          } else {
            cancelled += 1;
          }
          setOrders((prev) =>
            prev.map((item) =>
              item.orderId === order.orderId
                ? {
                    ...item,
                    status: data.status ?? item.status,
                    statusDetail: data.statusDetail ?? item.statusDetail,
                    paid: Boolean(data.paid),
                    closed: Boolean(data.closed),
                    cancelable: false,
                  }
                : item,
            ),
          );
        } catch {
          failed += 1;
        }
      }
      onToast(
        `Cancelamento em massa: ${cancelled} cancelado(s)` +
          (alreadyPaid > 0 ? `, ${alreadyPaid} já pago(s) preservado(s)` : '') +
          (failed > 0 ? `, ${failed} falha(s)` : '') +
          '.',
      );
      setSelectedIds(new Set());
    } finally {
      setBulkBusy(null);
    }
  };

  const handleBulkActivate = async () => {
    setConfirmBulkAction(null);
    if (selectedActivatable.length === 0) return;
    setBulkBusy('activate');
    let activated = 0;
    let failed = 0;
    try {
      for (const order of selectedActivatable) {
        if (!order.payerEmail || !order.tier || !order.durationDays) {
          failed += 1;
          continue;
        }
        try {
          await setUserPlanByEmail(
            currentUser,
            order.payerEmail,
            order.tier,
            order.ownerUid ?? undefined,
            `Pix MP ${order.orderId}`,
            order.durationDays,
          );
          await markPixOrderActivated(currentUser, order.orderId).catch(() => {
            // Best-effort tracking update
          });
          activated += 1;
          const nowMs = Date.now();
          setOrders((prev) =>
            prev.map((item) =>
              item.orderId === order.orderId
                ? {
                    ...item,
                    activatedAtMs: nowMs,
                    activatedBy: actorEmail,
                  }
                : item,
            ),
          );
        } catch {
          failed += 1;
        }
      }
      if (activated > 0) {
        await onPlanActivated?.();
      }
      onToast(
        `Ativação em massa: ${activated} plano(s) ativado(s)` +
          (failed > 0 ? `, ${failed} falha(s)` : '') +
          '.',
      );
      setSelectedIds(new Set());
    } finally {
      setBulkBusy(null);
    }
  };

  const handleExportCsv = () => {
    const target = selectedOrders.length > 0 ? selectedOrders : filteredOrders;
    if (target.length === 0) return;
    const headers = [
      'orderId',
      'paymentId',
      'status',
      'statusDetail',
      'paid',
      'payerEmail',
      'ownerUid',
      'tier',
      'durationDays',
      'amountBrl',
      'currency',
      'createdAt',
      'expiresAt',
      'externalReference',
      'activatedAt',
      'activatedBy',
    ];
    const rows = target.map((o) =>
      [
        o.orderId,
        o.paymentId ?? '',
        o.status,
        o.statusDetail,
        o.paid ? 'yes' : 'no',
        o.payerEmail ?? '',
        o.ownerUid ?? '',
        o.tier ?? '',
        o.durationDays ?? '',
        o.amountBrl.toFixed(2),
        o.currency,
        o.createdAt ?? '',
        o.expiresAt ?? '',
        o.externalReference,
        o.activatedAtMs ? new Date(o.activatedAtMs).toISOString() : '',
        o.activatedBy ?? '',
      ]
        .map(csvEscape)
        .join(','),
    );
    const csvContent = `\uFEFF${[headers.join(','), ...rows].join('\n')}`;
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `tibia-huntlab-pix-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    onToast(`CSV exportado com ${target.length} pedido(s).`);
  };

  return (
    <div className="flex flex-col gap-6">
      <section className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <QrCode className="w-5 h-5 text-[var(--thl-accent)] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h2 className="font-display text-base md:text-lg font-semibold text-[var(--thl-text)]">
                Pedidos Pix (Mercado Pago · Ao vivo)
              </h2>
              <p className="text-xs text-[var(--thl-text-muted)] mt-0.5">
                Dados ao vivo do Mercado Pago cruzados com o e-mail verificado registrado no app. Suporta seleção e ações em massa e exportação CSV.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Período de consulta"
              value={days}
              onChange={(e) => setDays(Number(e.target.value) as 7 | 14 | 30)}
              className="min-h-[38px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs text-[var(--thl-text)] cursor-pointer"
            >
              <option value={7}>Últimos 7 dias</option>
              <option value={14}>Últimos 14 dias</option>
              <option value={30}>Últimos 30 dias</option>
            </select>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredOrders.length === 0}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-xs font-semibold text-[var(--thl-text)] cursor-pointer disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5 text-[var(--thl-accent)]" aria-hidden="true" />
              <span>Exportar CSV</span>
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadOrders(days)}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-xs font-semibold text-[var(--thl-text)] cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-[var(--thl-accent)] ${loading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Atualizar</span>
            </button>
          </div>
        </div>

        {/* Summary strip */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-3">
            <span className="text-[var(--thl-text-muted)]">Total</span>
            <p className="font-mono text-xl font-bold tabular-nums text-[var(--thl-text)] mt-0.5">
              {counts.total}
            </p>
          </div>
          <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-3">
            <span className="text-[var(--thl-text-muted)]">Aguardando</span>
            <p className="font-mono text-xl font-bold tabular-nums text-amber-300 mt-0.5">
              {counts.pending}
            </p>
          </div>
          <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-3">
            <span className="text-[var(--thl-text-muted)]">Pagos</span>
            <p className="font-mono text-xl font-bold tabular-nums text-emerald-300 mt-0.5">
              {counts.paid}
            </p>
            {counts.paidPending > 0 && (
              <span className="text-[11px] text-amber-300">
                {counts.paidPending} pendente(s) de ativação
              </span>
            )}
          </div>
          <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-3">
            <span className="text-[var(--thl-text-muted)]">Receita paga</span>
            <p className="font-mono text-xl font-bold tabular-nums text-[var(--thl-accent)] mt-0.5">
              {formatBrl(counts.totalPaidBrl)}
            </p>
          </div>
          <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-3">
            <span className="text-[var(--thl-text-muted)]">Cancelados / Expirados</span>
            <p className="font-mono text-xl font-bold tabular-nums text-[var(--thl-text-muted)] mt-0.5">
              {counts.closed}
            </p>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-[var(--thl-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              placeholder="Buscar por ID, pagamento, referência, UID ou e-mail..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full min-h-[38px] pl-9 pr-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
            />
          </div>
          <select
            aria-label="Filtrar status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as OrderStatusFilter)}
            className="min-h-[38px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs text-[var(--thl-text)] cursor-pointer"
          >
            <option value="all">Todos os status</option>
            <option value="pending">Aguardando pagamento</option>
            <option value="paid_pending_activation">Pagos (pendente ativação)</option>
            <option value="paid_activated">Pagos (ativados)</option>
            <option value="refunded">Reembolsados / Estornados</option>
            <option value="closed">Cancelados / Expirados</option>
          </select>
        </div>

        {/* Bulk Action Bar */}
        {!loading && filteredOrders.length > 0 && (
          <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] px-3.5 py-2.5 flex flex-col md:flex-row md:items-center justify-between gap-2.5 text-xs">
            <label className="inline-flex items-center gap-2 cursor-pointer select-none text-[var(--thl-text)]">
              <input
                type="checkbox"
                checked={allFilteredSelected}
                onChange={toggleSelectAllFiltered}
                className="w-4 h-4 accent-[var(--thl-accent)] cursor-pointer"
              />
              <span>
                {selectedOrders.length > 0
                  ? `${selectedOrders.length} selecionado(s)`
                  : `Selecionar todos (${filteredOrders.length})`}
              </span>
            </label>

            {selectedOrders.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={Boolean(bulkBusy)}
                  onClick={() => void handleBulkVerify()}
                  className="inline-flex items-center gap-1.5 min-h-[32px] px-2.5 rounded-lg bg-[var(--thl-card)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-[11px] font-medium text-[var(--thl-text)] cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-3 h-3 ${bulkBusy === 'verify' ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>Verificar ({selectedOrders.length})</span>
                </button>

                {confirmBulkAction === 'cancel' ? (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={Boolean(bulkBusy)}
                      onClick={() => void handleBulkCancel()}
                      className="min-h-[32px] px-2.5 rounded-lg bg-rose-500 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                    >
                      Confirmar cancelar ({selectedCancelable.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmBulkAction(null)}
                      className="min-h-[32px] px-2 rounded-lg border border-[var(--thl-border)] text-[11px] text-[var(--thl-text-muted)] cursor-pointer"
                    >
                      Voltar
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={Boolean(bulkBusy) || selectedCancelable.length === 0}
                    onClick={() => setConfirmBulkAction('cancel')}
                    className="inline-flex items-center gap-1.5 min-h-[32px] px-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 hover:border-rose-400 text-[11px] font-medium text-rose-300 cursor-pointer disabled:opacity-40"
                  >
                    <XCircle className="w-3 h-3" aria-hidden="true" />
                    <span>Cancelar pendentes ({selectedCancelable.length})</span>
                  </button>
                )}

                {confirmBulkAction === 'activate' ? (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={Boolean(bulkBusy)}
                      onClick={() => void handleBulkActivate()}
                      className="min-h-[32px] px-2.5 rounded-lg bg-emerald-500 text-zinc-950 text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                    >
                      Confirmar ativar ({selectedActivatable.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmBulkAction(null)}
                      className="min-h-[32px] px-2 rounded-lg border border-[var(--thl-border)] text-[11px] text-[var(--thl-text-muted)] cursor-pointer"
                    >
                      Voltar
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={Boolean(bulkBusy) || selectedActivatable.length === 0}
                    onClick={() => setConfirmBulkAction('activate')}
                    className="inline-flex items-center gap-1.5 min-h-[32px] px-2.5 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-[11px] font-semibold cursor-pointer disabled:opacity-40"
                  >
                    <Sparkles className="w-3 h-3" aria-hidden="true" />
                    <span>Ativar pagos ({selectedActivatable.length})</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {loadError && (
          <div className="rounded-lg bg-rose-500/10 border border-rose-500/40 px-3 py-2.5 text-xs text-rose-300">
            {loadError}
          </div>
        )}

        {loading ? (
          <div className="py-8 flex items-center justify-center gap-2 text-xs text-[var(--thl-text-muted)]">
            <Loader2 className="w-4 h-4 animate-spin text-[var(--thl-accent)]" aria-hidden="true" />
            <span>Consultando pedidos no Mercado Pago...</span>
          </div>
        ) : filteredOrders.length === 0 ? (
          <p className="text-xs text-[var(--thl-text-muted)] py-4">
            Nenhum pedido Pix encontrado para este filtro.
          </p>
        ) : (
          <div className="divide-y divide-[var(--thl-border)]">
            {filteredOrders.map((o) => {
              const tierText = o.tier ? o.tier.toUpperCase() : '—';
              const daysText = o.durationDays ? `${o.durationDays}d` : '';
              const isSelected = selectedIds.has(o.orderId);
              const isExpanded = expandedId === o.orderId;
              return (
                <div key={o.orderId} className="py-3.5 space-y-2.5 text-xs">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectOne(o.orderId)}
                        aria-label={`Selecionar pedido ${o.orderId}`}
                        className="w-4 h-4 mt-0.5 accent-[var(--thl-accent)] cursor-pointer shrink-0"
                      />
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-semibold text-[var(--thl-text)] break-all">
                            {o.orderId}
                          </span>
                          <span className="font-mono font-bold text-[var(--thl-accent)] tabular-nums">
                            {formatBrl(o.amountBrl)}
                          </span>
                          {o.tier && (
                            <span className="px-2 py-0.5 rounded bg-[var(--thl-accent-soft)] text-[var(--thl-accent)] font-semibold">
                              {tierText} {daysText}
                            </span>
                          )}
                          {o.paid ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-semibold">
                              <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                              <span>Pago</span>
                            </span>
                          ) : o.closed ? (
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-semibold ${
                              o.status.trim().toLowerCase() === 'refunded'
                                ? 'bg-rose-500/15 text-rose-300'
                                : 'bg-zinc-500/20 text-zinc-300'
                            }`}>
                              <XCircle className="w-3 h-3" aria-hidden="true" />
                              <span>
                                {o.status.trim().toLowerCase() === 'refunded'
                                  ? 'Reembolsado'
                                  : o.status.trim().toLowerCase() === 'charged_back'
                                    ? 'Estornado'
                                    : o.status}
                              </span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 font-semibold">
                              <Clock className="w-3 h-3" aria-hidden="true" />
                              <span>Aguardando</span>
                            </span>
                          )}
                          {o.paid && o.activatedAtMs && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 font-semibold">
                              <UserCheck className="w-3 h-3" aria-hidden="true" />
                              <span>Ativado</span>
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--thl-text-muted)]">
                          <span className="inline-flex items-center gap-1">
                            <Mail className="w-3 h-3 text-[var(--thl-accent)]" aria-hidden="true" />
                            {o.payerEmail ? (
                              <span className="font-mono text-[var(--thl-text)]">{o.payerEmail}</span>
                            ) : (
                              <span className="text-amber-300/90">
                                E-mail não disponível neste pedido (anterior ao registro)
                              </span>
                            )}
                          </span>
                          <span>Criado: {formatShortDateTime(o.createdAt, locale)}</span>
                          {o.statusDetail && (
                            <span className="font-mono opacity-80">({o.statusDetail})</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0 pl-7 lg:pl-0">
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : o.orderId)}
                        className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-[11px] font-medium text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] cursor-pointer"
                      >
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>Detalhes</span>
                      </button>

                      <button
                        type="button"
                        disabled={busyId === `check:${o.orderId}` || Boolean(bulkBusy)}
                        onClick={() =>
                          void handleRefreshOne(o.orderId).then(({ item, activated, alreadyActivated }) => {
                            if (!item) return;
                            if (activated) {
                              onToast(
                                `Pedido ${o.orderId} confirmado e plano ativado automaticamente pelo robô.`,
                              );
                            } else if (alreadyActivated) {
                              onToast(
                                `Pedido ${o.orderId} atualizado (plano já estava ativado).`,
                              );
                            } else {
                              onToast(
                                `Pedido ${o.orderId} atualizado (${item.paid ? 'Pago' : item.status.trim().toLowerCase() === 'refunded' ? 'Reembolsado' : item.closed ? 'Encerrado' : 'Aguardando'}).`,
                              );
                            }
                          })
                        }
                        className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-[11px] font-medium text-[var(--thl-text)] cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`w-3 h-3 ${busyId === `check:${o.orderId}` ? 'animate-spin' : ''}`}
                          aria-hidden="true"
                        />
                        <span>Verificar</span>
                      </button>

                      {!o.paid && !o.closed && (
                        confirmCancelId === o.orderId ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busyId === `cancel:${o.orderId}`}
                              onClick={() => void handleCancelOne(o.orderId)}
                              className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg bg-rose-500 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                            >
                              Confirmar
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmCancelId(null)}
                              className="min-h-[32px] px-2 rounded-lg border border-[var(--thl-border)] text-[11px] text-[var(--thl-text-muted)] cursor-pointer"
                            >
                              Voltar
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={busyId === `cancel:${o.orderId}` || Boolean(bulkBusy)}
                            onClick={() => setConfirmCancelId(o.orderId)}
                            className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 hover:border-rose-400 text-[11px] font-medium text-rose-300 cursor-pointer disabled:opacity-50"
                          >
                            <XCircle className="w-3 h-3" aria-hidden="true" />
                            <span>Cancelar</span>
                          </button>
                        )
                      )}

                      {o.paid && !o.activatedAtMs && o.tier && o.durationDays && (
                        <button
                          type="button"
                          onClick={() =>
                            onPrefillGrant({
                              email: o.payerEmail ?? '',
                              tier: o.tier!,
                              durationDays: o.durationDays!,
                              orderId: o.orderId,
                            })
                          }
                          className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-[11px] font-semibold cursor-pointer hover:opacity-90"
                        >
                          <Sparkles className="w-3 h-3" aria-hidden="true" />
                          <span>Ativar plano</span>
                        </button>
                      )}

                      {o.paid &&
                        !o.refundStatus &&
                        isWithinRefundWindow(
                          o.activatedAtMs ?? (o.createdAt ? Date.parse(o.createdAt) : null),
                          REFUND_MP_MAX_DAYS,
                          getNowMs(),
                        ) && (
                          <button
                            type="button"
                            disabled={refundBusy || Boolean(bulkBusy)}
                            onClick={() => {
                              setRefundModalError(null);
                              setRefundReason('');
                              setRefundTarget(o);
                            }}
                            className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 hover:border-rose-400 text-[11px] font-semibold text-rose-300 cursor-pointer disabled:opacity-50"
                          >
                            <RotateCcw className="w-3 h-3" aria-hidden="true" />
                            <span>Reembolsar</span>
                          </button>
                        )}
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="ml-7 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-[11px]">
                      <div>
                        <span className="text-[var(--thl-text-muted)] block">ID do Pedido (MP)</span>
                        <button
                          type="button"
                          onClick={() => void copyText(o.orderId, `id:${o.orderId}`)}
                          className="inline-flex items-center gap-1 font-mono text-[var(--thl-text)] hover:text-[var(--thl-accent)] cursor-pointer mt-0.5 break-all text-left"
                        >
                          <span>{o.orderId}</span>
                          {copiedKey === `id:${o.orderId}` ? (
                            <Check className="w-3 h-3 text-emerald-300 shrink-0" aria-hidden="true" />
                          ) : (
                            <Copy className="w-3 h-3 shrink-0" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                      <div>
                        <span className="text-[var(--thl-text-muted)] block">E-mail do comprador</span>
                        {o.payerEmail ? (
                          <button
                            type="button"
                            onClick={() => void copyText(o.payerEmail!, `mail:${o.orderId}`)}
                            className="inline-flex items-center gap-1 font-mono text-[var(--thl-text)] hover:text-[var(--thl-accent)] cursor-pointer mt-0.5 break-all text-left"
                          >
                            <span>{o.payerEmail}</span>
                            {copiedKey === `mail:${o.orderId}` ? (
                              <Check className="w-3 h-3 text-emerald-300 shrink-0" aria-hidden="true" />
                            ) : (
                              <Copy className="w-3 h-3 shrink-0" aria-hidden="true" />
                            )}
                          </button>
                        ) : (
                          <span className="text-[var(--thl-text-muted)] mt-0.5 block">—</span>
                        )}
                      </div>
                      <div>
                        <span className="text-[var(--thl-text-muted)] block">UID da conta</span>
                        <span className="font-mono text-[var(--thl-text)] mt-0.5 block break-all">
                          {o.ownerUid ?? '—'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[var(--thl-text-muted)] block">ID do Pagamento</span>
                        <span className="font-mono text-[var(--thl-text)] mt-0.5 block break-all">
                          {o.paymentId ?? '—'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[var(--thl-text-muted)] block">Referência externa</span>
                        <span className="font-mono text-[var(--thl-text)] mt-0.5 block break-all">
                          {o.externalReference || '—'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[var(--thl-text-muted)] block">Expiração</span>
                        <span className="font-mono text-[var(--thl-text)] mt-0.5 block">
                          {formatShortDateTime(o.expiresAt, locale)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[var(--thl-text-muted)] block">Meio / Descrição</span>
                        <span className="text-[var(--thl-text)] mt-0.5 block">
                          {(o.paymentMethodId ?? 'pix').toUpperCase()}
                          {o.description ? ` · ${o.description}` : ''}
                        </span>
                      </div>
                      <div>
                        <span className="text-[var(--thl-text-muted)] block">Ativação do plano</span>
                        <span className="text-[var(--thl-text)] mt-0.5 block">
                          {o.activatedAtMs
                            ? `Ativado em ${formatShortDateTime(new Date(o.activatedAtMs).toISOString(), locale)}${o.activatedBy ? ` por ${o.activatedBy}` : ''}`
                            : o.paid
                              ? 'Aguardando ativação'
                              : '—'}
                        </span>
                      </div>
                      {(o.refundedAtMs || o.refundId || o.refundStatus) && (
                        <div>
                          <span className="text-[var(--thl-text-muted)] block">Reembolso</span>
                          <span className="text-rose-200 mt-0.5 block">
                            {o.refundStatus ?? 'refunded'}
                            {o.refundId ? ` · Protocolo: ${o.refundId}` : ''}
                            {o.refundedBy ? ` · por ${o.refundedBy}` : ''}
                            {o.refundReason ? ` · "${o.refundReason}"` : ''}
                          </span>
                        </div>
                      )}
                      {o.ticketUrl && (
                        <div>
                          <span className="text-[var(--thl-text-muted)] block">Comprovante MP</span>
                          <a
                            href={o.ticketUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[var(--thl-accent)] hover:underline mt-0.5"
                          >
                            <span>Abrir ticket no Mercado Pago</span>
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          </a>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Second Confirmation Popup Modal for Admin Manual Refund */}
      {refundTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-refund-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !refundBusy) {
              setRefundTarget(null);
              setRefundModalError(null);
            }
          }}
        >
          <div className="w-full max-w-md rounded-xl bg-[var(--thl-card)] border border-rose-500/40 p-5 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-[var(--thl-border)] pb-3">
              <div className="flex items-center gap-2 min-w-0">
                <RotateCcw className="w-5 h-5 text-rose-400 shrink-0" aria-hidden="true" />
                <h3
                  id="admin-refund-modal-title"
                  className="font-display text-base font-bold text-[var(--thl-text)]"
                >
                  Confirmar reembolso Pix (Admin)
                </h3>
              </div>
              <button
                type="button"
                disabled={refundBusy}
                onClick={() => {
                  setRefundTarget(null);
                  setRefundModalError(null);
                }}
                aria-label="Fechar"
                className="w-8 h-8 rounded-lg border border-[var(--thl-border)] flex items-center justify-center text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-2.5 text-xs text-[var(--thl-text-muted)] leading-relaxed">
              <p className="text-[var(--thl-text)]">
                Esta ação fará o <strong className="font-semibold text-rose-300">reembolso integral</strong> de{' '}
                <strong className="font-mono font-bold text-[var(--thl-accent)]">
                  {formatBrl(refundTarget.amountBrl)}
                </strong>{' '}
                no Mercado Pago (devolução via Pix à conta de origem).
              </p>
              <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-3 space-y-1 text-[11px] font-mono">
                <div className="text-[var(--thl-text)] break-all">Pedido: {refundTarget.orderId}</div>
                {refundTarget.paymentId && <div>Pagamento: {refundTarget.paymentId}</div>}
                <div>Pagador: {refundTarget.payerEmail ?? '—'}</div>
                <div>
                  Plano: {refundTarget.tier ? refundTarget.tier.toUpperCase() : '—'}{' '}
                  {refundTarget.durationDays ? `${refundTarget.durationDays}d` : ''}
                </div>
              </div>
              <p>
                Apenas os <strong className="text-[var(--thl-text)]">{refundTarget.durationDays ?? 30} dias</strong> deste pedido serão subtraídos da assinatura do usuário (voltando ao Gratuito se não restar saldo). Esta ação é irreversível no Mercado Pago.
              </p>
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="admin-refund-reason"
                className="text-xs font-medium text-[var(--thl-text)]"
              >
                Motivo do reembolso (opcional)
              </label>
              <input
                id="admin-refund-reason"
                type="text"
                maxLength={200}
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                placeholder="Ex.: solicitação de suporte, pagamento duplicado..."
                className="w-full min-h-[38px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
              />
            </div>

            {refundModalError && (
              <p className="text-xs text-rose-400">{refundModalError}</p>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[var(--thl-border)]">
              <button
                type="button"
                disabled={refundBusy}
                onClick={() => {
                  setRefundTarget(null);
                  setRefundModalError(null);
                }}
                className="min-h-[38px] px-4 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs font-medium text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={refundBusy}
                onClick={() => void handleConfirmAdminRefund()}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-4 rounded-lg bg-rose-500 text-white text-xs font-semibold hover:bg-rose-600 transition-colors cursor-pointer disabled:opacity-60"
              >
                {refundBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                <span>{refundBusy ? 'Processando reembolso...' : 'Confirmar reembolso integral'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
