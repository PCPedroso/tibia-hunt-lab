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
import { isPaymentBotConfigured } from '@/lib/server/firebase-robot';
import {
  MercadoPagoApiError,
  createMercadoPagoPixOrder,
  fetchMercadoPagoOrder,
  isMercadoPagoConfigured,
  isValidMercadoPagoOrderId,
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
      { error: 'Autenticação necessária para gerar o Pix.' },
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
  const existingOrderId =
    typeof body.existingOrderId === 'string' ? body.existingOrderId.trim() : '';

  if (!isBillingTier(tier) || !isBillingDuration(durationDays)) {
    return NextResponse.json(
      { error: 'invalid_plan_selection' },
      { status: 400 },
    );
  }

  const payerEmail = actor.email;
  const userId = actor.uid;

  if (existingOrderId && isValidMercadoPagoOrderId(existingOrderId)) {
    try {
      const existing = await fetchMercadoPagoOrder(existingOrderId);
      const belongsToActor =
        existing.inferredUserId === userId ||
        (existing.inferredUserId === null && existing.payerEmail === payerEmail);

      if (belongsToActor && !existing.closed && !existing.paid) {
        return NextResponse.json(
          {
            error: 'active_order_exists',
            activeOrder: {
              orderId: existing.orderId,
              externalReference: existing.externalReference,
              tier: existing.inferredTier ?? tier,
              durationDays: existing.inferredDurationDays ?? durationDays,
              amountBrl: existing.amountBrl,
              status: existing.status,
              statusDetail: existing.statusDetail,
              paid: existing.paid,
              closed: existing.closed,
              cancelable: existing.cancelable,
              qrCode: existing.qrCode,
              qrCodeBase64: existing.qrCodeBase64,
              ticketUrl: existing.ticketUrl,
              expiresAt: existing.expiresAt,
            },
          },
          { status: 409 },
        );
      }
      if (belongsToActor && existing.paid) {
        return NextResponse.json(
          {
            error: 'existing_order_paid',
            activeOrder: {
              orderId: existing.orderId,
              externalReference: existing.externalReference,
              tier: existing.inferredTier ?? tier,
              durationDays: existing.inferredDurationDays ?? durationDays,
              amountBrl: existing.amountBrl,
              status: existing.status,
              statusDetail: existing.statusDetail,
              paid: existing.paid,
              closed: existing.closed,
              cancelable: false,
              qrCode: null,
              qrCodeBase64: null,
              ticketUrl: existing.ticketUrl,
              expiresAt: existing.expiresAt,
            },
          },
          { status: 409 },
        );
      }
    } catch {
      // If lookup fails transiently, continue safely without exposing upstream internals.
    }
  }

  const offer = getBillingOffer(tier, durationDays);

  try {
    const order = await createMercadoPagoPixOrder({
      tier: offer.tier,
      durationDays: offer.durationDays,
      payerEmail,
      userId,
    });

    return NextResponse.json({
      orderId: order.orderId,
      externalReference: order.externalReference,
      tier: offer.tier,
      durationDays: offer.durationDays,
      amountBrl: offer.amountBrl,
      status: order.status,
      statusDetail: order.statusDetail,
      paid: order.paid,
      closed: order.closed,
      cancelable: order.cancelable,
      qrCode: order.qrCode,
      qrCodeBase64: order.qrCodeBase64,
      ticketUrl: order.ticketUrl,
      expiresAt: order.expiresAt,
      activationMode: isPaymentBotConfigured() ? 'auto_robot' : 'manual_starter_tier',
    });
  } catch (err) {
    if (err instanceof MercadoPagoApiError) {
      console.error('[mercadopago-pix] order creation failed', {
        status: err.status,
        codes: err.codes,
        message: err.message,
      });
      return NextResponse.json(
        {
          error: 'mercadopago_order_failed',
          upstreamStatus: err.status,
          codes: err.codes,
          detail: err.message,
        },
        { status: err.status >= 400 && err.status < 500 ? 400 : 502 },
      );
    }
    console.error('[mercadopago-pix] unexpected order error');
    return NextResponse.json(
      { error: 'mercadopago_order_failed' },
      { status: 502 },
    );
  }
}
