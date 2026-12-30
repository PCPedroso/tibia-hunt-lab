'use client';

import type { User } from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db } from './client';
import { handleFirestoreError, OperationType } from './errors';
import {
  DEFAULT_FREE_PLAN,
  PLAN_LIMITS,
  type PlanSource,
  type PlanTier,
  type SubscriptionPlan,
  isValidPlanTier,
} from '@/lib/plans';
import {
  DAY_MS,
  type BillingTier,
  isBillingTier,
  isPlanExpired,
  isValidPromoCodeFormat,
  normalizePromoCode,
  resolveEffectivePlan,
} from '@/lib/billing';

import {
  ROOT_ADMIN_EMAILS,
  isRootAdminEmail,
  isValidEmailAddress,
  normalizeEmail,
} from '@/lib/adminConstants';

export {
  ROOT_ADMIN_EMAILS,
  isRootAdminEmail,
  isValidEmailAddress,
  normalizeEmail,
};

export interface AdminEmailEntry {
  email: string;
  isRoot: boolean;
  addedBy: string;
  note: string;
  createdAtMs: number | null;
}

export interface AdminUserSummary {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  tier: PlanTier;
  grantedTier: PlanTier | null;
  expiresAtMs: number | null;
  expired: boolean;
  source: PlanSource | null;
  isRootAdmin: boolean;
  isAdmin: boolean;
  updatedAtMs: number | null;
}

export interface PlanGrantEntry {
  email: string;
  tier: PlanTier;
  note: string;
  updatedBy: string;
  expiresAtMs: number | null;
  isRootAdmin: boolean;
  updatedAtMs: number | null;
}

export type AdminAuditAction =
  | 'add_admin'
  | 'remove_admin'
  | 'set_plan'
  | 'revoke_plan_grant'
  | 'create_promo_code'
  | 'update_promo_code'
  | 'delete_promo_code'
  | 'refund_pix_order';

export interface PromoCodeEntry {
  code: string;
  tier: BillingTier;
  durationDays: number;
  maxRedemptions: number;
  redeemedCount: number;
  active: boolean;
  validUntilMs: number | null;
  note: string;
  createdBy: string;
  createdAtMs: number | null;
  updatedAtMs: number | null;
}

export type RedeemPromoErrorCode =
  | 'sign_in_required'
  | 'invalid_format'
  | 'not_found'
  | 'inactive'
  | 'expired'
  | 'sold_out'
  | 'already_redeemed'
  | 'higher_plan_active'
  | 'unknown';

export type RedeemPromoResult =
  | {
      ok: true;
      code: string;
      tier: BillingTier;
      durationDays: number;
      expiresAtMs: number;
      plan: SubscriptionPlan;
    }
  | {
      ok: false;
      error: RedeemPromoErrorCode;
    };

export interface AdminAuditEntry {
  id: string;
  actorEmail: string;
  action: AdminAuditAction;
  targetEmail: string;
  details: string;
  createdAtMs: number | null;
}

export interface AdminUserQuotaDetail {
  uid: string;
  charactersCount: number;
  simulationsTotal: number;
  simulationsByTool: {
    supplies: number;
    combat: number;
    hunt: number;
    reports: number;
  };
}

export interface AdminDashboardData {
  admins: AdminEmailEntry[];
  users: AdminUserSummary[];
  planGrants: PlanGrantEntry[];
  promoCodes: PromoCodeEntry[];
  auditLogs: AdminAuditEntry[];
}

export function canModifyUserPlan(
  actorEmail: string | null | undefined,
  targetEmail: string,
): boolean {
  if (!actorEmail || !isValidEmailAddress(targetEmail)) return false;
  const actorNorm = normalizeEmail(actorEmail);
  const targetNorm = normalizeEmail(targetEmail);
  if (isRootAdminEmail(targetNorm)) {
    return actorNorm === targetNorm;
  }
  return true;
}

