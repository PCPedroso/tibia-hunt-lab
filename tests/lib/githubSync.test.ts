// @vitest-environment node
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  computeGitBlobSha1,
  computeGitHubSyncDiff,
  getGitHubSyncRuntimeConfig,
  GITHUB_SYNC_MAX_FILE_BYTES,
  GitHubSyncHttpError,
  isIgnoredRepoPath,
  isPullProtectedRepoPath,
  isSafeRelativeRepoPath,
  isValidGitBranchName,
  publishGitHubSyncChanges,
  pullGitHubSyncChanges,
  readLocalVersionAnchor,
  scanLocalWorkspace,
} from '@/lib/server/githubSync';
import { readLocalVersionAnchorWithSource } from '@/modules/github-sync/core';

const tempDirs: string[] = [];

async function makeTempRepo(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'thl-gh-sync-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  }
  vi.restoreAllMocks();
});

describe('githubSync core helpers', () => {
  it('computes exact Git blob SHA-1 matching git hash-object', () => {
    expect(computeGitBlobSha1(Buffer.from('hello world\n', 'utf8'))).toBe(
      '3b18e512dba79e4c8300dd08aeb37f8e728b8dad',
    );
  });

  it('rejects unsafe paths and path traversal attempts', async () => {
    const dir = await makeTempRepo();
    expect(isSafeRelativeRepoPath('../secret.txt', dir)).toBe(false);
    expect(isSafeRelativeRepoPath('app/../.env', dir)).toBe(false);
    expect(isSafeRelativeRepoPath('/etc/passwd', dir)).toBe(false);
    expect(isSafeRelativeRepoPath('C:\\windows\\system.ini', dir)).toBe(false);
    expect(isSafeRelativeRepoPath('app\\page.tsx', dir)).toBe(false);
    expect(isSafeRelativeRepoPath('app/\0bad.ts', dir)).toBe(false);
    expect(isSafeRelativeRepoPath('', dir)).toBe(false);

    expect(isSafeRelativeRepoPath('components/GitHubSyncTab.tsx', dir)).toBe(true);
    expect(isSafeRelativeRepoPath('.env.example', dir)).toBe(true);
  });

  it('excludes sensitive, build, and local environment files while allowing .env.example', () => {
    expect(isIgnoredRepoPath('.env')).toBe(true);
    expect(isIgnoredRepoPath('.env.local')).toBe(true);
    expect(isIgnoredRepoPath('.env.production')).toBe(true);
    expect(isIgnoredRepoPath('.env.example')).toBe(false);

    expect(isIgnoredRepoPath('.git/HEAD')).toBe(true);
    expect(isIgnoredRepoPath('.next/server/app.js')).toBe(true);
    expect(isIgnoredRepoPath('.next-dev/cache/foo')).toBe(true);
    expect(isIgnoredRepoPath('node_modules/react/index.js')).toBe(true);
    expect(isIgnoredRepoPath('dist/bundle.js')).toBe(true);
    expect(isIgnoredRepoPath('coverage/index.html')).toBe(true);
    expect(isIgnoredRepoPath('.firebase/hosting.cache')).toBe(true);
    expect(isIgnoredRepoPath('.aistudio/internal.json')).toBe(true);
    expect(isIgnoredRepoPath('public/assets/aistudio/temp.png')).toBe(true);
    expect(isIgnoredRepoPath('.DS_Store')).toBe(true);
    expect(isIgnoredRepoPath('firebase-debug.log')).toBe(true);
    expect(isIgnoredRepoPath('DRAFT_firestore.rules')).toBe(true);
    expect(isIgnoredRepoPath('tsconfig.tsbuildinfo')).toBe(true);
    expect(isIgnoredRepoPath('keys/my-firebase-adminsdk.json')).toBe(true);
    expect(isIgnoredRepoPath('keys/service-account-prod.json')).toBe(true);
    expect(isIgnoredRepoPath('certs/server.pem')).toBe(true);
    expect(isIgnoredRepoPath('certs/private.key')).toBe(true);

    expect(isIgnoredRepoPath('.github-sync-anchor.json')).toBe(true);
    expect(isIgnoredRepoPath('app/page.tsx')).toBe(false);
    expect(isIgnoredRepoPath('firestore.rules')).toBe(false);
    expect(isIgnoredRepoPath('firebase-applet-config.json')).toBe(false);
  });

  it('validates Git branch names strictly', () => {
    expect(isValidGitBranchName('sync/ui-2026-12-16')).toBe(true);
    expect(isValidGitBranchName('main')).toBe(true);

    expect(isValidGitBranchName('')).toBe(false);
    expect(isValidGitBranchName('-bad')).toBe(false);
    expect(isValidGitBranchName('/leading')).toBe(false);
    expect(isValidGitBranchName('trailing/')).toBe(false);
    expect(isValidGitBranchName('a..b')).toBe(false);
    expect(isValidGitBranchName('a@{b}')).toBe(false);
    expect(isValidGitBranchName('branch.lock')).toBe(false);
    expect(isValidGitBranchName('has space')).toBe(false);
  });

  it('parses runtime configuration and enforces production / direct-push guards', () => {
    const devCfg = getGitHubSyncRuntimeConfig({
      NODE_ENV: 'development',
      GITHUB_REPO: 'PCPedroso/tibia-hunt-lab',
      GITHUB_BASE_BRANCH: 'main',
      GITHUB_TOKEN: 'ghp_test',
      GITHUB_SYNC_ALLOW_DIRECT_PUSH: 'false',
    });
    expect(devCfg.availableInThisEnv).toBe(true);
    expect(devCfg.directPushAllowed).toBe(false);
    expect(devCfg.tokenConfigured).toBe(true);
    expect(devCfg.configError).toBeNull();

    const prodBlocked = getGitHubSyncRuntimeConfig({
      NODE_ENV: 'production',
      GITHUB_REPO: 'PCPedroso/tibia-hunt-lab',
      GITHUB_SYNC_ALLOW_DIRECT_PUSH: 'true',
    });
    expect(prodBlocked.availableInThisEnv).toBe(false);
    expect(prodBlocked.directPushAllowed).toBe(false);

    const invalidRepo = getGitHubSyncRuntimeConfig({
      NODE_ENV: 'development',
      GITHUB_REPO: 'invalid-repo',
    });
    expect(invalidRepo.configError).toContain('GITHUB_REPO');
  });
});

