import { NextRequest, NextResponse } from 'next/server';
import {
  AdminAuthError,
  verifyAdminRequest,
} from '@/lib/server/firebaseAdminAuth';
import {
  MercadoPagoApiError,
  cancelMercadoPagoOrder,
  isMercadoPagoConfigured,
  isValidMercadoPagoOrderId,
} from '@/lib/server/mercadopago';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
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
    const result = await cancelMercadoPagoOrder(orderId);
    return NextResponse.json({
      outcome: result.outcome,
      orderId: result.order.orderId,
      status: result.order.status,
      statusDetail: result.order.statusDetail,
      paid: result.order.paid,
      closed: result.order.closed,
      cancelable: result.order.cancelable,
    });
  } catch (err) {
    if (err instanceof MercadoPagoApiError) {
      console.error('[admin-pix-cancel] failed', {
        status: err.status,
        codes: err.codes,
        message: err.message,
      });
      return NextResponse.json(
        {
          error: 'order_cancel_failed',
          upstreamStatus: err.status,
          codes: err.codes,
        },
        { status: err.status >= 400 && err.status < 500 ? 400 : 502 },
      );
    }
    console.error('[admin-pix-cancel] unexpected error');
    return NextResponse.json(
      { error: 'order_cancel_failed' },
      { status: 502 },
    );
  }
}
