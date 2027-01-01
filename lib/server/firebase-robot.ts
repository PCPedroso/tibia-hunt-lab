import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  inMemoryPersistence,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
  type Auth,
} from 'firebase/auth';
import {
  Timestamp,
  doc,
  getDoc,
  getFirestore,
  runTransaction,
  serverTimestamp,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '@/firebase-applet-config.json';
import {
  DAY_MS,
  type BillingDurationDays,
  computeNextExpirationMs,
  getBillingOffer,
} from '@/lib/billing';
import { normalizeEmail } from '@/lib/adminConstants';
import { PLAN_LIMITS, type PlanTier } from '@/lib/plans';
import type { NormalizedPixOrder } from '@/lib/server/mercadopago';

if (typeof window !== 'undefined') {
  throw new Error('lib/server/firebase-robot.ts cannot be imported in client code.');
}

export const PAYMENT_BOT_UID = 'nLCCfISOnQcCbxYdsFB1h4gQPAD2';
export const PAYMENT_BOT_ACTOR_LABEL = 'bot:mercadopago_pix';
const BOT_APP_NAME = 'payment-bot';

const ROOT_ADMIN_EMAILS = new Set([
  'pclpedroso@gmail.com',
  'pclpmarketing@gmail.com',
]);

export type RobotActivationErrorCode =
  | 'bot_not_configured'
  | 'bot_uid_mismatch'
  | 'missing_target_user';

export class RobotActivationError extends Error {
  readonly code: RobotActivationErrorCode;
  readonly retryable: boolean;

  constructor(code: RobotActivationErrorCode, message: string, retryable = false) {
    super(message);
    this.name = 'RobotActivationError';
    this.code = code;
    this.retryable = retryable;
  }
}

export interface ActivatePixOrderInput {
  orderId: string;
  userId: string | null;
  payerEmail: string | null;
  tier: 'pro' | 'elite';
  durationDays: BillingDurationDays;
  amountBrl: number;
  externalReference: string;
}

export interface ActivatePixOrderResult {
  outcome: 'activated' | 'already_activated';
  orderId: string;
  userId: string;
  tier: 'pro' | 'elite';
  expiresAtMs: number | null;
}

export interface RollbackPixOrderInput {
  orderId: string;
  userId: string | null;
  payerEmail: string | null;
  tier: 'pro' | 'elite';
  durationDays: BillingDurationDays;
  amountBrl: number;
  externalReference: string;
  refundReason?: string | null;
}

export interface RollbackPixOrderResult {
  outcome: 'rolled_back' | 'already_refunded';
  orderId: string;
  userId: string;
  tier: PlanTier;
  expiresAtMs: number | null;
}

export interface ProcessVerifiedOrderResult {
  status:
    | 'activated'
    | 'already_activated'
    | 'rolled_back'
    | 'already_refunded'
    | 'not_paid'
    | 'currency_mismatch'
    | 'unrecognized_plan_reference'
    | 'amount_mismatch'
    | 'missing_target_user'
    | 'bot_uid_mismatch';
  orderId: string;
  userId?: string;
  tier?: PlanTier;
  durationDays?: BillingDurationDays;
  expiresAtMs?: number | null;
}

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;
let authReadyPromise: Promise<void> | null = null;

export function isPaymentBotConfigured(): boolean {
  const email = process.env.PAYMENT_BOT_EMAIL?.trim() ?? '';
  const password = process.env.PAYMENT_BOT_PASSWORD ?? '';
  return email.length > 0 && password.length > 0;
}

function getBotCredentials(): { email: string; password: string } {
  const email = process.env.PAYMENT_BOT_EMAIL?.trim() ?? '';
  const password = process.env.PAYMENT_BOT_PASSWORD ?? '';
  if (!email || !password) {
    throw new RobotActivationError(
      'bot_not_configured',
      'PAYMENT_BOT_EMAIL or PAYMENT_BOT_PASSWORD is not configured on the server.',
      true,
    );
  }
  return { email, password };
}

function getBotInstances(): { auth: Auth; db: Firestore } {
  if (cachedApp && cachedAuth && cachedDb) {
    return { auth: cachedAuth, db: cachedDb };
  }

  const existing = getApps().find((a) => a.name === BOT_APP_NAME);
  cachedApp = existing ?? initializeApp(firebaseConfig, BOT_APP_NAME);
  cachedAuth = getAuth(cachedApp);
  // Always pass firebaseConfig.firestoreDatabaseId explicitly (never rely on default DB).
  cachedDb = getFirestore(cachedApp, firebaseConfig.firestoreDatabaseId);
  return { auth: cachedAuth, db: cachedDb };
}

async function ensureBotSignedIn(forceRefresh = false): Promise<{
  auth: Auth;
  db: Firestore;
}> {
  const { auth, db } = getBotInstances();

  if (!authReadyPromise) {
    authReadyPromise = setPersistence(auth, inMemoryPersistence).catch(() => {
      // Node.js runtimes already use in-memory persistence; keep flowing safely.
    });
  }
  await authReadyPromise;

  if (forceRefresh && auth.currentUser) {
    await signOut(auth).catch(() => {
      // Ignore sign-out errors before re-authenticating.
    });
  }

  if (auth.currentUser && auth.currentUser.uid === PAYMENT_BOT_UID) {
    return { auth, db };
  }

  const { email, password } = getBotCredentials();
  const credential = await signInWithEmailAndPassword(auth, email, password);
  if (credential.user.uid !== PAYMENT_BOT_UID) {
    await signOut(auth).catch(() => {});
    throw new RobotActivationError(
      'bot_uid_mismatch',
      'Configured payment bot account does not match the allowed bot UID.',
      false,
    );
  }

  return { auth, db };
}

function readTimestampMs(value: unknown): number | null {
  if (value instanceof Timestamp) return value.toMillis();
  if (
    value &&
    typeof value === 'object' &&
    'toMillis' in value &&
    typeof (value as { toMillis: unknown }).toMillis === 'function'
  ) {
    const ms = (value as { toMillis: () => number }).toMillis();
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
}

function isAuthExpiredError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = String((error as { code?: unknown }).code ?? '');
  return (
    code === 'unauthenticated' ||
    code === 'auth/id-token-expired' ||
    code === 'auth/user-token-expired'
  );
}

/**
 * Resolves the buyer UID from an existing pix_orders doc when processing
 * legacy Mercado Pago orders whose external_reference did not embed the UID.
 */
export async function lookupLegacyPixOrderOwner(
  orderId: string,
): Promise<{
  ownerId: string;
  payerEmail: string | null;
  activatedAtMs: number | null;
  refundedAtMs: number | null;
} | null> {
  if (!/^[A-Za-z0-9_-]{4,80}$/.test(orderId)) return null;
  const { db } = await ensureBotSignedIn();
  const snap = await getDoc(doc(db, 'pix_orders', orderId));
  if (!snap.exists()) return null;
  const data = snap.data() as Record<string, unknown>;
  const ownerId = typeof data.ownerId === 'string' ? data.ownerId.trim() : '';
  if (!ownerId) return null;
  const emailRaw = typeof data.payerEmail === 'string' ? normalizeEmail(data.payerEmail) : '';
  return {
    ownerId,
    payerEmail: emailRaw.includes('@') ? emailRaw : null,
    activatedAtMs: readTimestampMs(data.activatedAt),
    refundedAtMs: readTimestampMs(data.refundedAt),
  };
}

function sanitizeRefundReason(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 200);
  return cleaned.length > 0 ? cleaned : null;
}

