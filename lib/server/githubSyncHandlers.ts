import { createNextGitHubSyncHandlers } from '@/modules/github-sync/next';
import { verifyAdminRequest } from '@/lib/server/firebaseAdminAuth';
import { TIBIA_HUNTLAB_SYNC_CONFIG } from '@/lib/server/githubSyncConfig';

export const githubSyncHandlers = createNextGitHubSyncHandlers({
  verifyActor: async (req) => {
    const admin = await verifyAdminRequest(req);
    return {
      id: admin.uid,
      email: admin.email,
      isRoot: admin.isRoot,
    };
  },
  config: TIBIA_HUNTLAB_SYNC_CONFIG,
});
