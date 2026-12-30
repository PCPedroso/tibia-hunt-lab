// @vitest-environment node
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DAY_MS } from '@/lib/billing';
import type { NormalizedPixOrder } from '@/lib/server/mercadopago';

const mocks = vi.hoisted(() => ({
  verifyUserRequest: vi.fn(),
  verifyAdminRequest: vi.fn(),
  isMercadoPagoConfigured: vi.fn(() => true),
  isValidMercadoPagoOrderId: vi.fn((id: string) => /^[A-Za-z0-9_-]{4,80}$/.test(id)),
  fetchMercadoPagoOrder: vi.fn(),
  listMercadoPagoOrders: vi.fn(),
  refundMercadoPagoOrder: vi.fn(),
  isPaymentBotConfigured: vi.fn(() => true),
  getPixOrderWithBot: vi.fn(),
  listPixOrdersByOwnerWithBot: vi.fn(),
  lookupLegacyPixOrderOwner: vi.fn(async () => null),
  revokePixOrderWithBot: vi.fn(),
}));

vi.mock('@/lib/server/firebaseAdminAuth', () => {
  class AdminAuthError extends Error {
    readonly status: number;
    constructor(message: string, status = 401) {
      super(message);
      this.name = 'AdminAuthError';
      this.status = status;
    }
  }
  return {
    AdminAuthError,
    verifyUserRequest: mocks.verifyUserRequest,
    verifyAdminRequest: mocks.verifyAdminRequest,
    isAdminActor: vi.fn(async () => ({ isAdmin: false, isRoot: false })),
  };
});

vi.mock('@/lib/server/mercadopago', async () => {
  const actual = await vi.importActual<typeof import('@/lib/server/mercadopago')>(
    '@/lib/server/mercadopago',
  );
  return {
    ...actual,
    isMercadoPagoConfigured: mocks.isMercadoPagoConfigured,
    isValidMercadoPagoOrderId: mocks.isValidMercadoPagoOrderId,
    fetchMercadoPagoOrder: mocks.fetchMercadoPagoOrder,
    listMercadoPagoOrders: mocks.listMercadoPagoOrders,
    refundMercadoPagoOrder: mocks.refundMercadoPagoOrder,
  };
});

vi.mock('@/lib/server/firebase-robot', () => {
  class RobotActivationError extends Error {
    readonly code: string;
    readonly retryable: boolean;
    constructor(code: string, message: string, retryable = false) {
      super(message);
      this.name = 'RobotActivationError';
      this.code = code;
      this.retryable = retryable;
    }
  }
  return {
    PAYMENT_BOT_ACTOR_LABEL: 'bot:mercadopago_pix',
    RobotActivationError,
    isPaymentBotConfigured: mocks.isPaymentBotConfigured,
    getPixOrderWithBot: mocks.getPixOrderWithBot,
    listPixOrdersByOwnerWithBot: mocks.listPixOrdersByOwnerWithBot,
    lookupLegacyPixOrderOwner: mocks.lookupLegacyPixOrderOwner,
    revokePixOrderWithBot: mocks.revokePixOrderWithBot,
  };
});

import { AdminAuthError } from '@/lib/server/firebaseAdminAuth';
import { GET as getMyOrders } from '@/app/api/payments/my-orders/route';
import { POST as userRefundOrder } from '@/app/api/payments/[id]/refund/route';
import { POST as adminRefundOrder } from '@/app/api/admin/pix-orders/[id]/refund/route';
import { validateAndRevokeRefundedPixOrder } from '@/lib/server/pixRefund';

function makeOrder(overrides: Partial<NormalizedPixOrder> = {}): NormalizedPixOrder {
  return {
    orderId: 'ORD_REF_API_01',
    externalReference: 'thl_pro_30d_OWNERUID12345678901234_a1b2c3d4',
    status: 'processed',
    statusDetail: 'accredited',
    paid: true,
    closed: false,
    cancelable: false,
    amountBrl: 14.9,
    amountFormatted: '14.90',
    currency: 'BRL',
    qrCode: null,
    qrCodeBase64: null,
    ticketUrl: null,
    expiresAt: null,
    createdAt: new Date(Date.now() - 2 * DAY_MS).toISOString(),
    payerEmail: 'owner@example.com',
    description: 'Tibia HuntLab PRO (30 dias)',
    paymentId: 'PAY_001',
    paymentMethodId: 'pix',
    inferredTier: 'pro',
    inferredDurationDays: 30,
    inferredUserId: 'OWNERUID12345678901234',
    ...overrides,
  };
}

