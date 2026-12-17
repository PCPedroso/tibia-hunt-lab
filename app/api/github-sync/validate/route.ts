import type { NextRequest } from 'next/server';
import { githubSyncHandlers } from '@/lib/server/githubSyncHandlers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  return githubSyncHandlers.GET_VALIDATE(req);
}

export async function POST(req: NextRequest) {
  return githubSyncHandlers.POST_VALIDATE(req);
}

export async function DELETE(req: NextRequest) {
  return githubSyncHandlers.DELETE_VALIDATE(req);
}
