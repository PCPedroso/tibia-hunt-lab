import {
  parseNativeCaptureFilename,
  type EkMeleeSkillKind,
  type SkillsCapture,
} from '@/lib/analyserImage';
import { DEFAULT_COMBAT_STATS, VOCATION_META, type VocationId } from '@/lib/spells';
import type { ServerPresetId } from '@/lib/theme';

export type AnomalySeverity = 'none' | 'info' | 'warn' | 'critical';

export type SkillsDiffField =
  | 'level'
  | 'magicLevel'
  | 'meleeSkill'
  | 'distanceSkill'
  | 'critChancePct'
  | 'critExtraDmgPct';

export type SkillsAnomalyCode =
  | 'filename_char_mismatch'
  | 'filename_level_mismatch'
  | 'vocation_ek_looks_mage'
  | 'vocation_ek_looks_rp'
  | 'vocation_rp_looks_ek'
  | 'vocation_rp_looks_mage'
  | 'vocation_mage_high_physical'
  | 'vocation_mage_inverted_ml'
  | 'vocation_em_wrong_primary'
  | 'vocation_ratio_soft'
  | 'level_drop_warn'
  | 'level_drop_critical'
  | 'level_jump_info'
  | 'level_jump_warn'
  | 'level_jump_critical'
  | 'primary_skill_drop_warn'
  | 'primary_skill_drop_critical'
  | 'primary_skill_jump_warn'
  | 'primary_skill_jump_critical'
  | 'secondary_skill_delta_warn'
  | 'secondary_skill_delta_critical'
  | 'crit_chance_jump_warn'
  | 'crit_extra_jump_warn';

export interface SkillsFieldDiff {
  field: SkillsDiffField;
  from: number;
  to: number;
  delta: number;
  sourceSkill?: EkMeleeSkillKind | 'fist';
}

export interface SkillsAnomalyFlag {
  code: SkillsAnomalyCode;
  severity: Exclude<AnomalySeverity, 'none'>;
  params: Record<string, string | number>;
}

export interface SkillsProfileSnapshot {
  name: string;
  vocation: VocationId;
  level: number;
  magicLevel: number;
  meleeSkill: number;
  distanceSkill: number;
  critChancePct: number;
  critExtraDmgPct: number;
}

export interface EvaluateSkillsUpdateInput {
  current: SkillsProfileSnapshot;
  capture: SkillsCapture;
  serverPreset: ServerPresetId;
  serverMultiplierPct: number;
  fileName?: string;
}

export interface SkillsEvaluationResult {
  severity: AnomalySeverity;
  hasChanges: boolean;
  diffs: SkillsFieldDiff[];
  flags: SkillsAnomalyFlag[];
  isFreshProfile: boolean;
  isFastServer: boolean;
  defaultApplyChecked: boolean;
}

const SEVERITY_RANK: Record<AnomalySeverity, number> = {
  none: 0,
  info: 1,
  warn: 2,
  critical: 3,
};

