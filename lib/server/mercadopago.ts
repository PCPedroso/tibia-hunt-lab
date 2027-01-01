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
  xRequestId?: string;
  constructor(
    message: string,
    status: number,
    codes: string[] = [],
    xRequestId?: string,
  ) {
    super(message);
    this.name = 'MercadoPagoApiError';
    this.status = status;
    this.codes = codes;
    if (xRequestId) this.xRequestId = xRequestId;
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
  const rawReqId = res.headers.get('x-request-id')?.trim() ?? '';
  const xRequestId = rawReqId ? rawReqId.slice(0, 128) : undefined;
  const suffix = detail ? `: ${detail}` : '';
  return new MercadoPagoApiError(
    `${fallbackPrefix} (${res.status})${suffix}`,
    res.status,
    codes,
    xRequestId,
  );
}

export interface NormalizedPixOrder {
  orderId: string;
  externalReference: string;
  status: string;
  statusDetail: string;
  orderStatus?: string;
  orderStatusDetail?: string;
  paymentStatus?: string;
  paymentStatusDetail?: string;
  refundsSummary?: Array<{
    id: string;
    status: string;
    statusDetail: string;
    amount: string;
  }>;
  paid: boolean;
  refunded: boolean;
  refundedAmount: number;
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
  paymentTypeId?: string | null;
  installments?: number | null;
  inferredTier: BillingTier | null;
  inferredDurationDays: BillingDurationDays | null;
  inferredUserId: string | null;
}

export type CancelOrderOutcome = 'cancelled' | 'already_paid' | 'already_closed';

export interface CancelPixOrderResult {
  outcome: CancelOrderOutcome;
  order: NormalizedPixOrder;
}

export type RefundOrderOutcome = 'refunded' | 'already_refunded' | 'not_paid';

export interface RefundPixOrderResult {
  outcome: RefundOrderOutcome;
  order: NormalizedPixOrder;
}

