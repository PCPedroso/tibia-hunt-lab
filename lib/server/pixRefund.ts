import {
  REFUND_SELF_SERVICE_DAYS,
  getBillingOffer,
  isWithinRefundWindow,
} from '@/lib/billing';
import type { PlanTier } from '@/lib/plans';
import {
  PAYMENT_BOT_ACTOR_LABEL,
  RobotActivationError,
  getPixOrderWithBot,
  isPaymentBotConfigured,
  lookupLegacyPixOrderOwner,
  revokePixOrderWithBot,
} from '@/lib/server/firebase-robot';
import {
  MercadoPagoApiError,
  fetchMercadoPagoOrder,
  refundMercadoPagoOrder,
  type NormalizedPixOrder,
} from '@/lib/server/mercadopago';

if (typeof window !== 'undefined') {
  throw new Error('lib/server/pixRefund.ts cannot be imported in client code.');
}

export type PixRefundErrorCode =
  | 'invalid_order_id'
  | 'forbidden'
  | 'not_paid'
  | 'already_refunded'
  | 'refund_window_expired'
  | 'unrecognized_plan_reference'
  | 'bot_not_configured'
  | 'refund_failed';

export interface ProcessPixRefundResult {
  ok: true;
  outcome: 'refunded' | 'processing' | 'already_refunded';
  orderId: string;
  refundId: string | null;
  refundStatus: 'refunded' | 'processing' | 'charged_back' | 'failed';
  amountBrl: number;
  refundedAtMs: number;
  planUpdated: boolean;
  nextTier: PlanTier | null;
  nextExpiresAtMs: number | null;
  remainingDaysAfter: number;
  revocationError?: string;
}

export interface ProcessPixRefundFailure {
  ok: false;
  code: PixRefundErrorCode;
  status: number;
  message: string;
  upstreamStatus?: number;
  codes?: string[];
}

