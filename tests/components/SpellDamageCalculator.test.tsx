import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SpellDamageCalculator } from '@/components/SpellDamageCalculator';
import { characterFromCombatStats } from '@/lib/characters';
import { PLAN_LIMITS } from '@/lib/plans';
import { DEFAULT_POTIONS } from '@/lib/potions';
import { type CharacterCombatStats, DEFAULT_COMBAT_STATS } from '@/lib/spells';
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

  it('allows smooth editing of Melee Skill, Server Scale, and Mitigation without jumping on keystrokes', async () => {
    const user = userEvent.setup();
    const activeChar = characterFromCombatStats(
      { ...DEFAULT_COMBAT_STATS, vocation: 'ek', meleeSkill: 102, serverMultiplierPct: 100 },
      'rubinot',
      1,
      'EK Main',
    );

    function StatefulCalculator() {
      const [stats, setStats] = useState<CharacterCombatStats>({
        ...DEFAULT_COMBAT_STATS,
        vocation: 'ek',
        meleeSkill: 102,
        monsterMitigationPct: 0.88,
        serverMultiplierPct: 100,
      });

      return (
        <SpellDamageCalculator
          potions={DEFAULT_POTIONS}
          stats={stats}
          serverPreset="rubinot"
          onChangeStats={setStats}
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
        />
      );
    }

    renderWithI18n(<StatefulCalculator />);

    const meleeInput = document.getElementById('d-attr-melee') as HTMLInputElement;
    expect(meleeInput.value).toBe('102');
    await user.clear(meleeInput);
    expect(meleeInput.value).toBe('');
    await user.type(meleeInput, '8');
    expect(meleeInput.value).toBe('8');
    await user.type(meleeInput, '5');
    expect(meleeInput.value).toBe('85');

    const srvInput = document.getElementById('d-attr-srv') as HTMLInputElement;
    await user.clear(srvInput);
    expect(srvInput.value).toBe('');
    await user.type(srvInput, '150');
    expect(srvInput.value).toBe('150');

    const mitInput = document.getElementById('d-attr-mit') as HTMLInputElement;
    await user.clear(mitInput);
    await user.type(mitInput, '1,25');
    expect(mitInput.value).toBe('1,25');
    await user.tab();
    expect(mitInput.value).toBe('1.25');
  });

  it('filters spells and runes by query and allows clearing the empty state', async () => {
    const user = userEvent.setup();
    const activeChar = characterFromCombatStats(DEFAULT_COMBAT_STATS, 'rubinot', 1, 'RP Main');

    renderWithI18n(
      <SpellDamageCalculator
        potions={DEFAULT_POTIONS}
        stats={{ ...DEFAULT_COMBAT_STATS, vocation: 'rp', level: 328 }}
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

    const searchInputs = screen.getAllByPlaceholderText('Filtrar magia ou runa...');
    const desktopSearch = searchInputs[searchInputs.length - 1]!;
    await user.type(desktopSearch, 'Avalanche');
    expect(screen.getAllByText('Avalanche Rune').length).toBeGreaterThan(0);

    await user.clear(desktopSearch);
    await user.type(desktopSearch, 'zzzznonexistent');
    expect(screen.getAllByText('Nenhuma magia ou runa encontrada.').length).toBeGreaterThan(0);

    const clearButtons = screen.getAllByRole('button', { name: 'Limpar filtro' });
    await user.click(clearButtons[clearButtons.length - 1]!);
    expect(screen.queryByText('Nenhuma magia ou runa encontrada.')).not.toBeInTheDocument();
  });
});

