// @vitest-environment node
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  applyJsonPreserveKeysOnPull,
  buildUnifiedDiff,
  cancelValidationRun,
  clearGitHubSyncCaches,
  clearValidationHistory,
  computeGitBlobSha1,
  createSyncEngine,
  getGitHubSyncRuntimeConfig,
  getValidationRunStatus,
  GitHubRefLockStore,
  inspectJsonPushWarnings,
  isProbablyBinaryBuffer,
  MemoryLockStore,
  mergeThreeWayText,
  readLocalVersionAnchor,
  runValidationChecks,
  startValidationRun,
  SyncHttpError,
} from '@/modules/github-sync/core';
import type { SyncProjectConfig } from '@/modules/github-sync/types';
import { TIBIA_HUNTLAB_SYNC_CONFIG } from '@/lib/server/githubSyncConfig';

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gs-3way-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  clearGitHubSyncCaches();
  clearValidationHistory();
  vi.restoreAllMocks();
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) await fs.rm(dir, { recursive: true, force: true });
  }
});

describe('diff3, unified diff, and JSON preservation policies', () => {
  it('auto-merges non-overlapping edits and identical concurrent edits while flagging overlaps and touching lines', () => {
    const base = 'line1\nline2\nline3\nline4\nline5\n';
    const local = 'line1-local\nline2\nline3\nline4\nline5\n';
    const remote = 'line1\nline2\nline3\nline4\nline5-remote\n';

    const clean = mergeThreeWayText(base, local, remote);
    expect(clean.ok).toBe(true);
    expect(clean.conflictCount).toBe(0);
    expect(clean.mergedText).toBe('line1-local\nline2\nline3\nline4\nline5-remote\n');

    const same = mergeThreeWayText(base, local, local);
    expect(same.ok).toBe(true);
    expect(same.mergedText).toBe(local);

    const conflict = mergeThreeWayText(
      base,
      'line1-A\nline2\nline3\nline4\nline5\n',
      'line1-B\nline2\nline3\nline4\nline5\n',
    );
    expect(conflict.ok).toBe(false);
    expect(conflict.conflictCount).toBe(1);
    expect(conflict.mergedText).toContain('<<<<<<< LOCAL');
    expect(conflict.mergedText).toContain('>>>>>>> REMOTE');

    // Touching lines without separator conflict cleanly
    const touching = mergeThreeWayText(
      base,
      'line1-A\nline2\nline3\nline4\nline5\n',
      'line1\nline2-B\nline3\nline4\nline5\n',
    );
    expect(touching.ok).toBe(false);

    // Co-located insertions conflict cleanly
    const insBase = 'a\nb\n';
    const coInsert = mergeThreeWayText(insBase, 'a\nX\nb\n', 'a\nY\nb\n');
    expect(coInsert.ok).toBe(false);

    // CRLF preservation
    const crlf = mergeThreeWayText(
      'a\r\nb\r\nc\r\n',
      'a1\r\nb\r\nc\r\n',
      'a\r\nb\r\nc1\r\n',
    );
    expect(crlf.ok).toBe(true);
    expect(crlf.mergedText).toBe('a1\r\nb\r\nc1\r\n');
  });

  it('resolves stale-anchor superset edits cleanly without false conflicts while keeping real deletion conflicts', () => {
    const base = [
      'import a from "a";',
      '',
      'const oldOne = 1;',
      '',
      'const oldTwo = 2;',
      '',
      'export const meta = {};',
      '<head>',
      '</head>',
      '',
    ].join('\n');
    const remote = [
      'import a from "a";',
      '',
      'const FONT = "inter";',
      '',
      'export const meta = {};',
      '<head>',
      '  <link rel="stylesheet" href={FONT} />',
      '</head>',
      '',
    ].join('\n');
    const local = [
      'import a from "a";',
      '',
      'const FONT = "inter";',
      '',
      'const SITE_URL = "https://example.com";',
      '',
      'const STRUCTURED = { ok: true };',
      '',
      'export const meta = {};',
      '<head>',
      '  <link rel="stylesheet" href={FONT} />',
      '  <script type="application/ld+json">{JSON.stringify(STRUCTURED)}</script>',
      '</head>',
      '',
    ].join('\n');

    // Local strictly incorporates remote (with adjacent additions & blank lines)
    const localSuperset = mergeThreeWayText(base, local, remote);
    expect(localSuperset.ok).toBe(true);
    expect(localSuperset.conflictCount).toBe(0);
    expect(localSuperset.mergedText).toBe(local);

    // Symmetric: remote strictly incorporates local additions
    const remoteSuperset = mergeThreeWayText(base, remote, local);
    expect(remoteSuperset.ok).toBe(true);
    expect(remoteSuperset.conflictCount).toBe(0);
    expect(remoteSuperset.mergedText).toBe(local);

    // Safety: keeping a non-blank base line deleted by remote must still conflict
    const realConflict = mergeThreeWayText(
      'a\nfoo\nb\n',
      'a\nfoo\nbar\nb\n',
      'a\nb\n',
    );
    expect(realConflict.ok).toBe(false);
    expect(realConflict.conflictCount).toBe(1);
  });

  it('ignores indentation-only shifts when incorporating remote JSX blocks while respecting ignoreIndentation: false and real code conflicts', () => {
    const base = [
      '<header>',
      '  <span>Title</span>',
      '</header>',
      '',
    ].join('\n');
    const remote = [
      '<header>',
      '  <button>',
      '    <span>Hunt</span>',
      '  </button>',
      '</header>',
      '',
    ].join('\n');
    const local = [
      '<header>',
      '  <div className="flex gap-2">',
      '    <button>',
      '      <span>Hunt</span>',
      '    </button>',
      '  </div>',
      '</header>',
      '',
    ].join('\n');

    // Local wraps remote's block with +2 spaces indentation -> no false conflict
    const wrapped = mergeThreeWayText(base, local, remote);
    expect(wrapped.ok).toBe(true);
    expect(wrapped.conflictCount).toBe(0);
    expect(wrapped.mergedText).toBe(local);

    // Indentation-sensitive opt-out still reports conflict
    const strict = mergeThreeWayText(base, local, remote, undefined, {
      ignoreIndentation: false,
    });
    expect(strict.ok).toBe(false);
    expect(strict.conflictCount).toBe(1);

    // Real differing code line still conflicts even with indentation tolerance
    const realDiff = mergeThreeWayText(
      base,
      '<header>\n  <div className="flex">\n    <button>\n      <span>Local</span>\n    </button>\n  </div>\n</header>\n',
      remote,
    );
    expect(realDiff.ok).toBe(false);
    expect(realDiff.conflictCount).toBe(1);

    // Identical concurrent edit differing only in indentation keeps local formatting cleanly
    const sameTrimmed = mergeThreeWayText(
      base,
      '<header>\n    <button>OK</button>\n</header>\n',
      '<header>\n  <button>OK</button>\n</header>\n',
    );
    expect(sameTrimmed.ok).toBe(true);
    expect(sameTrimmed.conflictCount).toBe(0);
    expect(sameTrimmed.mergedText).toBe('<header>\n    <button>OK</button>\n</header>\n');
  });

  it('detects binary buffers and builds unified diff hunks with dual line numbers', () => {
    expect(isProbablyBinaryBuffer(Buffer.from('hello world\n', 'utf8'))).toBe(false);
    expect(isProbablyBinaryBuffer(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01]))).toBe(true);

    const equal = buildUnifiedDiff('a\nb\n', 'a\nb\n');
    expect(equal.hunks).toHaveLength(0);
    expect(equal.additions).toBe(0);

    const diff = buildUnifiedDiff('a\nb\nc\n', 'a\nB\nc\nd\n');
    expect(diff.additions).toBe(2);
    expect(diff.deletions).toBe(1);
    expect(diff.hunks[0].lines.some((l) => l.type === 'remove' && l.oldLine === 2)).toBe(true);
    expect(diff.hunks[0].lines.some((l) => l.type === 'add' && l.newLine === 4)).toBe(true);
  });

  it('preserves local scripts, blocks firebase-tools, merges deps 3-way, and detects envOnlyDiff regardless of key order', () => {
    const rule = {
      preserveKeysOnPull: ['scripts.dev', 'scripts.start'],
      blockObjectKeysOnPull: { devDependencies: ['firebase-tools'] },
      warnOnPushKeys: ['scripts.dev', 'scripts.start'],
      indent: 2,
    };

    const basePkg = JSON.stringify({
      name: 'app',
      scripts: { dev: 'next dev', start: 'next start', lint: 'eslint .' },
      dependencies: { react: '^19.0.0' },
      devDependencies: { vitest: '^5.0.0', 'firebase-tools': '^13.0.0' },
    });
    const localPkg = JSON.stringify({
      scripts: { start: 'next start -p 3000 -H 0.0.0.0', dev: 'next dev -p 3000 -H 0.0.0.0', lint: 'eslint .' },
      name: 'app',
      devDependencies: { vitest: '^5.0.0' },
      dependencies: { react: '^19.0.0' },
    });
    const remoteSamePlusEnv = JSON.stringify({
      name: 'app',
      scripts: { dev: 'next dev', start: 'next start', lint: 'eslint .' },
      dependencies: { react: '^19.0.0' },
      devDependencies: { vitest: '^5.0.0', 'firebase-tools': '^13.0.0' },
    });

    const envOnly = applyJsonPreserveKeysOnPull(basePkg, localPkg, remoteSamePlusEnv, rule);
    expect(envOnly.ok).toBe(true);
    expect(envOnly.envOnlyDiff).toBe(true);
    const parsedEnvOnly = JSON.parse(envOnly.mergedText);
    expect(parsedEnvOnly.scripts.dev).toBe('next dev -p 3000 -H 0.0.0.0');
    expect(parsedEnvOnly.devDependencies['firebase-tools']).toBeUndefined();

    const remoteWithNewDep = JSON.stringify({
      name: 'app',
      scripts: { dev: 'next dev', start: 'next start', lint: 'eslint .' },
      dependencies: { react: '^19.0.0', zod: '^3.24.0' },
      devDependencies: { vitest: '^5.0.0', 'firebase-tools': '^13.0.0' },
    });
    const merged = applyJsonPreserveKeysOnPull(basePkg, localPkg, remoteWithNewDep, rule);
    expect(merged.ok).toBe(true);
    expect(merged.envOnlyDiff).toBe(false);
    const parsedMerged = JSON.parse(merged.mergedText);
    expect(parsedMerged.dependencies.zod).toBe('^3.24.0');
    expect(parsedMerged.scripts.dev).toBe('next dev -p 3000 -H 0.0.0.0');
    expect(parsedMerged.devDependencies['firebase-tools']).toBeUndefined();

    const pushWarn = inspectJsonPushWarnings(localPkg, remoteSamePlusEnv, rule);
    expect(pushWarn.envOnlyDiff).toBe(true);
    expect(pushWarn.notes.some((n) => n.includes('scripts.dev'))).toBe(true);
  });
});

