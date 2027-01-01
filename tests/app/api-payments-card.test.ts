import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createMercadoPagoCardOrder,
  isMercadoPagoOrderClosed,
  isValidCardPaymentType,
  isValidCardToken,
  isValidPaymentMethodId,
  normalizeMercadoPagoOrder,
  sanitizePayerIdentification,
} from '@/lib/server/mercadopago';

const mocks = vi.hoisted(() => ({
  verifyUserRequest: vi.fn(),
  isPaymentBotConfigured: vi.fn(() => true),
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
  };
});

vi.mock('@/lib/server/firebase-robot', () => ({
  isPaymentBotConfigured: mocks.isPaymentBotConfigured,
  processVerifiedMercadoPagoOrder: mocks.processVerifiedMercadoPagoOrder,
}));

import { POST } from '@/app/api/payments/card/route';

function makeJsonRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost:3000/api/payments/card', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer fake-firebase-token',
    },
    body: JSON.stringify(body),
  });
}

describe('Mercado Pago Card Orders helpers & POST /api/payments/card', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.MP_ACCESS_TOKEN = 'APP_USR-test-token';
    process.env.MP_API_BASE_URL = 'https://api.mercadopago.com';
    mocks.verifyUserRequest.mockResolvedValue({
      uid: 'USER_OWNER_123456789012',
      email: 'buyer@example.com',
    });
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.unstubAllGlobals();
  });

  it('validates card tokens, methods, types, identifications, and rejected closed status', () => {
    expect(isValidCardToken('tok_1234567890abcdef')).toBe(true);
    expect(isValidCardToken('short')).toBe(false);
    expect(isValidCardToken('bad token!')).toBe(false);

    expect(isValidPaymentMethodId('visa')).toBe(true);
    expect(isValidPaymentMethodId('master')).toBe(true);
    expect(isValidPaymentMethodId('bad-id!')).toBe(false);

    expect(isValidCardPaymentType('credit_card')).toBe(true);
    expect(isValidCardPaymentType('debit_card')).toBe(true);
    expect(isValidCardPaymentType('bank_transfer')).toBe(false);

    expect(
      sanitizePayerIdentification({ type: 'cpf', number: '123.456.789-00' }),
    ).toEqual({ type: 'CPF', number: '12345678900' });
    expect(sanitizePayerIdentification({ type: 'cpf', number: '12' })).toBeUndefined();
    expect(isMercadoPagoOrderClosed('rejected')).toBe(true);

    const normalized = normalizeMercadoPagoOrder({
      id: 'ORD01CARD',
      status: 'processed',
      status_detail: 'accredited',
      total_amount: '29.90',
      currency: 'BRL',
      external_reference: 'thl_elite_30d_USER_OWNER_123456789012_abcd1234',
      transactions: {
        payments: [
          {
            id: 'PAY01CARD',
            status: 'processed',
            status_detail: 'accredited',
            payment_method: {
              id: 'master',
              type: 'credit_card',
              installments: 3,
            },
          },
        ],
      },
    });
    expect(normalized.paymentMethodId).toBe('master');
    expect(normalized.paymentTypeId).toBe('credit_card');
    expect(normalized.installments).toBe(3);
    expect(normalized.paid).toBe(true);
  });

  it('builds POST /v1/orders with server-side price, no root expiration_time, and forces debit installments to 1', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          id: 'ORD_DEBIT_123',
          status: 'processed',
          status_detail: 'accredited',
          total_amount: '14.90',
          currency: 'BRL',
          transactions: {
            payments: [
              {
                id: 'PAY_DEBIT_1',
                status: 'processed',
                status_detail: 'accredited',
                payment_method: { id: 'debvisa', type: 'debit_card', installments: 1 },
              },
            ],
          },
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    await createMercadoPagoCardOrder({
      tier: 'pro',
      durationDays: 30,
      payerEmail: 'buyer@example.com',
      userId: 'USER_OWNER_123456789012',
      token: 'tok_abcdef123456',
      paymentMethodId: 'debvisa',
      paymentTypeId: 'debit_card',
      installments: 6,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const payload = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(payload.processing_mode).toBe('automatic');
    expect(payload).not.toHaveProperty('expiration_time');
    expect(payload.total_amount).toBe('14.90');
    const payment = ((payload.transactions as { payments: Array<Record<string, unknown>> }).payments)[0];
    expect(payment.amount).toBe('14.90');
    expect(payment.payment_method).toEqual({
      id: 'debvisa',
      type: 'debit_card',
      token: 'tok_abcdef123456',
      installments: 1,
    });
  });

  it('rejects invalid payloads and ignores client-supplied amount before calling Mercado Pago', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const badTokenRes = await POST(
      makeJsonRequest({
        tier: 'pro',
        durationDays: 30,
        token: 'bad',
        paymentMethodId: 'visa',
        paymentTypeId: 'credit_card',
        installments: 1,
      }),
    );
    expect(badTokenRes.status).toBe(400);

    const badTypeRes = await POST(
      makeJsonRequest({
        tier: 'pro',
        durationDays: 30,
        token: 'tok_abcdef123456',
        paymentMethodId: 'pix',
        paymentTypeId: 'bank_transfer',
        installments: 1,
      }),
    );
    expect(badTypeRes.status).toBe(400);

    const badInstRes = await POST(
      makeJsonRequest({
        tier: 'pro',
        durationDays: 30,
        token: 'tok_abcdef123456',
        paymentMethodId: 'visa',
        paymentTypeId: 'credit_card',
        installments: 24,
      }),
    );
    expect(badInstRes.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('activates the user immediately via payment bot when Mercado Pago approves synchronously', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          id: 'ORD_CARD_OK_123',
          status: 'processed',
          status_detail: 'accredited',
          total_amount: '36.90',
          currency: 'BRL',
          external_reference: 'thl_pro_90d_USER_OWNER_123456789012_abcd1234',
          transactions: {
            payments: [
              {
                id: 'PAY_CARD_1',
                status: 'processed',
                status_detail: 'accredited',
                payment_method: { id: 'visa', type: 'credit_card', installments: 2 },
              },
            ],
          },
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    mocks.processVerifiedMercadoPagoOrder.mockResolvedValue({
      status: 'activated',
      orderId: 'ORD_CARD_OK_123',
      tier: 'pro',
      durationDays: 90,
      expiresAtMs: 1_900_000_000_000,
    });

    const res = await POST(
      makeJsonRequest({
        tier: 'pro',
        durationDays: 90,
        amount: 0.01, // tampered client amount must be ignored
        token: 'tok_abcdef123456',
        paymentMethodId: 'visa',
        paymentTypeId: 'credit_card',
        installments: 2,
        identification: { type: 'CPF', number: '123.456.789-00' },
      }),
    );

    expect(res.status).toBe(200);
    const json = (await res.json()) as Record<string, unknown>;
    expect(json.amountBrl).toBe(36.9);
    expect(json.paid).toBe(true);
    expect(json.activated).toBe(true);
    expect(json.activationStatus).toBe('activated');
    expect(json.paymentTypeId).toBe('credit_card');
    expect(json.installments).toBe(2);
    expect(mocks.processVerifiedMercadoPagoOrder).toHaveBeenCalledTimes(1);

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const sent = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(sent.total_amount).toBe('36.90');
  });

  it('returns closed declined status without calling bot when card is rejected', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          id: 'ORD_CARD_DECLINED',
          status: 'failed',
          status_detail: 'rejected_insufficient_amount',
          total_amount: '14.90',
          currency: 'BRL',
          transactions: {
            payments: [
              {
                id: 'PAY_CARD_2',
                status: 'failed',
                status_detail: 'rejected_insufficient_amount',
                payment_method: { id: 'master', type: 'credit_card', installments: 1 },
              },
            ],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await POST(
      makeJsonRequest({
        tier: 'pro',
        durationDays: 30,
        token: 'tok_abcdef123456',
        paymentMethodId: 'master',
        paymentTypeId: 'credit_card',
        installments: 1,
      }),
    );

    expect(res.status).toBe(200);
    const json = (await res.json()) as Record<string, unknown>;
    expect(json.paid).toBe(false);
    expect(json.closed).toBe(true);
    expect(json.statusDetail).toBe('rejected_insufficient_amount');
    expect(mocks.processVerifiedMercadoPagoOrder).not.toHaveBeenCalled();
  });
});
