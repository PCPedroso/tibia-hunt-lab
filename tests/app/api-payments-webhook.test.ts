// @vitest-environment node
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
  lookupLegacyPixOrderOwner: vi.fn(async () => null),
  activatePixOrderWithBot: vi.fn(),
}));

vi.mock('@/lib/server/mercadopago', () => ({
  isMercadoPagoConfigured: mocks.isMercadoPagoConfigured,
  isMercadoPagoWebhookConfigured: mocks.isMercadoPagoWebhookConfigured,
  isValidMercadoPagoOrderId: mocks.isValidMercadoPagoOrderId,
  verifyMercadoPagoWebhookSignature: mocks.verifyMercadoPagoWebhookSignature,
  fetchMercadoPagoOrder: mocks.fetchMercadoPagoOrder,
}));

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
    RobotActivationError,
    isPaymentBotConfigured: mocks.isPaymentBotConfigured,
    lookupLegacyPixOrderOwner: mocks.lookupLegacyPixOrderOwner,
    activatePixOrderWithBot: mocks.activatePixOrderWithBot,
  };
});

import { POST } from '@/app/api/payments/mercadopago/webhook/route';

function makeOrder(overrides: Partial<NormalizedPixOrder> = {}): NormalizedPixOrder {
  return {
    orderId: 'ORD_TEST_123456',
    externalReference: 'thl_pro_30d_USER123456789012345678_abcd1234',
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
    createdAt: null,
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
    mocks.lookupLegacyPixOrderOwner.mockResolvedValue(null);
    mocks.fetchMercadoPagoOrder.mockResolvedValue(makeOrder());
    mocks.activatePixOrderWithBot.mockResolvedValue({
      outcome: 'activated',
      orderId: 'ORD_TEST_123456',
      userId: 'USER123456789012345678',
      tier: 'pro',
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
    expect(mocks.activatePixOrderWithBot).not.toHaveBeenCalled();
  });

  it('ignores non-paid orders without calling the bot', async () => {
    mocks.fetchMercadoPagoOrder.mockResolvedValue(
      makeOrder({ paid: false, status: 'pending', statusDetail: 'waiting_transfer' }),
    );
    const res = await POST(makeRequest());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.activated).toBe(false);
    expect(body.reason).toBe('not_paid');
    expect(mocks.activatePixOrderWithBot).not.toHaveBeenCalled();
  });

  it('rejects non-BRL currency without activating', async () => {
    mocks.fetchMercadoPagoOrder.mockResolvedValue(makeOrder({ currency: 'USD' }));
    const res = await POST(makeRequest());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.activated).toBe(false);
    expect(body.reason).toBe('currency_mismatch');
    expect(mocks.activatePixOrderWithBot).not.toHaveBeenCalled();
  });

  it('rejects tampered amount that disagrees with lib/billing.ts', async () => {
    mocks.fetchMercadoPagoOrder.mockResolvedValue(
      makeOrder({ amountBrl: 1.0, amountFormatted: '1.00' }),
    );
    const res = await POST(makeRequest());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.activated).toBe(false);
    expect(body.reason).toBe('amount_mismatch');
    expect(mocks.activatePixOrderWithBot).not.toHaveBeenCalled();
  });

  it('activates a valid paid order via payment bot and returns auto_robot mode', async () => {
    const res = await POST(makeRequest());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.activated).toBe(true);
    expect(body.activationMode).toBe('auto_robot');
    expect(mocks.activatePixOrderWithBot).toHaveBeenCalledWith({
      orderId: 'ORD_TEST_123456',
      userId: 'USER123456789012345678',
      payerEmail: 'buyer@example.com',
      tier: 'pro',
      durationDays: 30,
      amountBrl: 14.9,
      externalReference: 'thl_pro_30d_USER123456789012345678_abcd1234',
    });
  });

  it('handles duplicate webhooks idempotently when already activated', async () => {
    mocks.activatePixOrderWithBot.mockResolvedValue({
      outcome: 'already_activated',
      orderId: 'ORD_TEST_123456',
      userId: 'USER123456789012345678',
      tier: 'pro',
      expiresAtMs: null,
    });
    const res = await POST(makeRequest());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.activated).toBe(false);
    expect(body.alreadyActivated).toBe(true);
  });

  it('returns 500 when payment bot credentials are missing', async () => {
    mocks.isPaymentBotConfigured.mockReturnValue(false);
    const res = await POST(makeRequest());
    expect(res.status).toBe(500);
    expect(mocks.activatePixOrderWithBot).not.toHaveBeenCalled();
  });

  it('returns 500 when Firestore activation throws a transient error', async () => {
    mocks.activatePixOrderWithBot.mockRejectedValue(
      Object.assign(new Error('unavailable'), { code: 'unavailable' }),
    );
    const res = await POST(makeRequest());
    expect(res.status).toBe(500);
  });

  it('returns 503 when MP credentials or webhook secret are not configured', async () => {
    mocks.isMercadoPagoWebhookConfigured.mockReturnValue(false);
    const res = await POST(makeRequest());
    expect(res.status).toBe(503);
    expect(mocks.fetchMercadoPagoOrder).not.toHaveBeenCalled();
  });

  it('returns 400 when data.id is missing or contains invalid characters', async () => {
    const req = new NextRequest(
      'http://localhost:3000/api/payments/mercadopago/webhook?data.id=../evil',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({}),
      },
    );
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('ignores paid orders with an unrecognized external_reference format', async () => {
    mocks.fetchMercadoPagoOrder.mockResolvedValue(
      makeOrder({
        externalReference: 'unrelated_order_ref',
        inferredTier: null,
        inferredDurationDays: null,
        inferredUserId: null,
      }),
    );
    const res = await POST(makeRequest());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.activated).toBe(false);
    expect(body.reason).toBe('unrecognized_plan_reference');
    expect(mocks.activatePixOrderWithBot).not.toHaveBeenCalled();
  });

  it('falls back to legacy pix_orders owner lookup when external_reference omits UID', async () => {
    mocks.fetchMercadoPagoOrder.mockResolvedValue(
      makeOrder({
        externalReference: 'thl_pro_30d_legacy1234',
        inferredUserId: null,
        payerEmail: null,
      }),
    );
    mocks.lookupLegacyPixOrderOwner.mockResolvedValue({
      ownerId: 'LEGACY_USER_UID_001',
      payerEmail: 'legacy@example.com',
    });

    const res = await POST(makeRequest());
    expect(res.status).toBe(200);
    expect(mocks.lookupLegacyPixOrderOwner).toHaveBeenCalledWith('ORD_TEST_123456');
    expect(mocks.activatePixOrderWithBot).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'LEGACY_USER_UID_001',
        payerEmail: 'legacy@example.com',
      }),
    );
  });

  it('returns 200 without retry when robot throws a non-retryable error', async () => {
    const { RobotActivationError } = await import('@/lib/server/firebase-robot');
    mocks.activatePixOrderWithBot.mockRejectedValue(
      new RobotActivationError('missing_target_user', 'No target UID', false),
    );
    const res = await POST(makeRequest());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.activated).toBe(false);
    expect(body.reason).toBe('missing_target_user');
  });
});
