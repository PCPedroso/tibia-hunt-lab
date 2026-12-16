import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HuntEvaluator } from '@/components/HuntEvaluator';
import { characterFromCombatStats } from '@/lib/characters';
import type { CombatSimPayload, SavedSimulation } from '@/lib/firebase/workspaceSync';
import { HUNT_CREATURE_PRESETS } from '@/lib/hunts';
import { PLAN_LIMITS } from '@/lib/plans';
import { DEFAULT_POTIONS } from '@/lib/potions';
import { DEFAULT_COMBAT_STATS } from '@/lib/spells';
import { renderWithI18n } from '@/tests/test-utils';

function makeCombatSimulation(): SavedSimulation<CombatSimPayload> {
  return {
    simId: 'combat_1',
    tool: 'combat',
    slotIndex: 1,
    title: 'MS Asura Build',
    characterSlotId: 'slot_1',
    characterName: 'Main MS',
    summaryMetric: '4.500 DPS',
    payload: {
      rotationMode: 'rtc',
      rotationIds: ['ms-mas-flam', 'ms-vis-hur', 'ms-rune-gfb'],
      humanDelaySec: 0,
      aoeTargets: 8,
      monsterMitigationPct: 10,
      creaturePresetId: 'asura-mirror',
      elementSensitivities: { ...DEFAULT_COMBAT_STATS.elementSensitivities },
      dpsAoe: 4500,
      totalGpPerHour: 120_000,
      manaGpPerHour: 90_000,
      runeGpPerHour: 30_000,
      runePrices: { ...DEFAULT_COMBAT_STATS.runePrices },
      characterSnapshot: {
        ...DEFAULT_COMBAT_STATS,
        vocation: 'ms',
        level: 650,
        magicLevel: 120,
      },
    },
    updatedAtMs: 1700000000000,
  };
}

describe('HuntEvaluator', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('applies creature preset combat matrix and updates cap sufficiency indicator', async () => {
    const user = userEvent.setup();
    const onChangeCombatStats = vi.fn();
    const activeChar = characterFromCombatStats(DEFAULT_COMBAT_STATS, 'global', 1, 'Main MS');

    renderWithI18n(
      <HuntEvaluator
        potions={DEFAULT_POTIONS}
        combatStats={DEFAULT_COMBAT_STATS}
        onChangeCombatStats={onChangeCombatStats}
        onOpenCombat={vi.fn()}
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

    const cobraPreset = HUNT_CREATURE_PRESETS.find((p) => p.id === 'cobra-bastion')!;
    await user.click(screen.getByRole('button', { name: cobraPreset.name }));

    expect(screen.getByLabelText('Nome da Hunt / Spot')).toHaveValue(cobraPreset.name);
    expect(onChangeCombatStats).toHaveBeenCalledWith(
      expect.objectContaining({
        aoeTargets: cobraPreset.aoeTargets,
        monsterMitigationPct: cobraPreset.monsterMitigationPct,
        elementSensitivities: cobraPreset.elementSensitivities,
      }),
    );

    fireEvent.change(screen.getByLabelText('Duração da Hunt (min)'), {
      target: { value: '600' },
    });
    fireEvent.change(screen.getByLabelText('Cap Livre (oz)'), {
      target: { value: '50' },
    });
    expect(
      screen.getByText('Cap insuficiente para manter toda a duração sem reabastecer.'),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Duração da Hunt (min)'), {
      target: { value: '30' },
    });
    fireEvent.change(screen.getByLabelText('Cap Livre (oz)'), {
      target: { value: '20000' },
    });
    expect(
      screen.getByText('Cap suficiente para toda a sessão planejada.'),
    ).toBeInTheDocument();
  });

  it('links a saved combat simulation snapshot and navigates to combat simulator', async () => {
    const user = userEvent.setup();
    const onOpenCombat = vi.fn();
    const activeChar = characterFromCombatStats(DEFAULT_COMBAT_STATS, 'global', 1, 'Main MS');
    const combatSim = makeCombatSimulation();

    renderWithI18n(
      <HuntEvaluator
        potions={DEFAULT_POTIONS}
        combatStats={DEFAULT_COMBAT_STATS}
        onChangeCombatStats={vi.fn()}
        onOpenCombat={onOpenCombat}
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
        simulations={[combatSim]}
        onSaveSimulation={vi.fn().mockResolvedValue(undefined)}
        onDeleteSimulation={vi.fn().mockResolvedValue(undefined)}
        onRequireAuth={vi.fn()}
      />,
    );

    await user.selectOptions(
      screen.getByLabelText('Fonte de Rotação & Build (RTC Caster)'),
      combatSim.simId,
    );

    expect(screen.getByText(/Usando build salva "MS Asura Build"/i)).toBeInTheDocument();
    expect(screen.getByText('Atributos salvos na build (Bloco A)')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Ajustar rotação' }));
    expect(onOpenCombat).toHaveBeenCalledTimes(1);
  });

  it('reads equipped consumable ring/amulet hourly cost from localStorage and syncs to extraCostPerHourGp', async () => {
    const user = userEvent.setup();
    const activeChar = characterFromCombatStats(DEFAULT_COMBAT_STATS, 'global', 1, 'Main MS');
    window.localStorage.setItem(
      'thl-equipment-loadouts-v1',
      JSON.stringify({
        [activeChar.slotId]: {
          slots: {
            ring: { itemId: 'prismatic_ring', tier: 0, imbuements: [] },
          },
          baseline: {
            extraArmor: 0,
            extraPhysicalPct: 0,
            extraElementalPct: {},
            extraDefenseMitigationPct: 0,
            extraWeightOz: 0,
          },
          updatedAtMs: 1700000000000,
        },
      }),
    );

    renderWithI18n(
      <HuntEvaluator
        potions={DEFAULT_POTIONS}
        combatStats={DEFAULT_COMBAT_STATS}
        onChangeCombatStats={vi.fn()}
        onOpenCombat={vi.fn()}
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

    expect(screen.getByText(/Acessórios do set \(Prismatic Ring\)/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Usar custo/h do set' }));

    const extraInput = screen.getByLabelText('Imbuements & Extras / h (gp)') as HTMLInputElement;
    expect(extraInput.value).toBe('45000');
  });
});
