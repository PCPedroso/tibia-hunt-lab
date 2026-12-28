import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { User } from 'firebase/auth';
import { GitHubSyncTab } from '@/components/GitHubSyncTab';
import { ValidationStrip } from '@/modules/github-sync/react/ValidationStrip';
import { GITHUB_SYNC_TOUR_STORAGE_KEY } from '@/modules/github-sync/react/GitHubSyncTour';
import type {
  GitHubSyncDiffResponse,
  GitHubSyncStatusResponse,
} from '@/lib/githubSyncTypes';

function makeUser(): User {
  return {
    uid: 'root-1',
    email: 'pclpedroso@gmail.com',
    emailVerified: true,
    getIdToken: vi.fn().mockResolvedValue('mock-firebase-id-token'),
  } as unknown as User;
}

const HEAD_SHA = '1111111111111111111111111111111111111111';

function makeStatus(
  overrides: Partial<GitHubSyncStatusResponse> = {},
): GitHubSyncStatusResponse {
  return {
    ok: true,
    environment: 'development',
    availableInThisEnv: true,
    directPushAllowed: true,
    repoFullName: 'PCPedroso/tibia-hunt-lab',
    baseBranch: 'main',
    tokenConfigured: true,
    connectionOk: true,
    connectionError: null,
    remoteHead: {
      sha: HEAD_SHA,
      shortSha: '1111111',
      message: 'chore: base commit',
      authorName: 'Pedro',
      dateIso: '2026-12-16T10:00:00Z',
      htmlUrl: `https://github.com/PCPedroso/tibia-hunt-lab/commit/${HEAD_SHA}`,
    },
    localVersion: {
      repository: 'PCPedroso/tibia-hunt-lab',
      branch: 'main',
      commitHash: HEAD_SHA,
      shortHash: '1111111',
      commitDateIso: '2026-12-16T10:00:00Z',
      commitMessage: 'chore: base commit',
      syncedAtIso: '2026-12-16T10:05:00Z',
      syncSource: 'github_pull',
    },
    openPullRequests: [
      {
        number: 12,
        title: 'feat(ui): previous pr',
        state: 'open',
        headRef: 'sync/ui-old',
        baseRef: 'main',
        htmlUrl: 'https://github.com/PCPedroso/tibia-hunt-lab/pull/12',
        authorLogin: 'PCPedroso',
        createdAtIso: '2026-12-15T10:00:00Z',
      },
    ],
    ignoredRulesSummary: ['.env e .env.* (mantendo .env.example)'],
    configError: null,
    backupsCount: 1,
    activeLocksCount: 1,
    locksStatus: 'ok',
    validationChecks: [{ id: 'lint', label: 'ESLint', optional: false }],
    ...overrides,
  };
}

function makeDiff3Way(
  overrides: Partial<GitHubSyncDiffResponse> = {},
): GitHubSyncDiffResponse {
  const added = [
    {
      path: 'components/GitHubSyncTab.tsx',
      status: 'added' as const,
      relation: 'local-only' as const,
      sizeBytes: 2048,
      localSha1: 'a'.repeat(40),
    },
  ];
  const modified = [
    {
      path: 'CHANGELOG.md',
      status: 'modified' as const,
      relation: 'local-only' as const,
      sizeBytes: 1024,
      localSha1: 'b'.repeat(40),
      remoteSha1: 'c'.repeat(40),
    },
    {
      path: 'firestore.rules',
      status: 'modified' as const,
      relation: 'local-only' as const,
      sizeBytes: 512,
      localSha1: 'd'.repeat(40),
      remoteSha1: 'e'.repeat(40),
    },
  ];
  const deleted = [
    {
      path: 'legacy/old.ts',
      status: 'deleted' as const,
      relation: 'local-only' as const,
      sizeBytes: 256,
      remoteSha1: 'f'.repeat(40),
    },
  ];
  return {
    ok: true,
    repoFullName: 'PCPedroso/tibia-hunt-lab',
    baseBranch: 'main',
    baseCommit: {
      sha: HEAD_SHA,
      shortSha: '1111111',
      message: 'chore: base commit',
      authorName: 'Pedro',
      dateIso: '2026-12-16T10:00:00Z',
      htmlUrl: `https://github.com/PCPedroso/tibia-hunt-lab/commit/${HEAD_SHA}`,
    },
    diffMode: '3-way',
    anchorCommitSha: HEAD_SHA,
    added,
    modified,
    deleted,
    entries: [...added, ...modified, ...deleted].sort((a, b) => a.path.localeCompare(b.path)),
    counts3Way: {
      localOnly: 4,
      remoteOnly: 0,
      autoMergeable: 0,
      conflict: 0,
      unknown2Way: 0,
      policySpecial: 0,
    },
    unchangedCount: 40,
    skippedOversized: [{ path: 'public/huge.zip', sizeBytes: 5 * 1024 * 1024 }],
    openPullRequests: [],
    ignoredRules: [],
    workspaceFingerprint: 'fp-123',
    suggestion: {
      commitMessage: 'feat(ui,firebase): update 4 files',
      prTitle: 'feat(ui,firebase): update 4 files',
      prDescription: '### Resumo\n- Atualiza painel admin',
      branchName: 'sync/ui-2026-12-16-1200',
      commitType: 'feat',
      detectedScopes: ['ui', 'firebase'],
      impactedAreas: ['Componentes de UI', 'Firebase & Regras de Segurança'],
      fromChangelog: true,
      hasFirebaseChanges: true,
    },
    ...overrides,
  };
}

