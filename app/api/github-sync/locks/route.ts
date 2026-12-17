import type { NextRequest } from 'next/server';
import { githubSyncHandlers } from '@/lib/server/githubSyncHandlers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  return githubSyncHandlers.GET_LOCKS(req);
}

export async function POST(req: NextRequest) {
  return githubSyncHandlers.POST_LOCKS(req);
}

export async function DELETE(req: NextRequest) {
  return githubSyncHandlers.DELETE_LOCKS(req);
}

export async function PATCH(req: NextRequest) {
  return githubSyncHandlers.PATCH_LOCKS(req);
}
