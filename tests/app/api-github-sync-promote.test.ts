// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  executePromoteAction,
  getPromoteRuntimeConfig,
  getPromoteStatus,
} from '@/lib/server/githubPromote';

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const BASE_ENV = {
  NODE_ENV: 'development',
  GITHUB_REPO: 'PCPedroso/tibia-hunt-lab',
  GITHUB_BASE_BRANCH: 'develop',
  GITHUB_PROD_BRANCH: 'main',
  GITHUB_TOKEN: 'ghp_test_token_value',
};

describe('githubPromote', () => {
  it('defaults to develop -> main and rejects equal source and target branches', () => {
    const cfg = getPromoteRuntimeConfig({
      NODE_ENV: 'development',
      GITHUB_REPO: 'PCPedroso/tibia-hunt-lab',
    });
    expect(cfg.sourceBranch).toBe('develop');
    expect(cfg.targetBranch).toBe('main');
    expect(cfg.configError).toBeNull();

    const legacyMain = getPromoteRuntimeConfig({
      ...BASE_ENV,
      GITHUB_BASE_BRANCH: 'main',
      GITHUB_PROD_BRANCH: 'main',
    });
    expect(legacyMain.configError).toBeNull();
    expect(legacyMain.sourceBranch).toBe('develop');
    expect(legacyMain.targetBranch).toBe('main');
    expect(legacyMain.baseBranchNeedsUpdate).toBe(true);

    const sameNonMain = getPromoteRuntimeConfig({
      ...BASE_ENV,
      GITHUB_BASE_BRANCH: 'develop',
      GITHUB_PROD_BRANCH: 'develop',
    });
    expect(sameNonMain.configError).toMatch(/não podem ser iguais/i);
  });

  it('blocks access in production unless GITHUB_SYNC_ALLOW_IN_PROD=true', async () => {
    await expect(
      getPromoteStatus({
        env: { ...BASE_ENV, NODE_ENV: 'production' },
        fetchImpl: vi.fn(),
      }),
    ).rejects.toMatchObject({ status: 403, code: 'SYNC_DISABLED_IN_PROD' });
  });

  it('reports sourceExists=false when develop branch does not exist yet', async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith('/git/ref/heads/main')) {
        return jsonRes({ ref: 'refs/heads/main', object: { sha: 'aaaa111' } });
      }
      if (url.endsWith('/git/ref/heads/develop')) {
        return jsonRes({ message: 'Not Found' }, 404);
      }
      return jsonRes({ message: 'unexpected' }, 500);
    });

    const status = await getPromoteStatus({
      env: BASE_ENV,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(status.sourceExists).toBe(false);
    expect(status.targetSha).toBe('aaaa111');
    expect(status.aheadBy).toBe(0);
    expect(status.openPr).toBeNull();
  });

  it('creates develop branch from main HEAD SHA when requested', async () => {
    let createdRefBody: unknown = null;
    let developCreated = false;
    const fetchMock = vi.fn(
      async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? 'GET';
        if (url.endsWith('/git/ref/heads/main')) {
          return jsonRes({ ref: 'refs/heads/main', object: { sha: 'mainsha1' } });
        }
        if (url.endsWith('/git/ref/heads/develop')) {
          return developCreated
            ? jsonRes({ ref: 'refs/heads/develop', object: { sha: 'mainsha1' } })
            : jsonRes({ message: 'Not Found' }, 404);
        }
        if (url.endsWith('/git/refs') && method === 'POST') {
          createdRefBody = JSON.parse(String(init?.body ?? '{}'));
          developCreated = true;
          return jsonRes({ ref: 'refs/heads/develop', object: { sha: 'mainsha1' } }, 201);
        }
        if (url.includes('/compare/main...develop')) {
          return jsonRes({ ahead_by: 0, behind_by: 0, files: [], commits: [] });
        }
        if (url.includes('/pulls?state=open')) {
          return jsonRes([]);
        }
        return jsonRes({ message: 'unexpected ' + url }, 500);
      },
    );

    const res = await executePromoteAction(
      { action: 'create-branch' },
      { env: BASE_ENV, fetchImpl: fetchMock as unknown as typeof fetch },
    );
    expect(res.ok).toBe(true);
    expect(createdRefBody).toEqual({
      ref: 'refs/heads/develop',
      sha: 'mainsha1',
    });
    expect(res.status.sourceExists).toBe(true);
  });

  it('opens PR develop -> main and rejects duplicate PR creation cleanly', async () => {
    let prCreated = false;
    let createdPrPayload: unknown = null;
    const fetchMock = vi.fn(
      async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? 'GET';
        if (url.endsWith('/git/ref/heads/main')) {
          return jsonRes({ ref: 'refs/heads/main', object: { sha: 'base111' } });
        }
        if (url.endsWith('/git/ref/heads/develop')) {
          return jsonRes({ ref: 'refs/heads/develop', object: { sha: 'head222' } });
        }
        if (url.includes('/compare/main...develop')) {
          return jsonRes({
            ahead_by: 2,
            behind_by: 0,
            files: [{ filename: 'a.ts' }],
            commits: [
              {
                sha: 'c1111111',
                commit: {
                  message: 'feat: something',
                  author: { name: 'Dev', date: '2026-12-28T10:00:00Z' },
                },
              },
            ],
          });
        }
        if (url.includes('/pulls?state=open')) {
          return jsonRes(
            prCreated
              ? [
                  {
                    number: 42,
                    title: 'Release',
                    html_url: 'https://github.com/PCPedroso/tibia-hunt-lab/pull/42',
                    state: 'open',
                    head: { sha: 'head222', ref: 'develop' },
                    base: { ref: 'main' },
                  },
                ]
              : [],
          );
        }
        if (url.endsWith('/pulls/42')) {
          return jsonRes({
            number: 42,
            title: 'Release',
            html_url: 'https://github.com/PCPedroso/tibia-hunt-lab/pull/42',
            state: 'open',
            mergeable: true,
            mergeable_state: 'clean',
            head: { sha: 'head222', ref: 'develop' },
            base: { ref: 'main' },
          });
        }
        if (url.endsWith('/pulls') && method === 'POST') {
          createdPrPayload = JSON.parse(String(init?.body ?? '{}'));
          prCreated = true;
          return jsonRes(
            {
              number: 42,
              title: 'Release',
              html_url: 'https://github.com/PCPedroso/tibia-hunt-lab/pull/42',
              state: 'open',
              head: { sha: 'head222', ref: 'develop' },
              base: { ref: 'main' },
            },
            201,
          );
        }
        return jsonRes({ message: 'unexpected ' + url }, 500);
      },
    );

    const opened = await executePromoteAction(
      { action: 'create-pr' },
      {
        env: BASE_ENV,
        fetchImpl: fetchMock as unknown as typeof fetch,
        actorEmail: 'admin@example.com',
      },
    );
    expect(opened.prNumber).toBe(42);
    expect(createdPrPayload).toMatchObject({ head: 'develop', base: 'main' });

    const second = await executePromoteAction(
      { action: 'create-pr' },
      { env: BASE_ENV, fetchImpl: fetchMock as unknown as typeof fetch },
    );
    expect(second.prNumber).toBe(42);
    expect(second.message).toMatch(/Já existe um PR aberto/i);
  });

  it('merges open PR with HTTP PUT, expected SHA, and blocks mismatched PR numbers', async () => {
    let mergeReq: { method?: string; body?: unknown } | null = null;
    const fetchMock = vi.fn(
      async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? 'GET';
        if (url.includes('/pulls?state=open')) {
          return jsonRes([
            {
              number: 55,
              title: 'Release 55',
              html_url: 'https://github.com/PCPedroso/tibia-hunt-lab/pull/55',
              state: 'open',
              head: { sha: 'shahead55', ref: 'develop' },
              base: { ref: 'main' },
            },
          ]);
        }
        if (url.endsWith('/pulls/55')) {
          return jsonRes({
            number: 55,
            title: 'Release 55',
            html_url: 'https://github.com/PCPedroso/tibia-hunt-lab/pull/55',
            state: 'open',
            mergeable: true,
            draft: false,
            head: { sha: 'shahead55', ref: 'develop' },
            base: { ref: 'main' },
          });
        }
        if (url.endsWith('/pulls/55/merge')) {
          mergeReq = { method, body: JSON.parse(String(init?.body ?? '{}')) };
          return jsonRes({ merged: true, sha: 'merged999' });
        }
        if (url.endsWith('/git/ref/heads/main')) {
          return jsonRes({ ref: 'refs/heads/main', object: { sha: 'merged999' } });
        }
        if (url.endsWith('/git/ref/heads/develop')) {
          return jsonRes({ ref: 'refs/heads/develop', object: { sha: 'shahead55' } });
        }
        if (url.includes('/compare/main...develop')) {
          return jsonRes({ ahead_by: 0, behind_by: 0, files: [], commits: [] });
        }
        return jsonRes({ message: 'unexpected ' + url }, 500);
      },
    );

    await expect(
      executePromoteAction(
        { action: 'merge-pr', prNumber: 99, mergeMethod: 'squash' },
        { env: BASE_ENV, fetchImpl: fetchMock as unknown as typeof fetch },
      ),
    ).rejects.toMatchObject({ status: 409, code: 'PR_MISMATCH' });

    const merged = await executePromoteAction(
      { action: 'merge-pr', prNumber: 55, mergeMethod: 'squash' },
      { env: BASE_ENV, fetchImpl: fetchMock as unknown as typeof fetch },
    );
    expect(mergeReq).toEqual({
      method: 'PUT',
      body: { sha: 'shahead55', merge_method: 'squash' },
    });
    expect(merged.mergeCommitSha).toBe('merged999');
  });

  it('rejects invalid actions and merge methods', async () => {
    await expect(
      executePromoteAction(
        { action: 'delete-main' as 'create-pr' },
        { env: BASE_ENV, fetchImpl: vi.fn() },
      ),
    ).rejects.toMatchObject({ status: 400, code: 'INVALID_ACTION' });

    await expect(
      executePromoteAction(
        { action: 'merge-pr', mergeMethod: 'rebase' as 'merge' },
        { env: BASE_ENV, fetchImpl: vi.fn() },
      ),
    ).rejects.toMatchObject({ status: 400, code: 'INVALID_MERGE_METHOD' });
  });
});
