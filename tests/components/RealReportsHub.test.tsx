import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RealReportsHub } from '@/components/RealReportsHub';
import type { CombatSimPayload, SavedSimulation } from '@/lib/firebase/workspaceSync';
import { PLAN_LIMITS } from '@/lib/plans';
import { DEFAULT_POTIONS } from '@/lib/potions';
import { createDemoRealReport } from '@/lib/realReports';
import { DEFAULT_COMBAT_STATS } from '@/lib/spells';
import { renderWithI18n } from '@/tests/test-utils';

const SAMPLE_HUNT_TXT = `Session data: From 2026-12-11, 21:06:21 to 2026-12-11, 21:16:21
Session: 00:10h
Raw XP Gain: 900,000
XP Gain: 1,350,000
Raw XP/h: 5,400,000
XP/h: 8,100,000
Loot: 240,000
Supplies: 60,000
Balance: 180,000
Damage: 450,000
Damage/h: 2,700,000
Healing: 95,000
Healing/h: 570,000
Killed Monsters:
  120x Stonerefiner
Looted Items:
  50x Platinum Coin`;

const SAMPLE_EXTRA_TXT = `Supplies
Gold Value: 60000
Great Mana Potion: 200
Damage
Total: 450000
Damage Types:
Physical: 300000
Holy: 150000`;

function makeCombatSim(): SavedSimulation<CombatSimPayload> {
  return {
    simId: 'combat_1',
    tool: 'combat',
    slotIndex: 1,
    title: 'RP Box Build',
    characterSlotId: 'slot_1',
    characterName: 'RP Main',
    summaryMetric: '3.200 DPS',
    payload: {
      rotationMode: 'rtc',
      rotationIds: ['rp-mas-san', 'rp-rune-ava'],
      humanDelaySec: 0,
      aoeTargets: 8,
      monsterMitigationPct: 10,
      creaturePresetId: 'asura-mirror',
      elementSensitivities: { ...DEFAULT_COMBAT_STATS.elementSensitivities },
      dpsAoe: 3200,
      totalGpPerHour: 95_000,
      manaGpPerHour: 65_000,
      runeGpPerHour: 30_000,
      runePrices: { ...DEFAULT_COMBAT_STATS.runePrices },
      characterSnapshot: {
        ...DEFAULT_COMBAT_STATS,
        vocation: 'rp',
        level: 400,
        distanceSkill: 118,
        magicLevel: 33,
      },
    },
    updatedAtMs: 1700000000000,
  };
}

describe('RealReportsHub', () => {
  it('loads demo report from empty state and imports valid Hunt + Extra analyser text', async () => {
    const user = userEvent.setup();
    const onCreateReport = vi.fn();

    renderWithI18n(
      <RealReportsHub
        reports={[]}
        savedReportsCount={0}
        temporaryReportId={null}
        temporaryReportExpiresAtMs={null}
        temporaryReportExpired={false}
        onDismissExpiredNotice={vi.fn()}
        potions={DEFAULT_POTIONS}
        combatStats={{ ...DEFAULT_COMBAT_STATS, vocation: 'rp' }}
        serverPreset="rubinot"
        simulations={[]}
        isSignedIn={true}
        plan={PLAN_LIMITS.pro}
        onRequireAuth={vi.fn()}
        onOpenPlans={vi.fn()}
        onCreateReport={onCreateReport}
        onUpdateReport={vi.fn()}
        onDeleteReport={vi.fn()}
        onApplyToHunt={vi.fn()}
      />,
    );

    expect(screen.getByText('Nenhum relatório real importado ainda')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Testar com Sessão de Exemplo' }));

    expect(onCreateReport).toHaveBeenCalledTimes(1);
    expect(onCreateReport.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        vocation: 'rp',
        linkedCombatChanged: false,
      }),
    );

    await user.click(screen.getByRole('button', { name: 'Importar Relatório' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    const huntInput = screen.getByLabelText('Ou cole aqui o texto / JSON do Hunt Analyser');
    fireEvent.change(huntInput, { target: { value: 'invalid report text' } });
    expect(
      screen.getByText(
        'Não reconhecemos um relatório válido do Hunt Analyser. Cole o JSON ou texto completo.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Salvar Relatório' })).toBeDisabled();

    fireEvent.change(huntInput, { target: { value: SAMPLE_HUNT_TXT } });
    expect(screen.getByText(/Sessão lida com sucesso:/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Salvar Relatório' })).toBeEnabled();

    const extraInput = screen.getByLabelText('Cole o bloco de Supplies / Damage / Healing');
    fireEvent.change(extraInput, { target: { value: SAMPLE_EXTRA_TXT } });
    await user.click(screen.getByRole('button', { name: 'Extrair Dados do Texto' }));

    await user.click(screen.getByRole('button', { name: 'Salvar Relatório' }));

    expect(onCreateReport).toHaveBeenCalledTimes(2);
    expect(onCreateReport.mock.calls[1][0]).toEqual(
      expect.objectContaining({
        durationSeconds: 600,
        xpGain: 1_350_000,
        analyserExtra: expect.objectContaining({
          goldValue: 60_000,
          damageByElement: expect.objectContaining({
            Physical: 300_000,
            Holy: 150_000,
          }),
        }),
      }),
    );
  });

  it('inspects report tabs, applies metrics to Hunt Evaluator, links simulation, and deletes report', async () => {
    const user = userEvent.setup();
    const demo = createDemoRealReport();
    const combatSim = makeCombatSim();
    const onApplyToHunt = vi.fn();
    const onUpdateReport = vi.fn();
    const onDeleteReport = vi.fn();

    renderWithI18n(
      <RealReportsHub
        reports={[demo]}
        savedReportsCount={1}
        temporaryReportId={null}
        temporaryReportExpiresAtMs={null}
        temporaryReportExpired={false}
        onDismissExpiredNotice={vi.fn()}
        potions={DEFAULT_POTIONS}
        combatStats={{ ...DEFAULT_COMBAT_STATS, vocation: 'rp' }}
        serverPreset="rubinot"
        simulations={[combatSim]}
        isSignedIn={true}
        plan={PLAN_LIMITS.pro}
        onRequireAuth={vi.fn()}
        onOpenPlans={vi.fn()}
        onCreateReport={vi.fn()}
        onUpdateReport={onUpdateReport}
        onDeleteReport={onDeleteReport}
        onApplyToHunt={onApplyToHunt}
      />,
    );

    await user.click(
      screen.getByRole('button', { name: 'Aplicar números reais no Avaliador de Hunt' }),
    );
    expect(onApplyToHunt).toHaveBeenCalledWith(demo);
    expect(
      screen.getByText('Métricas reais enviadas ao Avaliador de Hunt.'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Supplies & Elementos' }));
    expect(screen.getByText('Dano Real por Elemento (Impact Analyser)')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Comparar Simulações' }));
    await user.selectOptions(
      screen.getByLabelText('Simulação de Combate (Dano & Rotação)'),
      combatSim.simId,
    );
    expect(onUpdateReport).toHaveBeenCalledWith(
      expect.objectContaining({
        id: demo.id,
        linkedCombatSimId: combatSim.simId,
        linkedCombatChanged: true,
      }),
    );

    await user.click(screen.getByRole('button', { name: 'Excluir relatório' }));
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(onDeleteReport).toHaveBeenCalledWith(demo.id);
  });
});
