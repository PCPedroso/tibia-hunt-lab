import type { NextRequest } from 'next/server';
import firebaseConfig from '@/firebase-applet-config.json';
import {
  isRootAdminEmail,
  isValidEmailAddress,
  normalizeEmail,
} from '@/lib/adminConstants';

if (typeof window !== 'undefined') {
  throw new Error('lib/server/firebaseAdminAuth.ts cannot be imported in client code.');
}

export class AdminAuthError extends Error {
  readonly status: 401 | 403;

  constructor(status: 401 | 403, message: string) {
    super(message);
    this.name = 'AdminAuthError';
    this.status = status;
  }
}

export interface VerifiedUserActor {
  uid: string;
  email: string;
  idToken: string;
}

export interface VerifiedAdminActor {
  uid: string;
  email: string;
  isRoot: boolean;
}

interface IdentityLookupResponse {
  users?: Array<{
    localId?: string;
    email?: string;
    emailVerified?: boolean;
    disabled?: boolean;
  }>;
  error?: {
    message?: string;
  };
}

export async function verifyUserRequest(
  req: NextRequest,
  fetchImpl: typeof fetch = fetch,
): Promise<VerifiedUserActor> {
  const authHeader = req.headers.get('authorization') ?? '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const idToken = match ? match[1].trim() : '';

  if (!idToken || idToken.length > 8192) {
    throw new AdminAuthError(
      401,
      'Autenticação necessária. Faça login novamente para continuar.',
    );
  }

  const lookupRes = await fetchImpl(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(
      firebaseConfig.apiKey,
    )}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
      signal: AbortSignal.timeout(10000),
    },
  );

  if (!lookupRes.ok) {
    throw new AdminAuthError(
      401,
      'Sessão Firebase inválida ou expirada. Atualize seu login.',
    );
  }

  const lookupData = (await lookupRes.json()) as IdentityLookupResponse;
  const user = lookupData.users?.[0];
  if (!user || user.disabled) {
    throw new AdminAuthError(
      401,
      'Conta Firebase inválida ou desabilitada.',
    );
  }

  const email = normalizeEmail(user.email ?? '');
  if (!user.emailVerified || !isValidEmailAddress(email)) {
    throw new AdminAuthError(
      403,
      'É necessário possuir um e-mail verificado para acessar este recurso.',
    );
  }

  const uid = String(user.localId ?? '').trim();
  if (!uid) {
    throw new AdminAuthError(401, 'Conta Firebase inválida.');
  }

  return { uid, email, idToken };
}

export async function isAdminActor(
  actor: VerifiedUserActor,
  fetchImpl: typeof fetch = fetch,
): Promise<{ isAdmin: boolean; isRoot: boolean }> {
  if (isRootAdminEmail(actor.email)) {
    return { isAdmin: true, isRoot: true };
  }

  const projectId = firebaseConfig.projectId;
  const databaseId = firebaseConfig.firestoreDatabaseId || '(default)';
  const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId,
  )}/databases/${encodeURIComponent(
    databaseId,
  )}/documents/admin_emails/${encodeURIComponent(actor.email)}`;

  const adminDocRes = await fetchImpl(docUrl, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${actor.idToken}`,
    },
    signal: AbortSignal.timeout(10000),
  });

  return { isAdmin: adminDocRes.ok, isRoot: false };
}

export async function verifyAdminRequest(
  req: NextRequest,
  fetchImpl: typeof fetch = fetch,
): Promise<VerifiedAdminActor> {
  const actor = await verifyUserRequest(req, fetchImpl);
  const role = await isAdminActor(actor, fetchImpl);

  if (!role.isAdmin) {
    throw new AdminAuthError(
      403,
      'Acesso restrito a administradores autorizados.',
    );
  }

  return {
    uid: actor.uid,
    email: actor.email,
    isRoot: role.isRoot,
  };
}
