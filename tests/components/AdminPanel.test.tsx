import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { User } from 'firebase/auth';
import { renderWithI18n } from '../test-utils';

const adminServiceMocks = vi.hoisted(() => ({
  fetchAdminDashboardData: vi.fn(),
  fetchAdminUserQuotaDetail: vi.fn(),
  addAdminEmail: vi.fn(),
  removeAdminEmail: vi.fn(),
  setUserPlanByEmail: vi.fn(),
  revokePlanGrantByEmail: vi.fn(),
}));

vi.mock('@/lib/firebase/adminService', async () => {
  const actual = await vi.importActual<typeof import('@/lib/firebase/adminService')>(
    '@/lib/firebase/adminService',
  );
  return {
    ...actual,
    fetchAdminDashboardData: adminServiceMocks.fetchAdminDashboardData,
    fetchAdminUserQuotaDetail: adminServiceMocks.fetchAdminUserQuotaDetail,
    addAdminEmail: adminServiceMocks.addAdminEmail,
    removeAdminEmail: adminServiceMocks.removeAdminEmail,
    setUserPlanByEmail: adminServiceMocks.setUserPlanByEmail,
    revokePlanGrantByEmail: adminServiceMocks.revokePlanGrantByEmail,
  };
});

import { AdminPanel } from '@/components/AdminPanel';

function makeMockUser(overrides: Partial<User> = {}): User {
  return {
    uid: 'root-pedro',
    email: 'pclpedroso@gmail.com',
    emailVerified: true,
    displayName: 'Pedro',
    ...overrides,
  } as User;
}

const sampleDashboardData = {
  admins: [
    {
      email: 'pclpedroso@gmail.com',
      isRoot: true,
      addedBy: 'system',
      note: '',
      createdAtMs: null,
    },
    {
      email: 'pclpmarketing@gmail.com',
      isRoot: true,
      addedBy: 'system',
      note: '',
      createdAtMs: null,
    },
    {
      email: 'moderator@example.com',
      isRoot: false,
      addedBy: 'pclpedroso@gmail.com',
      note: 'Suporte',
      createdAtMs: 1_700_000_000_000,
    },
  ],
  users: [
    {
      uid: 'root-pedro',
      displayName: 'Pedro',
      email: 'pclpedroso@gmail.com',
      photoURL: '',
      tier: 'elite' as const,
      grantedTier: 'elite' as const,
      isRootAdmin: true,
      isAdmin: true,
      updatedAtMs: 1_700_000_000_000,
    },
    {
      uid: 'root-mkt',
      displayName: 'PCLP Marketing',
      email: 'pclpmarketing@gmail.com',
      photoURL: '',
      tier: 'pro' as const,
      grantedTier: null,
      isRootAdmin: true,
      isAdmin: true,
      updatedAtMs: 1_700_000_000_000,
    },
    {
      uid: 'player-1',
      displayName: 'Knight Main',
      email: 'knight@example.com',
      photoURL: '',
      tier: 'free' as const,
      grantedTier: null,
      isRootAdmin: false,
      isAdmin: false,
      updatedAtMs: 1_700_000_000_000,
    },
  ],
  planGrants: [
    {
      email: 'preuser@example.com',
      tier: 'pro' as const,
      note: 'Acesso antecipado',
      updatedBy: 'pclpedroso@gmail.com',
      isRootAdmin: false,
      updatedAtMs: 1_700_000_000_000,
    },
  ],
  auditLogs: [
    {
      id: 'log_1',
      actorEmail: 'pclpedroso@gmail.com',
      action: 'set_plan' as const,
      targetEmail: 'preuser@example.com',
      details: 'Tier -> pro',
      createdAtMs: 1_700_000_000_000,
    },
  ],
};

