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
  doc: vi.fn((_db: unknown, ...segments: string[]) => ({ path: segments.join('/') })),
  serverTimestamp: vi.fn(() => ({ __serverTimestamp: true })),
  getDoc: state.getDoc,
  runTransaction: state.runTransaction,
}));

import { DAY_MS } from '@/lib/billing';
import {
  PAYMENT_BOT_ACTOR_LABEL,
  PAYMENT_BOT_UID,
  RobotActivationError,
  activatePixOrderWithBot,
  isPaymentBotConfigured,
  lookupLegacyPixOrderOwner,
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
      activatedAtMs: null,
      refundedAtMs: null,
    });
  });
});