export function isMercadoPagoOrderClosed(status: string): boolean {
  const norm = status.trim().toLowerCase();
  return (
    norm === 'canceled' ||
    norm === 'cancelled' ||
    norm === 'expired' ||
    norm === 'failed' ||
    norm === 'rejected' ||
    norm === 'refunded'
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

function readRefundedAmount(
  data: Record<string, unknown>,
  payment: Record<string, unknown>,
): number {
  const fromPayment = Number.parseFloat(String(payment.refunded_amount ?? ''));
  if (Number.isFinite(fromPayment) && fromPayment > 0) return fromPayment;

  const transactions = data.transactions as Record<string, unknown> | undefined;
  const refunds = Array.isArray(transactions?.refunds)
    ? (transactions.refunds as Array<Record<string, unknown>>)
    : [];
  let sum = 0;
  for (const r of refunds) {
    const rStatus = String(r.status ?? '').trim().toLowerCase();
    if (rStatus === 'rejected' || rStatus === 'cancelled' || rStatus === 'canceled') {
      continue;
    }
    const amt = Number.parseFloat(String(r.amount ?? '0'));
    if (Number.isFinite(amt) && amt > 0) sum += amt;
  }
  return Math.round(sum * 100) / 100;
}

export function isMercadoPagoOrderRefunded(
  orderStatus: string,
  paymentStatus: string,
  statusDetail: string,
  refundedAmount: number,
  totalAmount: number,
): boolean {
  const normOrder = orderStatus.trim().toLowerCase();
  const normPayment = paymentStatus.trim().toLowerCase();
  const normDetail = statusDetail.trim().toLowerCase();
  if (
    normOrder === 'refunded' ||
    normPayment === 'refunded' ||
    normDetail === 'refunded' ||
    normOrder === 'charged_back' ||
    normPayment === 'charged_back' ||
    normDetail === 'charged_back'
  ) {
    return true;
  }
  return totalAmount > 0 && refundedAmount >= totalAmount - 0.01;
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
  const rawOrderStatus = String(raw.status ?? 'pending');
  const rawOrderStatusDetail = String(raw.status_detail ?? '');
  const rawPaymentStatus = String(payment.status ?? rawOrderStatus);
  const rawPaymentStatusDetail = String(payment.status_detail ?? '');
  const status = rawOrderStatus.trim().toLowerCase() === 'refunded' ? rawOrderStatus : rawPaymentStatus;
  const statusDetail = rawPaymentStatusDetail || rawOrderStatusDetail;
  const totalAmountStr = String(raw.total_amount ?? payment.amount ?? '0');
  const parsedAmount = Number.parseFloat(totalAmountStr);
  const amountBrl = Number.isFinite(parsedAmount) ? parsedAmount : 0;
  const refundedAmount = readRefundedAmount(raw, payment);
  const transactionsObj = raw.transactions as Record<string, unknown> | undefined;
  const rawRefunds = Array.isArray(transactionsObj?.refunds)
    ? (transactionsObj.refunds as Array<Record<string, unknown>>)
    : [];
  const refundsSummary =
    rawRefunds.length > 0
      ? rawRefunds.slice(0, 5).map((r) => ({
          id: String(r.id ?? '').slice(0, 80),
          status: String(r.status ?? '').slice(0, 40),
          statusDetail: String(r.status_detail ?? '').slice(0, 80),
          amount: String(r.amount ?? '').slice(0, 20),
        }))
      : undefined;
  const refunded = isMercadoPagoOrderRefunded(
    rawOrderStatus,
    rawPaymentStatus,
    statusDetail,
    refundedAmount,
    amountBrl,
  );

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
  const paymentTypeIdRaw = paymentMethod.type ?? null;
  const installmentsRaw = Number(paymentMethod.installments);
  const installments =
    Number.isInteger(installmentsRaw) && installmentsRaw >= 1 && installmentsRaw <= 24
      ? installmentsRaw
      : null;
  const paid = !refunded && isMercadoPagoOrderPaid(status, statusDetail);
  const closed = refunded || isMercadoPagoOrderClosed(status);
  const cancelable = !paid && !refunded && !closed && isMercadoPagoOrderCancelable(status);
  const refMeta = parseExternalReferenceMeta(externalReference);

  return {
    orderId,
    externalReference,
    status,
    statusDetail,
    orderStatus: rawOrderStatus,
    orderStatusDetail: rawOrderStatusDetail,
    paymentStatus: rawPaymentStatus,
    paymentStatusDetail: rawPaymentStatusDetail,
    ...(refundsSummary ? { refundsSummary } : {}),
    paid,
    refunded,
    refundedAmount,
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
    paymentTypeId:
      typeof paymentTypeIdRaw === 'string' && paymentTypeIdRaw.length > 0
        ? paymentTypeIdRaw.slice(0, 40)
        : null,
    installments,
    inferredTier: refMeta.tier,
    inferredDurationDays: refMeta.durationDays,
    inferredUserId: refMeta.userId,
  };
}

export type CardPaymentType = 'credit_card' | 'debit_card';

export interface PayerIdentificationInput {
  type: string;
  number: string;
}

export interface CreatePixOrderInput {
  tier: BillingTier;
  durationDays: BillingDurationDays;
  payerEmail: string;
  userId?: string;
}

export interface CreateCardOrderInput {
  tier: BillingTier;
  durationDays: BillingDurationDays;
  payerEmail: string;
  userId?: string;
  token: string;
  paymentMethodId: string;
  paymentTypeId: CardPaymentType;
  installments: number;
  identification?: PayerIdentificationInput;
}

const CARD_TOKEN_REGEX = /^[A-Za-z0-9_-]{8,128}$/;
const PAYMENT_METHOD_ID_REGEX = /^[A-Za-z0-9_]{2,40}$/;
const ID_TYPE_REGEX = /^[A-Z]{2,10}$/;
export const MAX_CARD_INSTALLMENTS = 12;

export function isValidCardToken(token: string): boolean {
  return CARD_TOKEN_REGEX.test(token);
}

export function isValidPaymentMethodId(id: string): boolean {
  return PAYMENT_METHOD_ID_REGEX.test(id);
}

export function isValidCardPaymentType(value: unknown): value is CardPaymentType {
  return value === 'credit_card' || value === 'debit_card';
}

export function sanitizePayerIdentification(
  raw: unknown,
): PayerIdentificationInput | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const rec = raw as Record<string, unknown>;
  const type = typeof rec.type === 'string' ? rec.type.trim().toUpperCase() : '';
  const numRaw =
    typeof rec.number === 'string' || typeof rec.number === 'number'
      ? String(rec.number)
      : '';
  const number = numRaw.replace(/[^A-Za-z0-9]/g, '').slice(0, 20);
  if (!ID_TYPE_REGEX.test(type) || number.length < 5) return undefined;
  return { type, number };
}

function buildOrderExternalReference(
  tier: BillingTier,
  durationDays: BillingDurationDays,
  userId?: string,
): string {
  const cleanUid =
    userId && /^[A-Za-z0-9]{20,40}$/.test(userId.trim()) ? userId.trim() : '';
  const shortNonce = randomUUID().replace(/-/g, '').slice(0, 8);
  return cleanUid
    ? `thl_${tier}_${durationDays}d_${cleanUid}_${shortNonce}`
    : `thl_${tier}_${durationDays}d_${randomUUID().slice(0, 12)}`;
}

export async function createMercadoPagoPixOrder(
  input: CreatePixOrderInput,
): Promise<NormalizedPixOrder> {
  const offer = getBillingOffer(input.tier, input.durationDays);
  const baseUrl = getMercadoPagoBaseUrl();
  const accessToken = getAccessToken();
  const externalReference = buildOrderExternalReference(
    input.tier,
    input.durationDays,
    input.userId,
  );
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

/**
 * Creates and processes a credit or debit card order via Mercado Pago Orders API.
 * Strictly computes the charge amount server-side from lib/billing.ts and never
 * logs or persists the single-use card token or payer document number.
 */
export async function createMercadoPagoCardOrder(
  input: CreateCardOrderInput,
): Promise<NormalizedPixOrder> {
  if (!isValidCardToken(input.token)) {
    throw new Error('Invalid card token.');
  }
  if (!isValidPaymentMethodId(input.paymentMethodId)) {
    throw new Error('Invalid card payment method ID.');
  }
  if (!isValidCardPaymentType(input.paymentTypeId)) {
    throw new Error('Invalid card payment method type.');
  }

  const installments =
    input.paymentTypeId === 'debit_card'
      ? 1
      : Math.floor(Number(input.installments));
  if (
    !Number.isInteger(installments) ||
    installments < 1 ||
    installments > MAX_CARD_INSTALLMENTS
  ) {
    throw new Error('Invalid card installments.');
  }

  const offer = getBillingOffer(input.tier, input.durationDays);
  const baseUrl = getMercadoPagoBaseUrl();
  const accessToken = getAccessToken();
  const externalReference = buildOrderExternalReference(
    input.tier,
    input.durationDays,
    input.userId,
  );
  const idempotencyKey = randomUUID();
  const identification = sanitizePayerIdentification(input.identification);

  const payer: Record<string, unknown> = {
    email: input.payerEmail,
  };
  if (identification) {
    payer.identification = identification;
  }

  // Note: Per Mercado Pago Orders API docs, `expiration_time` must NOT be sent
  // on the order root when `processing_mode` is `automatic`.
  const body: Record<string, unknown> = {
    type: 'online',
    processing_mode: 'automatic',
    total_amount: offer.amountFormattedApi,
    external_reference: externalReference,
    description: `Tibia HuntLab ${input.tier.toUpperCase()} (${input.durationDays} dias)`,
    payer,
    transactions: {
      payments: [
        {
          amount: offer.amountFormattedApi,
          payment_method: {
            id: input.paymentMethodId.trim().toLowerCase(),
            type: input.paymentTypeId,
            token: input.token,
            installments,
          },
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
    throw await readMercadoPagoError(res, 'Mercado Pago Card Orders API failed');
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

/**
 * Issues a full refund for a paid Mercado Pago order using an empty JSON object body (`{}`)
 * and a fresh X-Idempotency-Key (per Mercado Pago Orders API Pix refund documentation).
 */
export async function refundMercadoPagoOrder(
  orderId: string,
): Promise<RefundPixOrderResult> {
  if (!isValidMercadoPagoOrderId(orderId)) {
    throw new Error('Invalid Mercado Pago order ID.');
  }

  const current = await fetchMercadoPagoOrder(orderId);
  if (current.refunded) {
    return { outcome: 'already_refunded', order: current };
  }
  if (!current.paid) {
    return { outcome: 'not_paid', order: current };
  }

  const baseUrl = getMercadoPagoBaseUrl();
  const accessToken = getAccessToken();
  const res = await fetch(
    `${baseUrl}/v1/orders/${encodeURIComponent(orderId)}/refund`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-Idempotency-Key': randomUUID(),
        'X-Render-In-Process-Refunds': 'true',
      },
      body: '{}',
      cache: 'no-store',
    },
  );

  if (!res.ok) {
    // Re-check live state in case the refund completed concurrently or returned 409 idempotency conflict.
    const latest = await fetchMercadoPagoOrder(orderId).catch(() => null);
    if (latest?.refunded) {
      return { outcome: 'already_refunded', order: latest };
    }
    const diag = latest ?? current;
    console.error('[mercadopago-refund] upstream refund state diagnostic', {
      orderId,
      httpStatus: res.status,
      xRequestId: res.headers.get('x-request-id') ?? null,
      orderStatus: diag.orderStatus ?? diag.status,
      orderStatusDetail: diag.orderStatusDetail ?? diag.statusDetail,
      paymentStatus: diag.paymentStatus ?? diag.status,
      paymentStatusDetail: diag.paymentStatusDetail ?? diag.statusDetail,
      paymentId: diag.paymentId,
      refundedAmount: diag.refundedAmount,
      refunds: diag.refundsSummary ?? [],
    });
    throw await readMercadoPagoError(res, 'Mercado Pago Order refund failed');
  }

  const payload = (await res.json()) as Record<string, unknown>;
  const refundedOrder = normalizeMercadoPagoOrder(payload);
  return {
    outcome: 'refunded',
    order: {
      ...refundedOrder,
      orderId: refundedOrder.orderId || current.orderId,
      amountBrl:
        refundedOrder.amountBrl > 0
          ? refundedOrder.amountBrl
          : current.amountBrl,
      amountFormatted:
        refundedOrder.amountBrl > 0
          ? refundedOrder.amountFormatted
          : current.amountFormatted,
      currency: refundedOrder.currency || current.currency,
      refunded: true,
      refundedAmount: refundedOrder.refundedAmount || current.amountBrl,
      paid: false,
      closed: true,
      cancelable: false,
      externalReference: refundedOrder.externalReference || current.externalReference,
      payerEmail: refundedOrder.payerEmail ?? current.payerEmail,
      inferredTier: refundedOrder.inferredTier ?? current.inferredTier,
      inferredDurationDays:
        refundedOrder.inferredDurationDays ?? current.inferredDurationDays,
      inferredUserId: refundedOrder.inferredUserId ?? current.inferredUserId,
    },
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
      externalReference: full.externalReference || order.externalReference,
      amountBrl: full.amountBrl > 0 ? full.amountBrl : order.amountBrl,
      amountFormatted:
        full.amountBrl > 0 ? full.amountFormatted : order.amountFormatted,
      currency: full.currency || order.currency,
      status: full.status || order.status,
      statusDetail: full.statusDetail || order.statusDetail,
      paid: full.paid,
      refunded: full.refunded,
      refundedAmount: full.refundedAmount || order.refundedAmount,
      closed: full.closed,
      cancelable: full.cancelable,
      payerEmail: full.payerEmail ?? order.payerEmail,
      expiresAt: full.expiresAt ?? order.expiresAt,
      ticketUrl: full.ticketUrl ?? order.ticketUrl,
      description: full.description ?? order.description,
      paymentId: full.paymentId ?? order.paymentId,
      paymentMethodId: full.paymentMethodId ?? order.paymentMethodId,
      paymentTypeId: full.paymentTypeId ?? order.paymentTypeId,
      installments: full.installments ?? order.installments,
      inferredTier: full.inferredTier ?? order.inferredTier,
      inferredDurationDays:
        full.inferredDurationDays ?? order.inferredDurationDays,
      inferredUserId: full.inferredUserId ?? order.inferredUserId,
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
