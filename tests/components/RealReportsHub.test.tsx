import { readFileSync } from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RealReportsHub } from '@/components/RealReportsHub';
import { IMPORT_TOUR_STORAGE_KEY } from '@/components/ImportReportTour';
import type { CombatSimPayload, SavedSimulation } from '@/lib/firebase/workspaceSync';
import { clearClientCreatureCache } from '@/lib/creatureCache';
import type { CreatureBestiaryInfo } from '@/lib/creatures';
import { PLAN_LIMITS } from '@/lib/plans';
import { DEFAULT_POTIONS } from '@/lib/potions';
import { buildAnalyserExtra, readAnalyserCapture } from '@/lib/analyserImage';
import * as analyserImageDecode from '@/lib/analyserImageDecode';
import type { CharacterProfile } from '@/lib/characters';
import { createDemoRealReport, type RealHuntReport } from '@/lib/realReports';
import { DEFAULT_COMBAT_STATS } from '@/lib/spells';
import { renderWithI18n } from '@/tests/test-utils';

const MOCK_CREATURES_DB: Record<string, CreatureBestiaryInfo> = {
  'exotic bat': {
    name: 'Exotic Bat',
    canonicalName: 'Exotic Bat',
    hp: 1500,
    exp: 1200,
    armor: 28,
    mitigationPct: 1.9,
    maxDmg: 240,
    bestiaryClass: 'Mammal',
    bestiaryLevel: 'Medium',
    bestiaryKills: 1000,
    charmPoints: 25,
    elements: {
      Physical: 100,
      Earth: 70,
      Fire: 110,
      Death: 100,
      Energy: 100,
      Holy: 100,
      Ice: 100,
      Healing: 100,
    },
    source: 'tibiawiki',
    fetchedAtMs: 1700000000000,
  },
  'exotic cave spider': {
    name: 'Exotic Cave Spider',
    canonicalName: 'Exotic Cave Spider',
    hp: 1900,
    exp: 1400,
    armor: 32,
    mitigationPct: 2.4,
    maxDmg: 310,
    bestiaryClass: 'Vermin',
    bestiaryLevel: 'Medium',
    bestiaryKills: 1000,
    charmPoints: 25,
    elements: {
      Physical: 100,
      Earth: 0,
      Fire: 110,
      Death: 100,
      Energy: 100,
      Holy: 100,
      Ice: 100,
      Healing: 100,
    },
    source: 'tibiawiki',
    fetchedAtMs: 1700000000000,
  },
};

