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
  collection,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  where,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '@/firebase-applet-config.json';
import {
  type BillingDurationDays,
  type BillingTier,
  computeNextExpirationMs,
  computeRefundPlanAdjustment,
} from '@/lib/billing';
import { normalizeEmail } from '@/lib/adminConstants';
import { PLAN_LIMITS, type PlanTier } from '@/lib/plans';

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
): Promise<{ ownerId: string; payerEmail: string | null } | null> {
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
  };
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

export interface BotPixOrderDoc {
  orderId: string;
  ownerId: string;
  payerEmail: string | null;
  tier: BillingTier;
  durationDays: BillingDurationDays;
  amountBrl: number;
  externalReference: string;
  activatedAtMs: number | null;
  activatedBy: string | null;
  refundedAtMs: number | null;
  refundedBy: string | null;
  refundId: string | null;
  refundStatus: 'refunded' | 'processing' | 'charged_back' | 'failed' | null;
  refundReason: string | null;
  createdAtMs: number | null;
}

function mapBotPixOrderDoc(id: string, data: Record<string, unknown>): BotPixOrderDoc {
  const tierRaw: BillingTier = data.tier === 'elite' ? 'elite' : 'pro';
  const daysNum = Number(data.durationDays);
  const durationDays: BillingDurationDays =
    daysNum === 365 ? 365 : daysNum === 90 ? 90 : 30;
  const emailRaw = typeof data.payerEmail === 'string' ? normalizeEmail(data.payerEmail) : '';
  const refundStatusRaw = data.refundStatus;
  const refundStatus =
    refundStatusRaw === 'refunded' ||
    refundStatusRaw === 'processing' ||
    refundStatusRaw === 'charged_back' ||
    refundStatusRaw === 'failed'
      ? refundStatusRaw
      : null;
  return {
    orderId: typeof data.orderId === 'string' ? data.orderId : id,
    ownerId: typeof data.ownerId === 'string' ? data.ownerId : '',
    payerEmail: emailRaw.includes('@') ? emailRaw : null,
    tier: tierRaw,
    durationDays,
    amountBrl: Number(data.amountBrl ?? 0),
    externalReference: typeof data.externalReference === 'string' ? data.externalReference : '',
    activatedAtMs: readTimestampMs(data.activatedAt),
    activatedBy: typeof data.activatedBy === 'string' ? data.activatedBy : null,
    refundedAtMs: readTimestampMs(data.refundedAt),
    refundedBy: typeof data.refundedBy === 'string' ? data.refundedBy : null,
    refundId: typeof data.refundId === 'string' ? data.refundId : null,
    refundStatus,
    refundReason: typeof data.refundReason === 'string' ? data.refundReason : null,
    createdAtMs: readTimestampMs(data.createdAt),
  };
}

export async function getPixOrderWithBot(orderId: string): Promise<BotPixOrderDoc | null> {
  if (!/^[A-Za-z0-9_-]{4,80}$/.test(orderId)) return null;
  const { db } = await ensureBotSignedIn();
  const snap = await getDoc(doc(db, 'pix_orders', orderId));
  if (!snap.exists()) return null;
  return mapBotPixOrderDoc(snap.id, snap.data() as Record<string, unknown>);
}

export async function listPixOrdersByOwnerWithBot(ownerId: string): Promise<BotPixOrderDoc[]> {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(ownerId)) return [];
  const { db } = await ensureBotSignedIn();
  const q = query(
    collection(db, 'pix_orders'),
    where('ownerId', '==', ownerId),
    limit(50),
  );
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => mapBotPixOrderDoc(d.id, d.data() as Record<string, unknown>))
    .sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));
}

export interface RevokePixOrderInput {
  orderId: string;
  userId: string | null;
  payerEmail: string | null;
  tier: BillingTier;
  durationDays: BillingDurationDays;
  amountBrl: number;
  externalReference: string;
  refundedBy: string;
  refundId: string | null;
  refundStatus: 'refunded' | 'processing' | 'charged_back' | 'failed';
  refundReason?: string | null;
}

