import fs from 'node:fs/promises';
import path from 'node:path';
import type { AnchorSource, CommitSummary, LocalVersionAnchor } from '../types';
import { DEFAULT_ANCHOR_FILE_NAME, LEGACY_ANCHOR_FILE_NAME } from './policies';

const SHA_REGEX = /^[a-f0-9]{7,40}$/i;

export interface LocalVersionAnchorResult {
  anchor: LocalVersionAnchor | null;
  source: AnchorSource;
}

export async function readLocalVersionAnchorWithSource(
  rootDir: string = process.cwd(),
  anchorFileName: string = DEFAULT_ANCHOR_FILE_NAME,
): Promise<LocalVersionAnchorResult> {
  const resolvedRoot = path.resolve(rootDir);
  try {
    const versionPath = path.join(resolvedRoot, anchorFileName);
    const raw = await fs.readFile(versionPath, 'utf8');
    const anchor = parseVersionAnchorJson(raw);
    return anchor ? { anchor, source: 'file' } : { anchor: null, source: 'none' };
  } catch (err) {
    if (
      anchorFileName === DEFAULT_ANCHOR_FILE_NAME &&
      (err as NodeJS.ErrnoException)?.code === 'ENOENT'
    ) {
      try {
        const legacyRaw = await fs.readFile(
          path.join(resolvedRoot, LEGACY_ANCHOR_FILE_NAME),
          'utf8',
        );
        const anchor = parseVersionAnchorJson(legacyRaw);
        return anchor ? { anchor, source: 'legacy' } : { anchor: null, source: 'none' };
      } catch {
        return { anchor: null, source: 'none' };
      }
    }
    return { anchor: null, source: 'none' };
  }
}

export async function readLocalVersionAnchor(
  rootDir: string = process.cwd(),
  anchorFileName: string = DEFAULT_ANCHOR_FILE_NAME,
): Promise<LocalVersionAnchor | null> {
  const { anchor } = await readLocalVersionAnchorWithSource(rootDir, anchorFileName);
  return anchor;
}

export function parseVersionAnchorJson(raw: string): LocalVersionAnchor | null {
  try {
    const parsed = JSON.parse(raw) as Partial<LocalVersionAnchor>;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof parsed.commitHash !== 'string' ||
      !SHA_REGEX.test(parsed.commitHash)
    ) {
      return null;
    }

    let fileBaseShas: Record<string, string | null> | undefined;
    if (
      parsed.fileBaseShas &&
      typeof parsed.fileBaseShas === 'object' &&
      !Array.isArray(parsed.fileBaseShas)
    ) {
      const clean: Record<string, string | null> = {};
      for (const [k, v] of Object.entries(parsed.fileBaseShas)) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
        if (v === null) {
          clean[k] = null;
        } else if (typeof v === 'string' && /^[a-f0-9]{40}$/i.test(v)) {
          clean[k] = v.toLowerCase();
        }
      }
      if (Object.keys(clean).length > 0) {
        fileBaseShas = clean;
      }
    }

    let lastPr: LocalVersionAnchor['lastPr'];
    if (
      parsed.lastPr &&
      typeof parsed.lastPr === 'object' &&
      typeof parsed.lastPr.number === 'number' &&
      typeof parsed.lastPr.branchName === 'string' &&
      typeof parsed.lastPr.url === 'string'
    ) {
      lastPr = {
        number: parsed.lastPr.number,
        branchName: parsed.lastPr.branchName,
        url: parsed.lastPr.url,
        createdAtIso: String(parsed.lastPr.createdAtIso ?? ''),
      };
    }

    const partialPullTargetSha =
      typeof parsed.partialPullTargetSha === 'string' && SHA_REGEX.test(parsed.partialPullTargetSha)
        ? parsed.partialPullTargetSha.toLowerCase()
        : undefined;
    const partialPullFileCount =
      typeof parsed.partialPullFileCount === 'number' &&
      Number.isInteger(parsed.partialPullFileCount) &&
      parsed.partialPullFileCount > 0
        ? parsed.partialPullFileCount
        : fileBaseShas
          ? Object.keys(fileBaseShas).length
          : undefined;

    return {
      repository: String(parsed.repository ?? ''),
      branch: String(parsed.branch ?? 'main'),
      commitHash: parsed.commitHash,
      shortHash: String(parsed.shortHash ?? parsed.commitHash.slice(0, 7)),
      treeSha:
        typeof parsed.treeSha === 'string' && /^[a-f0-9]{40}$/i.test(parsed.treeSha)
          ? parsed.treeSha
          : undefined,
      commitDateIso: String(parsed.commitDateIso ?? ''),
      commitMessage: String(parsed.commitMessage ?? ''),
      syncedAtIso: String(parsed.syncedAtIso ?? ''),
      syncSource: String(parsed.syncSource ?? 'github_pull'),
      ...(fileBaseShas ? { fileBaseShas } : {}),
      ...(partialPullTargetSha ? { partialPullTargetSha } : {}),
      ...(partialPullFileCount !== undefined ? { partialPullFileCount } : {}),
      ...(lastPr ? { lastPr } : {}),
    };
  } catch {
    return null;
  }
}

export async function readRawAnchorFile(
  rootDir: string,
  anchorFileName: string = DEFAULT_ANCHOR_FILE_NAME,
): Promise<string | null> {
  const resolvedRoot = path.resolve(rootDir);
  try {
    return await fs.readFile(path.join(resolvedRoot, anchorFileName), 'utf8');
  } catch (err) {
    if (
      anchorFileName === DEFAULT_ANCHOR_FILE_NAME &&
      (err as NodeJS.ErrnoException)?.code === 'ENOENT'
    ) {
      try {
        const legacyRaw = await fs.readFile(
          path.join(resolvedRoot, LEGACY_ANCHOR_FILE_NAME),
          'utf8',
        );
        return parseVersionAnchorJson(legacyRaw) ? legacyRaw : null;
      } catch {
        return null;
      }
    }
    return null;
  }
}

export async function writeLocalVersionAnchor(
  rootDir: string,
  anchor: LocalVersionAnchor,
  anchorFileName: string = DEFAULT_ANCHOR_FILE_NAME,
): Promise<void> {
  const versionPath = path.join(path.resolve(rootDir), anchorFileName);
  const payload = `${JSON.stringify(anchor, null, 2)}\n`;
  const tmpPath = path.join(
    path.resolve(rootDir),
    `.gs-tmp-anchor-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`,
  );
  await fs.writeFile(tmpPath, payload, 'utf8');
  try {
    await fs.rename(tmpPath, versionPath);
  } catch (err) {
    await fs.unlink(tmpPath).catch(() => undefined);
    throw err;
  }
}

export function buildAnchorFromCommit(params: {
  repository: string;
  branch: string;
  commit: CommitSummary;
  treeSha?: string;
  syncSource: string;
  fileBaseShas?: Record<string, string | null>;
  lastPr?: LocalVersionAnchor['lastPr'];
}): LocalVersionAnchor {
  return {
    repository: params.repository,
    branch: params.branch,
    commitHash: params.commit.sha,
    shortHash: params.commit.shortSha,
    ...(params.treeSha ? { treeSha: params.treeSha } : {}),
    commitDateIso: params.commit.dateIso,
    commitMessage: params.commit.message,
    syncedAtIso: new Date().toISOString(),
    syncSource: params.syncSource,
    ...(params.fileBaseShas && Object.keys(params.fileBaseShas).length > 0
      ? { fileBaseShas: params.fileBaseShas }
      : {}),
    ...(params.lastPr ? { lastPr: params.lastPr } : {}),
  };
}
