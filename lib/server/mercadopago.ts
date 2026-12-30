import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import {
  type BillingDurationDays,
  type BillingTier,
  getBillingOffer,
} from '@/lib/billing';

export const DEFAULT_MP_API_BASE_URL = 'https://api.mercadopago.com';
const ORDER_ID_REGEX = /^[A-Za-z0-9_-]{4,80}$/;

export class MercadoPagoApiError extends Error {
  status: number;
  codes: string[];
  constructor(message: string, status: number, codes: string[] = []) {
    super(message);
    this.name = 'MercadoPagoApiError';
    this.status = status;
    this.codes = codes;
  }
}

async function readMercadoPagoError(res: Response, fallbackPrefix: string): Promise<MercadoPagoApiError> {
  let codes: string[] = [];
  let detail = '';
  try {
    const json = (await res.json()) as Record<string, unknown>;
    if (Array.isArray(json.errors)) {
      const items = json.errors as Array<Record<string, unknown>>;
      codes = items
        .map((e) => (typeof e.code === 'string' ? e.code.slice(0, 64) : ''))
        .filter(Boolean)
        .slice(0, 5);
      const msgs = items
        .map((e) => (typeof e.message === 'string' ? e.message.slice(0, 140) : ''))
        .filter(Boolean)
        .slice(0, 3);
      if (msgs.length > 0) detail = msgs.join(' | ');
    }
    if (!detail && typeof json.message === 'string') {
      detail = json.message.slice(0, 180);
    }
  } catch {
    // Response body is not JSON
  }
  const suffix = detail ? `: ${detail}` : '';
  return new MercadoPagoApiError(
    `${fallbackPrefix} (${res.status})${suffix}`,
    res.status,
    codes,
  );
}

export interface NormalizedPixOrder {
  orderId: string;
  externalReference: string;
  status: string;
  statusDetail: string;
  paid: boolean;
  closed: boolean;
  cancelable: boolean;
  amountBrl: number;
  amountFormatted: string;
  currency: string;
  qrCode: string | null;
  qrCodeBase64: string | null;
  ticketUrl: string | null;
  expiresAt: string | null;
  createdAt: string | null;
  payerEmail: string | null;
  description: string | null;
  paymentId: string | null;
  paymentMethodId: string | null;
  inferredTier: BillingTier | null;
  inferredDurationDays: BillingDurationDays | null;
  inferredUserId: string | null;
}

export type CancelOrderOutcome = 'cancelled' | 'already_paid' | 'already_closed';

export interface CancelPixOrderResult {
  outcome: CancelOrderOutcome;
  order: NormalizedPixOrder;
}

export type RefundOrderOutcome = 'refunded' | 'processing' | 'already_refunded' | 'not_paid';

export type PixRefundStatus = 'refunded' | 'processing' | 'charged_back' | 'failed';

export interface RefundPixOrderResult {
  outcome: RefundOrderOutcome;
  refundId: string | null;
  refundStatus: PixRefundStatus;
  order: NormalizedPixOrder;
}

export function isMercadoPagoOrderClosed(status: string): boolean {
  const norm = status.trim().toLowerCase();
  return (
    norm === 'canceled' ||
    norm === 'cancelled' ||
    norm === 'expired' ||
    norm === 'failed' ||
    norm === 'refunded' ||
    norm === 'charged_back'
  );
}

export function isMercadoPagoOrderCancelable(status: string): boolean {
  const norm = status.trim().toLowerCase();
  return (
    norm === 'created' ||
    norm === 'action_required' ||
    norm === 'pending' ||
    norm === 'waiting_transfer'
  );
}

export function parseExternalReferenceMeta(externalRef: string): {
  tier: BillingTier | null;
  durationDays: BillingDurationDays | null;
  userId: string | null;
} {
  const withUidMatch = externalRef.match(
    /^thl_(pro|elite)_(30|90|365)d_([A-Za-z0-9]{20,40})_[A-Za-z0-9-]{4,16}$/i,
  );
  if (withUidMatch) {
    const tier = withUidMatch[1].toLowerCase() === 'elite' ? 'elite' : 'pro';
    const daysNum = Number(withUidMatch[2]);
    const durationDays: BillingDurationDays | null =
      daysNum === 30 || daysNum === 90 || daysNum === 365 ? daysNum : null;
    return { tier, durationDays, userId: withUidMatch[3] };
  }

  const legacyMatch = externalRef.match(/^thl_(pro|elite)_(30|90|365)d_/i);
  if (!legacyMatch) return { tier: null, durationDays: null, userId: null };
  const tier = legacyMatch[1].toLowerCase() === 'elite' ? 'elite' : 'pro';
  const daysNum = Number(legacyMatch[2]);
  const durationDays: BillingDurationDays | null =
    daysNum === 30 || daysNum === 90 || daysNum === 365 ? daysNum : null;
  return { tier, durationDays, userId: null };
}

