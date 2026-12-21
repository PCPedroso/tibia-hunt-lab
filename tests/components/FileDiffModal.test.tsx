import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  FileDiffModal,
  formatAllDiffViewsForCopy,
  formatDiffViewForCopy,
} from '@/modules/github-sync/react/FileDiffModal';
import type { FileDiffResponse } from '@/modules/github-sync/types';

function makeSampleResponse(): FileDiffResponse {
  return {
    ok: true,
    path: 'modules/github-sync/react/GitHubSyncPanel.tsx',
    branch: 'main',
    sizeBytes: 12288,
    isBinary: false,
    tooLarge: false,
    eolOnlyDiff: false,
    relation: 'conflict',
    hasBase: true,
    hasLocal: true,
    hasRemote: true,
    mergeConflicts: 1,
    policyNotes: [],
    views: {
      'remote-vs-local': {
        hunks: [
          {
            oldStart: 10,
            oldCount: 3,
            newStart: 10,
            newCount: 3,
            lines: [
              { type: 'context', oldLine: 10, newLine: 10, content: 'const a = 1;' },
              { type: 'remove', oldLine: 11, newLine: null, content: 'const b = "remote";' },
              { type: 'add', oldLine: null, newLine: 11, content: 'const b = "local";' },
              { type: 'context', oldLine: 12, newLine: 12, content: 'export { a, b };' },
            ],
          },
        ],
        additions: 1,
        deletions: 1,
        truncated: false,
      },
      'base-vs-local': {
        hunks: [
          {
            oldStart: 10,
            oldCount: 2,
            newStart: 10,
            newCount: 2,
            lines: [
              { type: 'remove', oldLine: 11, newLine: null, content: 'const b = "base";' },
              { type: 'add', oldLine: null, newLine: 11, content: 'const b = "local";' },
            ],
          },
        ],
        additions: 1,
        deletions: 1,
        truncated: false,
      },
      'base-vs-remote': {
        hunks: [
          {
            oldStart: 10,
            oldCount: 2,
            newStart: 10,
            newCount: 2,
            lines: [
              { type: 'remove', oldLine: 11, newLine: null, content: 'const b = "base";' },
              { type: 'add', oldLine: null, newLine: 11, content: 'const b = "remote";' },
            ],
          },
        ],
        additions: 1,
        deletions: 1,
        truncated: false,
      },
      'merged-vs-local': null,
      'merged-vs-remote': null,
    },
  };
}

describe('FileDiffModal structured copy', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('formats a single diff view with explicit side labels, hunk header, and +/- markers', () => {
    const sample = makeSampleResponse();
    const view = sample.views['remote-vs-local']!;
    const out = formatDiffViewForCopy(sample.path, 'remote-vs-local', view);

    expect(out).toContain('### Remoto vs. Local');
    expect(out).toContain('```diff');
    expect(out).toContain(`--- a/${sample.path} (REMOTE)`);
    expect(out).toContain(`+++ b/${sample.path} (LOCAL)`);
    expect(out).toContain('@@ -10,3 +10,3 @@');
    expect(out).toContain('-const b = "remote";');
    expect(out).toContain('+const b = "local";');
    expect(out).toContain(' const a = 1;');
  });

  it('formats all available views ordered for 3-way conflict analysis', () => {
    const sample = makeSampleResponse();
    const out = formatAllDiffViewsForCopy(sample.path, 'main', sample);

    expect(out).toContain(`## Diff Analysis: \`${sample.path}\``);
    expect(out).toContain('- Merge conflicts: 1');

    const baseLocalIdx = out.indexOf('### Base vs. Local');
    const baseRemoteIdx = out.indexOf('### Base vs. Remoto');
    const remoteLocalIdx = out.indexOf('### Remoto vs. Local');
    expect(baseLocalIdx).toBeGreaterThan(-1);
    expect(baseRemoteIdx).toBeGreaterThan(baseLocalIdx);
    expect(remoteLocalIdx).toBeGreaterThan(baseRemoteIdx);
  });

  it('copies current view and all views via buttons inside the modal', async () => {
    const user = userEvent.setup();
    const sample = makeSampleResponse();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => sample,
      }),
    );

    render(
      <FileDiffModal
        open={true}
        filePath={sample.path}
        branch="main"
        apiBaseUrl="/api/github-sync"
        getAuthHeaders={async () => ({})}
        onClose={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Copiar visão' })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Copiar visão' }));
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText.mock.calls[0][0]).toContain('### Remoto vs. Local');
    expect(screen.getByRole('button', { name: 'Copiado!' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Copiar tudo (diff)' }));
    expect(writeText).toHaveBeenCalledTimes(2);
    expect(writeText.mock.calls[1][0]).toContain('### Base vs. Local');
    expect(writeText.mock.calls[1][0]).toContain('### Base vs. Remoto');
    expect(screen.getByRole('button', { name: 'Tudo copiado!' })).toBeInTheDocument();
  });
});