function toMillis(ts: unknown): number | null {
  if (
    ts &&
    typeof ts === 'object' &&
    'toMillis' in ts &&
    typeof (ts as { toMillis?: unknown }).toMillis === 'function'
  ) {
    return (ts as { toMillis: () => number }).toMillis();
  }
  return null;
}

function makeAuditLogId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `log_${Date.now()}_${rand}`;
}

async function writeAuditLog(
  actorEmail: string,
  action: AdminAuditAction,
  targetEmail: string,
  details: string,
): Promise<void> {
  const id = makeAuditLogId();
  const path = `admin_audit_logs/${id}`;
  try {
    await setDoc(doc(db, 'admin_audit_logs', id), {
      actorEmail: normalizeEmail(actorEmail),
      action,
      targetEmail: normalizeEmail(targetEmail),
      details: details.trim().slice(0, 240),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function recordAdminPixRefundAudit(
  actorEmail: string,
  targetEmail: string,
  details: string,
): Promise<void> {
  const safeTarget = normalizeEmail(targetEmail) || 'unknown@tibiahuntlab.local';
  try {
    await writeAuditLog(actorEmail, 'refund_pix_order', safeTarget, details);
  } catch {
    // Best-effort audit entry; never fail after Mercado Pago refund already succeeded.
  }
}

export async function resolveAdminAccess(user: User | null): Promise<boolean> {
  if (!user || !user.email || !user.emailVerified) {
    return false;
  }
  const email = normalizeEmail(user.email);
  if (!isValidEmailAddress(email)) {
    return false;
  }
  if (isRootAdminEmail(email)) {
    return true;
  }
  try {
    const snap = await getDoc(doc(db, 'admin_emails', email));
    return snap.exists();
  } catch {
    return false;
  }
}

function parsePlanSource(value: unknown): PlanSource | undefined {
  if (
    value === 'admin' ||
    value === 'promo_code' ||
    value === 'mercadopago_pix'
  ) {
    return value;
  }
  return undefined;
}

function parseSubscriptionDoc(raw: Record<string, unknown>): SubscriptionPlan {
  const rawTier: PlanTier = isValidPlanTier(raw.tier) ? raw.tier : 'free';
  const expiresAtMs = toMillis(raw.expiresAt);
  const source = parsePlanSource(raw.source);
  const promoCode =
    typeof raw.promoCode === 'string' && raw.promoCode.length > 0
      ? raw.promoCode
      : null;
  return resolveEffectivePlan(rawTier, { expiresAtMs, source, promoCode });
}

export async function syncUserSubscriptionFromGrants(
  user: User,
): Promise<SubscriptionPlan> {
  const uid = user.uid;
  const planPath = `users/${uid}/subscription/plan`;
  const planRef = doc(db, 'users', uid, 'subscription', 'plan');

  let currentPlan: SubscriptionPlan | null = null;
  let currentRawTier: PlanTier | null = null;
  try {
    const planSnap = await getDoc(planRef);
    if (planSnap.exists()) {
      const raw = planSnap.data() as Record<string, unknown>;
      if (isValidPlanTier(raw.tier)) {
        currentRawTier = raw.tier;
      }
      currentPlan = parseSubscriptionDoc(raw);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, planPath);
  }

  if (!user.email || !user.emailVerified) {
    return currentPlan ?? DEFAULT_FREE_PLAN;
  }

  const email = normalizeEmail(user.email);
  if (!isValidEmailAddress(email)) {
    return currentPlan ?? DEFAULT_FREE_PLAN;
  }

  let grantTier: PlanTier | null = null;
  let grantExpiresAtMs: number | null = null;
  try {
    const grantSnap = await getDoc(doc(db, 'plan_grants', email));
    if (grantSnap.exists()) {
      const rawGrant = grantSnap.data();
      if (isValidPlanTier(rawGrant.tier)) {
        grantTier = rawGrant.tier;
        grantExpiresAtMs = toMillis(rawGrant.expiresAt);
      }
    }
  } catch {
    // Non-fatal: fall back to user's existing subscription doc
  }

  if (grantTier && !isPlanExpired(grantExpiresAtMs)) {
    const desiredLimits = PLAN_LIMITS[grantTier];
    const shouldWrite =
      !currentPlan ||
      currentRawTier !== desiredLimits.tier ||
      currentPlan.maxCharacters !== desiredLimits.maxCharacters ||
      currentPlan.maxSimsPerTool !== desiredLimits.maxSimsPerTool ||
      (grantExpiresAtMs !== null && currentPlan.expiresAtMs !== grantExpiresAtMs);

    if (shouldWrite) {
      const payload: Record<string, unknown> = {
        ownerId: uid,
        tier: desiredLimits.tier,
        maxCharacters: desiredLimits.maxCharacters,
        maxSimsPerTool: desiredLimits.maxSimsPerTool,
        source: 'admin',
        updatedAt: serverTimestamp(),
      };
      if (grantExpiresAtMs !== null) {
        payload.expiresAt = Timestamp.fromMillis(grantExpiresAtMs);
      }
      try {
        await setDoc(planRef, payload);
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, planPath);
      }
    }
    return resolveEffectivePlan(grantTier, {
      expiresAtMs: grantExpiresAtMs,
      source: 'admin',
    });
  }

  return currentPlan ?? DEFAULT_FREE_PLAN;
}

export function subscribeUserPlan(
  uid: string,
  onPlanUpdate: (plan: SubscriptionPlan) => void,
): () => void {
  const planPath = `users/${uid}/subscription/plan`;
  const planRef = doc(db, 'users', uid, 'subscription', 'plan');
  return onSnapshot(
    planRef,
    (snap) => {
      if (!snap.exists()) {
        onPlanUpdate(DEFAULT_FREE_PLAN);
        return;
      }
      onPlanUpdate(parseSubscriptionDoc(snap.data() as Record<string, unknown>));
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, planPath);
    },
  );
}

export async function fetchAdminDashboardData(): Promise<AdminDashboardData> {
  let adminsSnap;
  try {
    adminsSnap = await getDocs(query(collection(db, 'admin_emails'), limit(100)));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admin_emails');
  }

  let usersSnap;
  try {
    usersSnap = await getDocs(query(collection(db, 'users'), limit(100)));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }

  let grantsSnap;
  try {
    grantsSnap = await getDocs(query(collection(db, 'plan_grants'), limit(200)));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'plan_grants');
  }

  let auditSnap;
  try {
    auditSnap = await getDocs(
      query(
        collection(db, 'admin_audit_logs'),
        orderBy('createdAt', 'desc'),
        limit(50),
      ),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admin_audit_logs');
  }

  let promoSnap;
  try {
    promoSnap = await getDocs(query(collection(db, 'promo_codes'), limit(100)));
  } catch {
    promoSnap = null;
  }

  const adminMap = new Map<string, AdminEmailEntry>();
  for (const rootEmail of ROOT_ADMIN_EMAILS) {
    adminMap.set(rootEmail, {
      email: rootEmail,
      isRoot: true,
      addedBy: 'system',
      note: '',
      createdAtMs: null,
    });
  }

  adminsSnap.forEach((docSnap) => {
    const d = docSnap.data();
    const email = normalizeEmail(String(d.email ?? docSnap.id));
    if (!isValidEmailAddress(email)) return;
    const isRoot = isRootAdminEmail(email);
    adminMap.set(email, {
      email,
      isRoot,
      addedBy: isRoot ? 'system' : String(d.addedBy ?? ''),
      note: String(d.note ?? ''),
      createdAtMs: toMillis(d.createdAt),
    });
  });

  const admins = Array.from(adminMap.values()).sort((a, b) => {
    if (a.isRoot !== b.isRoot) return a.isRoot ? -1 : 1;
    return a.email.localeCompare(b.email);
  });

  const grantMap = new Map<string, PlanGrantEntry>();
  const planGrants: PlanGrantEntry[] = [];
  grantsSnap.forEach((docSnap) => {
    const d = docSnap.data();
    const email = normalizeEmail(String(d.email ?? docSnap.id));
    if (!isValidEmailAddress(email)) return;
    const tier: PlanTier = isValidPlanTier(d.tier) ? d.tier : 'free';
    const entry: PlanGrantEntry = {
      email,
      tier,
      note: String(d.note ?? ''),
      updatedBy: String(d.updatedBy ?? ''),
      expiresAtMs: toMillis(d.expiresAt),
      isRootAdmin: isRootAdminEmail(email),
      updatedAtMs: toMillis(d.updatedAt),
    };
    grantMap.set(email, entry);
    planGrants.push(entry);
  });
  planGrants.sort((a, b) => (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0));

  const promoCodes: PromoCodeEntry[] = [];
  promoSnap?.forEach((docSnap) => {
    const d = docSnap.data();
    const code = normalizePromoCode(String(d.code ?? docSnap.id));
    if (!isValidPromoCodeFormat(code)) return;
    const tier: BillingTier = isBillingTier(d.tier) ? d.tier : 'pro';
    promoCodes.push({
      code,
      tier,
      durationDays: typeof d.durationDays === 'number' ? d.durationDays : 7,
      maxRedemptions: typeof d.maxRedemptions === 'number' ? d.maxRedemptions : 1,
      redeemedCount: typeof d.redeemedCount === 'number' ? d.redeemedCount : 0,
      active: Boolean(d.active),
      validUntilMs: toMillis(d.validUntil),
      note: String(d.note ?? ''),
      createdBy: String(d.createdBy ?? ''),
      createdAtMs: toMillis(d.createdAt),
      updatedAtMs: toMillis(d.updatedAt),
    });
  });
  promoCodes.sort((a, b) => (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0));

  const userRowsRaw: Array<{
    uid: string;
    displayName: string;
    email: string;
    photoURL: string;
    updatedAtMs: number | null;
  }> = [];
  usersSnap.forEach((docSnap) => {
    const d = docSnap.data();
    userRowsRaw.push({
      uid: String(d.uid ?? docSnap.id),
      displayName: String(d.displayName ?? ''),
      email: normalizeEmail(String(d.email ?? '')),
      photoURL: String(d.photoURL ?? ''),
      updatedAtMs: toMillis(d.updatedAt),
    });
  });

  const users = await Promise.all(
    userRowsRaw.map(async (u): Promise<AdminUserSummary> => {
      let tier: PlanTier = 'free';
      let expiresAtMs: number | null = null;
      let expired = false;
      let source: PlanSource | null = null;
      try {
        const planSnap = await getDoc(doc(db, 'users', u.uid, 'subscription', 'plan'));
        if (planSnap.exists()) {
          const parsed = parseSubscriptionDoc(planSnap.data() as Record<string, unknown>);
          tier = parsed.tier;
          expiresAtMs = parsed.expiresAtMs ?? null;
          expired = Boolean(parsed.expired);
          source = parsed.source ?? null;
        }
      } catch {
        // Fallback to default free
      }
      const grant = grantMap.get(u.email);
      if (grant && tier === 'free' && grant.tier !== 'free' && !isPlanExpired(grant.expiresAtMs)) {
        // Reflect granted tier if user hasn't re-synced yet
        tier = grant.tier;
        expiresAtMs = grant.expiresAtMs;
        expired = false;
        source = 'admin';
      }
      return {
        uid: u.uid,
        displayName: u.displayName,
        email: u.email,
        photoURL: u.photoURL,
        tier,
        grantedTier: grant ? grant.tier : null,
        expiresAtMs,
        expired,
        source,
        isRootAdmin: isRootAdminEmail(u.email),
        isAdmin: adminMap.has(u.email),
        updatedAtMs: u.updatedAtMs,
      };
    }),
  );

  users.sort((a, b) => {
    if (a.isRootAdmin !== b.isRootAdmin) return a.isRootAdmin ? -1 : 1;
    if (a.isAdmin !== b.isAdmin) return a.isAdmin ? -1 : 1;
    return (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0);
  });

  const auditLogs: AdminAuditEntry[] = [];
  auditSnap.forEach((docSnap) => {
    const d = docSnap.data();
    const action = String(d.action ?? 'set_plan') as AdminAuditAction;
    auditLogs.push({
      id: docSnap.id,
      actorEmail: String(d.actorEmail ?? ''),
      action,
      targetEmail: String(d.targetEmail ?? ''),
      details: String(d.details ?? ''),
      createdAtMs: toMillis(d.createdAt),
    });
  });

  return {
    admins,
    users,
    planGrants,
    promoCodes,
    auditLogs,
  };
}

export async function fetchAdminUserQuotaDetail(
  targetUid: string,
): Promise<AdminUserQuotaDetail> {
  let charsSnap;
  try {
    charsSnap = await getDocs(
      query(collection(db, 'users', targetUid, 'characters'), limit(20)),
    );
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.LIST,
      `users/${targetUid}/characters`,
    );
  }

  let simsSnap;
  try {
    simsSnap = await getDocs(
      query(collection(db, 'users', targetUid, 'simulations'), limit(120)),
    );
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.LIST,
      `users/${targetUid}/simulations`,
    );
  }

  const simulationsByTool = {
    supplies: 0,
    combat: 0,
    hunt: 0,
    reports: 0,
  };

  simsSnap.forEach((docSnap) => {
    const tool: unknown = docSnap.data().tool;
    if (
      tool === 'supplies' ||
      tool === 'combat' ||
      tool === 'hunt' ||
      tool === 'reports'
    ) {
      simulationsByTool[tool] += 1;
    }
  });

  return {
    uid: targetUid,
    charactersCount: charsSnap.size,
    simulationsTotal: simsSnap.size,
    simulationsByTool,
  };
}