export function isMercadoPagoConfigured(): boolean {
  const token = process.env.MP_ACCESS_TOKEN?.trim() ?? '';
  return token.length > 0;
}

export function isMercadoPagoWebhookConfigured(): boolean {
  const secret = process.env.MP_WEBHOOK_SECRET?.trim() ?? '';
  return secret.length > 0;
}

export function isValidMercadoPagoOrderId(id: string): boolean {
  return ORDER_ID_REGEX.test(id);
}

/**
 * Resolves and validates the Mercado Pago API base URL against an explicit HTTPS allowlist.
 */
export function getMercadoPagoBaseUrl(): string {
  const raw = process.env.MP_API_BASE_URL?.trim() || DEFAULT_MP_API_BASE_URL;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error('Invalid MP_API_BASE_URL.');
  }
  const hostname = parsed.hostname.toLowerCase();
  const isAllowedHost =
    hostname === 'api.mercadopago.com' || hostname.endsWith('.mercadopago.com');
  if (parsed.protocol !== 'https:' || !isAllowedHost) {
    throw new Error('MP_API_BASE_URL must use HTTPS on a mercadopago.com domain.');
  }
  return parsed.origin;
}

function getAccessToken(): string {
  const token = process.env.MP_ACCESS_TOKEN?.trim() ?? '';
  if (!token) {
    throw new Error('MP_ACCESS_TOKEN is not configured.');
  }
  return token;
}

export function isMercadoPagoOrderPaid(status: string, statusDetail: string): boolean {
  const normStatus = status.trim().toLowerCase();
  const normDetail = statusDetail.trim().toLowerCase();
  return (
    normStatus === 'processed' ||
    normStatus === 'approved' ||
    normStatus === 'paid' ||
    normDetail === 'accredited'
  );
}

function readPaymentFromOrder(data: Record<string, unknown>): Record<string, unknown> {
  const transactions = data.transactions as Record<string, unknown> | undefined;
  const payments = Array.isArray(transactions?.payments)
    ? (transactions.payments as Array<Record<string, unknown>>)
    : [];
  return payments[0] ?? {};
}