interface MockGitCommit {
  sha: string;
  treeSha: string;
  files: Record<string, string | Buffer>;
  message?: string;
}

function makeGitHubMock(opts: {
  branch?: string;
  head: MockGitCommit;
  extraCommits?: MockGitCommit[];
  openPrs?: Array<{ number: number; title: string; headRef: string; headSha: string; files: string[] }>;
  prDetails?: Record<number, { number: number; title: string; state: 'open' | 'closed'; merged_at?: string | null; merge_commit_sha?: string | null }>;
  failPrFiles?: boolean;
}) {
  const branch = opts.branch ?? 'main';
  const commits = new Map<string, MockGitCommit>([[opts.head.sha, opts.head]]);
  for (const c of opts.extraCommits ?? []) commits.set(c.sha, c);

  const trees = new Map<string, Array<{ path: string; sha: string; size: number; mode: string; type: 'blob' }>>();
  const blobs = new Map<string, Buffer>();

  for (const c of commits.values()) {
    const items = Object.entries(c.files).map(([filePath, content]) => {
      const buf = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
      const sha = computeGitBlobSha1(buf);
      blobs.set(sha, buf);
      return { path: filePath, sha, size: buf.length, mode: '100644', type: 'blob' as const };
    });
    trees.set(c.treeSha, items);
  }

  let prFilesCalls = 0;
  const createdTrees: Array<Record<string, unknown>> = [];
  const createdCommits: Array<Record<string, unknown>> = [];
  const createdPrs: Array<Record<string, unknown>> = [];
  let createdCount = 0;

  const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const target = String(url);
    const method = init?.method ?? 'GET';

    if (target.includes(`/branches/${encodeURIComponent(branch)}`) && method === 'GET') {
      return new Response(
        JSON.stringify({
          commit: {
            sha: opts.head.sha,
            html_url: `https://github.com/o/r/commit/${opts.head.sha}`,
            commit: {
              message: opts.head.message ?? 'head commit',
              tree: { sha: opts.head.treeSha },
              author: { name: 'Dev', date: '2026-12-16T10:00:00Z' },
            },
          },
        }),
        { status: 200 },
      );
    }

    const commitMatch = target.match(/\/git\/commits\/([a-f0-9]{40})$/i);
    if (commitMatch && method === 'GET') {
      const c = commits.get(commitMatch[1]);
      if (!c) return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
      return new Response(
        JSON.stringify({
          sha: c.sha,
          message: c.message ?? 'base commit',
          tree: { sha: c.treeSha },
          author: { name: 'Dev', date: '2026-12-10T10:00:00Z' },
        }),
        { status: 200 },
      );
    }

    const treeMatch = target.match(/\/git\/trees\/([a-f0-9]{40})(\?recursive=1)?$/i);
    if (treeMatch && method === 'GET') {
      const items = trees.get(treeMatch[1]);
      if (!items) return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
      return new Response(
        JSON.stringify({ sha: treeMatch[1], truncated: false, tree: items }),
        { status: 200 },
      );
    }

    const blobMatch = target.match(/\/git\/blobs\/([a-f0-9]{40})$/i);
    if (blobMatch && method === 'GET') {
      const buf = blobs.get(blobMatch[1]);
      if (!buf) return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
      return new Response(
        JSON.stringify({
          sha: blobMatch[1],
          size: buf.length,
          encoding: 'base64',
          content: buf.toString('base64'),
        }),
        { status: 200 },
      );
    }

    if (target.includes('/pulls?state=open') && method === 'GET') {
      const list = (opts.openPrs ?? []).map((pr) => ({
        number: pr.number,
        title: pr.title,
        state: 'open',
        html_url: `https://github.com/o/r/pull/${pr.number}`,
        created_at: '2026-12-15T00:00:00Z',
        user: { login: 'colleague' },
        head: { ref: pr.headRef, sha: pr.headSha },
        base: { ref: branch },
      }));
      return new Response(JSON.stringify(list), { status: 200 });
    }

    const prFilesMatch = target.match(/\/pulls\/(\d+)\/files/);
    if (prFilesMatch && method === 'GET') {
      prFilesCalls += 1;
      if (opts.failPrFiles) {
        return new Response(JSON.stringify({ message: 'Forbidden' }), { status: 403 });
      }
      const pr = (opts.openPrs ?? []).find((p) => p.number === Number(prFilesMatch[1]));
      return new Response(
        JSON.stringify((pr?.files ?? []).map((f) => ({ filename: f, status: 'modified' }))),
        { status: 200 },
      );
    }

    const prDetailMatch = target.match(/\/pulls\/(\d+)$/);
    if (prDetailMatch && method === 'GET') {
      const detail = opts.prDetails?.[Number(prDetailMatch[1])];
      if (!detail) return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
      return new Response(
        JSON.stringify({
          ...detail,
          html_url: `https://github.com/o/r/pull/${detail.number}`,
        }),
        { status: 200 },
      );
    }

    if (target.endsWith('/git/blobs') && method === 'POST') {
      const body = JSON.parse(String(init?.body)) as { content: string };
      const buf = Buffer.from(body.content, 'base64');
      const sha = computeGitBlobSha1(buf);
      blobs.set(sha, buf);
      return new Response(JSON.stringify({ sha }), { status: 201 });
    }

    if (target.endsWith('/git/trees') && method === 'POST') {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      createdTrees.push(body);
      createdCount += 1;
      const sha = `100000000000000000000000000000000000000${createdCount}`.slice(-40);
      return new Response(JSON.stringify({ sha }), { status: 201 });
    }

    if (target.endsWith('/git/commits') && method === 'POST') {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      createdCommits.push(body);
      createdCount += 1;
      const sha = `200000000000000000000000000000000000000${createdCount}`.slice(-40);
      return new Response(JSON.stringify({ sha }), { status: 201 });
    }

    if (target.endsWith('/git/refs') && method === 'POST') {
      const body = JSON.parse(String(init?.body)) as { ref: string };
      return new Response(JSON.stringify({ ref: body.ref }), { status: 201 });
    }

    if (target.includes('/git/refs/') && method === 'PATCH') {
      return new Response(JSON.stringify({ ref: 'refs/heads/main' }), { status: 200 });
    }

    if (target.endsWith('/pulls') && method === 'POST') {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      createdPrs.push(body);
      return new Response(
        JSON.stringify({ number: 77, html_url: 'https://github.com/o/r/pull/77' }),
        { status: 201 },
      );
    }

    return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
  });

  return {
    fetchMock: fetchMock as unknown as typeof fetch,
    getPrFilesCalls: () => prFilesCalls,
    createdTrees,
    createdCommits,
    createdPrs,
  };
}

