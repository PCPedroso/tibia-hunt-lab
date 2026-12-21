import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SettingsView } from '@/components/SettingsView';
import { PLAN_LIMITS } from '@/lib/plans';
import { readUserSettingsFromStorage } from '@/lib/userSettings';
import { renderWithI18n } from '@/tests/test-utils';

describe('SettingsView', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  function renderSettings(tier: 'visitor' | 'free' | 'pro' | 'elite' = 'free') {
    const onUpdateUiPrefs = vi.fn();
    const onSelectServer = vi.fn();
    const onChangeLocale = vi.fn();
    const onOpenPlans = vi.fn();
    const onNavigate = vi.fn();

    renderWithI18n(
      <SettingsView
        uiPrefs={{
          theme: 'obsidian-gold',
          serverPreset: 'global',
          animatedCover: true,
          sidebarCollapsed: false,
        }}
        onUpdateUiPrefs={onUpdateUiPrefs}
        onSelectServer={onSelectServer}
        onChangeLocale={onChangeLocale}
        plan={PLAN_LIMITS[tier]}
        isSignedIn={tier !== 'visitor'}
        onOpenPlans={onOpenPlans}
        onNavigate={onNavigate}
      />,
    );

    return {
      onUpdateUiPrefs,
      onSelectServer,
      onChangeLocale,
      onOpenPlans,
      onNavigate,
    };
  }

  it('shows browser cache notice and Pro+ database persistence requirement for free/visitor users', async () => {
    const user = userEvent.setup();
    const { onOpenPlans } = renderSettings('free');

    expect(
      screen.getByText(/Armazenamento local agora · Sincronização na nuvem no plano Pro\+/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/exigirá|necessário possuir uma conta Pro ou Elite/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/BD em nuvem: Pro \/ Elite/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Ver planos' }));
    expect(onOpenPlans).toHaveBeenCalledTimes(1);
  });

  it('shows Pro-active transitional message when plan is Pro while cloud DB sync awaits plan launch', () => {
    renderSettings('pro');

    expect(
      screen.getByText(/Sua conta já está no plano Pro\/Elite/i),
    ).toBeInTheDocument();
  });

  it('switches item sprite style between App Custom and Standard Tibia and updates localStorage', async () => {
    const user = userEvent.setup();
    renderSettings('free');

    const customRadio = screen.getByRole('radio', { name: /Personalizado do App/i });
    const tibiaRadio = screen.getByRole('radio', { name: /Padrão do Tibia/i });

    expect(customRadio).toHaveAttribute('aria-checked', 'false');
    expect(tibiaRadio).toHaveAttribute('aria-checked', 'true');

    await user.click(customRadio);

    expect(customRadio).toHaveAttribute('aria-checked', 'true');
    expect(readUserSettingsFromStorage().itemSpriteStyle).toBe('custom');

    expect(
      screen.getByText(/A moldura e a arte de fundo do Paperdoll na tela Equipamentos permanecem inalteradas/i),
    ).toBeInTheDocument();
  });

  it('keeps auto-sync equipment bonuses OFF by default and persists toggles, formats, and defaults', async () => {
    const user = userEvent.setup();
    const { onSelectServer, onUpdateUiPrefs, onNavigate } = renderSettings('free');

    const autoSyncCheckbox = screen.getByRole('checkbox', {
      name: /Auto-sincronizar bônus de equipamentos com Dano & Rotação/i,
    });
    expect(autoSyncCheckbox).not.toBeChecked();
    expect(readUserSettingsFromStorage().autoSyncEquipmentBonuses).toBe(false);

    await user.click(autoSyncCheckbox);
    expect(autoSyncCheckbox).toBeChecked();
    expect(readUserSettingsFromStorage().autoSyncEquipmentBonuses).toBe(true);

    await user.click(screen.getByRole('button', { name: /Exato \(12\.500 gp\)/i }));
    expect(readUserSettingsFromStorage().goldFormat).toBe('exact');

    await user.click(screen.getByRole('button', { name: 'Preço de Market' }));
    expect(readUserSettingsFromStorage().defaultSupplyPriceSource).toBe('market');

    await user.click(screen.getByRole('button', { name: '120m' }));
    expect(readUserSettingsFromStorage().defaultHuntMinutes).toBe(120);

    await user.click(screen.getByRole('button', { name: 'RubinOT' }));
    expect(onSelectServer).toHaveBeenCalledWith('rubinot');

    await user.selectOptions(
      screen.getByLabelText('Tema de aparência'),
      'midnight-slate',
    );
    expect(onUpdateUiPrefs).toHaveBeenCalledWith({ theme: 'midnight-slate' });

    await user.click(screen.getByRole('button', { name: 'Abrir Equipamentos' }));
    expect(onNavigate).toHaveBeenCalledWith('equipment');

    await user.click(
      screen.getByRole('button', { name: /Restaurar configurações padrão/i }),
    );
    expect(readUserSettingsFromStorage().itemSpriteStyle).toBe('tibia');
    expect(readUserSettingsFromStorage().autoSyncEquipmentBonuses).toBe(false);
    expect(readUserSettingsFromStorage().defaultHuntMinutes).toBe(60);
    expect(
      screen.getByText('Configurações restauradas para o padrão.'),
    ).toBeInTheDocument();
  });

  it('clears selective local cache buckets from browser diagnostics', async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(
      'thl-equipment-loadouts-v1',
      JSON.stringify({ slot_1: {} }),
    );
    renderSettings('visitor');

    expect(screen.getByText('1 perfil(is)')).toBeInTheDocument();

    const clearButtons = screen.getAllByRole('button', { name: 'Limpar' });
    await user.click(clearButtons[0]);

    expect(window.localStorage.getItem('thl-equipment-loadouts-v1')).toBeNull();
    expect(screen.getByText('Cache limpo com sucesso.')).toBeInTheDocument();
  });

  it('configures default import folders with RubinOT 2.0 shortcuts and prevents identical folders', async () => {
    const user = userEvent.setup();
    renderSettings('free');

    const rubinotButtons = screen.getAllByRole('button', { name: 'Padrão RubinOT 2.0' });
    await user.click(rubinotButtons[0]);
    await user.click(rubinotButtons[1]);

    expect(readUserSettingsFromStorage().defaultImageImportFolder).toBe(
      'C:\\Program Files (x86)\\RubinOT 2.0\\bin\\screenshots',
    );
    expect(readUserSettingsFromStorage().defaultHuntSessionImportFolder).toBe(
      'C:\\Program Files (x86)\\RubinOT 2.0\\bin',
    );

    const imageInput = screen.getByLabelText(/Pasta padrão de Imagens/i);
    await user.clear(imageInput);
    await user.type(imageInput, 'C:\\Program Files (x86)\\RubinOT 2.0\\bin');
    await user.click(screen.getByRole('button', { name: 'Salvar caminho' }));

    expect(
      await screen.findByText(/As pastas de Imagens e Hunting_Session não podem ser iguais/i),
    ).toBeInTheDocument();
    expect(readUserSettingsFromStorage().defaultImageImportFolder).toBe(
      'C:\\Program Files (x86)\\RubinOT 2.0\\bin\\screenshots',
    );
  });
});
