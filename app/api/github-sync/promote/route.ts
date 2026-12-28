import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminRequest } from '@/lib/server/firebaseAdminAuth';
import {
  executePromoteAction,
  getPromoteStatus,
  type PromoteActionRequest,
} from '@/lib/server/githubPromote';
import { GITHUB_SYNC_MAX_PAYLOAD_BYTES } from '@/modules/github-sync/core';
import { SyncAuthError, SyncHttpError } from '@/modules/github-sync/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' };

function jsonNoStore(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

function handleError(error: unknown): NextResponse {
  if (error instanceof SyncAuthError || error instanceof SyncHttpError) {
    return jsonNoStore(
      {
        ok: false,
        error: error.message,
        ...(error.code ? { code: error.code } : {}),
      },
      error.status,
    );
  }
  if (
    error &&
    typeof error === 'object' &&
    'status' in error &&
    ((error as { status: unknown }).status === 401 ||
      (error as { status: unknown }).status === 403)
  ) {
    const status = (error as { status: 401 | 403 }).status;
    const message =
      error instanceof Error && error.message
        ? error.message
        : status === 401
          ? 'Autenticação necessária.'
          : 'Acesso restrito.';
    return jsonNoStore({ ok: false, error: message }, status);
  }
  return jsonNoStore(
    { ok: false, error: 'Erro interno ao processar a promoção de branch.' },
    500,
  );
}

export async function GET(req: NextRequest) {
  try {
    await verifyAdminRequest(req);
    const data = await getPromoteStatus();
    return jsonNoStore(data);
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await verifyAdminRequest(req);
    const raw = await req.text();
    if (Buffer.byteLength(raw, 'utf8') > GITHUB_SYNC_MAX_PAYLOAD_BYTES) {
      throw new SyncHttpError(
        413,
        'Payload excede o limite máximo permitido.',
        'PAYLOAD_TOO_LARGE',
      );
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new SyncHttpError(400, 'Corpo JSON inválido.');
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new SyncHttpError(400, 'O corpo JSON deve ser um objeto.');
    }
    const data = await executePromoteAction(parsed as PromoteActionRequest, {
      actorEmail: actor.email,
    });
    return jsonNoStore(data);
  } catch (error) {
    return handleError(error);
  }
}
