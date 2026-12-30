import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  type ActivePixOrderState,
  PixCheckoutPanel,
  PromoCodeRedeemCard,
} from '@/components/PlansModalExtras';
import { PLAN_LIMITS } from '@/lib/plans';
import { renderWithI18n } from '@/tests/test-utils';

const mocks = vi.hoisted(() => ({
  redeemPromoCode: vi.fn(),
  getIdToken: vi.fn(async () => 'fake-id-token'),
  user: null as { uid: string; email: string; getIdToken: () => Promise<string> } | null,
}));

vi.mock('@/lib/firebase/auth-context', async () => {
  const actual = await vi.importActual<typeof import('@/lib/firebase/auth-context')>(
    '@/lib/firebase/auth-context',
  );
  return {
    ...actual,
    useAuth: () => ({ user: mocks.user }),
  };
});

vi.mock('@/lib/firebase/adminService', () => ({
  redeemPromoCode: mocks.redeemPromoCode,
}));

const pendingOrder: ActivePixOrderState = {
  orderId: 'ORD_UI_001',
  tier: 'pro',
  durationDays: 30,
  amountBrl: 14.9,
  status: 'action_required',
  statusDetail: 'waiting_transfer',
  paid: false,
  closed: false,
  cancelable: true,
  qrCode: '000201PIXTEST',
  qrCodeBase64: 'QUJDRA==',
  ticketUrl: null,
  expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
};

