import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { SavedSimulationsBar } from '@/components/SavedSimulationsBar';
import { DEFAULT_FREE_PLAN, PLAN_LIMITS } from '@/lib/plans';
import { DEFAULT_COMBAT_STATS } from '@/lib/spells';
import type { SavedSimulation } from '@/lib/firebase/workspaceSync';
import { renderWithI18n } from '@/tests/test-utils';

describe('components/SavedSimulationsBar', () => {
  const combatSimA: SavedSimulation = {
    simId: 'combat_1',
    tool: 'combat',
    slotIndex: 1,
    title: 'Asura Wave',
    characterSlotId: 'slot_1',
    characterName: 'MS Principal',
    summaryMetric: '4.200 DPS',
    payload: {
      rotationMode: 'rtc',
      humanDelaySec: 0,
      aoeTargets: 8,
      monsterMitigationPct: 12,
      creaturePresetId: 'asura-mirror',
      elementSensitivities: DEFAULT_COMBAT_STATS.elementSensitivities,
      rotationIds: ['ms-vis-hur', 'ms-gfb'],
      runePrices: DEFAULT_COMBAT_STATS.runePrices,
      dpsAoe: 4200,
      totalGpPerHour: 180_000,
    },
  };

  const combatSimB: SavedSimulation = {
    ...combatSimA,
    simId: 'combat_2',
    slotIndex: 2,
    title: 'Cobra Bastion',
    summaryMetric: '5.100 DPS',
    payload: {
      ...combatSimA.payload,
      dpsAoe: 5100,
      totalGpPerHour: 210_000,
    },
  };

  it('requires authentication when signed out or opens plans when quota is reached', () => {
    const onRequireAuth = vi.fn();
    const onOpenPlans = vi.fn();

    renderWithI18n(
      <SavedSimulationsBar
        tool="combat"
        isSignedIn={false}
        plan={DEFAULT_FREE_PLAN}
        simulations={[]}
        selectedSimId={null}
        onSaveNew={vi.fn()}
        onOverwriteSelected={vi.fn()}
        onLoadSimulation={vi.fn()}
        onDeleteSimulation={vi.fn()}
        onRequireAuth={onRequireAuth}
        onOpenPlans={onOpenPlans}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Salvar nova/i }));
    expect(onRequireAuth).toHaveBeenCalledTimes(1);

    // Also check signed-in at free quota opens plans modal
    const { unmount } = renderWithI18n(
      <SavedSimulationsBar
        tool="combat"
        isSignedIn={true}
        plan={DEFAULT_FREE_PLAN}
        simulations={[combatSimA]}
        selectedSimId={null}
        onSaveNew={vi.fn()}
        onOverwriteSelected={vi.fn()}
        onLoadSimulation={vi.fn()}
        onDeleteSimulation={vi.fn()}
        onRequireAuth={onRequireAuth}
        onOpenPlans={onOpenPlans}
      />,
    );

    const saveButtons = screen.getAllByRole('button', { name: /Salvar Nova/i });
    fireEvent.click(saveButtons[saveButtons.length - 1]);
    expect(onOpenPlans).toHaveBeenCalledTimes(1);
    unmount();
  });

  it('saves, updates, loads, deletes, and compares two combat simulations side-by-side', async () => {
    const onSaveNew = vi.fn();
    const onOverwrite = vi.fn();
    const onLoad = vi.fn();
    const onDelete = vi.fn();

    renderWithI18n(
      <SavedSimulationsBar
        tool="combat"
        isSignedIn={true}
        plan={PLAN_LIMITS.pro}
        simulations={[combatSimA, combatSimB]}
        selectedSimId="combat_1"
        onSaveNew={onSaveNew}
        onOverwriteSelected={onOverwrite}
        onLoadSimulation={onLoad}
        onDeleteSimulation={onDelete}
        onRequireAuth={vi.fn()}
        onOpenPlans={vi.fn()}
      />,
    );

    fireEvent.change(screen.getByPlaceholderText(/Nome da simulação/i), {
      target: { value: 'Rotten Blood Burst' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Salvar Nova/i }));
    await waitFor(() => {
      expect(onSaveNew).toHaveBeenCalledWith('Rotten Blood Burst');
    });

    fireEvent.click(screen.getByRole('button', { name: /^Atualizar$/i }));
    await waitFor(() => {
      expect(onOverwrite).toHaveBeenCalledWith(combatSimA, 'Asura Wave');
    });

    // Open side-by-side comparator
    fireEvent.click(screen.getByRole('button', { name: /Comparar/i }));
    expect(screen.getByText(/\+900/)).toBeInTheDocument(); // 5100 - 4200 DPS delta

    // Load & Delete buttons
    fireEvent.click(screen.getAllByRole('button', { name: /Carregar/i })[0]);
    expect(onLoad).toHaveBeenCalledWith(combatSimA);

    fireEvent.click(screen.getAllByRole('button', { name: /Excluir/i })[1]);
    expect(onDelete).toHaveBeenCalledWith('combat_2');
  });
});
