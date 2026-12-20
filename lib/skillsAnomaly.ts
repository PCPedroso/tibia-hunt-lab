import {
  type SkillsCapture,
  parseNativeCaptureFilename,
} from '@/lib/analyserImage';
import { VOCATION_META, type VocationId } from '@/lib/spells';
import type { ServerPresetId } from '@/lib/theme';

export type AnomalySeverity = 'none' | 'info' | 'warn' | 'critical';

export type SkillsFieldKey =
  | 'level'
  | 'magicLevel'
  | 'meleeSkill'
  | 'distanceSkill'
  | 'critChancePct'
  | 'critExtraDmgPct';

export interface SkillsProfileSnapshot {
  name?: string;
  vocation: VocationId;
  level: number;
  magicLevel: number;
  meleeSkill: number;
  distanceSkill: number;
  critChancePct: number;
  critExtraDmgPct: number;
}

export interface SkillsFieldDiff {
  field: SkillsFieldKey;
  from: number;
  to: number;
  delta: number;
  sourceSkill?: string;
}

export interface SkillsAnomalyFlag {
  code: string;
  severity: Exclude<AnomalySeverity, 'none'>;
  params?: Record<string, string | number>;
}

export interface SkillsEvaluationResult {
  hasChanges: boolean;
  diffs: SkillsFieldDiff[];
  flags: SkillsAnomalyFlag[];
  severity: AnomalySeverity;
  defaultApplyChecked: boolean;
}

export interface EvaluateSkillsUpdateInput {
  current: SkillsProfileSnapshot;
  capture: SkillsCapture;
  serverPreset: ServerPresetId;
  serverMultiplierPct: number;
  fileName?: string;
}

const SEVERITY_RANK: Record<AnomalySeverity, number> = {
  none: 0,
  info: 1,
  warn: 2,
  critical: 3,
};

function maxSeverity(a: AnomalySeverity, b: AnomalySeverity): AnomalySeverity {
  return SEVERITY_RANK[b] > SEVERITY_RANK[a] ? b : a;
}

export function normalizeCharacterName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ');
}

