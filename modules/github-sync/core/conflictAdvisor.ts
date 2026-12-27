import type { DiffEntry, RecommendedConflictResolution } from '../types';
import { isIndentOnlyDiff } from './diff3';

const TEST_PATH_RE = /(?:^|\/)(?:__tests__\/|.*\.(?:test|spec)\.[cm]?[jt]sx?$)/i;
const TEST_CASE_RE = /\b(?:it|test)\s*(?:\.(?:only|skip|todo|each))?\s*\(/g;
const EXPECT_RE = /\bexpect\s*\(/g;

export interface TestMarkerCounts {
  cases: number;
  expects: number;
  lines: number;
}

export interface RemoteRegressionResult {
  regressed: boolean;
  droppedCases: number;
  droppedExpects: number;
  droppedLines: number;
  reason: string;
}

export function isTestFilePath(filePath: string): boolean {
  return TEST_PATH_RE.test(filePath.replace(/\\/g, '/'));
}

export function countTestMarkers(text: string): TestMarkerCounts {
  const cases = (text.match(TEST_CASE_RE) ?? []).length;
  const expects = (text.match(EXPECT_RE) ?? []).length;
  const lines = text.split(/\r?\n/).filter((line) => line.trim().length > 0).length;
  return { cases, expects, lines };
}

/**
 * Detects when the remote version of a test file appears to drop test cases,
 * assertions, or a substantial block of lines present locally (common symptom
 * of an accidental revert from a stale branch/snapshot).
 */
export function detectRemoteRegression(params: {
  path: string;
  localText: string;
  remoteText: string;
}): RemoteRegressionResult | null {
  if (!isTestFilePath(params.path)) return null;

  const localCounts = countTestMarkers(params.localText);
  const remoteCounts = countTestMarkers(params.remoteText);

  const droppedCases = Math.max(0, localCounts.cases - remoteCounts.cases);
  const droppedExpects = Math.max(0, localCounts.expects - remoteCounts.expects);
  const droppedLines = Math.max(0, localCounts.lines - remoteCounts.lines);

  const isSevereDrop =
    droppedCases > 0 ||
    (droppedExpects >= 3 && droppedLines >= 8) ||
    droppedLines >= 25;

  if (!isSevereDrop) return null;

  const parts: string[] = [];
  if (droppedLines > 0) parts.push(`${droppedLines} linha(s)`);
  if (droppedCases > 0) parts.push(`${droppedCases} teste(s)`);
  else if (droppedExpects > 0) parts.push(`${droppedExpects} asserção(ões)`);

  return {
    regressed: true,
    droppedCases,
    droppedExpects,
    droppedLines,
    reason: `Remoto remove ${parts.join(' e ')} presentes localmente — possível reversão acidental.`,
  };
}

export interface LocalAncestorMatch {
  sha: string;
  shortSha: string;
  label: string;
}

export function formatCommitShortLabel(message: string, shortSha: string): string {
  const prMatch = message.match(/pull request #(\d+)/i);
  if (prMatch) return `PR #${prMatch[1]} (${shortSha})`;
  return shortSha;
}

export function adviseConflictResolution(params: {
  entry: DiffEntry;
  localText?: string;
  remoteText?: string;
  localMatchesAncestor?: LocalAncestorMatch | null;
  remoteMatchesAncestor?: LocalAncestorMatch | null;
}): RecommendedConflictResolution {
  const { entry, localText, remoteText, localMatchesAncestor, remoteMatchesAncestor } = params;

  if (entry.eolOnlyDiff) {
    return {
      resolution: 'keep-local',
      reason: 'Apenas diferença de quebra de linha (CRLF/LF).',
      confidence: 'high',
    };
  }

  if (
    localText !== undefined &&
    remoteText !== undefined &&
    !/\.(?:ya?ml|py|mk)$|(?:^|\/)Makefile$/i.test(entry.path) &&
    isIndentOnlyDiff(localText, remoteText)
  ) {
    return {
      resolution: 'keep-local',
      reason: 'Apenas diferença de indentação ou espaços em branco — sem alteração de código.',
      confidence: 'high',
    };
  }

  if (entry.policy?.action === 'protect-pull') {
    return {
      resolution: 'keep-local',
      reason: 'Arquivo protegido contra sobrescrita ao baixar.',
      confidence: 'high',
    };
  }

  if (entry.policy?.action === 'json-preserve-keys') {
    return {
      resolution: 'keep-local',
      reason: 'Política ativa preserva chaves e scripts locais do JSON.',
      confidence: 'high',
    };
  }

  if (entry.conflictReason === 'binary' || entry.conflictReason === 'too-large') {
    return {
      resolution: 'skip-for-pr',
      reason: 'Arquivo binário ou muito grande — revise manualmente via PR.',
      confidence: 'medium',
    };
  }

  if (localText !== undefined && remoteText !== undefined) {
    const regression = detectRemoteRegression({
      path: entry.path,
      localText,
      remoteText,
    });
    if (regression?.regressed) {
      return {
        resolution: 'keep-local',
        reason: localMatchesAncestor
          ? `${regression.reason} (Local bate com ${localMatchesAncestor.label}.)`
          : regression.reason,
        confidence: 'high',
      };
    }
  }

  if (localMatchesAncestor) {
    return {
      resolution: 'accept-remote',
      reason: `Local idêntico ao commit anterior (${localMatchesAncestor.label}); o remoto traz atualização mais recente.`,
      confidence: 'high',
    };
  }

  if (remoteMatchesAncestor && !localMatchesAncestor) {
    return {
      resolution: 'keep-local',
      reason: `Remoto idêntico ao commit anterior (${remoteMatchesAncestor.label}); o local contém uma versão mais recente.`,
      confidence: 'high',
    };
  }

  if (entry.remoteOp === 'deleted' && entry.localOp === 'modified') {
    return {
      resolution: 'keep-local',
      reason: 'Alterado aqui e removido no GitHub — mantenha até confirmar a exclusão.',
      confidence: 'medium',
    };
  }

  if (entry.localOp === 'deleted' && entry.remoteOp === 'modified') {
    return {
      resolution: 'accept-remote',
      reason: 'Ausente aqui, mas atualizado no GitHub — recomendado restaurar.',
      confidence: 'medium',
    };
  }

  if (entry.conflictReason === 'no-base-content') {
    return {
      resolution: 'skip-for-pr',
      reason: 'Sem conteúdo base para comparar — revise o Diff ou resolva via PR.',
      confidence: 'low',
    };
  }

  return {
    resolution: 'skip-for-pr',
    reason: 'Ambos os lados alteraram as mesmas linhas — revise o Diff ou resolva via PR.',
    confidence: 'low',
  };
}
