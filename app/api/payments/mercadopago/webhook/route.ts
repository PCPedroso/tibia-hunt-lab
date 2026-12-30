import { NextRequest, NextResponse } from 'next/server';
import {
  fetchMercadoPagoOrder,
  isMercadoPagoConfigured,
  isMercadoPagoWebhookConfigured,
  isValidMercadoPagoOrderId,
  verifyMercadoPagoWebhookSignature,
} from '@/lib/server/mercadopago';
import { validateAndActivatePaidPixOrder } from '@/lib/server/pixActivation';
import { validateAndRevokeRefundedPixOrder } from '@/lib/server/pixRefund';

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

  const normStatus = order.status.trim().toLowerCase();
  if (normStatus === 'refunded' || normStatus === 'charged_back') {
    const revocation = await validateAndRevokeRefundedPixOrder(order);
    if (revocation.retryable) {
      console.error('[mercadopago-webhook] temporary revocation error', {
        orderId: order.orderId,
        code: revocation.errorCode ?? 'unknown',
      });
      return NextResponse.json(
        { error: 'revocation_temporary_failure' },
        { status: 500 },
      );
    }
    return NextResponse.json({
      received: true,
      verified: true,
      activated: false,
      revoked: revocation.revoked,
      alreadyRefunded: revocation.alreadyRefunded,
      orderId: order.orderId,
      status: order.status,
      paid: false,
      nextTier: revocation.nextTier,
      nextExpiresAtMs: revocation.nextExpiresAtMs,
    });
  }

  const result = await validateAndActivatePaidPixOrder(order);

  if (result.activationReason === 'not_paid') {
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

  if (result.activationReason === 'bot_not_configured') {
    console.error('[mercadopago-webhook] payment bot credentials missing', {
      orderId: order.orderId,
    });
    return NextResponse.json(
      { error: 'payment_bot_not_configured' },
      { status: 500 },
    );
  }

  if (result.retryable) {
    console.error('[mercadopago-webhook] temporary activation error', {
      orderId: order.orderId,
      code: result.errCode ?? result.activationReason ?? 'unknown',
    });
    return NextResponse.json(
      { error: 'activation_temporary_failure' },
      { status: 500 },
    );
  }

  if (!result.activated && !result.alreadyActivated) {
    console.warn('[mercadopago-webhook] permanent activation skip', {
      orderId: order.orderId,
      code: result.activationReason ?? 'unknown',
    });
    return NextResponse.json({
      received: true,
      verified: true,
      activated: false,
      reason: result.activationReason,
      orderId: order.orderId,
    });
  }

  console.info('[mercadopago-webhook] processed verified Pix order', {
    orderId: order.orderId,
    outcome: result.activationStatus,
    tier: result.tier,
    durationDays: result.durationDays,
    activationMode: result.activationMode,
  });

  return NextResponse.json({
    received: true,
    verified: true,
    activated: result.activated,
    alreadyActivated: result.alreadyActivated,
    activationMode: result.activationMode,
    orderId: order.orderId,
    tier: result.tier,
    durationDays: result.durationDays,
    expiresAtMs: result.expiresAtMs,
  });
}