describe('scanLocalWorkspace & VERSION.json anchor', () => {
  it('scans allowed files, ignores protected paths, and flags files over 4 MiB', async () => {
    const dir = await makeTempRepo();
    await fs.mkdir(path.join(dir, 'app'), { recursive: true });
    await fs.mkdir(path.join(dir, 'node_modules/pkg'), { recursive: true });
    await fs.mkdir(path.join(dir, '.next-dev'), { recursive: true });

    await fs.writeFile(path.join(dir, 'app/page.tsx'), 'export default function Page() {}');
    await fs.writeFile(path.join(dir, '.env.local'), 'SECRET=123');
    await fs.writeFile(path.join(dir, '.env.example'), 'GITHUB_TOKEN=""');
    await fs.writeFile(path.join(dir, 'node_modules/pkg/index.js'), 'ignored');
    await fs.writeFile(path.join(dir, '.next-dev/tmp.js'), 'ignored');
    await fs.writeFile(
      path.join(dir, 'huge.bin'),
      Buffer.alloc(GITHUB_SYNC_MAX_FILE_BYTES + 10, 0x41),
    );

    await fs.writeFile(path.join(dir, '.github-sync-anchor.json'), '{"commitHash":"x"}');
    const scan = await scanLocalWorkspace(dir);
    expect(Array.from(scan.files.keys()).sort()).toEqual([
      '.env.example',
      'app/page.tsx',
    ]);
    expect(scan.skippedOversized).toEqual([
      { path: 'huge.bin', sizeBytes: GITHUB_SYNC_MAX_FILE_BYTES + 10 },
    ]);
  });

  it('prefers .github-sync-anchor.json over legacy VERSION.json anchor and handles malformed files', async () => {
    const dir = await makeTempRepo();
    expect(await readLocalVersionAnchor(dir)).toBeNull();
    expect(await readLocalVersionAnchorWithSource(dir)).toEqual({
      anchor: null,
      source: 'none',
    });

    await fs.writeFile(
      path.join(dir, 'VERSION.json'),
      JSON.stringify({
        repository: 'PCPedroso/tibia-hunt-lab',
        branch: 'main',
        commitHash: '1111111111111111111111111111111111111111',
        shortHash: '1111111',
        commitDateIso: '2026-12-01T00:00:00Z',
        commitMessage: 'chore: legacy anchor',
      }),
    );

    const legacyParsed = await readLocalVersionAnchor(dir);
    expect(legacyParsed?.shortHash).toBe('1111111');
    expect(legacyParsed?.commitMessage).toBe('chore: legacy anchor');
    const legacyWithSource = await readLocalVersionAnchorWithSource(dir);
    expect(legacyWithSource.source).toBe('legacy');
    expect(legacyWithSource.anchor?.shortHash).toBe('1111111');

    await fs.writeFile(
      path.join(dir, '.github-sync-anchor.json'),
      JSON.stringify({
        repository: 'PCPedroso/tibia-hunt-lab',
        branch: 'main',
        commitHash: '2222222222222222222222222222222222222222',
        shortHash: '2222222',
        commitDateIso: '2026-12-02T00:00:00Z',
        commitMessage: 'chore: decoupled anchor',
      }),
    );

    const decoupledParsed = await readLocalVersionAnchor(dir);
    expect(decoupledParsed?.shortHash).toBe('2222222');
    expect(decoupledParsed?.commitMessage).toBe('chore: decoupled anchor');
    const fileWithSource = await readLocalVersionAnchorWithSource(dir);
    expect(fileWithSource.source).toBe('file');
    expect(fileWithSource.anchor?.shortHash).toBe('2222222');

    await fs.writeFile(path.join(dir, '.github-sync-anchor.json'), '{bad json');
    await fs.writeFile(path.join(dir, 'VERSION.json'), '{bad json');
    expect(await readLocalVersionAnchor(dir)).toBeNull();
    expect(await readLocalVersionAnchorWithSource(dir)).toEqual({
      anchor: null,
      source: 'none',
    });
  });
});

