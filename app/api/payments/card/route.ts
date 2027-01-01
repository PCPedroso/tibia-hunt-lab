import { NextRequest, NextResponse } from 'next/server';
import {
  getBillingOffer,
  isBillingDuration,
  isBillingTier,
} from '@/lib/billing';
import {
  AdminAuthError,
  verifyUserRequest,
} from '@/lib/server/firebaseAdminAuth';
import {
  isPaymentBotConfigured,
  processVerifiedMercadoPagoOrder,
} from '@/lib/server/firebase-robot';
import {
  MAX_CARD_INSTALLMENTS,
  MercadoPagoApiError,
  createMercadoPagoCardOrder,
  isMercadoPagoConfigured,
  isValidCardPaymentType,
  isValidCardToken,
  isValidPaymentMethodId,
  sanitizePayerIdentification,
} from '@/lib/server/mercadopago';

export async function POST(req: NextRequest) {
  let actor;
  try {
    actor = await verifyUserRequest(req);
  } catch (err) {
    if (err instanceof AdminAuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: 'Autenticação necessária para pagar com cartão.' },
      { status: 401 },
    );
  }

  if (!isMercadoPagoConfigured()) {
    return NextResponse.json(
      {
        error: 'not_configured',
        message: 'MP_ACCESS_TOKEN is not configured on the server.',
      },
      { status: 503 },
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
  }

  const tier = body.tier;
  const durationDays = Number(body.durationDays);
  if (!isBillingTier(tier) || !isBillingDuration(durationDays)) {
    return NextResponse.json(
      { error: 'invalid_plan_selection' },
      { status: 400 },
    );
  }

  const token = typeof body.token === 'string' ? body.token.trim() : '';
  const paymentMethodId =
    typeof body.paymentMethodId === 'string'
      ? body.paymentMethodId.trim().toLowerCase()
      : '';
  const paymentTypeId = body.paymentTypeId;

  if (!isValidCardToken(token)) {
    return NextResponse.json({ error: 'invalid_card_token' }, { status: 400 });
  }
  if (!isValidPaymentMethodId(paymentMethodId)) {
    return NextResponse.json(
      { error: 'invalid_payment_method' },
      { status: 400 },
    );
  }
  if (!isValidCardPaymentType(paymentTypeId)) {
    return NextResponse.json(
      { error: 'invalid_payment_type' },
      { status: 400 },
    );
  }

  const rawInstallments =
    paymentTypeId === 'debit_card' ? 1 : Number(body.installments ?? 1);
  if (
    !Number.isInteger(rawInstallments) ||
    rawInstallments < 1 ||
    rawInstallments > MAX_CARD_INSTALLMENTS
  ) {
    return NextResponse.json(
      { error: 'invalid_installments' },
      { status: 400 },
    );
  }

  const identification = sanitizePayerIdentification(body.identification);
  const offer = getBillingOffer(tier, durationDays);

  try {
    // Charge amount is always computed server-side from lib/billing.ts.
    const order = await createMercadoPagoCardOrder({
      tier: offer.tier,
      durationDays: offer.durationDays,
      payerEmail: actor.email,
      userId: actor.uid,
      token,
      paymentMethodId,
      paymentTypeId,
      installments: rawInstallments,
      identification,
    });

    const botConfigured = isPaymentBotConfigured();
    const activationMode = botConfigured ? 'auto_robot' : 'manual_starter_tier';

    let activated = false;
    let alreadyActivated = false;
    let activationStatus:
      | 'activated'
      | 'already_activated'
      | 'not_paid'
      | 'manual_required'
      | 'error' = order.paid ? 'manual_required' : 'not_paid';
    let activationReason: string | undefined;
    let expiresAtMs: number | null = null;
    let planTier: string | undefined;

    if (order.paid) {
      if (botConfigured) {
        try {
          const result = await processVerifiedMercadoPagoOrder(order);
          if (result.status === 'activated') {
            activated = true;
            activationStatus = 'activated';
            expiresAtMs = result.expiresAtMs ?? null;
            planTier = result.tier;
          } else if (result.status === 'already_activated') {
            alreadyActivated = true;
            activationStatus = 'already_activated';
            expiresAtMs = result.expiresAtMs ?? null;
            planTier = result.tier;
          } else if (result.status === 'not_paid') {
            activationStatus = 'not_paid';
          } else {
            activationStatus = 'manual_required';
            activationReason = result.status;
          }
        } catch (err) {
          const code =
            err && typeof err === 'object' && 'code' in err
              ? String((err as { code?: unknown }).code ?? 'unknown')
              : 'unknown';
          console.error('[mercadopago-card] bot sync failed', {
            orderId: order.orderId,
            code,
          });
          activationStatus = 'error';
          activationReason = 'bot_sync_error';
        }
      } else {
        activationStatus = 'manual_required';
        activationReason = 'bot_not_configured';
      }
    }

    return NextResponse.json({
      orderId: order.orderId,
      externalReference: order.externalReference,
      tier: offer.tier,
      durationDays: offer.durationDays,
      amountBrl: offer.amountBrl,
      status: order.status,
      statusDetail: order.statusDetail,
      paid: order.paid,
      refunded: order.refunded,
      closed: order.closed,
      cancelable: order.cancelable,
      paymentMethodId: order.paymentMethodId ?? paymentMethodId,
      paymentTypeId: order.paymentTypeId ?? paymentTypeId,
      installments: order.installments ?? rawInstallments,
      activationMode,
      activated,
      alreadyActivated,
      activationStatus,
      activationReason,
      expiresAtMs,
      planTier,
    });
  } catch (err) {
    if (err instanceof MercadoPagoApiError) {
      // Never log card token or identification document.
      console.error('[mercadopago-card] order creation failed', {
        status: err.status,
        codes: err.codes,
        xRequestId: err.xRequestId ?? null,
        message: err.message,
      });
      return NextResponse.json(
        {
          error: 'mercadopago_card_order_failed',
          upstreamStatus: err.status,
          codes: err.codes,
        },
        { status: err.status >= 400 && err.status < 500 ? 400 : 502 },
      );
    }
    console.error('[mercadopago-card] unexpected order error');
    return NextResponse.json(
      { error: 'mercadopago_card_order_failed' },
      { status: 502 },
    );
  }
}