export async function addAdminEmail(
  actorUser: User,
  targetEmailRaw: string,
  note = '',
): Promise<void> {
  if (!actorUser.email || !actorUser.emailVerified) {
    throw new Error('Verified actor email required.');
  }
  const email = normalizeEmail(targetEmailRaw);
  if (!isValidEmailAddress(email)) {
    throw new Error('Invalid email address.');
  }

  const ref = doc(db, 'admin_emails', email);
  const path = `admin_emails/${email}`;
  const cleanNote = note.trim().slice(0, 160);

  let existingSnap;
  try {
    existingSnap = await getDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (existingSnap.exists()) {
    try {
      await updateDoc(ref, {
        note: cleanNote,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  } else {
    try {
      await setDoc(ref, {
        email,
        addedBy: normalizeEmail(actorUser.email),
        note: cleanNote,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }

  await writeAuditLog(
    actorUser.email,
    'add_admin',
    email,
    cleanNote ? `Added admin (${cleanNote})` : 'Added admin',
  );
}

export async function removeAdminEmail(
  actorUser: User,
  targetEmailRaw: string,
): Promise<void> {
  if (!actorUser.email || !actorUser.emailVerified) {
    throw new Error('Verified actor email required.');
  }
  const email = normalizeEmail(targetEmailRaw);
  if (!isValidEmailAddress(email)) {
    throw new Error('Invalid email address.');
  }
  if (isRootAdminEmail(email)) {
    throw new Error('Root administrators cannot be removed.');
  }

  const path = `admin_emails/${email}`;
  try {
    await deleteDoc(doc(db, 'admin_emails', email));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }

  await writeAuditLog(
    actorUser.email,
    'remove_admin',
    email,
    'Removed admin access',
  );
}

export async function setUserPlanByEmail(
  actorUser: User,
  targetEmailRaw: string,
  tier: PlanTier,
  matchedUserUid?: string,
  note = '',
  durationDays: number | null = null,
): Promise<void> {
  if (!actorUser.email || !actorUser.emailVerified) {
    throw new Error('Verified actor email required.');
  }
  if (!isValidPlanTier(tier)) {
    throw new Error('Invalid plan tier.');
  }
  const email = normalizeEmail(targetEmailRaw);
  if (!isValidEmailAddress(email)) {
    throw new Error('Invalid email address.');
  }
  if (!canModifyUserPlan(actorUser.email, email)) {
    throw new Error('Root admin levels can only be self-modified.');
  }

  const actorEmail = normalizeEmail(actorUser.email);
  const cleanNote = note.trim().slice(0, 160);
  const safeDays =
    typeof durationDays === 'number' && Number.isFinite(durationDays) && durationDays > 0
      ? Math.min(3650, Math.floor(durationDays))
      : null;
  const expiresAtTs =
    safeDays !== null && (tier === 'pro' || tier === 'elite')
      ? Timestamp.fromMillis(Date.now() + safeDays * DAY_MS)
      : null;

  const grantRef = doc(db, 'plan_grants', email);
  const grantPath = `plan_grants/${email}`;

  let existingGrant;
  try {
    existingGrant = await getDoc(grantRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, grantPath);
  }

  const grantUpdate: Record<string, unknown> = {
    tier,
    note: cleanNote,
    updatedBy: actorEmail,
    expiresAt: expiresAtTs,
    updatedAt: serverTimestamp(),
  };

  if (existingGrant.exists()) {
    try {
      await updateDoc(grantRef, grantUpdate);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, grantPath);
    }
  } else {
    try {
      await setDoc(grantRef, {
        email,
        ...grantUpdate,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, grantPath);
    }
  }

  if (matchedUserUid) {
    const sub = PLAN_LIMITS[tier];
    const subPath = `users/${matchedUserUid}/subscription/plan`;
    const subPayload: Record<string, unknown> = {
      ownerId: matchedUserUid,
      tier: sub.tier,
      maxCharacters: sub.maxCharacters,
      maxSimsPerTool: sub.maxSimsPerTool,
      source: 'admin',
      expiresAt: expiresAtTs,
      durationDays: safeDays,
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'users', matchedUserUid, 'subscription', 'plan'), subPayload);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, subPath);
    }
  }

  const durationSuffix = safeDays ? ` (${safeDays}d)` : '';
  await writeAuditLog(
    actorEmail,
    'set_plan',
    email,
    `Tier -> ${tier}${durationSuffix}${cleanNote ? ` · ${cleanNote}` : ''}`,
  );
}

export async function revokePlanGrantByEmail(
  actorUser: User,
  targetEmailRaw: string,
  matchedUserUid?: string,
): Promise<void> {
  if (!actorUser.email || !actorUser.emailVerified) {
    throw new Error('Verified actor email required.');
  }
  const email = normalizeEmail(targetEmailRaw);
  if (!isValidEmailAddress(email)) {
    throw new Error('Invalid email address.');
  }
  if (!canModifyUserPlan(actorUser.email, email)) {
    throw new Error('Root admin levels can only be self-modified.');
  }

  const grantPath = `plan_grants/${email}`;
  try {
    await deleteDoc(doc(db, 'plan_grants', email));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, grantPath);
  }

  if (matchedUserUid) {
    const subPath = `users/${matchedUserUid}/subscription/plan`;
    try {
      await setDoc(doc(db, 'users', matchedUserUid, 'subscription', 'plan'), {
        ownerId: matchedUserUid,
        tier: DEFAULT_FREE_PLAN.tier,
        maxCharacters: DEFAULT_FREE_PLAN.maxCharacters,
        maxSimsPerTool: DEFAULT_FREE_PLAN.maxSimsPerTool,
        source: 'admin',
        expiresAt: null,
        durationDays: null,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, subPath);
    }
  }

  await writeAuditLog(
    actorUser.email,
    'revoke_plan_grant',
    email,
    'Reverted to default free tier',
  );
}

export interface CreatePromoCodeInput {
  code: string;
  tier: BillingTier;
  durationDays: number;
  maxRedemptions: number;
  validForDays: number;
  note?: string;
}

export async function createPromoCode(
  actorUser: User,
  input: CreatePromoCodeInput,
): Promise<PromoCodeEntry> {
  if (!actorUser.email || !actorUser.emailVerified) {
    throw new Error('Verified actor email required.');
  }
  const code = normalizePromoCode(input.code);
  if (!isValidPromoCodeFormat(code)) {
    throw new Error('Invalid promo code format.');
  }
  if (!isBillingTier(input.tier)) {
    throw new Error('Promo tier must be pro or elite.');
  }
  const durationDays = Math.max(1, Math.min(365, Math.floor(input.durationDays)));
  const maxRedemptions = Math.max(1, Math.min(10000, Math.floor(input.maxRedemptions)));
  const validForDays = Math.max(1, Math.min(365, Math.floor(input.validForDays)));
  const validUntilMs = Date.now() + validForDays * DAY_MS;
  const note = (input.note ?? '').trim().slice(0, 160);
  const actorEmail = normalizeEmail(actorUser.email);

  const ref = doc(db, 'promo_codes', code);
  const path = `promo_codes/${code}`;
  try {
    await setDoc(ref, {
      code,
      tier: input.tier,
      durationDays,
      maxRedemptions,
      redeemedCount: 0,
      active: true,
      validUntil: Timestamp.fromMillis(validUntilMs),
      note,
      createdBy: actorEmail,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  await writeAuditLog(
    actorEmail,
    'create_promo_code',
    actorEmail,
    `Promo ${code}: ${input.tier} · ${durationDays}d · ${maxRedemptions} uses`,
  );

  return {
    code,
    tier: input.tier,
    durationDays,
    maxRedemptions,
    redeemedCount: 0,
    active: true,
    validUntilMs,
    note,
    createdBy: actorEmail,
    createdAtMs: Date.now(),
    updatedAtMs: Date.now(),
  };
}

export async function togglePromoCodeActive(
  actorUser: User,
  rawCode: string,
  active: boolean,
): Promise<void> {
  if (!actorUser.email || !actorUser.emailVerified) {
    throw new Error('Verified actor email required.');
  }
  const code = normalizePromoCode(rawCode);
  if (!isValidPromoCodeFormat(code)) {
    throw new Error('Invalid promo code format.');
  }
  const path = `promo_codes/${code}`;
  try {
    await updateDoc(doc(db, 'promo_codes', code), {
      active,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  const actorEmail = normalizeEmail(actorUser.email);
  await writeAuditLog(
    actorEmail,
    'update_promo_code',
    actorEmail,
    `Promo ${code} -> ${active ? 'active' : 'paused'}`,
  );
}

export async function deletePromoCode(
  actorUser: User,
  rawCode: string,
): Promise<void> {
  if (!actorUser.email || !actorUser.emailVerified) {
    throw new Error('Verified actor email required.');
  }
  const code = normalizePromoCode(rawCode);
  if (!isValidPromoCodeFormat(code)) {
    throw new Error('Invalid promo code format.');
  }
  const path = `promo_codes/${code}`;
  try {
    await deleteDoc(doc(db, 'promo_codes', code));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }

  const actorEmail = normalizeEmail(actorUser.email);
  await writeAuditLog(
    actorEmail,
    'delete_promo_code',
    actorEmail,
    `Deleted promo ${code}`,
  );
}

const TIER_RANK: Record<PlanTier, number> = {
  visitor: 0,
  free: 1,
  pro: 2,
  elite: 3,
};

export async function redeemPromoCode(
  user: User | null,
  rawCode: string,
): Promise<RedeemPromoResult> {
  if (!user || !user.emailVerified) {
    return { ok: false, error: 'sign_in_required' };
  }
  const code = normalizePromoCode(rawCode);
  if (!isValidPromoCodeFormat(code)) {
    return { ok: false, error: 'invalid_format' };
  }

  const promoRef = doc(db, 'promo_codes', code);
  const redemptionId = `${user.uid}_${code}`;
  const redemptionRef = doc(db, 'promo_redemptions', redemptionId);
  const planRef = doc(db, 'users', user.uid, 'subscription', 'plan');

  let promoSnap;
  try {
    promoSnap = await getDoc(promoRef);
  } catch {
    return { ok: false, error: 'unknown' };
  }

  if (!promoSnap.exists()) {
    return { ok: false, error: 'not_found' };
  }

  const promo = promoSnap.data();
  const tier: BillingTier = isBillingTier(promo.tier) ? promo.tier : 'pro';
  const durationDays =
    typeof promo.durationDays === 'number' && promo.durationDays >= 1
      ? Math.floor(promo.durationDays)
      : 0;
  const maxRedemptions =
    typeof promo.maxRedemptions === 'number' ? Math.floor(promo.maxRedemptions) : 0;
  const redeemedCount =
    typeof promo.redeemedCount === 'number' ? Math.floor(promo.redeemedCount) : 0;
  const active = Boolean(promo.active);
  const validUntilMs = toMillis(promo.validUntil);

  if (!active) return { ok: false, error: 'inactive' };
  if (validUntilMs !== null && validUntilMs <= Date.now()) {
    return { ok: false, error: 'expired' };
  }
  if (durationDays <= 0 || redeemedCount >= maxRedemptions) {
    return { ok: false, error: 'sold_out' };
  }

  try {
    const existingRedemption = await getDoc(redemptionRef);
    if (existingRedemption.exists()) {
      return { ok: false, error: 'already_redeemed' };
    }
  } catch {
    return { ok: false, error: 'unknown' };
  }

  const expiresAtMs = Date.now() + durationDays * DAY_MS;

  try {
    const currentPlanSnap = await getDoc(planRef);
    if (currentPlanSnap.exists()) {
      const currentPlan = parseSubscriptionDoc(
        currentPlanSnap.data() as Record<string, unknown>,
      );
      if (
        !currentPlan.expired &&
        TIER_RANK[currentPlan.tier] >= TIER_RANK[tier] &&
        (currentPlan.expiresAtMs == null || currentPlan.expiresAtMs >= expiresAtMs)
      ) {
        return { ok: false, error: 'higher_plan_active' };
      }
    }
  } catch {
    // Continue; Firestore rules still validate the batch atomically
  }

  const limits = PLAN_LIMITS[tier];
  const expiresAtTs = Timestamp.fromMillis(expiresAtMs);

  const batch = writeBatch(db);
  batch.update(promoRef, {
    redeemedCount: redeemedCount + 1,
    updatedAt: serverTimestamp(),
  });
  batch.set(redemptionRef, {
    ownerId: user.uid,
    code,
    tier,
    durationDays,
    expiresAt: expiresAtTs,
    createdAt: serverTimestamp(),
  });
  batch.set(planRef, {
    ownerId: user.uid,
    tier: limits.tier,
    maxCharacters: limits.maxCharacters,
    maxSimsPerTool: limits.maxSimsPerTool,
    source: 'promo_code',
    promoCode: code,
    durationDays,
    expiresAt: expiresAtTs,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch {
    return { ok: false, error: 'unknown' };
  }

  return {
    ok: true,
    code,
    tier,
    durationDays,
    expiresAtMs,
    plan: resolveEffectivePlan(tier, {
      expiresAtMs,
      source: 'promo_code',
      promoCode: code,
    }),
  };
}
