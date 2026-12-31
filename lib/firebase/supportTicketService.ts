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
  where,
} from 'firebase/firestore';
import { db } from './client';
import { normalizeEmail } from '@/lib/adminConstants';

export type SupportTicketStatus = 'open' | 'in_review' | 'resolved';

export interface SupportTicketRecord {
  ticketId: string;
  orderId: string;
  ownerId: string;
  ownerEmail: string;
  category: 'refund_failure';
  amountBrl: number;
  errorCode: string | null;
  xRequestId: string | null;
  reason: string;
  status: SupportTicketStatus;
  resolutionNote: string | null;
  resolvedBy: string | null;
  createdAtMs: number | null;
  updatedAtMs: number | null;
}

function readTsMs(val: unknown): number | null {
  if (val instanceof Timestamp) return val.toMillis();
  if (
    val &&
    typeof val === 'object' &&
    'toMillis' in val &&
    typeof (val as { toMillis: unknown }).toMillis === 'function'
  ) {
    const ms = (val as { toMillis: () => number }).toMillis();
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
}

function parseTicketDoc(id: string, data: Record<string, unknown>): SupportTicketRecord {
  const statusRaw = String(data.status ?? 'open');
  const status: SupportTicketStatus =
    statusRaw === 'in_review' || statusRaw === 'resolved' ? statusRaw : 'open';

  return {
    ticketId: typeof data.ticketId === 'string' ? data.ticketId : id,
    orderId: String(data.orderId ?? ''),
    ownerId: String(data.ownerId ?? ''),
    ownerEmail: normalizeEmail(String(data.ownerEmail ?? '')),
    category: 'refund_failure',
    amountBrl: Number(data.amountBrl ?? 0),
    errorCode: typeof data.errorCode === 'string' && data.errorCode ? data.errorCode : null,
    xRequestId:
      typeof data.xRequestId === 'string' && data.xRequestId ? data.xRequestId : null,
    reason: String(data.reason ?? ''),
    status,
    resolutionNote:
      typeof data.resolutionNote === 'string' && data.resolutionNote
        ? data.resolutionNote
        : null,
    resolvedBy:
      typeof data.resolvedBy === 'string' && data.resolvedBy ? data.resolvedBy : null,
    createdAtMs: readTsMs(data.createdAt),
    updatedAtMs: readTsMs(data.updatedAt),
  };
}

function buildTicketId(orderId: string): string {
  const safeOrder = orderId.replace(/[^A-Za-z0-9_-]/g, '').slice(-16) || 'order';
  const nonce = Math.random().toString(36).slice(2, 8);
  return `tkt_${Date.now()}_${safeOrder}_${nonce}`.slice(0, 80);
}

/**
 * Creates a support ticket scoped exclusively to a real refund failure.
 * Strict field sanitization mirrors firebase-blueprint.json and firestore.rules.
 */
export async function createRefundSupportTicket(
  user: User,
  input: {
    orderId: string;
    amountBrl: number;
    errorCode?: string | null;
    xRequestId?: string | null;
    reason: string;
  },
): Promise<SupportTicketRecord> {
  const email = normalizeEmail(user.email ?? '');
  if (!user.uid || !email) {
    throw new Error('Sessão inválida para abrir ticket de suporte.');
  }
  const cleanOrderId = input.orderId.trim();
  if (!/^[A-Za-z0-9_-]{4,80}$/.test(cleanOrderId)) {
    throw new Error('ID do pedido inválido.');
  }
  const cleanReason = input.reason.trim().replace(/\s+/g, ' ').slice(0, 600);
  if (!cleanReason) {
    throw new Error('Descreva brevemente o problema para abrir o ticket.');
  }
  const cleanAmount = Math.round(Number(input.amountBrl) * 100) / 100;
  if (!Number.isFinite(cleanAmount) || cleanAmount <= 0 || cleanAmount > 10000) {
    throw new Error('Valor do pedido inválido.');
  }
  const cleanErrorCode = input.errorCode
    ? input.errorCode.trim().slice(0, 80) || null
    : null;
  const cleanRequestId = input.xRequestId
    ? input.xRequestId.trim().slice(0, 128) || null
    : null;

  const ticketId = buildTicketId(cleanOrderId);
  const ref = doc(db, 'support_tickets', ticketId);

  await setDoc(ref, {
    ticketId,
    orderId: cleanOrderId,
    ownerId: user.uid,
    ownerEmail: email,
    category: 'refund_failure',
    amountBrl: cleanAmount,
    errorCode: cleanErrorCode,
    xRequestId: cleanRequestId,
    reason: cleanReason,
    status: 'open',
    resolutionNote: null,
    resolvedBy: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const nowMs = Date.now();
  return {
    ticketId,
    orderId: cleanOrderId,
    ownerId: user.uid,
    ownerEmail: email,
    category: 'refund_failure',
    amountBrl: cleanAmount,
    errorCode: cleanErrorCode,
    xRequestId: cleanRequestId,
    reason: cleanReason,
    status: 'open',
    resolutionNote: null,
    resolvedBy: null,
    createdAtMs: nowMs,
    updatedAtMs: nowMs,
  };
}

/**
 * Loads tickets owned by the signed-in user so already-open tickets prevent duplicates.
 */
export async function fetchMySupportTickets(
  uid: string,
): Promise<SupportTicketRecord[]> {
  if (!uid) return [];
  try {
    const q = query(
      collection(db, 'support_tickets'),
      where('ownerId', '==', uid),
      limit(25),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => parseTicketDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));
  } catch {
    // Graceful fallback if updated firestore.rules haven't been published yet.
    return [];
  }
}

/**
 * Lists up to 100 support tickets for verified admins ordered by newest first.
 */
export async function fetchAdminSupportTickets(): Promise<SupportTicketRecord[]> {
  const q = query(
    collection(db, 'support_tickets'),
    orderBy('createdAt', 'desc'),
    limit(100),
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) =>
    parseTicketDoc(d.id, d.data() as Record<string, unknown>),
  );
}

/**
 * Updates triage status and optional resolution note for a support ticket (admin-only).
 */
export async function updateSupportTicketStatus(
  adminUser: User,
  ticketId: string,
  patch: {
    status: SupportTicketStatus;
    resolutionNote?: string | null;
  },
): Promise<void> {
  const adminEmail = normalizeEmail(adminUser.email ?? '');
  if (!adminEmail || !/^[A-Za-z0-9_-]{6,80}$/.test(ticketId)) {
    throw new Error('Dados inválidos para atualizar o ticket.');
  }
  const cleanNote = patch.resolutionNote
    ? patch.resolutionNote.trim().replace(/\s+/g, ' ').slice(0, 500) || null
    : null;
  const ref = doc(db, 'support_tickets', ticketId);
  await updateDoc(ref, {
    status: patch.status,
    resolutionNote: cleanNote,
    resolvedBy: adminEmail,
    updatedAt: serverTimestamp(),
  });
}
