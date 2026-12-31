import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NormalizedPixOrder } from '@/lib/server/mercadopago';

const mocks = vi.hoisted(() => ({
  isMercadoPagoConfigured: vi.fn(() => true),
  isMercadoPagoWebhookConfigured: vi.fn(() => true),
  isValidMercadoPagoOrderId: vi.fn((id: string) => /^[A-Za-z0-9_-]{4,80}$/.test(id)),
  verifyMercadoPagoWebhookSignature: vi.fn(() => true),
  fetchMercadoPagoOrder: vi.fn(),
  isPaymentBotConfigured: vi.fn(() => true),
  processVerifiedMercadoPagoOrder: vi.fn(),
}));

vi.mock('@/lib/server/mercadopago', () => ({
  isMercadoPagoConfigured: mocks.isMercadoPagoConfigured,
  isMercadoPagoWebhookConfigured: mocks.isMercadoPagoWebhookConfigured,
  isValidMercadoPagoOrderId: mocks.isValidMercadoPagoOrderId,
  verifyMercadoPagoWebhookSignature: mocks.verifyMercadoPagoWebhookSignature,
  fetchMercadoPagoOrder: mocks.fetchMercadoPagoOrder,
}));

vi.mock('@/lib/server/firebase-robot', () => ({
  isPaymentBotConfigured: mocks.isPaymentBotConfigured,
  processVerifiedMercadoPagoOrder: mocks.processVerifiedMercadoPagoOrder,
}));

import { POST } from '@/app/api/payments/mercadopago/webhook/route';

function makeOrder(overrides: Partial<NormalizedPixOrder> = {}): NormalizedPixOrder {
  return {
    orderId: 'ORD_TEST_123456',
    externalReference: 'thl_pro_30d_USER123456789012345678_abcd1234',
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
    createdAt: '2026-12-28T19:42:00.000Z',
    payerEmail: 'buyer@example.com',
    description: 'Tibia HuntLab PRO (30 dias)',
    paymentId: 'PAY_123',
    paymentMethodId: 'pix',
    inferredTier: 'pro',
    inferredDurationDays: 30,
    inferredUserId: 'USER123456789012345678',
    ...overrides,
  };
}

function makeRequest(orderId = 'ORD_TEST_123456'): NextRequest {
  return new NextRequest(
    `http://localhost:3000/api/payments/mercadopago/webhook?data.id=${encodeURIComponent(orderId)}`,
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-signature': 'ts=1700000000,v1=' + 'a'.repeat(64),
        'x-request-id': 'req-1',
      },
      body: JSON.stringify({ data: { id: orderId } }),
    },
  );
}

