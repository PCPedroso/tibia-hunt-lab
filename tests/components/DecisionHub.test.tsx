import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DecisionHub } from '@/components/DecisionHub';
import { DEFAULT_POTIONS } from '@/lib/potions';
import { DEFAULT_COMBAT_STATS } from '@/lib/spells';
import { renderWithI18n } from '@/tests/test-utils';

describe('DecisionHub', () => {
  it('triggers vocation, server preset, animated cover, and navigation callbacks', async () => {
    const user = userEvent.setup();
    const onToggleAnimatedCover = vi.fn();
    const onSelectVocation = vi.fn();
    const onSelectServer = vi.fn();
    const onNavigate = vi.fn();

    renderWithI18n(
      <DecisionHub
        potions={DEFAULT_POTIONS}
        combatStats={{ ...DEFAULT_COMBAT_STATS, vocation: 'ms' }}
        serverPreset="global"
        animatedCover={false}
        onToggleAnimatedCover={onToggleAnimatedCover}
        onSelectVocation={onSelectVocation}
        onSelectServer={onSelectServer}
        onNavigate={onNavigate}
      />,
    );

    expect(screen.getByText('Simulador de Combate')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /EK — Elite Knight/i }));
    expect(onSelectVocation).toHaveBeenCalledWith('ek');

    await user.click(screen.getByRole('button', { name: 'RubinOT' }));
    expect(onSelectServer).toHaveBeenCalledWith('rubinot');

    const coverSwitches = screen.getAllByRole('switch', {
      name: 'Alternar fundo de capa animado',
    });
    await user.click(coverSwitches[0]);
    expect(onToggleAnimatedCover).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Simular Rotação' }));
    await user.click(screen.getByRole('button', { name: 'Abrir Poções' }));
    await user.click(screen.getByRole('button', { name: 'Avaliar Hunt' }));

    expect(onNavigate).toHaveBeenNthCalledWith(1, 'spells');
    expect(onNavigate).toHaveBeenNthCalledWith(2, 'potions');
    expect(onNavigate).toHaveBeenNthCalledWith(3, 'hunt');
  });

  it('shows RTC Caster 0ms branding when serverPreset is rubinot', () => {
    renderWithI18n(
      <DecisionHub
        potions={DEFAULT_POTIONS}
        combatStats={{ ...DEFAULT_COMBAT_STATS, vocation: 'rp' }}
        serverPreset="rubinot"
        animatedCover={true}
        onToggleAnimatedCover={vi.fn()}
        onSelectVocation={vi.fn()}
        onSelectServer={vi.fn()}
        onNavigate={vi.fn()}
      />,
    );

    expect(screen.getByText('Simulador de Combate & RTC')).toBeInTheDocument();
    expect(screen.getByText('RTC Caster 0ms')).toBeInTheDocument();
  });
});
