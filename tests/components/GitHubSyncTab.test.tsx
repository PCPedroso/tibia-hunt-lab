import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { User } from 'firebase/auth';
import { GitHubSyncTab } from '@/components/GitHubSyncTab';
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
    ...overrides,
  };
}

function makeDiff(
  overrides: Partial<GitHubSyncDiffResponse> = {},
): GitHubSyncDiffResponse {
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
    added: [
      {
        path: 'components/GitHubSyncTab.tsx',
        status: 'added',
        sizeBytes: 2048,
        localSha1: 'a'.repeat(40),
      },
    ],
    modified: [
      {
        path: 'CHANGELOG.md',
        status: 'modified',
        sizeBytes: 1024,
        localSha1: 'b'.repeat(40),
        remoteSha1: 'c'.repeat(40),
      },
      {
        path: 'firestore.rules',
        status: 'modified',
        sizeBytes: 512,
        localSha1: 'd'.repeat(40),
        remoteSha1: 'e'.repeat(40),
      },
    ],
    deleted: [
      {
        path: 'legacy/old.ts',
        status: 'deleted',
        sizeBytes: 256,
        remoteSha1: 'f'.repeat(40),
      },
    ],
    unchangedCount: 40,
    skippedOversized: [{ path: 'public/huge.zip', sizeBytes: 5 * 1024 * 1024 }],
    openPullRequests: [],
    ignoredRules: [],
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
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders status cards, VERSION.json alignment badge, and retries once on transient status failure', async () => {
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

  it('shows production read-only notice, PAT guide when missing token, and Remoto avançou badge', async () => {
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

  it('compares diff, filters files, syncs commit/PR title, and publishes a Pull Request', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/github-sync/status') {
        return new Response(JSON.stringify(makeStatus()), { status: 200 });
      }
      if (url === '/api/github-sync/diff') {
        return new Response(JSON.stringify(makeDiff()), { status: 200 });
      }
      if (url === '/api/github-sync/publish' && init?.method === 'POST') {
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
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<GitHubSyncTab currentUser={makeUser()} />);

    const compareBtn = await screen.findByRole('button', {
      name: /Comparar com main/i,
    });
    await user.click(compareBtn);

    expect(
      await screen.findByText('components/GitHubSyncTab.tsx'),
    ).toBeInTheDocument();
    expect(screen.getByText(/public\/huge\.zip/i)).toBeInTheDocument();
    expect(screen.getByText(/CHANGELOG\.md detectado:/i)).toBeInTheDocument();
    expect(screen.getByText(/Regras do Firebase selecionadas:/i)).toBeInTheDocument();

    // Filter by search
    await user.type(screen.getByLabelText('Filtrar arquivos por caminho'), 'GitHubSyncTab');
    expect(screen.getByText('components/GitHubSyncTab.tsx')).toBeInTheDocument();
    expect(screen.queryByText('legacy/old.ts')).not.toBeInTheDocument();
    await user.clear(screen.getByLabelText('Filtrar arquivos por caminho'));

    // Prefix shortcut keeps commit & PR title synced until manual edit
    await user.click(screen.getByRole('button', { name: 'fix:' }));
    const commitInput = screen.getByLabelText('Mensagem do commit') as HTMLInputElement;
    const prTitleInput = screen.getByLabelText('Título do Pull Request') as HTMLInputElement;
    expect(commitInput.value).toMatch(/^fix: /);
    expect(prTitleInput.value).toBe(commitInput.value);

    // Submit PR
    await user.click(
      screen.getByRole('button', { name: /Criar Pull Request \(4 arquivo\(s\)\)/i }),
    );

    expect(
      await screen.findByText('Pull Request #99 criado com sucesso!'),
    ).toBeInTheDocument();
  });

  it('requires explicit confirmation for direct push and clears stale diff on success', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/github-sync/status') {
        return new Response(JSON.stringify(makeStatus()), { status: 200 });
      }
      if (url === '/api/github-sync/diff') {
        return new Response(JSON.stringify(makeDiff()), { status: 200 });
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

    await user.click(
      await screen.findByRole('button', { name: /Comparar com main/i }),
    );
    await screen.findByText('components/GitHubSyncTab.tsx');

    await user.click(screen.getByRole('button', { name: /Push direto/i }));
    const submitBtn = screen.getByRole('button', {
      name: /Executar Push Direto/i,
    }) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(true);

    await user.click(
      screen.getByRole('checkbox', {
        name: /Confirmo que revisei os/i,
      }),
    );
    expect(submitBtn.disabled).toBe(false);

    await user.click(submitBtn);
    expect(
      await screen.findByText('Push direto aplicado na branch main!'),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('components/GitHubSyncTab.tsx'),
    ).not.toBeInTheDocument();
  });

  it('supports comparing a custom branch and pulling changes with local-only and firebase config protections', async () => {
    const user = userEvent.setup();
    let capturedPullBody: Record<string, unknown> | null = null;

    const diffWithProtected = makeDiff({
      baseBranch: 'feat/analyser-print-import',
      added: [
        {
          path: 'local-only-draft.ts',
          status: 'added',
          sizeBytes: 120,
          localSha1: 'a'.repeat(40),
        },
      ],
      modified: [
        {
          path: 'firebase-applet-config.json',
          status: 'modified',
          sizeBytes: 300,
          localSha1: 'b'.repeat(40),
          remoteSha1: 'c'.repeat(40),
        },
        {
          path: 'package.json',
          status: 'modified',
          sizeBytes: 900,
          localSha1: 'd'.repeat(40),
          remoteSha1: 'e'.repeat(40),
        },
      ],
      deleted: [
        {
          path: 'components/NewFeature.tsx',
          status: 'deleted',
          sizeBytes: 1500,
          remoteSha1: 'f'.repeat(40),
        },
      ],
    });

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/github-sync/status') {
        return new Response(JSON.stringify(makeStatus()), { status: 200 });
      }
      if (url === '/api/github-sync/diff?branch=feat%2Fanalyser-print-import') {
        return new Response(JSON.stringify(diffWithProtected), { status: 200 });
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

    const compareBtn = screen.getByRole('button', {
      name: /Comparar com feat\/analyser-print-import/i,
    });
    await user.click(compareBtn);

    expect(
      await screen.findByText('components/NewFeature.tsx'),
    ).toBeInTheDocument();

    // Switch to Pull mode
    await user.click(screen.getByRole('button', { name: /Baixar do GitHub/i }));

    // Local-only file should be unchecked by default; protected file should be disabled
    const checkboxes = screen.getAllByRole('checkbox');
    const findCheckboxForPath = (labelPart: string) =>
      checkboxes.find((cb) => cb.closest('label')?.textContent?.includes(labelPart)) as
        | HTMLInputElement
        | undefined;

    const newFeatureCb = findCheckboxForPath('components/NewFeature.tsx');
    const pkgCb = findCheckboxForPath('package.json');
    const localOnlyCb = findCheckboxForPath('local-only-draft.ts');
    const firebaseCfgCb = findCheckboxForPath('firebase-applet-config.json');

    expect(newFeatureCb?.checked).toBe(true);
    expect(pkgCb?.checked).toBe(true);
    expect(localOnlyCb?.checked).toBe(false);
    expect(firebaseCfgCb?.disabled).toBe(true);
    expect(firebaseCfgCb?.checked).toBe(false);
    expect(screen.getByText('Protegido')).toBeInTheDocument();
    expect(screen.getByText(/Dependências selecionadas:/i)).toBeInTheDocument();

    // Clicking "Marcar visíveis" keeps firebase-applet-config.json unselected
    await user.click(screen.getByRole('button', { name: /Marcar visíveis/i }));
    expect(firebaseCfgCb?.checked).toBe(false);

    // Uncheck local-only file again so we don't delete it
    if (localOnlyCb?.checked) {
      await user.click(localOnlyCb);
    }

    const pullBtn = screen.getByRole('button', {
      name: /Baixar para o Workspace \(2 arquivo\(s\)\)/i,
    }) as HTMLButtonElement;
    expect(pullBtn.disabled).toBe(true);

    await user.click(
      screen.getByRole('checkbox', {
        name: /Confirmo que revisei os 2 arquivo\(s\)/i,
      }),
    );
    expect(pullBtn.disabled).toBe(false);

    await user.click(pullBtn);

    expect(
      await screen.findByText(
        /Workspace atualizado a partir de feat\/analyser-print-import!/i,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Dependências alteradas/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/reinicie o servidor de desenvolvimento/i),
    ).toBeInTheDocument();

    expect(capturedPullBody).toEqual({
      branch: 'feat/analyser-print-import',
      selectedPaths: ['components/NewFeature.tsx', 'package.json'],
      expectedRemoteCommitSha: HEAD_SHA,
      confirmPull: true,
    });
  });
});