export function normalizeMercadoPagoOrder(
  raw: Record<string, unknown>,
  fallbackExternalRef = '',
): NormalizedPixOrder {
  const payment = readPaymentFromOrder(raw);
  const paymentMethod = (payment.payment_method ?? {}) as Record<string, unknown>;
  const poi = (raw.point_of_interaction ?? payment.point_of_interaction ?? {}) as Record<
    string,
    unknown
  >;
  const poiTxData = (poi.transaction_data ?? {}) as Record<string, unknown>;

  const orderId = String(raw.id ?? '');
  const externalReference = String(raw.external_reference ?? fallbackExternalRef ?? '');
  const rawStatus = String(raw.status ?? '').trim().toLowerCase();
  const paymentStatus = String(payment.status ?? '').trim().toLowerCase();
  const isRefundedOrChargedBack =
    rawStatus === 'refunded' ||
    paymentStatus === 'refunded' ||
    rawStatus === 'charged_back' ||
    paymentStatus === 'charged_back';
  const status = isRefundedOrChargedBack
    ? rawStatus === 'refunded' || paymentStatus === 'refunded'
      ? 'refunded'
      : 'charged_back'
    : String(payment.status ?? raw.status ?? 'pending');
  const statusDetail = String(payment.status_detail ?? raw.status_detail ?? '');
  const totalAmountStr = String(raw.total_amount ?? payment.amount ?? '0');
  const parsedAmount = Number.parseFloat(totalAmountStr);
  const amountBrl = Number.isFinite(parsedAmount) ? parsedAmount : 0;

  const qrCodeRaw = paymentMethod.qr_code ?? poiTxData.qr_code ?? null;
  const qrCodeBase64Raw =
    paymentMethod.qr_code_base64 ?? poiTxData.qr_code_base64 ?? null;
  const ticketUrlRaw = paymentMethod.ticket_url ?? poiTxData.ticket_url ?? null;
  const expiresAtRaw =
    payment.date_of_expiration ??
    raw.expiration_time ??
    paymentMethod.expiration_date ??
    null;
  const createdAtRaw = raw.created_date ?? raw.date_created ?? payment.created_date ?? null;
  const payerObj = (raw.payer ?? payment.payer ?? {}) as Record<string, unknown>;
  const payerEmailRaw = payerObj.email ?? raw.user_email ?? null;
  const descriptionRaw = raw.description ?? null;
  const paymentIdRaw = payment.id ?? null;
  const paymentMethodIdRaw = paymentMethod.id ?? null;
  const closed = isMercadoPagoOrderClosed(status);
  const paid = !closed && !isRefundedOrChargedBack && isMercadoPagoOrderPaid(status, statusDetail);
  const cancelable = !paid && !closed && isMercadoPagoOrderCancelable(status);
  const refMeta = parseExternalReferenceMeta(externalReference);

  return {
    orderId,
    externalReference,
    status,
    statusDetail,
    paid,
    closed,
    cancelable,
    amountBrl,
    amountFormatted: amountBrl.toFixed(2),
    currency: String(raw.currency ?? raw.currency_id ?? 'BRL'),
    qrCode: typeof qrCodeRaw === 'string' && qrCodeRaw.length > 0 ? qrCodeRaw : null,
    qrCodeBase64:
      typeof qrCodeBase64Raw === 'string' && qrCodeBase64Raw.length > 0
        ? qrCodeBase64Raw
        : null,
    ticketUrl:
      typeof ticketUrlRaw === 'string' && ticketUrlRaw.startsWith('https://')
        ? ticketUrlRaw
        : null,
    expiresAt: typeof expiresAtRaw === 'string' && expiresAtRaw.length > 0 ? expiresAtRaw : null,
    createdAt: typeof createdAtRaw === 'string' && createdAtRaw.length > 0 ? createdAtRaw : null,
    payerEmail:
      typeof payerEmailRaw === 'string' && payerEmailRaw.includes('@')
        ? payerEmailRaw.trim().toLowerCase()
        : null,
    description:
      typeof descriptionRaw === 'string' && descriptionRaw.length > 0
        ? descriptionRaw.slice(0, 120)
        : null,
    paymentId:
      typeof paymentIdRaw === 'string' || typeof paymentIdRaw === 'number'
        ? String(paymentIdRaw).slice(0, 80)
        : null,
    paymentMethodId:
      typeof paymentMethodIdRaw === 'string' && paymentMethodIdRaw.length > 0
        ? paymentMethodIdRaw.slice(0, 40)
        : null,
    inferredTier: refMeta.tier,
    inferredDurationDays: refMeta.durationDays,
    inferredUserId: refMeta.userId,
  };
}

export interface CreatePixOrderInput {
  tier: BillingTier;
  durationDays: BillingDurationDays;
  payerEmail: string;
  userId?: string;
}

export async function createMercadoPagoPixOrder(
  input: CreatePixOrderInput,
): Promise<NormalizedPixOrder> {
  const offer = getBillingOffer(input.tier, input.durationDays);
  const baseUrl = getMercadoPagoBaseUrl();
  const accessToken = getAccessToken();
  const cleanUid =
    input.userId && /^[A-Za-z0-9]{20,40}$/.test(input.userId.trim())
      ? input.userId.trim()
      : '';
  const shortNonce = randomUUID().replace(/-/g, '').slice(0, 8);
  const externalReference = cleanUid
    ? `thl_${input.tier}_${input.durationDays}d_${cleanUid}_${shortNonce}`
    : `thl_${input.tier}_${input.durationDays}d_${randomUUID().slice(0, 12)}`;
  const idempotencyKey = randomUUID();

  const body: Record<string, unknown> = {
    type: 'online',
    processing_mode: 'automatic',
    total_amount: offer.amountFormattedApi,
    external_reference: externalReference,
    description: `Tibia HuntLab ${input.tier.toUpperCase()} (${input.durationDays} dias)`,
    payer: {
      email: input.payerEmail,
    },
    transactions: {
      payments: [
        {
          amount: offer.amountFormattedApi,
          payment_method: {
            id: 'pix',
            type: 'bank_transfer',
          },
          expiration_time: 'PT30M',
        },
      ],
    },
  };

  const res = await fetch(`${baseUrl}/v1/orders`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      'X-Idempotency-Key': idempotencyKey,
    },
    body: JSON.stringify(body),
    cache: 'no-store',
  });

  if (!res.ok) {
    throw await readMercadoPagoError(res, 'Mercado Pago Orders API failed');
  }

  const payload = (await res.json()) as Record<string, unknown>;
  return normalizeMercadoPagoOrder(payload, externalReference);
}

