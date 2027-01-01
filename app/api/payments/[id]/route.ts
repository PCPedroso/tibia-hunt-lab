import { NextRequest, NextResponse } from 'next/server';
import {
  AdminAuthError,
  isAdminActor,
  verifyUserRequest,
} from '@/lib/server/firebaseAdminAuth';
import {
  isPaymentBotConfigured,
  processVerifiedMercadoPagoOrder,
} from '@/lib/server/firebase-robot';
import {
  fetchMercadoPagoOrder,
  isMercadoPagoConfigured,
  isValidMercadoPagoOrderId,
} from '@/lib/server/mercadopago';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  let actor;
  try {
    actor = await verifyUserRequest(req);
  } catch (err) {
    if (err instanceof AdminAuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: 'Autenticação necessária para consultar o pedido.' },
      { status: 401 },
    );
  }

  if (!isMercadoPagoConfigured()) {
    return NextResponse.json(
      { error: 'not_configured' },
      { status: 503 },
    );
  }

  const { id } = await context.params;
  const orderId = (id ?? '').trim();
  if (!isValidMercadoPagoOrderId(orderId)) {
    return NextResponse.json({ error: 'invalid_order_id' }, { status: 400 });
  }

  try {
    const order = await fetchMercadoPagoOrder(orderId);
    const isOwner =
      order.inferredUserId === actor.uid ||
      (order.inferredUserId === null && order.payerEmail === actor.email);

    if (!isOwner) {
      const role = await isAdminActor(actor);
      if (!role.isAdmin) {
        return NextResponse.json({ error: 'forbidden' }, { status: 403 });
      }
    }

    const botConfigured = isPaymentBotConfigured();
    const activationMode = botConfigured ? 'auto_robot' : 'manual_starter_tier';

    let activated = false;
    let alreadyActivated = false;
    let refundRolledBack = false;
    let alreadyRefunded = false;
    let activationStatus:
      | 'activated'
      | 'already_activated'
      | 'rolled_back'
      | 'already_refunded'
      | 'not_paid'
      | 'manual_required'
      | 'error' = order.paid || order.refunded ? 'manual_required' : 'not_paid';
    let activationReason: string | undefined;
    let expiresAtMs: number | null = null;
    let planTier: string | undefined;

    if (order.paid || order.refunded) {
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
          } else if (result.status === 'rolled_back') {
            refundRolledBack = true;
            activationStatus = 'rolled_back';
            expiresAtMs = result.expiresAtMs ?? null;
            planTier = result.tier;
          } else if (result.status === 'already_refunded') {
            alreadyRefunded = true;
            activationStatus = 'already_refunded';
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
          console.error('[payments-status] bot sync failed', { orderId, code });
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
      status: order.status,
      statusDetail: order.statusDetail,
      paid: order.paid,
      refunded: order.refunded,
      refundedAmount: order.refundedAmount,
      closed: order.closed,
      cancelable: order.cancelable,
      amountBrl: order.amountBrl,
      currency: order.currency,
      expiresAt: order.expiresAt,
      createdAt: order.createdAt,
      tier: order.inferredTier,
      durationDays: order.inferredDurationDays,
      paymentMethodId: order.paymentMethodId,
      paymentTypeId: order.paymentTypeId ?? null,
      installments: order.installments ?? null,
      activationMode,
      activated,
      alreadyActivated,
      refundRolledBack,
      alreadyRefunded,
      activationStatus,
      activationReason,
      expiresAtMs,
      planTier,
    });
  } catch {
    return NextResponse.json(
      { error: 'order_lookup_failed' },
      { status: 502 },
    );
  }
}
