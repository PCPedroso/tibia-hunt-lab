import type { NextRequest } from 'next/server';
import { githubSyncHandlers } from '@/lib/server/githubSyncHandlers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  return githubSyncHandlers.POST_ROLLBACK(req);
}
