import { NextRequest, NextResponse } from 'next/server';
import { DAY_MS } from '@/lib/billing';
import {
  AdminAuthError,
  verifyUserRequest,
} from '@/lib/server/firebaseAdminAuth';
import {
  isPaymentBotConfigured,
  processVerifiedMercadoPagoOrder,
} from '@/lib/server/firebase-robot';
import {
  isMercadoPagoConfigured,
  listMercadoPagoOrders,
} from '@/lib/server/mercadopago';

const REFUND_WINDOW_DAYS = 7;

export async function GET(req: NextRequest) {
  let actor;
  try {
    actor = await verifyUserRequest(req);
  } catch (err) {
    if (err instanceof AdminAuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: 'Autenticação necessária para consultar seu histórico de pagamentos.' },
      { status: 401 },
    );
  }

  if (!isMercadoPagoConfigured()) {
    return NextResponse.json({ orders: [], syncedPlan: false });
  }

  try {
    const allOrders = await listMercadoPagoOrders({ days: 30, limit: 50 });
    const nowMs = Date.now();
    const matchedOrders = allOrders.filter(
      (order) =>
        order.inferredUserId === actor.uid ||
        (order.inferredUserId === null && order.payerEmail === actor.email),
    );

    let syncedPlan = false;
    if (isPaymentBotConfigured()) {
      const toReconcile = matchedOrders
        .filter((order) => order.paid || order.refunded)
        .slice(0, 5);
      if (toReconcile.length > 0) {
        const settled = await Promise.allSettled(
          toReconcile.map((order) => processVerifiedMercadoPagoOrder(order)),
        );
        for (const result of settled) {
          if (
            result.status === 'fulfilled' &&
            (result.value.status === 'activated' ||
              result.value.status === 'rolled_back')
          ) {
            syncedPlan = true;
          }
        }
      }
    }

    const ownOrders = matchedOrders.map((order) => {
      const createdMs = order.createdAt ? Date.parse(order.createdAt) : Number.NaN;
      const hasValidCreated = Number.isFinite(createdMs);
      const deadlineMs = hasValidCreated
        ? createdMs + REFUND_WINDOW_DAYS * DAY_MS
        : null;
      const refundEligible =
        order.paid &&
        !order.refunded &&
        deadlineMs !== null &&
        nowMs <= deadlineMs;

      return {
        orderId: order.orderId,
        status: order.status,
        statusDetail: order.statusDetail,
        paid: order.paid,
        refunded: order.refunded,
        refundedAmount: order.refundedAmount,
        closed: order.closed,
        amountBrl: order.amountBrl,
        currency: order.currency,
        createdAt: order.createdAt,
        tier: order.inferredTier,
        durationDays: order.inferredDurationDays,
        paymentMethodId: order.paymentMethodId,
        paymentTypeId: order.paymentTypeId ?? null,
        installments: order.installments ?? null,
        refundEligible,
        refundDeadlineIso: deadlineMs ? new Date(deadlineMs).toISOString() : null,
      };
    });

    return NextResponse.json({ orders: ownOrders, syncedPlan });
  } catch (err) {
    console.error('[payments-history] failed to load user orders', {
      uid: actor.uid,
      message: err instanceof Error ? err.message : 'unknown',
    });
    return NextResponse.json(
      { error: 'history_lookup_failed' },
      { status: 502 },
    );
  }
}
