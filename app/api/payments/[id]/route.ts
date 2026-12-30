import { NextRequest, NextResponse } from 'next/server';
import {
  AdminAuthError,
  isAdminActor,
  verifyUserRequest,
} from '@/lib/server/firebaseAdminAuth';
import {
  fetchMercadoPagoOrder,
  isMercadoPagoConfigured,
  isValidMercadoPagoOrderId,
} from '@/lib/server/mercadopago';
import { validateAndActivatePaidPixOrder } from '@/lib/server/pixActivation';
import { validateAndRevokeRefundedPixOrder } from '@/lib/server/pixRefund';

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

    const normStatus = order.status.trim().toLowerCase();
    const isRefundedOrChargedBack =
      normStatus === 'refunded' || normStatus === 'charged_back';

    if (isRefundedOrChargedBack) {
      const revocation = await validateAndRevokeRefundedPixOrder(order).catch(() => null);
      return NextResponse.json({
        orderId: order.orderId,
        status: order.status,
        statusDetail: order.statusDetail,
        paid: false,
        closed: true,
        cancelable: false,
        amountBrl: order.amountBrl,
        currency: order.currency,
        expiresAt: order.expiresAt,
        createdAt: order.createdAt,
        tier: order.inferredTier,
        durationDays: order.inferredDurationDays,
        activationMode: 'auto_robot',
        activated: false,
        alreadyActivated: false,
        activationStatus: 'not_paid',
        revoked: revocation?.revoked ?? false,
        alreadyRefunded: revocation?.alreadyRefunded ?? false,
        nextTier: revocation?.nextTier ?? null,
        nextExpiresAtMs: revocation?.nextExpiresAtMs ?? null,
        expiresAtMs: null,
      });
    }

    const activation = await validateAndActivatePaidPixOrder(order);
    if (activation.activationStatus === 'error' && activation.errCode) {
      console.error('[payments-status] bot activation failed softly', {
        orderId: order.orderId,
        code: activation.errCode,
      });
    }

    return NextResponse.json({
      orderId: order.orderId,
      status: order.status,
      statusDetail: order.statusDetail,
      paid: order.paid,
      closed: order.closed,
      cancelable: order.cancelable,
      amountBrl: order.amountBrl,
      currency: order.currency,
      expiresAt: order.expiresAt,
      createdAt: order.createdAt,
      tier: order.inferredTier,
      durationDays: order.inferredDurationDays,
      activationMode: activation.activationMode,
      activated: activation.activated,
      alreadyActivated: activation.alreadyActivated,
      activationStatus: activation.activationStatus,
      ...(activation.activationReason
        ? { activationReason: activation.activationReason }
        : {}),
      expiresAtMs: activation.expiresAtMs,
    });
  } catch {
    return NextResponse.json(
      { error: 'order_lookup_failed' },
      { status: 502 },
    );
  }
}
