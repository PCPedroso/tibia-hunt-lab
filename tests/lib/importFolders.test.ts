import { describe, expect, it } from 'vitest';
import {
  RUBINOT_DEFAULT_HUNT_SESSION_PATH,
  RUBINOT_DEFAULT_IMAGES_PATH,
  areFolderPathsEqual,
  evaluateFolderSelection,
  filterCompatibleImportFiles,
  normalizeFolderPath,
} from '@/lib/importFolders';

function mockDirHandle(name: string, id: string): FileSystemDirectoryHandle {
  return {
    kind: 'directory',
    name,
    isSameEntry: async (other: FileSystemHandle) =>
      (other as unknown as { _id?: string })._id === id,
    _id: id,
  } as unknown as FileSystemDirectoryHandle;
}

describe('lib/importFolders', () => {
  it('normalizes Windows and POSIX folder paths accurately without confusing bin and bin\\screenshots', () => {
    expect(normalizeFolderPath('  C:\\Program Files (x86)\\RubinOT 2.0\\bin\\  ')).toBe(
      'c:/program files (x86)/rubinot 2.0/bin',
    );
    expect(
      areFolderPathsEqual(
        RUBINOT_DEFAULT_HUNT_SESSION_PATH,
        'c:/Program Files (x86)/RubinOT 2.0/bin/',
      ),
    ).toBe(true);
    expect(
      areFolderPathsEqual(RUBINOT_DEFAULT_HUNT_SESSION_PATH, RUBINOT_DEFAULT_IMAGES_PATH),
    ).toBe(false);
  });

  it('evaluates all 4 folder decision variations (blank, different, same, collision)', async () => {
    // 1. Blank configured -> empty_configured
    expect(
      await evaluateFolderSelection({
        candidate: { pathOrName: RUBINOT_DEFAULT_IMAGES_PATH },
        currentConfigured: { pathOrName: '' },
        otherConfigured: { pathOrName: RUBINOT_DEFAULT_HUNT_SESSION_PATH },
      }),
    ).toBe('empty_configured');

    // 2. Different from configured -> different_from_configured
    expect(
      await evaluateFolderSelection({
        candidate: { pathOrName: 'D:\\RubinOT\\PrintsExtras' },
        currentConfigured: { pathOrName: RUBINOT_DEFAULT_IMAGES_PATH },
        otherConfigured: { pathOrName: RUBINOT_DEFAULT_HUNT_SESSION_PATH },
      }),
    ).toBe('different_from_configured');

    // 3. Same as configured (case/slash insensitive & handle isSameEntry) -> same_as_configured
    expect(
      await evaluateFolderSelection({
        candidate: { pathOrName: 'c:/program files (x86)/rubinot 2.0/bin/screenshots/' },
        currentConfigured: { pathOrName: RUBINOT_DEFAULT_IMAGES_PATH },
        otherConfigured: { pathOrName: RUBINOT_DEFAULT_HUNT_SESSION_PATH },
      }),
    ).toBe('same_as_configured');

    const sameA = mockDirHandle('screenshots', 'dir-1');
    const sameB = mockDirHandle('screenshots', 'dir-1');
    const diffC = mockDirHandle('screenshots', 'dir-2');
    expect(
      await evaluateFolderSelection({
        candidate: { pathOrName: 'screenshots', handle: sameB },
        currentConfigured: { pathOrName: 'screenshots', handle: sameA },
        otherConfigured: { pathOrName: 'bin' },
      }),
    ).toBe('same_as_configured');
    expect(
      await evaluateFolderSelection({
        candidate: { pathOrName: 'screenshots', handle: diffC },
        currentConfigured: { pathOrName: 'screenshots', handle: sameA },
        otherConfigured: { pathOrName: 'bin' },
      }),
    ).toBe('different_from_configured');

    // 4. Collides with other folder type -> collides_with_other
    expect(
      await evaluateFolderSelection({
        candidate: { pathOrName: RUBINOT_DEFAULT_HUNT_SESSION_PATH },
        currentConfigured: { pathOrName: '' },
        otherConfigured: { pathOrName: RUBINOT_DEFAULT_HUNT_SESSION_PATH },
      }),
    ).toBe('collides_with_other');
  });

  it('filters compatible files per import type, excludes nested subfolders, and sorts newest first', () => {
    const oldPng = new File(['a'], 'old.png', { type: 'image/png', lastModified: 100 });
    const newPng = new File(['b'], 'new.png', { type: 'image/png', lastModified: 500 });
    const sessionJson = new File(['{}'], 'Hunting_Session_2026.json', {
      type: 'application/json',
      lastModified: 200,
    });
    const otherJson = new File(['{}'], 'config.json', {
      type: 'application/json',
      lastModified: 900,
    });
    const nestedPng = new File(['c'], 'nested.png', { type: 'image/png', lastModified: 999 });
    Object.defineProperty(nestedPng, 'webkitRelativePath', {
      value: 'bin/screenshots/nested.png',
    });

    const images = filterCompatibleImportFiles([oldPng, sessionJson, newPng, nestedPng], 'images');
    expect(images.map((f) => f.name)).toEqual(['new.png', 'old.png']);

    const sessions = filterCompatibleImportFiles(
      [otherJson, sessionJson, newPng, nestedPng],
      'huntSession',
    );
    expect(sessions.map((f) => f.name)).toEqual(['Hunting_Session_2026.json', 'config.json']);
  });
});