const BASE_SHA = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const BASE_TREE = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const HEAD_SHA = 'cccccccccccccccccccccccccccccccccccccccc';
const HEAD_TREE = 'dddddddddddddddddddddddddddddddddddddddd';

const DEV_ENV = {
  NODE_ENV: 'development',
  GITHUB_REPO: 'o/r',
  GITHUB_BASE_BRANCH: 'main',
  GITHUB_TOKEN: 'ghp_test_token',
  GITHUB_SYNC_ALLOW_DIRECT_PUSH: 'true',
};

async function writeAnchor(dir: string, sha = BASE_SHA, extra: Record<string, unknown> = {}) {
  await fs.writeFile(
    path.join(dir, '.github-sync-anchor.json'),
    JSON.stringify({
      repository: 'o/r',
      branch: 'main',
      commitHash: sha,
      shortHash: sha.slice(0, 7),
      commitDateIso: '2026-12-10T10:00:00Z',
      commitMessage: 'base',
      syncedAtIso: '2026-12-10T10:05:00Z',
      syncSource: 'test',
      ...extra,
    }),
  );
}

describe('3-way SyncEngine: diff, anchored PR, pull merge, backups, locks', () => {
  it('classifies 3-way relations, honors host policies (bun.lock ignored), and caches/degrades PR overlaps', async () => {
    const dir = await makeTempDir();
    await writeAnchor(dir);

    const baseFiles = {
      'local-only.txt': 'v1\n',
      'remote-only.txt': 'v1\n',
      'mergeable.txt': 'top\nmid\nbottom\n',
      'conflict.txt': 'same\n',
      'mod-del.txt': 'keep?\n',
      'converged.txt': 'old\n',
      'bun.lock': 'ignored-lock\n',
    };
    const headFiles = {
      'local-only.txt': 'v1\n',
      'remote-only.txt': 'v2-remote\n',
      'mergeable.txt': 'top\nmid\nbottom-remote\n',
      'conflict.txt': 'remote-edit\n',
      'converged.txt': 'same-new\n',
      'bun.lock': 'ignored-lock-2\n',
    };

    await fs.writeFile(path.join(dir, 'local-only.txt'), 'v2-local\n');
    await fs.writeFile(path.join(dir, 'remote-only.txt'), 'v1\n');
    await fs.writeFile(path.join(dir, 'mergeable.txt'), 'top-local\nmid\nbottom\n');
    await fs.writeFile(path.join(dir, 'conflict.txt'), 'local-edit\n');
    await fs.writeFile(path.join(dir, 'mod-del.txt'), 'edited-locally\n');
    await fs.writeFile(path.join(dir, 'converged.txt'), 'same-new\n');
    await fs.writeFile(path.join(dir, 'bun.lock'), 'local-ignored\n');

    const mock = makeGitHubMock({
      head: { sha: HEAD_SHA, treeSha: HEAD_TREE, files: headFiles },
      extraCommits: [{ sha: BASE_SHA, treeSha: BASE_TREE, files: baseFiles }],
      openPrs: [
        {
          number: 5,
          title: 'other work',
          headRef: 'feat/other',
          headSha: '9'.repeat(40),
          files: ['local-only.txt'],
        },
      ],
    });

    const lockStore = new MemoryLockStore();
    await lockStore.acquireLocks({ paths: ['conflict.txt'], owner: 'ana@dev.com', ttlMinutes: 60 });

    const engine = createSyncEngine(TIBIA_HUNTLAB_SYNC_CONFIG);
    const diff = await engine.computeDiff({
      rootDir: dir,
      env: DEV_ENV,
      fetchImpl: mock.fetchMock,
      lockStore,
    });

    expect(diff.diffMode).toBe('3-way');
    expect(diff.convergedCount).toBe(1);
    const byPath = new Map((diff.entries ?? []).map((e) => [e.path, e]));
    expect(byPath.has('bun.lock')).toBe(false);
    expect(byPath.get('local-only.txt')?.relation).toBe('local-only');
    expect(byPath.get('local-only.txt')?.prOverlaps?.[0].number).toBe(5);
    expect(byPath.get('remote-only.txt')?.relation).toBe('remote-only');
    expect(byPath.get('mergeable.txt')?.relation).toBe('auto-mergeable');
    expect(byPath.get('conflict.txt')?.relation).toBe('conflict');
    expect(byPath.get('conflict.txt')?.lock?.owner).toBe('ana@dev.com');
    expect(byPath.get('mod-del.txt')?.conflictReason).toBe('modify-delete');
    expect(diff.prOverlapStatus).toBe('ok');
    expect(mock.getPrFilesCalls()).toBe(1);

    // Second diff reuses cached PR overlaps (same headSha)
    await engine.computeDiff({ rootDir: dir, env: DEV_ENV, fetchImpl: mock.fetchMock, lockStore });
    expect(mock.getPrFilesCalls()).toBe(1);

    // Graceful degradation when PR files endpoint returns 403
    clearGitHubSyncCaches();
    const degradedMock = makeGitHubMock({
      head: { sha: HEAD_SHA, treeSha: HEAD_TREE, files: headFiles },
      extraCommits: [{ sha: BASE_SHA, treeSha: BASE_TREE, files: baseFiles }],
      openPrs: [
        { number: 5, title: 'x', headRef: 'feat/x', headSha: '8'.repeat(40), files: [] },
      ],
      failPrFiles: true,
    });
    const degraded = await engine.computeDiff({
      rootDir: dir,
      env: DEV_ENV,
      fetchImpl: degradedMock.fetchMock,
      lockStore,
    });
    expect(degraded.prOverlapStatus).toBe('unavailable');
  });

  it('anchors PR commits on base anchor B, rejects stale expectedBaseCommitSha in PR mode, enforces locks, and blocks unsafe direct push', async () => {
    const dir = await makeTempDir();
    await writeAnchor(dir, BASE_SHA);
    await fs.writeFile(path.join(dir, 'mine.ts'), 'export const a = 2;\n');
    await fs.writeFile(path.join(dir, 'conflict.ts'), 'local\n');

    const mock = makeGitHubMock({
      head: {
        sha: HEAD_SHA,
        treeSha: HEAD_TREE,
        files: {
          'mine.ts': 'export const a = 1;\n',
          'conflict.ts': 'remote\n',
          'colleague-new.ts': 'added-after-base\n',
        },
      },
      extraCommits: [
        {
          sha: BASE_SHA,
          treeSha: BASE_TREE,
          files: {
            'mine.ts': 'export const a = 1;\n',
            'conflict.ts': 'base\n',
          },
        },
      ],
    });

    const lockStore = new MemoryLockStore();
    await lockStore.acquireLocks({ paths: ['mine.ts'], owner: 'ana@dev.com', ttlMinutes: 60 });

    const engine = createSyncEngine();

    // 409 on stale expectedBaseCommitSha even in PR mode
    await expect(
      engine.publish(
        {
          mode: 'pr',
          commitMessage: 'feat: update mine',
          prTitle: 'feat: update mine',
          branchName: 'sync/mine',
          selectedPaths: ['mine.ts'],
          expectedBaseCommitSha: '0'.repeat(40),
        },
        { actorEmail: 'pedro@dev.com', rootDir: dir, env: DEV_ENV, fetchImpl: mock.fetchMock, lockStore },
      ),
    ).rejects.toMatchObject({ status: 409, code: 'BASE_COMMIT_MISMATCH' });

    // 409 on foreign lock
    await expect(
      engine.publish(
        {
          mode: 'pr',
          commitMessage: 'feat: update mine',
          prTitle: 'feat: update mine',
          branchName: 'sync/mine',
          selectedPaths: ['mine.ts'],
          expectedBaseCommitSha: HEAD_SHA,
        },
        { actorEmail: 'pedro@dev.com', rootDir: dir, env: DEV_ENV, fetchImpl: mock.fetchMock, lockStore },
      ),
    ).rejects.toMatchObject({ status: 409, code: 'FOREIGN_LOCKS' });

    // Direct push blocked on conflicted file
    await expect(
      engine.publish(
        {
          mode: 'direct',
          commitMessage: 'fix: push conflict',
          selectedPaths: ['conflict.ts'],
          expectedBaseCommitSha: HEAD_SHA,
          confirmDirectPush: true,
        },
        { actorEmail: 'pedro@dev.com', rootDir: dir, env: DEV_ENV, fetchImpl: mock.fetchMock, lockStore },
      ),
    ).rejects.toMatchObject({ status: 409, code: 'DIRECT_PUSH_UNSAFE' });

    // Anchored PR with ignoreForeignLocks: even if colleague-new.ts is passed, it is NOT deleted because it wasn't in B
    const res = await engine.publish(
      {
        mode: 'pr',
        commitMessage: 'feat: update mine',
        prTitle: 'feat: update mine',
        branchName: 'sync/mine',
        selectedPaths: ['mine.ts', 'colleague-new.ts'],
        expectedBaseCommitSha: HEAD_SHA,
        ignoreForeignLocks: true,
      },
      { actorEmail: 'pedro@dev.com', rootDir: dir, env: DEV_ENV, fetchImpl: mock.fetchMock, lockStore },
    );

    expect(res.mode).toBe('pr');
    if (res.mode === 'pr') {
      expect(res.anchoredOnBase).toBe(true);
      expect(res.anchorCommitSha).toBe(BASE_SHA);
      expect(res.counts).toEqual({ added: 0, modified: 1, deleted: 0 });
    }
    expect(mock.createdTrees[0].base_tree).toBe(BASE_TREE);
    expect(mock.createdCommits[0].parents).toEqual([BASE_SHA]);
  });

  it('auto-merges on pull, skips conflicts unless accept-remote, preserves package.json keys, creates backups, and supports rollback', async () => {
    const dir = await makeTempDir();
    await writeAnchor(dir, BASE_SHA);
    await fs.writeFile(path.join(dir, 'merge.txt'), 'L1\nmid\nR0\n');
    await fs.writeFile(path.join(dir, 'conf.txt'), 'local\n');
    await fs.writeFile(
      path.join(dir, 'package.json'),
      JSON.stringify({ scripts: { dev: 'next dev -p 3000 -H 0.0.0.0', start: 'next start -p 3000 -H 0.0.0.0' }, dependencies: { a: '1' } }, null, 2),
    );

    const mock = makeGitHubMock({
      head: {
        sha: HEAD_SHA,
        treeSha: HEAD_TREE,
        files: {
          'merge.txt': 'L0\nmid\nR1\n',
          'conf.txt': 'remote\n',
          'package.json': JSON.stringify({
            scripts: { dev: 'next dev', start: 'next start' },
            dependencies: { a: '1', b: '2' },
            devDependencies: { 'firebase-tools': '^13.0.0' },
          }),
        },
      },
      extraCommits: [
        {
          sha: BASE_SHA,
          treeSha: BASE_TREE,
          files: {
            'merge.txt': 'L0\nmid\nR0\n',
            'conf.txt': 'base\n',
            'package.json': JSON.stringify({
              scripts: { dev: 'next dev', start: 'next start' },
              dependencies: { a: '1' },
            }),
          },
        },
      ],
    });

    const engine = createSyncEngine(TIBIA_HUNTLAB_SYNC_CONFIG);
    const pullRes = await engine.pull(
      {
        selectedPaths: ['merge.txt', 'conf.txt', 'package.json'],
        expectedRemoteCommitSha: HEAD_SHA,
        confirmPull: true,
      },
      { actorEmail: 'pedro@dev.com', rootDir: dir, env: DEV_ENV, fetchImpl: mock.fetchMock },
    );

    expect(pullRes.counts.merged).toBe(2);
    expect(pullRes.counts.skipped).toBe(1);
    expect(pullRes.skippedConflicts).toEqual(['conf.txt']);
    expect(pullRes.backupId).toBeTruthy();
    expect(pullRes.anchorState).toBe('partial');
    expect(pullRes.integrityCheck?.expectedCount).toBe(2);
    expect(pullRes.integrityCheck?.verifiedCount).toBe(2);
    expect(pullRes.integrityCheck?.revertedPaths).toEqual([]);
    expect(pullRes.integrityCheck?.expectedShaByPath['merge.txt']).toBeTruthy();
    expect(pullRes.integrityCheck?.expectedShaByPath['package.json']).toBeTruthy();

    expect(await fs.readFile(path.join(dir, 'merge.txt'), 'utf8')).toBe('L1\nmid\nR1\n');
    expect(await fs.readFile(path.join(dir, 'conf.txt'), 'utf8')).toBe('local\n');
    const pkgAfter = JSON.parse(await fs.readFile(path.join(dir, 'package.json'), 'utf8'));
    expect(pkgAfter.scripts.dev).toBe('next dev -p 3000 -H 0.0.0.0');
    expect(pkgAfter.dependencies.b).toBe('2');
    expect(pkgAfter.devDependencies['firebase-tools']).toBeUndefined();

    // Partial pull preserves global anchor commitHash and tracks per-file overrides explicitly
    const anchorAfter = await readLocalVersionAnchor(dir);
    expect(anchorAfter?.commitHash).toBe(BASE_SHA);
    expect(anchorAfter?.partialPullTargetSha).toBe(HEAD_SHA);
    expect(anchorAfter?.partialPullFileCount).toBe(2);
    expect(anchorAfter?.fileBaseShas?.['merge.txt']).toBeTruthy();
    expect(anchorAfter?.fileBaseShas?.['conf.txt']).toBeUndefined();

    const diffAfter = await engine.computeDiff({
      rootDir: dir,
      env: DEV_ENV,
      fetchImpl: mock.fetchMock,
    });
    expect(diffAfter.mixedBaseWarning).toContain(BASE_SHA.slice(0, 7));
    expect(diffAfter.mixedBaseWarning).toContain(HEAD_SHA.slice(0, 7));
    expect(diffAfter.mixedBaseWarning).toContain('2 arquivo(s)');

    // Manual 1-click rollback restores original contents and anchor
    const rb = await engine.rollback(
      { snapshotId: pullRes.backupId!, confirmRollback: true },
      { actorEmail: 'pedro@dev.com', rootDir: dir, env: DEV_ENV },
    );
    expect(rb.ok).toBe(true);
    expect(rb.safetyBackupId).toBeTruthy();
    expect(await fs.readFile(path.join(dir, 'merge.txt'), 'utf8')).toBe('L1\nmid\nR0\n');
    const anchorRestored = await readLocalVersionAnchor(dir);
    expect(anchorRestored?.fileBaseShas).toBeUndefined();
  });

  it('automatically rolls back prior written files if a disk write fails mid-pull', async () => {
    const dir = await makeTempDir();
    await fs.writeFile(path.join(dir, 'a.txt'), 'orig-a\n');
    await fs.writeFile(path.join(dir, 'b.txt'), 'orig-b\n');

    const mock = makeGitHubMock({
      head: {
        sha: HEAD_SHA,
        treeSha: HEAD_TREE,
        files: { 'a.txt': 'new-a\n', 'b.txt': 'new-b\n' },
      },
    });

    const realRename = fs.rename.bind(fs);
    let renameCalls = 0;
    vi.spyOn(fs, 'rename').mockImplementation(async (oldPath, newPath) => {
      renameCalls += 1;
      // 1 = backup manifest, 2 = a.txt, 3 = b.txt (fail here!)
      if (renameCalls === 3) {
        throw new Error('ENOSPC simulated');
      }
      return realRename(oldPath, newPath);
    });

    const engine = createSyncEngine();
    await expect(
      engine.pull(
        {
          selectedPaths: ['a.txt', 'b.txt'],
          expectedRemoteCommitSha: HEAD_SHA,
          confirmPull: true,
        },
        { actorEmail: 'pedro@dev.com', rootDir: dir, env: DEV_ENV, fetchImpl: mock.fetchMock },
      ),
    ).rejects.toThrow('ENOSPC simulated');

    expect(await fs.readFile(path.join(dir, 'a.txt'), 'utf8')).toBe('orig-a\n');
    expect(await fs.readFile(path.join(dir, 'b.txt'), 'utf8')).toBe('orig-b\n');
  });

  it('supports adoptAnchor and computeFileDiff', async () => {
    const dir = await makeTempDir();
    await fs.writeFile(path.join(dir, 'app.ts'), 'const x = 2;\n');
    const mock = makeGitHubMock({
      head: { sha: HEAD_SHA, treeSha: HEAD_TREE, files: { 'app.ts': 'const x = 1;\n' } },
    });

    const engine = createSyncEngine();
    const adopted = await engine.adoptAnchor(
      { confirmAdopt: true, expectedRemoteCommitSha: HEAD_SHA },
      { actorEmail: 'pedro@dev.com', rootDir: dir, env: DEV_ENV, fetchImpl: mock.fetchMock },
    );
    expect(adopted.anchor.commitHash).toBe(HEAD_SHA);

    const fileDiff = await engine.computeFileDiff(
      { path: 'app.ts' },
      { rootDir: dir, env: DEV_ENV, fetchImpl: mock.fetchMock },
    );
    expect(fileDiff.relation).toBe('local-only');
    expect(fileDiff.views['remote-vs-local']?.additions).toBe(1);
    expect(fileDiff.views['remote-vs-local']?.deletions).toBe(1);
  });

  it('completes full 3-way Pull cycle with decoupled anchor, syncs VERSION.json cleanly, and eliminates phantom re-diffs', async () => {
    const dir = await makeTempDir();
    await writeAnchor(dir, BASE_SHA);

    await fs.writeFile(path.join(dir, 'FileA.ts'), 'export const a = "local-edit";\n');
    await fs.writeFile(path.join(dir, 'FileB.ts'), 'export const b = "v1";\n');
    await fs.writeFile(path.join(dir, 'FileC.ts'), 'export const c = "local-c";\n');
    await fs.writeFile(path.join(dir, 'VERSION.json'), '{"version":"1.0.0"}\n');
    await fs.writeFile(path.join(dir, 'firebase-applet-config.json'), '{"projectId":"local-env"}\n');

    const mock = makeGitHubMock({
      head: {
        sha: HEAD_SHA,
        treeSha: HEAD_TREE,
        files: {
          'FileA.ts': 'export const a = "v1";\n',
          'FileB.ts': 'export const b = "v2-remote";\n',
          'FileC.ts': 'export const c = "remote-c";\n',
          'VERSION.json': '{"version":"1.1.0"}\n',
          'firebase-applet-config.json': '{"projectId":"prod-env"}\n',
        },
      },
      extraCommits: [
        {
          sha: BASE_SHA,
          treeSha: BASE_TREE,
          files: {
            'FileA.ts': 'export const a = "v1";\n',
            'FileB.ts': 'export const b = "v1";\n',
            'FileC.ts': 'export const c = "v1";\n',
            'VERSION.json': '{"version":"1.0.0"}\n',
            'firebase-applet-config.json': '{"projectId":"local-env"}\n',
          },
        },
      ],
    });

    const engine = createSyncEngine(TIBIA_HUNTLAB_SYNC_CONFIG);
    const diffBefore = await engine.computeDiff({
      rootDir: dir,
      env: DEV_ENV,
      fetchImpl: mock.fetchMock,
    });
    const byPathBefore = new Map((diffBefore.entries ?? []).map((e) => [e.path, e]));
    expect(byPathBefore.get('FileA.ts')?.relation).toBe('local-only');
    expect(byPathBefore.get('FileB.ts')?.relation).toBe('remote-only');
    expect(byPathBefore.get('FileC.ts')?.relation).toBe('conflict');
    expect(byPathBefore.get('VERSION.json')?.relation).toBe('remote-only');
    expect(byPathBefore.get('firebase-applet-config.json')?.policy?.action).toBe('protect-pull');

    const pullRes = await engine.pull(
      {
        selectedPaths: ['FileB.ts', 'FileC.ts', 'VERSION.json'],
        expectedRemoteCommitSha: HEAD_SHA,
        confirmPull: true,
      },
      { actorEmail: 'pedro@dev.com', rootDir: dir, env: DEV_ENV, fetchImpl: mock.fetchMock },
    );
    expect(pullRes.appliedPaths.sort()).toEqual(['FileB.ts', 'VERSION.json']);
    expect(pullRes.skippedConflicts).toEqual(['FileC.ts']);
    expect(await fs.readFile(path.join(dir, 'FileA.ts'), 'utf8')).toBe(
      'export const a = "local-edit";\n',
    );
    expect(await fs.readFile(path.join(dir, 'FileB.ts'), 'utf8')).toBe(
      'export const b = "v2-remote";\n',
    );
    expect(await fs.readFile(path.join(dir, 'VERSION.json'), 'utf8')).toBe(
      '{"version":"1.1.0"}\n',
    );
    expect(await fs.readFile(path.join(dir, 'firebase-applet-config.json'), 'utf8')).toBe(
      '{"projectId":"local-env"}\n',
    );

    // Re-running diff immediately after partial Pull should no longer show FileB.ts or VERSION.json
    const diffAfter = await engine.computeDiff({
      rootDir: dir,
      env: DEV_ENV,
      fetchImpl: mock.fetchMock,
    });
    const byPathAfter = new Map((diffAfter.entries ?? []).map((e) => [e.path, e]));
    expect(byPathAfter.has('FileB.ts')).toBe(false);
    expect(byPathAfter.has('VERSION.json')).toBe(false);
    expect(byPathAfter.has('.github-sync-anchor.json')).toBe(false);
    expect(byPathAfter.get('FileA.ts')?.relation).toBe('local-only');
    expect(byPathAfter.get('FileC.ts')?.relation).toBe('conflict');
  });

  it('detects CRLF vs LF line-ending-only diffs (eolOnlyDiff) and merged lastPr status', async () => {
    const dir = await makeTempDir();
    await writeAnchor(dir, BASE_SHA, {
      lastPr: {
        number: 42,
        title: 'feat: sync work',
        branchName: 'sync/work',
        url: 'https://github.com/o/r/pull/42',
        createdAtIso: '2026-12-15T00:00:00Z',
      },
    });

    await fs.writeFile(path.join(dir, 'eol.ts'), 'const a = 1;\r\nconst b = 2;\r\n');
    await fs.writeFile(path.join(dir, 'real.ts'), 'const x = 999;\r\n');

    const mock = makeGitHubMock({
      head: {
        sha: HEAD_SHA,
        treeSha: HEAD_TREE,
        files: {
          'eol.ts': 'const a = 1;\nconst b = 2;\n',
          'real.ts': 'const x = 1;\n',
        },
      },
      extraCommits: [
        {
          sha: BASE_SHA,
          treeSha: BASE_TREE,
          files: {
            'eol.ts': 'const a = 1;\nconst b = 2;\n',
            'real.ts': 'const x = 1;\n',
          },
        },
      ],
      prDetails: {
        42: {
          number: 42,
          title: 'feat: sync work',
          state: 'closed',
          merged_at: '2026-12-16T09:00:00Z',
          merge_commit_sha: HEAD_SHA,
        },
      },
    });

    const engine = createSyncEngine(TIBIA_HUNTLAB_SYNC_CONFIG);
    const status = await engine.getStatus({ rootDir: dir, env: DEV_ENV, fetchImpl: mock.fetchMock });
    expect(status.lastPrStatus?.number).toBe(42);
    expect(status.lastPrStatus?.state).toBe('merged');

    const diff = await engine.computeDiff({ rootDir: dir, env: DEV_ENV, fetchImpl: mock.fetchMock });
    const byPath = new Map((diff.entries ?? []).map((e) => [e.path, e]));
    expect(byPath.get('eol.ts')?.eolOnlyDiff).toBe(true);
    expect(byPath.get('real.ts')?.eolOnlyDiff).toBeFalsy();

    const fileDiff = await engine.computeFileDiff(
      { path: 'eol.ts' },
      { rootDir: dir, env: DEV_ENV, fetchImpl: mock.fetchMock },
    );
    expect(fileDiff.eolOnlyDiff).toBe(true);
  });
});

