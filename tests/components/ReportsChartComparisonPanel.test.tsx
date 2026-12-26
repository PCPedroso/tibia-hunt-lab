import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ReportsChartComparisonPanel } from '@/components/ReportsChartComparisonPanel';
import { I18nProvider } from '@/lib/i18n/context';
import { DEFAULT_POTIONS } from '@/lib/potions';
import { createDemoRealReport, type RealHuntReport } from '@/lib/realReports';
import { DEFAULT_COMBAT_STATS } from '@/lib/spells';

const consumeChartPreviewMock = vi.fn<() => Promise<number>>();
const loadChartPreviewCountsMock = vi.fn<() => Promise<Record<string, number>>>();

vi.mock('@/lib/firebase/chartPreviews', () => ({
  consumeChartPreview: (...args: unknown[]) =>
    (consumeChartPreviewMock as (...a: unknown[]) => Promise<number>)(...args),
  loadChartPreviewCounts: (...args: unknown[]) =>
    (loadChartPreviewCountsMock as (...a: unknown[]) => Promise<Record<string, number>>)(...args),
}));

function makeReport(id: string, title: string, xp: number, sup: number): RealHuntReport {
  return {
    ...createDemoRealReport(),
    id,
    title,
    vocation: 'rp',
    characterSlotId: 'slot_1',
    characterName: 'RP Main',
    durationSeconds: 1800,
    xpGain: xp,
    supplies: sup,
    loot: sup + 150_000,
    balance: 150_000,
    sessionStart: '2026-12-23, 08:25:00',
    sessionEnd: '2026-12-23, 08:55:00',
  };
}

describe('ReportsChartComparisonPanel · chart models & preview gating', () => {
  const repA = makeReport('rep-a', '23/12/26 · 08:25 → 08:55', 2_000_000, 300_000);
  const repB = makeReport('rep-b', '23/12/26 · 10:00 → 10:30', 3_000_000, 450_000);

  beforeEach(() => {
    consumeChartPreviewMock.mockReset();
    loadChartPreviewCountsMock.mockReset();
    loadChartPreviewCountsMock.mockResolvedValue({});
    consumeChartPreviewMock.mockResolvedValue(1);
  });

  it('gates Pro and Elite charts behind explicit preview click and tracks 1/2 usage', async () => {
    const user = userEvent.setup();
    const onOpenPlans = vi.fn();

    render(
      <I18nProvider>
        <ReportsChartComparisonPanel
          reports={[repA, repB]}
          selectedIds={['rep-a', 'rep-b']}
          baselineId="rep-a"
          potions={DEFAULT_POTIONS}
          combatStats={{ ...DEFAULT_COMBAT_STATS, vocation: 'rp' }}
          planTier="free"
          isSignedIn={true}
          userId="user-123"
          onOpenPlans={onOpenPlans}
          onChangeSelectedIds={vi.fn()}
          onChangeBaselineId={vi.fn()}
          onClose={vi.fn()}
        />
      </I18nProvider>,
    );

    const economyGroup = screen.getByRole('group', { name: 'economy' });
    await user.click(within(economyGroup).getByRole('button', { name: /Colunas/i }));

    expect(consumeChartPreviewMock).not.toHaveBeenCalled();
    expect(screen.getByText(/Prévia disponível: 2 de 2 usos/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Ver prévia \(1\/2\)/i }));
    expect(consumeChartPreviewMock).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Prévia (1/2)')).toBeInTheDocument();

    const effGroup = screen.getByRole('group', { name: 'efficiency' });
    await user.click(within(effGroup).getByRole('button', { name: /Radar/i }));
    expect(screen.getByText('Plano Elite')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Ver planos/i }));
    expect(onOpenPlans).toHaveBeenCalledTimes(1);
  });

  it('unlocks Pro charts directly and shows exhausted state when 2 Elite previews are used', async () => {
    const user = userEvent.setup();
    const { buildChartPreviewDocId, buildChartReportKey } = await import('@/lib/chartAccess');
    const reportKey = buildChartReportKey(['rep-a', 'rep-b']);
    loadChartPreviewCountsMock.mockResolvedValue({
      [buildChartPreviewDocId('efficiency_scatter', reportKey)]: 2,
    });

    render(
      <I18nProvider>
        <ReportsChartComparisonPanel
          reports={[repA, repB]}
          selectedIds={['rep-a', 'rep-b']}
          baselineId="rep-a"
          potions={DEFAULT_POTIONS}
          combatStats={{ ...DEFAULT_COMBAT_STATS, vocation: 'rp' }}
          planTier="pro"
          isSignedIn={true}
          userId="user-123"
          onOpenPlans={vi.fn()}
          onChangeSelectedIds={vi.fn()}
          onChangeBaselineId={vi.fn()}
          onClose={vi.fn()}
        />
      </I18nProvider>,
    );

    const economyGroup = screen.getByRole('group', { name: 'economy' });
    await user.click(within(economyGroup).getByRole('button', { name: /Colunas/i }));
    expect(screen.queryByText(/Prévia disponível/i)).not.toBeInTheDocument();
    expect(consumeChartPreviewMock).not.toHaveBeenCalled();

    const effGroup = screen.getByRole('group', { name: 'efficiency' });
    await user.click(within(effGroup).getByRole('button', { name: /Dispersão/i }));
    expect(await screen.findByText('Prévias esgotadas para este relatório')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Ver prévia/i })).not.toBeInTheDocument();
  });
});