export async function processPixRefund(params: {
  orderId: string;
  actorUid: string;
  actorEmail: string;
  isAdmin: boolean;
  maxWindowDays: number;
  reason?: string | null;
  refundedByLabel: string;
}): Promise<ProcessPixRefundResult | ProcessPixRefundFailure> {
  let order: NormalizedPixOrder;
  try {
    order = await fetchMercadoPagoOrder(params.orderId);
  } catch (err) {
    if (err instanceof MercadoPagoApiError) {
      console.error('[pix-refund] order lookup failed', {
        orderId: params.orderId,
        upstreamStatus: err.status,
        codes: err.codes,
        detail: err.message,
      });
      return {
        ok: false,
        code: 'refund_failed',
        status: err.status === 404 ? 404 : 502,
        message: err.message,
        upstreamStatus: err.status,
        codes: err.codes,
      };
    }
    console.error('[pix-refund] unexpected order lookup error', {
      orderId: params.orderId,
    });
    return {
      ok: false,
      code: 'refund_failed',
      status: 502,
      message: 'Failed to load order from Mercado Pago.',
    };
  }

  let orderMeta = null;
  if (isPaymentBotConfigured()) {
    orderMeta = await getPixOrderWithBot(params.orderId).catch(() => null);
  }

  const isOwner =
    order.inferredUserId === params.actorUid ||
    (orderMeta !== null && orderMeta.ownerId === params.actorUid) ||
    (order.inferredUserId === null &&
      (!orderMeta || !orderMeta.ownerId) &&
      order.payerEmail !== null &&
      order.payerEmail === params.actorEmail);

  if (!params.isAdmin && !isOwner) {
    console.warn('[pix-refund] forbidden refund attempt', {
      orderId: params.orderId,
      hasInferredUid: Boolean(order.inferredUserId),
      hasOrderMeta: Boolean(orderMeta),
      emailMatched: Boolean(order.payerEmail && order.payerEmail === params.actorEmail),
    });
    return {
      ok: false,
      code: 'forbidden',
      status: 403,
      message: 'You do not have permission to refund this order.',
    };
  }

  const normStatus = order.status.trim().toLowerCase();
  if (normStatus === 'refunded' || normStatus === 'charged_back') {
    if (isPaymentBotConfigured() && order.inferredTier && order.inferredDurationDays) {
      const revoked = await revokePixOrderWithBot({
        orderId: order.orderId,
        userId: order.inferredUserId ?? orderMeta?.ownerId ?? null,
        payerEmail: order.payerEmail ?? orderMeta?.payerEmail ?? null,
        tier: order.inferredTier,
        durationDays: order.inferredDurationDays,
        amountBrl: order.amountBrl,
        externalReference: order.externalReference,
        refundedBy: params.refundedByLabel,
        refundId: orderMeta?.refundId ?? null,
        refundStatus: normStatus === 'charged_back' ? 'charged_back' : 'refunded',
        refundReason: params.reason ?? orderMeta?.refundReason ?? null,
      }).catch(() => null);
      return {
        ok: true,
        outcome: 'already_refunded',
        orderId: order.orderId,
        refundId: orderMeta?.refundId ?? null,
        refundStatus: normStatus === 'charged_back' ? 'charged_back' : 'refunded',
        amountBrl: order.amountBrl,
        refundedAtMs: orderMeta?.refundedAtMs ?? Date.now(),
        planUpdated: revoked?.planUpdated ?? false,
        nextTier: revoked?.nextTier ?? null,
        nextExpiresAtMs: revoked?.nextExpiresAtMs ?? null,
        remainingDaysAfter: revoked?.remainingDaysAfter ?? 0,
      };
    }
    return {
      ok: false,
      code: 'already_refunded',
      status: 409,
      message: 'This Pix order has already been refunded.',
    };
  }

  if (!order.paid) {
    console.warn('[pix-refund] order not paid', {
      orderId: order.orderId,
      status: order.status,
      statusDetail: order.statusDetail,
    });
    return {
      ok: false,
      code: 'not_paid',
      status: 409,
      message: `Only paid Pix orders can be refunded (current status: ${order.status}).`,
    };
  }

  const resolvedTier = order.inferredTier ?? orderMeta?.tier ?? null;
  const resolvedDays = order.inferredDurationDays ?? orderMeta?.durationDays ?? null;
  if (!resolvedTier || !resolvedDays) {
    console.warn('[pix-refund] unrecognized plan reference', {
      orderId: order.orderId,
      hasExternalRef: Boolean(order.externalReference),
    });
    return {
      ok: false,
      code: 'unrecognized_plan_reference',
      status: 422,
      message: 'Could not determine the subscription plan for this order.',
    };
  }

  const createdMs = order.createdAt ? Date.parse(order.createdAt) : NaN;
  const referenceMs =
    orderMeta?.activatedAtMs ??
    (Number.isFinite(createdMs) ? createdMs : null) ??
    orderMeta?.createdAtMs ??
    null;

  if (!isWithinRefundWindow(referenceMs, params.maxWindowDays)) {
    console.warn('[pix-refund] refund window expired', {
      orderId: order.orderId,
      maxWindowDays: params.maxWindowDays,
    });
    return {
      ok: false,
      code: 'refund_window_expired',
      status: 409,
      message: `Refund window expired (${params.maxWindowDays} days).`,
    };
  }

  let mpRefund;
  try {
    mpRefund = await refundMercadoPagoOrder(order.orderId, {
      idempotencyKey: `thl-refund-v2-${order.orderId}`,
    });
  } catch (err) {
    if (err instanceof MercadoPagoApiError) {
      console.error('[pix-refund] Mercado Pago refund rejected', {
        orderId: order.orderId,
        upstreamStatus: err.status,
        codes: err.codes,
        detail: err.message,
      });
      return {
        ok: false,
        code: 'refund_failed',
        status: err.status >= 400 && err.status < 500 ? 400 : 502,
        message: err.message,
        upstreamStatus: err.status,
        codes: err.codes,
      };
    }
    console.error('[pix-refund] unexpected Mercado Pago refund error', {
      orderId: order.orderId,
    });
    return {
      ok: false,
      code: 'refund_failed',
      status: 502,
      message: 'Failed to process refund with Mercado Pago.',
    };
  }

  if (mpRefund.outcome === 'not_paid') {
    console.warn('[pix-refund] order ceased to be paid before MP refund', {
      orderId: order.orderId,
      status: mpRefund.order.status,
    });
    return {
      ok: false,
      code: 'not_paid',
      status: 409,
      message: 'Order is no longer in a refundable paid state.',
    };
  }

  const expectedOffer = getBillingOffer(resolvedTier, resolvedDays);
  const refundedAtMs = Date.now();
  let planUpdated = false;
  let nextTier: PlanTier | null = null;
  let nextExpiresAtMs: number | null = null;
  let remainingDaysAfter = 0;
  let revocationError: string | undefined;

  if (isPaymentBotConfigured()) {
    try {
      let targetUserId = order.inferredUserId ?? orderMeta?.ownerId ?? null;
      let targetEmail = order.payerEmail ?? orderMeta?.payerEmail ?? null;
      if (!targetUserId) {
        const legacy = await lookupLegacyPixOrderOwner(order.orderId).catch(() => null);
        if (legacy) {
          targetUserId = legacy.ownerId;
          targetEmail = legacy.payerEmail ?? targetEmail;
        }
      }

      const revoked = await revokePixOrderWithBot({
        orderId: order.orderId,
        userId: targetUserId,
        payerEmail: targetEmail,
        tier: resolvedTier,
        durationDays: resolvedDays,
        amountBrl: expectedOffer.amountBrl,
        externalReference: order.externalReference,
        refundedBy: params.refundedByLabel,
        refundId: mpRefund.refundId,
        refundStatus: mpRefund.refundStatus,
        refundReason: params.reason ?? null,
      });

      planUpdated = revoked.planUpdated;
      nextTier = revoked.nextTier;
      nextExpiresAtMs = revoked.nextExpiresAtMs;
      remainingDaysAfter = revoked.remainingDaysAfter;
    } catch (err) {
      revocationError =
        err instanceof RobotActivationError ? err.code : 'temporary_revocation_error';
      console.error('[pix-refund] MP refund succeeded, bot revocation failed softly', {
        orderId: order.orderId,
        code: revocationError,
      });
    }
  } else {
    revocationError = 'bot_not_configured';
  }

  return {
    ok: true,
    outcome:
      mpRefund.outcome === 'already_refunded'
        ? 'already_refunded'
        : mpRefund.outcome === 'processing'
          ? 'processing'
          : 'refunded',
    orderId: order.orderId,
    refundId: mpRefund.refundId,
    refundStatus: mpRefund.refundStatus,
    amountBrl: expectedOffer.amountBrl,
    refundedAtMs,
    planUpdated,
    nextTier,
    nextExpiresAtMs,
    remainingDaysAfter,
    ...(revocationError ? { revocationError } : {}),
  };
}

