import { NextRequest, NextResponse } from 'next/server';
import { AdminAuthError, verifyAdminRequest } from '@/lib/server/firebaseAdminAuth';
import {
  getGitHubSyncStatus,
  GitHubSyncHttpError,
} from '@/lib/server/githubSync';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    await verifyAdminRequest(req);
    const status = await getGitHubSyncStatus();
    return NextResponse.json(status, {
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
      { ok: false, error: 'Erro interno ao consultar o status do GitHub.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
