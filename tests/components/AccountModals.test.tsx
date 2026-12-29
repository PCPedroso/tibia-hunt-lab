import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  CharacterEditorModal,
  PlansModal,
  VisitorAuthPromptModal,
} from '@/components/AccountModals';
import { characterFromCombatStats } from '@/lib/characters';
import { PLAN_LIMITS } from '@/lib/plans';
import { DEFAULT_COMBAT_STATS } from '@/lib/spells';
import { SERVER_PRESETS } from '@/lib/theme';
import { renderWithI18n } from '@/tests/test-utils';

const mockSignInWithGoogle = vi.fn();
const mockClearAuthError = vi.fn();
let mockAuthState = {
  signInWithGoogle: mockSignInWithGoogle,
  authLoading: false,
  authErrorCode: null as string | null,
  clearAuthError: mockClearAuthError,
};

vi.mock('@/lib/firebase/auth-context', async () => {
  const actual = await vi.importActual<typeof import('@/lib/firebase/auth-context')>(
    '@/lib/firebase/auth-context',
  );
  return {
    ...actual,
    useAuth: () => mockAuthState,
  };
});

describe('AccountModals', () => {
  beforeEach(() => {
    mockSignInWithGoogle.mockReset();
    mockClearAuthError.mockReset();
    mockAuthState = {
      signInWithGoogle: mockSignInWithGoogle,
      authLoading: false,
      authErrorCode: null,
      clearAuthError: mockClearAuthError,
    };
  });

  describe('VisitorAuthPromptModal', () => {
    it('triggers Google sign-in and calls onClose/onAuthenticated on success', async () => {
      const user = userEvent.setup();
      const onClose = vi.fn();
      const onAuthenticated = vi.fn();
      mockSignInWithGoogle.mockResolvedValueOnce({ uid: 'u-1' });

      renderWithI18n(
        <VisitorAuthPromptModal
          isOpen={true}
          onClose={onClose}
          onAuthenticated={onAuthenticated}
        />,
      );

      await user.click(screen.getByRole('button', { name: 'Continuar com o Google' }));

      expect(mockClearAuthError).toHaveBeenCalledTimes(1);
      expect(mockSignInWithGoogle).toHaveBeenCalledTimes(1);
      await waitFor(() => {
        expect(onClose).toHaveBeenCalledTimes(1);
        expect(onAuthenticated).toHaveBeenCalledTimes(1);
      });
    });

    it('renders auth error messages and allows staying in local cache', async () => {
      const user = userEvent.setup();
      const onClose = vi.fn();
      mockAuthState.authErrorCode = 'popup-blocked';

      renderWithI18n(
        <VisitorAuthPromptModal isOpen={true} onClose={onClose} />,
      );

      expect(
        screen.getByText(
          'O navegador bloqueou o popup de login. Permita popups para continuar com o Google.',
        ),
      ).toBeInTheDocument();

      await user.click(
        screen.getByRole('button', { name: 'Continuar só no cache local' }),
      );
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  describe('PlansModal', () => {
    it('shows visitor usage and triggers sign-in CTA when clicking Free tier button', async () => {
      const user = userEvent.setup();
      const onClose = vi.fn();
      const onRequestSignIn = vi.fn();

      renderWithI18n(
        <PlansModal
          isOpen={true}
          onClose={onClose}
          isSignedIn={false}
          plan={PLAN_LIMITS.free}
          charactersCount={0}
          simulationsCount={0}
          onRequestSignIn={onRequestSignIn}
        />,
      );

      expect(screen.getAllByText('0 / 0')).toHaveLength(2);
      expect(screen.getByText('1–2/4')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Planos anteriores' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Próximos planos' })).toBeEnabled();
      await user.click(screen.getByRole('button', { name: 'Entrar com Google (Grátis)' }));
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(onRequestSignIn).toHaveBeenCalledTimes(1);
    });

    it('shows active Pro quotas focused on Pro and Elite, Pix CTAs, duration selector, and navigates via arrows and tier tabs', async () => {
      const user = userEvent.setup();
      const proPlan = PLAN_LIMITS.pro;
      renderWithI18n(
        <PlansModal
          isOpen={true}
          onClose={vi.fn()}
          isSignedIn={true}
          plan={proPlan}
          charactersCount={3}
          simulationsCount={18}
          onRequestSignIn={vi.fn()}
        />,
      );

      expect(screen.getByText(`3 / ${proPlan.maxCharacters}`)).toBeInTheDocument();
      expect(screen.getByText(`18 / ${proPlan.maxSimsPerTool * 4}`)).toBeInTheDocument();
      expect(screen.getByText('3–4/4')).toBeInTheDocument();
      expect(screen.getAllByRole('button', { name: /Entrar para assinar com Pix|Pagar com Pix/i })).toHaveLength(2);
      expect(screen.getByRole('button', { name: 'Próximos planos' })).toBeDisabled();

      // Switch prepaid period to 90 days and verify updated pricing
      await user.click(screen.getByRole('button', { name: /90 dias/i }));
      expect(screen.getAllByText(/36,90/).length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText(/74,90/).length).toBeGreaterThanOrEqual(1);

      // Slide back one step to Gratuito + Pro
      await user.click(screen.getByRole('button', { name: 'Planos anteriores' }));
      expect(screen.getByText('2–3/4')).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Gratuito' })).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Pro' })).toBeInTheDocument();

      // Jump directly to Visitante + Gratuito via tab indicator
      await user.click(screen.getByRole('tab', { name: 'Visitante' }));
      expect(screen.getByText('1–2/4')).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Visitante' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Planos anteriores' })).toBeDisabled();
    });

    it('renders expiration notice when a previously active paid plan has expired', () => {
      const expiredMs = Date.UTC(2026, 10, 15, 12, 0, 0);
      renderWithI18n(
        <PlansModal
          isOpen={true}
          onClose={vi.fn()}
          isSignedIn={true}
          plan={{
            ...PLAN_LIMITS.free,
            expiresAtMs: expiredMs,
            expired: true,
            source: 'mercadopago_pix',
          }}
          charactersCount={3}
          simulationsCount={5}
          onRequestSignIn={vi.fn()}
        />,
      );

      expect(screen.getByText(/expirou em/i)).toBeInTheDocument();
      expect(screen.getByText(/Seus dados extras continuam salvos/i)).toBeInTheDocument();
    });
  });

  describe('CharacterEditorModal', () => {
    it('validates empty name, adapts skill label by vocation, and saves updated profile', async () => {
      const user = userEvent.setup();
      const onClose = vi.fn();
      const onSave = vi.fn().mockResolvedValue(undefined);
      const initial = {
        ...characterFromCombatStats({ ...DEFAULT_COMBAT_STATS, vocation: 'ms' }, 'global', 1),
        name: '',
      };

      renderWithI18n(
        <CharacterEditorModal
          isOpen={true}
          mode="create"
          initialCharacter={initial}
          onClose={onClose}
          onSave={onSave}
        />,
      );

      await user.click(screen.getByRole('button', { name: 'Salvar personagem' }));
      expect(screen.getByText('Informe o nome do personagem.')).toBeInTheDocument();
      expect(onSave).not.toHaveBeenCalled();

      await user.type(screen.getByLabelText('Nome do personagem'), '  Tank EK  ');
      await user.selectOptions(screen.getByLabelText('Servidor'), 'rubinot');
      await user.selectOptions(screen.getByLabelText('Vocação'), 'ek');

      expect(screen.getByLabelText('Melee Skill')).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText('Melee Skill'), { target: { value: '122' } });
      await user.click(screen.getByRole('button', { name: 'Salvar personagem' }));

      const rubinotPreset = SERVER_PRESETS.find((s) => s.id === 'rubinot')!;
      await waitFor(() => {
        expect(onSave).toHaveBeenCalledWith(
          expect.objectContaining({
            slotId: 'slot_1',
            name: 'Tank EK',
            vocation: 'ek',
            serverPreset: 'rubinot',
            serverMultiplierPct: rubinotPreset.defaultMultiplierPct,
            meleeSkill: 122,
          }),
        );
        expect(onClose).toHaveBeenCalledTimes(1);
      });
    });

    it('shows generic error message when onSave rejects', async () => {
      const user = userEvent.setup();
      const onClose = vi.fn();
      const onSave = vi.fn().mockRejectedValue(new Error('network error'));
      const initial = characterFromCombatStats(
        { ...DEFAULT_COMBAT_STATS, vocation: 'ed' },
        'global',
        1,
        'Mage Test',
      );

      renderWithI18n(
        <CharacterEditorModal
          isOpen={true}
          mode="edit"
          initialCharacter={initial}
          onClose={onClose}
          onSave={onSave}
        />,
      );

      expect(screen.getByText('Editar Personagem')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Salvar personagem' }));

      await waitFor(() => {
        expect(
          screen.getByText(
            'Não foi possível autenticar agora. Seus dados continuam salvos localmente.',
          ),
        ).toBeInTheDocument();
      });
      expect(onClose).not.toHaveBeenCalled();
    });
  });
});
