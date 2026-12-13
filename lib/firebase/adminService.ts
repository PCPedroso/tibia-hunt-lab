'use client';

import type { User } from 'firebase/auth';
import {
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
} from 'firebase/firestore';
import { db } from './client';
import { handleFirestoreError, OperationType } from './errors';
import {
  DEFAULT_FREE_PLAN,
  PLAN_LIMITS,
  type PlanTier,
  type SubscriptionPlan,
  isValidPlanTier,
} from '@/lib/plans';

export const ROOT_ADMIN_EMAILS = [
  'pclpedroso@gmail.com',
  'pclpmarketing@gmail.com',
] as const;

const EMAIL_DOC_REGEX = /^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/;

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
  isRootAdmin: boolean;
  isAdmin: boolean;
  updatedAtMs: number | null;
}

export interface PlanGrantEntry {
  email: string;
  tier: PlanTier;
  note: string;
  updatedBy: string;
  isRootAdmin: boolean;
  updatedAtMs: number | null;
}

export type AdminAuditAction =
  | 'add_admin'
  | 'remove_admin'
  | 'set_plan'
  | 'revoke_plan_grant';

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
  auditLogs: AdminAuditEntry[];
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmailAddress(email: string): boolean {
  const norm = normalizeEmail(email);
  return norm.length >= 3 && norm.length <= 254 && EMAIL_DOC_REGEX.test(norm);
}

export function isRootAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const norm = normalizeEmail(email);
  return (ROOT_ADMIN_EMAILS as readonly string[]).includes(norm);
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

export async function syncUserSubscriptionFromGrants(
  user: User,
): Promise<SubscriptionPlan> {
  const uid = user.uid;
  const planPath = `users/${uid}/subscription/plan`;
  const planRef = doc(db, 'users', uid, 'subscription', 'plan');

  let currentPlan: SubscriptionPlan | null = null;
  try {
    const planSnap = await getDoc(planRef);
    if (planSnap.exists()) {
      const raw = planSnap.data();
      if (isValidPlanTier(raw.tier)) {
        currentPlan = PLAN_LIMITS[raw.tier];
      }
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
  try {
    const grantSnap = await getDoc(doc(db, 'plan_grants', email));
    if (grantSnap.exists()) {
      const rawGrant = grantSnap.data();
      if (isValidPlanTier(rawGrant.tier)) {
        grantTier = rawGrant.tier;
      }
    }
  } catch {
    // Non-fatal: fall back to user's existing subscription doc
  }

  if (grantTier) {
    const desired = PLAN_LIMITS[grantTier];
    if (
      !currentPlan ||
      currentPlan.tier !== desired.tier ||
      currentPlan.maxCharacters !== desired.maxCharacters ||
      currentPlan.maxSimsPerTool !== desired.maxSimsPerTool
    ) {
      try {
        await setDoc(planRef, {
          ownerId: uid,
          tier: desired.tier,
          maxCharacters: desired.maxCharacters,
          maxSimsPerTool: desired.maxSimsPerTool,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, planPath);
      }
    }
    return desired;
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
      const raw = snap.data();
      const tier: PlanTier = isValidPlanTier(raw.tier) ? raw.tier : 'free';
      onPlanUpdate(PLAN_LIMITS[tier]);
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
      isRootAdmin: isRootAdminEmail(email),
      updatedAtMs: toMillis(d.updatedAt),
    };
    grantMap.set(email, entry);
    planGrants.push(entry);
  });
  planGrants.sort((a, b) => (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0));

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
      try {
        const planSnap = await getDoc(doc(db, 'users', u.uid, 'subscription', 'plan'));
        if (planSnap.exists()) {
          const rawTier = planSnap.data().tier;
          if (isValidPlanTier(rawTier)) {
            tier = rawTier;
          }
        }
      } catch {
        // Fallback to default free
      }
      const grant = grantMap.get(u.email);
      if (grant && tier === 'free' && grant.tier !== 'free') {
        // Reflect granted tier if user hasn't re-synced yet
        tier = grant.tier;
      }
      return {
        uid: u.uid,
        displayName: u.displayName,
        email: u.email,
        photoURL: u.photoURL,
        tier,
        grantedTier: grant ? grant.tier : null,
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
  const grantRef = doc(db, 'plan_grants', email);
  const grantPath = `plan_grants/${email}`;

  let existingGrant;
  try {
    existingGrant = await getDoc(grantRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, grantPath);
  }

  if (existingGrant.exists()) {
    try {
      await updateDoc(grantRef, {
        tier,
        note: cleanNote,
        updatedBy: actorEmail,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, grantPath);
    }
  } else {
    try {
      await setDoc(grantRef, {
        email,
        tier,
        note: cleanNote,
        updatedBy: actorEmail,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, grantPath);
    }
  }

  if (matchedUserUid) {
    const sub = PLAN_LIMITS[tier];
    const subPath = `users/${matchedUserUid}/subscription/plan`;
    try {
      await setDoc(doc(db, 'users', matchedUserUid, 'subscription', 'plan'), {
        ownerId: matchedUserUid,
        tier: sub.tier,
        maxCharacters: sub.maxCharacters,
        maxSimsPerTool: sub.maxSimsPerTool,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, subPath);
    }
  }

  await writeAuditLog(
    actorEmail,
    'set_plan',
    email,
    `Tier -> ${tier}${cleanNote ? ` (${cleanNote})` : ''}`,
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
