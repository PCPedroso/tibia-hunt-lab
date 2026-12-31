import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DAY_MS } from '@/lib/billing';
import type { NormalizedPixOrder } from '@/lib/server/mercadopago';

const mocks = vi.hoisted(() => ({
  verifyUserRequest: vi.fn(),
  isAdminActor: vi.fn(),
  isMercadoPagoConfigured: vi.fn(() => true),
  isValidMercadoPagoOrderId: vi.fn((id: string) => /^[A-Za-z0-9_-]{4,80}$/.test(id)),
  fetchMercadoPagoOrder: vi.fn(),
  refundMercadoPagoOrder: vi.fn(),
  isPaymentBotConfigured: vi.fn(() => true),
  lookupLegacyPixOrderOwner: vi.fn(),
  processVerifiedMercadoPagoOrder: vi.fn(),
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
    isAdminActor: mocks.isAdminActor,
  };
});

vi.mock('@/lib/server/mercadopago', () => {
  class MercadoPagoApiError extends Error {
    readonly status: number;
    readonly codes: string[];
    constructor(message: string, status: number, codes: string[] = []) {
      super(message);
      this.name = 'MercadoPagoApiError';
      this.status = status;
      this.codes = codes;
    }
  }
  return {
    MercadoPagoApiError,
    isMercadoPagoConfigured: mocks.isMercadoPagoConfigured,
    isValidMercadoPagoOrderId: mocks.isValidMercadoPagoOrderId,
    fetchMercadoPagoOrder: mocks.fetchMercadoPagoOrder,
    refundMercadoPagoOrder: mocks.refundMercadoPagoOrder,
  };
});

vi.mock('@/lib/server/firebase-robot', () => ({
  isPaymentBotConfigured: mocks.isPaymentBotConfigured,
  lookupLegacyPixOrderOwner: mocks.lookupLegacyPixOrderOwner,
  processVerifiedMercadoPagoOrder: mocks.processVerifiedMercadoPagoOrder,
}));

import { GET } from '@/app/api/payments/[id]/route';
import { POST as REFUND_POST } from '@/app/api/payments/[id]/refund/route';
import { MercadoPagoApiError } from '@/lib/server/mercadopago';

function makeOrder(overrides: Partial<NormalizedPixOrder> = {}): NormalizedPixOrder {
  return {
    orderId: 'ORD_TEST_123456',
    externalReference: 'thl_pro_30d_USER_OWNER_1234567890_abcd1234',
    status: 'processed',
    statusDetail: 'accredited',
    paid: true,
    refunded: false,
    refundedAmount: 0,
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
    payerEmail: 'buyer@example.com',
    description: 'Tibia HuntLab PRO (30 dias)',
    paymentId: 'PAY_123',
    paymentMethodId: 'pix',
    inferredTier: 'pro',
    inferredDurationDays: 30,
    inferredUserId: 'USER_OWNER_1234567890',
    ...overrides,
  };
}

describe('GET /api/payments/[id]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUserRequest.mockResolvedValue({
      uid: 'USER_OWNER_1234567890',
      email: 'buyer@example.com',
    });
    mocks.isAdminActor.mockResolvedValue({ isAdmin: false });
    mocks.isMercadoPagoConfigured.mockReturnValue(true);
    mocks.isPaymentBotConfigured.mockReturnValue(true);
    mocks.fetchMercadoPagoOrder.mockResolvedValue(makeOrder());
  });

  it('forbids access when requester is neither owner nor admin', async () => {
    mocks.verifyUserRequest.mockResolvedValue({
      uid: 'OTHER_USER_999',
      email: 'other@example.com',
    });
    const res = await GET(
      new NextRequest('http://localhost:3000/api/payments/ORD_TEST_123456'),
      { params: Promise.resolve({ id: 'ORD_TEST_123456' }) },
    );
    expect(res.status).toBe(403);
    expect(mocks.processVerifiedMercadoPagoOrder).not.toHaveBeenCalled();
  });

  it('auto-activates paid order during polling and returns activation metadata', async () => {
    const expiresAtMs = Date.now() + 30 * DAY_MS;
    mocks.processVerifiedMercadoPagoOrder.mockResolvedValue({
      status: 'activated',
      orderId: 'ORD_TEST_123456',
      userId: 'USER_OWNER_1234567890',
      tier: 'pro',
      durationDays: 30,
      expiresAtMs,
    });

    const res = await GET(
      new NextRequest('http://localhost:3000/api/payments/ORD_TEST_123456'),
      { params: Promise.resolve({ id: 'ORD_TEST_123456' }) },
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.activated).toBe(true);
    expect(body.activationStatus).toBe('activated');
    expect(body.planTier).toBe('pro');
    expect(body.expiresAtMs).toBe(expiresAtMs);
  });

  it('returns 200 with activationStatus error when bot sync throws transiently', async () => {
    mocks.processVerifiedMercadoPagoOrder.mockRejectedValue(
      Object.assign(new Error('firestore down'), { code: 'unavailable' }),
    );

    const res = await GET(
      new NextRequest('http://localhost:3000/api/payments/ORD_TEST_123456'),
      { params: Promise.resolve({ id: 'ORD_TEST_123456' }) },
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.paid).toBe(true);
    expect(body.activated).toBe(false);
    expect(body.activationStatus).toBe('error');
    expect(body.activationReason).toBe('bot_sync_error');
  });
});