export async function fetchMercadoPagoOrder(orderId: string): Promise<NormalizedPixOrder> {
  if (!isValidMercadoPagoOrderId(orderId)) {
    throw new Error('Invalid Mercado Pago order ID.');
  }
  const baseUrl = getMercadoPagoBaseUrl();
  const accessToken = getAccessToken();

  const res = await fetch(`${baseUrl}/v1/orders/${encodeURIComponent(orderId)}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    cache: 'no-store',
  });

  if (!res.ok) {
    throw await readMercadoPagoError(res, 'Mercado Pago Order lookup failed');
  }

  const payload = (await res.json()) as Record<string, unknown>;
  return normalizeMercadoPagoOrder(payload);
}

/**
 * Cancels an unpaid Mercado Pago order after checking its live status first
 * to avoid racing against a payment that was just approved.
 */
export async function cancelMercadoPagoOrder(
  orderId: string,
): Promise<CancelPixOrderResult> {
  if (!isValidMercadoPagoOrderId(orderId)) {
    throw new Error('Invalid Mercado Pago order ID.');
  }

  const current = await fetchMercadoPagoOrder(orderId);
  if (current.paid) {
    return { outcome: 'already_paid', order: current };
  }
  if (current.closed) {
    return { outcome: 'already_closed', order: current };
  }

  const baseUrl = getMercadoPagoBaseUrl();
  const accessToken = getAccessToken();
  const res = await fetch(
    `${baseUrl}/v1/orders/${encodeURIComponent(orderId)}/cancel`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        'X-Idempotency-Key': randomUUID(),
      },
      cache: 'no-store',
    },
  );

  if (!res.ok) {
    // Re-check live state in case the order changed status concurrently.
    const latest = await fetchMercadoPagoOrder(orderId).catch(() => null);
    if (latest?.paid) return { outcome: 'already_paid', order: latest };
    if (latest?.closed) return { outcome: 'already_closed', order: latest };
    throw await readMercadoPagoError(res, 'Mercado Pago Order cancel failed');
  }

  const payload = (await res.json()) as Record<string, unknown>;
  const cancelledOrder = normalizeMercadoPagoOrder(payload);
  return {
    outcome: cancelledOrder.paid ? 'already_paid' : 'cancelled',
    order: cancelledOrder,
  };
}

function readRefundFromPayload(payload: Record<string, unknown>): {
  refundId: string | null;
  status: string;
} {
  const tx = (payload.transactions ?? {}) as Record<string, unknown>;
  const txRefunds = Array.isArray(tx.refunds)
    ? (tx.refunds as Array<Record<string, unknown>>)
    : [];
  const topRefunds = Array.isArray(payload.refunds)
    ? (payload.refunds as Array<Record<string, unknown>>)
    : [];
  const first = txRefunds[0] ?? topRefunds[0] ?? null;
  const rawId = first?.id ?? payload.refund_id ?? null;
  const refundId =
    typeof rawId === 'string' || typeof rawId === 'number'
      ? String(rawId).trim().slice(0, 80) || null
      : null;
  const rawStatus = String(first?.status ?? payload.status ?? '').trim().toLowerCase();
  return { refundId, status: rawStatus };
}

/**
 * Issues a full refund for a paid Mercado Pago order via POST /v1/orders/{id}/refund
 * using a deterministic idempotency key to prevent duplicate refunds on retry/double-click.
 */
export async function refundMercadoPagoOrder(
  orderId: string,
  options?: { idempotencyKey?: string },
): Promise<RefundPixOrderResult> {
  if (!isValidMercadoPagoOrderId(orderId)) {
    throw new Error('Invalid Mercado Pago order ID.');
  }

  const current = await fetchMercadoPagoOrder(orderId);
  const currentStatus = current.status.trim().toLowerCase();
  if (currentStatus === 'refunded' || currentStatus === 'charged_back') {
    return {
      outcome: 'already_refunded',
      refundId: null,
      refundStatus: currentStatus === 'charged_back' ? 'charged_back' : 'refunded',
      order: current,
    };
  }
  if (!current.paid) {
    return {
      outcome: 'not_paid',
      refundId: null,
      refundStatus: 'failed',
      order: current,
    };
  }

  const baseUrl = getMercadoPagoBaseUrl();
  const accessToken = getAccessToken();
  const idempotencyKey = (options?.idempotencyKey?.trim() || `thl-refund-v2-${orderId}`).slice(0, 64);

  // Full refunds on Mercado Pago Orders API expect an empty request body (omit transactions / {}).
  const res = await fetch(
    `${baseUrl}/v1/orders/${encodeURIComponent(orderId)}/refund`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'X-Idempotency-Key': idempotencyKey,
      },
      cache: 'no-store',
    },
  );

  if (!res.ok) {
    const latest = await fetchMercadoPagoOrder(orderId).catch(() => null);
    const latestStatus = latest?.status.trim().toLowerCase() ?? '';
    if (latest && (latestStatus === 'refunded' || latestStatus === 'charged_back')) {
      return {
        outcome: 'already_refunded',
        refundId: null,
        refundStatus: latestStatus === 'charged_back' ? 'charged_back' : 'refunded',
        order: latest,
      };
    }
    throw await readMercadoPagoError(res, 'Mercado Pago Order refund failed');
  }

  const payload = (await res.json()) as Record<string, unknown>;
  const { refundId, status: refundRespStatus } = readRefundFromPayload(payload);
  const normalized = normalizeMercadoPagoOrder(payload);
  const isProcessing =
    refundRespStatus === 'in_process' ||
    refundRespStatus === 'processing' ||
    refundRespStatus === 'pending' ||
    normalized.status.trim().toLowerCase() === 'in_process';

  const finalOrder: NormalizedPixOrder = isProcessing
    ? {
        ...normalized,
        orderId: normalized.orderId || orderId,
        externalReference: normalized.externalReference || current.externalReference,
        amountBrl: normalized.amountBrl > 0 ? normalized.amountBrl : current.amountBrl,
        amountFormatted:
          normalized.amountBrl > 0 ? normalized.amountFormatted : current.amountFormatted,
        inferredTier: normalized.inferredTier ?? current.inferredTier,
        inferredDurationDays:
          normalized.inferredDurationDays ?? current.inferredDurationDays,
        inferredUserId: normalized.inferredUserId ?? current.inferredUserId,
        payerEmail: normalized.payerEmail ?? current.payerEmail,
      }
    : {
        ...current,
        ...normalized,
        orderId: normalized.orderId || orderId,
        externalReference: normalized.externalReference || current.externalReference,
        amountBrl: normalized.amountBrl > 0 ? normalized.amountBrl : current.amountBrl,
        amountFormatted:
          normalized.amountBrl > 0 ? normalized.amountFormatted : current.amountFormatted,
        inferredTier: normalized.inferredTier ?? current.inferredTier,
        inferredDurationDays:
          normalized.inferredDurationDays ?? current.inferredDurationDays,
        inferredUserId: normalized.inferredUserId ?? current.inferredUserId,
        payerEmail: normalized.payerEmail ?? current.payerEmail,
        status: 'refunded',
        paid: false,
        closed: true,
        cancelable: false,
      };

  return {
    outcome: isProcessing ? 'processing' : 'refunded',
    refundId,
    refundStatus: isProcessing ? 'processing' : 'refunded',
    order: finalOrder,
  };
}

export interface ListOrdersOptions {
  days?: number;
  limit?: number;
}

export async function listMercadoPagoOrders(
  options: ListOrdersOptions = {},
): Promise<NormalizedPixOrder[]> {
  const days = Math.min(30, Math.max(1, Math.floor(options.days ?? 30)));
  const limitCount = Math.min(50, Math.max(1, Math.floor(options.limit ?? 50)));
  const endDate = new Date();
  // Keep a small buffer below 30 full days to satisfy Mercado Pago's strict 720h ceiling.
  const beginDate = new Date(endDate.getTime() - (days * 24 - 1) * 60 * 60 * 1000);

  const params = new URLSearchParams({
    begin_date: beginDate.toISOString(),
    end_date: endDate.toISOString(),
    limit: String(limitCount),
  });

  const baseUrl = getMercadoPagoBaseUrl();
  const accessToken = getAccessToken();

  const res = await fetch(`${baseUrl}/v1/orders?${params.toString()}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    cache: 'no-store',
  });

  if (!res.ok) {
    throw await readMercadoPagoError(res, 'Mercado Pago Orders list failed');
  }

  const payload = (await res.json()) as Record<string, unknown>;
  const rawList = Array.isArray(payload.data)
    ? (payload.data as Array<Record<string, unknown>>)
    : Array.isArray(payload.results)
      ? (payload.results as Array<Record<string, unknown>>)
      : Array.isArray(payload.orders)
        ? (payload.orders as Array<Record<string, unknown>>)
        : [];

  const sorted = rawList
    .map((item) => normalizeMercadoPagoOrder(item))
    .filter((o) => Boolean(o.orderId))
    .sort((a, b) => {
      const aTime = a.createdAt ? Date.parse(a.createdAt) : 0;
      const bTime = b.createdAt ? Date.parse(b.createdAt) : 0;
      return bTime - aTime;
    });

  // Mercado Pago's list summary often omits payer email, expiration, or payment details.
  // Enrich up to 15 most recent incomplete orders in bounded batches.
  const toEnrich = sorted
    .filter((o) => !o.payerEmail || !o.expiresAt || !o.paymentId)
    .slice(0, 15);
  const enrichedById = new Map<string, NormalizedPixOrder>();
  for (let i = 0; i < toEnrich.length; i += 4) {
    const batch = toEnrich.slice(i, i + 4);
    const settled = await Promise.allSettled(
      batch.map((o) => fetchMercadoPagoOrder(o.orderId)),
    );
    for (const result of settled) {
      if (result.status === 'fulfilled' && result.value.orderId) {
        enrichedById.set(result.value.orderId, result.value);
      }
    }
  }

  return sorted.map((order) => {
    const full = enrichedById.get(order.orderId);
    if (!full) return order;
    return {
      ...order,
      status: full.status || order.status,
      statusDetail: full.statusDetail || order.statusDetail,
      paid: full.paid,
      closed: full.closed,
      cancelable: full.cancelable,
      payerEmail: full.payerEmail ?? order.payerEmail,
      expiresAt: full.expiresAt ?? order.expiresAt,
      ticketUrl: full.ticketUrl ?? order.ticketUrl,
      description: full.description ?? order.description,
      paymentId: full.paymentId ?? order.paymentId,
      paymentMethodId: full.paymentMethodId ?? order.paymentMethodId,
    };
  });
}