const GENERIC_NAME_PATTERNS: RegExp[] = [
  /^(ek|rp|ed|ms|em)\s+(principal|main)$/i,
  /^(ek|rp|ed|ms|em)\s*#\d+$/i,
  /^(knight|paladin|druid|sorcerer|monk)\s+(principal|main|#\d+)$/i,
  /^(personagem|character|char|slot)\s*(principal|main|#?\d+)?$/i,
];

export function normalizeCharacterName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function isGenericCharacterName(name: string): boolean {
  const trimmed = name.trim();
  if (!trimmed) return true;
  return GENERIC_NAME_PATTERNS.some((pattern) => pattern.test(trimmed));
}

export function isDefaultFreshProfile(current: SkillsProfileSnapshot): boolean {
  if (!isGenericCharacterName(current.name)) return false;
  return (
    current.level === DEFAULT_COMBAT_STATS.level &&
    current.magicLevel === DEFAULT_COMBAT_STATS.magicLevel &&
    current.meleeSkill === DEFAULT_COMBAT_STATS.meleeSkill &&
    current.distanceSkill === DEFAULT_COMBAT_STATS.distanceSkill
  );
}

function getBestMelee(capture: SkillsCapture): { value: number; skill?: EkMeleeSkillKind } | null {
  if (capture.bestEkMeleeSkill && Number.isFinite(capture.bestEkMeleeSkill.value)) {
    return {
      value: Math.round(capture.bestEkMeleeSkill.value),
      skill: capture.bestEkMeleeSkill.skill,
    };
  }
  const candidates: Array<{ skill: EkMeleeSkillKind; value: number | undefined }> = [
    { skill: 'sword', value: capture.sword },
    { skill: 'axe', value: capture.axe },
    { skill: 'club', value: capture.club },
  ];
  let best: { value: number; skill: EkMeleeSkillKind } | null = null;
  for (const c of candidates) {
    if (c.value === undefined || !Number.isFinite(c.value)) continue;
    const rounded = Math.round(c.value);
    if (!best || rounded > best.value) {
      best = { skill: c.skill, value: rounded };
    }
  }
  return best;
}

function maxSeverity(flags: SkillsAnomalyFlag[]): AnomalySeverity {
  let highest: AnomalySeverity = 'none';
  for (const flag of flags) {
    if (SEVERITY_RANK[flag.severity] > SEVERITY_RANK[highest]) {
      highest = flag.severity;
    }
  }
  return highest;
}

export function checkVocationSkillSignature(
  vocation: VocationId,
  capture: SkillsCapture,
): SkillsAnomalyFlag[] {
  const flags: SkillsAnomalyFlag[] = [];
  const vocLabel = VOCATION_META[vocation].short;
  const bestMelee = getBestMelee(capture)?.value ?? 0;
  const hasMelee = getBestMelee(capture) !== null;
  const distance = capture.distance !== undefined ? Math.round(capture.distance) : 0;
  const hasDistance = capture.distance !== undefined;
  const magic = capture.magic !== undefined ? Math.round(capture.magic) : 0;
  const hasMagic = capture.magic !== undefined;
  const fist = capture.fist !== undefined ? Math.round(capture.fist) : 0;
  const hasFist = capture.fist !== undefined;
  const level = capture.level ?? 0;

  if (vocation === 'ek') {
    if (hasMagic && hasMelee && magic >= 45 && magic > bestMelee) {
      flags.push({
        code: 'vocation_ek_looks_mage',
        severity: 'critical',
        params: { voc: vocLabel, magic, melee: bestMelee },
      });
    } else if (hasDistance && hasMelee && distance >= 60 && distance >= bestMelee + 15) {
      flags.push({
        code: 'vocation_ek_looks_rp',
        severity: 'critical',
        params: { voc: vocLabel, distance, melee: bestMelee },
      });
    }
  } else if (vocation === 'rp') {
    if (hasMelee && hasDistance && bestMelee >= 60 && bestMelee >= distance + 15) {
      flags.push({
        code: 'vocation_rp_looks_ek',
        severity: 'critical',
        params: { voc: vocLabel, melee: bestMelee, distance },
      });
    } else if (hasMagic && hasDistance && level >= 80 && magic >= 60 && distance < 40) {
      flags.push({
        code: 'vocation_rp_looks_mage',
        severity: 'critical',
        params: { voc: vocLabel, magic, distance },
      });
    } else if (hasMagic && hasDistance && magic >= distance + 50) {
      flags.push({
        code: 'vocation_ratio_soft',
        severity: 'warn',
        params: { voc: vocLabel },
      });
    }
  } else if (vocation === 'ms' || vocation === 'ed') {
    if (
      (hasMelee && bestMelee >= 65) ||
      (hasDistance && distance >= 65) ||
      (hasFist && fist >= 65)
    ) {
      const highestPhysical = Math.max(bestMelee, distance, fist);
      flags.push({
        code: 'vocation_mage_high_physical',
        severity: 'critical',
        params: { voc: vocLabel, physical: highestPhysical },
      });
    } else if (
      hasMagic &&
      level >= 50 &&
      magic < 25 &&
      Math.max(bestMelee, distance, fist) >= magic + 30
    ) {
      flags.push({
        code: 'vocation_mage_inverted_ml',
        severity: 'critical',
        params: { voc: vocLabel, magic, physical: Math.max(bestMelee, distance, fist) },
      });
    } else if (
      (hasMelee && bestMelee >= 40 && bestMelee < 65) ||
      (hasDistance && distance >= 40 && distance < 65)
    ) {
      flags.push({
        code: 'vocation_ratio_soft',
        severity: 'warn',
        params: { voc: vocLabel },
      });
    }
  } else if (vocation === 'em') {
    const offPhysical = Math.max(hasDistance ? distance : 0, hasMelee ? bestMelee : 0);
    if (hasFist && offPhysical >= 60 && offPhysical >= fist + 20) {
      flags.push({
        code: 'vocation_em_wrong_primary',
        severity: 'critical',
        params: { voc: vocLabel, physical: offPhysical, fist },
      });
    }
  }

  return flags;
}

export function computeSkillsFieldDiffs(
  current: SkillsProfileSnapshot,
  capture: SkillsCapture,
): SkillsFieldDiff[] {
  const diffs: SkillsFieldDiff[] = [];

  if (capture.level !== undefined) {
    const to = Math.max(1, Math.round(capture.level));
    if (to !== current.level) {
      diffs.push({ field: 'level', from: current.level, to, delta: to - current.level });
    }
  }

  if (capture.magic !== undefined) {
    const to = Math.max(0, Math.round(capture.magic));
    if (to !== current.magicLevel) {
      diffs.push({
        field: 'magicLevel',
        from: current.magicLevel,
        to,
        delta: to - current.magicLevel,
      });
    }
  }

  if (current.vocation === 'em') {
    if (capture.fist !== undefined) {
      const to = Math.max(10, Math.round(capture.fist));
      if (to !== current.meleeSkill) {
        diffs.push({
          field: 'meleeSkill',
          from: current.meleeSkill,
          to,
          delta: to - current.meleeSkill,
          sourceSkill: 'fist',
        });
      }
    }
  } else {
    const bestMelee = getBestMelee(capture);
    if (bestMelee) {
      const to = Math.max(10, bestMelee.value);
      if (to !== current.meleeSkill) {
        diffs.push({
          field: 'meleeSkill',
          from: current.meleeSkill,
          to,
          delta: to - current.meleeSkill,
          sourceSkill: bestMelee.skill,
        });
      }
    }
  }

  if (capture.distance !== undefined) {
    const to = Math.max(10, Math.round(capture.distance));
    if (to !== current.distanceSkill) {
      diffs.push({
        field: 'distanceSkill',
        from: current.distanceSkill,
        to,
        delta: to - current.distanceSkill,
      });
    }
  }

  if (capture.critChancePct !== undefined) {
    const to = Math.min(100, Math.max(0, capture.critChancePct));
    if (Math.abs(to - current.critChancePct) >= 0.05) {
      diffs.push({
        field: 'critChancePct',
        from: current.critChancePct,
        to,
        delta: Number((to - current.critChancePct).toFixed(2)),
      });
    }
  }

  if (capture.critExtraDmgPct !== undefined) {
    const to = Math.max(0, capture.critExtraDmgPct);
    if (Math.abs(to - current.critExtraDmgPct) >= 0.05) {
      diffs.push({
        field: 'critExtraDmgPct',
        from: current.critExtraDmgPct,
        to,
        delta: Number((to - current.critExtraDmgPct).toFixed(2)),
      });
    }
  }

  return diffs;
}

function primarySkillFieldForVocation(vocation: VocationId): SkillsDiffField {
  if (vocation === 'ek' || vocation === 'em') return 'meleeSkill';
  if (vocation === 'rp') return 'distanceSkill';
  return 'magicLevel';
}

export function evaluateSkillsUpdate(
  input: EvaluateSkillsUpdateInput,
): SkillsEvaluationResult {
  const { current, capture, serverPreset, serverMultiplierPct, fileName } = input;
  const isFastServer = serverPreset !== 'global' || serverMultiplierPct > 100;
  const isFreshProfile = isDefaultFreshProfile(current);
  const diffs = computeSkillsFieldDiffs(current, capture);
  const hasChanges = diffs.length > 0;
  const flags: SkillsAnomalyFlag[] = [];

  // A. File identity checks (highest priority)
  if (fileName) {
    const nativeName = parseNativeCaptureFilename(fileName);
    if (nativeName) {
      if (!isGenericCharacterName(current.name)) {
        const expectedNorm = normalizeCharacterName(current.name);
        const fileNorm = normalizeCharacterName(nativeName.characterName);
        if (expectedNorm && fileNorm && expectedNorm !== fileNorm) {
          flags.push({
            code: 'filename_char_mismatch',
            severity: 'critical',
            params: { fileName: nativeName.characterName, charName: current.name },
          });
        }
      }
      if (
        capture.level !== undefined &&
        Math.abs(nativeName.level - capture.level) >= 2
      ) {
        flags.push({
          code: 'filename_level_mismatch',
          severity: 'critical',
          params: { from: nativeName.level, to: Math.round(capture.level) },
        });
      }
    }
  }

  // B. Vocation skill signature checks
  flags.push(...checkVocationSkillSignature(current.vocation, capture));

  // C. Deltas calibrated by server pace and level band
  const primaryField = primarySkillFieldForVocation(current.vocation);

  for (const diff of diffs) {
    if (diff.field === 'level') {
      if (diff.delta <= -3) {
        flags.push({
          code: 'level_drop_critical',
          severity: isFreshProfile ? 'warn' : 'critical',
          params: { from: diff.from, to: diff.to },
        });
      } else if (diff.delta < 0) {
        flags.push({
          code: 'level_drop_warn',
          severity: 'warn',
          params: { from: diff.from, to: diff.to },
        });
      } else if (diff.delta > 0) {
        if (isFreshProfile) {
          flags.push({
            code: 'level_jump_info',
            severity: 'info',
            params: { from: diff.from, to: diff.to },
          });
        } else if (isFastServer) {
          if (current.level < 150) {
            if (diff.delta > 25) {
              flags.push({
                code: 'level_jump_info',
                severity: 'info',
                params: { from: diff.from, to: diff.to },
              });
            }
          } else if (diff.delta > 250) {
            flags.push({
              code: 'level_jump_critical',
              severity: 'critical',
              params: { from: diff.from, to: diff.to },
            });
          } else if (diff.delta > 100) {
            flags.push({
              code: 'level_jump_warn',
              severity: 'warn',
              params: { from: diff.from, to: diff.to },
            });
          }
        } else {
          if (current.level < 100) {
            if (diff.delta > 200) {
              flags.push({
                code: 'level_jump_critical',
                severity: 'critical',
                params: { from: diff.from, to: diff.to },
              });
            } else if (diff.delta > 80) {
              flags.push({
                code: 'level_jump_warn',
                severity: 'warn',
                params: { from: diff.from, to: diff.to },
              });
            }
          } else {
            if (diff.delta > 120) {
              flags.push({
                code: 'level_jump_critical',
                severity: 'critical',
                params: { from: diff.from, to: diff.to },
              });
            } else if (diff.delta > 40) {
              flags.push({
                code: 'level_jump_warn',
                severity: 'warn',
                params: { from: diff.from, to: diff.to },
              });
            }
          }
        }
      }
      continue;
    }

    if (diff.field === primaryField) {
      if (diff.delta <= -13) {
        flags.push({
          code: 'primary_skill_drop_critical',
          severity: isFreshProfile ? 'warn' : 'critical',
          params: { from: diff.from, to: diff.to, field: diff.field },
        });
      } else if (diff.delta <= -6) {
        flags.push({
          code: 'primary_skill_drop_warn',
          severity: 'warn',
          params: { from: diff.from, to: diff.to, field: diff.field },
        });
      } else {
        const warnJump = isFastServer ? 25 : 15;
        const critJump = isFastServer ? 45 : 30;
        if (diff.delta > critJump) {
          flags.push({
            code: 'primary_skill_jump_critical',
            severity: isFreshProfile ? 'warn' : 'critical',
            params: { from: diff.from, to: diff.to, field: diff.field },
          });
        } else if (diff.delta > warnJump) {
          flags.push({
            code: 'primary_skill_jump_warn',
            severity: 'warn',
            params: { from: diff.from, to: diff.to, field: diff.field },
          });
        }
      }
      continue;
    }

    if (
      diff.field === 'magicLevel' ||
      diff.field === 'meleeSkill' ||
      diff.field === 'distanceSkill'
    ) {
      // Skip secondary skill mismatch noise if the profile is fresh
      if (isFreshProfile) continue;
      // Only flag secondary skills that actually represent a meaningful trained track
      const absDelta = Math.abs(diff.delta);
      const warnThreshold = isFastServer ? 18 : 12;
      const critThreshold = isFastServer ? 35 : 25;
      if (absDelta >= critThreshold) {
        flags.push({
          code: 'secondary_skill_delta_critical',
          severity: 'critical',
          params: { from: diff.from, to: diff.to, field: diff.field },
        });
      } else if (absDelta >= warnThreshold) {
        flags.push({
          code: 'secondary_skill_delta_warn',
          severity: 'warn',
          params: { from: diff.from, to: diff.to, field: diff.field },
        });
      }
      continue;
    }

    if (diff.field === 'critChancePct' && Math.abs(diff.delta) > 20) {
      flags.push({
        code: 'crit_chance_jump_warn',
        severity: 'warn',
        params: { from: diff.from, to: diff.to },
      });
    } else if (diff.field === 'critExtraDmgPct' && Math.abs(diff.delta) > 40) {
      flags.push({
        code: 'crit_extra_jump_warn',
        severity: 'warn',
        params: { from: diff.from, to: diff.to },
      });
    }
  }

  const severity = maxSeverity(flags);
  const defaultApplyChecked =
    hasChanges && (severity === 'none' || severity === 'info');

  return {
    severity,
    hasChanges,
    diffs,
    flags,
    isFreshProfile,
    isFastServer,
    defaultApplyChecked,
  };
}
