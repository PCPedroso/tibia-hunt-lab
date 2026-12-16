// @vitest-environment node
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  verifyAdminRequest: vi.fn(),
  getGitHubSyncStatus: vi.fn(),
  computeGitHubSyncDiff: vi.fn(),
  publishGitHubSyncChanges: vi.fn(),
  pullGitHubSyncChanges: vi.fn(),
}));

vi.mock('@/lib/server/firebaseAdminAuth', async () => {
  const actual = await vi.importActual<
    typeof import('@/lib/server/firebaseAdminAuth')
  >('@/lib/server/firebaseAdminAuth');
  return {
    ...actual,
    verifyAdminRequest: mocks.verifyAdminRequest,
  };
});

vi.mock('@/lib/server/githubSync', async () => {
  const actual = await vi.importActual<typeof import('@/lib/server/githubSync')>(
    '@/lib/server/githubSync',
  );
  return {
    ...actual,
    getGitHubSyncStatus: mocks.getGitHubSyncStatus,
    computeGitHubSyncDiff: mocks.computeGitHubSyncDiff,
    publishGitHubSyncChanges: mocks.publishGitHubSyncChanges,
    pullGitHubSyncChanges: mocks.pullGitHubSyncChanges,
  };
});

import { AdminAuthError } from '@/lib/server/firebaseAdminAuth';
import { GitHubSyncHttpError } from '@/lib/server/githubSync';
import { GET as GET_STATUS } from '@/app/api/github-sync/status/route';
import { GET as GET_DIFF } from '@/app/api/github-sync/diff/route';
import { POST as POST_PUBLISH } from '@/app/api/github-sync/publish/route';
import { POST as POST_PULL } from '@/app/api/github-sync/pull/route';