export interface VerifyWebhookSignatureInput {
  xSignature: string | null;
  xRequestId: string | null;
  dataId: string;
  secret?: string;
}

/**
 * Verifies Mercado Pago's `x-signature` header using HMAC-SHA256 and constant-time comparison.
 */
export function verifyMercadoPagoWebhookSignature(
  input: VerifyWebhookSignatureInput,
): boolean {
  const secret = (input.secret ?? process.env.MP_WEBHOOK_SECRET ?? '').trim();
  if (!secret || !input.xSignature || !input.dataId) return false;

  const parts = input.xSignature.split(',');
  let ts = '';
  let v1 = '';
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key === 'ts') ts = val;
    if (key === 'v1') v1 = val.toLowerCase();
  }

  if (!ts || !v1 || !/^[0-9a-f]{64}$/.test(v1)) {
    return false;
  }

  const normalizedDataId = input.dataId.trim().toLowerCase();
  const manifestParts = [`id:${normalizedDataId}`];
  if (input.xRequestId && input.xRequestId.trim().length > 0) {
    manifestParts.push(`request-id:${input.xRequestId.trim()}`);
  }
  manifestParts.push(`ts:${ts}`);
  const manifest = `${manifestParts.join(';')};`;

  const expectedHex = createHmac('sha256', secret).update(manifest).digest('hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const receivedBuf = Buffer.from(v1, 'hex');
  if (expectedBuf.length !== receivedBuf.length) {
    return false;
  }
  return timingSafeEqual(expectedBuf, receivedBuf);
}
