import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NormalizedPixOrder } from '@/lib/server/mercadopago';

const mocks = vi.hoisted(() => ({
  verifyUserRequest: vi.fn(),
  verifyAdminRequest: vi.fn(),
  isAdminActor: vi.fn(),
  isMercadoPagoConfigured: vi.fn(() => true),
  isValidMercadoPagoOrderId: vi.fn((id: string) => /^[A-Za-z0-9_-]{4,80}$/.test(id)),
  createMercadoPagoPixOrder: vi.fn(),
  fetchMercadoPagoOrder: vi.fn(),
  cancelMercadoPagoOrder: vi.fn(),
  listMercadoPagoOrders: vi.fn(),
  isPaymentBotConfigured: vi.fn(() => true),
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
    createMercadoPagoPixOrder: mocks.createMercadoPagoPixOrder,
    fetchMercadoPagoOrder: mocks.fetchMercadoPagoOrder,
    cancelMercadoPagoOrder: mocks.cancelMercadoPagoOrder,
    listMercadoPagoOrders: mocks.listMercadoPagoOrders,
  };
});

vi.mock('@/lib/server/firebase-robot', () => ({
  isPaymentBotConfigured: mocks.isPaymentBotConfigured,
}));

import { AdminAuthError } from '@/lib/server/firebaseAdminAuth';
import { MercadoPagoApiError } from '@/lib/server/mercadopago';
import { POST as createPix } from '@/app/api/payments/pix/route';
import { GET as getOrder } from '@/app/api/payments/[id]/route';
import { POST as cancelOrder } from '@/app/api/payments/[id]/cancel/route';
import { GET as listAdminOrders } from '@/app/api/admin/pix-orders/route';
import { POST as adminCancelOrder } from '@/app/api/admin/pix-orders/[id]/cancel/route';

