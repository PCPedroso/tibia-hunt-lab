// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  adviseConflictResolution,
  detectRemoteRegression,
  formatCommitShortLabel,
  isTestFilePath,
} from '@/modules/github-sync/core/conflictAdvisor';
import type { DiffEntry } from '@/modules/github-sync/types';

function makeEntry(overrides: Partial<DiffEntry> = {}): DiffEntry {
  return {
    path: 'components/Example.tsx',
    status: 'modified',
    sizeBytes: 1200,
    relation: 'conflict',
    localOp: 'modified',
    remoteOp: 'modified',
    conflictReason: 'overlapping-lines',
    ...overrides,
  };
}

describe('conflictAdvisor', () => {
  it('identifies test files and formats PR commit labels', () => {
    expect(isTestFilePath('tests/components/RealReportsHub.test.tsx')).toBe(true);
    expect(isTestFilePath('lib/calc.spec.ts')).toBe(true);
    expect(isTestFilePath('components/RealReportsHub.tsx')).toBe(false);
    expect(
      formatCommitShortLabel(
        'Merge pull request #18 from PCPedroso/sync/test-2026-12-21-1404',
        'bdad3e7',
      ),
    ).toBe('PR #18 (bdad3e7)');
    expect(formatCommitShortLabel('chore: tweak config', 'abc1234')).toBe('abc1234');
  });

  it('detects accidental test regressions when remote drops test cases or large line blocks', () => {
    const localText = [
      "import { describe, it, expect } from 'vitest';",
      "describe('Suite', () => {",
      "  it('keeps existing test', () => {",
      '    expect(1).toBe(1);',
      '  });',
      "  it('keeps Raw XP toggle test', () => {",
      '    expect(true).toBe(true);',
      '    expect(2).toBe(2);',
      '  });',
      '});',
    ].join('\n');

    const remoteText = [
      "import { describe, it, expect } from 'vitest';",
      "describe('Suite', () => {",
      "  it('keeps existing test', () => {",
      '    expect(1).toBe(1);',
      '  });',
      '});',
    ].join('\n');

    const reg = detectRemoteRegression({
      path: 'tests/components/RealReportsHub.test.tsx',
      localText,
      remoteText,
    });
    expect(reg?.regressed).toBe(true);
    expect(reg?.droppedCases).toBe(1);
    expect(reg?.droppedExpects).toBe(2);
    expect(reg?.reason).toMatch(/possível reversão acidental/i);

    // Non-test file should return null
    expect(
      detectRemoteRegression({
        path: 'components/RealReportsHub.tsx',
        localText,
        remoteText,
      }),
    ).toBeNull();
  });

  it('recommends keep-local on test regression even if local matches an ancestor PR, and accept-remote on clean phantom conflicts', () => {
    const ancestor = {
      sha: 'bdad3e77ec9fee950cb93390358707bd6cce2cab',
      shortSha: 'bdad3e7',
      label: 'PR #18 (bdad3e7)',
    };

    // Phantom conflict where local equals PR #18 and remote is a newer forward edit
    const uiRec = adviseConflictResolution({
      entry: makeEntry({ path: 'components/UpgradeComparisonModal.tsx' }),
      localText: 'export const a = 1;\n',
      remoteText: 'export const a = 2;\nexport const b = 3;\n',
      localMatchesAncestor: ancestor,
    });
    expect(uiRec.resolution).toBe('accept-remote');
    expect(uiRec.confidence).toBe('high');
    expect(uiRec.reason).toContain('PR #18 (bdad3e7)');

    // Test file where local equals PR #18, BUT remote dropped a test case -> keep-local!
    const testRec = adviseConflictResolution({
      entry: makeEntry({ path: 'tests/components/RealReportsHub.test.tsx' }),
      localText: "it('a', () => expect(1).toBe(1));\nit('b', () => expect(2).toBe(2));\n",
      remoteText: "it('a', () => expect(1).toBe(1));\n",
      localMatchesAncestor: ancestor,
    });
    expect(testRec.resolution).toBe('keep-local');
    expect(testRec.confidence).toBe('high');
    expect(testRec.reason).toMatch(/possível reversão acidental/i);
  });

  it('handles EOL, policy protection, modify/delete, and genuine overlapping edits', () => {
    expect(
      adviseConflictResolution({ entry: makeEntry({ eolOnlyDiff: true }) }).resolution,
    ).toBe('keep-local');
    expect(
      adviseConflictResolution({
        entry: makeEntry({
          policy: { id: 'package-json', action: 'json-preserve-keys', label: 'JSON' },
        }),
      }).resolution,
    ).toBe('keep-local');
    expect(
      adviseConflictResolution({
        entry: makeEntry({
          localOp: 'modified',
          remoteOp: 'deleted',
          conflictReason: 'modify-delete',
        }),
      }).resolution,
    ).toBe('keep-local');
    expect(
      adviseConflictResolution({
        entry: makeEntry({
          localOp: 'deleted',
          remoteOp: 'modified',
          conflictReason: 'modify-delete',
        }),
      }).resolution,
    ).toBe('accept-remote');
    expect(
      adviseConflictResolution({
        entry: makeEntry({ path: 'components/Shared.tsx' }),
      }).resolution,
    ).toBe('skip-for-pr');
  });
});