/**
 * Reconciles an order that was refunded/charged back externally (e.g., via MP dashboard)
 * when received via webhook or status polling.
 */
export async function validateAndRevokeRefundedPixOrder(
  order: NormalizedPixOrder,
): Promise<{
  revoked: boolean;
  alreadyRefunded: boolean;
  nextTier: PlanTier | null;
  nextExpiresAtMs: number | null;
  retryable: boolean;
  errorCode?: string;
}> {
  const normStatus = order.status.trim().toLowerCase();
  if (normStatus !== 'refunded' && normStatus !== 'charged_back') {
    return {
      revoked: false,
      alreadyRefunded: false,
      nextTier: null,
      nextExpiresAtMs: null,
      retryable: false,
    };
  }

  if (!order.inferredTier || !order.inferredDurationDays) {
    return {
      revoked: false,
      alreadyRefunded: false,
      nextTier: null,
      nextExpiresAtMs: null,
      retryable: false,
      errorCode: 'unrecognized_plan_reference',
    };
  }

  if (!isPaymentBotConfigured()) {
    return {
      revoked: false,
      alreadyRefunded: false,
      nextTier: null,
      nextExpiresAtMs: null,
      retryable: true,
      errorCode: 'bot_not_configured',
    };
  }

  try {
    let targetUserId = order.inferredUserId;
    let targetEmail = order.payerEmail;
    if (!targetUserId) {
      const legacy = await lookupLegacyPixOrderOwner(order.orderId).catch(() => null);
      if (legacy) {
        targetUserId = legacy.ownerId;
        targetEmail = legacy.payerEmail ?? targetEmail;
      }
    }

    const res = await revokePixOrderWithBot({
      orderId: order.orderId,
      userId: targetUserId,
      payerEmail: targetEmail,
      tier: order.inferredTier,
      durationDays: order.inferredDurationDays,
      amountBrl: order.amountBrl,
      externalReference: order.externalReference,
      refundedBy: PAYMENT_BOT_ACTOR_LABEL,
      refundId: null,
      refundStatus: normStatus === 'charged_back' ? 'charged_back' : 'refunded',
      refundReason: null,
    });

    return {
      revoked: res.outcome === 'revoked',
      alreadyRefunded: res.outcome === 'already_refunded',
      nextTier: res.nextTier,
      nextExpiresAtMs: res.nextExpiresAtMs,
      retryable: false,
    };
  } catch (err) {
    if (err instanceof RobotActivationError) {
      return {
        revoked: false,
        alreadyRefunded: false,
        nextTier: null,
        nextExpiresAtMs: null,
        retryable: err.retryable,
        errorCode: err.code,
      };
    }
    return {
      revoked: false,
      alreadyRefunded: false,
      nextTier: null,
      nextExpiresAtMs: null,
      retryable: true,
      errorCode: 'temporary_error',
    };
  }
}

export { REFUND_SELF_SERVICE_DAYS };