describe('API /api/github-sync/*', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyAdminRequest.mockResolvedValue({
      uid: 'root-1',
      email: 'pclpedroso@gmail.com',
      isRoot: true,
    });
  });

  it('returns 401 and 403 when admin verification rejects the caller', async () => {
    mocks.verifyAdminRequest.mockRejectedValueOnce(
      new AdminAuthError(401, 'Autenticação necessária.'),
    );
    const res401 = await GET_STATUS(
      new NextRequest('http://localhost:3000/api/github-sync/status'),
    );
    expect(res401.status).toBe(401);

    mocks.verifyAdminRequest.mockRejectedValueOnce(
      new AdminAuthError(403, 'Acesso restrito a administradores.'),
    );
    const res403 = await GET_DIFF(
      new NextRequest('http://localhost:3000/api/github-sync/diff'),
    );
    expect(res403.status).toBe(403);

    mocks.verifyAdminRequest.mockRejectedValueOnce(
      new AdminAuthError(403, 'Acesso restrito a administradores.'),
    );
    const resPub403 = await POST_PUBLISH(
      new NextRequest('http://localhost:3000/api/github-sync/publish', {
        method: 'POST',
        body: JSON.stringify({}),
      }),
    );
    expect(resPub403.status).toBe(403);
  });

  it('serves status and diff responses for verified admins', async () => {
    mocks.getGitHubSyncStatus.mockResolvedValue({
      ok: true,
      environment: 'development',
      availableInThisEnv: true,
      directPushAllowed: false,
      repoFullName: 'PCPedroso/tibia-hunt-lab',
      baseBranch: 'main',
      tokenConfigured: true,
      connectionOk: true,
      connectionError: null,
      remoteHead: null,
      localVersion: null,
      openPullRequests: [],
      ignoredRulesSummary: [],
      configError: null,
    });

    const resStatus = await GET_STATUS(
      new NextRequest('http://localhost:3000/api/github-sync/status', {
        headers: { Authorization: 'Bearer token' },
      }),
    );
    expect(resStatus.status).toBe(200);
    expect(resStatus.headers.get('cache-control')).toBe('no-store');
    expect((await resStatus.json()).repoFullName).toBe('PCPedroso/tibia-hunt-lab');

    mocks.computeGitHubSyncDiff.mockResolvedValue({
      ok: true,
      repoFullName: 'PCPedroso/tibia-hunt-lab',
      baseBranch: 'main',
      baseCommit: {
        sha: 'a'.repeat(40),
        shortSha: 'aaaaaaa',
        message: 'init',
        authorName: 'Pedro',
        dateIso: '2026-12-16T00:00:00Z',
        htmlUrl: 'https://github.com/PCPedroso/tibia-hunt-lab/commit/aaa',
      },
      added: [],
      modified: [],
      deleted: [],
      unchangedCount: 10,
      skippedOversized: [],
      openPullRequests: [],
      ignoredRules: [],
      suggestion: {
        commitMessage: 'chore(app): update 0 files',
        prTitle: 'chore(app): update 0 files',
        prDescription: '',
        branchName: 'sync/app-2026-12-16-0000',
        commitType: 'chore',
        detectedScopes: [],
        impactedAreas: [],
        fromChangelog: false,
        hasFirebaseChanges: false,
      },
    });

    const resDiff = await GET_DIFF(
      new NextRequest('http://localhost:3000/api/github-sync/diff', {
        headers: { Authorization: 'Bearer token' },
      }),
    );
    expect(resDiff.status).toBe(200);
    expect((await resDiff.json()).unchangedCount).toBe(10);
  });

  it('rejects POST /api/github-sync/publish payloads exceeding 64 KB with 413 and malformed JSON with 400', async () => {
    const oversizedBody = JSON.stringify({
      mode: 'pr',
      commitMessage: 'feat(ui): oversized',
      prDescription: 'x'.repeat(70 * 1024),
      selectedPaths: ['app/page.tsx'],
    });

    const res413 = await POST_PUBLISH(
      new NextRequest('http://localhost:3000/api/github-sync/publish', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer token',
          'Content-Type': 'application/json',
        },
        body: oversizedBody,
      }),
    );
    expect(res413.status).toBe(413);
    expect(mocks.publishGitHubSyncChanges).not.toHaveBeenCalled();

    const res400 = await POST_PUBLISH(
      new NextRequest('http://localhost:3000/api/github-sync/publish', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer token',
          'Content-Type': 'application/json',
        },
        body: '{invalid json',
      }),
    );
    expect(res400.status).toBe(400);
    expect(mocks.publishGitHubSyncChanges).not.toHaveBeenCalled();
  });

  it('forwards valid publish request with verified actorEmail and translates GitHubSyncHttpError', async () => {
    mocks.publishGitHubSyncChanges.mockResolvedValueOnce({
      ok: true,
      mode: 'pr',
      prNumber: 7,
      prUrl: 'https://github.com/PCPedroso/tibia-hunt-lab/pull/7',
      branchName: 'sync/ui-test',
      commitSha: 'f'.repeat(40),
      shortCommitSha: 'fffffff',
      counts: { added: 1, modified: 0, deleted: 0 },
    });

    const resOk = await POST_PUBLISH(
      new NextRequest('http://localhost:3000/api/github-sync/publish', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          mode: 'pr',
          commitMessage: 'feat(ui): new feature',
          prTitle: 'feat(ui): new feature',
          branchName: 'sync/ui-test',
          selectedPaths: ['components/GitHubSyncTab.tsx'],
        }),
      }),
    );
    expect(resOk.status).toBe(200);
    expect(mocks.publishGitHubSyncChanges).toHaveBeenCalledWith(
      expect.objectContaining({ mode: 'pr' }),
      { actorEmail: 'pclpedroso@gmail.com' },
    );

    mocks.publishGitHubSyncChanges.mockRejectedValueOnce(
      new GitHubSyncHttpError(409, 'Conflito na branch base.'),
    );
    const res409 = await POST_PUBLISH(
      new NextRequest('http://localhost:3000/api/github-sync/publish', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          mode: 'direct',
          commitMessage: 'fix(ui): conflict test',
          selectedPaths: ['components/GitHubSyncTab.tsx'],
          expectedBaseCommitSha: 'a'.repeat(40),
          confirmDirectPush: true,
        }),
      }),
    );
    expect(res409.status).toBe(409);
  });

  it('forwards optional branch query parameter on GET /api/github-sync/diff', async () => {
    mocks.computeGitHubSyncDiff.mockResolvedValueOnce({
      ok: true,
      repoFullName: 'PCPedroso/tibia-hunt-lab',
      baseBranch: 'feat/test',
      baseCommit: {
        sha: 'a'.repeat(40),
        shortSha: 'aaaaaaa',
        message: 'feat',
        authorName: 'Pedro',
        dateIso: '2026-12-16T00:00:00Z',
        htmlUrl: 'https://github.com/PCPedroso/tibia-hunt-lab/commit/aaa',
      },
      added: [],
      modified: [],
      deleted: [],
      unchangedCount: 5,
      skippedOversized: [],
      openPullRequests: [],
      ignoredRules: [],
      suggestion: {
        commitMessage: 'chore(app): update 0 files',
        prTitle: 'chore(app): update 0 files',
        prDescription: '',
        branchName: 'sync/app-2026-12-16-0000',
        commitType: 'chore',
        detectedScopes: [],
        impactedAreas: [],
        fromChangelog: false,
        hasFirebaseChanges: false,
      },
    });

    const resBranch = await GET_DIFF(
      new NextRequest('http://localhost:3000/api/github-sync/diff?branch=feat%2Ftest', {
        headers: { Authorization: 'Bearer token' },
      }),
    );
    expect(resBranch.status).toBe(200);
    expect(mocks.computeGitHubSyncDiff).toHaveBeenCalledWith({ branch: 'feat/test' });
  });

  it('validates auth, 64 KB limit, JSON syntax, and pull execution on POST /api/github-sync/pull', async () => {
    mocks.verifyAdminRequest.mockRejectedValueOnce(
      new AdminAuthError(403, 'Acesso restrito a administradores.'),
    );
    const res403 = await POST_PULL(
      new NextRequest('http://localhost:3000/api/github-sync/pull', {
        method: 'POST',
        body: JSON.stringify({}),
      }),
    );
    expect(res403.status).toBe(403);

    const res413 = await POST_PULL(
      new NextRequest('http://localhost:3000/api/github-sync/pull', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ pad: 'x'.repeat(70 * 1024) }),
      }),
    );
    expect(res413.status).toBe(413);
    expect(mocks.pullGitHubSyncChanges).not.toHaveBeenCalled();

    const res400 = await POST_PULL(
      new NextRequest('http://localhost:3000/api/github-sync/pull', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer token',
          'Content-Type': 'application/json',
        },
        body: '{invalid json',
      }),
    );
    expect(res400.status).toBe(400);

    mocks.pullGitHubSyncChanges.mockResolvedValueOnce({
      ok: true,
      branch: 'main',
      commitSha: 'a'.repeat(40),
      shortCommitSha: 'aaaaaaa',
      counts: { created: 1, updated: 0, deleted: 0 },
      appliedPaths: ['components/Foo.tsx'],
      requiresInstall: false,
      requiresRestart: true,
      hasFirebaseRulesChanges: false,
    });

    const resOk = await POST_PULL(
      new NextRequest('http://localhost:3000/api/github-sync/pull', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          branch: 'main',
          selectedPaths: ['components/Foo.tsx'],
          expectedRemoteCommitSha: 'a'.repeat(40),
          confirmPull: true,
        }),
      }),
    );
    expect(resOk.status).toBe(200);
    expect(mocks.pullGitHubSyncChanges).toHaveBeenCalledWith(
      expect.objectContaining({ branch: 'main', confirmPull: true }),
      { actorEmail: 'pclpedroso@gmail.com' },
    );
    expect(resOk.headers.get('cache-control')).toBe('no-store');
  });
});

