import { describe, expect, it } from 'vitest';
import {
  CHART_PREVIEW_LIMIT,
  REPORT_KEY_REGEX,
  buildChartPreviewDocId,
  buildChartReportKey,
  evaluateChartAccess,
} from '@/lib/chartAccess';

describe('chartAccess', () => {
  it('builds deterministic order-independent report keys matching Firestore regex', () => {
    const keyA = buildChartReportKey(['rep-2', 'rep-1', 'rep-2']);
    const keyB = buildChartReportKey(['rep-1', 'rep-2']);
    const keyC = buildChartReportKey(['rep-1', 'rep-3']);

    expect(keyA).toBe(keyB);
    expect(keyA).not.toBe(keyC);
    expect(REPORT_KEY_REGEX.test(keyA)).toBe(true);
    expect(buildChartPreviewDocId('economy_columns', keyA)).toBe(
      `economy_columns__${keyA}`,
    );
  });

  it('always unlocks default charts and admin users', () => {
    expect(
      evaluateChartAccess({
        modelId: 'economy_bars',
        tier: 'visitor',
        isSignedIn: false,
        usedCount: 0,
      }).status,
    ).toBe('unlocked');

    expect(
      evaluateChartAccess({
        modelId: 'efficiency_radar',
        tier: 'free',
        isSignedIn: true,
        isAdmin: true,
        usedCount: 2,
      }).status,
    ).toBe('unlocked');
  });

  it('enforces Pro and Elite tier gating with 2-use preview limit for signed-in users', () => {
    expect(
      evaluateChartAccess({
        modelId: 'economy_columns',
        tier: 'visitor',
        isSignedIn: false,
        usedCount: 0,
      }).status,
    ).toBe('signin_required');

    const first = evaluateChartAccess({
      modelId: 'economy_columns',
      tier: 'free',
      isSignedIn: true,
      usedCount: 0,
    });
    expect(first.status).toBe('preview_available');
    expect(first.canRender).toBe(false);
    expect(first.remainingPreviews).toBe(CHART_PREVIEW_LIMIT);

    const active = evaluateChartAccess({
      modelId: 'economy_columns',
      tier: 'free',
      isSignedIn: true,
      usedCount: 1,
      activeInSession: true,
    });
    expect(active.status).toBe('preview_active');
    expect(active.canRender).toBe(true);
    expect(active.remainingPreviews).toBe(1);

    const exhausted = evaluateChartAccess({
      modelId: 'economy_columns',
      tier: 'free',
      isSignedIn: true,
      usedCount: 2,
    });
    expect(exhausted.status).toBe('preview_exhausted');
    expect(exhausted.canRender).toBe(false);
    expect(exhausted.remainingPreviews).toBe(0);

    expect(
      evaluateChartAccess({
        modelId: 'supplies_donut',
        tier: 'pro',
        isSignedIn: true,
        usedCount: 2,
      }).status,
    ).toBe('unlocked');
    expect(
      evaluateChartAccess({
        modelId: 'efficiency_scatter',
        tier: 'pro',
        isSignedIn: true,
        usedCount: 0,
      }).status,
    ).toBe('preview_available');

    expect(
      evaluateChartAccess({
        modelId: 'efficiency_radar',
        tier: 'elite',
        isSignedIn: true,
        usedCount: 0,
      }).status,
    ).toBe('unlocked');
  });
});
