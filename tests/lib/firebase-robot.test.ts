// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => {
  const docs = new Map<string, Record<string, unknown>>();
  const authObj = { currentUser: null as { uid: string } | null };

  class FakeTimestamp {
    private readonly ms: number;
    constructor(ms: number) {
      this.ms = ms;
    }
    toMillis(): number {
      return this.ms;
    }
    static fromMillis(ms: number): FakeTimestamp {
      return new FakeTimestamp(ms);
    }
  }

  return {
    docs,
    authObj,
    FakeTimestamp,
    signInWithEmailAndPassword: vi.fn(),
    signOut: vi.fn(async () => {
      authObj.currentUser = null;
    }),
    setPersistence: vi.fn(async () => undefined),
    getDoc: vi.fn(),
    getDocs: vi.fn(),
    runTransaction: vi.fn(),
  };
});

vi.mock('firebase/app', () => ({
  getApp: vi.fn(),
  getApps: vi.fn(() => []),
  initializeApp: vi.fn(() => ({ name: 'payment-bot' })),
}));

vi.mock('firebase/auth', () => ({
  getAuth: vi.fn(() => state.authObj),
  inMemoryPersistence: {},
  setPersistence: state.setPersistence,
  signInWithEmailAndPassword: state.signInWithEmailAndPassword,
  signOut: state.signOut,
}));

vi.mock('firebase/firestore', () => ({
  Timestamp: state.FakeTimestamp,
  getFirestore: vi.fn(() => ({})),
  collection: vi.fn((_db: unknown, name: string) => ({ name })),
  query: vi.fn((ref: unknown, ...clauses: unknown[]) => ({ ref, clauses })),
  where: vi.fn((field: string, op: string, value: unknown) => ({ field, op, value })),
  limit: vi.fn((n: number) => ({ limit: n })),
  doc: vi.fn((_db: unknown, ...segments: string[]) => ({ path: segments.join('/') })),
  serverTimestamp: vi.fn(() => ({ __serverTimestamp: true })),
  getDoc: state.getDoc,
  getDocs: state.getDocs,
  runTransaction: state.runTransaction,
}));

import { DAY_MS } from '@/lib/billing';
import {
  PAYMENT_BOT_ACTOR_LABEL,
  PAYMENT_BOT_UID,
  RobotActivationError,
  activatePixOrderWithBot,
  isPaymentBotConfigured,
  listPixOrdersByOwnerWithBot,
  lookupLegacyPixOrderOwner,
  revokePixOrderWithBot,
} from '@/lib/server/firebase-robot';

function makeSnap(path: string) {
  const data = state.docs.get(path);
  return {
    exists: () => data !== undefined,
    data: () => data,
  };
}

