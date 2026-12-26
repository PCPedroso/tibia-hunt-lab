import { describe, expect, it } from 'vitest';
import type { SkillsCapture } from '@/lib/analyserImage';
import {
  checkVocationSkillSignature,
  computeSkillsFieldDiffs,
  evaluateSkillsUpdate,
  isDefaultFreshProfile,
  isGenericCharacterName,
  normalizeCharacterName,
  type SkillsProfileSnapshot,
} from '@/lib/skillsAnomaly';
import { DEFAULT_COMBAT_STATS } from '@/lib/spells';

function makeCapture(overrides: Partial<SkillsCapture> = {}): SkillsCapture {
  return {
    imageSize: { width: 1920, height: 1080 },
    found: true,
    ok: true,
    fieldsRead: ['level'],
    issues: [],
    ...overrides,
  };
}

function makeProfile(overrides: Partial<SkillsProfileSnapshot> = {}): SkillsProfileSnapshot {
  return {
    name: 'Osordep Pala',
    vocation: 'rp',
    level: 180,
    magicLevel: 26,
    meleeSkill: 24,
    distanceSkill: 104,
    critChancePct: 10,
    critExtraDmgPct: 50,
    ...overrides,
  };
}

describe('skillsAnomaly helpers', () => {
  it('normalizes character names and detects generic default names', () => {
    expect(normalizeCharacterName('Osordep_Pala')).toBe('osordep pala');
    expect(normalizeCharacterName('  Mago   Ágil ')).toBe('mago agil');
    expect(isGenericCharacterName('RP Principal')).toBe(true);
    expect(isGenericCharacterName('EK #2')).toBe(true);
    expect(isGenericCharacterName('MS Main')).toBe(true);
    expect(isGenericCharacterName('Osordep Pala')).toBe(false);
  });

  it('detects fresh default profiles', () => {
    expect(
      isDefaultFreshProfile({
        name: 'MS Principal',
        vocation: 'ms',
        level: DEFAULT_COMBAT_STATS.level,
        magicLevel: DEFAULT_COMBAT_STATS.magicLevel,
        meleeSkill: DEFAULT_COMBAT_STATS.meleeSkill,
        distanceSkill: DEFAULT_COMBAT_STATS.distanceSkill,
        critChancePct: 10,
        critExtraDmgPct: 50,
      }),
    ).toBe(true);

    expect(isDefaultFreshProfile(makeProfile())).toBe(false);
  });
});

