import { NextRequest, NextResponse } from 'next/server';
import { REFUND_SELF_SERVICE_DAYS } from '@/lib/billing';
import {
  AdminAuthError,
  verifyUserRequest,
} from '@/lib/server/firebaseAdminAuth';
import {
  isMercadoPagoConfigured,
  isValidMercadoPagoOrderId,
} from '@/lib/server/mercadopago';
import { processPixRefund } from '@/lib/server/pixRefund';

export async function POST(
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
      { error: 'Autenticação necessária para solicitar reembolso.' },
      { status: 401 },
    );
  }

  if (!isMercadoPagoConfigured()) {
    return NextResponse.json({ error: 'not_configured' }, { status: 503 });
  }

  const { id } = await context.params;
  const orderId = (id ?? '').trim();
  if (!isValidMercadoPagoOrderId(orderId)) {
    return NextResponse.json({ error: 'invalid_order_id' }, { status: 400 });
  }

  let reason: string | null = null;
  try {
    const body = (await req.json()) as Record<string, unknown>;
    if (typeof body?.reason === 'string') {
      reason = body.reason.trim().slice(0, 200) || null;
    }
  } catch {
    // Optional JSON body
  }

  const result = await processPixRefund({
    orderId,
    actorUid: actor.uid,
    actorEmail: actor.email,
    isAdmin: false,
    maxWindowDays: REFUND_SELF_SERVICE_DAYS,
    reason,
    refundedByLabel: actor.email,
  });

  if (!result.ok) {
    return NextResponse.json(
      {
        error: result.code,
        message: result.message,
        ...(result.upstreamStatus ? { upstreamStatus: result.upstreamStatus } : {}),
        ...(result.codes?.length ? { codes: result.codes } : {}),
      },
      { status: result.status },
    );
  }

  return NextResponse.json(result);
}