describe('GitHubRefLockStore', () => {
  it('acquires, detects conflicts, prunes expired entries, retries on 422 CAS race, renews, and releases', async () => {
    let refSha: string | null = null;
    const commits = new Map<string, string>();
    const trees = new Map<string, string>();
    const blobs = new Map<string, Buffer>();
    let seq = 0;
    let failFirstPatch = true;

    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const target = String(url);
      const method = init?.method ?? 'GET';

      if (target.endsWith('/git/ref/notes/sync-locks') && method === 'GET') {
        if (!refSha) return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
        return new Response(
          JSON.stringify({ ref: 'refs/notes/sync-locks', object: { sha: refSha, type: 'commit' } }),
          { status: 200 },
        );
      }
      const cm = target.match(/\/git\/commits\/([a-f0-9]+)$/);
      if (cm && method === 'GET') {
        return new Response(JSON.stringify({ sha: cm[1], tree: { sha: commits.get(cm[1]) } }), { status: 200 });
      }
      const tm = target.match(/\/git\/trees\/([a-f0-9]+)\?recursive=1$/);
      if (tm && method === 'GET') {
        return new Response(
          JSON.stringify({
            sha: tm[1],
            truncated: false,
            tree: [{ path: 'locks.json', mode: '100644', type: 'blob', sha: trees.get(tm[1]) }],
          }),
          { status: 200 },
        );
      }
      const bm = target.match(/\/git\/blobs\/([a-f0-9]+)$/);
      if (bm && method === 'GET') {
        const buf = blobs.get(bm[1])!;
        return new Response(
          JSON.stringify({ sha: bm[1], size: buf.length, encoding: 'base64', content: buf.toString('base64') }),
          { status: 200 },
        );
      }
      if (target.endsWith('/git/blobs') && method === 'POST') {
        const body = JSON.parse(String(init?.body)) as { content: string };
        const buf = Buffer.from(body.content, 'base64');
        const sha = computeGitBlobSha1(buf);
        blobs.set(sha, buf);
        return new Response(JSON.stringify({ sha }), { status: 201 });
      }
      if (target.endsWith('/git/trees') && method === 'POST') {
        const body = JSON.parse(String(init?.body)) as { tree: Array<{ sha: string }> };
        seq += 1;
        const sha = `t${String(seq).padStart(39, '0')}`.replace('t', 'a');
        trees.set(sha, body.tree[0].sha);
        return new Response(JSON.stringify({ sha }), { status: 201 });
      }
      if (target.endsWith('/git/commits') && method === 'POST') {
        const body = JSON.parse(String(init?.body)) as { tree: string };
        seq += 1;
        const sha = `b${String(seq).padStart(39, '0')}`;
        commits.set(sha, body.tree);
        return new Response(JSON.stringify({ sha }), { status: 201 });
      }
      if (target.endsWith('/git/refs') && method === 'POST') {
        const body = JSON.parse(String(init?.body)) as { ref: string; sha: string };
        refSha = body.sha;
        return new Response(JSON.stringify({ ref: body.ref }), { status: 201 });
      }
      if (target.endsWith('/git/refs/notes/sync-locks') && method === 'PATCH') {
        if (failFirstPatch) {
          failFirstPatch = false;
          return new Response(JSON.stringify({ message: 'Update is not a fast forward' }), { status: 422 });
        }
        const body = JSON.parse(String(init?.body)) as { sha: string };
        refSha = body.sha;
        return new Response(JSON.stringify({ ref: 'refs/notes/sync-locks' }), { status: 200 });
      }
      return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
    });

    let nowMs = Date.parse('2026-12-16T10:00:00Z');
    const store = new GitHubRefLockStore({
      config: getGitHubSyncRuntimeConfig(DEV_ENV),
      fetchImpl: fetchMock as unknown as typeof fetch,
      now: () => nowMs,
    });

    expect(await store.listLocks()).toEqual([]);

    const acq1 = await store.acquireLocks({ paths: ['a.ts'], owner: 'pedro@dev.com', ttlMinutes: 30, reason: 'WIP' });
    expect(acq1.acquired).toHaveLength(1);
    expect(acq1.conflicts).toHaveLength(0);

    // Second acquire triggers 422 race on PATCH and retries cleanly
    const acq2 = await store.acquireLocks({ paths: ['a.ts', 'b.ts'], owner: 'ana@dev.com', ttlMinutes: 60 });
    expect(acq2.conflicts.map((c) => c.path)).toEqual(['a.ts']);
    expect(acq2.acquired.map((c) => c.path)).toEqual(['b.ts']);

    // Non-owner cannot release without force
    const denied = await store.releaseLocks({ paths: ['a.ts'], actor: 'ana@dev.com', force: false });
    expect(denied.denied).toHaveLength(1);
    expect(denied.released).toHaveLength(0);

    // Force release succeeds
    const forced = await store.releaseLocks({ paths: ['a.ts'], actor: 'ana@dev.com', force: true });
    expect(forced.released).toEqual(['a.ts']);

    // Renew extends b.ts
    nowMs += 30 * 60_000;
    const renewed = await store.renewLocks({ paths: ['b.ts'], owner: 'ana@dev.com', ttlMinutes: 60 });
    expect(renewed.renewed).toHaveLength(1);

    // Advance beyond TTL -> automatically pruned
    nowMs += 120 * 60_000;
    expect(await store.listLocks()).toEqual([]);
  });
});