describe('evaluateSkillsUpdate', () => {
  it('handles normal progression with defaultApplyChecked=true and zero mutation', () => {
    const current = makeProfile();
    const currentCopy = { ...current };
    const capture = makeCapture({ level: 184, distance: 105, magic: 26 });

    const res = evaluateSkillsUpdate({
      current,
      capture,
      serverPreset: 'global',
      serverMultiplierPct: 100,
      fileName: 'Osordep_Pala_184_2026-12-18_20-00-00.png',
    });

    expect(current).toEqual(currentCopy);
    expect(res.hasChanges).toBe(true);
    expect(res.severity).toBe('none');
    expect(res.defaultApplyChecked).toBe(true);
    expect(res.diffs).toEqual([
      { field: 'level', from: 180, to: 184, delta: 4 },
      { field: 'distanceSkill', from: 104, to: 105, delta: 1 },
    ]);
  });

  it('reports hasChanges=false when reimporting the same print', () => {
    const current = makeProfile();
    const res = evaluateSkillsUpdate({
      current,
      capture: makeCapture({ level: 180, distance: 104, magic: 26 }),
      serverPreset: 'global',
      serverMultiplierPct: 100,
    });

    expect(res.hasChanges).toBe(false);
    expect(res.diffs).toEqual([]);
    expect(res.severity).toBe('none');
    expect(res.defaultApplyChecked).toBe(false);
  });

  it('ignores minor ring/food/set fluctuations (-5..+4 on primary skill)', () => {
    const current = makeProfile({ distanceSkill: 104 });
    const res = evaluateSkillsUpdate({
      current,
      capture: makeCapture({ level: 180, distance: 100 }),
      serverPreset: 'global',
      serverMultiplierPct: 100,
    });

    expect(res.hasChanges).toBe(true);
    expect(res.flags).toEqual([]);
    expect(res.severity).toBe('none');
    expect(res.defaultApplyChecked).toBe(true);
  });

  it('flags filename character mismatch and level mismatch as critical', () => {
    const current = makeProfile({ name: 'Osordep Pala', level: 180 });
    const res = evaluateSkillsUpdate({
      current,
      capture: makeCapture({ level: 180, distance: 104 }),
      serverPreset: 'global',
      serverMultiplierPct: 100,
      fileName: 'Outro_Char_195_2026-12-18_20-00-00.png',
    });

    expect(res.severity).toBe('critical');
    expect(res.defaultApplyChecked).toBe(false);
    expect(res.flags.map((f) => f.code)).toContain('filename_char_mismatch');
    expect(res.flags.map((f) => f.code)).toContain('filename_level_mismatch');
  });

  it('ignores filename mismatch when character name is still generic default', () => {
    const current = makeProfile({ name: 'RP Principal', level: 180 });
    const res = evaluateSkillsUpdate({
      current,
      capture: makeCapture({ level: 180, distance: 104 }),
      serverPreset: 'global',
      serverMultiplierPct: 100,
      fileName: 'Osordep_Pala_180_2026-12-18_20-00-00.png',
    });

    expect(res.flags.map((f) => f.code)).not.toContain('filename_char_mismatch');
  });

  it('allows fast early-level progression on RubinOT/OT servers without warn/critical, while catching drops', () => {
    const current = makeProfile({ level: 25, distanceSkill: 60, magicLevel: 12 });
    const jumpRes = evaluateSkillsUpdate({
      current,
      capture: makeCapture({ level: 140, distance: 72, magic: 18 }),
      serverPreset: 'rubinot',
      serverMultiplierPct: 100,
    });

    expect(jumpRes.isFastServer).toBe(true);
    expect(jumpRes.severity).toBe('info');
    expect(jumpRes.defaultApplyChecked).toBe(true);
    expect(jumpRes.flags.map((f) => f.code)).toContain('level_jump_info');

    const dropRes = evaluateSkillsUpdate({
      current: makeProfile({ level: 140, distanceSkill: 72, magicLevel: 18 }),
      capture: makeCapture({ level: 80, distance: 72, magic: 18 }),
      serverPreset: 'rubinot',
      serverMultiplierPct: 100,
    });

    expect(dropRes.severity).toBe('critical');
    expect(dropRes.defaultApplyChecked).toBe(false);
    expect(dropRes.flags.map((f) => f.code)).toContain('level_drop_critical');
  });

  it('flags huge level jump on global server as critical', () => {
    const res = evaluateSkillsUpdate({
      current: makeProfile({ level: 120 }),
      capture: makeCapture({ level: 300 }),
      serverPreset: 'global',
      serverMultiplierPct: 100,
    });

    expect(res.severity).toBe('critical');
    expect(res.defaultApplyChecked).toBe(false);
    expect(res.flags.map((f) => f.code)).toContain('level_jump_critical');
  });

  it('detects vocation skill signature mismatches across EK, RP, MS, ED and EM', () => {
    expect(
      checkVocationSkillSignature('ms', makeCapture({ sword: 95, bestEkMeleeSkill: { skill: 'sword', value: 95 }, magic: 9 }))
        .map((f) => f.code),
    ).toContain('vocation_mage_high_physical');

    expect(
      checkVocationSkillSignature('rp', makeCapture({ axe: 105, bestEkMeleeSkill: { skill: 'axe', value: 105 }, distance: 25 }))
        .map((f) => f.code),
    ).toContain('vocation_rp_looks_ek');

    expect(
      checkVocationSkillSignature('ek', makeCapture({ club: 25, bestEkMeleeSkill: { skill: 'club', value: 25 }, magic: 88 }))
        .map((f) => f.code),
    ).toContain('vocation_ek_looks_mage');

    expect(
      checkVocationSkillSignature('ek', makeCapture({ sword: 22, bestEkMeleeSkill: { skill: 'sword', value: 22 }, distance: 105 }))
        .map((f) => f.code),
    ).toContain('vocation_ek_looks_rp');

    expect(
      checkVocationSkillSignature('em', makeCapture({ fist: 30, distance: 100 }))
        .map((f) => f.code),
    ).toContain('vocation_em_wrong_primary');
  });

  it('leaves defaultApplyChecked=false on warn severity as well', () => {
    const res = evaluateSkillsUpdate({
      current: makeProfile({ distanceSkill: 104 }),
      capture: makeCapture({ level: 180, distance: 96 }), // -8 drop → warn
      serverPreset: 'global',
      serverMultiplierPct: 100,
    });

    expect(res.severity).toBe('warn');
    expect(res.defaultApplyChecked).toBe(false);
    expect(res.flags.map((f) => f.code)).toContain('primary_skill_drop_warn');
  });

  it('ignores undefined fields during partial scroll without generating diffs', () => {
    const current = makeProfile({ critChancePct: 12, critExtraDmgPct: 60 });
    const diffs = computeSkillsFieldDiffs(
      current,
      makeCapture({ level: 181, magic: undefined, distance: undefined, critChancePct: undefined }),
    );

    expect(diffs).toEqual([{ field: 'level', from: 180, to: 181, delta: 1 }]);
  });

  it('uses fist for EM meleeSkill and best EK weapon skill for EK meleeSkill', () => {
    const emDiffs = computeSkillsFieldDiffs(
      makeProfile({ vocation: 'em', meleeSkill: 80 }),
      makeCapture({ fist: 85, sword: 20, bestEkMeleeSkill: { skill: 'sword', value: 20 } }),
    );
    expect(emDiffs).toEqual([
      { field: 'meleeSkill', from: 80, to: 85, delta: 5, sourceSkill: 'fist' },
    ]);

    const ekDiffs = computeSkillsFieldDiffs(
      makeProfile({ vocation: 'ek', meleeSkill: 100 }),
      makeCapture({ axe: 108, sword: 40, bestEkMeleeSkill: { skill: 'axe', value: 108 } }),
    );
    expect(ekDiffs).toEqual([
      { field: 'meleeSkill', from: 100, to: 108, delta: 8, sourceSkill: 'axe' },
    ]);
  });

  it('softens jump flags on fresh default profiles', () => {
    const fresh: SkillsProfileSnapshot = {
      name: 'MS Principal',
      vocation: 'ms',
      level: DEFAULT_COMBAT_STATS.level,
      magicLevel: DEFAULT_COMBAT_STATS.magicLevel,
      meleeSkill: DEFAULT_COMBAT_STATS.meleeSkill,
      distanceSkill: DEFAULT_COMBAT_STATS.distanceSkill,
      critChancePct: 10,
      critExtraDmgPct: 50,
    };
    const res = evaluateSkillsUpdate({
      current: fresh,
      capture: makeCapture({ level: 420, magic: 105 }),
      serverPreset: 'global',
      serverMultiplierPct: 100,
    });
    expect(res.isFreshProfile).toBe(true);
    expect(res.severity).toBe('info');
    expect(res.defaultApplyChecked).toBe(true);
  });
});
