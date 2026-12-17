if (typeof window !== 'undefined') {
  throw new Error('lib/server/githubSync.ts cannot be imported in client code.');
}

export * from '@/modules/github-sync/core';