beforeEach(() => {
  localStorage.setItem(IMPORT_TOUR_STORAGE_KEY, '1');
  clearClientCreatureCache();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const urlStr = String(input);
      const parsed = new URL(urlStr, 'http://localhost:3000');
      const rawNames = (parsed.searchParams.get('names') ?? '')
        .split(',')
        .map((n) => n.trim().toLowerCase())
        .filter(Boolean);
      const creatures: Record<string, CreatureBestiaryInfo> = {};
      for (const key of rawNames) {
        if (MOCK_CREATURES_DB[key]) {
          creatures[key] = MOCK_CREATURES_DB[key];
        }
      }
      return {
        ok: true,
        json: async () => ({ creatures, partial: false }),
      } as Response;
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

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

vi.mock('@/lib/analyserImageDecode', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/analyserImageDecode')>();
  return {
    ...actual,
    // jsdom não tem canvas: decodifica o PNG do fixture com pngjs.
    decodePrintBlob: async (blob: Blob) => {
      const png = PNG.sync.read(Buffer.from(await blob.arrayBuffer()));
      return { width: png.width, height: png.height, data: png.data };
    },
  };
});

const analyserPrint = () =>
  new File(
    [new Uint8Array(readFileSync(path.join(__dirname, '..', 'fixtures', 'analyser', 'osordep-168-left.png')))],
    'Osordep_Pala_168_2026-12-13_16-02-02.png',
    { type: 'image/png' },
  );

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
  it('loads demo report from empty state and imports a valid Hunt report + Extra analyser data read from a game screenshot', async () => {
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
    expect(screen.queryByRole('button', { name: 'Testar com Sessão de Exemplo' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Carregar Exemplo (Stonerefiner)' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Como obter JSON e Print' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Importar Relatório' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Importar Relatório de Hunt' })).toBeInTheDocument();

    const huntInput = screen.getByLabelText('Ou cole aqui o texto / JSON do Hunt Analyser');
    expect(huntInput).toHaveAttribute('readonly');
    expect(
      screen.queryByText(/Composição Vinculada/i),
    ).not.toBeInTheDocument();
    fireEvent.paste(huntInput, {
      clipboardData: { getData: () => 'invalid report text' },
    });
    expect(
      screen.getByText(
        'Não reconhecemos um relatório válido do Hunt Analyser. Cole o JSON ou texto completo.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Salvar Relatório' })).toBeDisabled();

    fireEvent.paste(huntInput, {
      clipboardData: { getData: () => SAMPLE_HUNT_TXT },
    });
    expect(screen.getByText(/Sessão lida com sucesso:/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Salvar Relatório' })).toBeEnabled();

    // Dados extras: leitura de um print nativo do jogo (ADR-11), conferida contra o relatório acima.
    await user.upload(screen.getByTestId('analyser-print-input'), analyserPrint());
    expect(await screen.findByText(/Os Supplies do print diferem dos do relatório importado/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Usar estes dados' }));
    expect(screen.getByText(/Print lido! Confira os valores abaixo/)).toBeInTheDocument();
    // os campos manuais já vêm preenchidos para revisão/ajuste
    expect(screen.getByLabelText('Gold Value (Loot Analyser)')).toHaveValue(82_900);

    await user.click(screen.getByRole('button', { name: 'Salvar Relatório' }));

    expect(onCreateReport).toHaveBeenCalledTimes(1);
    expect(onCreateReport.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        durationSeconds: 600,
        xpGain: 1_350_000,
        analyserExtra: expect.objectContaining({
          sourceMode: 'ocr',
          goldValue: 69_228,
          lootGoldValue: 82_900,
          damageReceivedTotal: 139_709,
          damageByElement: expect.objectContaining({
            Physical: 242_904,
            Holy: 175_476,
            Fire: 21_241,
          }),
        }),
      }),
    );
  });

  it('uses the data read from a print: sustain (healing ÷ damage received), priced supplies and elements', async () => {
    const user = userEvent.setup();
    const png = PNG.sync.read(readFileSync(path.join(__dirname, '..', 'fixtures', 'analyser', 'osordep-168-left.png')));
    const capture = readAnalyserCapture({ width: png.width, height: png.height, data: png.data });
    const extra = buildAnalyserExtra(capture, ['Great Spirit Potion', 'Great Mana Potion', 'Ham', 'Brown Mushroom']);
    const report = { ...createDemoRealReport(), analyserExtra: extra };

    renderWithI18n(
      <RealReportsHub
        reports={[report]}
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
        plan={PLAN_LIMITS.pro}
        onRequireAuth={vi.fn()}
        onOpenPlans={vi.fn()}
        onCreateReport={vi.fn()}
        onUpdateReport={vi.fn()}
        onDeleteReport={vi.fn()}
        onApplyToHunt={vi.fn()}
      />,
    );

    // 134.553 de cura ÷ 139.709 de dano recebido ≈ 96%
    expect(screen.getByText('Cura ÷ dano recebido')).toBeInTheDocument();
    expect(screen.getByText('96%')).toBeInTheDocument();
    expect(screen.getByText('Dano recebido (Input Analyser)')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Supplies & Elementos' }));
    expect(screen.getByText('Dano Real por Elemento (Impact Analyser)')).toBeInTheDocument();
    expect(screen.getByText('Brown Mushroom')).toBeInTheDocument();
    expect(screen.getByText('Great Mana Potion')).toBeInTheDocument();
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
    renderHub({
      reports: [mkReport('Hunt Antiga', 1000)],
    });

    await user.click(screen.getByRole('button', { name: 'Importar Relatório' }));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent('Hunt Antiga');
    expect(dialog).toHaveTextContent('30 min');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Importar Relatório' }));
    await user.click(screen.getByRole('button', { name: 'Entendi, continuar' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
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
    const { onOpenPlans } = renderHub({
      plan: PLAN_LIMITS.pro,
      savedReportsCount: 25,
      reports: [mkReport('Mais Nova', 3000), mkReport('Mais Antiga', 1000), mkReport('Meio', 2000)],
    });

    await user.click(screen.getByRole('button', { name: 'Importar Relatório' }));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent('Mais Antiga');
    expect(dialog).not.toHaveTextContent('30 min');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Excluir o mais antigo e continuar' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(onOpenPlans).not.toHaveBeenCalled();
  });

  it('shows no warning while there is free saved quota', async () => {
    const user = userEvent.setup();
    renderHub({
      plan: PLAN_LIMITS.pro,
      savedReportsCount: 3,
    });
    await user.click(screen.getByRole('button', { name: 'Importar Relatório' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});

describe('RealReportsHub · side-by-side comparator order', () => {
  it('defaults to penultimate session in A and most recent session in B, and formats negative GP deltas with sign', async () => {
    const user = userEvent.setup();
    // The newer session (12:19) was imported FIRST; the older one (01:32) was imported last.
    const newerSession = {
      ...createDemoRealReport(),
      id: 'newer-session',
      title: 'Sessao Nova 12:19',
      sessionStart: '2026-12-12, 12:19:00',
      sessionEnd: '2026-12-12, 12:30:13',
      durationSeconds: 3600,
      xpGain: 1_500_000,
      rawXpGain: 1_000_000,
      loot: 400_000,
      supplies: 500_000,
      balance: -100_000,
      createdAtMs: 1000,
    };
    const olderSession = {
      ...createDemoRealReport(),
      id: 'older-session',
      title: 'Sessao Antiga 01:32',
      sessionStart: '2026-12-12, 01:21:35',
      sessionEnd: '2026-12-12, 01:32:09',
      durationSeconds: 3600,
      xpGain: 1_200_000,
      rawXpGain: 800_000,
      loot: 600_000,
      supplies: 450_000,
      balance: 150_000,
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

    expect(screen.getByLabelText('Relatório A (Base)')).toHaveValue('older-session');
    expect(screen.getByLabelText('Relatório B (Comparado)')).toHaveValue('newer-session');
    // Negative loot/balance/cost-per-1kk deltas and negative balance cell must not clamp to 0 gp
    expect(screen.getByText('-200,0k/h (-33.3%)')).toBeInTheDocument();
    expect(screen.getByText('-250,0k/h (-166.7%)')).toBeInTheDocument();
    expect(screen.getByText('-100,0k/h')).toBeInTheDocument();
  });
});

describe('RealReportsHub · bestiary audit & rotation advisor', () => {
  it('enriches killed monsters from cached wiki data, flags Earth immunity, and applies hunt matrix to combat', async () => {
    const user = userEvent.setup();
    const onApplyCombatSuggestion = vi.fn();

    const exoticReport: RealHuntReport = {
      ...createDemoRealReport(),
      id: 'exotic-cave-report',
      title: 'Exotic Cave',
      vocation: 'ed',
      durationSeconds: 600,
      damage: 250_000,
      rawXpGain: 195_000,
      killedMonsters: [
        { name: 'Exotic Bat', count: 84 },
        { name: 'Exotic Cave Spider', count: 66 },
      ],
      linkedCombatSimId: 'combat_ed_earth',
      linkedCombatChanged: false,
    };

    const edCombatSim: SavedSimulation<CombatSimPayload> = {
      simId: 'combat_ed_earth',
      tool: 'combat',
      slotIndex: 1,
      title: 'ED Earth/Ice Build',
      characterSlotId: 'slot_1',
      characterName: 'Druid Main',
      summaryMetric: '2.500 DPS',
      payload: {
        rotationMode: 'rtc',
        rotationIds: ['ed-tera-hur', 'ed-frigo-hur', 'ed-gfb'],
        humanDelaySec: 0,
        aoeTargets: 8,
        monsterMitigationPct: 10,
        creaturePresetId: 'custom',
        elementSensitivities: { ...DEFAULT_COMBAT_STATS.elementSensitivities },
        dpsAoe: 2500,
        totalGpPerHour: 120_000,
        manaGpPerHour: 80_000,
        runeGpPerHour: 40_000,
        runePrices: { ...DEFAULT_COMBAT_STATS.runePrices },
        characterSnapshot: {
          ...DEFAULT_COMBAT_STATS,
          vocation: 'ed',
          level: 300,
          magicLevel: 95,
        },
      },
      updatedAtMs: 1700000000000,
    };

    renderWithI18n(
      <RealReportsHub
        reports={[exoticReport]}
        savedReportsCount={1}
        temporaryReportId={null}
        temporaryReportExpiresAtMs={null}
        temporaryReportExpired={false}
        onDismissExpiredNotice={vi.fn()}
        potions={DEFAULT_POTIONS}
        combatStats={{ ...DEFAULT_COMBAT_STATS, vocation: 'ed', level: 300, magicLevel: 95 }}
        serverPreset="rubinot"
        simulations={[edCombatSim]}
        isSignedIn={true}
        plan={PLAN_LIMITS.pro}
        onRequireAuth={vi.fn()}
        onOpenPlans={vi.fn()}
        onCreateReport={vi.fn()}
        onUpdateReport={vi.fn()}
        onDeleteReport={vi.fn()}
        onApplyToHunt={vi.fn()}
        onApplyCombatSuggestion={onApplyCombatSuggestion}
      />,
    );

    await user.click(screen.getByRole('tab', { name: 'Criaturas & Loot' }));

    await waitFor(() => {
      expect(screen.getByText('Bestiário & Auditoria da Hunt (Cache)')).toBeInTheDocument();
      expect(screen.getByText(/1\.500 HP · 1\.200 XP/)).toBeInTheDocument();
    });
    expect(screen.getAllByText('Fire 110%').length).toBeGreaterThan(0);
    expect(screen.getByText('Earth 0%')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Comparar Simulações' }));

    await waitFor(() => {
      expect(
        screen.getByText('Sugestão de Dano & Rotação para esta Hunt'),
      ).toBeInTheDocument();
    });
    expect(screen.getByText(/Terra Wave usa Earth \(35% efetivo\)/)).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', {
        name: 'Aplicar matriz e rotação no Dano & Rotação',
      }),
    );

    expect(onApplyCombatSuggestion).toHaveBeenCalledTimes(1);
    expect(onApplyCombatSuggestion).toHaveBeenCalledWith(
      expect.objectContaining({
        weightedMitigationPct: 2.15,
        weightedElements: expect.objectContaining({
          Fire: 110,
          Earth: 35,
        }),
      }),
      exoticReport,
    );
  });
});

describe('RealReportsHub · graphical report comparison', () => {
  const makeRpArrowReport = (opts: {
    id: string;
    title: string;
    sessionStart: string;
    sessionEnd: string;
    supplies: number;
    loot: number;
    xpGain: number;
    arrowName: string;
    arrowCount: number;
  }): RealHuntReport => ({
    ...createDemoRealReport(),
    id: opts.id,
    title: opts.title,
    vocation: 'rp',
    sessionStart: opts.sessionStart,
    sessionEnd: opts.sessionEnd,
    sessionLengthRaw: '01:00h',
    durationSeconds: 3600,
    xpGain: opts.xpGain,
    rawXpGain: Math.round(opts.xpGain / 1.5),
    xpHourGame: opts.xpGain,
    rawXpHourGame: Math.round(opts.xpGain / 1.5),
    loot: opts.loot,
    supplies: opts.supplies,
    balance: opts.loot - opts.supplies,
    damage: 7_200_000,
    damageHourGame: 7_200_000,
    analyserExtra: {
      suppliesUsed: [
        { name: opts.arrowName, count: opts.arrowCount },
        { name: 'Great Spirit Potion', count: 350 },
        { name: 'Avalanche Rune', count: 200 },
        { name: 'Brown Mushroom', count: 40 },
      ],
      damageByElement: { Physical: 60, Holy: 40 },
    },
  });

  const renderThreeRpReports = () => {
    const repCrystalline = makeRpArrowReport({
      id: 'rp-crystal',
      title: 'Asura · Crystalline Arrow',
      sessionStart: '2026-12-16, 10:00:00',
      sessionEnd: '2026-12-16, 11:00:00',
      supplies: 110_000,
      loot: 420_000,
      xpGain: 3_600_000,
      arrowName: 'Crystalline Arrow',
      arrowCount: 1500,
    });
    const repBurst = makeRpArrowReport({
      id: 'rp-burst',
      title: 'Asura · Burst Arrow',
      sessionStart: '2026-12-17, 10:00:00',
      sessionEnd: '2026-12-17, 11:00:00',
      supplies: 95_000,
      loot: 380_000,
      xpGain: 3_300_000,
      arrowName: 'Burst Arrow',
      arrowCount: 1500,
    });
    const repDiamond = makeRpArrowReport({
      id: 'rp-diamond',
      title: 'Asura · Diamond Arrow',
      sessionStart: '2026-12-18, 10:00:00',
      sessionEnd: '2026-12-18, 11:00:00',
      supplies: 250_000,
      loot: 460_000,
      xpGain: 4_500_000,
      arrowName: 'Diamond Arrow',
      arrowCount: 1500,
    });

    renderWithI18n(
      <RealReportsHub
        reports={[repCrystalline, repBurst, repDiamond]}
        savedReportsCount={3}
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
        onCreateReport={vi.fn()}
        onUpdateReport={vi.fn()}
        onDeleteReport={vi.fn()}
        onApplyToHunt={vi.fn()}
      />,
    );
  };

  it('opens graphical report, selects multiple reports, highlights arrow cost driver, and switches focus/scales', async () => {
    const user = userEvent.setup();
    renderThreeRpReports();

    await user.click(screen.getByRole('button', { name: 'Relatório Gráfico' }));

    expect(
      await screen.findByRole('region', {
        name: 'Relatório Gráfico Comparativo de Hunts',
      }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('3 selecionado(s)')).toBeInTheDocument();
    expect(screen.getByText('3 / 6')).toBeInTheDocument();

    // Diamond Arrow must appear as top driver card and inside the supply item X-ray
    expect(screen.getByText('Maior Impacto nos Supplies')).toBeInTheDocument();
    expect(screen.getAllByText('Diamond Arrow').length).toBeGreaterThan(0);

    // Picker drawer starts collapsed so charts stay above the fold
    expect(
      screen.queryByPlaceholderText('Buscar por data, nome ou criatura...'),
    ).not.toBeInTheDocument();

    // Quick preset: Últimos 2 drops selection to 2 reports
    await user.click(screen.getByRole('button', { name: 'Últimos 2' }));
    expect(screen.getByText('2 / 6')).toBeInTheDocument();

    // Open collapsible picker drawer and inspect checkboxes
    await user.click(screen.getByRole('button', { name: 'Selecionar hunts (3)' }));
    expect(screen.getByRole('checkbox', { name: 'Asura · Diamond Arrow' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Asura · Burst Arrow' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Asura · Crystalline Arrow' })).not.toBeChecked();

    // Search filters rows cleanly
    const searchInput = screen.getByPlaceholderText('Buscar por data, nome ou criatura...');
    await user.type(searchInput, 'Crystal');
    expect(screen.getByRole('checkbox', { name: 'Asura · Crystalline Arrow' })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Asura · Burst Arrow' })).not.toBeInTheDocument();
    await user.clear(searchInput);

    // Unchecking one leaves < 2 selected and shows guard state
    await user.click(screen.getByRole('checkbox', { name: 'Asura · Burst Arrow' }));
    expect(screen.getByText('1 / 6')).toBeInTheDocument();
    expect(
      screen.getByText('Selecione pelo menos 2 relatórios salvos'),
    ).toBeInTheDocument();

    // Restore all 3 via Últimos 3 and close drawer via Concluir
    await user.click(screen.getByRole('button', { name: 'Últimos 3' }));
    expect(screen.getByText('3 / 6')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Concluir' }));
    expect(
      screen.queryByPlaceholderText('Buscar por data, nome ou criatura...'),
    ).not.toBeInTheDocument();

    // Toggle supply scale to 100% and switch baseline
    await user.click(screen.getByRole('button', { name: 'Proporção 100%' }));
    const setBaselineButtons = screen.getAllByRole('button', { name: 'Definir base' });
    await user.click(setBaselineButtons[0]);

    // Filter focus tabs & verify top-3 cap in Raio-X Item a Item
    await user.click(screen.getByRole('tab', { name: 'Supplies' }));
    expect(
      screen.getByText('Composição dos Supplies por Categoria'),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('Economia por Hora · Loot vs. Supplies vs. Saldo'),
    ).not.toBeInTheDocument();
    expect(screen.getAllByText('Diamond Arrow').length).toBeGreaterThan(0);
    expect(screen.getByText('Crystalline Arrow')).toBeInTheDocument();
    expect(screen.getByText('Burst Arrow')).toBeInTheDocument();
    // 4th+ items (unchanged across hunts) are omitted when capped to top 3
    expect(screen.queryByText('Great Spirit Potion')).not.toBeInTheDocument();
    expect(screen.queryByText('Avalanche Rune')).not.toBeInTheDocument();
    expect(screen.queryByText('Brown Mushroom')).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'XP & Eficiência' }));
    expect(
      screen.getByText('Custo-Benefício · XP/h, Custo/1kk XP e DPS Real'),
    ).toBeInTheDocument();
  });
});

describe('RealReportsHub · inline report renaming', () => {
  it('renames a report inline from the saved list pencil icon and from the detail header pencil icon', async () => {
    const user = userEvent.setup();
    const onUpdateReport = vi.fn();
    const report: RealHuntReport = {
      ...createDemoRealReport(),
      id: 'rep-glooth',
      title: 'Glooth Bandit · 2026-12-18',
    };

    renderWithI18n(
      <RealReportsHub
        reports={[report]}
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
        plan={PLAN_LIMITS.pro}
        onRequireAuth={vi.fn()}
        onOpenPlans={vi.fn()}
        onCreateReport={vi.fn()}
        onUpdateReport={onUpdateReport}
        onDeleteReport={vi.fn()}
        onApplyToHunt={vi.fn()}
      />,
    );

    // 1. Rename via sidebar card pencil icon
    await user.click(
      screen.getByRole('button', {
        name: 'Renomear relatório: Glooth Bandit · 2026-12-18',
      }),
    );
    const listInput = screen.getByLabelText('Novo nome do relatório');
    await user.clear(listInput);
    await user.type(listInput, 'Glooth Bandit · Burst Arrow{Enter}');

    expect(onUpdateReport).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'rep-glooth',
        title: 'Glooth Bandit · Burst Arrow',
      }),
    );

    // 2. Cancel rename on Escape without emitting another update
    await user.click(screen.getByRole('button', { name: 'Renomear relatório' }));
    const detailInput = screen.getByLabelText('Novo nome do relatório');
    await user.type(detailInput, ' Rascunho{Escape}');
    expect(onUpdateReport).toHaveBeenCalledTimes(1);

    // 3. Save rename via detail header check button
    await user.click(screen.getByRole('button', { name: 'Renomear relatório' }));
    const detailInput2 = screen.getByLabelText('Novo nome do relatório');
    await user.clear(detailInput2);
    await user.type(detailInput2, 'Glooth Bandit · Diamond Arrow');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(onUpdateReport).toHaveBeenCalledTimes(2);
    expect(onUpdateReport).toHaveBeenLastCalledWith(
      expect.objectContaining({
        id: 'rep-glooth',
        title: 'Glooth Bandit · Diamond Arrow',
      }),
    );
  });
});

describe('RealReportsHub · import JSON & screenshot help', () => {
  it('opens help dialog from the import modal with JSON/screenshot instructions and closes cleanly', async () => {
    const user = userEvent.setup();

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
        onCreateReport={vi.fn()}
        onUpdateReport={vi.fn()}
        onDeleteReport={vi.fn()}
        onApplyToHunt={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Importar Relatório' }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Como obter JSON e Print',
      }),
    );

    expect(
      screen.getByRole('heading', {
        name: 'Como exportar o JSON e capturar o Print do jogo',
      }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Export to Json/)).toBeInTheDocument();
    expect(screen.getAllByText(/Take Screenshot/).length).toBeGreaterThan(0);
    expect(
      screen.getByText(
        'Skills · Loot Analyser · Supply Analyser · Impact Analyser · Input Analyser',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByAltText(
        'Tela de Options do jogo mostrando General Hotkeys e o filtro Take Screenshot configurado em Misc.',
      ),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Entendi' }));
    expect(
      screen.queryByRole('heading', {
        name: 'Como exportar o JSON e capturar o Print do jogo',
      }),
    ).not.toBeInTheDocument();
    // Underlying import modal remains open
    expect(
      screen.getByRole('heading', { name: 'Importar Relatório de Hunt' }),
    ).toBeInTheDocument();
  });
});

describe('RealReportsHub · import report guided tour', () => {
  it('auto-opens on first visit, highlights help, navigates all 5 steps, persists dismissal, and replays via Guia da tela', async () => {
    localStorage.removeItem(IMPORT_TOUR_STORAGE_KEY);
    const user = userEvent.setup();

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
        isAdmin={true}
        plan={PLAN_LIMITS.pro}
        onRequireAuth={vi.fn()}
        onOpenPlans={vi.fn()}
        onCreateReport={vi.fn()}
        onUpdateReport={vi.fn()}
        onDeleteReport={vi.fn()}
        onApplyToHunt={vi.fn()}
      />,
    );

    // First time opening Import Report modal triggers the tour at step 1 / 5
    await user.click(screen.getByRole('button', { name: 'Importar Relatório' }));
    expect(screen.getByText('1 / 5')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Ajuda: como gerar o JSON e o Print' }),
    ).toBeInTheDocument();

    // Open contextual Help dialog from Step 1 and close it cleanly back into the tour
    await user.click(screen.getByRole('button', { name: 'Abrir ajuda JSON e Print' }));
    expect(
      screen.getByRole('heading', {
        name: 'Como exportar o JSON e capturar o Print do jogo',
      }),
    ).toBeInTheDocument();
    // Tour pauses while Help dialog is open
    expect(screen.queryByText('1 / 5')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Entendi' }));
    expect(screen.getByText('1 / 5')).toBeInTheDocument();

    // Step forward and back
    await user.click(screen.getByRole('button', { name: 'Próximo' }));
    expect(screen.getByText('2 / 5')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Nome e vocação do relatório' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Anterior' }));
    expect(screen.getByText('1 / 5')).toBeInTheDocument();

    // Advance to final step 5 / 5 and finish
    await user.click(screen.getByRole('button', { name: 'Próximo' }));
    await user.click(screen.getByRole('button', { name: 'Próximo' }));
    expect(screen.getByText('3 / 5')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Próximo' }));
    expect(screen.getByText('4 / 5')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Próximo' }));
    expect(screen.getByText('5 / 5')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Concluir' }));

    expect(localStorage.getItem(IMPORT_TOUR_STORAGE_KEY)).toBe('1');
    expect(screen.queryByText('5 / 5')).not.toBeInTheDocument();

    // Close and reopen Import modal: tour does NOT auto-open again
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    await user.click(screen.getByRole('button', { name: 'Importar Relatório' }));
    expect(screen.queryByText('1 / 5')).not.toBeInTheDocument();

    // Replay tour manually via "Guia da tela" button and dismiss with "Pular guia"
    await user.click(screen.getByRole('button', { name: 'Guia da tela' }));
    expect(screen.getByText('1 / 5')).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Pular guia' })[0]);
    expect(screen.queryByText('1 / 5')).not.toBeInTheDocument();
  });

  it('skips picker with 1 character and binds characterSlotId/characterName on save', async () => {
    const user = userEvent.setup();
    const onCreateReport = vi.fn();
    localStorage.setItem(IMPORT_TOUR_STORAGE_KEY, '1');
    const onlyChar: CharacterProfile = {
      slotId: 'slot_1',
      slotIndex: 1,
      name: 'Solo Mage',
      serverPreset: 'rubinot',
      vocation: 'ms',
      level: 210,
      magicLevel: 90,
      meleeSkill: 20,
      distanceSkill: 18,
      weaponAttack: 0,
      knightWeaponMode: 'physical',
      knightWeaponElement: 'Ice',
      critChancePct: 10,
      critExtraDmgPct: 50,
      wheelBonusPct: 0,
      serverMultiplierPct: 100,
      referenceManaPotionId: 'mana-potion',
    };

    renderWithI18n(
      <RealReportsHub
        reports={[]}
        savedReportsCount={0}
        temporaryReportId={null}
        temporaryReportExpiresAtMs={null}
        temporaryReportExpired={false}
        onDismissExpiredNotice={vi.fn()}
        potions={DEFAULT_POTIONS}
        combatStats={{ ...DEFAULT_COMBAT_STATS, vocation: 'ms' }}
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
        characters={[onlyChar]}
        activeCharacterSlotId="slot_1"
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Importar Relatório' }));
    expect(screen.queryByRole('heading', { name: 'Selecionar personagem' })).not.toBeInTheDocument();
    expect(screen.getByText('Solo Mage')).toBeInTheDocument();

    fireEvent.paste(screen.getByPlaceholderText(/Session data: From/i), {
      clipboardData: { getData: () => SAMPLE_HUNT_TXT },
    });
    await user.click(screen.getByRole('button', { name: 'Salvar Relatório' }));

    expect(onCreateReport).toHaveBeenCalledTimes(1);
    expect(onCreateReport.mock.calls[0][0]).toMatchObject({
      characterSlotId: 'slot_1',
      characterName: 'Solo Mage',
      vocation: 'ms',
    });
  });

  it('opens character picker with 2+ characters, protects critical Skills mismatch with switch button, and updates after switching', async () => {
    const user = userEvent.setup();
    const onCreateReport = vi.fn();
    const onUpdateCharacterSkills = vi.fn();
    localStorage.setItem(IMPORT_TOUR_STORAGE_KEY, '1');

    const pngBuf = readFileSync(
      path.join(__dirname, '..', 'fixtures', 'analyser', 'koreno-skills-left.png'),
    );
    const decodedPng = PNG.sync.read(pngBuf);
    vi.spyOn(analyserImageDecode, 'decodePrintBlob').mockResolvedValue({
      width: decodedPng.width,
      height: decodedPng.height,
      data: decodedPng.data,
    });

    const ekChar: CharacterProfile = {
      slotId: 'slot_1',
      slotIndex: 1,
      name: 'Kina Forte',
      serverPreset: 'global',
      vocation: 'ek',
      level: 320,
      magicLevel: 11,
      meleeSkill: 110,
      distanceSkill: 20,
      weaponAttack: 54,
      knightWeaponMode: 'physical',
      knightWeaponElement: 'Ice',
      critChancePct: 10,
      critExtraDmgPct: 50,
      wheelBonusPct: 0,
      serverMultiplierPct: 100,
      referenceManaPotionId: 'mana-potion',
    };
    const monkChar: CharacterProfile = {
      slotId: 'slot_2',
      slotIndex: 2,
      name: 'Koreno',
      serverPreset: 'rubinot',
      vocation: 'em',
      level: 18,
      magicLevel: 22,
      meleeSkill: 32,
      distanceSkill: 11,
      weaponAttack: 40,
      knightWeaponMode: 'physical',
      knightWeaponElement: 'Ice',
      critChancePct: 10,
      critExtraDmgPct: 50,
      wheelBonusPct: 0,
      serverMultiplierPct: 100,
      referenceManaPotionId: 'mana-potion',
    };

    renderWithI18n(
      <RealReportsHub
        reports={[]}
        savedReportsCount={0}
        temporaryReportId={null}
        temporaryReportExpiresAtMs={null}
        temporaryReportExpired={false}
        onDismissExpiredNotice={vi.fn()}
        potions={DEFAULT_POTIONS}
        combatStats={{ ...DEFAULT_COMBAT_STATS, vocation: 'ek' }}
        serverPreset="global"
        simulations={[]}
        isSignedIn={true}
        plan={PLAN_LIMITS.pro}
        onRequireAuth={vi.fn()}
        onOpenPlans={vi.fn()}
        onCreateReport={onCreateReport}
        onUpdateReport={vi.fn()}
        onDeleteReport={vi.fn()}
        onApplyToHunt={vi.fn()}
        characters={[ekChar, monkChar]}
        activeCharacterSlotId="slot_1"
        onUpdateCharacterSkills={onUpdateCharacterSkills}
      />,
    );

    // Picker opens first because there are 2 characters
    await user.click(screen.getByRole('button', { name: 'Importar Relatório' }));
    expect(
      screen.getByRole('heading', { name: 'Selecionar personagem' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Continuar para importação/i }));

    // Fill base hunt report
    fireEvent.paste(screen.getByPlaceholderText(/Session data: From/i), {
      clipboardData: { getData: () => SAMPLE_HUNT_TXT },
    });

    // Upload koreno-skills-left.png while EK is selected -> critical mismatch!
    const file = new File([new Uint8Array(pngBuf)], 'Koreno_20_2026-12-18_20-00-00.png', {
      type: 'image/png',
    });
    await user.upload(screen.getByTestId('analyser-print-input'), file);

    expect(
      await screen.findByText(/Possível print de outro personagem ou erro crítico/i),
    ).toBeInTheDocument();
    const applyToggleBefore = screen.getByLabelText(
      /Atualizar Skills do personagem ao salvar/i,
    ) as HTMLInputElement;
    expect(applyToggleBefore.checked).toBe(false);

    // Click "Trocar personagem" right inside the critical alert without losing the loaded print
    const switchButtons = screen.getAllByRole('button', { name: 'Trocar personagem' });
    await user.click(switchButtons[switchButtons.length - 1]);
    expect(
      screen.getByRole('heading', { name: 'Selecionar personagem' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Koreno/i }));
    await user.click(screen.getByRole('button', { name: /Continuar para importação/i }));

    // Re-evaluated automatically against Koreno (EM): no critical alert, checkbox auto-checked
    await waitFor(() => {
      expect(
        screen.queryByText(/Possível print de outro personagem ou erro crítico/i),
      ).not.toBeInTheDocument();
      const applyToggleAfter = screen.getByLabelText(
        /Atualizar Skills do personagem ao salvar/i,
      ) as HTMLInputElement;
      expect(applyToggleAfter.checked).toBe(true);
    });

    await user.click(screen.getByRole('button', { name: 'Salvar Relatório' }));

    expect(onCreateReport).toHaveBeenCalledTimes(1);
    expect(onCreateReport.mock.calls[0][0]).toMatchObject({
      characterSlotId: 'slot_2',
      characterName: 'Koreno',
      vocation: 'em',
    });
    expect(onUpdateCharacterSkills).toHaveBeenCalledTimes(1);
    expect(onUpdateCharacterSkills.mock.calls[0][0]).toBe('slot_2');
    expect(onUpdateCharacterSkills.mock.calls[0][1]).toMatchObject({
      level: 20,
      magic: 24,
      fist: 34,
    });
  });
});

describe('RealReportsHub · hunt recognition & local RTC profiles', () => {
  it('recognizes hunt spot, learns local rename alias scoped by uid, and creates/applies a local RTC draft profile', async () => {
    window.localStorage.clear();
    const user = userEvent.setup();
    const onApplyCombatSuggestion = vi.fn();

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          creatures: {
            'dawnfire asura': {
              name: 'Dawnfire Asura',
              canonicalName: 'Dawnfire Asura',
              hp: 2900,
              exp: 4100,
              armor: 48,
              mitigationPct: 1.0,
              maxDmg: 850,
              bestiaryClass: 'Demon',
              bestiaryLevel: 'Hard',
              bestiaryKills: 2500,
              charmPoints: 50,
              elements: {
                Physical: 90,
                Earth: 100,
                Fire: 90,
                Death: 95,
                Energy: 105,
                Holy: 110,
                Ice: 110,
                Healing: 100,
              },
              source: 'tibiawiki',
              fetchedAtMs: Date.now(),
            },
            'midnight asura': {
              name: 'Midnight Asura',
              canonicalName: 'Midnight Asura',
              hp: 3100,
              exp: 4100,
              armor: 55,
              mitigationPct: 1.2,
              maxDmg: 900,
              bestiaryClass: 'Demon',
              bestiaryLevel: 'Hard',
              bestiaryKills: 2500,
              charmPoints: 50,
              elements: {
                Physical: 90,
                Earth: 100,
                Fire: 90,
                Death: 95,
                Energy: 105,
                Holy: 110,
                Ice: 105,
                Healing: 100,
              },
              source: 'tibiawiki',
              fetchedAtMs: Date.now(),
            },
            'frost flower asura': {
              name: 'Frost Flower Asura',
              canonicalName: 'Frost Flower Asura',
              hp: 3500,
              exp: 4200,
              armor: 56,
              mitigationPct: 1.2,
              maxDmg: 950,
              bestiaryClass: 'Demon',
              bestiaryLevel: 'Hard',
              bestiaryKills: 2500,
              charmPoints: 50,
              elements: {
                Physical: 95,
                Earth: 100,
                Fire: 110,
                Death: 100,
                Energy: 105,
                Holy: 105,
                Ice: 80,
                Healing: 100,
              },
              source: 'tibiawiki',
              fetchedAtMs: Date.now(),
            },
          },
        }),
      }),
    );

    const report: RealHuntReport = {
      id: 'rep-asura-1',
      title: 'Session #1',
      vocation: 'ek',
      sourceFormat: 'json',
      sessionStart: '2026-12-19, 10:00:00',
      sessionEnd: '2026-12-19, 11:00:00',
      sessionLengthRaw: '01:00h',
      durationSeconds: 3600,
      rawXpGain: 4_500_000,
      xpGain: 6_750_000,
      xpHourGame: 6_750_000,
      rawXpHourGame: 4_500_000,
      loot: 1_200_000,
      supplies: 350_000,
      balance: 850_000,
      damage: 2_500_000,
      damageHourGame: 2_500_000,
      healing: 900_000,
      healingHourGame: 900_000,
      killedMonsters: [
        { name: 'Dawnfire Asura', count: 220 },
        { name: 'Midnight Asura', count: 210 },
        { name: 'Frost Flower Asura', count: 160 },
      ],
      lootedItems: [],
      createdAtMs: Date.now(),
    };

    renderWithI18n(
      <RealReportsHub
        reports={[report]}
        savedReportsCount={1}
        temporaryReportId={null}
        temporaryReportExpiresAtMs={null}
        temporaryReportExpired={false}
        onDismissExpiredNotice={vi.fn()}
        potions={DEFAULT_POTIONS}
        combatStats={{ ...DEFAULT_COMBAT_STATS, vocation: 'ek' }}
        serverPreset="rubinot"
        simulations={[]}
        isSignedIn={true}
        userId="uid-hunt-test"
        plan={PLAN_LIMITS.pro}
        onRequireAuth={vi.fn()}
        onOpenPlans={vi.fn()}
        onCreateReport={vi.fn()}
        onUpdateReport={vi.fn()}
        onDeleteReport={vi.fn()}
        onApplyToHunt={vi.fn()}
        onApplyCombatSuggestion={onApplyCombatSuggestion}
      />,
    );

    const huntBadge = await screen.findByTestId('selected-hunt-recognition');
    expect(within(huntBadge).getByText('Asura Mirror')).toBeInTheDocument();

    // Rename hunt locally -> learns alias for this uid
    await user.click(within(huntBadge).getByRole('button', { name: 'Renomear local de caça' }));
    const renameInput = within(huntBadge).getByLabelText('Nome do local de caça');
    await user.clear(renameInput);
    await user.type(renameInput, 'Mirror PT (RubinOT){Enter}');
    expect(within(huntBadge).getByText('Mirror PT (RubinOT)')).toBeInTheDocument();
    expect(window.localStorage.getItem('thl-hunt-aliases-v1:uid-hunt-test')).toContain(
      'Mirror PT (RubinOT)',
    );

    // Go to Monsters & Loot tab and create local RTC Caster draft profile
    await user.click(screen.getByRole('tab', { name: 'Criaturas & Loot' }));
    const createRtcBtn = await screen.findByRole('button', {
      name: 'Criar perfil RTC desta hunt',
    });
    await user.click(createRtcBtn);

    expect(
      await screen.findByRole('button', { name: 'Atualizar perfil RTC' }),
    ).toBeInTheDocument();
    expect(
      window.localStorage.getItem('thl-rtc-hunt-profiles-v1:uid-hunt-test'),
    ).toContain('Mirror PT (RubinOT)');

    await user.click(screen.getByRole('button', { name: 'Aplicar no combate' }));
    expect(onApplyCombatSuggestion).toHaveBeenCalledTimes(1);
  });
});

describe('RealReportsHub · character isolation', () => {
  const rpChar: CharacterProfile = {
    slotId: 'slot_1',
    slotIndex: 1,
    name: 'Archer Main',
    serverPreset: 'rubinot',
    vocation: 'rp',
    level: 250,
    magicLevel: 28,
    meleeSkill: 20,
    distanceSkill: 108,
    weaponAttack: 0,
    knightWeaponMode: 'physical',
    knightWeaponElement: 'Ice',
    critChancePct: 10,
    critExtraDmgPct: 50,
    wheelBonusPct: 0,
    serverMultiplierPct: 100,
    referenceManaPotionId: 'mana-potion',
  };

  const emChar: CharacterProfile = {
    slotId: 'slot_2',
    slotIndex: 2,
    name: 'Monk Alt',
    serverPreset: 'rubinot',
    vocation: 'em',
    level: 120,
    magicLevel: 12,
    meleeSkill: 90,
    distanceSkill: 15,
    weaponAttack: 38,
    knightWeaponMode: 'physical',
    knightWeaponElement: 'Ice',
    critChancePct: 10,
    critExtraDmgPct: 50,
    wheelBonusPct: 0,
    serverMultiplierPct: 100,
    referenceManaPotionId: 'mana-potion',
  };

  const ekNewChar: CharacterProfile = {
    slotId: 'slot_3',
    slotIndex: 3,
    name: 'Fresh Knight',
    serverPreset: 'rubinot',
    vocation: 'ek',
    level: 50,
    magicLevel: 4,
    meleeSkill: 70,
    distanceSkill: 10,
    weaponAttack: 30,
    knightWeaponMode: 'physical',
    knightWeaponElement: 'Ice',
    critChancePct: 0,
    critExtraDmgPct: 0,
    wheelBonusPct: 0,
    serverMultiplierPct: 100,
    referenceManaPotionId: 'mana-potion',
  };

  const rpReport: RealHuntReport = {
    ...createDemoRealReport(),
    id: 'rep-rp-glooth',
    title: 'Glooth Bandit · RP',
    vocation: 'rp',
    characterSlotId: 'slot_1',
    characterName: 'Archer Main',
    sessionStart: '2026-12-19, 10:00:00',
    sessionEnd: '2026-12-19, 10:25:11',
    durationSeconds: 1511,
    supplies: 110_000,
    loot: 210_000,
    balance: 100_000,
    createdAtMs: 3000,
  };

  const emReport1: RealHuntReport = {
    ...createDemoRealReport(),
    id: 'rep-em-stone-1',
    title: 'Stonerefiner · EM 1',
    vocation: 'em',
    characterSlotId: 'slot_2',
    characterName: 'Monk Alt',
    sessionStart: '2026-12-19, 01:20:00',
    sessionEnd: '2026-12-19, 01:40:35',
    durationSeconds: 1235,
    supplies: 28_000,
    loot: 70_000,
    balance: 42_000,
    createdAtMs: 1000,
  };

  const emReport2: RealHuntReport = {
    ...createDemoRealReport(),
    id: 'rep-em-stone-2',
    title: 'Stonerefiner · EM 2',
    vocation: 'em',
    characterSlotId: 'slot_2',
    characterName: 'Monk Alt',
    sessionStart: '2026-12-19, 12:00:00',
    sessionEnd: '2026-12-19, 12:31:52',
    durationSeconds: 1912,
    supplies: 40_000,
    loot: 107_000,
    balance: 67_000,
    createdAtMs: 2000,
  };

  it('excludes reports from other characters in the list and graphical comparison', async () => {
    const user = userEvent.setup();

    renderWithI18n(
      <RealReportsHub
        reports={[rpReport, emReport1, emReport2]}
        savedReportsCount={3}
        temporaryReportId={null}
        temporaryReportExpiresAtMs={null}
        temporaryReportExpired={false}
        onDismissExpiredNotice={vi.fn()}
        potions={DEFAULT_POTIONS}
        combatStats={{ ...DEFAULT_COMBAT_STATS, vocation: 'em' }}
        serverPreset="rubinot"
        simulations={[]}
        isSignedIn={true}
        plan={PLAN_LIMITS.pro}
        onRequireAuth={vi.fn()}
        onOpenPlans={vi.fn()}
        onCreateReport={vi.fn()}
        onUpdateReport={vi.fn()}
        onDeleteReport={vi.fn()}
        onApplyToHunt={vi.fn()}
        characters={[rpChar, emChar]}
        activeCharacterSlotId="slot_2"
      />,
    );

    expect(screen.getAllByText('Stonerefiner · EM 2').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Stonerefiner · EM 1').length).toBeGreaterThan(0);
    expect(screen.queryByText('Glooth Bandit · RP')).not.toBeInTheDocument();
    expect(screen.getByText('+1 em outros')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Relatório Gráfico' }));
    await user.click(
      await screen.findByRole('button', { name: /Selecionar hunts/i }),
    );
    expect(screen.getByRole('checkbox', { name: 'Stonerefiner · EM 2' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Stonerefiner · EM 1' })).toBeChecked();
    expect(screen.queryByRole('checkbox', { name: 'Glooth Bandit · RP' })).not.toBeInTheDocument();
  });

  it('shows a character-scoped empty state instead of recovering another character report', () => {
    renderWithI18n(
      <RealReportsHub
        reports={[rpReport, emReport1, emReport2]}
        savedReportsCount={3}
        temporaryReportId={null}
        temporaryReportExpiresAtMs={null}
        temporaryReportExpired={false}
        onDismissExpiredNotice={vi.fn()}
        potions={DEFAULT_POTIONS}
        combatStats={{ ...DEFAULT_COMBAT_STATS, vocation: 'ek' }}
        serverPreset="rubinot"
        simulations={[]}
        isSignedIn={true}
        plan={PLAN_LIMITS.pro}
        onRequireAuth={vi.fn()}
        onOpenPlans={vi.fn()}
        onCreateReport={vi.fn()}
        onUpdateReport={vi.fn()}
        onDeleteReport={vi.fn()}
        onApplyToHunt={vi.fn()}
        characters={[rpChar, emChar, ekNewChar]}
        activeCharacterSlotId="slot_3"
      />,
    );

    expect(
      screen.getByRole('heading', { name: 'Nenhum relatório para Fresh Knight (EK)' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Glooth Bandit · RP')).not.toBeInTheDocument();
    expect(screen.queryByText('Stonerefiner · EM 1')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Relatório Gráfico' })).not.toBeInTheDocument();
  });

  it('labels legacy unassigned reports as Sem personagem in comparator and allows single and bulk association from the hunts list', async () => {
    const user = userEvent.setup();
    const onUpdateReport = vi.fn();

    const legacyRp1: RealHuntReport = {
      ...createDemoRealReport(),
      id: 'rep-rp-legacy-1',
      title: 'Glooth Legacy 1',
      vocation: 'rp',
      characterSlotId: undefined,
      characterName: undefined,
      linkedCombatSimId: 'old-sim-id',
      createdAtMs: 1500,
    };
    const legacyRp2: RealHuntReport = {
      ...createDemoRealReport(),
      id: 'rep-rp-legacy-2',
      title: 'Glooth Legacy 2',
      vocation: 'rp',
      characterSlotId: undefined,
      characterName: undefined,
      createdAtMs: 1400,
    };

    renderWithI18n(
      <RealReportsHub
        reports={[rpReport, legacyRp1, legacyRp2]}
        savedReportsCount={3}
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
        onCreateReport={vi.fn()}
        onUpdateReport={onUpdateReport}
        onDeleteReport={vi.fn()}
        onApplyToHunt={vi.fn()}
        characters={[rpChar, emChar]}
        activeCharacterSlotId="slot_1"
      />,
    );

    // Graphical comparator distinguishes legacy unassigned reports from other characters
    await user.click(screen.getByRole('button', { name: 'Relatório Gráfico' }));
    await user.click(
      await screen.findByRole('button', { name: /Selecionar hunts/i }),
    );
    expect(screen.getAllByText(/Sem personagem/).length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText(/Outro personagem/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Fechar' }));

    // Bulk bar shows exact count of unassigned reports and opens picker modal
    expect(screen.getByText('2 sem personagem')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Associar todos' }));
    expect(
      screen.getByRole('heading', { name: 'Associar 2 relatórios' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Confirmar associação' }));

    expect(onUpdateReport).toHaveBeenCalledTimes(2);
    expect(onUpdateReport).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'rep-rp-legacy-1',
        characterSlotId: 'slot_1',
        characterName: 'Archer Main',
        vocation: 'rp',
        linkedCombatSimId: undefined,
      }),
    );
    expect(onUpdateReport).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'rep-rp-legacy-2',
        characterSlotId: 'slot_1',
        characterName: 'Archer Main',
        vocation: 'rp',
      }),
    );
  });

  it('allows reassigning an already-assigned report to another character and clears incompatible linkedCombatSimId', async () => {
    const user = userEvent.setup();
    const onUpdateReport = vi.fn();

    const assignedRp: RealHuntReport = {
      ...rpReport,
      linkedCombatSimId: 'combat-sim-rp',
    };

    renderWithI18n(
      <RealReportsHub
        reports={[assignedRp]}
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
        plan={PLAN_LIMITS.pro}
        onRequireAuth={vi.fn()}
        onOpenPlans={vi.fn()}
        onCreateReport={vi.fn()}
        onUpdateReport={onUpdateReport}
        onDeleteReport={vi.fn()}
        onApplyToHunt={vi.fn()}
        characters={[rpChar, emChar]}
        activeCharacterSlotId="slot_1"
      />,
    );

    await user.click(
      screen.getByRole('button', { name: 'Alterar personagem: Glooth Bandit · RP' }),
    );
    expect(
      screen.getByRole('heading', { name: 'Associar relatório ao personagem' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Monk Alt/i }));
    await user.click(screen.getByRole('button', { name: 'Confirmar associação' }));

    expect(onUpdateReport).toHaveBeenCalledTimes(1);
    expect(onUpdateReport).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'rep-rp-glooth',
        characterSlotId: 'slot_2',
        characterName: 'Monk Alt',
        vocation: 'em',
        linkedCombatSimId: undefined,
      }),
    );
  });

  it('displays Raw XP / h by default in the first KPI card and toggles to XP Gain / h via the top-right icon button', async () => {
    const user = userEvent.setup();
    const report: RealHuntReport = {
      ...createDemoRealReport(),
      id: 'rep-xp-toggle',
      title: 'Glooth Bandit RP',
      vocation: 'rp',
      characterSlotId: 'slot_1',
      characterName: 'RP Main',
      durationSeconds: 1800,
      xpGain: 10_000_000,
      rawXpGain: 1_000_000,
    };

    renderWithI18n(
      <RealReportsHub
        reports={[report]}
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
        plan={PLAN_LIMITS.pro}
        onRequireAuth={vi.fn()}
        onOpenPlans={vi.fn()}
        onCreateReport={vi.fn()}
        onUpdateReport={vi.fn()}
        onDeleteReport={vi.fn()}
        onApplyToHunt={vi.fn()}
        characters={[rpChar]}
        activeCharacterSlotId="slot_1"
      />,
    );

    // Default: Raw XP / h (1M * 2 = 2,00kk/h) with complementary XP Gain sublabel on Cost / 1kk XP
    expect(screen.getByText('Raw XP / h')).toBeInTheDocument();
    expect(screen.getByText(/^2[.,]00kk$/)).toBeInTheDocument();
    expect(screen.getByText(/Bruto sessão:\s*1[.,]00kk/i)).toBeInTheDocument();
    expect(screen.getByText(/XP Gain:\s*20[.,]00kk\/h/i)).toBeInTheDocument();

    // Toggle to XP Gain / h (10M * 2 = 20,00kk/h)
    await user.click(screen.getByRole('button', { name: 'Alternar para XP Gain / h' }));
    expect(screen.getByText('XP Gain / h')).toBeInTheDocument();
    expect(screen.getByText(/^20[.,]00kk$/)).toBeInTheDocument();
    expect(screen.getByText(/Bruto sessão:\s*10[.,]00kk/i)).toBeInTheDocument();
    expect(screen.getByText(/Raw:\s*2[.,]00kk\/h/i)).toBeInTheDocument();

    // Toggle back to Raw XP / h
    await user.click(screen.getByRole('button', { name: 'Alternar para Raw XP / h' }));
    expect(screen.getByText('Raw XP / h')).toBeInTheDocument();
  });

  it('shows hunt location across comparison panels for date+time-only titles without repeating the ISO date', async () => {
    const user = userEvent.setup();
    const base = createDemoRealReport();
    const repA: RealHuntReport = {
      ...base,
      id: 'rep-dt-a',
      title: '23/12/26 · 08:25 → 08:50',
      sessionStart: '2026-12-23, 08:25:00',
      sessionEnd: '2026-12-23, 08:50:00',
      vocation: 'rp',
      characterSlotId: 'slot_1',
      characterName: 'RP Main',
      killedMonsters: [{ name: 'Behemoth', count: 98 }],
      durationSeconds: 1503,
      createdAtMs: Date.parse('2026-12-23T08:50:00.000Z'),
    };
    const repB: RealHuntReport = {
      ...base,
      id: 'rep-dt-b',
      title: '23/12/26 · 16:25 → 16:47',
      sessionStart: '2026-12-23, 16:25:00',
      sessionEnd: '2026-12-23, 16:47:00',
      vocation: 'rp',
      characterSlotId: 'slot_1',
      characterName: 'RP Main',
      killedMonsters: [{ name: 'Elder Wyrm', count: 140 }],
      durationSeconds: 1331,
      createdAtMs: Date.parse('2026-12-23T16:47:00.000Z'),
    };

    renderWithI18n(
      <RealReportsHub
        reports={[repA, repB]}
        savedReportsCount={2}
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
        onCreateReport={vi.fn()}
        onUpdateReport={vi.fn()}
        onDeleteReport={vi.fn()}
        onApplyToHunt={vi.fn()}
        characters={[rpChar]}
        activeCharacterSlotId="slot_1"
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Relatório Gráfico' }));
    const chartPanel = await screen.findByRole('region', {
      name: /Relatório Gráfico Comparativo/i,
    });
    expect(within(chartPanel).getAllByText(/Behemoth/).length).toBeGreaterThanOrEqual(2);
    expect(within(chartPanel).getAllByText(/Elder Wyrm/).length).toBeGreaterThanOrEqual(2);
    expect(within(chartPanel).queryByText(/2026-12-23/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Fechar' }));
    await user.click(screen.getByRole('button', { name: 'Comparador Lado a Lado' }));
    expect(screen.getAllByText(/Behemoth/).length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText(/Elder Wyrm/).length).toBeGreaterThanOrEqual(2);
  });
});