describe('computeGitHubSyncDiff & publishGitHubSyncChanges', () => {
  const BASE_SHA = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
  const TREE_SHA = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
  const NEW_TREE_SHA = 'cccccccccccccccccccccccccccccccccccccccc';
  const NEW_COMMIT_SHA = 'dddddddddddddddddddddddddddddddddddddddd';

  const baseEnv = {
    NODE_ENV: 'development',
    GITHUB_REPO: 'PCPedroso/tibia-hunt-lab',
    GITHUB_BASE_BRANCH: 'main',
    GITHUB_TOKEN: 'ghp_secret_test',
    GITHUB_SYNC_ALLOW_DIRECT_PUSH: 'false',
  };

  function makeDiffFetchMock(remoteTreeItems: Array<{ path: string; sha: string; size: number }>) {
    return vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const target = String(url);
      if (target.includes('/branches/main')) {
        return new Response(
          JSON.stringify({
            commit: {
              sha: BASE_SHA,
              html_url: `https://github.com/PCPedroso/tibia-hunt-lab/commit/${BASE_SHA}`,
              commit: {
                message: 'chore: base commit',
                tree: { sha: TREE_SHA },
                author: { name: 'Pedro', date: '2026-12-10T10:00:00Z' },
              },
            },
          }),
          { status: 200 },
        );
      }
      if (target.includes('/pulls?state=open')) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (target.includes(`/git/trees/${TREE_SHA}`)) {
        return new Response(
          JSON.stringify({
            sha: TREE_SHA,
            truncated: false,
            tree: remoteTreeItems.map((item) => ({
              ...item,
              mode: '100644',
              type: 'blob',
            })),
          }),
          { status: 200 },
        );
      }
      if (target.endsWith('/git/blobs') && init?.method === 'POST') {
        return new Response(JSON.stringify({ sha: 'eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee' }), {
          status: 201,
        });
      }
      if (target.endsWith('/git/trees') && init?.method === 'POST') {
        return new Response(JSON.stringify({ sha: NEW_TREE_SHA }), { status: 201 });
      }
      if (target.endsWith('/git/commits') && init?.method === 'POST') {
        return new Response(JSON.stringify({ sha: NEW_COMMIT_SHA }), { status: 201 });
      }
      if (target.endsWith('/git/refs') && init?.method === 'POST') {
        return new Response(JSON.stringify({ ref: 'refs/heads/sync/ui-test' }), { status: 201 });
      }
      if (target.endsWith('/pulls') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            number: 42,
            html_url: 'https://github.com/PCPedroso/tibia-hunt-lab/pull/42',
          }),
          { status: 201 },
        );
      }
      if (target.includes('/git/refs/heads/main') && init?.method === 'PATCH') {
        return new Response(JSON.stringify({ ref: 'refs/heads/main' }), { status: 200 });
      }
      return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
    });
  }

  it('computes added, modified, deleted, and unchanged entries accurately', async () => {
    const dir = await makeTempRepo();
    const unchangedContent = Buffer.from('same-content\n', 'utf8');
    const modifiedLocal = Buffer.from('new-content\n', 'utf8');
    const addedLocal = Buffer.from('added-content\n', 'utf8');

    await fs.writeFile(path.join(dir, 'same.txt'), unchangedContent);
    await fs.writeFile(path.join(dir, 'mod.txt'), modifiedLocal);
    await fs.writeFile(path.join(dir, 'new.txt'), addedLocal);

    const fetchMock = makeDiffFetchMock([
      { path: 'same.txt', sha: computeGitBlobSha1(unchangedContent), size: unchangedContent.length },
      { path: 'mod.txt', sha: computeGitBlobSha1(Buffer.from('old-content\n')), size: 12 },
      { path: 'removed.txt', sha: '9999999999999999999999999999999999999999', size: 20 },
    ]);

    const diff = await computeGitHubSyncDiff({
      rootDir: dir,
      env: baseEnv,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    expect(diff.added.map((f) => f.path)).toEqual(['new.txt']);
    expect(diff.modified.map((f) => f.path)).toEqual(['mod.txt']);
    expect(diff.deleted.map((f) => f.path)).toEqual(['removed.txt']);
    expect(diff.unchangedCount).toBe(1);
  });

  it('publishes selected files via Nova branch + Pull Request using base64 blobs', async () => {
    const dir = await makeTempRepo();
    await fs.mkdir(path.join(dir, 'components'), { recursive: true });
    await fs.writeFile(path.join(dir, 'components/Foo.tsx'), 'export const Foo = () => null;\n');

    const fetchMock = makeDiffFetchMock([
      { path: 'old.txt', sha: '9999999999999999999999999999999999999999', size: 10 },
    ]);

    const res = await publishGitHubSyncChanges(
      {
        mode: 'pr',
        commitMessage: 'feat(ui): add Foo component',
        prTitle: 'feat(ui): add Foo component',
        prDescription: 'Added Foo',
        branchName: 'sync/ui-test',
        selectedPaths: ['components/Foo.tsx', 'old.txt'],
      },
      {
        actorEmail: 'pclpedroso@gmail.com',
        rootDir: dir,
        env: baseEnv,
        fetchImpl: fetchMock as unknown as typeof fetch,
      },
    );

    expect(res).toMatchObject({
      ok: true,
      mode: 'pr',
      prNumber: 42,
      branchName: 'sync/ui-test',
      counts: { added: 1, modified: 0, deleted: 1 },
    });

    const blobCall = fetchMock.mock.calls.find(([u]) => String(u).endsWith('/git/blobs'));
    expect(blobCall).toBeDefined();
    const blobBody = JSON.parse(String(blobCall?.[1]?.body)) as {
      content: string;
      encoding: string;
    };
    expect(blobBody.encoding).toBe('base64');
    expect(Buffer.from(blobBody.content, 'base64').toString('utf8')).toContain('Foo');
  });

  it('enforces direct push guards, fast-forward SHA check (409), and protected branch error mapping', async () => {
    const dir = await makeTempRepo();
    await fs.writeFile(path.join(dir, 'file.txt'), 'updated\n');
    const fetchMock = makeDiffFetchMock([]);

    // Blocked when GITHUB_SYNC_ALLOW_DIRECT_PUSH != true
    await expect(
      publishGitHubSyncChanges(
        {
          mode: 'direct',
          commitMessage: 'fix(app): direct change',
          selectedPaths: ['file.txt'],
          expectedBaseCommitSha: BASE_SHA,
          confirmDirectPush: true,
        },
        {
          actorEmail: 'pclpedroso@gmail.com',
          rootDir: dir,
          env: baseEnv,
          fetchImpl: fetchMock as unknown as typeof fetch,
        },
      ),
    ).rejects.toMatchObject({ status: 403 });

    const directEnv = { ...baseEnv, GITHUB_SYNC_ALLOW_DIRECT_PUSH: 'true' };

    // 409 when expectedBaseCommitSha does not match current remote HEAD
    await expect(
      publishGitHubSyncChanges(
        {
          mode: 'direct',
          commitMessage: 'fix(app): direct change',
          selectedPaths: ['file.txt'],
          expectedBaseCommitSha: '0000000000000000000000000000000000000000',
          confirmDirectPush: true,
        },
        {
          actorEmail: 'pclpedroso@gmail.com',
          rootDir: dir,
          env: directEnv,
          fetchImpl: fetchMock as unknown as typeof fetch,
        },
      ),
    ).rejects.toMatchObject({ status: 409 });

    // 200 fast-forward PATCH with force: false when SHA matches
    const directRes = await publishGitHubSyncChanges(
      {
        mode: 'direct',
        commitMessage: 'fix(app): direct change',
        selectedPaths: ['file.txt'],
        expectedBaseCommitSha: BASE_SHA,
        confirmDirectPush: true,
      },
      {
        actorEmail: 'pclpedroso@gmail.com',
        rootDir: dir,
        env: directEnv,
        fetchImpl: fetchMock as unknown as typeof fetch,
      },
    );
    expect(directRes.mode).toBe('direct');
    const patchCall = fetchMock.mock.calls.find(
      ([u, i]) => String(u).includes('/git/refs/heads/main') && i?.method === 'PATCH',
    );
    expect(JSON.parse(String(patchCall?.[1]?.body))).toMatchObject({
      sha: NEW_COMMIT_SHA,
      force: false,
    });

    // Protected branch 422 message translation
    const protectedFetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url).includes('/git/refs/heads/main') && init?.method === 'PATCH') {
        return new Response(
          JSON.stringify({ message: 'Changes must be made through a pull request.' }),
          { status: 422 },
        );
      }
      return fetchMock(url, init);
    });

    await expect(
      publishGitHubSyncChanges(
        {
          mode: 'direct',
          commitMessage: 'fix(app): direct change',
          selectedPaths: ['file.txt'],
          expectedBaseCommitSha: BASE_SHA,
          confirmDirectPush: true,
        },
        {
          actorEmail: 'pclpedroso@gmail.com',
          rootDir: dir,
          env: directEnv,
          fetchImpl: protectedFetch as unknown as typeof fetch,
        },
      ),
    ).rejects.toBeInstanceOf(GitHubSyncHttpError);
  });
});

