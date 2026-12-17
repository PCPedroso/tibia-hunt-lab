// @vitest-environment node
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createNextGitHubSyncHandlers } from '@/modules/github-sync/next';
import type { SyncEngine } from '@/modules/github-sync/core';
import type { SyncActor } from '@/modules/github-sync/types';
import { SyncHttpError } from '@/modules/github-sync/types';
import { AdminAuthError } from '@/lib/server/firebaseAdminAuth';

function makeMockEngine(): Record<keyof Omit<SyncEngine, 'projectConfig'>, ReturnType<typeof vi.fn>> {
  return {
    getStatus: vi.fn(),
    computeDiff: vi.fn(),
    computeFileDiff: vi.fn(),
    publish: vi.fn(),
    pull: vi.fn(),
    adoptAnchor: vi.fn(),
    listBackups: vi.fn(),
    rollback: vi.fn(),
    listLocks: vi.fn(),
    acquireLocks: vi.fn(),
    releaseLocks: vi.fn(),
    renewLocks: vi.fn(),
    runValidations: vi.fn(),
    startValidations: vi.fn(),
    getValidationStatus: vi.fn(),
    cancelValidations: vi.fn(),
  };
}

describe('API /api/github-sync/* (Next.js adapter)', () => {
  let verifyActor: ReturnType<typeof vi.fn<(req: NextRequest) => Promise<SyncActor>>>;
  let engine: ReturnType<typeof makeMockEngine>;
  let handlers: ReturnType<typeof createNextGitHubSyncHandlers>;

  beforeEach(() => {
    vi.clearAllMocks();
    verifyActor = vi.fn<(req: NextRequest) => Promise<SyncActor>>().mockResolvedValue({
      id: 'root-1',
      email: 'pclpedroso@gmail.com',
      isRoot: true,
    });
    engine = makeMockEngine();
    handlers = createNextGitHubSyncHandlers({
      verifyActor,
      engine: { projectConfig: {}, ...engine } as unknown as SyncEngine,
    });
  });

  it('returns 401/403 with Cache-Control: no-store when actor verification rejects', async () => {
    verifyActor.mockRejectedValueOnce(new AdminAuthError(401, 'Autenticação necessária.'));
    const r401 = await handlers.GET_STATUS(new NextRequest('http://localhost:3000/api/github-sync/status'));
    expect(r401.status).toBe(401);
    expect(r401.headers.get('cache-control')).toBe('no-store');

    verifyActor.mockRejectedValueOnce(new AdminAuthError(403, 'Acesso restrito.'));
    const r403 = await handlers.GET_BACKUPS(new NextRequest('http://localhost:3000/api/github-sync/backups'));
    expect(r403.status).toBe(403);

    verifyActor.mockRejectedValueOnce(new AdminAuthError(403, 'Acesso restrito.'));
    const rValGet = await handlers.GET_VALIDATE(
      new NextRequest('http://localhost:3000/api/github-sync/validate', { method: 'GET' }),
    );
    expect(rValGet.status).toBe(403);
    expect(rValGet.headers.get('cache-control')).toBe('no-store');

    verifyActor.mockRejectedValueOnce(new AdminAuthError(403, 'Acesso restrito.'));
    const rVal = await handlers.POST_VALIDATE(
      new NextRequest('http://localhost:3000/api/github-sync/validate', {
        method: 'POST',
        body: JSON.stringify({ checkIds: ['lint'] }),
      }),
    );
    expect(rVal.status).toBe(403);

    verifyActor.mockRejectedValueOnce(new AdminAuthError(403, 'Acesso restrito.'));
    const rValDel = await handlers.DELETE_VALIDATE(
      new NextRequest('http://localhost:3000/api/github-sync/validate', { method: 'DELETE' }),
    );
    expect(rValDel.status).toBe(403);
  });

  it('enforces 64 KiB payload limit (413) and malformed JSON rejection (400)', async () => {
    const oversized = JSON.stringify({ pad: 'x'.repeat(70 * 1024) });
    for (const handler of [handlers.POST_PUBLISH, handlers.POST_PULL, handlers.POST_ROLLBACK, handlers.POST_LOCKS]) {
      const r413 = await handler(
        new NextRequest('http://localhost:3000/api/github-sync/publish', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: oversized,
        }),
      );
      expect(r413.status).toBe(413);
      expect(r413.headers.get('cache-control')).toBe('no-store');

      const r400 = await handler(
        new NextRequest('http://localhost:3000/api/github-sync/publish', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{invalid',
        }),
      );
      expect(r400.status).toBe(400);
    }
    expect(engine.publish).not.toHaveBeenCalled();
    expect(engine.pull).not.toHaveBeenCalled();
  });

  it('forwards GET status, diff (with branch), file-diff, backups, and locks with no-store', async () => {
    engine.getStatus.mockResolvedValue({ ok: true, repoFullName: 'o/r' });
    const rs = await handlers.GET_STATUS(new NextRequest('http://localhost:3000/api/github-sync/status'));
    expect(rs.status).toBe(200);
    expect(rs.headers.get('cache-control')).toBe('no-store');

    engine.computeDiff.mockResolvedValue({ ok: true, baseBranch: 'feat/x' });
    const rd = await handlers.GET_DIFF(
      new NextRequest('http://localhost:3000/api/github-sync/diff?branch=feat%2Fx'),
    );
    expect(rd.status).toBe(200);
    expect(engine.computeDiff).toHaveBeenCalledWith({ branch: 'feat/x' });

    const rfdMissing = await handlers.GET_FILE_DIFF(
      new NextRequest('http://localhost:3000/api/github-sync/file-diff'),
    );
    expect(rfdMissing.status).toBe(400);

    engine.computeFileDiff.mockResolvedValue({ ok: true, path: 'a.ts' });
    const rfd = await handlers.GET_FILE_DIFF(
      new NextRequest('http://localhost:3000/api/github-sync/file-diff?path=a.ts&branch=main'),
    );
    expect(rfd.status).toBe(200);
    expect(engine.computeFileDiff).toHaveBeenCalledWith({ path: 'a.ts', branch: 'main' }, {});

    engine.listBackups.mockResolvedValue({ ok: true, backups: [] });
    expect((await handlers.GET_BACKUPS(new NextRequest('http://localhost:3000/api/github-sync/backups'))).status).toBe(200);

    engine.listLocks.mockResolvedValue({ ok: true, status: 'ok', locks: [] });
    expect((await handlers.GET_LOCKS(new NextRequest('http://localhost:3000/api/github-sync/locks'))).status).toBe(200);
  });

  it('forwards mutating requests with verified actorEmail and maps SyncHttpError / unexpected 500', async () => {
    engine.publish.mockResolvedValueOnce({ ok: true, mode: 'pr', prNumber: 7 });
    const rPub = await handlers.POST_PUBLISH(
      new NextRequest('http://localhost:3000/api/github-sync/publish', {
        method: 'POST',
        body: JSON.stringify({ mode: 'pr', commitMessage: 'feat: x', selectedPaths: ['a.ts'] }),
      }),
    );
    expect(rPub.status).toBe(200);
    expect(engine.publish).toHaveBeenCalledWith(
      expect.objectContaining({ mode: 'pr' }),
      { actorEmail: 'pclpedroso@gmail.com' },
    );

    engine.adoptAnchor.mockResolvedValueOnce({ ok: true, anchor: { shortHash: '1111111' } });
    expect(
      (
        await handlers.POST_ANCHOR(
          new NextRequest('http://localhost:3000/api/github-sync/anchor', {
            method: 'POST',
            body: JSON.stringify({ confirmAdopt: true }),
          }),
        )
      ).status,
    ).toBe(200);

    engine.acquireLocks.mockResolvedValueOnce({ ok: true, acquired: [], conflicts: [], locks: [] });
    engine.releaseLocks.mockResolvedValueOnce({ ok: true, released: [], denied: [], locks: [] });
    engine.renewLocks.mockResolvedValueOnce({ ok: true, renewed: [], locks: [] });
    engine.startValidations.mockResolvedValueOnce({
      ok: true,
      run: { runId: 'r1', status: 'running', checkIds: ['lint'], results: [], currentCheckId: 'lint', startedAtIso: '', finishedAtIso: null, workspaceFingerprint: null },
    });
    engine.getValidationStatus.mockResolvedValueOnce({ ok: true, run: null });
    engine.cancelValidations.mockResolvedValueOnce({ ok: true, run: null });

    expect(
      (
        await handlers.POST_LOCKS(
          new NextRequest('http://localhost:3000/api/github-sync/locks', {
            method: 'POST',
            body: JSON.stringify({ paths: ['a.ts'] }),
          }),
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await handlers.DELETE_LOCKS(
          new NextRequest('http://localhost:3000/api/github-sync/locks', {
            method: 'DELETE',
            body: JSON.stringify({ paths: ['a.ts'] }),
          }),
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await handlers.PATCH_LOCKS(
          new NextRequest('http://localhost:3000/api/github-sync/locks', {
            method: 'PATCH',
            body: JSON.stringify({ paths: ['a.ts'], ttlMinutes: 60 }),
          }),
        )
      ).status,
    ).toBe(200);

    const rPostVal = await handlers.POST_VALIDATE(
      new NextRequest('http://localhost:3000/api/github-sync/validate', {
        method: 'POST',
        body: JSON.stringify({ checkIds: ['lint'] }),
      }),
    );
    expect(rPostVal.status).toBe(202);
    expect(rPostVal.headers.get('cache-control')).toBe('no-store');

    const rGetVal = await handlers.GET_VALIDATE(
      new NextRequest('http://localhost:3000/api/github-sync/validate'),
    );
    expect(rGetVal.status).toBe(200);
    expect(rGetVal.headers.get('cache-control')).toBe('no-store');

    const rDelVal = await handlers.DELETE_VALIDATE(
      new NextRequest('http://localhost:3000/api/github-sync/validate', { method: 'DELETE' }),
    );
    expect(rDelVal.status).toBe(200);
    expect(rDelVal.headers.get('cache-control')).toBe('no-store');

    engine.pull.mockRejectedValueOnce(new SyncHttpError(409, 'Branch avançou', 'REMOTE_COMMIT_MISMATCH'));
    const r409 = await handlers.POST_PULL(
      new NextRequest('http://localhost:3000/api/github-sync/pull', {
        method: 'POST',
        body: JSON.stringify({ confirmPull: true, selectedPaths: ['a.ts'], expectedRemoteCommitSha: 'a'.repeat(40) }),
      }),
    );
    expect(r409.status).toBe(409);
    expect(await r409.json()).toMatchObject({ ok: false, code: 'REMOTE_COMMIT_MISMATCH' });

    engine.getStatus.mockRejectedValueOnce(new Error('secret internal stack'));
    const r500 = await handlers.GET_STATUS(new NextRequest('http://localhost:3000/api/github-sync/status'));
    expect(r500.status).toBe(500);
    const body500 = await r500.json();
    expect(body500.error).not.toContain('secret internal stack');
  });
});