describe('runValidationChecks', () => {
  const cfg: SyncProjectConfig = {
    validationChecks: [
      { id: 'env', label: 'Check Env', command: process.execPath, args: ['-e', 'console.log("TOK=" + (process.env.GITHUB_TOKEN || "NONE"))'] },
      { id: 'slow', label: 'Slow', command: process.execPath, args: ['-e', 'setTimeout(() => {}, 5000)'], timeoutMs: 200 },
    ],
  };

  it('rejects production (403) and unknown checks (400), strips GITHUB_TOKEN, enforces timeout and concurrency lock', async () => {
    const dir = await makeTempDir();

    await expect(
      runValidationChecks({
        rootDir: dir,
        env: { ...process.env, NODE_ENV: 'production' },
        config: cfg,
        checkIds: ['env'],
        workspaceFingerprint: 'fp1',
      }),
    ).rejects.toBeInstanceOf(SyncHttpError);

    await expect(
      runValidationChecks({
        rootDir: dir,
        env: { ...process.env, NODE_ENV: 'development' },
        config: cfg,
        checkIds: ['rm-rf'],
        workspaceFingerprint: 'fp1',
      }),
    ).rejects.toMatchObject({ status: 400 });

    const [envRes] = await runValidationChecks({
      rootDir: dir,
      env: { ...process.env, NODE_ENV: 'development', GITHUB_TOKEN: 'super-secret' },
      config: cfg,
      checkIds: ['env'],
      workspaceFingerprint: 'fp1',
    });
    expect(envRes.status).toBe('passed');
    expect(envRes.output).not.toContain('super-secret');
    const cleanEnvLines = envRes.output
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(
        (line) =>
          line.length > 0 &&
          !line.includes('ExperimentalWarning') &&
          !line.includes('UNDICI-EHPA') &&
          !line.includes('--trace-warnings'),
      );
    expect(cleanEnvLines).toEqual(['TOK=NONE']);

    // Concurrency lock + timeout
    const p1 = runValidationChecks({
      rootDir: dir,
      env: { ...process.env, NODE_ENV: 'development' },
      config: cfg,
      checkIds: ['slow'],
      workspaceFingerprint: 'fp1',
    });
    await expect(
      runValidationChecks({
        rootDir: dir,
        env: { ...process.env, NODE_ENV: 'development' },
        config: cfg,
        checkIds: ['env'],
        workspaceFingerprint: 'fp1',
      }),
    ).rejects.toMatchObject({ status: 409, code: 'VALIDATION_BUSY' });

    const [slowRes] = await p1;
    expect(slowRes.status).toBe('timeout');
  });

  it('runs asynchronously via start/status/cancel, strips ANSI/secrets, applies check env overrides, and gates production', async () => {
    const dir = await makeTempDir();
    const asyncCfg: SyncProjectConfig = {
      validationChecks: [
        {
          id: 'ansi-env',
          label: 'ANSI & Env',
          command: process.execPath,
          args: [
            '-e',
            'console.log("\\x1b[32mOK\\x1b[0m|" + (process.env.NODE_ENV || "") + "|" + (process.env.GEMINI_API_KEY || "NONE") + "|" + (process.env.NODE_OPTIONS || ""))',
          ],
          maxOldSpaceSizeMb: 2048,
          env: { NODE_ENV: 'production' },
        },
        {
          id: 'hang',
          label: 'Hang',
          command: process.execPath,
          args: ['-e', 'setTimeout(() => {}, 10000)'],
          timeoutMs: 10_000,
        },
      ],
    };

    const devEnv = {
      ...process.env,
      NODE_ENV: 'development',
      GEMINI_API_KEY: 'secret-gemini',
      NODE_OPTIONS: '--max-old-space-size=128 --disable-warning=UNDICI-EHPA',
    };

    expect(() =>
      getValidationRunStatus({ rootDir: dir, env: { NODE_ENV: 'production' } }),
    ).toThrow(SyncHttpError);
    await expect(
      cancelValidationRun({ rootDir: dir, env: { NODE_ENV: 'production' } }),
    ).rejects.toMatchObject({ status: 403 });

    const initial = startValidationRun({
      rootDir: dir,
      env: devEnv,
      config: asyncCfg,
      checkIds: ['ansi-env'],
      computeFingerprint: async () => 'fp-async',
    });
    expect(initial.status).toBe('running');
    expect(initial.results).toHaveLength(0);

    let snapshot = getValidationRunStatus({ rootDir: dir, env: devEnv });
    const deadline = Date.now() + 5000;
    while (snapshot?.status === 'running' && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 25));
      snapshot = getValidationRunStatus({ rootDir: dir, env: devEnv });
    }
    expect(snapshot?.status).toBe('completed');
    expect(snapshot?.results).toHaveLength(1);
    expect(snapshot?.results[0].status).toBe('passed');
    expect(snapshot?.results[0].output.trim()).toBe(
      'OK|production|NONE|--disable-warning=UNDICI-EHPA --max-old-space-size=2048',
    );

    const started = startValidationRun({
      rootDir: dir,
      env: devEnv,
      config: asyncCfg,
      checkIds: ['hang'],
      computeFingerprint: async () => 'fp-async',
    });
    expect(started.status).toBe('running');
    expect(() =>
      startValidationRun({
        rootDir: dir,
        env: devEnv,
        config: asyncCfg,
        checkIds: ['ansi-env'],
        computeFingerprint: async () => 'fp-async',
      }),
    ).toThrow(SyncHttpError);

    const cancelled = await cancelValidationRun({ rootDir: dir, env: devEnv });
    expect(cancelled?.status).toBe('cancelled');
  });
});
