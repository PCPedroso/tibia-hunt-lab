import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cancelMercadoPagoOrder,
  createMercadoPagoPixOrder,
  getMercadoPagoBaseUrl,
  listMercadoPagoOrders,
  normalizeMercadoPagoOrder,
} from '@/lib/server/mercadopago';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('Mercado Pago server client hardening', () => {
  const origBaseUrl = process.env.MP_API_BASE_URL;
  const origToken = process.env.MP_ACCESS_TOKEN;

  beforeEach(() => {
    delete process.env.MP_API_BASE_URL;
    process.env.MP_ACCESS_TOKEN = 'TEST_MP_TOKEN';
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (origBaseUrl === undefined) delete process.env.MP_API_BASE_URL;
    else process.env.MP_API_BASE_URL = origBaseUrl;
    if (origToken === undefined) delete process.env.MP_ACCESS_TOKEN;
    else process.env.MP_ACCESS_TOKEN = origToken;
  });

  it('enforces strict HTTPS allowlist on MP_API_BASE_URL', () => {
    expect(getMercadoPagoBaseUrl()).toBe('https://api.mercadopago.com');

    process.env.MP_API_BASE_URL = 'https://sandbox.mercadopago.com';
    expect(getMercadoPagoBaseUrl()).toBe('https://sandbox.mercadopago.com');

    process.env.MP_API_BASE_URL = 'http://api.mercadopago.com';
    expect(() => getMercadoPagoBaseUrl()).toThrow();

    process.env.MP_API_BASE_URL = 'https://mercadopago.com.evil.example';
    expect(() => getMercadoPagoBaseUrl()).toThrow();

    process.env.MP_API_BASE_URL = 'not-a-url';
    expect(() => getMercadoPagoBaseUrl()).toThrow();
  });

  it('creates Pix orders with server-derived price, idempotency key, and embedded UID', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        id: 'ORD_CREATED_01',
        status: 'action_required',
        total_amount: '36.90',
        currency: 'BRL',
        transactions: {
          payments: [
            {
              status: 'action_required',
              status_detail: 'waiting_transfer',
              payment_method: {
                qr_code: '000201PIX',
                qr_code_base64: 'QUJDRA==',
              },
            },
          ],
        },
      }),
    );

    const uid = 'AbCdEfGhIjKlMnOpQrSt1234';
    const order = await createMercadoPagoPixOrder({
      tier: 'pro',
      durationDays: 90,
      payerEmail: 'buyer@example.com',
      userId: uid,
    });

    expect(order.orderId).toBe('ORD_CREATED_01');
    expect(order.amountBrl).toBe(36.9);
    expect(order.inferredUserId).toBe(uid);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.mercadopago.com/v1/orders');
    expect((init?.headers as Record<string, string>)['X-Idempotency-Key']).toBeTruthy();

    const sentBody = JSON.parse(String(init?.body));
    expect(sentBody.total_amount).toBe('36.90');
    expect(sentBody.external_reference).toMatch(new RegExp(`^thl_pro_90d_${uid}_[a-f0-9]{8}$`));
    expect(sentBody.transactions.payments[0].payment_method.id).toBe('pix');
    expect(sentBody.transactions.payments[0].expiration_time).toBe('PT30M');
  });

  it('checks live order state before cancelling and avoids cancelling paid orders', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        id: 'ORD_PAID_01',
        status: 'processed',
        total_amount: '14.90',
        currency: 'BRL',
        transactions: {
          payments: [{ status: 'processed', status_detail: 'accredited' }],
        },
      }),
    );

    const res = await cancelMercadoPagoOrder('ORD_PAID_01');
    expect(res.outcome).toBe('already_paid');
    expect(res.order.paid).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('cancels unpaid order via POST /cancel when still open', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse({
          id: 'ORD_OPEN_01',
          status: 'action_required',
          total_amount: '14.90',
          currency: 'BRL',
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          id: 'ORD_OPEN_01',
          status: 'canceled',
          total_amount: '14.90',
          currency: 'BRL',
        }),
      );

    const res = await cancelMercadoPagoOrder('ORD_OPEN_01');
    expect(res.outcome).toBe('cancelled');
    expect(res.order.closed).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toBe(
      'https://api.mercadopago.com/v1/orders/ORD_OPEN_01/cancel',
    );
  });

  it('lists orders within the 720h ceiling and enriches incomplete entries', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse({
          data: [
            {
              id: 'ORD_OLD',
              status: 'canceled',
              total_amount: '14.90',
              created_date: '2026-12-01T10:00:00.000Z',
              payer: { email: 'a@example.com' },
              date_of_expiration: '2026-12-01T10:30:00.000Z',
              transactions: { payments: [{ id: 'P1', status: 'canceled' }] },
            },
            {
              id: 'ORD_NEW',
              status: 'processed',
              total_amount: '29.90',
              created_date: '2026-12-20T10:00:00.000Z',
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          id: 'ORD_NEW',
          status: 'processed',
          total_amount: '29.90',
          created_date: '2026-12-20T10:00:00.000Z',
          payer: { email: 'enriched@example.com' },
          transactions: {
            payments: [
              {
                id: 'P2',
                status: 'processed',
                status_detail: 'accredited',
                date_of_expiration: '2026-12-20T10:30:00.000Z',
              },
            ],
          },
        }),
      );

    const orders = await listMercadoPagoOrders({ days: 99, limit: 10 });
    expect(orders.map((o) => o.orderId)).toEqual(['ORD_NEW', 'ORD_OLD']);
    expect(orders[0].payerEmail).toBe('enriched@example.com');
    expect(orders[0].paymentId).toBe('P2');

    const listUrl = new URL(String(fetchMock.mock.calls[0][0]));
    const diffHours =
      (Date.parse(listUrl.searchParams.get('end_date')!) -
        Date.parse(listUrl.searchParams.get('begin_date')!)) /
      (60 * 60 * 1000);
    expect(diffHours).toBeLessThan(720);
  });

  it('always normalizes refunded and charged_back orders as closed and unpaid', () => {
    const refunded = normalizeMercadoPagoOrder({
      id: 'ORD_REF_01',
      status: 'refunded',
      total_amount: '14.90',
      currency: 'BRL',
      transactions: {
        payments: [{ status: 'processed', status_detail: 'accredited' }],
      },
    });
    expect(refunded.status).toBe('refunded');
    expect(refunded.closed).toBe(true);
    expect(refunded.paid).toBe(false);
    expect(refunded.cancelable).toBe(false);

    const chargedBack = normalizeMercadoPagoOrder({
      id: 'ORD_CB_01',
      status: 'processed',
      total_amount: '14.90',
      currency: 'BRL',
      transactions: {
        payments: [{ status: 'charged_back', status_detail: 'charged_back' }],
      },
    });
    expect(chargedBack.status).toBe('charged_back');
    expect(chargedBack.closed).toBe(true);
    expect(chargedBack.paid).toBe(false);
  });
});
