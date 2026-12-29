import { NextRequest, NextResponse } from 'next/server';
import {
  AdminAuthError,
  verifyAdminRequest,
} from '@/lib/server/firebaseAdminAuth';
import {
  MercadoPagoApiError,
  isMercadoPagoConfigured,
  listMercadoPagoOrders,
} from '@/lib/server/mercadopago';

export async function GET(req: NextRequest) {
  try {
    await verifyAdminRequest(req);
  } catch (err) {
    if (err instanceof AdminAuthError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.status },
      );
    }
    return NextResponse.json(
      { error: 'Falha ao validar autenticação de administrador.' },
      { status: 401 },
    );
  }

  if (!isMercadoPagoConfigured()) {
    return NextResponse.json(
      {
        error: 'not_configured',
        orders: [],
      },
      { status: 503 },
    );
  }

  const rawDays = Number(req.nextUrl.searchParams.get('days') ?? '30');
  const days = Number.isFinite(rawDays)
    ? Math.min(30, Math.max(1, Math.floor(rawDays)))
    : 30;

  try {
    const orders = await listMercadoPagoOrders({ days, limit: 50 });
    return NextResponse.json({
      days,
      orders: orders.map((o) => ({
        orderId: o.orderId,
        externalReference: o.externalReference,
        status: o.status,
        statusDetail: o.statusDetail,
        paid: o.paid,
        closed: o.closed,
        cancelable: o.cancelable,
        amountBrl: o.amountBrl,
        currency: o.currency,
        createdAt: o.createdAt,
        expiresAt: o.expiresAt,
        payerEmail: o.payerEmail,
        description: o.description,
        paymentId: o.paymentId,
        paymentMethodId: o.paymentMethodId,
        ticketUrl: o.ticketUrl,
        tier: o.inferredTier,
        durationDays: o.inferredDurationDays,
      })),
    });
  } catch (err) {
    if (err instanceof MercadoPagoApiError) {
      console.error('[admin-pix-orders] list failed', {
        status: err.status,
        codes: err.codes,
        message: err.message,
      });
      return NextResponse.json(
        {
          error: 'mercadopago_list_failed',
          upstreamStatus: err.status,
          codes: err.codes,
          detail: err.message,
        },
        { status: err.status >= 400 && err.status < 500 ? 400 : 502 },
      );
    }
    console.error('[admin-pix-orders] unexpected list error');
    return NextResponse.json(
      { error: 'mercadopago_list_failed' },
      { status: 502 },
    );
  }
}