/**
 * Atomically promotes a user's subscription plan after verified Mercado Pago payment.
 * Uses the dedicated payment-bot Firebase Auth user (Starter Tier compatible, no firebase-admin).
 */
export async function activatePixOrderWithBot(
  input: ActivatePixOrderInput,
): Promise<ActivatePixOrderResult> {
  const runOnce = async (forceReauth: boolean): Promise<ActivatePixOrderResult> => {
    const { db } = await ensureBotSignedIn(forceReauth);

    const orderRef = doc(db, 'pix_orders', input.orderId);

    return runTransaction(db, async (tx) => {
      const orderSnap = await tx.get(orderRef);
      const orderData = orderSnap.exists()
        ? (orderSnap.data() as Record<string, unknown>)
        : null;

      // Strict database-level idempotency: never activate the same order twice.
      if (orderData && orderData.activatedAt != null) {
        return {
          outcome: 'already_activated',
          orderId: input.orderId,
          userId: String(orderData.ownerId ?? input.userId ?? ''),
          tier: input.tier,
          expiresAtMs: null,
        };
      }

      const fallbackOwner =
        orderData && typeof orderData.ownerId === 'string'
          ? orderData.ownerId.trim()
          : '';
      const targetUserId = input.userId?.trim() || fallbackOwner;
      if (!targetUserId || !/^[A-Za-z0-9_-]{1,128}$/.test(targetUserId)) {
        throw new RobotActivationError(
          'missing_target_user',
          'Could not determine the Firebase user UID for this paid Pix order.',
          false,
        );
      }

      const userRef = doc(db, 'users', targetUserId);
      const subRef = doc(db, 'users', targetUserId, 'subscription', 'plan');

      const [userSnap, subSnap] = await Promise.all([
        tx.get(userRef),
        tx.get(subRef),
      ]);

      const userData = userSnap.exists()
        ? (userSnap.data() as Record<string, unknown>)
        : null;
      const canonicalEmail = normalizeEmail(
        (typeof userData?.email === 'string' ? userData.email : '') ||
          (typeof orderData?.payerEmail === 'string' ? orderData.payerEmail : '') ||
          (input.payerEmail ?? ''),
      );
      const hasValidEmail =
        canonicalEmail.length >= 3 &&
        canonicalEmail.length <= 254 &&
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(canonicalEmail);

      const grantRef =
        hasValidEmail && !ROOT_ADMIN_EMAILS.has(canonicalEmail)
          ? doc(db, 'plan_grants', canonicalEmail)
          : null;
      const grantSnap = grantRef ? await tx.get(grantRef) : null;

      const nowMs = Date.now();
      const subData = subSnap.exists()
        ? (subSnap.data() as Record<string, unknown>)
        : null;
      const currentTierRaw =
        subData && typeof subData.tier === 'string' ? subData.tier : 'free';
      const currentTier: PlanTier =
        currentTierRaw === 'elite' || currentTierRaw === 'pro' || currentTierRaw === 'visitor'
          ? currentTierRaw
          : 'free';
      const currentExpiresAtMs = readTimestampMs(subData?.expiresAt);

      // Stack days when renewing the same tier before expiration; otherwise start from now.
      const stackBaseMs =
        currentTier === input.tier && currentExpiresAtMs && currentExpiresAtMs > nowMs
          ? currentExpiresAtMs
          : null;
      const nextExpiresAtMs = computeNextExpirationMs(
        stackBaseMs,
        input.durationDays,
        nowMs,
      );
      const expiresAtTs = Timestamp.fromMillis(nextExpiresAtMs);
      const limits = PLAN_LIMITS[input.tier];

      tx.set(subRef, {
        ownerId: targetUserId,
        tier: limits.tier,
        maxCharacters: limits.maxCharacters,
        maxSimsPerTool: limits.maxSimsPerTool,
        source: 'mercadopago_pix',
        expiresAt: expiresAtTs,
        durationDays: input.durationDays,
        updatedAt: serverTimestamp(),
      });

      if (grantRef && grantSnap) {
        const note = `Pix automático (${input.orderId.slice(0, 48)})`;
        if (grantSnap.exists()) {
          tx.update(grantRef, {
            tier: limits.tier,
            note,
            expiresAt: expiresAtTs,
            updatedBy: PAYMENT_BOT_ACTOR_LABEL,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(grantRef, {
            email: canonicalEmail,
            tier: limits.tier,
            note,
            expiresAt: expiresAtTs,
            updatedBy: PAYMENT_BOT_ACTOR_LABEL,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }

      if (orderSnap.exists()) {
        tx.update(orderRef, {
          activatedAt: serverTimestamp(),
          activatedBy: PAYMENT_BOT_ACTOR_LABEL,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(orderRef, {
          orderId: input.orderId,
          ownerId: targetUserId,
          payerEmail: hasValidEmail ? canonicalEmail : 'unknown@tibiahuntlab.local',
          tier: limits.tier,
          durationDays: input.durationDays,
          amountBrl: input.amountBrl,
          externalReference: input.externalReference.slice(0, 80),
          activatedAt: serverTimestamp(),
          activatedBy: PAYMENT_BOT_ACTOR_LABEL,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      return {
        outcome: 'activated',
        orderId: input.orderId,
        userId: targetUserId,
        tier: input.tier,
        expiresAtMs: nextExpiresAtMs,
      };
    });
  };

  try {
    return await runOnce(false);
  } catch (error) {
    if (error instanceof RobotActivationError) throw error;
    if (isAuthExpiredError(error)) {
      return await runOnce(true);
    }
    throw error;
  }
}

/**
 * Idempotently rolls back subscription time for a verified Mercado Pago refund.
 * Preserves lifetime admin grants (expiresAt == null) and never deletes user data.
 */
export async function rollbackPixOrderWithBot(
  input: RollbackPixOrderInput,
): Promise<RollbackPixOrderResult> {
  const cleanReason = sanitizeRefundReason(input.refundReason);

  const runOnce = async (forceReauth: boolean): Promise<RollbackPixOrderResult> => {
    const { db } = await ensureBotSignedIn(forceReauth);
    const orderRef = doc(db, 'pix_orders', input.orderId);

    return runTransaction(db, async (tx) => {
      const orderSnap = await tx.get(orderRef);
      const orderData = orderSnap.exists()
        ? (orderSnap.data() as Record<string, unknown>)
        : null;

      // Strict database-level idempotency: never roll back the same refund twice.
      if (orderData && orderData.refundedAt != null) {
        const ownerId = String(orderData.ownerId ?? input.userId ?? '').trim();
        let actualTier: PlanTier = 'free';
        let actualExpiresAtMs: number | null = null;
        if (ownerId && /^[A-Za-z0-9_-]{1,128}$/.test(ownerId)) {
          const existingSubSnap = await tx.get(
            doc(db, 'users', ownerId, 'subscription', 'plan'),
          );
          if (existingSubSnap.exists()) {
            const existingSub = existingSubSnap.data() as Record<string, unknown>;
            const rawTier =
              typeof existingSub.tier === 'string' ? existingSub.tier : 'free';
            actualTier =
              rawTier === 'elite' || rawTier === 'pro' || rawTier === 'visitor'
                ? rawTier
                : 'free';
            actualExpiresAtMs = readTimestampMs(existingSub.expiresAt);
          }
        }
        return {
          outcome: 'already_refunded',
          orderId: input.orderId,
          userId: ownerId,
          tier: actualTier,
          expiresAtMs: actualExpiresAtMs,
        };
      }

      const fallbackOwner =
        orderData && typeof orderData.ownerId === 'string'
          ? orderData.ownerId.trim()
          : '';
      const targetUserId = input.userId?.trim() || fallbackOwner;
      if (!targetUserId || !/^[A-Za-z0-9_-]{1,128}$/.test(targetUserId)) {
        throw new RobotActivationError(
          'missing_target_user',
          'Could not determine the Firebase user UID for this refunded Pix order.',
          false,
        );
      }

      const userRef = doc(db, 'users', targetUserId);
      const subRef = doc(db, 'users', targetUserId, 'subscription', 'plan');

      const [userSnap, subSnap] = await Promise.all([
        tx.get(userRef),
        tx.get(subRef),
      ]);

      const userData = userSnap.exists()
        ? (userSnap.data() as Record<string, unknown>)
        : null;
      const canonicalEmail = normalizeEmail(
        (typeof userData?.email === 'string' ? userData.email : '') ||
          (typeof orderData?.payerEmail === 'string' ? orderData.payerEmail : '') ||
          (input.payerEmail ?? ''),
      );
      const hasValidEmail =
        canonicalEmail.length >= 3 &&
        canonicalEmail.length <= 254 &&
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(canonicalEmail);

      const grantRef =
        hasValidEmail && !ROOT_ADMIN_EMAILS.has(canonicalEmail)
          ? doc(db, 'plan_grants', canonicalEmail)
          : null;
      const grantSnap = grantRef ? await tx.get(grantRef) : null;

      const nowMs = Date.now();
      const subData = subSnap.exists()
        ? (subSnap.data() as Record<string, unknown>)
        : null;
      const currentTierRaw =
        subData && typeof subData.tier === 'string' ? subData.tier : 'free';
      const currentTier: PlanTier =
        currentTierRaw === 'elite' || currentTierRaw === 'pro' || currentTierRaw === 'visitor'
          ? currentTierRaw
          : 'free';
      const currentExpiresAtMs = readTimestampMs(subData?.expiresAt);
      const wasActivated = Boolean(orderData && orderData.activatedAt != null);

      let nextTier: PlanTier = currentTier;
      let nextExpiresAtMs: number | null = currentExpiresAtMs;

      if (
        wasActivated &&
        (currentTier === 'pro' || currentTier === 'elite') &&
        currentExpiresAtMs !== null
      ) {
        const reducedMs = currentExpiresAtMs - input.durationDays * DAY_MS;
        const note = `Reembolso Pix (${input.orderId.slice(0, 48)})`;

        if (reducedMs <= nowMs + 60_000) {
          const freeLimits = PLAN_LIMITS.free;
          nextTier = 'free';
          nextExpiresAtMs = null;

          tx.update(subRef, {
            ownerId: targetUserId,
            tier: freeLimits.tier,
            maxCharacters: freeLimits.maxCharacters,
            maxSimsPerTool: freeLimits.maxSimsPerTool,
            source: 'mercadopago_pix',
            expiresAt: null,
            durationDays: null,
            updatedAt: serverTimestamp(),
          });

          if (grantRef && grantSnap?.exists()) {
            const gData = grantSnap.data() as Record<string, unknown>;
            const grantExpiresAtMs = readTimestampMs(gData.expiresAt);
            if (grantExpiresAtMs !== null) {
              tx.update(grantRef, {
                tier: 'free',
                note,
                expiresAt: null,
                updatedBy: PAYMENT_BOT_ACTOR_LABEL,
                updatedAt: serverTimestamp(),
              });
            }
          }
        } else {
          const nextLimits = PLAN_LIMITS[currentTier];
          const nextExpiresTs = Timestamp.fromMillis(reducedMs);
          nextTier = currentTier;
          nextExpiresAtMs = reducedMs;

          tx.update(subRef, {
            ownerId: targetUserId,
            tier: nextLimits.tier,
            maxCharacters: nextLimits.maxCharacters,
            maxSimsPerTool: nextLimits.maxSimsPerTool,
            source: 'mercadopago_pix',
            expiresAt: nextExpiresTs,
            durationDays: input.durationDays,
            updatedAt: serverTimestamp(),
          });

          if (grantRef && grantSnap?.exists()) {
            const gData = grantSnap.data() as Record<string, unknown>;
            const grantExpiresAtMs = readTimestampMs(gData.expiresAt);
            if (grantExpiresAtMs !== null) {
              tx.update(grantRef, {
                tier: nextLimits.tier,
                note,
                expiresAt: nextExpiresTs,
                updatedBy: PAYMENT_BOT_ACTOR_LABEL,
                updatedAt: serverTimestamp(),
              });
            }
          }
        }
      } else if (currentTier === 'pro' || currentTier === 'elite') {
        const reason = !wasActivated
          ? 'order_not_activated_in_firestore'
          : 'lifetime_grant_preserved';
        console.warn('[mercadopago-rollback] paid plan left unchanged on refund', {
          orderId: input.orderId,
          reason,
          currentTier,
          hasExpiresAt: currentExpiresAtMs !== null,
          durationDays: input.durationDays,
        });
      }

      if (wasActivated && nextTier !== 'free') {
        console.warn('[mercadopago-rollback] plan remains paid after subtracting refund days', {
          orderId: input.orderId,
          nextTier,
          durationDays: input.durationDays,
          remainingDaysApprox:
            nextExpiresAtMs !== null
              ? Math.max(0, Math.ceil((nextExpiresAtMs - nowMs) / DAY_MS))
              : null,
        });
      }

      if (orderSnap.exists()) {
        tx.update(orderRef, {
          refundedAt: serverTimestamp(),
          refundedBy: PAYMENT_BOT_ACTOR_LABEL,
          refundReason: cleanReason,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(orderRef, {
          orderId: input.orderId,
          ownerId: targetUserId,
          payerEmail: hasValidEmail ? canonicalEmail : 'unknown@tibiahuntlab.local',
          tier: input.tier,
          durationDays: input.durationDays,
          amountBrl: input.amountBrl,
          externalReference: input.externalReference.slice(0, 80),
          activatedAt: null,
          activatedBy: null,
          refundedAt: serverTimestamp(),
          refundedBy: PAYMENT_BOT_ACTOR_LABEL,
          refundReason: cleanReason,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      return {
        outcome: 'rolled_back',
        orderId: input.orderId,
        userId: targetUserId,
        tier: nextTier,
        expiresAtMs: nextExpiresAtMs,
      };
    });
  };

  try {
    return await runOnce(false);
  } catch (error) {
    if (error instanceof RobotActivationError) throw error;
    if (isAuthExpiredError(error)) {
      return await runOnce(true);
    }
    throw error;
  }
}

/**
 * Shared server-side verifier and processor for both Mercado Pago webhook and polling.
 * Enforces BRL currency, recognized plan reference, exact offer amount, and idempotency.
 */
export async function processVerifiedMercadoPagoOrder(
  order: NormalizedPixOrder,
  options: { refundReason?: string | null } = {},
): Promise<ProcessVerifiedOrderResult> {
  if (!order.paid && !order.refunded) {
    return { status: 'not_paid', orderId: order.orderId };
  }

  if (order.currency.trim().toUpperCase() !== 'BRL') {
    return { status: 'currency_mismatch', orderId: order.orderId };
  }

  if (!order.inferredTier || !order.inferredDurationDays) {
    return { status: 'unrecognized_plan_reference', orderId: order.orderId };
  }

  const expectedOffer = getBillingOffer(
    order.inferredTier,
    order.inferredDurationDays,
  );
  if (Math.abs(order.amountBrl - expectedOffer.amountBrl) >= 0.01) {
    return { status: 'amount_mismatch', orderId: order.orderId };
  }

  let targetUserId = order.inferredUserId;
  let targetEmail = order.payerEmail;
  if (!targetUserId) {
    const legacy = await lookupLegacyPixOrderOwner(order.orderId);
    if (legacy) {
      targetUserId = legacy.ownerId;
      targetEmail = legacy.payerEmail ?? targetEmail;
    }
  }

  try {
    if (order.refunded) {
      const rollback = await rollbackPixOrderWithBot({
        orderId: order.orderId,
        userId: targetUserId,
        payerEmail: targetEmail,
        tier: expectedOffer.tier,
        durationDays: expectedOffer.durationDays,
        amountBrl: expectedOffer.amountBrl,
        externalReference: order.externalReference,
        refundReason: options.refundReason ?? null,
      });
      return {
        status: rollback.outcome,
        orderId: rollback.orderId,
        userId: rollback.userId,
        tier: rollback.tier,
        durationDays: expectedOffer.durationDays,
        expiresAtMs: rollback.expiresAtMs,
      };
    }

    const activation = await activatePixOrderWithBot({
      orderId: order.orderId,
      userId: targetUserId,
      payerEmail: targetEmail,
      tier: expectedOffer.tier,
      durationDays: expectedOffer.durationDays,
      amountBrl: expectedOffer.amountBrl,
      externalReference: order.externalReference,
    });
    return {
      status: activation.outcome,
      orderId: activation.orderId,
      userId: activation.userId,
      tier: activation.tier,
      durationDays: expectedOffer.durationDays,
      expiresAtMs: activation.expiresAtMs,
    };
  } catch (err) {
    if (err instanceof RobotActivationError && !err.retryable) {
      return {
        status:
          err.code === 'bot_uid_mismatch'
            ? 'bot_uid_mismatch'
            : 'missing_target_user',
        orderId: order.orderId,
      };
    }
    throw err;
  }
}
