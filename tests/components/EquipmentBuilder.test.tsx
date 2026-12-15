import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EquipmentBuilder } from '@/components/EquipmentBuilder';
import { characterFromCombatStats } from '@/lib/characters';
import { PLAN_LIMITS } from '@/lib/plans';
import { DEFAULT_COMBAT_STATS } from '@/lib/spells';
import { renderWithI18n } from '@/tests/test-utils';

describe('EquipmentBuilder', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it('equips Falcon Circlet via paperdoll picker, configures tier & imbuement, and syncs bonuses idempotently', async () => {
    const user = userEvent.setup();
    const onChangeCombatStats = vi.fn();
    const baseStats = {
      ...DEFAULT_COMBAT_STATS,
      vocation: 'ms' as const,
      level: 350,
      magicLevel: 95,
    };
    const activeChar = characterFromCombatStats(baseStats, 'global', 1, 'MS Main');

    renderWithI18n(
      <EquipmentBuilder
        combatStats={baseStats}
        onChangeCombatStats={onChangeCombatStats}
        onNavigateToSpells={vi.fn()}
        isSignedIn={true}
        plan={PLAN_LIMITS.pro}
        characters={[activeChar]}
        activeCharacterSlot={activeChar.slotId}
        currentCharacterPreview={activeChar}
        onSelectCharacter={vi.fn()}
        onRequestNewCharacter={vi.fn()}
        onRequestEditCharacter={vi.fn()}
        onRequestDeleteCharacter={vi.fn()}
        onOpenPlans={vi.fn()}
      />,
    );

    expect(screen.queryByText('Soul:')).not.toBeInTheDocument();
    expect(screen.getByTestId('paperdoll-cap-value')).toHaveTextContent('3.890');

    // Open helmet picker from empty Paperdoll slot
    await user.click(screen.getByRole('button', { name: 'Capacete: Slot vazio' }));

    const dialog = screen.getByRole('dialog', { name: 'Escolher Capacete' });
    expect(dialog).toBeInTheDocument();

    const searchInput = within(dialog).getByPlaceholderText(/Buscar por nome/i);
    await user.type(searchInput, 'Falcon Circlet');

    await user.click(within(dialog).getByRole('button', { name: /Falcon Circlet/i }));

    // Modal closes, slot background texture appears, and Falcon Circlet appears in Inspector
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Falcon Circlet' })).toBeInTheDocument();
    expect(
      document.querySelector('img[src*="slot-bg.jpg"]'),
    ).toBeInTheDocument();

    // Select Forge Tier 2 -> Momentum 4.05%
    await user.click(screen.getByRole('button', { name: '2' }));
    expect(screen.getByText('Momentum 4.05%')).toBeInTheDocument();

    // Add Epiphany (ML +4 at Tier III) in Slot 1
    const imbSelect = screen.getByLabelText('Slot 1');
    await user.selectOptions(imbSelect, 'epiphany');

    // Summary now reflects Armor 8 and ML +6 (2 from item + 4 from Epiphany III)
    expect(screen.getByText('+6')).toBeInTheDocument();

    // Apply bonuses to Dano & Rotação
    await user.click(
      screen.getByRole('button', { name: /Aplicar bônus no Dano & Rotação/i }),
    );
    expect(onChangeCombatStats).toHaveBeenCalledTimes(1);
    expect(onChangeCombatStats).toHaveBeenLastCalledWith(
      expect.objectContaining({
        magicLevel: 101,
      }),
    );

    // Clear ONLY the helmet slot directly from the Paperdoll slot button
    await user.click(
      screen.getByRole('button', { name: 'Desequipar slot: Capacete' }),
    );
    expect(
      screen.getByRole('button', { name: 'Capacete: Slot vazio' }),
    ).toBeInTheDocument();
    expect(
      document.querySelector('img[src*="slot-bg.jpg"]'),
    ).not.toBeInTheDocument();
  });

  it('switches creature defense presets and fetches Bestiary data via /api/creatures', async () => {
    const user = userEvent.setup();
    const baseStats = {
      ...DEFAULT_COMBAT_STATS,
      vocation: 'ek' as const,
      level: 500,
    };
    const activeChar = characterFromCombatStats(baseStats, 'global', 1, 'EK Main');

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        creatures: {
          hellhound: {
            name: 'hellhound',
            canonicalName: 'Hellhound',
            hp: 7500,
            exp: 5440,
            maxDmg: 2400,
            sensitivities: {},
            found: true,
          },
        },
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithI18n(
      <EquipmentBuilder
        combatStats={baseStats}
        onChangeCombatStats={vi.fn()}
        onNavigateToSpells={vi.fn()}
        isSignedIn={true}
        plan={PLAN_LIMITS.pro}
        characters={[activeChar]}
        activeCharacterSlot={activeChar.slotId}
        currentCharacterPreview={activeChar}
        onSelectCharacter={vi.fn()}
        onRequestNewCharacter={vi.fn()}
        onRequestEditCharacter={vi.fn()}
        onRequestDeleteCharacter={vi.fn()}
        onOpenPlans={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Rotten Golem' }));
    const maxDmgInput = screen.getByLabelText('Dano máx. da criatura') as HTMLInputElement;
    expect(maxDmgInput.value).toBe('1950');

    const bestiaryInput = screen.getByPlaceholderText(/Cobra Bastion/i);
    await user.type(bestiaryInput, 'Hellhound');
    await user.click(screen.getByRole('button', { name: 'Buscar' }));

    expect(fetchMock).toHaveBeenCalledWith('/api/creatures?names=Hellhound');
    expect(await screen.findByText(/Bestiário: Hellhound/i)).toBeInTheDocument();
    expect(maxDmgInput.value).toBe('2400');
  });
});