function makeOrder(overrides: Partial<NormalizedPixOrder> = {}): NormalizedPixOrder {
  return {
    orderId: 'ORD_ROUTE_001',
    externalReference: 'thl_pro_30d_OWNERUID12345678901234_a1b2c3d4',
    status: 'action_required',
    statusDetail: 'waiting_transfer',
    paid: false,
    refunded: false,
    refundedAmount: 0,
    closed: false,
    cancelable: true,
    amountBrl: 14.9,
    amountFormatted: '14.90',
    currency: 'BRL',
    qrCode: '000201PIX',
    qrCodeBase64: 'QUJDRA==',
    ticketUrl: 'https://www.mercadopago.com.br/payments/1',
    expiresAt: '2026-12-30T12:00:00.000Z',
    createdAt: '2026-12-30T11:30:00.000Z',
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

describe('Pix payment API routes', () => {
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
    mocks.isAdminActor.mockResolvedValue({ isAdmin: false, isRoot: false });
    mocks.createMercadoPagoPixOrder.mockResolvedValue(makeOrder());
    mocks.fetchMercadoPagoOrder.mockResolvedValue(makeOrder());
    mocks.cancelMercadoPagoOrder.mockResolvedValue({
      outcome: 'cancelled',
      order: makeOrder({ status: 'canceled', closed: true, cancelable: false }),
    });
    mocks.listMercadoPagoOrders.mockResolvedValue([makeOrder()]);
  });

  describe('POST /api/payments/pix', () => {
    it('rejects unauthenticated requests with 401', async () => {
      mocks.verifyUserRequest.mockRejectedValue(new AdminAuthError('Missing token', 401));
      const req = new NextRequest('http://localhost:3000/api/payments/pix', {
        method: 'POST',
        body: JSON.stringify({ tier: 'pro', durationDays: 30 }),
      });
      const res = await createPix(req);
      expect(res.status).toBe(401);
      expect(mocks.createMercadoPagoPixOrder).not.toHaveBeenCalled();
    });

    it('returns 503 when MP_ACCESS_TOKEN is missing', async () => {
      mocks.isMercadoPagoConfigured.mockReturnValue(false);
      const req = new NextRequest('http://localhost:3000/api/payments/pix', {
        method: 'POST',
        body: JSON.stringify({ tier: 'pro', durationDays: 30 }),
      });
      const res = await createPix(req);
      expect(res.status).toBe(503);
    });

    it('rejects invalid tier or duration with 400', async () => {
      const req = new NextRequest('http://localhost:3000/api/payments/pix', {
        method: 'POST',
        body: JSON.stringify({ tier: 'free', durationDays: 45 }),
      });
      const res = await createPix(req);
      expect(res.status).toBe(400);
    });

    it('returns 409 when user already has an active unpaid order', async () => {
      mocks.fetchMercadoPagoOrder.mockResolvedValue(makeOrder());
      const req = new NextRequest('http://localhost:3000/api/payments/pix', {
        method: 'POST',
        body: JSON.stringify({
          tier: 'elite',
          durationDays: 90,
          existingOrderId: 'ORD_ROUTE_001',
        }),
      });
      const res = await createPix(req);
      expect(res.status).toBe(409);
      const body = await res.json();
      expect(body.error).toBe('active_order_exists');
      expect(mocks.createMercadoPagoPixOrder).not.toHaveBeenCalled();
    });

    it('returns 409 existing_order_paid when previous order was already paid', async () => {
      mocks.fetchMercadoPagoOrder.mockResolvedValue(
        makeOrder({ paid: true, status: 'processed', cancelable: false }),
      );
      const req = new NextRequest('http://localhost:3000/api/payments/pix', {
        method: 'POST',
        body: JSON.stringify({
          tier: 'pro',
          durationDays: 30,
          existingOrderId: 'ORD_ROUTE_001',
        }),
      });
      const res = await createPix(req);
      expect(res.status).toBe(409);
      const body = await res.json();
      expect(body.error).toBe('existing_order_paid');
      expect(body.activeOrder.qrCode).toBeNull();
    });

    it('creates a Pix order using server-side catalog pricing and ignores tampered client amount', async () => {
      const req = new NextRequest('http://localhost:3000/api/payments/pix', {
        method: 'POST',
        body: JSON.stringify({
          tier: 'elite',
          durationDays: 365,
          amountBrl: 0.01,
        }),
      });
      const res = await createPix(req);
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.amountBrl).toBe(269);
      expect(body.activationMode).toBe('auto_robot');
      expect(mocks.createMercadoPagoPixOrder).toHaveBeenCalledWith({
        tier: 'elite',
        durationDays: 365,
        payerEmail: 'owner@example.com',
        userId: 'OWNERUID12345678901234',
      });
    });

    it('reports manual_starter_tier when payment bot env vars are absent', async () => {
      mocks.isPaymentBotConfigured.mockReturnValue(false);
      const req = new NextRequest('http://localhost:3000/api/payments/pix', {
        method: 'POST',
        body: JSON.stringify({ tier: 'pro', durationDays: 30 }),
      });
      const res = await createPix(req);
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.activationMode).toBe('manual_starter_tier');
    });

    it('maps upstream MP 5xx errors to 502', async () => {
      mocks.createMercadoPagoPixOrder.mockRejectedValue(
        new MercadoPagoApiError('MP down', 503, ['internal_error']),
      );
      const req = new NextRequest('http://localhost:3000/api/payments/pix', {
        method: 'POST',
        body: JSON.stringify({ tier: 'pro', durationDays: 30 }),
      });
      const res = await createPix(req);
      expect(res.status).toBe(502);
    });
  });

  describe('GET /api/payments/[id]', () => {
    it('blocks invalid order IDs with 400', async () => {
      const req = new NextRequest('http://localhost:3000/api/payments/..%2Fevil');
      const res = await getOrder(req, { params: Promise.resolve({ id: '../evil' }) });
      expect(res.status).toBe(400);
    });

    it('denies non-owner non-admin users with 403', async () => {
      mocks.verifyUserRequest.mockResolvedValue({
        uid: 'OTHERUID99999999999999',
        email: 'other@example.com',
        emailVerified: true,
      });
      const req = new NextRequest('http://localhost:3000/api/payments/ORD_ROUTE_001');
      const res = await getOrder(req, { params: Promise.resolve({ id: 'ORD_ROUTE_001' }) });
      expect(res.status).toBe(403);
    });

    it('allows admins to inspect another user order', async () => {
      mocks.verifyUserRequest.mockResolvedValue({
        uid: 'ADMINUID12345678901234',
        email: 'pclpmarketing@gmail.com',
        emailVerified: true,
      });
      mocks.isAdminActor.mockResolvedValue({ isAdmin: true, isRoot: true });
      const req = new NextRequest('http://localhost:3000/api/payments/ORD_ROUTE_001');
      const res = await getOrder(req, { params: Promise.resolve({ id: 'ORD_ROUTE_001' }) });
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.orderId).toBe('ORD_ROUTE_001');
    });
  });

  describe('POST /api/payments/[id]/cancel', () => {
    it('denies non-owner non-admin cancellation with 403', async () => {
      mocks.verifyUserRequest.mockResolvedValue({
        uid: 'OTHERUID99999999999999',
        email: 'other@example.com',
        emailVerified: true,
      });
      const req = new NextRequest('http://localhost:3000/api/payments/ORD_ROUTE_001/cancel', {
        method: 'POST',
      });
      const res = await cancelOrder(req, { params: Promise.resolve({ id: 'ORD_ROUTE_001' }) });
      expect(res.status).toBe(403);
      expect(mocks.cancelMercadoPagoOrder).not.toHaveBeenCalled();
    });

    it('returns already_paid without cancelling when order settled concurrently', async () => {
      mocks.cancelMercadoPagoOrder.mockResolvedValue({
        outcome: 'already_paid',
        order: makeOrder({ paid: true, status: 'processed', cancelable: false }),
      });
      const req = new NextRequest('http://localhost:3000/api/payments/ORD_ROUTE_001/cancel', {
        method: 'POST',
      });
      const res = await cancelOrder(req, { params: Promise.resolve({ id: 'ORD_ROUTE_001' }) });
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.outcome).toBe('already_paid');
      expect(body.paid).toBe(true);
    });
  });

  describe('Admin Pix order routes', () => {
    it('rejects non-admin list requests with 403', async () => {
      mocks.verifyAdminRequest.mockRejectedValue(new AdminAuthError('Forbidden', 403));
      const req = new NextRequest('http://localhost:3000/api/admin/pix-orders?days=90');
      const res = await listAdminOrders(req);
      expect(res.status).toBe(403);
    });

    it('clamps days query parameter to max 30 for admins', async () => {
      const req = new NextRequest('http://localhost:3000/api/admin/pix-orders?days=120');
      const res = await listAdminOrders(req);
      expect(res.status).toBe(200);
      expect(mocks.listMercadoPagoOrders).toHaveBeenCalledWith({ days: 30, limit: 50 });
    });

    it('allows admin to cancel a valid order ID and rejects invalid IDs', async () => {
      const badReq = new NextRequest('http://localhost:3000/api/admin/pix-orders/bad!/cancel', {
        method: 'POST',
      });
      const badRes = await adminCancelOrder(badReq, { params: Promise.resolve({ id: 'bad!' }) });
      expect(badRes.status).toBe(400);

      const okReq = new NextRequest('http://localhost:3000/api/admin/pix-orders/ORD_ROUTE_001/cancel', {
        method: 'POST',
      });
      const okRes = await adminCancelOrder(okReq, { params: Promise.resolve({ id: 'ORD_ROUTE_001' }) });
      expect(okRes.status).toBe(200);
      const body = await okRes.json();
      expect(body.outcome).toBe('cancelled');
    });
  });
});
