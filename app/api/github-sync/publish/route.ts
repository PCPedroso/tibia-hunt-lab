import { NextRequest, NextResponse } from 'next/server';
import type { GitHubPublishRequest } from '@/lib/githubSyncTypes';
import { AdminAuthError, verifyAdminRequest } from '@/lib/server/firebaseAdminAuth';
import {
  GITHUB_SYNC_MAX_PAYLOAD_BYTES,
  GitHubSyncHttpError,
  publishGitHubSyncChanges,
} from '@/lib/server/githubSync';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function readBoundedJsonBody(req: NextRequest): Promise<unknown> {
  const declaredLengthHeader = req.headers.get('content-length');
  if (declaredLengthHeader) {
    const declaredLength = Number(declaredLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > GITHUB_SYNC_MAX_PAYLOAD_BYTES) {
      throw new GitHubSyncHttpError(
        413,
        'O payload da requisição excede o limite máximo permitido de 64 KB.',
      );
    }
  }

  let rawText = '';

  if (req.body) {
    const reader = req.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let totalBytes = 0;
    const chunks: string[] = [];

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          totalBytes += value.byteLength;
          if (totalBytes > GITHUB_SYNC_MAX_PAYLOAD_BYTES) {
            await reader.cancel().catch(() => undefined);
            throw new GitHubSyncHttpError(
              413,
              'O payload da requisição excede o limite máximo permitido de 64 KB.',
            );
          }
          chunks.push(decoder.decode(value, { stream: true }));
        }
      }
      chunks.push(decoder.decode());
      rawText = chunks.join('');
    } finally {
      reader.releaseLock();
    }
  } else {
    rawText = await req.text();
    const byteLength = Buffer.byteLength(rawText, 'utf8');
    if (byteLength > GITHUB_SYNC_MAX_PAYLOAD_BYTES) {
      throw new GitHubSyncHttpError(
        413,
        'O payload da requisição excede o limite máximo permitido de 64 KB.',
      );
    }
  }

  if (!rawText.trim()) {
    throw new GitHubSyncHttpError(400, 'Corpo JSON obrigatório na requisição.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new GitHubSyncHttpError(400, 'JSON inválido no corpo da requisição.');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new GitHubSyncHttpError(400, 'Estrutura JSON inválida para publicação.');
  }

  return parsed;
}

export async function POST(req: NextRequest) {
  try {
    const actor = await verifyAdminRequest(req);
    const body = (await readBoundedJsonBody(req)) as GitHubPublishRequest;
    const result = await publishGitHubSyncChanges(body, {
      actorEmail: actor.email,
    });
    return NextResponse.json(result, {
      status: 200,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    if (error instanceof AdminAuthError) {
      return NextResponse.json(
        { ok: false, error: error.message },
        { status: error.status, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    if (error instanceof GitHubSyncHttpError) {
      return NextResponse.json(
        { ok: false, error: error.message },
        { status: error.status, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    return NextResponse.json(
      { ok: false, error: 'Erro interno ao publicar alterações no GitHub.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
