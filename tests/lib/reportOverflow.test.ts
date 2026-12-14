import { describe, expect, it } from 'vitest';
import {
  TEMP_REPORT_TTL_MINUTES,
  TEMP_REPORT_TTL_MS,
  pickOldestReport,
  resolveReportOverflow,
} from '@/lib/reportOverflow';

describe('report overflow rule (Free 30 min rotation / Pro-Elite replace oldest)', () => {
  it('uses a 30 minute countdown', () => {
    expect(TEMP_REPORT_TTL_MINUTES).toBe(30);
    expect(TEMP_REPORT_TTL_MS).toBe(30 * 60 * 1000);
  });

  const base = { isSignedIn: true, savedCount: 1, maxSaved: 1, hasTemporary: false };

  it('does nothing for visitors or while there is free saved quota', () => {
    expect(resolveReportOverflow({ ...base, tier: 'visitor', isSignedIn: false })).toBeNull();
    expect(resolveReportOverflow({ ...base, tier: 'free', savedCount: 0 })).toBeNull();
    expect(
      resolveReportOverflow({ ...base, tier: 'pro', savedCount: 24, maxSaved: 25 }),
    ).toBeNull();
  });

  it('Free: 2nd report demotes the saved one; 3rd discards the countdown one first', () => {
    expect(resolveReportOverflow({ ...base, tier: 'free' })).toBe('free-demote');
    expect(resolveReportOverflow({ ...base, tier: 'free', hasTemporary: true })).toBe(
      'free-discard-and-demote',
    );
  });

  it('Pro/Elite: full quota replaces the oldest, never starts a countdown', () => {
    const pro = { ...base, tier: 'pro' as const, savedCount: 25, maxSaved: 25 };
    const elite = { ...base, tier: 'elite' as const, savedCount: 100, maxSaved: 100 };
    expect(resolveReportOverflow(pro)).toBe('replace-oldest');
    expect(resolveReportOverflow({ ...pro, hasTemporary: true })).toBe('replace-oldest');
    expect(resolveReportOverflow(elite)).toBe('replace-oldest');
  });

  it('picks the oldest report by createdAtMs', () => {
    expect(pickOldestReport([])).toBeNull();
    const list = [
      { id: 'b', createdAtMs: 200 },
      { id: 'a', createdAtMs: 100 },
      { id: 'c', createdAtMs: 300 },
    ];
    expect(pickOldestReport(list)?.id).toBe('a');
  });
});
