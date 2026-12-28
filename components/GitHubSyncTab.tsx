'use client';

import { useCallback } from 'react';
import type { User } from 'firebase/auth';
import { GitHubPromoteCard } from '@/components/GitHubPromoteCard';
import { GitHubSyncPanel } from '@/modules/github-sync/react';

interface GitHubSyncTabProps {
  currentUser: User;
}

export function GitHubSyncTab({ currentUser }: GitHubSyncTabProps) {
  const getAuthHeaders = useCallback(async () => {
    const token = await currentUser.getIdToken();
    return { Authorization: `Bearer ${token}` };
  }, [currentUser]);

  return (
    <div className="thl-github-sync-host">
      <GitHubPromoteCard currentUser={currentUser} />
      <GitHubSyncPanel
        apiBaseUrl="/api/github-sync"
        getAuthHeaders={getAuthHeaders}
        currentActorEmail={currentUser.email ?? ''}
      />
    </div>
  );
}
