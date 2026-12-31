import { NextRequest, NextResponse } from 'next/server';
import {
  isPaymentBotConfigured,
  processVerifiedMercadoPagoOrder,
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

  if (!order.paid && !order.refunded) {
    return NextResponse.json({
      received: true,
      verified: true,
      activated: false,
      refunded: false,
      reason: 'not_paid',
      orderId: order.orderId,
      status: order.status,
      paid: false,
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
    const result = await processVerifiedMercadoPagoOrder(order);

    if (
      result.status === 'currency_mismatch' ||
      result.status === 'unrecognized_plan_reference' ||
      result.status === 'amount_mismatch' ||
      result.status === 'missing_target_user' ||
      result.status === 'bot_uid_mismatch'
    ) {
      console.warn('[mercadopago-webhook] skipped order processing', {
        orderId: order.orderId,
        reason: result.status,
      });
      return NextResponse.json({
        received: true,
        verified: true,
        activated: false,
        refunded: order.refunded,
        reason: result.status,
        orderId: order.orderId,
      });
    }

    if (result.status === 'rolled_back' || result.status === 'already_refunded') {
      console.info('[mercadopago-webhook] processed verified Pix refund', {
        orderId: order.orderId,
        outcome: result.status,
        nextTier: result.tier,
        activationMode: 'auto_robot',
      });
      return NextResponse.json({
        received: true,
        verified: true,
        activated: false,
        refunded: true,
        refundRolledBack: result.status === 'rolled_back',
        alreadyRefunded: result.status === 'already_refunded',
        activationMode: 'auto_robot',
        orderId: order.orderId,
        tier: result.tier,
        durationDays: result.durationDays,
        expiresAtMs: result.expiresAtMs ?? null,
      });
    }

    console.info('[mercadopago-webhook] processed verified Pix order', {
      orderId: order.orderId,
      outcome: result.status,
      tier: result.tier,
      durationDays: result.durationDays,
      activationMode: 'auto_robot',
    });

    return NextResponse.json({
      received: true,
      verified: true,
      activated: result.status === 'activated',
      alreadyActivated: result.status === 'already_activated',
      activationMode: 'auto_robot',
      orderId: order.orderId,
      tier: result.tier,
      durationDays: result.durationDays,
      expiresAtMs: result.expiresAtMs ?? null,
    });
  } catch (err) {
    const errCode =
      err && typeof err === 'object' && 'code' in err
        ? String((err as { code?: unknown }).code ?? 'unknown')
        : 'unknown';
    console.error('[mercadopago-webhook] temporary processing error', {
      orderId: order.orderId,
      code: errCode,
    });
    return NextResponse.json(
      { error: 'activation_temporary_failure' },
      { status: 500 },
    );
  }
}
