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

describe('RealReportsHub · overflow confirmation (quota full, signed in)', () => {
  const renderHub = (
    overrides: Partial<React.ComponentProps<typeof RealReportsHub>>,
  ) => {
    const onCreateReport = vi.fn();
    const onOpenPlans = vi.fn();
    renderWithI18n(
      <RealReportsHub
        reports={[]}
        savedReportsCount={1}
        temporaryReportId={null}
        temporaryReportExpiresAtMs={null}
        temporaryReportExpired={false}
        onDismissExpiredNotice={vi.fn()}
        potions={DEFAULT_POTIONS}
        combatStats={{ ...DEFAULT_COMBAT_STATS, vocation: 'rp' }}
        serverPreset="rubinot"
        simulations={[]}
        isSignedIn={true}
        plan={PLAN_LIMITS.free}
        onRequireAuth={vi.fn()}
        onOpenPlans={onOpenPlans}
        onCreateReport={onCreateReport}
        onUpdateReport={vi.fn()}
        onDeleteReport={vi.fn()}
        onApplyToHunt={vi.fn()}
        {...overrides}
      />,
    );
    return { onCreateReport, onOpenPlans };
  };

  const mkReport = (title: string, createdAtMs: number) => ({
    ...createDemoRealReport(),
    title,
    createdAtMs,
  });

  it('Free: warns the oldest saved report will get a 30 min countdown, and only proceeds after confirming', async () => {
    const user = userEvent.setup();
    const { onCreateReport } = renderHub({
      reports: [mkReport('Hunt Antiga', 1000)],
    });

    await user.click(screen.getByRole('button', { name: 'Carregar Exemplo (Stonerefiner)' }));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent('Hunt Antiga');
    expect(dialog).toHaveTextContent('30 min');
    expect(onCreateReport).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(onCreateReport).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Carregar Exemplo (Stonerefiner)' }));
    await user.click(screen.getByRole('button', { name: 'Entendi, continuar' }));
    expect(onCreateReport).toHaveBeenCalledTimes(1);
  });

  it('Free: with a report already on the countdown, warns it will be deleted now', async () => {
    const user = userEvent.setup();
    const saved = mkReport('Hunt Salva', 2000);
    const temp = mkReport('Hunt Em Contagem', 1000);
    renderHub({
      reports: [saved, temp],
      temporaryReportId: temp.id,
      temporaryReportExpiresAtMs: Date.now() + 10 * 60 * 1000,
    });

    await user.click(screen.getByRole('button', { name: 'Importar Relatório' }));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent('Hunt Em Contagem');
    expect(dialog).toHaveTextContent('será apagado agora');
    expect(dialog).toHaveTextContent('Hunt Salva');

    await user.click(screen.getByRole('button', { name: 'Entendi, continuar' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('Pro: names the oldest report and offers to delete it, without any countdown or plans redirect', async () => {
    const user = userEvent.setup();
    const { onCreateReport, onOpenPlans } = renderHub({
      plan: PLAN_LIMITS.pro,
      savedReportsCount: 25,
      reports: [mkReport('Mais Nova', 3000), mkReport('Mais Antiga', 1000), mkReport('Meio', 2000)],
    });

    await user.click(screen.getByRole('button', { name: 'Carregar Exemplo (Stonerefiner)' }));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent('Mais Antiga');
    expect(dialog).not.toHaveTextContent('30 min');
    expect(onCreateReport).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Excluir o mais antigo e continuar' }));
    expect(onCreateReport).toHaveBeenCalledTimes(1);
    expect(onOpenPlans).not.toHaveBeenCalled();
  });

  it('shows no warning while there is free saved quota', async () => {
    const user = userEvent.setup();
    const { onCreateReport } = renderHub({
      plan: PLAN_LIMITS.pro,
      savedReportsCount: 3,
    });
    await user.click(screen.getByRole('button', { name: 'Carregar Exemplo (Stonerefiner)' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(onCreateReport).toHaveBeenCalledTimes(1);
  });
});

describe('RealReportsHub · side-by-side comparator order', () => {
  it('shows the most recent SESSION on the left (A), regardless of import order', async () => {
    const user = userEvent.setup();
    // The newer session (12:19) was imported FIRST; the older one (01:32) was imported last.
    const newerSession = {
      ...createDemoRealReport(),
      id: 'newer-session',
      title: 'Sessao Nova 12:19',
      sessionStart: '2026-12-12, 12:19:00',
      sessionEnd: '2026-12-12, 12:30:13',
      createdAtMs: 1000,
    };
    const olderSession = {
      ...createDemoRealReport(),
      id: 'older-session',
      title: 'Sessao Antiga 01:32',
      sessionStart: '2026-12-12, 01:21:35',
      sessionEnd: '2026-12-12, 01:32:09',
      createdAtMs: 2000,
    };

    renderWithI18n(
      <RealReportsHub
        reports={[olderSession, newerSession]}
        savedReportsCount={1}
        temporaryReportId={newerSession.id}
        temporaryReportExpiresAtMs={Date.now() + 20 * 60 * 1000}
        temporaryReportExpired={false}
        onDismissExpiredNotice={vi.fn()}
        potions={DEFAULT_POTIONS}
        combatStats={{ ...DEFAULT_COMBAT_STATS, vocation: 'rp' }}
        serverPreset="rubinot"
        simulations={[]}
        isSignedIn={true}
        plan={PLAN_LIMITS.free}
        onRequireAuth={vi.fn()}
        onOpenPlans={vi.fn()}
        onCreateReport={vi.fn()}
        onUpdateReport={vi.fn()}
        onDeleteReport={vi.fn()}
        onApplyToHunt={vi.fn()}
      />,
    );

    await user.click(screen.getAllByRole('button', { name: 'Comparador Lado a Lado' })[0]);

    expect(screen.getByLabelText('Relatório A (Base)')).toHaveValue('newer-session');
    expect(screen.getByLabelText('Relatório B (Comparado)')).toHaveValue('older-session');
  });
});