export interface RevokePixOrderResult {
  outcome: 'revoked' | 'already_refunded';
  orderId: string;
  userId: string;
  nextTier: PlanTier;
  nextExpiresAtMs: number | null;
  remainingDaysAfter: number;
  planUpdated: boolean;
}

/**
 * Atomically records a refunded Pix order and subtracts only that order's
 * duration days from the user's active subscription (downgrading to free if <= 0 left).
 */
export async function revokePixOrderWithBot(
  input: RevokePixOrderInput,
): Promise<RevokePixOrderResult> {
  const runOnce = async (forceReauth: boolean): Promise<RevokePixOrderResult> => {
    const { db } = await ensureBotSignedIn(forceReauth);
    const orderRef = doc(db, 'pix_orders', input.orderId);

    return runTransaction(db, async (tx) => {
      const orderSnap = await tx.get(orderRef);
      const orderData = orderSnap.exists()
        ? (orderSnap.data() as Record<string, unknown>)
        : null;

      if (orderData && orderData.refundedAt != null) {
        return {
          outcome: 'already_refunded',
          orderId: input.orderId,
          userId: String(orderData.ownerId ?? input.userId ?? ''),
          nextTier: 'free',
          nextExpiresAtMs: null,
          remainingDaysAfter: 0,
          planUpdated: false,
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
      const [userSnap, subSnap] = await Promise.all([tx.get(userRef), tx.get(subRef)]);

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
      const nowMs = Date.now();

      const adjustment = computeRefundPlanAdjustment({
        currentTier,
        currentExpiresAtMs,
        refundedTier: input.tier,
        refundedDurationDays: input.durationDays,
        nowMs,
      });

      if (adjustment.shouldUpdatePlan) {
        const nextLimits = PLAN_LIMITS[adjustment.nextTier];
        const nextExpiresTs =
          adjustment.nextExpiresAtMs !== null
            ? Timestamp.fromMillis(adjustment.nextExpiresAtMs)
            : null;

        tx.set(subRef, {
          ownerId: targetUserId,
          tier: nextLimits.tier,
          maxCharacters: nextLimits.maxCharacters,
          maxSimsPerTool: nextLimits.maxSimsPerTool,
          source: 'mercadopago_pix',
          expiresAt: nextExpiresTs,
          durationDays: adjustment.nextTier === 'free' ? null : input.durationDays,
          updatedAt: serverTimestamp(),
        });

        if (grantRef && grantSnap && grantSnap.exists()) {
          const note =
            adjustment.nextTier === 'free'
              ? `Reembolso Pix (${input.orderId.slice(0, 48)})`
              : `Ajuste reembolso Pix (${input.orderId.slice(0, 42)})`;
          tx.update(grantRef, {
            tier: nextLimits.tier,
            note,
            expiresAt: nextExpiresTs,
            updatedBy: PAYMENT_BOT_ACTOR_LABEL,
            updatedAt: serverTimestamp(),
          });
        }
      }

      const safeRefundReason =
        typeof input.refundReason === 'string' && input.refundReason.trim().length > 0
          ? input.refundReason.trim().slice(0, 200)
          : null;
      const safeRefundBy = input.refundedBy.trim().slice(0, 254) || PAYMENT_BOT_ACTOR_LABEL;
      const safeRefundId =
        typeof input.refundId === 'string' && input.refundId.trim().length > 0
          ? input.refundId.trim().slice(0, 80)
          : null;

      if (orderSnap.exists()) {
        tx.update(orderRef, {
          refundedAt: serverTimestamp(),
          refundedBy: safeRefundBy,
          refundId: safeRefundId,
          refundStatus: input.refundStatus,
          refundReason: safeRefundReason,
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
          activatedBy: PAYMENT_BOT_ACTOR_LABEL,
          refundedAt: serverTimestamp(),
          refundedBy: safeRefundBy,
          refundId: safeRefundId,
          refundStatus: input.refundStatus,
          refundReason: safeRefundReason,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      return {
        outcome: 'revoked',
        orderId: input.orderId,
        userId: targetUserId,
        nextTier: adjustment.nextTier,
        nextExpiresAtMs: adjustment.nextExpiresAtMs,
        remainingDaysAfter: adjustment.remainingDaysAfter,
        planUpdated: adjustment.shouldUpdatePlan,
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