describe('AdminPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    adminServiceMocks.fetchAdminDashboardData.mockResolvedValue(sampleDashboardData);
    adminServiceMocks.fetchAdminUserQuotaDetail.mockResolvedValue({
      uid: 'player-1',
      charactersCount: 1,
      simulationsTotal: 3,
      simulationsByTool: { supplies: 1, combat: 1, hunt: 1, reports: 0 },
    });
    adminServiceMocks.setUserPlanByEmail.mockResolvedValue(undefined);
    adminServiceMocks.addAdminEmail.mockResolvedValue(undefined);
    adminServiceMocks.removeAdminEmail.mockResolvedValue(undefined);
  });

  it('renders nothing when isAdmin is false or email is unverified', () => {
    const { container, rerender } = renderWithI18n(
      <AdminPanel
        currentUser={makeMockUser({ email: 'normal@example.com' })}
        isAdmin={false}
      />,
    );
    expect(container.firstChild).toBeNull();
    expect(adminServiceMocks.fetchAdminDashboardData).not.toHaveBeenCalled();

    rerender(
      <AdminPanel
        currentUser={makeMockUser({ emailVerified: false })}
        isAdmin={true}
      />,
    );
    expect(container.firstChild).toBeNull();
    expect(adminServiceMocks.fetchAdminDashboardData).not.toHaveBeenCalled();
  });

  it('enforces self-only tier lock on the other root admin while allowing edits on self and regular users', async () => {
    const user = userEvent.setup();
    renderWithI18n(
      <AdminPanel currentUser={makeMockUser()} isAdmin={true} />,
    );

    const selfSelect = (await screen.findByLabelText(
      'Nível pclpedroso@gmail.com',
    )) as HTMLSelectElement;
    const otherRootSelect = screen.getByLabelText(
      'Nível pclpmarketing@gmail.com',
    ) as HTMLSelectElement;
    const playerSelect = screen.getByLabelText(
      'Nível knight@example.com',
    ) as HTMLSelectElement;

    expect(selfSelect.disabled).toBe(false);
    expect(otherRootSelect.disabled).toBe(true);
    expect(playerSelect.disabled).toBe(false);

    // Upgrade regular player to Visitante (0/0) or Elite
    await user.selectOptions(playerSelect, 'visitor');
    await waitFor(() => {
      expect(adminServiceMocks.setUserPlanByEmail).toHaveBeenCalledWith(
        expect.objectContaining({ email: 'pclpedroso@gmail.com' }),
        'knight@example.com',
        'visitor',
        'player-1',
      );
    });

    // Block pre-assignment form when targeting the other root admin email
    const emailInput = screen.getByLabelText('E-mail');
    await user.type(emailInput, 'pclpmarketing@gmail.com');
    const applyBtn = screen.getByRole('button', { name: 'Aplicar nível' });
    expect((applyBtn as HTMLButtonElement).disabled).toBe(true);
  });

  it('allows inspecting user quotas and adding/removing non-root admins while keeping root admins unremovable', async () => {
    const user = userEvent.setup();
    renderWithI18n(
      <AdminPanel currentUser={makeMockUser()} isAdmin={true} />,
    );

    // Inspect quota on regular player
    const inspectBtns = await screen.findAllByRole('button', {
      name: 'Inspecionar cota',
    });
    await user.click(inspectBtns[inspectBtns.length - 1]);
    expect(await screen.findByText(/1 chars · 3 sims/)).toBeInTheDocument();

    // Switch to Admins tab
    await user.click(screen.getByRole('tab', { name: /Administradores/i }));

    // Root admins show protected badge and only 1 remove button exists (for moderator@example.com)
    expect(screen.getAllByText('Protegido · Irremovível')).toHaveLength(2);
    const removeButtons = screen.getAllByRole('button', { name: 'Remover' });
    expect(removeButtons).toHaveLength(1);

    await user.click(removeButtons[0]);
    await waitFor(() => {
      expect(adminServiceMocks.removeAdminEmail).toHaveBeenCalledWith(
        expect.objectContaining({ email: 'pclpedroso@gmail.com' }),
        'moderator@example.com',
      );
    });

    // Add new admin
    await user.type(screen.getByLabelText('E-mail'), 'newadmin@example.com');
    await user.click(screen.getByRole('button', { name: 'Adicionar admin' }));
    await waitFor(() => {
      expect(adminServiceMocks.addAdminEmail).toHaveBeenCalledWith(
        expect.objectContaining({ email: 'pclpedroso@gmail.com' }),
        'newadmin@example.com',
        '',
      );
    });
  });

  it('switches to the GitHub & Sync administrative tab', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          environment: 'development',
          availableInThisEnv: true,
          directPushAllowed: false,
          repoFullName: 'PCPedroso/tibia-hunt-lab',
          baseBranch: 'main',
          tokenConfigured: false,
          connectionOk: true,
          connectionError: null,
          remoteHead: null,
          localVersion: null,
          openPullRequests: [],
          ignoredRulesSummary: [],
          configError: null,
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    renderWithI18n(
      <AdminPanel
        currentUser={makeMockUser({
          getIdToken: vi.fn().mockResolvedValue('token'),
        })}
        isAdmin={true}
      />,
    );

    const githubTab = await screen.findByRole('tab', {
      name: /GitHub & Sync/i,
    });
    await user.click(githubTab);

    expect(
      await screen.findByText('GitHub & Sync Administrativo'),
    ).toBeInTheDocument();
    vi.unstubAllGlobals();
  });
});