describe('firebase-robot payment activation', () => {
  const origEmail = process.env.PAYMENT_BOT_EMAIL;
  const origPass = process.env.PAYMENT_BOT_PASSWORD;

  beforeEach(() => {
    vi.clearAllMocks();
    state.docs.clear();
    state.authObj.currentUser = null;
    process.env.PAYMENT_BOT_EMAIL = 'robo@example.test';
    process.env.PAYMENT_BOT_PASSWORD = 'test-only-password';

    state.signInWithEmailAndPassword.mockImplementation(async () => {
      state.authObj.currentUser = { uid: PAYMENT_BOT_UID };
      return { user: { uid: PAYMENT_BOT_UID } };
    });

    state.getDoc.mockImplementation(async (ref: { path: string }) => makeSnap(ref.path));

    state.runTransaction.mockImplementation(async (_db: unknown, fn: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        get: async (ref: { path: string }) => makeSnap(ref.path),
        set: (ref: { path: string }, data: Record<string, unknown>) => {
          state.docs.set(ref.path, { ...data });
        },
        update: (ref: { path: string }, data: Record<string, unknown>) => {
          const prev = state.docs.get(ref.path) ?? {};
          state.docs.set(ref.path, { ...prev, ...data });
        },
      };
      return fn(tx);
    });
  });

  afterEach(() => {
    if (origEmail === undefined) delete process.env.PAYMENT_BOT_EMAIL;
    else process.env.PAYMENT_BOT_EMAIL = origEmail;
    if (origPass === undefined) delete process.env.PAYMENT_BOT_PASSWORD;
    else process.env.PAYMENT_BOT_PASSWORD = origPass;
  });

  it('reports configuration status without exposing credentials', () => {
    expect(isPaymentBotConfigured()).toBe(true);
    delete process.env.PAYMENT_BOT_PASSWORD;
    expect(isPaymentBotConfigured()).toBe(false);
  });

  it('rejects a bot account whose UID does not match PAYMENT_BOT_UID and signs out', async () => {
    state.signInWithEmailAndPassword.mockResolvedValueOnce({
      user: { uid: 'WRONG_UID_NOT_BOT' },
    });

    await expect(
      activatePixOrderWithBot({
        orderId: 'ORD_BOT_01',
        userId: 'USER_01',
        payerEmail: 'user@example.com',
        tier: 'pro',
        durationDays: 30,
        amountBrl: 14.9,
        externalReference: 'thl_pro_30d_USER_01_abcd',
      }),
    ).rejects.toMatchObject({
      code: 'bot_uid_mismatch',
      retryable: false,
    });

    expect(state.signOut).toHaveBeenCalledTimes(1);
    expect(state.docs.size).toBe(0);
  });

  it('activates a paid order atomically and ignores duplicate webhooks idempotently', async () => {
    state.docs.set('users/USER_01', { email: 'Player@Example.com' });

    const first = await activatePixOrderWithBot({
      orderId: 'ORD_IDEMP_01',
      userId: 'USER_01',
      payerEmail: 'fallback@example.com',
      tier: 'pro',
      durationDays: 30,
      amountBrl: 14.9,
      externalReference: 'thl_pro_30d_USER_01_abcd',
    });

    expect(first.outcome).toBe('activated');
    expect(first.tier).toBe('pro');
    expect(first.expiresAtMs).not.toBeNull();

    const subDoc = state.docs.get('users/USER_01/subscription/plan');
    expect(subDoc?.source).toBe('mercadopago_pix');
    expect(subDoc?.tier).toBe('pro');
    expect(subDoc?.maxCharacters).toBe(5);

    const grantDoc = state.docs.get('plan_grants/player@example.com');
    expect(grantDoc?.updatedBy).toBe(PAYMENT_BOT_ACTOR_LABEL);
    expect(grantDoc?.tier).toBe('pro');

    const orderDoc = state.docs.get('pix_orders/ORD_IDEMP_01');
    expect(orderDoc?.activatedBy).toBe(PAYMENT_BOT_ACTOR_LABEL);
    expect(orderDoc?.activatedAt).toBeDefined();

    // Replaying the same webhook must NOT stack another 30 days.
    const second = await activatePixOrderWithBot({
      orderId: 'ORD_IDEMP_01',
      userId: 'USER_01',
      payerEmail: 'player@example.com',
      tier: 'pro',
      durationDays: 30,
      amountBrl: 14.9,
      externalReference: 'thl_pro_30d_USER_01_abcd',
    });

    expect(second.outcome).toBe('already_activated');
    expect(second.expiresAtMs).toBeNull();
    expect(
      (state.docs.get('users/USER_01/subscription/plan')?.expiresAt as { toMillis: () => number }).toMillis(),
    ).toBe(first.expiresAtMs);
  });

  it('stacks renewal days when renewing the same active tier and resets when upgrading', async () => {
    const now = Date.now();
    const existingExpiry = now + 10 * DAY_MS;
    state.docs.set('users/USER_02', { email: 'renew@example.com' });
    state.docs.set('users/USER_02/subscription/plan', {
      ownerId: 'USER_02',
      tier: 'pro',
      expiresAt: state.FakeTimestamp.fromMillis(existingExpiry),
    });

    const renewed = await activatePixOrderWithBot({
      orderId: 'ORD_RENEW_01',
      userId: 'USER_02',
      payerEmail: 'renew@example.com',
      tier: 'pro',
      durationDays: 30,
      amountBrl: 14.9,
      externalReference: 'thl_pro_30d_USER_02_abcd',
    });

    expect(renewed.expiresAtMs).toBeGreaterThanOrEqual(existingExpiry + 30 * DAY_MS - 1000);

    // Upgrading to elite starts fresh from now instead of stacking on pro days.
    const upgraded = await activatePixOrderWithBot({
      orderId: 'ORD_UPGRADE_01',
      userId: 'USER_02',
      payerEmail: 'renew@example.com',
      tier: 'elite',
      durationDays: 30,
      amountBrl: 29.9,
      externalReference: 'thl_elite_30d_USER_02_abcd',
    });

    expect(upgraded.tier).toBe('elite');
    expect(upgraded.expiresAtMs!).toBeLessThan(existingExpiry + 40 * DAY_MS);
  });

  it('never writes plan_grants for root admin emails', async () => {
    state.docs.set('users/ROOT_UID', { email: 'pclpmarketing@gmail.com' });

    const res = await activatePixOrderWithBot({
      orderId: 'ORD_ROOT_01',
      userId: 'ROOT_UID',
      payerEmail: 'pclpmarketing@gmail.com',
      tier: 'elite',
      durationDays: 30,
      amountBrl: 29.9,
      externalReference: 'thl_elite_30d_ROOT_UID_abcd',
    });

    expect(res.outcome).toBe('activated');
    expect(state.docs.has('plan_grants/pclpmarketing@gmail.com')).toBe(false);
    expect(state.docs.get('users/ROOT_UID/subscription/plan')?.tier).toBe('elite');
  });

  it('throws non-retryable missing_target_user when neither input nor order doc provides UID', async () => {
    await expect(
      activatePixOrderWithBot({
        orderId: 'ORD_NO_UID',
        userId: null,
        payerEmail: 'orphan@example.com',
        tier: 'pro',
        durationDays: 30,
        amountBrl: 14.9,
        externalReference: 'thl_pro_30d_legacy',
      }),
    ).rejects.toBeInstanceOf(RobotActivationError);
  });

  it('retries once with forced re-auth when Firestore throws token expired', async () => {
    state.docs.set('users/USER_03', { email: 'retry@example.com' });
    state.runTransaction.mockRejectedValueOnce(
      Object.assign(new Error('expired'), { code: 'auth/id-token-expired' }),
    );

    const res = await activatePixOrderWithBot({
      orderId: 'ORD_RETRY_01',
      userId: 'USER_03',
      payerEmail: 'retry@example.com',
      tier: 'pro',
      durationDays: 30,
      amountBrl: 14.9,
      externalReference: 'thl_pro_30d_USER_03_abcd',
    });

    expect(res.outcome).toBe('activated');
    expect(state.runTransaction).toHaveBeenCalledTimes(2);
    expect(state.signOut).toHaveBeenCalledTimes(1);
  });

  it('looks up legacy pix_orders owner and rejects malformed order IDs', async () => {
    expect(await lookupLegacyPixOrderOwner('../bad')).toBeNull();
    expect(await lookupLegacyPixOrderOwner('MISSING_ORDER')).toBeNull();

    state.docs.set('pix_orders/ORD_LEGACY_01', {
      ownerId: 'LEG_UID',
      payerEmail: 'Legacy@Example.com',
    });
    expect(await lookupLegacyPixOrderOwner('ORD_LEGACY_01')).toEqual({
      ownerId: 'LEG_UID',
      payerEmail: 'legacy@example.com',
    });
  });

  it('subtracts only refunded days, downgrades at zero, and keeps duplicate refunds idempotent', async () => {
    const now = Date.now();
    state.docs.set('users/USER_REF_01', { email: 'refund@example.com' });
    state.docs.set('users/USER_REF_01/subscription/plan', {
      ownerId: 'USER_REF_01',
      tier: 'pro',
      expiresAt: state.FakeTimestamp.fromMillis(now + 60 * DAY_MS),
    });
    state.docs.set('plan_grants/refund@example.com', {
      email: 'refund@example.com',
      tier: 'pro',
      expiresAt: state.FakeTimestamp.fromMillis(now + 60 * DAY_MS),
    });
    state.docs.set('pix_orders/ORD_REF_01', {
      orderId: 'ORD_REF_01',
      ownerId: 'USER_REF_01',
      payerEmail: 'refund@example.com',
      tier: 'pro',
      durationDays: 30,
      amountBrl: 14.9,
      activatedAt: state.FakeTimestamp.fromMillis(now - 2 * DAY_MS),
    });

    const first = await revokePixOrderWithBot({
      orderId: 'ORD_REF_01',
      userId: 'USER_REF_01',
      payerEmail: 'refund@example.com',
      tier: 'pro',
      durationDays: 30,
      amountBrl: 14.9,
      externalReference: 'thl_pro_30d_USER_REF_01_abcd',
      refundedBy: 'refund@example.com',
      refundId: 'REF_123',
      refundStatus: 'refunded',
      refundReason: 'Desistência',
    });

    expect(first.outcome).toBe('revoked');
    expect(first.planUpdated).toBe(true);
    expect(first.nextTier).toBe('pro');
    expect(first.remainingDaysAfter).toBe(30);
    expect(state.docs.get('pix_orders/ORD_REF_01')?.refundId).toBe('REF_123');
    expect(state.docs.get('pix_orders/ORD_REF_01')?.refundReason).toBe('Desistência');
    expect(state.docs.get('plan_grants/refund@example.com')?.tier).toBe('pro');

    // Duplicate refund must NOT subtract another 30 days.
    const dup = await revokePixOrderWithBot({
      orderId: 'ORD_REF_01',
      userId: 'USER_REF_01',
      payerEmail: 'refund@example.com',
      tier: 'pro',
      durationDays: 30,
      amountBrl: 14.9,
      externalReference: 'thl_pro_30d_USER_REF_01_abcd',
      refundedBy: 'refund@example.com',
      refundId: 'REF_123',
      refundStatus: 'refunded',
    });
    expect(dup.outcome).toBe('already_refunded');
    expect(dup.planUpdated).toBe(false);

    // Refunding the remaining 30 days downgrades to free.
    const second = await revokePixOrderWithBot({
      orderId: 'ORD_REF_02',
      userId: 'USER_REF_01',
      payerEmail: 'refund@example.com',
      tier: 'pro',
      durationDays: 30,
      amountBrl: 14.9,
      externalReference: 'thl_pro_30d_USER_REF_01_efgh',
      refundedBy: 'refund@example.com',
      refundId: 'REF_456',
      refundStatus: 'refunded',
    });
    expect(second.nextTier).toBe('free');
    expect(second.nextExpiresAtMs).toBeNull();
    expect(state.docs.get('users/USER_REF_01/subscription/plan')?.tier).toBe('free');
    expect(state.docs.get('plan_grants/refund@example.com')?.tier).toBe('free');
  });

  it('does not touch root admin plan_grants or downgrade elite on an older pro refund', async () => {
    const now = Date.now();
    state.docs.set('users/ROOT_REF', { email: 'pclpedroso@gmail.com' });
    state.docs.set('users/ROOT_REF/subscription/plan', {
      ownerId: 'ROOT_REF',
      tier: 'elite',
      expiresAt: state.FakeTimestamp.fromMillis(now + 30 * DAY_MS),
    });

    const res = await revokePixOrderWithBot({
      orderId: 'ORD_ROOT_REF_01',
      userId: 'ROOT_REF',
      payerEmail: 'pclpedroso@gmail.com',
      tier: 'pro',
      durationDays: 30,
      amountBrl: 14.9,
      externalReference: 'thl_pro_30d_ROOT_REF_abcd',
      refundedBy: 'pclpedroso@gmail.com',
      refundId: 'REF_ROOT',
      refundStatus: 'refunded',
    });

    expect(res.outcome).toBe('revoked');
    expect(res.planUpdated).toBe(false);
    expect(res.nextTier).toBe('elite');
    expect(state.docs.has('plan_grants/pclpedroso@gmail.com')).toBe(false);
  });

  it('lists owner Pix orders sorted newest-first without requiring composite index', async () => {
    state.getDocs.mockResolvedValueOnce({
      docs: [
        {
          id: 'ORD_OLD',
          data: () => ({
            orderId: 'ORD_OLD',
            ownerId: 'USER_LIST',
            payerEmail: 'u@example.com',
            tier: 'pro',
            durationDays: 30,
            amountBrl: 14.9,
            createdAt: state.FakeTimestamp.fromMillis(1000),
          }),
        },
        {
          id: 'ORD_NEW',
          data: () => ({
            orderId: 'ORD_NEW',
            ownerId: 'USER_LIST',
            payerEmail: 'u@example.com',
            tier: 'elite',
            durationDays: 90,
            amountBrl: 74.9,
            createdAt: state.FakeTimestamp.fromMillis(2000),
          }),
        },
      ],
    });

    expect(await listPixOrdersByOwnerWithBot('bad/uid')).toEqual([]);
    const list = await listPixOrdersByOwnerWithBot('USER_LIST');
    expect(list.map((o) => o.orderId)).toEqual(['ORD_NEW', 'ORD_OLD']);
  });
});
