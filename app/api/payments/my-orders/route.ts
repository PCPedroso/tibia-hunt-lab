import { NextRequest, NextResponse } from 'next/server';
import {
  REFUND_SELF_SERVICE_DAYS,
  computeRefundDeadlineMs,
  isWithinRefundWindow,
  type BillingDurationDays,
  type BillingTier,
} from '@/lib/billing';
import {
  AdminAuthError,
  verifyUserRequest,
} from '@/lib/server/firebaseAdminAuth';
import {
  isPaymentBotConfigured,
  listPixOrdersByOwnerWithBot,
  type BotPixOrderDoc,
} from '@/lib/server/firebase-robot';
import {
  isMercadoPagoConfigured,
  listMercadoPagoOrders,
  type NormalizedPixOrder,
} from '@/lib/server/mercadopago';

export interface MyPixOrderItem {
  orderId: string;
  tier: BillingTier | null;
  durationDays: BillingDurationDays | null;
  amountBrl: number;
  status: string;
  statusDetail: string;
  paid: boolean;
  closed: boolean;
  createdAtMs: number | null;
  activatedAtMs: number | null;
  refundedAtMs: number | null;
  refundId: string | null;
  refundStatus: 'refunded' | 'processing' | 'charged_back' | 'failed' | null;
  refundReason: string | null;
  refundDeadlineMs: number | null;
  refundable: boolean;
  refundWindowDays: number;
}

export async function GET(req: NextRequest) {
  let actor;
  try {
    actor = await verifyUserRequest(req);
  } catch (err) {
    if (err instanceof AdminAuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: 'Autenticação necessária para listar seus pedidos.' },
      { status: 401 },
    );
  }

  const mpConfigured = isMercadoPagoConfigured();
  const botConfigured = isPaymentBotConfigured();

  const [mpOrdersSettled, firestoreOrdersSettled] = await Promise.allSettled([
    mpConfigured ? listMercadoPagoOrders({ days: 30, limit: 50 }) : Promise.resolve([] as NormalizedPixOrder[]),
    botConfigured ? listPixOrdersByOwnerWithBot(actor.uid) : Promise.resolve([] as BotPixOrderDoc[]),
  ]);

  const mpAll = mpOrdersSettled.status === 'fulfilled' ? mpOrdersSettled.value : [];
  const fsOrders = firestoreOrdersSettled.status === 'fulfilled' ? firestoreOrdersSettled.value : [];

  if (!mpConfigured && !botConfigured) {
    return NextResponse.json({ orders: [], refundWindowDays: REFUND_SELF_SERVICE_DAYS });
  }

  const fsById = new Map<string, BotPixOrderDoc>();
  for (const doc of fsOrders) {
    if (doc.ownerId === actor.uid) {
      fsById.set(doc.orderId, doc);
    }
  }

  // Strictly keep only orders belonging to this authenticated user.
  const ownMpById = new Map<string, NormalizedPixOrder>();
  for (const order of mpAll) {
    const fsMatch = fsById.get(order.orderId);
    const belongsToActor =
      order.inferredUserId === actor.uid ||
      Boolean(fsMatch && fsMatch.ownerId === actor.uid) ||
      (order.inferredUserId === null &&
        order.payerEmail !== null &&
        order.payerEmail === actor.email);
    if (belongsToActor) {
      ownMpById.set(order.orderId, order);
    }
  }

  const allIds = new Set<string>([...fsById.keys(), ...ownMpById.keys()]);
  const nowMs = Date.now();
  const merged: MyPixOrderItem[] = [];

  for (const orderId of allIds) {
    const mp = ownMpById.get(orderId);
    const fs = fsById.get(orderId);

    const mpCreatedMs = mp?.createdAt ? Date.parse(mp.createdAt) : NaN;
    const createdAtMs =
      (Number.isFinite(mpCreatedMs) ? mpCreatedMs : null) ?? fs?.createdAtMs ?? null;
    const activatedAtMs = fs?.activatedAtMs ?? null;
    const normMpStatus = mp?.status.trim().toLowerCase() ?? '';
    const isMpRefundedOrChargedBack =
      normMpStatus === 'refunded' || normMpStatus === 'charged_back';

    const refundStatus: MyPixOrderItem['refundStatus'] =
      fs?.refundStatus ??
      (normMpStatus === 'refunded'
        ? 'refunded'
        : normMpStatus === 'charged_back'
          ? 'charged_back'
          : null);

    const paid = mp
      ? mp.paid
      : Boolean(activatedAtMs) && !refundStatus;
    const closed = mp
      ? mp.closed
      : Boolean(refundStatus);
    const status = isMpRefundedOrChargedBack
      ? normMpStatus
      : mp?.status ?? (refundStatus ?? (activatedAtMs ? 'processed' : 'pending'));
    const statusDetail = mp?.statusDetail ?? '';
    const tier = mp?.inferredTier ?? fs?.tier ?? null;
    const durationDays = mp?.inferredDurationDays ?? fs?.durationDays ?? null;
    const amountBrl = mp?.amountBrl ?? fs?.amountBrl ?? 0;

    const referenceMs = activatedAtMs ?? createdAtMs;
    const refundDeadlineMs = paid ? computeRefundDeadlineMs(referenceMs, REFUND_SELF_SERVICE_DAYS) : null;
    const refundable =
      paid &&
      !closed &&
      !refundStatus &&
      Boolean(tier) &&
      Boolean(durationDays) &&
      isWithinRefundWindow(referenceMs, REFUND_SELF_SERVICE_DAYS, nowMs);

    merged.push({
      orderId,
      tier,
      durationDays,
      amountBrl,
      status,
      statusDetail,
      paid,
      closed,
      createdAtMs,
      activatedAtMs,
      refundedAtMs: fs?.refundedAtMs ?? null,
      refundId: fs?.refundId ?? null,
      refundStatus,
      refundReason: fs?.refundReason ?? null,
      refundDeadlineMs,
      refundable,
      refundWindowDays: REFUND_SELF_SERVICE_DAYS,
    });
  }

  merged.sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));

  return NextResponse.json({
    orders: merged.slice(0, 50),
    refundWindowDays: REFUND_SELF_SERVICE_DAYS,
  });
}
