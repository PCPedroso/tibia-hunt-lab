'use client';

import type { User } from 'firebase/auth';
import {
  Timestamp,
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db } from './client';
import { normalizeEmail } from '@/lib/adminConstants';
import type { BillingDurationDays, BillingTier } from '@/lib/billing';

export interface PixOrderMetadataRecord {
  orderId: string;
  ownerId: string;
  payerEmail: string;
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

function readTsMs(val: unknown): number | null {
  if (val instanceof Timestamp) return val.toMillis();
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: unknown }).toMillis === 'function') {
    const ms = (val as { toMillis: () => number }).toMillis();
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
}

/**
 * Records owner metadata for a newly created Pix order so admins can identify
 * the buyer email and track manual activation status. Never trusted to grant plans.
 */
export async function savePixOrderMetadata(
  user: User,
  params: {
    orderId: string;
    tier: BillingTier;
    durationDays: BillingDurationDays;
    amountBrl: number;
    externalReference?: string;
  },
): Promise<void> {
  const email = normalizeEmail(user.email ?? '');
  if (!user.uid || !email || !/^[A-Za-z0-9_-]{4,80}$/.test(params.orderId)) {
    return;
  }
  const ref = doc(db, 'pix_orders', params.orderId);
  await setDoc(ref, {
    orderId: params.orderId,
    ownerId: user.uid,
    payerEmail: email,
    tier: params.tier,
    durationDays: params.durationDays,
    amountBrl: params.amountBrl,
    externalReference: (params.externalReference ?? '').slice(0, 80),
    activatedAt: null,
    activatedBy: null,
    refundedAt: null,
    refundedBy: null,
    refundReason: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

function parseRefundStatus(
  raw: unknown,
): 'refunded' | 'processing' | 'charged_back' | 'failed' | null {
  if (raw === 'refunded' || raw === 'processing' || raw === 'charged_back' || raw === 'failed') {
    return raw;
  }
  return null;
}

/**
 * Loads up to 200 Pix order metadata docs for verified admins.
 * Gracefully returns an empty map if the updated firestore.rules haven't been published yet.
 */
export async function fetchPixOrderMetadataMap(): Promise<Map<string, PixOrderMetadataRecord>> {
  const map = new Map<string, PixOrderMetadataRecord>();
  try {
    const q = query(
      collection(db, 'pix_orders'),
      orderBy('createdAt', 'desc'),
      limit(200),
    );
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      const data = d.data() as Record<string, unknown>;
      const orderId = typeof data.orderId === 'string' ? data.orderId : d.id;
      const tierRaw = data.tier === 'elite' ? 'elite' : 'pro';
      const daysRaw = Number(data.durationDays);
      const durationDays: BillingDurationDays =
        daysRaw === 365 ? 365 : daysRaw === 90 ? 90 : 30;
      map.set(orderId, {
        orderId,
        ownerId: String(data.ownerId ?? ''),
        payerEmail: normalizeEmail(String(data.payerEmail ?? '')),
        tier: tierRaw,
        durationDays,
        amountBrl: Number(data.amountBrl ?? 0),
        externalReference: String(data.externalReference ?? ''),
        activatedAtMs: readTsMs(data.activatedAt),
        activatedBy: typeof data.activatedBy === 'string' ? data.activatedBy : null,
        refundedAtMs: readTsMs(data.refundedAt),
        refundedBy: typeof data.refundedBy === 'string' ? data.refundedBy : null,
        refundId: typeof data.refundId === 'string' ? data.refundId : null,
        refundStatus: parseRefundStatus(data.refundStatus),
        refundReason: typeof data.refundReason === 'string' ? data.refundReason : null,
        createdAtMs: readTsMs(data.createdAt),
      });
    }
  } catch {
    // Graceful fallback if rules aren't deployed yet
  }
  return map;
}

export async function markPixOrderActivated(
  adminUser: User,
  orderId: string,
): Promise<void> {
  const adminEmail = normalizeEmail(adminUser.email ?? '');
  if (!adminEmail || !/^[A-Za-z0-9_-]{4,80}$/.test(orderId)) return;
  const ref = doc(db, 'pix_orders', orderId);
  await updateDoc(ref, {
    activatedAt: serverTimestamp(),
    activatedBy: adminEmail,
    updatedAt: serverTimestamp(),
  });
}