describe('GitHubSyncTab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
    window.localStorage.setItem(GITHUB_SYNC_TOUR_STORAGE_KEY, '1');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders status cards, VERSION.json alignment, and retries once on transient 502', async () => {
    let statusCalls = 0;
    const fetchMock = vi.fn(async (url: string) => {
      if (url === '/api/github-sync/status') {
        statusCalls += 1;
        if (statusCalls === 1) {
          return new Response('<html>502 Bad Gateway</html>', { status: 502 });
        }
        return new Response(JSON.stringify(makeStatus()), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<GitHubSyncTab currentUser={makeUser()} />);

    expect(await screen.findByText('PCPedroso/tibia-hunt-lab')).toBeInTheDocument();
    expect(statusCalls).toBe(2);
    expect(screen.getByText('Alinhado')).toBeInTheDocument();
    expect(screen.getByText('#12')).toBeInTheDocument();
    expect(screen.getByText('GITHUB_TOKEN configurado')).toBeInTheDocument();
  });

  it('shows production read-only notice, PAT guide when missing token, and Remoto avançou', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify(
          makeStatus({
            environment: 'production',
            availableInThisEnv: false,
            directPushAllowed: false,
            tokenConfigured: false,
            localVersion: {
              repository: 'PCPedroso/tibia-hunt-lab',
              branch: 'main',
              commitHash: '2222222222222222222222222222222222222222',
              shortHash: '2222222',
              commitDateIso: '2026-12-01T00:00:00Z',
              commitMessage: 'old',
              syncedAtIso: '2026-12-01T00:00:00Z',
              syncSource: 'github_pull',
            },
          }),
        ),
        { status: 200 },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    render(<GitHubSyncTab currentUser={makeUser()} />);

    expect(await screen.findByText('Remoto avançou')).toBeInTheDocument();
    expect(screen.getByText('Modo somente leitura em produção ativo')).toBeInTheDocument();
    expect(
      screen.getByText('Como configurar o Fine-grained Personal Access Token'),
    ).toBeInTheDocument();
  });

  it('compares 3-way diff, filters files, syncs commit/PR title, and publishes a Pull Request with expectedBaseCommitSha', async () => {
    const user = userEvent.setup();
    let capturedPublishBody: Record<string, unknown> | null = null;
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/github-sync/status') {
        return new Response(JSON.stringify(makeStatus()), { status: 200 });
      }
      if (url === '/api/github-sync/diff') {
        return new Response(JSON.stringify(makeDiff3Way()), { status: 200 });
      }
      if (url === '/api/github-sync/publish' && init?.method === 'POST') {
        capturedPublishBody = JSON.parse(String(init.body)) as Record<string, unknown>;
        return new Response(
          JSON.stringify({
            ok: true,
            mode: 'pr',
            prNumber: 99,
            prUrl: 'https://github.com/PCPedroso/tibia-hunt-lab/pull/99',
            branchName: 'sync/ui-2026-12-16-1200',
            commitSha: '9'.repeat(40),
            shortCommitSha: '9999999',
            counts: { added: 1, modified: 2, deleted: 1 },
            anchoredOnBase: true,
            anchorCommitSha: HEAD_SHA,
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<GitHubSyncTab currentUser={makeUser()} />);

    await user.click(await screen.findByRole('button', { name: /Comparar com main/i }));
    expect(await screen.findByText('components/GitHubSyncTab.tsx')).toBeInTheDocument();
    expect(screen.getByText(/public\/huge\.zip/i)).toBeInTheDocument();
    expect(screen.getByText(/CHANGELOG\.md detectado:/i)).toBeInTheDocument();
    expect(screen.getByText(/Regras do Firebase selecionadas:/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText('Filtrar arquivos por caminho'), 'GitHubSyncTab');
    expect(screen.queryByText('legacy/old.ts')).not.toBeInTheDocument();
    await user.clear(screen.getByLabelText('Filtrar arquivos por caminho'));

    await user.click(screen.getByRole('button', { name: 'fix:' }));
    const commitInput = screen.getByLabelText('Mensagem do commit') as HTMLInputElement;
    const prTitleInput = screen.getByLabelText('Título do Pull Request') as HTMLInputElement;
    expect(commitInput.value).toMatch(/^fix: /);
    expect(prTitleInput.value).toBe(commitInput.value);

    await user.click(
      screen.getByRole('button', { name: /Criar Pull Request \(4 arquivo\(s\)\)/i }),
    );
    expect(await screen.findByText('Pull Request #99 criado com sucesso!')).toBeInTheDocument();
    expect(capturedPublishBody).toMatchObject({
      expectedBaseCommitSha: HEAD_SHA,
      baseBranch: 'main',
    });
  });

  it('requires explicit confirmation for direct push and clears stale diff on success', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/github-sync/status') {
        return new Response(JSON.stringify(makeStatus()), { status: 200 });
      }
      if (url === '/api/github-sync/diff') {
        return new Response(JSON.stringify(makeDiff3Way()), { status: 200 });
      }
      if (url === '/api/github-sync/publish' && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            ok: true,
            mode: 'direct',
            branchName: 'main',
            commitSha: '8'.repeat(40),
            shortCommitSha: '8888888',
            commitUrl: 'https://github.com/PCPedroso/tibia-hunt-lab/commit/888',
            counts: { added: 1, modified: 2, deleted: 1 },
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<GitHubSyncTab currentUser={makeUser()} />);

    await user.click(await screen.findByRole('button', { name: /Comparar com main/i }));
    await screen.findByText('components/GitHubSyncTab.tsx');

    await user.click(screen.getByRole('button', { name: /Push direto/i }));
    const submitBtn = screen.getByRole('button', {
      name: /Executar Push Direto/i,
    }) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(true);

    await user.click(screen.getByRole('checkbox', { name: /Confirmo que revisei os/i }));
    expect(submitBtn.disabled).toBe(false);
    await user.click(submitBtn);

    expect(await screen.findByText('Push direto aplicado na branch main!')).toBeInTheDocument();
    expect(screen.queryByText('components/GitHubSyncTab.tsx')).not.toBeInTheDocument();
  });

  it('uses safe 2-way defaults (no destructive pre-selection) and supports custom branch pull with protections', async () => {
    const user = userEvent.setup();
    let capturedPullBody: Record<string, unknown> | null = null;

    const diff2Way: GitHubSyncDiffResponse = makeDiff3Way({
      diffMode: '2-way',
      anchorCommitSha: null,
      anchorWarning: 'Modo 2-way ativo.',
      baseBranch: 'feat/analyser-print-import',
      added: [{ path: 'local-only-draft.ts', status: 'added', sizeBytes: 120, localSha1: 'a'.repeat(40) }],
      modified: [
        { path: 'firebase-applet-config.json', status: 'modified', sizeBytes: 300, localSha1: 'b'.repeat(40), remoteSha1: 'c'.repeat(40) },
        { path: 'package.json', status: 'modified', sizeBytes: 900, localSha1: 'd'.repeat(40), remoteSha1: 'e'.repeat(40) },
      ],
      deleted: [{ path: 'components/NewFeature.tsx', status: 'deleted', sizeBytes: 1500, remoteSha1: 'f'.repeat(40) }],
      entries: undefined,
      counts3Way: undefined,
    });

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/github-sync/status') {
        return new Response(JSON.stringify(makeStatus()), { status: 200 });
      }
      if (url === '/api/github-sync/diff?branch=feat%2Fanalyser-print-import') {
        return new Response(JSON.stringify(diff2Way), { status: 200 });
      }
      if (url === '/api/github-sync/pull' && init?.method === 'POST') {
        capturedPullBody = JSON.parse(String(init.body)) as Record<string, unknown>;
        return new Response(
          JSON.stringify({
            ok: true,
            branch: 'feat/analyser-print-import',
            commitSha: HEAD_SHA,
            shortCommitSha: '1111111',
            counts: { created: 1, updated: 1, deleted: 0 },
            appliedPaths: ['components/NewFeature.tsx', 'package.json'],
            backupId: 'pull-20261216T120000Z-abc123',
            requiresInstall: true,
            requiresRestart: true,
            hasFirebaseRulesChanges: false,
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<GitHubSyncTab currentUser={makeUser()} />);

    const branchInput = await screen.findByLabelText('Branch remota para comparação');
    await user.type(branchInput, 'feat/analyser-print-import');
    await user.click(screen.getByRole('button', { name: /Comparar com feat\/analyser-print-import/i }));
    await screen.findByText('components/NewFeature.tsx');

    const findCb = (part: string) =>
      screen
        .getAllByRole('checkbox')
        .find((cb) => cb.closest('label')?.textContent?.includes(part)) as HTMLInputElement;

    // 2-way Push safe default: deleted file is NOT pre-selected
    expect(findCb('components/NewFeature.tsx').checked).toBe(false);

    // Switch to Pull mode
    await user.click(screen.getByRole('button', { name: /Baixar do GitHub/i }));

    // 2-way Pull safe default: only remote-missing file (NewFeature) is pre-selected; modified & local-only stay unchecked
    expect(findCb('components/NewFeature.tsx').checked).toBe(true);
    expect(findCb('package.json').checked).toBe(false);
    expect(findCb('local-only-draft.ts').checked).toBe(false);
    expect(findCb('firebase-applet-config.json').disabled).toBe(true);
    expect(screen.getByText('Protegido')).toBeInTheDocument();

    // Explicitly select package.json
    await user.click(findCb('package.json'));
    expect(screen.getByText(/Dependências selecionadas:/i)).toBeInTheDocument();

    const pullBtn = screen.getByRole('button', {
      name: /Baixar para o Workspace \(2 arquivo\(s\)\)/i,
    }) as HTMLButtonElement;
    expect(pullBtn.disabled).toBe(true);

    await user.click(screen.getByRole('checkbox', { name: /Confirmo que revisei os 2 arquivo\(s\)/i }));
    expect(pullBtn.disabled).toBe(false);
    await user.click(pullBtn);

    expect(
      await screen.findByText(/Workspace atualizado a partir de feat\/analyser-print-import!/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/Dependências alteradas/i)).toBeInTheDocument();
    expect(screen.getByText(/reinicie o servidor de desenvolvimento/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Desfazer \(restaurar backup\)/i })).toBeInTheDocument();

    expect(capturedPullBody).toEqual({
      branch: 'feat/analyser-print-import',
      selectedPaths: ['components/NewFeature.tsx', 'package.json'],
      expectedRemoteCommitSha: HEAD_SHA,
      confirmPull: true,
    });
  });

  it('opens on-demand diff modal, adopts missing anchor, and loads backups and locks sub-tabs', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/github-sync/status') {
        return new Response(JSON.stringify(makeStatus({ localVersion: null })), { status: 200 });
      }
      if (url === '/api/github-sync/anchor' && init?.method === 'POST') {
        return new Response(
          JSON.stringify({ ok: true, anchor: { commitHash: HEAD_SHA, shortHash: '1111111' } }),
          { status: 200 },
        );
      }
      if (url === '/api/github-sync/diff') {
        return new Response(
          JSON.stringify(
            makeDiff3Way({
              added: [
                {
                  path: 'app/a.ts',
                  status: 'added',
                  relation: 'local-only',
                  sizeBytes: 100,
                  prOverlaps: [
                    { number: 33, title: 'PR', authorLogin: 'ana', headRef: 'feat/a', htmlUrl: 'https://github.com/o/r/pull/33', status: 'added' },
                  ],
                },
              ],
              modified: [],
              deleted: [],
              entries: [
                {
                  path: 'app/a.ts',
                  status: 'added',
                  relation: 'local-only',
                  sizeBytes: 100,
                  prOverlaps: [
                    { number: 33, title: 'PR', authorLogin: 'ana', headRef: 'feat/a', htmlUrl: 'https://github.com/o/r/pull/33', status: 'added' },
                  ],
                },
              ],
            }),
          ),
          { status: 200 },
        );
      }
      if (url.startsWith('/api/github-sync/file-diff?')) {
        return new Response(
          JSON.stringify({
            ok: true,
            path: 'app/a.ts',
            branch: 'main',
            isBinary: false,
            tooLarge: false,
            sizeBytes: 100,
            relation: 'local-only',
            hasBase: false,
            hasLocal: true,
            hasRemote: false,
            policyNotes: [],
            mergeConflicts: 0,
            views: {
              'remote-vs-local': {
                additions: 1,
                deletions: 0,
                truncated: false,
                hunks: [
                  {
                    oldStart: 1,
                    oldCount: 0,
                    newStart: 1,
                    newCount: 1,
                    lines: [{ type: 'add', oldLine: null, newLine: 1, content: 'export const ok = true;' }],
                  },
                ],
              },
              'base-vs-local': null,
              'base-vs-remote': null,
              'merged-vs-local': null,
              'merged-vs-remote': null,
            },
          }),
          { status: 200 },
        );
      }
      if (url === '/api/github-sync/backups') {
        return new Response(
          JSON.stringify({
            ok: true,
            backups: [
              {
                id: 'pull-20261216T120000Z-abc',
                createdAtIso: '2026-12-16T12:00:00Z',
                actorEmail: 'pclpedroso@gmail.com',
                branch: 'main',
                targetCommitSha: HEAD_SHA,
                shortCommitSha: '1111111',
                reason: 'pull',
                counts: { overwritten: 1, created: 0, deleted: 0 },
                totalBytes: 512,
                anchorCommitBefore: null,
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url === '/api/github-sync/locks') {
        return new Response(
          JSON.stringify({
            ok: true,
            status: 'ok',
            locks: [
              {
                path: 'app/a.ts',
                owner: 'ana@dev.com',
                reason: 'Ajuste CSS',
                createdAtIso: '2026-12-16T10:00:00Z',
                expiresAtIso: '2099-12-16T12:00:00Z',
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<GitHubSyncTab currentUser={makeUser()} />);

    // Adopt missing anchor
    await user.click(await screen.findByRole('button', { name: /Adotar âncora atual/i }));
    await user.click(screen.getByRole('button', { name: /Confirmar âncora/i }));

    // Compare & inspect diff + PR overlap
    await user.click(screen.getByRole('button', { name: /Comparar com main/i }));
    expect(await screen.findByText('PR #33')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Ver diff de app\/a\.ts/i }));
    expect(await screen.findByText('export const ok = true;')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Fechar visualização de diff/i }));

    // Backups tab
    await user.click(screen.getByRole('tab', { name: /Backups/i }));
    expect(await screen.findByText('pull-20261216T120000Z-abc')).toBeInTheDocument();

    // Locks tab
    await user.click(screen.getByRole('tab', { name: /Reservas/i }));
    expect(await screen.findByText('ana@dev.com')).toBeInTheDocument();
    expect(screen.getByText('Ajuste CSS')).toBeInTheDocument();
  });

  it('runs validations asynchronously with polling, recovers from transient 502, auto-expands failures, and supports cancel', async () => {
    const user = userEvent.setup();
    let getCount = 0;
    let mode: 'run1' | 'run2' | 'run2-cancelled' = 'run1';

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url !== '/api/github-sync/validate') {
        return new Response('{}', { status: 404 });
      }
      const method = init?.method ?? 'GET';
      if (method === 'GET') {
        getCount += 1;
        if (getCount === 1) {
          return new Response(JSON.stringify({ ok: true, run: null }), { status: 200 });
        }
        if (mode === 'run1') {
          if (getCount === 2) {
            return new Response('<html>502 Bad Gateway</html>', { status: 502 });
          }
          return new Response(
            JSON.stringify({
              ok: true,
              run: {
                runId: 'run-1',
                status: 'completed',
                startedAtIso: '2026-12-17T10:00:00Z',
                finishedAtIso: '2026-12-17T10:00:05Z',
                workspaceFingerprint: 'fp-1',
                checkIds: ['lint', 'typecheck'],
                currentCheckId: null,
                results: [
                  {
                    id: 'lint',
                    label: 'ESLint',
                    status: 'passed',
                    exitCode: 0,
                    durationMs: 1200,
                    output: '',
                    truncated: false,
                    ranAtIso: '2026-12-17T10:00:02Z',
                    workspaceFingerprint: 'fp-1',
                  },
                  {
                    id: 'typecheck',
                    label: 'TypeScript',
                    status: 'failed',
                    exitCode: 2,
                    durationMs: 3100,
                    output: 'app/foo.ts(4,1): error TS2322: Type string is not assignable',
                    truncated: false,
                    ranAtIso: '2026-12-17T10:00:05Z',
                    workspaceFingerprint: 'fp-1',
                  },
                ],
              },
            }),
            { status: 200 },
          );
        }
        if (mode === 'run2-cancelled') {
          return new Response(
            JSON.stringify({
              ok: true,
              run: {
                runId: 'run-2',
                status: 'cancelled',
                startedAtIso: '2026-12-17T10:01:00Z',
                finishedAtIso: '2026-12-17T10:01:02Z',
                workspaceFingerprint: 'fp-1',
                checkIds: ['build'],
                currentCheckId: null,
                results: [
                  {
                    id: 'build',
                    label: 'Build Next.js',
                    status: 'cancelled',
                    exitCode: null,
                    durationMs: 2000,
                    output: 'Execução cancelada pelo usuário.',
                    truncated: false,
                    ranAtIso: '2026-12-17T10:01:02Z',
                    workspaceFingerprint: 'fp-1',
                  },
                ],
              },
            }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({
            ok: true,
            run: {
              runId: 'run-2',
              status: 'running',
              startedAtIso: '2026-12-17T10:01:00Z',
              finishedAtIso: null,
              workspaceFingerprint: 'fp-1',
              checkIds: ['build'],
              currentCheckId: 'build',
              results: [],
            },
          }),
          { status: 200 },
        );
      }

      if (method === 'POST') {
        const body = JSON.parse(String(init?.body)) as { checkIds: string[] };
        if (body.checkIds.includes('build')) {
          mode = 'run2';
          return new Response(
            JSON.stringify({
              ok: true,
              run: {
                runId: 'run-2',
                status: 'running',
                startedAtIso: '2026-12-17T10:01:00Z',
                finishedAtIso: null,
                workspaceFingerprint: null,
                checkIds: ['build'],
                currentCheckId: 'build',
                results: [],
              },
            }),
            { status: 202 },
          );
        }
        return new Response(
          JSON.stringify({
            ok: true,
            run: {
              runId: 'run-1',
              status: 'running',
              startedAtIso: '2026-12-17T10:00:00Z',
              finishedAtIso: null,
              workspaceFingerprint: null,
              checkIds: ['lint', 'typecheck'],
              currentCheckId: 'lint',
              results: [],
            },
          }),
          { status: 202 },
        );
      }

      if (method === 'DELETE') {
        mode = 'run2-cancelled';
        return new Response(
          JSON.stringify({
            ok: true,
            run: {
              runId: 'run-2',
              status: 'cancelled',
              startedAtIso: '2026-12-17T10:01:00Z',
              finishedAtIso: '2026-12-17T10:01:02Z',
              workspaceFingerprint: 'fp-1',
              checkIds: ['build'],
              currentCheckId: null,
              results: [
                {
                  id: 'build',
                  label: 'Build Next.js',
                  status: 'cancelled',
                  exitCode: null,
                  durationMs: 2000,
                  output: 'Execução cancelada pelo usuário.',
                  truncated: false,
                  ranAtIso: '2026-12-17T10:01:02Z',
                  workspaceFingerprint: 'fp-1',
                },
              ],
            },
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const onResultsUpdate = vi.fn();
    render(
      <ValidationStrip
        checks={[
          { id: 'lint', label: 'ESLint', description: 'Regras de lint', optional: false },
          { id: 'typecheck', label: 'TypeScript', description: 'tsc --noEmit', optional: false },
          { id: 'build', label: 'Build Next.js', description: 'Compilação completa', optional: true },
        ]}
        workspaceFingerprint="fp-1"
        requireBeforePublish={false}
        apiBaseUrl="/api/github-sync"
        getAuthHeaders={async () => ({ Authorization: 'Bearer tok' })}
        resultsById={{}}
        onResultsUpdate={onResultsUpdate}
        pollIntervalMs={15}
      />,
    );

    expect(screen.getByText('Build Next.js')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Executar rápidas/i }));

    expect(
      await screen.findByText(/app\/foo\.ts\(4,1\): error TS2322/i, {}, { timeout: 3000 }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Aprovado/)).toBeInTheDocument();
    expect(screen.getByText(/Falhou \(código 2\)/)).toBeInTheDocument();
    expect(onResultsUpdate).toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Rodar Build Next.js' }));
    await user.click(await screen.findByRole('button', { name: /Cancelar/i }));
    expect(await screen.findByText(/Cancelado/)).toBeInTheDocument();
  });

  it('persists sync direction, separates preserved env & CRLF entries, shows merged-PR banner, and revalidates diff after pull', async () => {
    const user = userEvent.setup();
    let pulled = false;

    const initialDiff = makeDiff3Way({
      added: [],
      deleted: [],
      modified: [
        {
          path: 'app/remote-feature.ts',
          status: 'modified',
          relation: 'remote-only',
          sizeBytes: 400,
          localSha1: '1'.repeat(40),
          remoteSha1: '2'.repeat(40),
          remoteAuthor: {
            handle: 'pclpedroso',
            shortSha: 'abcdef1',
            message: 'feat: remote update',
          },
        },
        {
          path: 'app/eol-only.ts',
          status: 'modified',
          relation: 'local-only',
          eolOnlyDiff: true,
          sizeBytes: 180,
          localSha1: '3'.repeat(40),
          remoteSha1: '4'.repeat(40),
        },
        {
          path: 'app/my-local-edit.ts',
          status: 'modified',
          relation: 'local-only',
          sizeBytes: 220,
          localSha1: '5'.repeat(40),
          remoteSha1: '6'.repeat(40),
        },
        {
          path: 'firebase-applet-config.json',
          status: 'modified',
          relation: 'local-only',
          sizeBytes: 310,
          localSha1: '7'.repeat(40),
          remoteSha1: '8'.repeat(40),
          policy: {
            id: 'protect-local-firebase-config',
            action: 'protect-pull',
            label: 'Config local preservada',
            envOnlyDiff: true,
          },
        },
      ],
      entries: undefined,
    });
    initialDiff.entries = [...initialDiff.modified].sort((a, b) => a.path.localeCompare(b.path));

    const postPullDiff = makeDiff3Way({
      added: [],
      deleted: [],
      modified: [
        {
          path: 'app/my-local-edit.ts',
          status: 'modified',
          relation: 'local-only',
          sizeBytes: 220,
          localSha1: '5'.repeat(40),
          remoteSha1: '6'.repeat(40),
        },
        {
          path: 'firebase-applet-config.json',
          status: 'modified',
          relation: 'local-only',
          sizeBytes: 310,
          localSha1: '7'.repeat(40),
          remoteSha1: '8'.repeat(40),
          policy: {
            id: 'protect-local-firebase-config',
            action: 'protect-pull',
            label: 'Config local preservada',
            envOnlyDiff: true,
          },
        },
      ],
      entries: undefined,
    });
    postPullDiff.entries = [...postPullDiff.modified];

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/github-sync/status') {
        return new Response(
          JSON.stringify(
            makeStatus({
              lastPrStatus: {
                number: 42,
                branchName: 'sync/prev',
                url: 'https://github.com/PCPedroso/tibia-hunt-lab/pull/42',
                state: 'merged',
                mergedAtIso: '2026-12-16T09:00:00Z',
                mergeCommitSha: HEAD_SHA,
              },
            }),
          ),
          { status: 200 },
        );
      }
      if (url === '/api/github-sync/diff') {
        return new Response(
          JSON.stringify(pulled ? postPullDiff : initialDiff),
          { status: 200 },
        );
      }
      if (url === '/api/github-sync/pull' && init?.method === 'POST') {
        pulled = true;
        return new Response(
          JSON.stringify({
            ok: true,
            branch: 'main',
            commitSha: HEAD_SHA,
            shortCommitSha: '1111111',
            counts: { created: 0, updated: 1, deleted: 0 },
            appliedPaths: ['app/remote-feature.ts'],
            backupId: 'pull-20261217T090000Z-xyz',
            requiresInstall: false,
            requiresRestart: true,
            hasFirebaseRulesChanges: false,
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const { unmount } = render(<GitHubSyncTab currentUser={makeUser()} />);

    expect(
      await screen.findByText(/Pull Request #42 foi mergeado em main/i),
    ).toBeInTheDocument();

    // Clicking "Verificar alinhamento" switches to Pull and runs diff preserving pull direction
    await user.click(screen.getByRole('button', { name: /Verificar alinhamento/i }));
    await screen.findByText('app/remote-feature.ts');

    const findCb = (part: string) =>
      screen
        .getAllByRole('checkbox')
        .find((cb) => cb.closest('label')?.textContent?.includes(part)) as HTMLInputElement;

    // Preserved env file isolated into its own section, actionable counter excludes it (1/3 selecionados)
    expect(screen.getByText('Arquivos de ambiente preservados (1)')).toBeInTheDocument();
    expect(screen.getByText('Somente EOL (CRLF/LF)')).toBeInTheDocument();
    expect(screen.getByText('@pclpedroso')).toBeInTheDocument();
    expect(findCb('app/eol-only.ts').checked).toBe(false);
    expect(findCb('app/remote-feature.ts').checked).toBe(true);
    expect(findCb('firebase-applet-config.json').disabled).toBe(true);
    expect(screen.getByText(/Container de desenvolvimento \(HMR desativado\)/i)).toBeInTheDocument();

    // Re-running Comparar retains 'pull' direction
    await user.click(screen.getByRole('button', { name: /Comparar com main/i }));
    await screen.findByText('app/remote-feature.ts');
    expect(screen.getByText(/Resumo do pull \(main\)/i)).toBeInTheDocument();

    // Execute Pull and check post-Pull automatic diff revalidation + Ctrl+Shift+R + export buttons
    await user.click(
      screen.getByRole('checkbox', { name: /Confirmo que revisei os 1 arquivo\(s\)/i }),
    );
    await user.click(
      screen.getByRole('button', { name: /Baixar para o Workspace \(1 arquivo\(s\)\)/i }),
    );

    expect(
      await screen.findByText(/Workspace atualizado a partir de main!/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/alteração\(ões\) remota\(s\) pendente\(s\) para baixar/i)).toBeInTheDocument();
    expect(
      screen.getByText(/reinicie o servidor de desenvolvimento e faça um hard reload/i),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Baixar resumo \(\.json\)/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Copiar caminhos/i })).toBeInTheDocument();
    expect(screen.queryByText('app/remote-feature.ts')).not.toBeInTheDocument();
    expect(screen.getByText('app/my-local-edit.ts')).toBeInTheDocument();

    // Direction persists across remount in sessionStorage
    unmount();
    render(<GitHubSyncTab currentUser={makeUser()} />);
    await user.click(await screen.findByRole('button', { name: /Comparar com main/i }));
    expect(await screen.findByText(/Resumo do pull \(main\)/i)).toBeInTheDocument();
  });

  it('auto-opens guided tour on first visit, persists completion, and expands to 7 steps after compare', async () => {
    window.localStorage.removeItem(GITHUB_SYNC_TOUR_STORAGE_KEY);
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (url: string) => {
      if (url === '/api/github-sync/status') {
        return new Response(JSON.stringify(makeStatus()), { status: 200 });
      }
      if (url === '/api/github-sync/diff') {
        return new Response(JSON.stringify(makeDiff3Way()), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<GitHubSyncTab currentUser={makeUser()} />);

    // First visit auto-opens with the 3 core steps once status loads
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('1 / 3')).toBeInTheDocument();
    expect(screen.getByText('Branch remota e controles principais')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Próximo' }));
    expect(screen.getByText('2 / 3')).toBeInTheDocument();
    expect(screen.getByText('Resumo de conexão e alinhamento')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Próximo' }));
    expect(screen.getByText('3 / 3')).toBeInTheDocument();
    expect(screen.getByText('Seções: Comparar, Backups e Reservas')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Concluir' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(window.localStorage.getItem(GITHUB_SYNC_TOUR_STORAGE_KEY)).toBe('1');

    // Run Compare to unlock the 4 diff-specific steps (7 total)
    await user.click(screen.getByRole('button', { name: /Comparar com main/i }));
    await screen.findByText('components/GitHubSyncTab.tsx');

    // Clicking "Guia da tela" replays the full 7-step tour
    await user.click(screen.getByRole('button', { name: 'Guia da tela' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('1 / 7')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Próximo' }));
    await user.click(screen.getByRole('button', { name: 'Próximo' }));
    await user.click(screen.getByRole('button', { name: 'Próximo' }));
    expect(screen.getByText('4 / 7')).toBeInTheDocument();
    expect(screen.getByText('Direção: Enviar ou Baixar')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Próximo' }));
    expect(screen.getByText('5 / 7')).toBeInTheDocument();
    expect(screen.getByText('Filtros, busca e seleção rápida')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Próximo' }));
    expect(screen.getByText('6 / 7')).toBeInTheDocument();
    expect(screen.getByText('Lista de arquivos e ações por linha')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Próximo' }));
    expect(screen.getByText('7 / 7')).toBeInTheDocument();
    expect(screen.getByText('Painel de confirmação e envio')).toBeInTheDocument();

    // Skipping via footer button closes cleanly
    await user.click(screen.getAllByRole('button', { name: 'Pular guia' })[0]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('auto-aligns local anchor when remote advanced and diff confirms zero actionable divergences', async () => {
    const user = userEvent.setup();
    const OLD_SHA = '0000000000000000000000000000000000000000';
    let capturedAnchorBody: unknown = null;

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/github-sync/status') {
        return new Response(
          JSON.stringify(
            makeStatus({
              localVersion: {
                repository: 'PCPedroso/tibia-hunt-lab',
                branch: 'main',
                commitHash: OLD_SHA,
                shortHash: '0000000',
                commitDateIso: '2026-12-15T10:00:00Z',
                commitMessage: 'chore: older anchor',
                syncedAtIso: '2026-12-15T10:05:00Z',
                syncSource: 'github_pull',
              },
              lastPrStatus: {
                number: 6,
                branchName: 'sync/fix-2026-12-19',
                url: 'https://github.com/PCPedroso/tibia-hunt-lab/pull/6',
                state: 'merged',
              },
            }),
          ),
          { status: 200 },
        );
      }
      if (url === '/api/github-sync/diff') {
        return new Response(
          JSON.stringify(
            makeDiff3Way({
              added: [],
              modified: [],
              deleted: [],
              entries: [],
              unchangedCount: 546,
              skippedOversized: [],
            }),
          ),
          { status: 200 },
        );
      }
      if (url === '/api/github-sync/anchor' && init?.method === 'POST') {
        capturedAnchorBody = JSON.parse(String(init.body ?? '{}'));
        return new Response(
          JSON.stringify({
            ok: true,
            anchor: {
              repository: 'PCPedroso/tibia-hunt-lab',
              branch: 'main',
              commitHash: HEAD_SHA,
              shortHash: '1111111',
              commitDateIso: '2026-12-16T10:00:00Z',
              commitMessage: 'chore: base commit',
              syncedAtIso: '2026-12-19T05:00:00Z',
              syncSource: 'github_anchor_adopt:pclpedroso@gmail.com',
            },
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<GitHubSyncTab currentUser={makeUser()} />);
    expect(await screen.findByText('Remoto avançou')).toBeInTheDocument();
    expect(screen.getByText(/Pull Request #6 foi mergeado/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Comparar com main/i }));

    expect(
      await screen.findByText(/Workspace totalmente alinhado com main/i),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(/Âncora local atualizada automaticamente para/i),
    ).toBeInTheDocument();
    expect(await screen.findByText('Alinhado')).toBeInTheDocument();
    expect(screen.queryByText('Remoto avançou')).not.toBeInTheDocument();
    expect(screen.queryByText(/Pull Request #6 foi mergeado/i)).not.toBeInTheDocument();
    expect(capturedAnchorBody).toEqual({
      branch: 'main',
      expectedRemoteCommitSha: HEAD_SHA,
      confirmAdopt: true,
    });
  });

  it('does not auto-align local anchor when oversized files were skipped in diff', async () => {
    const user = userEvent.setup();
    const OLD_SHA = '0000000000000000000000000000000000000000';
    let anchorCalled = false;

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/github-sync/status') {
        return new Response(
          JSON.stringify(
            makeStatus({
              localVersion: {
                repository: 'PCPedroso/tibia-hunt-lab',
                branch: 'main',
                commitHash: OLD_SHA,
                shortHash: '0000000',
                commitDateIso: '2026-12-15T10:00:00Z',
                commitMessage: 'chore: older anchor',
                syncedAtIso: '2026-12-15T10:05:00Z',
                syncSource: 'github_pull',
              },
            }),
          ),
          { status: 200 },
        );
      }
      if (url === '/api/github-sync/diff') {
        return new Response(
          JSON.stringify(
            makeDiff3Way({
              added: [],
              modified: [],
              deleted: [],
              entries: [],
              unchangedCount: 545,
              skippedOversized: [{ path: 'public/big.bin', sizeBytes: 5_000_000 }],
            }),
          ),
          { status: 200 },
        );
      }
      if (url === '/api/github-sync/anchor' && init?.method === 'POST') {
        anchorCalled = true;
        return new Response('{}', { status: 200 });
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<GitHubSyncTab currentUser={makeUser()} />);
    expect(await screen.findByText('Remoto avançou')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Comparar com main/i }));
    expect(
      await screen.findByText(/Workspace totalmente alinhado com main/i),
    ).toBeInTheDocument();
    expect(anchorCalled).toBe(false);
    expect(screen.getByText('Remoto avançou')).toBeInTheDocument();
  });

  it('auto-aligns local anchor and clears mixedBaseWarning when diff confirms zero actionable divergences', async () => {
    const user = userEvent.setup();
    const OLD_SHA = '0000000000000000000000000000000000000000';
    let capturedAnchorBody: unknown = null;

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/github-sync/status') {
        return new Response(
          JSON.stringify(
            makeStatus({
              localVersion: {
                repository: 'PCPedroso/tibia-hunt-lab',
                branch: 'main',
                commitHash: OLD_SHA,
                shortHash: '0000000',
                commitDateIso: '2026-12-15T10:00:00Z',
                commitMessage: 'chore: older anchor',
                syncedAtIso: '2026-12-15T10:05:00Z',
                syncSource: 'github_pull',
                fileBaseShas: {
                  'tests/components/AnalyserImageImport.test.tsx':
                    '23bb44197c39ea4d5758808aa960237d07e8693b',
                },
              },
              lastPrStatus: {
                number: 10,
                branchName: 'sync/ui-2026-12-19-1506',
                url: 'https://github.com/PCPedroso/tibia-hunt-lab/pull/10',
                state: 'merged',
              },
            }),
          ),
          { status: 200 },
        );
      }
      if (url === '/api/github-sync/diff') {
        return new Response(
          JSON.stringify(
            makeDiff3Way({
              added: [],
              modified: [],
              deleted: [],
              entries: [],
              unchangedCount: 546,
              skippedOversized: [],
              mixedBaseWarning:
                'Base mista ativa: 1 arquivo(s) foram atualizados em pulls parciais e usam base individual até a próxima sincronização completa.',
            }),
          ),
          { status: 200 },
        );
      }
      if (url === '/api/github-sync/anchor' && init?.method === 'POST') {
        capturedAnchorBody = JSON.parse(String(init.body ?? '{}'));
        return new Response(
          JSON.stringify({
            ok: true,
            anchor: {
              repository: 'PCPedroso/tibia-hunt-lab',
              branch: 'main',
              commitHash: HEAD_SHA,
              shortHash: '1111111',
              commitDateIso: '2026-12-16T10:00:00Z',
              commitMessage: 'Merge pull request #10',
              syncedAtIso: '2026-12-19T15:20:00Z',
              syncSource: 'github_anchor_adopt:pclpedroso@gmail.com',
            },
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<GitHubSyncTab currentUser={makeUser()} />);
    expect(await screen.findByText('Remoto avançou')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Comparar com main/i }));

    expect(
      await screen.findByText(/Workspace totalmente alinhado com main/i),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(/Âncora local atualizada automaticamente para/i),
    ).toBeInTheDocument();
    expect(await screen.findByText('Alinhado')).toBeInTheDocument();
    expect(screen.queryByText('Remoto avançou')).not.toBeInTheDocument();
    expect(screen.queryByText(/Base mista ativa/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Pull Request #10 foi mergeado/i)).not.toBeInTheDocument();
    expect(capturedAnchorBody).toEqual({
      branch: 'main',
      expectedRemoteCommitSha: HEAD_SHA,
      confirmAdopt: true,
    });
  });

  it('warns when a pulled file is reverted on disk after pull and notes partial-pull anchor state', async () => {
    const user = userEvent.setup();
    const EXPECTED_SHA = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
    const REVERTED_SHA = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
    let diffCalls = 0;

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/github-sync/status') {
        return new Response(JSON.stringify(makeStatus()), { status: 200 });
      }
      if (url === '/api/github-sync/diff') {
        diffCalls += 1;
        if (diffCalls === 1) {
          return new Response(
            JSON.stringify(
              makeDiff3Way({
                added: [],
                modified: [
                  {
                    path: 'components/Example.tsx',
                    status: 'modified',
                    sizeBytes: 120,
                    relation: 'remote-only',
                    localOp: 'unchanged',
                    remoteOp: 'modified',
                    localSha1: REVERTED_SHA,
                    remoteSha1: EXPECTED_SHA,
                    baseSha1: REVERTED_SHA,
                  },
                ],
                deleted: [],
                entries: [
                  {
                    path: 'components/Example.tsx',
                    status: 'modified',
                    sizeBytes: 120,
                    relation: 'remote-only',
                    localOp: 'unchanged',
                    remoteOp: 'modified',
                    localSha1: REVERTED_SHA,
                    remoteSha1: EXPECTED_SHA,
                    baseSha1: REVERTED_SHA,
                  },
                ],
                counts3Way: {
                  localOnly: 0,
                  remoteOnly: 1,
                  autoMergeable: 0,
                  conflict: 0,
                  unknown2Way: 0,
                  policySpecial: 0,
                },
              }),
            ),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify(
            makeDiff3Way({
              added: [],
              modified: [
                {
                  path: 'components/Example.tsx',
                  status: 'modified',
                  sizeBytes: 120,
                  relation: 'remote-only',
                  localOp: 'unchanged',
                  remoteOp: 'modified',
                  localSha1: REVERTED_SHA,
                  remoteSha1: EXPECTED_SHA,
                  baseSha1: REVERTED_SHA,
                },
              ],
              deleted: [],
              entries: [
                {
                  path: 'components/Example.tsx',
                  status: 'modified',
                  sizeBytes: 120,
                  relation: 'remote-only',
                  localOp: 'unchanged',
                  remoteOp: 'modified',
                  localSha1: REVERTED_SHA,
                  remoteSha1: EXPECTED_SHA,
                  baseSha1: REVERTED_SHA,
                },
              ],
              counts3Way: {
                localOnly: 0,
                remoteOnly: 1,
                autoMergeable: 0,
                conflict: 0,
                unknown2Way: 0,
                policySpecial: 0,
              },
            }),
          ),
          { status: 200 },
        );
      }
      if (url === '/api/github-sync/pull' && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            ok: true,
            branch: 'main',
            commitSha: HEAD_SHA,
            shortCommitSha: '1111111',
            counts: { created: 0, updated: 1, deleted: 0, merged: 0, skipped: 0 },
            appliedPaths: ['components/Example.tsx'],
            mergedPaths: [],
            skippedConflicts: [],
            backupId: 'bkp-1',
            requiresInstall: false,
            requiresRestart: true,
            hasFirebaseRulesChanges: false,
            anchorState: 'partial',
            integrityCheck: {
              checkedAtIso: '2026-12-19T22:00:00Z',
              expectedCount: 1,
              verifiedCount: 1,
              revertedPaths: [],
              expectedShaByPath: { 'components/Example.tsx': EXPECTED_SHA },
            },
          }),
          { status: 200 },
        );
      }
      if (url === '/api/github-sync/promote') {
        return new Response(
          JSON.stringify({
            ok: true,
            availableInThisEnv: true,
            tokenConfigured: true,
            repoFullName: 'PCPedroso/tibia-hunt-lab',
            sourceBranch: 'develop',
            targetBranch: 'main',
            sourceExists: true,
            targetSha: HEAD_SHA,
            sourceSha: HEAD_SHA,
            aheadBy: 0,
            behindBy: 0,
            changedFilesCount: 0,
            commits: [],
            openPr: null,
            configError: null,
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<GitHubSyncTab currentUser={makeUser()} />);
    await user.click(await screen.findByRole('button', { name: /Comparar com main/i }));
    await user.click(await screen.findByRole('button', { name: /Baixar do GitHub/i }));
    await user.click(
      await screen.findByLabelText(/Confirmo que revisei os 1 arquivo\(s\) selecionados/i),
    );
    await user.click(
      screen.getByRole('button', { name: /Baixar para o Workspace \(1 arquivo\(s\)\)/i }),
    );

    expect(
      await screen.findByText(/Reversão detectada após o pull \(1 arquivo\(s\)\)/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/Âncora parcial ativa/i)).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('components/Example.tsx');
  });

  it('shows policy direction scopes, contextual policy guide, pull local-only warning, and Diff/Reservar button labels', async () => {
    const user = userEvent.setup();
    window.localStorage.setItem('gs:tour-seen:v1', '1');
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/github-sync/status') {
        return new Response(JSON.stringify(makeStatus()), { status: 200 });
      }
      if (url.startsWith('/api/github-sync/diff')) {
        const policyEntries = [
          {
            path: 'next.config.ts',
            status: 'modified' as const,
            relation: 'local-only' as const,
            sizeBytes: 980,
            policy: {
              id: 'manual-review-config',
              action: 'manual-review' as const,
              label: 'Revisão manual',
              reason: 'Arquivo sensível de segurança ou infraestrutura — revise o diff antes de enviar.',
            },
          },
          {
            path: 'package.json',
            status: 'modified' as const,
            relation: 'local-only' as const,
            sizeBytes: 1400,
            policy: {
              id: 'preserve-package-json-env',
              action: 'json-preserve-keys' as const,
              label: 'JSON preservado',
              reason: 'Preserva scripts.dev/start ao baixar e avisa sobre mudanças no envio.',
            },
          },
        ];
        return new Response(
          JSON.stringify(
            makeDiff3Way({
              added: [],
              deleted: [],
              modified: policyEntries,
              entries: policyEntries,
              counts3Way: {
                localOnly: 2,
                remoteOnly: 0,
                autoMergeable: 0,
                conflict: 0,
                unknown2Way: 0,
                policySpecial: 2,
              },
            }),
          ),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<GitHubSyncTab currentUser={makeUser()} />);
    await user.click(await screen.findByRole('button', { name: /Comparar com main/i }));

    // Open Políticas filter in Push mode
    await user.click(await screen.findByRole('button', { name: /Políticas 2/i }));
    expect(screen.getByText(/Políticas neste filtro \(Enviar para o GitHub\)/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Arquivo sensível de segurança ou infraestrutura/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Preserva scripts\.dev\/start ao baixar/i),
    ).toBeInTheDocument();
    expect(screen.getAllByText('· Envio')).toHaveLength(2);
    expect(screen.getAllByText('· Baixar + aviso no Envio')).toHaveLength(2);
    expect(
      screen.getByText(/Desmarcado por padrão — revise o diff antes de incluir no Envio\./i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Será enviado \(a preservação de chaves atua ao baixar/i),
    ).toBeInTheDocument();

    // Explicit button labels on rows
    expect(screen.getByRole('button', { name: /Ver diff de next\.config\.ts/i })).toHaveTextContent('Diff');
    expect(screen.getByRole('button', { name: /Reservar next\.config\.ts/i })).toHaveTextContent('Reservar');

    // Switch to Pull mode -> direction change resets filter to all, so re-open Políticas
    await user.click(screen.getByRole('button', { name: /Baixar do GitHub/i }));
    await user.click(await screen.findByRole('button', { name: /Políticas 2/i }));
    expect(screen.getByText(/Políticas neste filtro \(Baixar do GitHub\)/i)).toBeInTheDocument();
    expect(
      screen.getAllByText(/Nada novo no GitHub — deixe desmarcado para manter sua mudança local\./i),
    ).toHaveLength(2);

    const pkgCb = screen
      .getAllByRole('checkbox')
      .find((cb) => cb.closest('label')?.textContent?.includes('package.json')) as HTMLInputElement;
    await user.click(pkgCb);
    expect(
      screen.getByText(
        (_, el) =>
          el?.tagName === 'SPAN' &&
          /1 arquivo\(s\) Só local marcado\(s\) em Baixar — aplicar pode reverter ou remover suas alterações locais\./i.test(
            el.textContent ?? '',
          ),
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Atenção: alterado só localmente — marcar em Baixar pode reverter sua alteração local\./i),
    ).toBeInTheDocument();
  });

  it('labels locally deleted 3-way entries as Ausente aqui (no GitHub) and clarifies restore vs delete actions', async () => {
    const user = userEvent.setup();
    window.localStorage.setItem('gs:tour-seen:v1', '1');
    const missingDocEntry = {
      path: 'docs/import-character-and-skills-sync-plan.md',
      status: 'deleted' as const,
      relation: 'local-only' as const,
      sizeBytes: 21700,
    };
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/github-sync/status') {
        return new Response(JSON.stringify(makeStatus()), { status: 200 });
      }
      if (url.startsWith('/api/github-sync/diff')) {
        return new Response(
          JSON.stringify(
            makeDiff3Way({
              added: [],
              modified: [],
              deleted: [missingDocEntry],
              entries: [missingDocEntry],
              counts3Way: {
                localOnly: 1,
                remoteOnly: 0,
                autoMergeable: 0,
                conflict: 0,
                unknown2Way: 0,
                policySpecial: 0,
              },
            }),
          ),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<GitHubSyncTab currentUser={makeUser()} />);
    await user.click(await screen.findByRole('button', { name: /Comparar com main/i }));

    // Push mode: default selected because relation is local-only -> clear warning that sending deletes it on GitHub
    expect(await screen.findByText('Ausente aqui (no GitHub)')).toBeInTheDocument();
    expect(
      screen.getByText(/Atenção: este arquivo não existe aqui — enviar vai REMOVER o arquivo do GitHub\./i),
    ).toBeInTheDocument();

    // Pull mode: explains it restores the missing file (no scary overwrite banner)
    await user.click(screen.getByRole('button', { name: /Baixar do GitHub/i }));
    expect(
      screen.getByText(/Ausente aqui \(existe no GitHub\) — marque para restaurá-lo ou deixe desmarcado para mantê-lo fora\./i),
    ).toBeInTheDocument();

    const docCb = screen
      .getAllByRole('checkbox')
      .find((cb) => cb.closest('label')?.textContent?.includes('import-character-and-skills-sync-plan.md')) as HTMLInputElement;
    await user.click(docCb);
    expect(
      screen.getByText(/Não existe aqui, mas existe no GitHub — aplicar Baixar vai restaurar este arquivo\./i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        (_, el) =>
          el?.tagName === 'SPAN' &&
          /1 arquivo\(s\) ausente\(s\) aqui marcado\(s\) em Baixar — aplicar vai restaurá-lo\(s\) do GitHub\./i.test(
            el.textContent ?? '',
          ),
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/aplicar pode reverter ou remover suas alterações locais/i),
    ).not.toBeInTheDocument();
  });

  it('offers Alinhar âncora ao merge on merged PR banner only when remote HEAD matches mergeCommitSha', async () => {
    const user = userEvent.setup();
    window.localStorage.setItem('gs:tour-seen:v1', '1');
    const adoptPayloads: unknown[] = [];
    let headMatchesMerge = true;

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/github-sync/status') {
        return new Response(
          JSON.stringify(
            makeStatus({
              lastPrStatus: {
                number: 16,
                branchName: 'sync/chore-2026-12-20-2045',
                url: 'https://github.com/PCPedroso/tibia-hunt-lab/pull/16',
                state: 'merged',
                mergedAtIso: '2026-12-20T20:47:14.000Z',
                mergeCommitSha: headMatchesMerge
                  ? HEAD_SHA
                  : '9999999999999999999999999999999999999999',
              },
            }),
          ),
          { status: 200 },
        );
      }
      if (url === '/api/github-sync/anchor' && init?.method === 'POST') {
        adoptPayloads.push(JSON.parse(String(init.body ?? '{}')));
        return new Response(
          JSON.stringify({
            ok: true,
            anchor: makeStatus().localVersion,
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const { unmount } = render(<GitHubSyncTab currentUser={makeUser()} />);
    expect(await screen.findByText(/Pull Request #16 foi mergeado em main/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Alinhar âncora ao merge/i }));
    await user.click(screen.getByRole('button', { name: /Confirmar âncora/i }));
    await waitFor(() => expect(adoptPayloads).toHaveLength(1));
    expect(adoptPayloads[0]).toEqual({
      branch: 'main',
      expectedRemoteCommitSha: HEAD_SHA,
      confirmAdopt: true,
    });
    unmount();

    // When another commit landed on main after the PR merge, do NOT show direct align button
    headMatchesMerge = false;
    render(<GitHubSyncTab currentUser={makeUser()} />);
    expect(await screen.findByText(/Pull Request #16 foi mergeado em main/i)).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Alinhar âncora ao merge/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Verificar alinhamento/i }),
    ).toBeInTheDocument();
  });

  it('auto-heals missing anchor from localStorage cache when remote HEAD matches, and warns without auto-adopting when remote moved', async () => {
    const user = userEvent.setup();
    window.localStorage.setItem('gs:tour-seen:v1', '1');
    const LEGACY_SHA = '5542967554296755429675542967554296755429';
    const NEW_HEAD_SHA = '8888888888888888888888888888888888888888';
    window.localStorage.setItem(
      'gs:anchor-cache:pcpedroso/tibia-hunt-lab:main',
      JSON.stringify({
        commitHash: HEAD_SHA,
        branch: 'main',
        syncedAtIso: '2026-12-20T21:00:00Z',
      }),
    );

    const adoptPayloads: unknown[] = [];
    let currentRemoteSha = HEAD_SHA;
    let currentRemoteShort = '1111111';
    let currentAnchorSource: 'legacy' | 'file' = 'legacy';
    let currentLocalVersion = {
      repository: 'PCPedroso/tibia-hunt-lab',
      branch: 'main',
      commitHash: LEGACY_SHA,
      shortHash: '5542967',
      commitDateIso: '2026-12-19T00:00:00Z',
      commitMessage: 'chore: legacy VERSION.json',
      syncedAtIso: '2026-12-19T00:05:00Z',
      syncSource: 'github_pull',
    };

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/github-sync/status') {
        return new Response(
          JSON.stringify(
            makeStatus({
              anchorSource: currentAnchorSource,
              remoteHead: {
                sha: currentRemoteSha,
                shortSha: currentRemoteShort,
                message: 'chore: remote head',
                authorName: 'Pedro',
                dateIso: '2026-12-20T21:00:00Z',
                htmlUrl: `https://github.com/PCPedroso/tibia-hunt-lab/commit/${currentRemoteSha}`,
              },
              localVersion: currentLocalVersion,
            }),
          ),
          { status: 200 },
        );
      }
      if (url === '/api/github-sync/anchor' && init?.method === 'POST') {
        adoptPayloads.push(JSON.parse(String(init.body ?? '{}')));
        currentAnchorSource = 'file';
        currentLocalVersion = {
          repository: 'PCPedroso/tibia-hunt-lab',
          branch: 'main',
          commitHash: currentRemoteSha,
          shortHash: currentRemoteShort,
          commitDateIso: '2026-12-20T21:00:00Z',
          commitMessage: 'chore: remote head',
          syncedAtIso: '2026-12-20T21:05:00Z',
          syncSource: 'adopt_anchor',
        };
        return new Response(
          JSON.stringify({
            ok: true,
            anchor: currentLocalVersion,
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    // Case 1: remote HEAD still matches last verified anchor -> auto-heal once
    const { unmount } = render(<GitHubSyncTab currentUser={makeUser()} />);
    expect(
      await screen.findByText(/Âncora local \(\.github-sync-anchor\.json\) restaurada automaticamente/i),
    ).toBeInTheDocument();
    expect(adoptPayloads).toHaveLength(1);
    expect(adoptPayloads[0]).toEqual({
      branch: 'main',
      expectedRemoteCommitSha: HEAD_SHA,
      confirmAdopt: true,
    });
    unmount();

    // Case 2: a newer commit landed on GitHub -> do NOT auto-adopt; show legacy warning banner
    adoptPayloads.length = 0;
    currentRemoteSha = NEW_HEAD_SHA;
    currentRemoteShort = '8888888';
    currentAnchorSource = 'legacy';
    currentLocalVersion = {
      repository: 'PCPedroso/tibia-hunt-lab',
      branch: 'main',
      commitHash: LEGACY_SHA,
      shortHash: '5542967',
      commitDateIso: '2026-12-19T00:00:00Z',
      commitMessage: 'chore: legacy VERSION.json',
      syncedAtIso: '2026-12-19T00:05:00Z',
      syncSource: 'github_pull',
    };

    render(<GitHubSyncTab currentUser={makeUser()} />);
    expect(
      await screen.findByText(/usando VERSION\.json legado/i),
    ).toBeInTheDocument();
    expect(adoptPayloads).toHaveLength(0);

    // User can explicitly adopt after reviewing
    await user.click(screen.getByRole('button', { name: /Adotar âncora atual/i }));
    await user.click(screen.getByRole('button', { name: /Confirmar âncora/i }));
    await waitFor(() => expect(adoptPayloads).toHaveLength(1));
    expect(adoptPayloads[0]).toEqual({
      branch: 'main',
      expectedRemoteCommitSha: NEW_HEAD_SHA,
      confirmAdopt: true,
    });
    await waitFor(() =>
      expect(screen.queryByText(/usando VERSION\.json legado/i)).not.toBeInTheDocument(),
    );
  });

  it('pre-selects recommended conflict resolutions with reasons and skips auto-selecting regression-flagged test files on pull', async () => {
    const user = userEvent.setup();
    window.localStorage.setItem('gs:tour-seen:v1', '1');
    const diffPayload: GitHubSyncDiffResponse = {
      ...makeDiff3Way(),
      entries: [
        {
          path: 'components/UpgradeComparisonModal.tsx',
          status: 'modified',
          relation: 'conflict',
          localOp: 'modified',
          remoteOp: 'modified',
          sizeBytes: 4000,
          recommendedResolution: {
            resolution: 'accept-remote',
            reason: 'Local idêntico ao commit anterior (PR #18 (bdad3e7)); o remoto traz atualização mais recente.',
            confidence: 'high',
          },
        },
        {
          path: 'tests/components/RealReportsHub.test.tsx',
          status: 'modified',
          relation: 'conflict',
          localOp: 'modified',
          remoteOp: 'modified',
          sizeBytes: 6000,
          recommendedResolution: {
            resolution: 'keep-local',
            reason: 'Remoto remove 57 linha(s) e 1 teste(s) presentes localmente — possível reversão acidental.',
            confidence: 'high',
          },
        },
        {
          path: 'tests/components/GitHubSyncTab.test.tsx',
          status: 'modified',
          relation: 'auto-mergeable',
          localOp: 'modified',
          remoteOp: 'modified',
          sizeBytes: 8000,
          regressionWarning:
            'Remoto remove 376 linha(s) e 4 teste(s) presentes localmente — possível reversão acidental.',
        },
      ],
      added: [],
      modified: [],
      deleted: [],
      counts3Way: {
        localOnly: 0,
        remoteOnly: 0,
        autoMergeable: 1,
        conflict: 2,
        unknown2Way: 0,
        policySpecial: 0,
      },
    };

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/github-sync/status') {
        return new Response(JSON.stringify(makeStatus()), { status: 200 });
      }
      if (url === '/api/github-sync/diff') {
        return new Response(JSON.stringify(diffPayload), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<GitHubSyncTab currentUser={makeUser()} />);
    await user.click(await screen.findByRole('button', { name: /Comparar com main/i }));
    await user.click(await screen.findByRole('button', { name: /Baixar do GitHub/i }));

    // Regression-flagged auto-mergeable test file must NOT be pre-checked on pull
    const regressionCb = screen
      .getAllByRole('checkbox')
      .find((cb) => cb.closest('label')?.textContent?.includes('GitHubSyncTab.test.tsx')) as HTMLInputElement;
    expect(regressionCb.checked).toBe(false);
    expect(
      screen.getByText(/Alerta de regressão: Remoto remove 376 linha\(s\)/i),
    ).toBeInTheDocument();

    // Conflict entries show recommendation reasons and pre-select dropdown once checked
    expect(
      screen.getByText(/Sugestão: Aceitar remoto · Local idêntico ao commit anterior/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Sugestão: Manter local · Remoto remove 57 linha\(s\)/i),
    ).toBeInTheDocument();

    const modalCb = screen
      .getAllByRole('checkbox')
      .find((cb) => cb.closest('label')?.textContent?.includes('UpgradeComparisonModal.tsx')) as HTMLInputElement;
    await user.click(modalCb);
    expect(
      screen.getByRole('combobox', {
        name: /Resolução para components\/UpgradeComparisonModal\.tsx/i,
      }),
    ).toHaveValue('accept-remote');

    const reportTestCb = screen
      .getAllByRole('checkbox')
      .find((cb) => cb.closest('label')?.textContent?.includes('RealReportsHub.test.tsx')) as HTMLInputElement;
    await user.click(reportTestCb);
    expect(
      screen.getByRole('combobox', {
        name: /Resolução para tests\/components\/RealReportsHub\.test\.tsx/i,
      }),
    ).toHaveValue('keep-local');
  });

  it('warns when a pulled file is reverted on disk after pull and notes partial-pull anchor state', async () => {
    const user = userEvent.setup();
    const EXPECTED_SHA = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
    const REVERTED_SHA = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
    let diffCalls = 0;

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/github-sync/status') {
        return new Response(JSON.stringify(makeStatus()), { status: 200 });
      }
      if (url === '/api/github-sync/diff') {
        diffCalls += 1;
        if (diffCalls === 1) {
          return new Response(
            JSON.stringify(
              makeDiff3Way({
                added: [],
                modified: [
                  {
                    path: 'components/Example.tsx',
                    status: 'modified',
                    sizeBytes: 120,
                    relation: 'remote-only',
                    localOp: 'unchanged',
                    remoteOp: 'modified',
                    localSha1: REVERTED_SHA,
                    remoteSha1: EXPECTED_SHA,
                    baseSha1: REVERTED_SHA,
                  },
                ],
                deleted: [],
                entries: [
                  {
                    path: 'components/Example.tsx',
                    status: 'modified',
                    sizeBytes: 120,
                    relation: 'remote-only',
                    localOp: 'unchanged',
                    remoteOp: 'modified',
                    localSha1: REVERTED_SHA,
                    remoteSha1: EXPECTED_SHA,
                    baseSha1: REVERTED_SHA,
                  },
                ],
                counts3Way: {
                  localOnly: 0,
                  remoteOnly: 1,
                  autoMergeable: 0,
                  conflict: 0,
                  unknown2Way: 0,
                  policySpecial: 0,
                },
              }),
            ),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify(
            makeDiff3Way({
              added: [],
              modified: [
                {
                  path: 'components/Example.tsx',
                  status: 'modified',
                  sizeBytes: 120,
                  relation: 'remote-only',
                  localOp: 'unchanged',
                  remoteOp: 'modified',
                  localSha1: REVERTED_SHA,
                  remoteSha1: EXPECTED_SHA,
                  baseSha1: REVERTED_SHA,
                },
              ],
              deleted: [],
              entries: [
                {
                  path: 'components/Example.tsx',
                  status: 'modified',
                  sizeBytes: 120,
                  relation: 'remote-only',
                  localOp: 'unchanged',
                  remoteOp: 'modified',
                  localSha1: REVERTED_SHA,
                  remoteSha1: EXPECTED_SHA,
                  baseSha1: REVERTED_SHA,
                },
              ],
              counts3Way: {
                localOnly: 0,
                remoteOnly: 1,
                autoMergeable: 0,
                conflict: 0,
                unknown2Way: 0,
                policySpecial: 0,
              },
            }),
          ),
          { status: 200 },
        );
      }
      if (url === '/api/github-sync/pull' && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            ok: true,
            branch: 'main',
            commitSha: HEAD_SHA,
            shortCommitSha: '1111111',
            counts: { created: 0, updated: 1, deleted: 0, merged: 0, skipped: 0 },
            appliedPaths: ['components/Example.tsx'],
            mergedPaths: [],
            skippedConflicts: [],
            backupId: 'bkp-1',
            requiresInstall: false,
            requiresRestart: true,
            hasFirebaseRulesChanges: false,
            anchorState: 'partial',
            integrityCheck: {
              checkedAtIso: '2026-12-19T22:00:00Z',
              expectedCount: 1,
              verifiedCount: 1,
              revertedPaths: [],
              expectedShaByPath: { 'components/Example.tsx': EXPECTED_SHA },
            },
          }),
          { status: 200 },
        );
      }
      if (url === '/api/github-sync/promote') {
        return new Response(
          JSON.stringify({
            ok: true,
            availableInThisEnv: true,
            tokenConfigured: true,
            repoFullName: 'PCPedroso/tibia-hunt-lab',
            sourceBranch: 'develop',
            targetBranch: 'main',
            sourceExists: true,
            targetSha: HEAD_SHA,
            sourceSha: HEAD_SHA,
            aheadBy: 0,
            behindBy: 0,
            changedFilesCount: 0,
            commits: [],
            openPr: null,
            configError: null,
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    });

    vi.stubGlobal('fetch', fetchMock);
    render(<GitHubSyncTab currentUser={makeUser()} />);
    await user.click(await screen.findByRole('button', { name: /Comparar com main/i }));
    await user.click(await screen.findByRole('button', { name: /Baixar do GitHub/i }));
    await user.click(
      await screen.findByLabelText(/Confirmo que revisei os 1 arquivo\(s\) selecionados/i),
    );
    await user.click(
      screen.getByRole('button', { name: /Baixar para o Workspace \(1 arquivo\(s\)\)/i }),
    );

    expect(
      await screen.findByText(/Reversão detectada após o pull \(1 arquivo\(s\)\)/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/Âncora parcial ativa/i)).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('components/Example.tsx');
  });
});
