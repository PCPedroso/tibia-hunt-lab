import {
  type BillingDurationDays,
  type BillingTier,
  getBillingOffer,
} from '@/lib/billing';
import {
  RobotActivationError,
  activatePixOrderWithBot,
  isPaymentBotConfigured,
  lookupLegacyPixOrderOwner,
} from '@/lib/server/firebase-robot';
import type { NormalizedPixOrder } from '@/lib/server/mercadopago';

if (typeof window !== 'undefined') {
  throw new Error('lib/server/pixActivation.ts cannot be imported in client code.');
}

export type PixActivationMode = 'auto_robot' | 'manual_starter_tier';

export type PixActivationStatus =
  | 'activated'
  | 'already_activated'
  | 'not_paid'
  | 'manual_required'
  | 'error';

export type PixActivationReason =
  | 'not_paid'
  | 'currency_mismatch'
  | 'unrecognized_plan_reference'
  | 'amount_mismatch'
  | 'bot_not_configured'
  | 'bot_uid_mismatch'
  | 'missing_target_user'
  | 'temporary_error';

export interface ValidateAndActivatePixOrderResult {
  activationMode: PixActivationMode;
  activated: boolean;
  alreadyActivated: boolean;
  activationStatus: PixActivationStatus;
  activationReason?: PixActivationReason;
  retryable: boolean;
  tier: BillingTier | null;
  durationDays: BillingDurationDays | null;
  expiresAtMs: number | null;
  errCode?: string;
}

/**
 * Validates a Mercado Pago order fetched directly from the upstream API
 * against catalog pricing and currency, then idempotently activates the
 * buyer's subscription via the least-privilege payment bot account.
 */
export async function validateAndActivatePaidPixOrder(
  order: NormalizedPixOrder,
): Promise<ValidateAndActivatePixOrderResult> {
  const botConfigured = isPaymentBotConfigured();
  const activationMode: PixActivationMode = botConfigured
    ? 'auto_robot'
    : 'manual_starter_tier';

  if (!order.paid) {
    return {
      activationMode,
      activated: false,
      alreadyActivated: false,
      activationStatus: 'not_paid',
      activationReason: 'not_paid',
      retryable: false,
      tier: order.inferredTier,
      durationDays: order.inferredDurationDays,
      expiresAtMs: null,
    };
  }

  if (order.currency.trim().toUpperCase() !== 'BRL') {
    console.warn('[pix-activation] rejected non-BRL order', {
      orderId: order.orderId,
      currency: order.currency,
    });
    return {
      activationMode,
      activated: false,
      alreadyActivated: false,
      activationStatus: 'error',
      activationReason: 'currency_mismatch',
      retryable: false,
      tier: order.inferredTier,
      durationDays: order.inferredDurationDays,
      expiresAtMs: null,
    };
  }

  if (!order.inferredTier || !order.inferredDurationDays) {
    console.warn('[pix-activation] unrecognized plan reference', {
      orderId: order.orderId,
      externalReference: order.externalReference,
    });
    return {
      activationMode,
      activated: false,
      alreadyActivated: false,
      activationStatus: 'error',
      activationReason: 'unrecognized_plan_reference',
      retryable: false,
      tier: null,
      durationDays: null,
      expiresAtMs: null,
    };
  }

  const expectedOffer = getBillingOffer(
    order.inferredTier,
    order.inferredDurationDays,
  );
  if (Math.abs(order.amountBrl - expectedOffer.amountBrl) >= 0.01) {
    console.warn('[pix-activation] amount mismatch', {
      orderId: order.orderId,
      expected: expectedOffer.amountFormattedApi,
      received: order.amountFormatted,
    });
    return {
      activationMode,
      activated: false,
      alreadyActivated: false,
      activationStatus: 'error',
      activationReason: 'amount_mismatch',
      retryable: false,
      tier: expectedOffer.tier,
      durationDays: expectedOffer.durationDays,
      expiresAtMs: null,
    };
  }

  if (!botConfigured) {
    return {
      activationMode: 'manual_starter_tier',
      activated: false,
      alreadyActivated: false,
      activationStatus: 'manual_required',
      activationReason: 'bot_not_configured',
      retryable: true,
      tier: expectedOffer.tier,
      durationDays: expectedOffer.durationDays,
      expiresAtMs: null,
    };
  }

  try {
    let targetUserId = order.inferredUserId;
    let targetEmail = order.payerEmail;

    if (!targetUserId) {
      const legacy = await lookupLegacyPixOrderOwner(order.orderId);
      if (legacy) {
        targetUserId = legacy.ownerId;
        targetEmail = legacy.payerEmail ?? targetEmail;
      }
    }

    const activation = await activatePixOrderWithBot({
      orderId: order.orderId,
      userId: targetUserId,
      payerEmail: targetEmail,
      tier: expectedOffer.tier,
      durationDays: expectedOffer.durationDays,
      amountBrl: expectedOffer.amountBrl,
      externalReference: order.externalReference,
    });

    return {
      activationMode: 'auto_robot',
      activated: activation.outcome === 'activated',
      alreadyActivated: activation.outcome === 'already_activated',
      activationStatus: activation.outcome,
      retryable: false,
      tier: activation.tier,
      durationDays: expectedOffer.durationDays,
      expiresAtMs: activation.expiresAtMs,
    };
  } catch (err) {
    if (err instanceof RobotActivationError) {
      return {
        activationMode: 'auto_robot',
        activated: false,
        alreadyActivated: false,
        activationStatus: err.retryable ? 'manual_required' : 'error',
        activationReason: err.code,
        retryable: err.retryable,
        tier: expectedOffer.tier,
        durationDays: expectedOffer.durationDays,
        expiresAtMs: null,
        errCode: err.code,
      };
    }

    const errCode =
      err && typeof err === 'object' && 'code' in err
        ? String((err as { code?: unknown }).code ?? 'unknown').slice(0, 64)
        : 'unknown';

    return {
      activationMode: 'auto_robot',
      activated: false,
      alreadyActivated: false,
      activationStatus: 'error',
      activationReason: 'temporary_error',
      retryable: true,
      tier: expectedOffer.tier,
      durationDays: expectedOffer.durationDays,
      expiresAtMs: null,
      errCode,
    };
  }
}
