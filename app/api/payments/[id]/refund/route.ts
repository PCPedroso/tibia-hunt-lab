import { NextRequest, NextResponse } from 'next/server';
import { DAY_MS } from '@/lib/billing';
import {
  AdminAuthError,
  isAdminActor,
  verifyUserRequest,
} from '@/lib/server/firebaseAdminAuth';
import {
  isPaymentBotConfigured,
  lookupLegacyPixOrderOwner,
  processVerifiedMercadoPagoOrder,
} from '@/lib/server/firebase-robot';
import {
  MercadoPagoApiError,
  fetchMercadoPagoOrder,
  isMercadoPagoConfigured,
  isValidMercadoPagoOrderId,
  refundMercadoPagoOrder,
} from '@/lib/server/mercadopago';

const REFUND_WINDOW_DAYS = 7;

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
    return NextResponse.json(
      { error: 'not_configured', message: 'Pagamentos temporariamente indisponíveis.' },
      { status: 503 },
    );
  }

  const { id } = await context.params;
  const orderId = (id ?? '').trim();
  if (!isValidMercadoPagoOrderId(orderId)) {
    return NextResponse.json(
      { error: 'invalid_order_id', message: 'ID do pedido inválido.' },
      { status: 400 },
    );
  }

  let reason: string | null = null;
  try {
    const body = (await req.json()) as Record<string, unknown>;
    if (typeof body.reason === 'string') {
      const cleaned = body.reason.trim().replace(/\s+/g, ' ').slice(0, 200);
      reason = cleaned.length > 0 ? cleaned : null;
    }
  } catch {
    // Optional body — ignore empty or non-JSON request body.
  }

  try {
    const current = await fetchMercadoPagoOrder(orderId);
    const isOwner =
      current.inferredUserId === actor.uid ||
      (current.inferredUserId === null && current.payerEmail === actor.email);

    let isAdmin = false;
    if (!isOwner) {
      const role = await isAdminActor(actor);
      isAdmin = role.isAdmin;
      if (!isAdmin) {
        return NextResponse.json(
          { error: 'forbidden', message: 'Você não tem permissão para reembolsar este pedido.' },
          { status: 403 },
        );
      }
    }

    if (current.currency.trim().toUpperCase() !== 'BRL') {
      return NextResponse.json(
        { error: 'currency_mismatch', message: 'Moeda do pedido inválida para estorno automático.' },
        { status: 409 },
      );
    }

    if (current.refunded) {
      let rollbackStatus: string | undefined;
      let nextTier: string | undefined;
      let expiresAtMs: number | null = null;
      if (isPaymentBotConfigured()) {
        try {
          const res = await processVerifiedMercadoPagoOrder(current, {
            refundReason: reason,
          });
          rollbackStatus = res.status;
          nextTier = res.tier;
          expiresAtMs = res.expiresAtMs ?? null;
        } catch (err) {
          const code =
            err && typeof err === 'object' && 'code' in err
              ? String((err as { code?: unknown }).code ?? 'unknown')
              : 'unknown';
          console.error('[mercadopago-refund] already-refunded rollback failed', {
            orderId,
            code,
          });
          rollbackStatus = 'rollback_error';
        }
      }
      return NextResponse.json({
        outcome: 'already_refunded',
        orderId: current.orderId,
        status: 'refunded',
        refunded: true,
        rollbackStatus,
        planTier: nextTier,
        expiresAtMs,
      });
    }

    if (!current.paid) {
      return NextResponse.json(
        {
          error: 'order_not_paid',
          message: 'Apenas pedidos pagos podem ser reembolsados.',
        },
        { status: 409 },
      );
    }

    // Enforce CDC Art. 49 (7 calendar days) for self-service buyer refunds.
    if (!isAdmin) {
      let referenceMs: number | null = null;
      if (isPaymentBotConfigured()) {
        const meta = await lookupLegacyPixOrderOwner(orderId).catch(() => null);
        if (meta?.activatedAtMs) referenceMs = meta.activatedAtMs;
      }
      if (!referenceMs && current.createdAt) {
        const parsed = Date.parse(current.createdAt);
        if (Number.isFinite(parsed)) referenceMs = parsed;
      }
      if (referenceMs && Date.now() > referenceMs + REFUND_WINDOW_DAYS * DAY_MS) {
        return NextResponse.json(
          {
            error: 'refund_window_expired',
            message: 'O prazo de 7 dias corridos para reembolso automático expirou.',
          },
          { status: 409 },
        );
      }
    }

    const result = await refundMercadoPagoOrder(orderId);
    if (result.outcome === 'not_paid') {
      return NextResponse.json(
        {
          error: 'order_not_paid',
          message: 'Apenas pedidos pagos podem ser reembolsados.',
        },
        { status: 409 },
      );
    }

    let rollbackStatus = 'manual_required';
    let nextTier: string | undefined;
    let expiresAtMs: number | null = null;

    if (isPaymentBotConfigured()) {
      try {
        const processed = await processVerifiedMercadoPagoOrder(result.order, {
          refundReason: reason,
        });
        rollbackStatus = processed.status;
        nextTier = processed.tier;
        expiresAtMs = processed.expiresAtMs ?? null;
        if (
          rollbackStatus !== 'rolled_back' &&
          rollbackStatus !== 'already_refunded'
        ) {
          console.warn('[mercadopago-refund] rollback skipped after MP refund', {
            orderId,
            rollbackStatus,
          });
        }
      } catch (err) {
        const code =
          err && typeof err === 'object' && 'code' in err
            ? String((err as { code?: unknown }).code ?? 'unknown')
            : 'unknown';
        console.error('[mercadopago-refund] rollback failed after MP refund', {
          orderId,
          code,
        });
        rollbackStatus = 'rollback_error';
      }
    }

    return NextResponse.json({
      outcome: result.outcome,
      orderId: result.order.orderId,
      status: 'refunded',
      refunded: true,
      refundedAmount: result.order.refundedAmount || current.amountBrl,
      rollbackStatus,
      planTier: nextTier,
      expiresAtMs,
    });
  } catch (err) {
    if (err instanceof MercadoPagoApiError) {
      console.error('[mercadopago-refund] upstream refund rejected', {
        orderId,
        status: err.status,
        codes: err.codes,
        xRequestId: err.xRequestId ?? null,
        message: err.message,
      });
      const friendlyMessage =
        err.status === 422
          ? 'O provedor de pagamento recusou o estorno automático para este pedido. Tente novamente mais tarde ou fale com o suporte.'
          : err.status === 409
            ? 'Este pedido já está em processo de estorno ou não permite reembolso no status atual.'
            : 'Não foi possível concluir o reembolso agora. Tente novamente em instantes.';
      return NextResponse.json(
        {
          error: 'order_refund_failed',
          code: err.codes[0] ?? `http_${err.status}`,
          xRequestId: err.xRequestId ?? null,
          message: friendlyMessage,
        },
        { status: err.status >= 400 && err.status < 500 ? 422 : 502 },
      );
    }
    console.error('[mercadopago-refund] unexpected refund error', { orderId });
    return NextResponse.json(
      {
        error: 'order_refund_failed',
        message: 'Não foi possível concluir o reembolso agora. Tente novamente em instantes.',
      },
      { status: 502 },
    );
  }
}