describe('Pix refund & order history API routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isMercadoPagoConfigured.mockReturnValue(true);
    mocks.isPaymentBotConfigured.mockReturnValue(true);
    mocks.verifyUserRequest.mockResolvedValue({
      uid: 'OWNERUID12345678901234',
      email: 'owner@example.com',
      emailVerified: true,
    });
    mocks.verifyAdminRequest.mockResolvedValue({
      uid: 'ADMINUID12345678901234',
      email: 'pclpmarketing@gmail.com',
      emailVerified: true,
      isRoot: true,
    });
    mocks.fetchMercadoPagoOrder.mockResolvedValue(makeOrder());
    mocks.listMercadoPagoOrders.mockResolvedValue([]);
    mocks.getPixOrderWithBot.mockResolvedValue(null);
    mocks.listPixOrdersByOwnerWithBot.mockResolvedValue([]);
    mocks.refundMercadoPagoOrder.mockResolvedValue({
      outcome: 'refunded',
      refundId: 'MP_REF_001',
      refundStatus: 'refunded',
      order: makeOrder({ status: 'refunded', paid: false, closed: true }),
    });
    mocks.revokePixOrderWithBot.mockResolvedValue({
      outcome: 'revoked',
      orderId: 'ORD_REF_API_01',
      userId: 'OWNERUID12345678901234',
      nextTier: 'free',
      nextExpiresAtMs: null,
      remainingDaysAfter: 0,
      planUpdated: true,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('scopes GET /api/payments/my-orders strictly to the authenticated user UID', async () => {
    mocks.listMercadoPagoOrders.mockResolvedValue([
      makeOrder({ orderId: 'ORD_MINE' }),
      makeOrder({
        orderId: 'ORD_OTHER',
        inferredUserId: 'SOMEBODY_ELSE_UID_9999',
        payerEmail: 'other@example.com',
      }),
    ]);

    const res = await getMyOrders(new NextRequest('http://localhost:3000/api/payments/my-orders'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.refundWindowDays).toBe(7);
    expect(body.orders).toHaveLength(1);
    expect(body.orders[0].orderId).toBe('ORD_MINE');
    expect(body.orders[0].refundable).toBe(true);
  });

  it('blocks non-owner self-service refund with 403', async () => {
    mocks.verifyUserRequest.mockResolvedValue({
      uid: 'ATTACKER_UID_99999999',
      email: 'attacker@example.com',
      emailVerified: true,
    });
    const req = new NextRequest('http://localhost:3000/api/payments/ORD_REF_API_01/refund', {
      method: 'POST',
      body: JSON.stringify({ reason: 'Unauthorized' }),
    });
    const res = await userRefundOrder(req, { params: Promise.resolve({ id: 'ORD_REF_API_01' }) });
    expect(res.status).toBe(403);
    expect(mocks.refundMercadoPagoOrder).not.toHaveBeenCalled();
  });

  it('rejects self-service refund outside the 7-day window with 409', async () => {
    mocks.fetchMercadoPagoOrder.mockResolvedValue(
      makeOrder({ createdAt: new Date(Date.now() - 10 * DAY_MS).toISOString() }),
    );
    const req = new NextRequest('http://localhost:3000/api/payments/ORD_REF_API_01/refund', {
      method: 'POST',
    });
    const res = await userRefundOrder(req, { params: Promise.resolve({ id: 'ORD_REF_API_01' }) });
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toBe('refund_window_expired');
    expect(mocks.refundMercadoPagoOrder).not.toHaveBeenCalled();
  });

  it('processes owner self-service refund within 7 days and revokes plan via bot', async () => {
    const req = new NextRequest('http://localhost:3000/api/payments/ORD_REF_API_01/refund', {
      method: 'POST',
      body: JSON.stringify({ reason: 'Mudei de ideia' }),
    });
    const res = await userRefundOrder(req, { params: Promise.resolve({ id: 'ORD_REF_API_01' }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.refundId).toBe('MP_REF_001');
    expect(body.nextTier).toBe('free');
    expect(mocks.refundMercadoPagoOrder).toHaveBeenCalledWith('ORD_REF_API_01', {
      idempotencyKey: 'thl-refund-v2-ORD_REF_API_01',
    });
    expect(mocks.revokePixOrderWithBot).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: 'ORD_REF_API_01',
        refundedBy: 'owner@example.com',
        refundReason: 'Mudei de ideia',
      }),
    );
  });

  it('allows admin refund up to 180 days and rejects non-admins with 403', async () => {
    mocks.fetchMercadoPagoOrder.mockResolvedValue(
      makeOrder({ createdAt: new Date(Date.now() - 45 * DAY_MS).toISOString() }),
    );
    const req = new NextRequest('http://localhost:3000/api/admin/pix-orders/ORD_REF_API_01/refund', {
      method: 'POST',
      body: JSON.stringify({ reason: 'Suporte' }),
    });
    const okRes = await adminRefundOrder(req, {
      params: Promise.resolve({ id: 'ORD_REF_API_01' }),
    });
    expect(okRes.status).toBe(200);
    expect(mocks.refundMercadoPagoOrder).toHaveBeenCalledTimes(1);

    mocks.verifyAdminRequest.mockRejectedValueOnce(new AdminAuthError('Forbidden', 403));
    const deniedRes = await adminRefundOrder(req, {
      params: Promise.resolve({ id: 'ORD_REF_API_01' }),
    });
    expect(deniedRes.status).toBe(403);
  });

  it('reconciles externally refunded orders via validateAndRevokeRefundedPixOrder', async () => {
    const res = await validateAndRevokeRefundedPixOrder(
      makeOrder({ status: 'refunded', paid: false, closed: true }),
    );
    expect(res.revoked).toBe(true);
    expect(res.retryable).toBe(false);
    expect(mocks.revokePixOrderWithBot).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: 'ORD_REF_API_01',
        refundStatus: 'refunded',
      }),
    );
  });
});