describe('computeGitHubSyncDiff custom branch & pullGitHubSyncChanges', () => {
  const REMOTE_SHA = '1212121212121212121212121212121212121212';
  const TREE_SHA = '3434343434343434343434343434343434343434';

  const devEnv = {
    NODE_ENV: 'development',
    GITHUB_REPO: 'PCPedroso/tibia-hunt-lab',
    GITHUB_BASE_BRANCH: 'main',
    GITHUB_TOKEN: 'ghp_secret_test',
  };

  function makePullFetchMock(
    remoteFiles: Array<{ path: string; content: Buffer }>,
    options: { branch?: string; tamperShaPath?: string } = {},
  ) {
    const branch = options.branch ?? 'main';
    const blobsBySha = new Map<string, { content: Buffer; rawSha: string }>();
    const treeItems = remoteFiles.map((f) => {
      const sha = computeGitBlobSha1(f.content);
      blobsBySha.set(sha, { content: f.content, rawSha: sha });
      return {
        path: f.path,
        sha,
        size: f.content.length,
        mode: '100644' as const,
        type: 'blob' as const,
      };
    });

    return vi.fn(async (url: string | URL | Request) => {
      const target = String(url);
      if (target.includes(`/branches/${encodeURIComponent(branch)}`)) {
        return new Response(
          JSON.stringify({
            commit: {
              sha: REMOTE_SHA,
              html_url: `https://github.com/PCPedroso/tibia-hunt-lab/commit/${REMOTE_SHA}`,
              commit: {
                message: 'feat(analyser): update reader',
                tree: { sha: TREE_SHA },
                author: { name: 'Pedro', date: '2026-12-16T12:00:00Z' },
              },
            },
          }),
          { status: 200 },
        );
      }
      if (target.includes('/pulls?state=open')) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (target.includes(`/git/trees/${TREE_SHA}`)) {
        return new Response(
          JSON.stringify({
            sha: TREE_SHA,
            truncated: false,
            tree: treeItems,
          }),
          { status: 200 },
        );
      }
      const blobMatch = target.match(/\/git\/blobs\/([a-f0-9]{40})$/i);
      if (blobMatch) {
        const entry = blobsBySha.get(blobMatch[1]);
        if (!entry) {
          return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
        }
        const tamperFile = options.tamperShaPath
          ? remoteFiles.find((f) => f.path === options.tamperShaPath)
          : undefined;
        const tampered =
          tamperFile && computeGitBlobSha1(tamperFile.content) === blobMatch[1];
        const payloadBuf = tampered ? Buffer.from('corrupted-data') : entry.content;
        return new Response(
          JSON.stringify({
            sha: entry.rawSha,
            size: payloadBuf.length,
            encoding: 'base64',
            content: payloadBuf.toString('base64'),
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
    });
  }

  it('protects firebase-applet-config and .github-sync-anchor.json from pull overwrites while allowing VERSION.json', () => {
    expect(isPullProtectedRepoPath('firebase-applet-config.json')).toBe(true);
    expect(isPullProtectedRepoPath('firebase_applet_config.xml')).toBe(true);
    expect(isPullProtectedRepoPath('.github-sync-anchor.json')).toBe(true);
    expect(isPullProtectedRepoPath('VERSION.json')).toBe(false);
    expect(isPullProtectedRepoPath('components/GitHubSyncTab.tsx')).toBe(false);
  });

  it('compares against a custom remote branch when branch option is passed', async () => {
    const dir = await makeTempRepo();
    await fs.writeFile(path.join(dir, 'a.txt'), 'local\n');
    const fetchMock = makePullFetchMock(
      [{ path: 'a.txt', content: Buffer.from('remote\n') }],
      { branch: 'feat/analyser-print-import' },
    );

    const diff = await computeGitHubSyncDiff({
      rootDir: dir,
      env: devEnv,
      branch: 'feat/analyser-print-import',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    expect(diff.baseBranch).toBe('feat/analyser-print-import');
    expect(diff.modified.map((f) => f.path)).toEqual(['a.txt']);
  });

  it('downloads new/updated files with SHA-1 check, deletes selected local files, and sets restart/install flags', async () => {
    const dir = await makeTempRepo();
    await fs.writeFile(path.join(dir, 'firebase-applet-config.json'), '{"local":true}\n');
    await fs.writeFile(path.join(dir, 'package.json'), '{"name":"old"}\n');
    await fs.writeFile(path.join(dir, 'obsolete.ts'), 'export const old = 1;\n');

    const newPngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const pkgBytes = Buffer.from('{"name":"tibia-hunt-lab"}\n');
    const rulesBytes = Buffer.from('rules_version = "2";\n');

    const fetchMock = makePullFetchMock([
      { path: 'public/icon.png', content: newPngBytes },
      { path: 'package.json', content: pkgBytes },
      { path: 'firestore.rules', content: rulesBytes },
      { path: 'firebase-applet-config.json', content: Buffer.from('{"remote":true}\n') },
    ]);

    const res = await pullGitHubSyncChanges(
      {
        branch: 'main',
        expectedRemoteCommitSha: REMOTE_SHA,
        confirmPull: true,
        selectedPaths: [
          'public/icon.png',
          'package.json',
          'firestore.rules',
          'obsolete.ts',
        ],
      },
      {
        actorEmail: 'pclpedroso@gmail.com',
        rootDir: dir,
        env: devEnv,
        fetchImpl: fetchMock as unknown as typeof fetch,
      },
    );

    expect(res).toMatchObject({
      ok: true,
      branch: 'main',
      commitSha: REMOTE_SHA,
      shortCommitSha: '1212121',
      counts: { created: 2, updated: 1, deleted: 1 },
      requiresInstall: true,
      requiresRestart: true,
      hasFirebaseRulesChanges: true,
    });

    expect(await fs.readFile(path.join(dir, 'public/icon.png'))).toEqual(newPngBytes);
    expect(await fs.readFile(path.join(dir, 'package.json'))).toEqual(pkgBytes);
    expect(await fs.readFile(path.join(dir, 'firebase-applet-config.json'), 'utf8')).toBe(
      '{"local":true}\n',
    );
    await expect(fs.stat(path.join(dir, 'obsolete.ts'))).rejects.toThrow();
    // Tracks decoupled .github-sync-anchor.json instead of creating VERSION.json
    const updatedAnchor = await readLocalVersionAnchor(dir);
    expect(updatedAnchor?.commitHash).toBe(REMOTE_SHA);
    await expect(fs.stat(path.join(dir, 'VERSION.json'))).rejects.toThrow();
  });

  it('rejects pull in production (403), missing confirm (400), protected file (400), and commit mismatch (409)', async () => {
    const dir = await makeTempRepo();
    await fs.writeFile(path.join(dir, 'app.ts'), 'old\n');
    const fetchMock = makePullFetchMock([
      { path: 'app.ts', content: Buffer.from('new\n') },
    ]);

    await expect(
      pullGitHubSyncChanges(
        {
          expectedRemoteCommitSha: REMOTE_SHA,
          confirmPull: true,
          selectedPaths: ['app.ts'],
        },
        {
          actorEmail: 'pclpedroso@gmail.com',
          rootDir: dir,
          env: { ...devEnv, NODE_ENV: 'production', GITHUB_SYNC_ALLOW_IN_PROD: 'true' },
          fetchImpl: fetchMock as unknown as typeof fetch,
        },
      ),
    ).rejects.toMatchObject({ status: 403 });

    await expect(
      pullGitHubSyncChanges(
        {
          expectedRemoteCommitSha: REMOTE_SHA,
          confirmPull: false,
          selectedPaths: ['app.ts'],
        },
        {
          actorEmail: 'pclpedroso@gmail.com',
          rootDir: dir,
          env: devEnv,
          fetchImpl: fetchMock as unknown as typeof fetch,
        },
      ),
    ).rejects.toMatchObject({ status: 400 });

    await expect(
      pullGitHubSyncChanges(
        {
          expectedRemoteCommitSha: REMOTE_SHA,
          confirmPull: true,
          selectedPaths: ['firebase-applet-config.json'],
        },
        {
          actorEmail: 'pclpedroso@gmail.com',
          rootDir: dir,
          env: devEnv,
          fetchImpl: fetchMock as unknown as typeof fetch,
        },
      ),
    ).rejects.toMatchObject({ status: 400 });

    await expect(
      pullGitHubSyncChanges(
        {
          expectedRemoteCommitSha: '0'.repeat(40),
          confirmPull: true,
          selectedPaths: ['app.ts'],
        },
        {
          actorEmail: 'pclpedroso@gmail.com',
          rootDir: dir,
          env: devEnv,
          fetchImpl: fetchMock as unknown as typeof fetch,
        },
      ),
    ).rejects.toMatchObject({ status: 409 });
  });

  it('aborts without modifying disk on SHA-1 integrity mismatch (502) or symlink escape (400)', async () => {
    const dir = await makeTempRepo();
    await fs.writeFile(path.join(dir, 'safe.ts'), 'original-safe\n');

    const corruptedFetch = makePullFetchMock(
      [{ path: 'safe.ts', content: Buffer.from('remote-updated\n') }],
      { tamperShaPath: 'safe.ts' },
    );

    await expect(
      pullGitHubSyncChanges(
        {
          expectedRemoteCommitSha: REMOTE_SHA,
          confirmPull: true,
          selectedPaths: ['safe.ts'],
        },
        {
          actorEmail: 'pclpedroso@gmail.com',
          rootDir: dir,
          env: devEnv,
          fetchImpl: corruptedFetch as unknown as typeof fetch,
        },
      ),
    ).rejects.toMatchObject({ status: 502 });

    expect(await fs.readFile(path.join(dir, 'safe.ts'), 'utf8')).toBe('original-safe\n');

    // Symlink target check
    const outsideFile = path.join(os.tmpdir(), `outside-${Date.now()}.txt`);
    await fs.writeFile(outsideFile, 'outside\n');
    try {
      await fs.symlink(outsideFile, path.join(dir, 'link.txt'));
      const symlinkFetch = makePullFetchMock([
        { path: 'link.txt', content: Buffer.from('hijack\n') },
      ]);
      await expect(
        pullGitHubSyncChanges(
          {
            expectedRemoteCommitSha: REMOTE_SHA,
            confirmPull: true,
            selectedPaths: ['link.txt'],
          },
          {
            actorEmail: 'pclpedroso@gmail.com',
            rootDir: dir,
            env: devEnv,
            fetchImpl: symlinkFetch as unknown as typeof fetch,
          },
        ),
      ).rejects.toMatchObject({ status: 400 });
      expect(await fs.readFile(outsideFile, 'utf8')).toBe('outside\n');
    } finally {
      await fs.rm(outsideFile, { force: true });
    }
  });
});

describe('formatAuthorHandle & fetchLatestFileCommit', () => {
  it('formats emails before @, prefers login for GitHub noreply addresses, and handles fallbacks', async () => {
    const { formatAuthorHandle, fetchLatestFileCommit } = await import(
      '@/modules/github-sync/core/githubClient'
    );

    expect(
      formatAuthorHandle({ email: 'pclpedroso@gmail.com', login: 'PCPedroso', name: 'Pedro' }),
    ).toBe('pclpedroso');
    expect(
      formatAuthorHandle({
        email: '123456+PCPedroso@users.noreply.github.com',
        login: 'PCPedroso',
        name: 'Pedro',
      }),
    ).toBe('PCPedroso');
    expect(
      formatAuthorHandle({
        email: '123456+devhandle@users.noreply.github.com',
        login: null,
        name: 'Dev',
      }),
    ).toBe('devhandle');
    expect(formatAuthorHandle({ login: '@octocat' })).toBe('octocat');
    expect(formatAuthorHandle({ name: 'Local Author' })).toBe('Local Author');
    expect(formatAuthorHandle({})).toBeNull();

    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify([
          {
            sha: 'abcdef1234567890',
            html_url: 'https://github.com/PCPedroso/tibia-hunt-lab/commit/abcdef1',
            author: { login: 'PCPedroso' },
            commit: {
              message: 'feat(reports): adjust sprite thumbnail\n\ndetails',
              author: {
                name: 'Pedro',
                email: 'pclpedroso@gmail.com',
                date: '2026-12-18T10:00:00Z',
              },
            },
          },
        ]),
        { status: 200 },
      ),
    );

    const author = await fetchLatestFileCommit(
      {
        environment: 'development',
        availableInThisEnv: true,
        directPushAllowed: true,
        repoFullName: 'PCPedroso/tibia-hunt-lab',
        owner: 'PCPedroso',
        repo: 'tibia-hunt-lab',
        baseBranch: 'main',
        token: 'tok',
        tokenConfigured: true,
        configError: null,
      },
      'main',
      'components/AnalyserImageImport.tsx',
      fetchMock as unknown as typeof fetch,
    );

    expect(author).toEqual({
      handle: 'pclpedroso',
      commitSha: 'abcdef1234567890',
      shortSha: 'abcdef1',
      dateIso: '2026-12-18T10:00:00Z',
      message: 'feat(reports): adjust sprite thumbnail',
      htmlUrl: 'https://github.com/PCPedroso/tibia-hunt-lab/commit/abcdef1',
    });
  });
});