describe('POST /api/payments/[id]/refund', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUserRequest.mockResolvedValue({
      uid: 'USER_OWNER_1234567890',
      email: 'buyer@example.com',
    });
    mocks.isAdminActor.mockResolvedValue({ isAdmin: false });
    mocks.isMercadoPagoConfigured.mockReturnValue(true);
    mocks.isPaymentBotConfigured.mockReturnValue(true);
    mocks.lookupLegacyPixOrderOwner.mockResolvedValue({
      ownerId: 'USER_OWNER_1234567890',
      payerEmail: 'buyer@example.com',
      activatedAtMs: Date.now() - 2 * DAY_MS,
      refundedAtMs: null,
    });
    mocks.fetchMercadoPagoOrder.mockResolvedValue(makeOrder());
  });

  it('forbids refund when requester is neither owner nor admin', async () => {
    mocks.verifyUserRequest.mockResolvedValue({
      uid: 'OTHER_USER_999',
      email: 'other@example.com',
    });
    const res = await REFUND_POST(
      new NextRequest('http://localhost:3000/api/payments/ORD_TEST_123456/refund', {
        method: 'POST',
      }),
      { params: Promise.resolve({ id: 'ORD_TEST_123456' }) },
    );
    expect(res.status).toBe(403);
    expect(mocks.refundMercadoPagoOrder).not.toHaveBeenCalled();
  });

  it('rejects self-service refund after CDC Art. 49 7-day window with 409', async () => {
    mocks.lookupLegacyPixOrderOwner.mockResolvedValue({
      ownerId: 'USER_OWNER_1234567890',
      payerEmail: 'buyer@example.com',
      activatedAtMs: Date.now() - 8 * DAY_MS,
      refundedAtMs: null,
    });
    const res = await REFUND_POST(
      new NextRequest('http://localhost:3000/api/payments/ORD_TEST_123456/refund', {
        method: 'POST',
      }),
      { params: Promise.resolve({ id: 'ORD_TEST_123456' }) },
    );
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toBe('refund_window_expired');
    expect(mocks.refundMercadoPagoOrder).not.toHaveBeenCalled();
  });

  it('calls MP refund without forwarding reason and stores sanitized refundReason during rollback', async () => {
    const refundedOrder = makeOrder({
      status: 'refunded',
      statusDetail: 'refunded',
      paid: false,
      refunded: true,
      refundedAmount: 14.9,
    });
    mocks.refundMercadoPagoOrder.mockResolvedValue({
      outcome: 'refunded',
      order: refundedOrder,
    });
    mocks.processVerifiedMercadoPagoOrder.mockResolvedValue({
      status: 'rolled_back',
      orderId: 'ORD_TEST_123456',
      userId: 'USER_OWNER_1234567890',
      tier: 'free',
      durationDays: 30,
      expiresAtMs: null,
    });

    const res = await REFUND_POST(
      new NextRequest('http://localhost:3000/api/payments/ORD_TEST_123456/refund', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ reason: '  Arrependimento   de compra  ' }),
      }),
      { params: Promise.resolve({ id: 'ORD_TEST_123456' }) },
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.outcome).toBe('refunded');
    expect(body.refunded).toBe(true);
    expect(body.rollbackStatus).toBe('rolled_back');
    expect(body.planTier).toBe('free');
    expect(mocks.refundMercadoPagoOrder).toHaveBeenCalledWith('ORD_TEST_123456');
    expect(mocks.processVerifiedMercadoPagoOrder).toHaveBeenCalledWith(refundedOrder, {
      refundReason: 'Arrependimento de compra',
    });
  });

  it('returns already_refunded idempotently without calling MP refund again', async () => {
    const refundedOrder = makeOrder({
      status: 'refunded',
      statusDetail: 'refunded',
      paid: false,
      refunded: true,
      refundedAmount: 14.9,
    });
    mocks.fetchMercadoPagoOrder.mockResolvedValue(refundedOrder);
    mocks.processVerifiedMercadoPagoOrder.mockResolvedValue({
      status: 'already_refunded',
      orderId: 'ORD_TEST_123456',
      userId: 'USER_OWNER_1234567890',
      tier: 'free',
      durationDays: 30,
      expiresAtMs: null,
    });

    const res = await REFUND_POST(
      new NextRequest('http://localhost:3000/api/payments/ORD_TEST_123456/refund', {
        method: 'POST',
      }),
      { params: Promise.resolve({ id: 'ORD_TEST_123456' }) },
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.outcome).toBe('already_refunded');
    expect(body.refunded).toBe(true);
    expect(mocks.refundMercadoPagoOrder).not.toHaveBeenCalled();
  });

  it('returns friendly 422 message without leaking raw Mercado Pago error text', async () => {
    mocks.refundMercadoPagoOrder.mockRejectedValue(
      new MercadoPagoApiError('Post processing rejected the operation.', 422, [
        'unprocessable_entity',
      ]),
    );

    const res = await REFUND_POST(
      new NextRequest('http://localhost:3000/api/payments/ORD_TEST_123456/refund', {
        method: 'POST',
      }),
      { params: Promise.resolve({ id: 'ORD_TEST_123456' }) },
    );
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.error).toBe('order_refund_failed');
    expect(body.code).toBe('unprocessable_entity');
    expect(body.message).not.toContain('Post processing rejected');
  });
});