describe('refundMercadoPagoOrder (real implementation with mocked fetch)', () => {
  const origToken = process.env.MP_ACCESS_TOKEN;

  beforeEach(() => {
    process.env.MP_ACCESS_TOKEN = 'test-mp-token';
  });

  afterEach(() => {
    if (origToken === undefined) delete process.env.MP_ACCESS_TOKEN;
    else process.env.MP_ACCESS_TOKEN = origToken;
    vi.unstubAllGlobals();
  });

  it('handles refunded, processing, already_refunded, and not_paid outcomes', async () => {
    const { refundMercadoPagoOrder } = await vi.importActual<
      typeof import('@/lib/server/mercadopago')
    >('@/lib/server/mercadopago');

    const paidPayload = {
      id: 'ORD_REAL_01',
      status: 'processed',
      total_amount: '14.90',
      currency: 'BRL',
      external_reference: 'thl_pro_30d_OWNERUID12345678901234_a1b2',
      transactions: { payments: [{ status: 'processed', status_detail: 'accredited' }] },
    };

    // Full immediate refund
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(paidPayload), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ...paidPayload,
            status: 'refunded',
            transactions: { refunds: [{ id: 'R_1', status: 'refunded' }] },
          }),
          { status: 200 },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);
    const full = await refundMercadoPagoOrder('ORD_REAL_01');
    expect(full.outcome).toBe('refunded');
    expect(full.refundId).toBe('R_1');
    const refundCallInit = fetchMock.mock.calls[1]?.[1] as RequestInit | undefined;
    expect(refundCallInit?.method).toBe('POST');
    expect(refundCallInit?.body).toBeUndefined();
    expect((refundCallInit?.headers as Record<string, string>)['X-Idempotency-Key']).toBe(
      'thl-refund-v2-ORD_REAL_01',
    );

    // Processing refund
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(new Response(JSON.stringify(paidPayload), { status: 200 }))
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              ...paidPayload,
              status: 'in_process',
              transactions: { refunds: [{ id: 'R_2', status: 'in_process' }] },
            }),
            { status: 200 },
          ),
        ),
    );
    const proc = await refundMercadoPagoOrder('ORD_REAL_01');
    expect(proc.outcome).toBe('processing');
    expect(proc.refundStatus).toBe('processing');

    // Already refunded
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(
        new Response(JSON.stringify({ ...paidPayload, status: 'refunded' }), { status: 200 }),
      ),
    );
    const dup = await refundMercadoPagoOrder('ORD_REAL_01');
    expect(dup.outcome).toBe('already_refunded');

    // Not paid
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ...paidPayload,
            status: 'action_required',
            transactions: { payments: [{ status: 'action_required' }] },
          }),
          { status: 200 },
        ),
      ),
    );
    const unpaid = await refundMercadoPagoOrder('ORD_REAL_01');
    expect(unpaid.outcome).toBe('not_paid');
  });
});
