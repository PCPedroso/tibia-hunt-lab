// @vitest-environment node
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
  lookupLegacyPixOrderOwner: vi.fn(async () => null),
  activatePixOrderWithBot: vi.fn(),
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
    mocks.lookupLegacyPixOrderOwner.mockResolvedValue(null);
    mocks.activatePixOrderWithBot.mockResolvedValue({
      outcome: 'activated',
      orderId: 'ORD_ROUTE_001',
      userId: 'OWNERUID12345678901234',
      tier: 'pro',
      expiresAtMs: Date.UTC(2027, 0, 28, 12, 0, 0),
    });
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
      expect(body.activationStatus).toBe('not_paid');
      expect(mocks.activatePixOrderWithBot).not.toHaveBeenCalled();
    });

    it('automatically activates a valid paid BRL order via payment bot', async () => {
      mocks.fetchMercadoPagoOrder.mockResolvedValue(
        makeOrder({ paid: true, status: 'processed', statusDetail: 'accredited', cancelable: false }),
      );
      const req = new NextRequest('http://localhost:3000/api/payments/ORD_ROUTE_001');
      const res = await getOrder(req, { params: Promise.resolve({ id: 'ORD_ROUTE_001' }) });
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.paid).toBe(true);
      expect(body.activationMode).toBe('auto_robot');
      expect(body.activated).toBe(true);
      expect(body.alreadyActivated).toBe(false);
      expect(body.activationStatus).toBe('activated');
      expect(body.expiresAtMs).toBe(Date.UTC(2027, 0, 28, 12, 0, 0));
      expect(mocks.activatePixOrderWithBot).toHaveBeenCalledWith({
        orderId: 'ORD_ROUTE_001',
        userId: 'OWNERUID12345678901234',
        payerEmail: 'owner@example.com',
        tier: 'pro',
        durationDays: 30,
        amountBrl: 14.9,
        externalReference: 'thl_pro_30d_OWNERUID12345678901234_a1b2c3d4',
      });
    });

    it('returns alreadyActivated idempotently on repeated status checks', async () => {
      mocks.fetchMercadoPagoOrder.mockResolvedValue(
        makeOrder({ paid: true, status: 'processed', statusDetail: 'accredited', cancelable: false }),
      );
      mocks.activatePixOrderWithBot.mockResolvedValue({
        outcome: 'already_activated',
        orderId: 'ORD_ROUTE_001',
        userId: 'OWNERUID12345678901234',
        tier: 'pro',
        expiresAtMs: null,
      });
      const req = new NextRequest('http://localhost:3000/api/payments/ORD_ROUTE_001');
      const res = await getOrder(req, { params: Promise.resolve({ id: 'ORD_ROUTE_001' }) });
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.paid).toBe(true);
      expect(body.activated).toBe(false);
      expect(body.alreadyActivated).toBe(true);
      expect(body.activationStatus).toBe('already_activated');
    });

    it('does not activate paid orders with non-BRL currency or mismatched amount', async () => {
      mocks.fetchMercadoPagoOrder.mockResolvedValueOnce(
        makeOrder({ paid: true, status: 'processed', currency: 'USD' }),
      );
      const req1 = new NextRequest('http://localhost:3000/api/payments/ORD_ROUTE_001');
      const res1 = await getOrder(req1, { params: Promise.resolve({ id: 'ORD_ROUTE_001' }) });
      expect(res1.status).toBe(200);
      const body1 = await res1.json();
      expect(body1.paid).toBe(true);
      expect(body1.activated).toBe(false);
      expect(body1.activationStatus).toBe('error');
      expect(body1.activationReason).toBe('currency_mismatch');

      mocks.fetchMercadoPagoOrder.mockResolvedValueOnce(
        makeOrder({ paid: true, status: 'processed', amountBrl: 1.0, amountFormatted: '1.00' }),
      );
      const req2 = new NextRequest('http://localhost:3000/api/payments/ORD_ROUTE_001');
      const res2 = await getOrder(req2, { params: Promise.resolve({ id: 'ORD_ROUTE_001' }) });
      expect(res2.status).toBe(200);
      const body2 = await res2.json();
      expect(body2.paid).toBe(true);
      expect(body2.activated).toBe(false);
      expect(body2.activationStatus).toBe('error');
      expect(body2.activationReason).toBe('amount_mismatch');
      expect(mocks.activatePixOrderWithBot).not.toHaveBeenCalled();
    });

    it('keeps returning 200 paid=true when payment bot throws or is not configured', async () => {
      mocks.fetchMercadoPagoOrder.mockResolvedValue(
        makeOrder({ paid: true, status: 'processed', cancelable: false }),
      );
      mocks.activatePixOrderWithBot.mockRejectedValueOnce(
        Object.assign(new Error('firestore down'), { code: 'unavailable' }),
      );
      const req1 = new NextRequest('http://localhost:3000/api/payments/ORD_ROUTE_001');
      const res1 = await getOrder(req1, { params: Promise.resolve({ id: 'ORD_ROUTE_001' }) });
      expect(res1.status).toBe(200);
      const body1 = await res1.json();
      expect(body1.paid).toBe(true);
      expect(body1.activated).toBe(false);
      expect(body1.activationStatus).toBe('error');
      expect(body1.activationReason).toBe('temporary_error');

      mocks.isPaymentBotConfigured.mockReturnValue(false);
      const req2 = new NextRequest('http://localhost:3000/api/payments/ORD_ROUTE_001');
      const res2 = await getOrder(req2, { params: Promise.resolve({ id: 'ORD_ROUTE_001' }) });
      expect(res2.status).toBe(200);
      const body2 = await res2.json();
      expect(body2.paid).toBe(true);
      expect(body2.activationMode).toBe('manual_starter_tier');
      expect(body2.activationStatus).toBe('manual_required');
    });

    it('does not activate when non-owner non-admin requests a paid order', async () => {
      mocks.verifyUserRequest.mockResolvedValue({
        uid: 'OTHERUID99999999999999',
        email: 'other@example.com',
        emailVerified: true,
      });
      mocks.fetchMercadoPagoOrder.mockResolvedValue(
        makeOrder({ paid: true, status: 'processed', cancelable: false }),
      );
      const req = new NextRequest('http://localhost:3000/api/payments/ORD_ROUTE_001');
      const res = await getOrder(req, { params: Promise.resolve({ id: 'ORD_ROUTE_001' }) });
      expect(res.status).toBe(403);
      expect(mocks.activatePixOrderWithBot).not.toHaveBeenCalled();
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