describe('PlansModalExtras', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.user = {
      uid: 'USER_UI_01',
      email: 'player@example.com',
      getIdToken: mocks.getIdToken,
    };
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('PromoCodeRedeemCard', () => {
    it('prompts sign-in when unauthenticated', async () => {
      mocks.user = null;
      const onCloseModal = vi.fn();
      const onRequestSignIn = vi.fn();
      const user = userEvent.setup();

      renderWithI18n(
        <PromoCodeRedeemCard
          initialCode="DISCORDPRO"
          onCloseModal={onCloseModal}
          onRequestSignIn={onRequestSignIn}
        />,
      );

      await user.click(screen.getByRole('button', { name: 'Resgatar' }));
      expect(onCloseModal).toHaveBeenCalledTimes(1);
      expect(onRequestSignIn).toHaveBeenCalledTimes(1);
      expect(mocks.redeemPromoCode).not.toHaveBeenCalled();
    });

    it('rejects malformed promo codes before calling Firestore', async () => {
      const user = userEvent.setup();
      renderWithI18n(
        <PromoCodeRedeemCard onCloseModal={vi.fn()} onRequestSignIn={vi.fn()} />,
      );

      await user.type(screen.getByPlaceholderText('Ex.: DISCORDPRO'), 'ab');
      await user.click(screen.getByRole('button', { name: 'Resgatar' }));
      expect(
        screen.getByText('Informe um código válido (4 a 32 letras, números, _ ou -).'),
      ).toBeInTheDocument();
      expect(mocks.redeemPromoCode).not.toHaveBeenCalled();
    });

    it('redeems a valid code, clears input, and triggers onRedeemed', async () => {
      const user = userEvent.setup();
      const onRedeemed = vi.fn();
      mocks.redeemPromoCode.mockResolvedValueOnce({
        ok: true,
        code: 'DISCORDPRO',
        tier: 'pro',
        durationDays: 7,
        expiresAtMs: Date.now() + 7 * 86400_000,
        plan: { ...PLAN_LIMITS.pro, source: 'promo_code', promoCode: 'DISCORDPRO' },
      });

      renderWithI18n(
        <PromoCodeRedeemCard
          initialCode="discordpro"
          onCloseModal={vi.fn()}
          onRequestSignIn={vi.fn()}
          onRedeemed={onRedeemed}
        />,
      );

      await user.click(screen.getByRole('button', { name: 'Resgatar' }));
      await waitFor(() => {
        expect(mocks.redeemPromoCode).toHaveBeenCalledWith(mocks.user, 'DISCORDPRO');
      });
      expect(
        screen.getByText('Código DISCORDPRO resgatado! Plano Pro ativo por 7 dias.'),
      ).toBeInTheDocument();
      expect(onRedeemed).toHaveBeenCalledTimes(1);
    });

    it('maps promo error codes to localized messages', async () => {
      const user = userEvent.setup();
      mocks.redeemPromoCode.mockResolvedValueOnce({
        ok: false,
        error: 'already_redeemed',
      });

      renderWithI18n(
        <PromoCodeRedeemCard
          initialCode="DISCORDPRO"
          onCloseModal={vi.fn()}
          onRequestSignIn={vi.fn()}
        />,
      );

      await user.click(screen.getByRole('button', { name: 'Resgatar' }));
      await waitFor(() => {
        expect(
          screen.getByText('Sua conta já resgatou este código anteriormente.'),
        ).toBeInTheDocument();
      });
    });
  });

  describe('PixCheckoutPanel', () => {
    it('sends Firebase Bearer token when verifying payment status and blocks unsafe base64 QR payloads', async () => {
      const user = userEvent.setup();
      const onStatusChange = vi.fn();
      vi.mocked(fetch).mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            status: 'processed',
            statusDetail: 'accredited',
            paid: true,
            closed: false,
            cancelable: false,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      );

      renderWithI18n(
        <PixCheckoutPanel
          order={{ ...pendingOrder, qrCodeBase64: 'not-valid-base64"><script>' }}
          loading={false}
          cancelling={false}
          errorMsg={null}
          noticeMsg={null}
          pendingSwitchTarget={null}
          onDismissSwitch={vi.fn()}
          onConfirmCancelAndSwitch={vi.fn()}
          onCancelActive={vi.fn()}
          onClose={vi.fn()}
          onStatusChange={onStatusChange}
        />,
      );

      expect(screen.queryByRole('img')).not.toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Verificar pagamento' }));
      await waitFor(() => {
        expect(fetch).toHaveBeenCalledWith(
          '/api/payments/ORD_UI_001',
          expect.objectContaining({
            headers: { Authorization: 'Bearer fake-id-token' },
          }),
        );
      });
      expect(onStatusChange).toHaveBeenCalledWith(
        expect.objectContaining({ paid: true, status: 'processed' }),
      );
    });

    it('requires confirmation before calling cancel callback', async () => {
      const user = userEvent.setup();
      const onCancelActive = vi.fn();

      renderWithI18n(
        <PixCheckoutPanel
          order={pendingOrder}
          loading={false}
          cancelling={false}
          errorMsg={null}
          noticeMsg={null}
          pendingSwitchTarget={null}
          onDismissSwitch={vi.fn()}
          onConfirmCancelAndSwitch={vi.fn()}
          onCancelActive={onCancelActive}
          onClose={vi.fn()}
          onStatusChange={vi.fn()}
        />,
      );

      await user.click(screen.getByRole('button', { name: 'Cancelar Pix' }));
      expect(onCancelActive).not.toHaveBeenCalled();

      await user.click(screen.getByRole('button', { name: 'Confirmar cancelamento' }));
      expect(onCancelActive).toHaveBeenCalledTimes(1);
    });

    it('renders auto-activation copy for auto_robot, auto-activated confirmation with expiry, and manual fallback with retry button', () => {
      const expiresAtMs = Date.UTC(2027, 0, 28, 12, 0, 0);
      const { rerender } = renderWithI18n(
        <PixCheckoutPanel
          order={{ ...pendingOrder, activationMode: 'auto_robot' }}
          loading={false}
          cancelling={false}
          errorMsg={null}
          noticeMsg={null}
          pendingSwitchTarget={null}
          onDismissSwitch={vi.fn()}
          onConfirmCancelAndSwitch={vi.fn()}
          onCancelActive={vi.fn()}
          onClose={vi.fn()}
          onStatusChange={vi.fn()}
        />,
      );
      expect(
        screen.getByText(/Ativação automática: assim que o Pix for confirmado/i),
      ).toBeInTheDocument();
      expect(screen.queryByText(/Ambiente Starter Tier/i)).not.toBeInTheDocument();

      rerender(
        <PixCheckoutPanel
          order={{
            ...pendingOrder,
            paid: true,
            cancelable: false,
            activationMode: 'auto_robot',
            activationStatus: 'activated',
            activated: true,
            expiresAtMs,
          }}
          loading={false}
          cancelling={false}
          errorMsg={null}
          noticeMsg={null}
          pendingSwitchTarget={null}
          onDismissSwitch={vi.fn()}
          onConfirmCancelAndSwitch={vi.fn()}
          onCancelActive={vi.fn()}
          onClose={vi.fn()}
          onStatusChange={vi.fn()}
        />,
      );
      expect(screen.getByText('Plano Pro ativado automaticamente!')).toBeInTheDocument();
      expect(screen.getByText(/Acesso liberado até/i)).toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: 'Verificar pagamento' }),
      ).not.toBeInTheDocument();

      rerender(
        <PixCheckoutPanel
          order={{
            ...pendingOrder,
            paid: true,
            cancelable: false,
            activationMode: 'manual_starter_tier',
            activationStatus: 'manual_required',
          }}
          loading={false}
          cancelling={false}
          errorMsg={null}
          noticeMsg={null}
          pendingSwitchTarget={null}
          onDismissSwitch={vi.fn()}
          onConfirmCancelAndSwitch={vi.fn()}
          onCancelActive={vi.fn()}
          onClose={vi.fn()}
          onStatusChange={vi.fn()}
        />,
      );
      expect(screen.getByText('Pagamento confirmado no Mercado Pago!')).toBeInTheDocument();
      expect(screen.getByText(/Ambiente Starter Tier/i)).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: 'Verificar pagamento' }),
      ).toBeInTheDocument();

      rerender(
        <PixCheckoutPanel
          order={{
            ...pendingOrder,
            paid: false,
            closed: true,
            cancelable: false,
            status: 'refunded',
            statusDetail: 'refunded',
          }}
          loading={false}
          cancelling={false}
          errorMsg={null}
          noticeMsg={null}
          pendingSwitchTarget={null}
          onDismissSwitch={vi.fn()}
          onConfirmCancelAndSwitch={vi.fn()}
          onCancelActive={vi.fn()}
          onClose={vi.fn()}
          onStatusChange={vi.fn()}
        />,
      );
      expect(
        screen.getByText('Este Pix foi reembolsado (estornado no Mercado Pago).'),
      ).toBeInTheDocument();
      expect(screen.queryByText(/Pagamento confirmado/i)).not.toBeInTheDocument();

      rerender(
        <PixCheckoutPanel
          order={pendingOrder}
          loading={false}
          cancelling={false}
          errorMsg={null}
          noticeMsg={null}
          pendingSwitchTarget={{ tier: 'elite', durationDays: 90, priceLabel: 'R$ 74,90' }}
          onDismissSwitch={vi.fn()}
          onConfirmCancelAndSwitch={vi.fn()}
          onCancelActive={vi.fn()}
          onClose={vi.fn()}
          onStatusChange={vi.fn()}
        />,
      );
      expect(screen.getByRole('button', { name: 'Cancelar atual e gerar novo' })).toBeInTheDocument();
    });

    it('auto-polls payment status, pauses while tab is hidden, and renders 7-day refund note', async () => {
      vi.useFakeTimers();
      try {
        const onStatusChange = vi.fn();
        vi.mocked(fetch).mockImplementation(() =>
          Promise.resolve(
            new Response(
              JSON.stringify({
                status: 'action_required',
                statusDetail: 'waiting_transfer',
                paid: false,
                closed: false,
                cancelable: true,
              }),
              { status: 200, headers: { 'content-type': 'application/json' } },
            ),
          ),
        );

        renderWithI18n(
          <PixCheckoutPanel
            order={{
              ...pendingOrder,
              expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
            }}
            loading={false}
            cancelling={false}
            errorMsg={null}
            noticeMsg={null}
            pendingSwitchTarget={null}
            onDismissSwitch={vi.fn()}
            onConfirmCancelAndSwitch={vi.fn()}
            onCancelActive={vi.fn()}
            onClose={vi.fn()}
            onStatusChange={onStatusChange}
          />,
        );

        expect(screen.getByText(/7 dias/i)).toBeInTheDocument();

        // Advance past the first 5s adaptive poll interval
        await act(async () => {
          await vi.advanceTimersByTimeAsync(5_500);
        });
        expect(fetch).toHaveBeenCalledTimes(1);

        // Hide tab -> polling pauses and does not fire another request
        await act(async () => {
          Object.defineProperty(document, 'visibilityState', {
            configurable: true,
            value: 'hidden',
          });
          document.dispatchEvent(new Event('visibilitychange'));
        });
        await act(async () => {
          await vi.advanceTimersByTimeAsync(15_000);
        });
        expect(fetch).toHaveBeenCalledTimes(1);

        // Restore visibility -> resumes immediately
        await act(async () => {
          Object.defineProperty(document, 'visibilityState', {
            configurable: true,
            value: 'visible',
          });
          document.dispatchEvent(new Event('visibilitychange'));
        });
        await act(async () => {
          await vi.advanceTimersByTimeAsync(100);
        });
        expect(fetch).toHaveBeenCalledTimes(2);
      } finally {
        Object.defineProperty(document, 'visibilityState', {
          configurable: true,
          value: 'visible',
        });
        vi.useRealTimers();
      }
    });
  });
});