describe('POST /api/payments/mercadopago/webhook', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isMercadoPagoConfigured.mockReturnValue(true);
    mocks.isMercadoPagoWebhookConfigured.mockReturnValue(true);
    mocks.verifyMercadoPagoWebhookSignature.mockReturnValue(true);
    mocks.isPaymentBotConfigured.mockReturnValue(true);
    mocks.fetchMercadoPagoOrder.mockResolvedValue(makeOrder());
    mocks.processVerifiedMercadoPagoOrder.mockResolvedValue({
      status: 'activated',
      orderId: 'ORD_TEST_123456',
      userId: 'USER123456789012345678',
      tier: 'pro',
      durationDays: 30,
      expiresAtMs: Date.now() + 30 * 86400_000,
    });
  });

  it('rejects invalid HMAC signature with 401', async () => {
    mocks.verifyMercadoPagoWebhookSignature.mockReturnValue(false);
    const res = await POST(makeRequest());
    expect(res.status).toBe(401);
    expect(mocks.fetchMercadoPagoOrder).not.toHaveBeenCalled();
  });

  it('returns 500 on transient Mercado Pago lookup failure so MP retries', async () => {
    mocks.fetchMercadoPagoOrder.mockRejectedValue(new Error('network timeout'));
    const res = await POST(makeRequest());
    expect(res.status).toBe(500);
    expect(mocks.processVerifiedMercadoPagoOrder).not.toHaveBeenCalled();
  });

  it('ignores non-paid and non-refunded orders without calling the bot', async () => {
    mocks.fetchMercadoPagoOrder.mockResolvedValue(
      makeOrder({
        paid: false,
        refunded: false,
        status: 'pending',
        statusDetail: 'waiting_transfer',
      }),
    );
    const res = await POST(makeRequest());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.activated).toBe(false);
    expect(body.refunded).toBe(false);
    expect(body.reason).toBe('not_paid');
    expect(mocks.processVerifiedMercadoPagoOrder).not.toHaveBeenCalled();
  });

  it('skips order activation when processor reports amount_mismatch', async () => {
    mocks.processVerifiedMercadoPagoOrder.mockResolvedValue({
      status: 'amount_mismatch',
      orderId: 'ORD_TEST_123456',
    });
    const res = await POST(makeRequest());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.activated).toBe(false);
    expect(body.reason).toBe('amount_mismatch');
  });

  it('activates a valid paid order via processVerifiedMercadoPagoOrder', async () => {
    const order = makeOrder();
    mocks.fetchMercadoPagoOrder.mockResolvedValue(order);
    const res = await POST(makeRequest());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.activated).toBe(true);
    expect(body.activationMode).toBe('auto_robot');
    expect(body.tier).toBe('pro');
    expect(mocks.processVerifiedMercadoPagoOrder).toHaveBeenCalledWith(order);
  });

  it('handles duplicate paid webhooks idempotently when already activated', async () => {
    mocks.processVerifiedMercadoPagoOrder.mockResolvedValue({
      status: 'already_activated',
      orderId: 'ORD_TEST_123456',
      userId: 'USER123456789012345678',
      tier: 'pro',
      durationDays: 30,
      expiresAtMs: null,
    });
    const res = await POST(makeRequest());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.activated).toBe(false);
    expect(body.alreadyActivated).toBe(true);
  });

  it('rolls back plan when receiving a real order.refunded payload', async () => {
    const refundedOrder = makeOrder({
      orderId: 'ORDTST01MB1ZGWZTXYM4WGXRNVXCJSAF',
      status: 'refunded',
      statusDetail: 'refunded',
      paid: false,
      refunded: true,
      refundedAmount: 14.9,
      amountBrl: 14.9,
      amountFormatted: '14.90',
      currency: 'BRL',
    });
    mocks.fetchMercadoPagoOrder.mockResolvedValue(refundedOrder);
    mocks.processVerifiedMercadoPagoOrder.mockResolvedValue({
      status: 'rolled_back',
      orderId: 'ORDTST01MB1ZGWZTXYM4WGXRNVXCJSAF',
      userId: 'USER123456789012345678',
      tier: 'free',
      durationDays: 30,
      expiresAtMs: null,
    });

    const res = await POST(makeRequest('ORDTST01MB1ZGWZTXYM4WGXRNVXCJSAF'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.activated).toBe(false);
    expect(body.refunded).toBe(true);
    expect(body.refundRolledBack).toBe(true);
    expect(body.alreadyRefunded).toBe(false);
    expect(body.tier).toBe('free');
    expect(mocks.processVerifiedMercadoPagoOrder).toHaveBeenCalledWith(refundedOrder);
  });

  it('handles duplicate order.refunded webhooks idempotently', async () => {
    const refundedOrder = makeOrder({
      orderId: 'ORDTST01MB1ZGWZTXYM4WGXRNVXCJSAF',
      status: 'refunded',
      statusDetail: 'refunded',
      paid: false,
      refunded: true,
      refundedAmount: 14.9,
    });
    mocks.fetchMercadoPagoOrder.mockResolvedValue(refundedOrder);
    mocks.processVerifiedMercadoPagoOrder.mockResolvedValue({
      status: 'already_refunded',
      orderId: 'ORDTST01MB1ZGWZTXYM4WGXRNVXCJSAF',
      userId: 'USER123456789012345678',
      tier: 'free',
      durationDays: 30,
      expiresAtMs: null,
    });

    const res = await POST(makeRequest('ORDTST01MB1ZGWZTXYM4WGXRNVXCJSAF'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.refunded).toBe(true);
    expect(body.refundRolledBack).toBe(false);
    expect(body.alreadyRefunded).toBe(true);
  });

  it('returns 500 when payment bot credentials are missing', async () => {
    mocks.isPaymentBotConfigured.mockReturnValue(false);
    const res = await POST(makeRequest());
    expect(res.status).toBe(500);
    expect(mocks.processVerifiedMercadoPagoOrder).not.toHaveBeenCalled();
  });

  it('returns 500 when Firestore processing throws a transient error', async () => {
    mocks.processVerifiedMercadoPagoOrder.mockRejectedValue(
      Object.assign(new Error('unavailable'), { code: 'unavailable' }),
    );
    const res = await POST(makeRequest());
    expect(res.status).toBe(500);
  });
});
