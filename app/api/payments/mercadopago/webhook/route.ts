import { NextRequest, NextResponse } from 'next/server';
import { getBillingOffer } from '@/lib/billing';
import {
  RobotActivationError,
  activatePixOrderWithBot,
  isPaymentBotConfigured,
  lookupLegacyPixOrderOwner,
} from '@/lib/server/firebase-robot';
import {
  fetchMercadoPagoOrder,
  isMercadoPagoConfigured,
  isMercadoPagoWebhookConfigured,
  isValidMercadoPagoOrderId,
  verifyMercadoPagoWebhookSignature,
} from '@/lib/server/mercadopago';

export async function POST(req: NextRequest) {
  if (!isMercadoPagoWebhookConfigured() || !isMercadoPagoConfigured()) {
    return NextResponse.json(
      { error: 'webhook_not_configured' },
      { status: 503 },
    );
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  const dataObj = (body.data ?? {}) as Record<string, unknown>;
  const dataIdRaw =
    req.nextUrl.searchParams.get('data.id') ??
    req.nextUrl.searchParams.get('id') ??
    (typeof dataObj.id === 'string' || typeof dataObj.id === 'number'
      ? String(dataObj.id)
      : '');
  const dataId = dataIdRaw.trim();

  if (!dataId || !isValidMercadoPagoOrderId(dataId)) {
    return NextResponse.json({ error: 'invalid_data_id' }, { status: 400 });
  }

  const isValidSignature = verifyMercadoPagoWebhookSignature({
    xSignature: req.headers.get('x-signature'),
    xRequestId: req.headers.get('x-request-id'),
    dataId,
  });

  if (!isValidSignature) {
    return NextResponse.json({ error: 'invalid_signature' }, { status: 401 });
  }

  let order;
  try {
    order = await fetchMercadoPagoOrder(dataId);
  } catch {
    console.error('[mercadopago-webhook] transient error fetching order', {
      orderId: dataId,
    });
    return NextResponse.json(
      { error: 'order_verification_failed' },
      { status: 500 },
    );
  }

  if (!order.paid) {
    return NextResponse.json({
      received: true,
      verified: true,
      activated: false,
      reason: 'not_paid',
      orderId: order.orderId,
      status: order.status,
      paid: false,
    });
  }

  if (order.currency.trim().toUpperCase() !== 'BRL') {
    console.warn('[mercadopago-webhook] rejected non-BRL order', {
      orderId: order.orderId,
      currency: order.currency,
    });
    return NextResponse.json({
      received: true,
      verified: true,
      activated: false,
      reason: 'currency_mismatch',
      orderId: order.orderId,
    });
  }

  if (!order.inferredTier || !order.inferredDurationDays) {
    console.warn('[mercadopago-webhook] unrecognized plan reference', {
      orderId: order.orderId,
      externalReference: order.externalReference,
    });
    return NextResponse.json({
      received: true,
      verified: true,
      activated: false,
      reason: 'unrecognized_plan_reference',
      orderId: order.orderId,
    });
  }

  const expectedOffer = getBillingOffer(
    order.inferredTier,
    order.inferredDurationDays,
  );
  if (Math.abs(order.amountBrl - expectedOffer.amountBrl) >= 0.01) {
    console.warn('[mercadopago-webhook] amount mismatch', {
      orderId: order.orderId,
      expected: expectedOffer.amountFormattedApi,
      received: order.amountFormatted,
    });
    return NextResponse.json({
      received: true,
      verified: true,
      activated: false,
      reason: 'amount_mismatch',
      orderId: order.orderId,
    });
  }

  if (!isPaymentBotConfigured()) {
    console.error('[mercadopago-webhook] payment bot credentials missing', {
      orderId: order.orderId,
    });
    return NextResponse.json(
      { error: 'payment_bot_not_configured' },
      { status: 500 },
    );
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

    console.info('[mercadopago-webhook] processed verified Pix order', {
      orderId: order.orderId,
      outcome: activation.outcome,
      tier: activation.tier,
      durationDays: expectedOffer.durationDays,
      activationMode: 'auto_robot',
    });

    return NextResponse.json({
      received: true,
      verified: true,
      activated: activation.outcome === 'activated',
      alreadyActivated: activation.outcome === 'already_activated',
      activationMode: 'auto_robot',
      orderId: order.orderId,
      tier: activation.tier,
      durationDays: expectedOffer.durationDays,
      expiresAtMs: activation.expiresAtMs,
    });
  } catch (err) {
    if (err instanceof RobotActivationError && !err.retryable) {
      console.warn('[mercadopago-webhook] permanent activation skip', {
        orderId: order.orderId,
        code: err.code,
      });
      return NextResponse.json({
        received: true,
        verified: true,
        activated: false,
        reason: err.code,
        orderId: order.orderId,
      });
    }

    const errCode =
      err && typeof err === 'object' && 'code' in err
        ? String((err as { code?: unknown }).code ?? 'unknown')
        : 'unknown';
    console.error('[mercadopago-webhook] temporary activation error', {
      orderId: order.orderId,
      code: errCode,
    });
    return NextResponse.json(
      { error: 'activation_temporary_failure' },
      { status: 500 },
    );
  }
}
