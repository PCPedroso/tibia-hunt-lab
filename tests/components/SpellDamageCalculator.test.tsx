import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SpellDamageCalculator } from '@/components/SpellDamageCalculator';
import { characterFromCombatStats } from '@/lib/characters';
import { PLAN_LIMITS } from '@/lib/plans';
import { DEFAULT_POTIONS } from '@/lib/potions';
import { DEFAULT_COMBAT_STATS } from '@/lib/spells';
import { renderWithI18n } from '@/tests/test-utils';

describe('SpellDamageCalculator', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('updates vocation, level, and pull scenario mode while displaying fixed cycle in Global mode', async () => {
    const user = userEvent.setup();
    const onChangeStats = vi.fn();
    const activeChar = characterFromCombatStats(DEFAULT_COMBAT_STATS, 'global', 1, 'MS Main');

    renderWithI18n(
      <SpellDamageCalculator
        potions={DEFAULT_POTIONS}
        stats={{ ...DEFAULT_COMBAT_STATS, vocation: 'ms' }}
        serverPreset="global"
        onChangeStats={onChangeStats}
        onResetStats={vi.fn()}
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
        simulations={[]}
        onSaveSimulation={vi.fn().mockResolvedValue(undefined)}
        onDeleteSimulation={vi.fn().mockResolvedValue(undefined)}
        onRequireAuth={vi.fn()}
      />,
    );

    expect(screen.getAllByText('Simulador de Rotação').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Ciclo Fixo · 4 Turnos').length).toBeGreaterThan(0);

    await user.click(screen.getAllByRole('button', { name: 'Elite Knight' })[0]);
    expect(onChangeStats).toHaveBeenCalledWith(
      expect.objectContaining({ vocation: 'ek' }),
    );

    const levelInput = document.getElementById('d-attr-level') as HTMLInputElement;
    fireEvent.change(levelInput, { target: { value: '700' } });
    expect(onChangeStats).toHaveBeenCalledWith(
      expect.objectContaining({ level: 700 }),
    );

    await user.click(screen.getAllByRole('button', { name: 'Cenários (%)' })[0]);
    expect(onChangeStats).toHaveBeenCalledWith(
      expect.objectContaining({ pullScenarioMode: 'scenarios' }),
    );
  });

  it('detects 2s cooldown priority conflict in RubinOT RTC mode and auto-fixes order', async () => {
    const user = userEvent.setup();
    const activeChar = characterFromCombatStats(DEFAULT_COMBAT_STATS, 'rubinot', 1, 'MS RubinOT');

    renderWithI18n(
      <SpellDamageCalculator
        potions={DEFAULT_POTIONS}
        stats={{ ...DEFAULT_COMBAT_STATS, vocation: 'ms', aoeTargets: 8 }}
        serverPreset="rubinot"
        onChangeStats={vi.fn()}
        onResetStats={vi.fn()}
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
        simulations={[]}
        onSaveSimulation={vi.fn().mockResolvedValue(undefined)}
        onDeleteSimulation={vi.fn().mockResolvedValue(undefined)}
        onRequireAuth={vi.fn()}
      />,
    );

    expect(screen.getAllByText('RubinOT · 5 Magias + 2 Runas AoE').length).toBeGreaterThan(0);

    const slot0 = document.getElementById('d-rtc-spell-0') as HTMLSelectElement;
    const slot1 = document.getElementById('d-rtc-spell-1') as HTMLSelectElement;
    const min0 = document.getElementById('d-rtc-spell-min-0') as HTMLSelectElement;
    const min1 = document.getElementById('d-rtc-spell-min-1') as HTMLSelectElement;
    const prio0 = document.getElementById('d-rtc-spell-prio-0') as HTMLSelectElement;
    const prio1 = document.getElementById('d-rtc-spell-prio-1') as HTMLSelectElement;

    await user.selectOptions(slot0, 'ms-strike');
    await user.selectOptions(min0, '1');
    await user.selectOptions(prio0, '1');
    await user.selectOptions(slot1, 'ms-vis-hur');
    await user.selectOptions(min1, '1');
    await user.selectOptions(prio1, '2');

    expect(screen.getAllByText(/Alerta de conflito:/i).length).toBeGreaterThan(0);

    await user.click(screen.getAllByRole('button', { name: 'Corrigir ordem' })[0]);
    expect(screen.queryByText(/Alerta de conflito:/i)).not.toBeInTheDocument();
  });
});
