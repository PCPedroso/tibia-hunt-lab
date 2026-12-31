import { describe, expect, it } from 'vitest';
import { buildAgentSyncPrompt } from '@/modules/github-sync/core/agentPrompt';
import type { DiffEntry, SyncDiffResponse, SyncStatusResponse } from '@/modules/github-sync/types';

function makeStatus(overrides: Partial<SyncStatusResponse> = {}): SyncStatusResponse {
  return {
    ok: true,
    environment: 'development',
    availableInThisEnv: true,
    directPushAllowed: false,
    repoFullName: 'PCPedroso/tibia-hunt-lab',
    baseBranch: 'develop',
    tokenConfigured: true,
    connectionOk: true,
    connectionError: null,
    remoteHead: {
      sha: 'ec95aa8be4531f3b2f35472f23fe2ae74fbf2f50',
      shortSha: 'ec95aa8',
      message: 'Merge pull request #47',
      authorName: 'dev',
      dateIso: '2026-12-31T17:21:52Z',
      htmlUrl: 'https://github.com/PCPedroso/tibia-hunt-lab/commit/ec95aa8',
    },
    localVersion: null,
    openPullRequests: [],
    ignoredRulesSummary: [],
    configError: null,
    ...overrides,
  };
}

function makeDiff(entries: DiffEntry[]): SyncDiffResponse {
  const status = makeStatus();
  return {
    ok: true,
    repoFullName: status.repoFullName,
    baseBranch: status.baseBranch,
    baseCommit: status.remoteHead!,
    added: [],
    modified: [],
    deleted: [],
    unchangedCount: 100,
    skippedOversized: [],
    openPullRequests: [],
    ignoredRules: [],
    diffMode: '3-way',
    entries,
    suggestion: {
      commitMessage: 'chore: sync',
      prTitle: 'chore: sync',
      prDescription: '',
      branchName: 'sync/chore',
      commitType: 'chore',
      detectedScopes: [],
      impactedAreas: [],
      fromChangelog: false,
      hasFirebaseChanges: false,
    },
  };
}

describe('buildAgentSyncPrompt', () => {
  it('generates a minimal anchor-only micro-prompt when there are no remote changes', () => {
    const result = buildAgentSyncPrompt({
      status: makeStatus(),
      diff: makeDiff([
        {
          path: 'components/Foo.tsx',
          status: 'modified',
          sizeBytes: 1200,
          relation: 'local-only',
        },
      ]),
      branch: 'develop',
      nowIso: '2026-12-31T18:00:00.000Z',
    });

    expect(result.mode).toBe('anchor_only');
    expect(result.remoteFileCount).toBe(0);
    expect(result.prompt).toContain('SOMENTE /.github-sync-anchor.json');
    expect(result.prompt).toContain('"shortHash": "ec95aa8"');
    expect(result.prompt).not.toContain('components/Foo.tsx');
  });

  it('lists only remote/mergeable/conflict paths and excludes local-only and protected files', () => {
    const result = buildAgentSyncPrompt({
      status: makeStatus(),
      diff: makeDiff([
        {
          path: 'lib/remote.ts',
          status: 'modified',
          sizeBytes: 500,
          relation: 'remote-only',
        },
        {
          path: 'components/Conflict.tsx',
          status: 'modified',
          sizeBytes: 800,
          relation: 'conflict',
        },
        {
          path: 'components/LocalOnly.tsx',
          status: 'deleted',
          sizeBytes: 400,
          relation: 'local-only',
        },
        {
          path: 'firebase-applet-config.json',
          status: 'modified',
          sizeBytes: 500,
          relation: 'remote-only',
          policy: {
            id: 'protect',
            action: 'protect-pull',
            label: 'Protected',
          },
        },
      ]),
      branch: 'develop',
      nowIso: '2026-12-31T18:00:00.000Z',
    });

    expect(result.mode).toBe('surgical_pull');
    expect(result.remoteFileCount).toBe(2);
    expect(result.conflictFileCount).toBe(1);
    expect(result.prompt).toContain('lib/remote.ts');
    expect(result.prompt).toContain('components/Conflict.tsx');
    expect(result.prompt).not.toContain('components/LocalOnly.tsx');
    expect(result.prompt).not.toContain('firebase-applet-config.json');
    expect(result.prompt).toContain('firestore.rules');
  });
});