export function isGenericCharacterName(name?: string | null): boolean {
  if (!name) return true;
  const normalized = normalizeCharacterName(name);
  if (!normalized) return true;
  return /^(ek|rp|ed|ms|em)\s+(principal|#\d+)$/i.test(normalized);
}

function isDefaultFreshProfile(current: SkillsProfileSnapshot): boolean {
  return isGenericCharacterName(current.name) && current.level <= 200;
}

function getBestMelee(capture: SkillsCapture): { skill?: string; value: number } {
  if (capture.bestEkMeleeSkill) {
    return {
      skill: capture.bestEkMeleeSkill.skill,
      value: capture.bestEkMeleeSkill.value,
    };
  }
  const candidates: Array<{ skill: string; value: number }> = [];
  if (typeof capture.sword === 'number') candidates.push({ skill: 'sword', value: capture.sword });
  if (typeof capture.axe === 'number') candidates.push({ skill: 'axe', value: capture.axe });
  if (typeof capture.club === 'number') candidates.push({ skill: 'club', value: capture.club });
  if (candidates.length === 0) return { value: 0 };
  candidates.sort((a, b) => b.value - a.value);
  return candidates[0] as { skill: string; value: number };
}

export function checkVocationSkillSignature(
  vocation: VocationId,
  capture: SkillsCapture,
): SkillsAnomalyFlag[] {
  const flags: SkillsAnomalyFlag[] = [];
  const vocLabel = VOCATION_META[vocation]?.short ?? vocation.toUpperCase();
  const bestMelee = getBestMelee(capture).value;
  const distance = capture.distance ?? 0;
  const magic = capture.magic ?? 0;
  const fist = capture.fist ?? 0;
  const level = capture.level ?? 0;
  const maxPhysical = Math.max(bestMelee, distance, fist);

  if (vocation === 'ek') {
    if (typeof capture.magic === 'number' && magic >= 45 && magic > bestMelee) {
      flags.push({
        code: 'vocation_ek_looks_mage',
        severity: 'critical',
        params: { magic, melee: bestMelee, voc: vocLabel },
      });
    } else if (
      typeof capture.distance === 'number' &&
      distance >= 60 &&
      distance >= bestMelee + 15
    ) {
      flags.push({
        code: 'vocation_ek_looks_rp',
        severity: 'critical',
        params: { distance, melee: bestMelee, voc: vocLabel },
      });
    }
    return flags;
  }

  if (vocation === 'rp') {
    if (
      typeof capture.distance === 'number' &&
      bestMelee >= 60 &&
      bestMelee >= distance + 15
    ) {
      flags.push({
        code: 'vocation_rp_looks_ek',
        severity: 'critical',
        params: { melee: bestMelee, distance, voc: vocLabel },
      });
    } else if (
      typeof capture.magic === 'number' &&
      typeof capture.distance === 'number' &&
      magic >= 60 &&
      distance < 40 &&
      level >= 80
    ) {
      flags.push({
        code: 'vocation_rp_looks_mage',
        severity: 'critical',
        params: { magic, distance, voc: vocLabel },
      });
    } else if (
      typeof capture.magic === 'number' &&
      typeof capture.distance === 'number' &&
      magic >= distance + 50
    ) {
      flags.push({
        code: 'vocation_ratio_soft',
        severity: 'warn',
        params: { voc: vocLabel },
      });
    }
    return flags;
  }

  if (vocation === 'ms' || vocation === 'ed') {
    if (
      level >= 50 &&
      typeof capture.magic === 'number' &&
      magic < 25 &&
      maxPhysical >= magic + 30
    ) {
      flags.push({
        code: 'vocation_mage_inverted_ml',
        severity: 'critical',
        params: { magic, physical: maxPhysical, voc: vocLabel },
      });
    } else if (maxPhysical >= 65) {
      flags.push({
        code: 'vocation_mage_high_physical',
        severity: 'critical',
        params: { physical: maxPhysical, voc: vocLabel },
      });
    } else if (bestMelee >= 40 && bestMelee < 65) {
      flags.push({
        code: 'vocation_ratio_soft',
        severity: 'warn',
        params: { voc: vocLabel },
      });
    }
    return flags;
  }

  if (vocation === 'em') {
    const offPhysical = Math.max(distance, bestMelee);
    if (offPhysical >= 60 && offPhysical >= fist + 20) {
      flags.push({
        code: 'vocation_em_wrong_primary',
        severity: 'critical',
        params: { physical: offPhysical, fist, voc: vocLabel },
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

  if (typeof capture.level === 'number' && capture.level !== current.level) {
    diffs.push({
      field: 'level',
      from: current.level,
      to: capture.level,
      delta: capture.level - current.level,
    });
  }

  if (typeof capture.magic === 'number' && capture.magic !== current.magicLevel) {
    diffs.push({
      field: 'magicLevel',
      from: current.magicLevel,
      to: capture.magic,
      delta: capture.magic - current.magicLevel,
    });
  }

  if (current.vocation === 'em') {
    if (typeof capture.fist === 'number' && capture.fist !== current.meleeSkill) {
      diffs.push({
        field: 'meleeSkill',
        from: current.meleeSkill,
        to: capture.fist,
        delta: capture.fist - current.meleeSkill,
        sourceSkill: 'Fist',
      });
    }
  } else {
    const bestMelee = getBestMelee(capture);
    if (bestMelee.skill && bestMelee.value !== current.meleeSkill) {
      diffs.push({
        field: 'meleeSkill',
        from: current.meleeSkill,
        to: bestMelee.value,
        delta: bestMelee.value - current.meleeSkill,
        sourceSkill:
          bestMelee.skill.charAt(0).toUpperCase() + bestMelee.skill.slice(1),
      });
    }
  }

  if (typeof capture.distance === 'number' && capture.distance !== current.distanceSkill) {
    diffs.push({
      field: 'distanceSkill',
      from: current.distanceSkill,
      to: capture.distance,
      delta: capture.distance - current.distanceSkill,
    });
  }

  if (
    typeof capture.critChancePct === 'number' &&
    capture.critChancePct !== current.critChancePct
  ) {
    diffs.push({
      field: 'critChancePct',
      from: current.critChancePct,
      to: capture.critChancePct,
      delta: capture.critChancePct - current.critChancePct,
    });
  }

  if (
    typeof capture.critExtraDmgPct === 'number' &&
    capture.critExtraDmgPct !== current.critExtraDmgPct
  ) {
    diffs.push({
      field: 'critExtraDmgPct',
      from: current.critExtraDmgPct,
      to: capture.critExtraDmgPct,
      delta: capture.critExtraDmgPct - current.critExtraDmgPct,
    });
  }

  return diffs;
}

function getPrimarySkillField(vocation: VocationId): SkillsFieldKey {
  if (vocation === 'ek' || vocation === 'em') return 'meleeSkill';
  if (vocation === 'rp') return 'distanceSkill';
  return 'magicLevel';
}

export function evaluateSkillsUpdate(
  input: EvaluateSkillsUpdateInput,
): SkillsEvaluationResult {
  const { current, capture, serverPreset, serverMultiplierPct, fileName } = input;
  const diffs = computeSkillsFieldDiffs(current, capture);
  const flags: SkillsAnomalyFlag[] = [];

  const isFastServer = serverPreset !== 'global' || serverMultiplierPct > 100;
  const isEarlyLevel = current.level < 150;
  const isFreshDefault = isDefaultFreshProfile(current);

  if (fileName) {
    const parsed = parseNativeCaptureFilename(fileName);
    if (parsed) {
      if (
        !isGenericCharacterName(current.name) &&
        normalizeCharacterName(parsed.characterName) !==
          normalizeCharacterName(current.name ?? '')
      ) {
        flags.push({
          code: 'filename_char_mismatch',
          severity: 'critical',
          params: {
            fileName: parsed.characterName,
            charName: current.name ?? '',
          },
        });
      }
      if (
        typeof capture.level === 'number' &&
        Math.abs(parsed.level - capture.level) >= 2
      ) {
        flags.push({
          code: 'filename_level_mismatch',
          severity: 'critical',
          params: { from: parsed.level, to: capture.level },
        });
      }
    }
  }

  flags.push(...checkVocationSkillSignature(current.vocation, capture));

  const primaryField = getPrimarySkillField(current.vocation);

  for (const diff of diffs) {
    if (diff.field === 'level') {
      if (diff.delta <= -3) {
        flags.push({
          code: 'level_drop_critical',
          severity: 'critical',
          params: { from: diff.from, to: diff.to },
        });
      } else if (diff.delta < 0) {
        flags.push({
          code: 'level_drop_warn',
          severity: 'warn',
          params: { from: diff.from, to: diff.to },
        });
      } else if (diff.delta > 0) {
        if (isFastServer && isEarlyLevel) {
          if (diff.delta > 40) {
            flags.push({
              code: 'level_jump_info',
              severity: 'info',
              params: { from: diff.from, to: diff.to },
            });
          }
        } else {
          const warnThreshold = isFastServer
            ? 100
            : current.level < 100
              ? 80
              : 40;
          const criticalThreshold = isFastServer
            ? 250
            : current.level < 100
              ? 200
              : 120;
          if (diff.delta > criticalThreshold) {
            flags.push({
              code: isFreshDefault ? 'level_jump_warn' : 'level_jump_critical',
              severity: isFreshDefault ? 'warn' : 'critical',
              params: { from: diff.from, to: diff.to },
            });
          } else if (diff.delta > warnThreshold) {
            flags.push({
              code: isFreshDefault ? 'level_jump_info' : 'level_jump_warn',
              severity: isFreshDefault ? 'info' : 'warn',
              params: { from: diff.from, to: diff.to },
            });
          }
        }
      }
      continue;
    }

    if (diff.field === primaryField) {
      if (diff.delta <= -13) {
        flags.push({
          code: 'primary_skill_drop_critical',
          severity: 'critical',
          params: { from: diff.from, to: diff.to },
        });
      } else if (diff.delta <= -6) {
        flags.push({
          code: 'primary_skill_drop_warn',
          severity: 'warn',
          params: { from: diff.from, to: diff.to },
        });
      } else if (diff.delta > (isFastServer ? 45 : 30)) {
        flags.push({
          code: isFreshDefault
            ? 'primary_skill_jump_warn'
            : 'primary_skill_jump_critical',
          severity: isFreshDefault ? 'warn' : 'critical',
          params: { from: diff.from, to: diff.to },
        });
      } else if (diff.delta > (isFastServer ? 25 : 15)) {
        flags.push({
          code: 'primary_skill_jump_warn',
          severity: 'warn',
          params: { from: diff.from, to: diff.to },
        });
      }
      continue;
    }

    if (
      diff.field === 'magicLevel' ||
      diff.field === 'meleeSkill' ||
      diff.field === 'distanceSkill'
    ) {
      const absDelta = Math.abs(diff.delta);
      const warnThreshold = isFastServer ? 18 : 12;
      const criticalThreshold = isFastServer ? 35 : 25;
      if (absDelta >= criticalThreshold) {
        flags.push({
          code: 'secondary_skill_delta_critical',
          severity: 'critical',
          params: { from: diff.from, to: diff.to },
        });
      } else if (absDelta >= warnThreshold) {
        flags.push({
          code: 'secondary_skill_delta_warn',
          severity: 'warn',
          params: { from: diff.from, to: diff.to },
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

  let severity: AnomalySeverity = 'none';
  for (const flag of flags) {
    severity = maxSeverity(severity, flag.severity);
  }

  const hasChanges = diffs.length > 0;
  const defaultApplyChecked =
    hasChanges && (severity === 'none' || severity === 'info');

  return {
    hasChanges,
    diffs,
    flags,
    severity,
    defaultApplyChecked,
  };
}
