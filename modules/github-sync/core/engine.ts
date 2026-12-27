import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  AdoptAnchorRequest,
  AdoptAnchorResponse,
  AnchorSource,
  BackupsListResponse,
  CommitSummary,
  ConflictReason,
  DiffEntry,
  DiffFileStatus,
  FileDiffResponse,
  FileDiffViewKey,
  FileLockEntry,
  LastPrStatusSummary,
  LocalVersionAnchor,
  LockStore,
  OpenPrSummary,
  PostPullIntegrityResult,
  PrFileOverlap,
  PullAnchorState,
  RollbackRequest,
  RollbackResponse,
  RunValidationResponse,
  SideOperation,
  SyncDiffResponse,
  SyncProjectConfig,
  SyncPublishCounts,
  SyncPublishRequest,
  SyncPublishResponse,
  SyncPullCounts,
  SyncPullRequest,
  SyncPullResponse,
  SyncRuntimeConfig,
  SyncStatusResponse,
  ThreeWayCounts,
  ThreeWayRelation,
  UnifiedDiffResult,
  ValidationRunResponse,
} from '../types';
import { SyncHttpError } from '../types';
import {
  buildAnchorFromCommit,
  readLocalVersionAnchorWithSource,
  readRawAnchorFile,
  writeLocalVersionAnchor,
} from './anchor';
import {
  assertConfinedDeleteTarget,
  assertConfinedFileTarget,
  assertTargetPreWriteSafe,
  createBackupSnapshot,
  DEFAULT_MAX_BACKUPS,
  listBackupSnapshots,
  pruneBackups,
  restoreBackupSnapshot,
  withWorkspaceLock,
  writeFileAtomic,
} from './backups';
import {
  adviseConflictResolution,
  detectRemoteRegression,
  formatCommitShortLabel,
  isTestFilePath,
  type LocalAncestorMatch,
} from './conflictAdvisor';
import {
  applyJsonPreserveKeysOnPull,
  buildUnifiedDiff,
  DEFAULT_MAX_MERGE_BYTES,
  inspectJsonPushWarnings,
  isEolOnlyDiffBuffers,
  isProbablyBinaryBuffer,
  mergeThreeWayText,
} from './diff3';
import {
  computeGitBlobSha1,
  computeWorkspaceFingerprint,
  createBlob,
  createCommit,
  createPullRequest,
  createRef,
  createTree,
  fetchBlobBuffer,
  fetchBranchHead,
  fetchCommitInfo,
  fetchLatestFileCommit,
  fetchOpenPrFileOverlaps,
  fetchOpenPullRequests,
  fetchPullRequestByNumber,
  fetchRecentBranchCommits,
  fetchRecursiveTree,
  getGitHubSyncRuntimeConfig,
  GITHUB_SYNC_BLOB_CONCURRENCY,
  GITHUB_SYNC_MAX_FILE_BYTES,
  GITHUB_SYNC_MAX_PUBLISH_FILES,
  isValidGitBranchName,
  runWithConcurrency,
  updateRef,
} from './githubClient';
import {
  clampLockTtlMinutes,
  DEFAULT_LOCK_TTL_MINUTES,
  GitHubRefLockStore,
} from './lockStore';
import {
  buildIgnoredRulesSummary,
  DEFAULT_ANCHOR_FILE_NAME,
  DEFAULT_BACKUP_DIR_NAME,
  findMatchingPolicyRule,
  isIgnoredRepoPath,
  isPullProtectedRepoPath,
  isSafeRelativeRepoPath,
  resolveAppliedFilePolicy,
} from './policies';
import { generateGitHubSyncSuggestion } from './suggestion';
import {
  cancelValidationRun,
  getMissingRequiredValidations,
  getValidationRunStatus,
  runValidationChecks,
  startValidationRun,
} from './validator';

export interface LocalScannedFile {
  path: string;
  sizeBytes: number;
  sha1: string;
}

export interface LocalWorkspaceScanResult {
  files: Map<string, LocalScannedFile>;
  skippedOversized: Array<{ path: string; sizeBytes: number }>;
}

const DEPENDENCY_MANIFEST_FILES = new Set([
  'package.json',
  'bun.lock',
  'bun.lockb',
  'package-lock.json',
  'pnpm-lock.yaml',
  'yarn.lock',
]);

const FIREBASE_RULES_PATHS = new Set([
  'firestore.rules',
  'firestore.indexes.json',
  'storage.rules',
]);

const MAX_DIVERGENT_PRECLASSIFY = 25;
const MAX_EOL_INSPECT = 40;
const MAX_REMOTE_AUTHOR_LOOKUPS = 25;

function needsServerRestartForPath(relPath: string): boolean {
  const lower = relPath.toLowerCase();
  if (DEPENDENCY_MANIFEST_FILES.has(lower)) return true;
  if (lower === 'tsconfig.json' || lower.startsWith('next.config.')) return true;
  return /\.(ts|tsx|js|jsx|mjs|cjs)$/i.test(lower);
}

function sanitizeCommitTitle(raw: string): string {
  return raw.replace(/[\r\n\x00-\x1f\x7f]/g, ' ').trim();
}

function sanitizeDescription(raw: string | undefined): string {
  if (!raw) return '';
  return raw.replace(/\r\n/g, '\n').replace(/\x00/g, '').trim();
}

export async function scanLocalWorkspace(
  rootDir: string = process.cwd(),
  projectConfig?: SyncProjectConfig,
): Promise<LocalWorkspaceScanResult> {
  const files = new Map<string, LocalScannedFile>();
  const skippedOversized: Array<{ path: string; sizeBytes: number }> = [];
  const resolvedRoot = path.resolve(rootDir);
  const maxFileBytes = projectConfig?.maxFileBytes ?? GITHUB_SYNC_MAX_FILE_BYTES;

  async function walk(currentAbs: string, currentRel: string): Promise<void> {
    const entries = await fs.readdir(currentAbs, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const relPath = currentRel ? `${currentRel}/${entry.name}` : entry.name;
      if (!isSafeRelativeRepoPath(relPath, resolvedRoot)) continue;

      if (entry.isDirectory()) {
        if (isIgnoredRepoPath(`${relPath}/placeholder`, projectConfig)) continue;
        await walk(path.join(currentAbs, entry.name), relPath);
        continue;
      }

      if (!entry.isFile()) continue;
      if (isIgnoredRepoPath(relPath, projectConfig)) continue;

      const absFile = path.join(currentAbs, entry.name);
      const stat = await fs.stat(absFile);
      if (stat.size > maxFileBytes) {
        skippedOversized.push({ path: relPath, sizeBytes: stat.size });
        continue;
      }

      const buf = await fs.readFile(absFile);
      const sha1 = computeGitBlobSha1(buf);
      files.set(relPath, {
        path: relPath,
        sizeBytes: buf.length,
        sha1,
      });
    }
  }

  await walk(resolvedRoot, '');
  skippedOversized.sort((a, b) => a.path.localeCompare(b.path));
  return { files, skippedOversized };
}

interface RemoteBlobInfo {
  sha: string;
  size: number;
}

function indexTreeBlobs(
  items: Array<{ path: string; type: string; sha: string; size?: number }>,
  rootDir: string,
  projectConfig?: SyncProjectConfig,
): { blobs: Map<string, RemoteBlobInfo>; hasAnchorFile: boolean } {
  const anchorFileName = projectConfig?.anchorFileName ?? DEFAULT_ANCHOR_FILE_NAME;
  const blobs = new Map<string, RemoteBlobInfo>();
  let hasAnchorFile = false;
  for (const item of items) {
    if (item.type !== 'blob') continue;
    if (item.path === anchorFileName) hasAnchorFile = true;
    if (!isSafeRelativeRepoPath(item.path, rootDir)) continue;
    if (isIgnoredRepoPath(item.path, projectConfig)) continue;
    blobs.set(item.path, { sha: item.sha, size: item.size ?? 0 });
  }
  return { blobs, hasAnchorFile };
}

function resolveSideOp(baseSha: string | undefined, sideSha: string | undefined): SideOperation {
  if (!baseSha && !sideSha) return 'unchanged';
  if (!baseSha && sideSha) return 'added';
  if (baseSha && !sideSha) return 'deleted';
  return baseSha === sideSha ? 'unchanged' : 'modified';
}

interface BaseAnchorResolution {
  diffMode: '3-way' | '2-way';
  anchor: LocalVersionAnchor | null;
  anchorSource: AnchorSource;
  anchorCommitSha: string | null;
  anchorTreeSha: string | null;
  anchorWarning: string | null;
  baseBlobs: Map<string, RemoteBlobInfo> | null;
  mixedBaseWarning: string | null;
}

async function resolveBaseAnchor(params: {
  rootDir: string;
  config: SyncRuntimeConfig;
  projectConfig?: SyncProjectConfig;
  targetBranch: string;
  remoteHeadSha: string;
  remoteTreeSha: string;
  remoteBlobs: Map<string, RemoteBlobInfo>;
  fetchImpl: typeof fetch;
}): Promise<BaseAnchorResolution> {
  const anchorFileName = params.projectConfig?.anchorFileName ?? DEFAULT_ANCHOR_FILE_NAME;
  const { anchor, source: anchorSource } = await readLocalVersionAnchorWithSource(
    params.rootDir,
    anchorFileName,
  );

  if (!anchor) {
    return {
      diffMode: '2-way',
      anchor: null,
      anchorSource,
      anchorCommitSha: null,
      anchorTreeSha: null,
      anchorWarning:
        'Nenhuma âncora local (.github-sync-anchor.json) encontrada. Comparando em modo 2-way (não é possível distinguir edições locais de alterações remotas).',
      baseBlobs: null,
      mixedBaseWarning: null,
    };
  }

  if (
    anchor.repository &&
    anchor.repository.toLowerCase() !== params.config.repoFullName.toLowerCase()
  ) {
    return {
      diffMode: '2-way',
      anchor,
      anchorSource,
      anchorCommitSha: null,
      anchorTreeSha: null,
      anchorWarning: `A âncora local aponta para outro repositório (${anchor.repository}). Comparando em modo 2-way.`,
      baseBlobs: null,
      mixedBaseWarning: null,
    };
  }

  if (anchor.branch && anchor.branch !== params.targetBranch) {
    return {
      diffMode: '2-way',
      anchor,
      anchorSource,
      anchorCommitSha: null,
      anchorTreeSha: null,
      anchorWarning: `A âncora local pertence à branch "${anchor.branch}", diferente de "${params.targetBranch}". Comparando em modo 2-way.`,
      baseBlobs: null,
      mixedBaseWarning: null,
    };
  }

  let baseBlobs: Map<string, RemoteBlobInfo>;
  let anchorTreeSha = anchor.treeSha ?? null;

  if (anchor.commitHash.toLowerCase() === params.remoteHeadSha.toLowerCase()) {
    baseBlobs = new Map(params.remoteBlobs);
    anchorTreeSha = params.remoteTreeSha;
  } else {
    try {
      if (!anchorTreeSha) {
        const commitInfo = await fetchCommitInfo(
          params.config,
          anchor.commitHash,
          params.fetchImpl,
        );
        anchorTreeSha = commitInfo.treeSha;
      }
      const treeItems = await fetchRecursiveTree(
        params.config,
        anchorTreeSha,
        params.fetchImpl,
      );
      baseBlobs = indexTreeBlobs(treeItems, params.rootDir, params.projectConfig).blobs;
    } catch {
      return {
        diffMode: '2-way',
        anchor,
        anchorSource,
        anchorCommitSha: anchor.commitHash,
        anchorTreeSha: null,
        anchorWarning: `Não foi possível carregar o commit base ${anchor.shortHash} no GitHub (pode ter sido reescrito). Comparando em modo 2-way.`,
        baseBlobs: null,
        mixedBaseWarning: null,
      };
    }
  }

  // Apply per-file base SHA overrides from prior partial pulls
  const overrides = anchor.fileBaseShas;
  let mixedBaseWarning: string | null = null;
  if (overrides && Object.keys(overrides).length > 0) {
    const overrideCount = Object.keys(overrides).length;
    const partialTargetShort = anchor.partialPullTargetSha
      ? anchor.partialPullTargetSha.slice(0, 7)
      : null;
    for (const [filePath, sha] of Object.entries(overrides)) {
      if (sha === null) {
        baseBlobs.delete(filePath);
      } else {
        baseBlobs.set(filePath, { sha, size: 0 });
      }
    }
    mixedBaseWarning =
      partialTargetShort && partialTargetShort.toLowerCase() !== anchor.shortHash.toLowerCase()
        ? `Base mista ativa: âncora global em ${anchor.shortHash}, mas ${overrideCount} arquivo(s) foram baixados em pull parcial de ${partialTargetShort} e usam base individual até a próxima sincronização completa.`
        : `Base mista ativa: ${overrideCount} arquivo(s) foram atualizados em pulls parciais e usam base individual até a próxima sincronização completa.`;
  }

  const legacyBehindWarning =
    anchorSource === 'legacy' &&
    anchor.commitHash.toLowerCase() !== params.remoteHeadSha.toLowerCase()
      ? `Âncora .github-sync-anchor.json ausente: usando arquivo legado VERSION.json (${anchor.shortHash}) como base, o que pode gerar falsos conflitos contra commits mais recentes.`
      : null;

  return {
    diffMode: '3-way',
    anchor,
    anchorSource,
    anchorCommitSha: anchor.commitHash,
    anchorTreeSha,
    anchorWarning: legacyBehindWarning,
    baseBlobs,
    mixedBaseWarning,
  };
}

async function verifyPulledFilesIntegrity(
  rootDir: string,
  expectedShaByPath: Record<string, string | null>,
): Promise<PostPullIntegrityResult> {
  const entries = Object.entries(expectedShaByPath);
  const revertedPaths: string[] = [];
  let verifiedCount = 0;

  for (const [relPath, expectedSha] of entries) {
    const absPath = path.join(rootDir, relPath);
    if (expectedSha === null) {
      try {
        await fs.access(absPath);
        revertedPaths.push(relPath);
      } catch (err) {
        if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
          verifiedCount += 1;
        } else {
          revertedPaths.push(relPath);
        }
      }
      continue;
    }

    try {
      const actualBuf = await fs.readFile(absPath);
      const actualSha = computeGitBlobSha1(actualBuf);
      if (actualSha.toLowerCase() === expectedSha.toLowerCase()) {
        verifiedCount += 1;
      } else {
        revertedPaths.push(relPath);
      }
    } catch {
      revertedPaths.push(relPath);
    }
  }

  revertedPaths.sort((a, b) => a.localeCompare(b));
  return {
    checkedAtIso: new Date().toISOString(),
    expectedCount: entries.length,
    verifiedCount,
    revertedPaths,
    expectedShaByPath,
  };
}

function resolveLockStore(
  config: SyncRuntimeConfig,
  projectConfig: SyncProjectConfig | undefined,
  fetchImpl: typeof fetch,
  override?: LockStore,
): LockStore | null {
  if (override) return override;
  if (!config.tokenConfigured || config.configError) return null;
  return new GitHubRefLockStore({
    config,
    fetchImpl,
    lockRef: projectConfig?.lockRef,
  });
}

async function safeReadLocks(
  config: SyncRuntimeConfig,
  projectConfig: SyncProjectConfig | undefined,
  fetchImpl: typeof fetch,
  override?: LockStore,
): Promise<{ locks: FileLockEntry[]; status: 'ok' | 'unavailable' | 'no-token'; warning?: string }> {
  if (!override && !config.tokenConfigured) {
    return { locks: [], status: 'no-token' };
  }
  const store = resolveLockStore(config, projectConfig, fetchImpl, override);
  if (!store) return { locks: [], status: 'no-token' };
  try {
    const locks = await store.listLocks();
    return { locks, status: 'ok' };
  } catch (err) {
    return {
      locks: [],
      status: 'unavailable',
      warning:
        err instanceof Error
          ? err.message
          : 'Não foi possível consultar as reservas de arquivos no GitHub.',
    };
  }
}

interface InternalComputedDiff {
  config: SyncRuntimeConfig;
  targetBranch: string;
  baseCommit: CommitSummary;
  remoteTreeSha: string;
  remoteHasVersionAnchor: boolean;
  localScan: LocalWorkspaceScanResult;
  remoteBlobs: Map<string, RemoteBlobInfo>;
  anchorInfo: BaseAnchorResolution;
  entries: DiffEntry[];
  added: DiffEntry[];
  modified: DiffEntry[];
  deleted: DiffEntry[];
  unchangedCount: number;
  convergedCount: number;
  counts3Way: ThreeWayCounts;
  workspaceFingerprint: string;
}

async function computeInternalDiff(params: {
  rootDir: string;
  config: SyncRuntimeConfig;
  projectConfig?: SyncProjectConfig;
  fetchImpl: typeof fetch;
  targetBranch: string;
  preclassifyDivergent?: boolean;
}): Promise<InternalComputedDiff> {
  const { rootDir, config, projectConfig, fetchImpl, targetBranch } = params;
  if (config.configError) {
    throw new SyncHttpError(400, config.configError);
  }
  if (!isValidGitBranchName(targetBranch)) {
    throw new SyncHttpError(400, `Nome de branch inválido: "${targetBranch}".`);
  }

  const [headInfo, localScan] = await Promise.all([
    fetchBranchHead(config, fetchImpl, targetBranch),
    scanLocalWorkspace(rootDir, projectConfig),
  ]);

  const remoteTreeItems = await fetchRecursiveTree(config, headInfo.treeSha, fetchImpl);
  const { blobs: remoteBlobs, hasAnchorFile: remoteHasVersionAnchor } = indexTreeBlobs(
    remoteTreeItems,
    rootDir,
    projectConfig,
  );

  const anchorInfo = await resolveBaseAnchor({
    rootDir,
    config,
    projectConfig,
    targetBranch,
    remoteHeadSha: headInfo.commit.sha,
    remoteTreeSha: headInfo.treeSha,
    remoteBlobs,
    fetchImpl,
  });

  const allPaths = new Set<string>([
    ...localScan.files.keys(),
    ...remoteBlobs.keys(),
    ...(anchorInfo.baseBlobs ? anchorInfo.baseBlobs.keys() : []),
  ]);

  const entries: DiffEntry[] = [];
  const added: DiffEntry[] = [];
  const modified: DiffEntry[] = [];
  const deleted: DiffEntry[] = [];
  let unchangedCount = 0;
  let convergedCount = 0;

  const divergentCandidates: DiffEntry[] = [];
  const jsonPolicyCandidates: DiffEntry[] = [];
  const eolInspectCandidates: DiffEntry[] = [];
  const maxMergeBytes = projectConfig?.maxMergeBytes ?? DEFAULT_MAX_MERGE_BYTES;

  for (const filePath of allPaths) {
    const local = localScan.files.get(filePath);
    const remote = remoteBlobs.get(filePath);
    const base = anchorInfo.baseBlobs?.get(filePath);

    if (!local && !remote) {
      // Deleted on both sides (or absent everywhere)
      if (base) convergedCount += 1;
      continue;
    }

    if (local && remote && local.sha1 === remote.sha) {
      if (anchorInfo.diffMode === '3-way' && (!base || base.sha !== local.sha1)) {
        convergedCount += 1;
      }
      unchangedCount += 1;
      continue;
    }

    const status: DiffFileStatus = !remote ? 'added' : !local ? 'deleted' : 'modified';
    const sizeBytes = local ? local.sizeBytes : remote!.size;
    const policy = resolveAppliedFilePolicy(filePath, projectConfig);

    let relation: ThreeWayRelation = 'unknown-2way';
    let localOp: SideOperation | undefined;
    let remoteOp: SideOperation | undefined;
    let conflictReason: ConflictReason | undefined;

    if (anchorInfo.diffMode === '3-way') {
      localOp = resolveSideOp(base?.sha, local?.sha1);
      remoteOp = resolveSideOp(base?.sha, remote?.sha);

      if (localOp !== 'unchanged' && remoteOp === 'unchanged') {
        relation = 'local-only';
      } else if (localOp === 'unchanged' && remoteOp !== 'unchanged') {
        relation = 'remote-only';
      } else if (localOp === 'deleted' || remoteOp === 'deleted') {
        relation = 'conflict';
        conflictReason = 'modify-delete';
      } else if (localOp === 'added' && remoteOp === 'added') {
        relation = 'conflict';
        conflictReason = 'both-added';
      } else {
        // Both modified: tentatively classify as conflict until 3-way merge preview confirms
        relation = 'conflict';
        conflictReason = 'overlapping-lines';
      }
    }

    const entry: DiffEntry = {
      path: filePath,
      status,
      sizeBytes,
      ...(local ? { localSha1: local.sha1 } : {}),
      ...(remote ? { remoteSha1: remote.sha } : {}),
      ...(base ? { baseSha1: base.sha } : {}),
      relation,
      ...(localOp ? { localOp } : {}),
      ...(remoteOp ? { remoteOp } : {}),
      ...(conflictReason ? { conflictReason } : {}),
      ...(policy ? { policy } : {}),
    };

    entries.push(entry);
    if (status === 'added') added.push(entry);
    else if (status === 'modified') modified.push(entry);
    else deleted.push(entry);

    if (
      params.preclassifyDivergent !== false &&
      local &&
      remote &&
      base &&
      localOp === 'modified' &&
      remoteOp === 'modified'
    ) {
      divergentCandidates.push(entry);
    } else if (
      params.preclassifyDivergent !== false &&
      local &&
      remote &&
      policy?.action === 'json-preserve-keys'
    ) {
      jsonPolicyCandidates.push(entry);
    } else if (
      params.preclassifyDivergent !== false &&
      local &&
      remote &&
      local.sha1 !== remote.sha &&
      local.sizeBytes <= maxMergeBytes &&
      remote.size <= maxMergeBytes
    ) {
      eolInspectCandidates.push(entry);
    }
  }

  // Cache fetched text content for divergent files so conflict advisor reuses it without extra API calls
  const divergentTextCache = new Map<string, { localText: string; remoteText: string }>();

  // Pre-classify up to MAX_DIVERGENT_PRECLASSIFY divergent 3-way modified files
  if (divergentCandidates.length > 0) {
    const slice = divergentCandidates.slice(0, MAX_DIVERGENT_PRECLASSIFY);
    await runWithConcurrency(slice, 4, async (entry) => {
      const local = localScan.files.get(entry.path);
      const remote = remoteBlobs.get(entry.path);
      const base = anchorInfo.baseBlobs?.get(entry.path);
      if (!local || !remote || !base) return;

      if (local.sizeBytes > maxMergeBytes || remote.size > maxMergeBytes) {
        entry.relation = 'conflict';
        entry.conflictReason = 'too-large';
        return;
      }
      try {
        const [localBuf, remoteBuf, baseBuf] = await Promise.all([
          fs.readFile(path.resolve(rootDir, entry.path)),
          fetchBlobBuffer(config, remote.sha, entry.path, fetchImpl, maxMergeBytes),
          fetchBlobBuffer(config, base.sha, `${entry.path} (base)`, fetchImpl, maxMergeBytes),
        ]);
        if (
          isProbablyBinaryBuffer(localBuf) ||
          isProbablyBinaryBuffer(remoteBuf) ||
          isProbablyBinaryBuffer(baseBuf)
        ) {
          entry.isBinary = true;
          entry.relation = 'conflict';
          entry.conflictReason = 'binary';
          return;
        }
        if (isEolOnlyDiffBuffers(localBuf, remoteBuf)) {
          entry.eolOnlyDiff = true;
        }
        const localText = localBuf.toString('utf8');
        const remoteText = remoteBuf.toString('utf8');
        const baseText = baseBuf.toString('utf8');
        divergentTextCache.set(entry.path, { localText, remoteText });

        const rule = findMatchingPolicyRule(entry.path, projectConfig);
        if (rule?.action === 'json-preserve-keys' && rule.json) {
          const jsonRes = applyJsonPreserveKeysOnPull(baseText, localText, remoteText, rule.json);
          const pushWarn = inspectJsonPushWarnings(localText, remoteText, rule.json);
          const notes = Array.from(new Set([...jsonRes.notes, ...pushWarn.notes]));
          if (entry.policy) {
            entry.policy = {
              ...entry.policy,
              preservedNotes: notes,
              envOnlyDiff: jsonRes.envOnlyDiff,
            };
          }
          if (jsonRes.ok) {
            entry.relation = 'auto-mergeable';
            delete entry.conflictReason;
            entry.autoMergeSummary = { localHunks: 1, remoteHunks: 1, conflictCount: 0 };
          } else {
            entry.relation = 'conflict';
            entry.conflictReason =
              jsonRes.conflictKeys[0] === '<root>' ? 'invalid-json' : 'overlapping-lines';
            entry.autoMergeSummary = {
              localHunks: 1,
              remoteHunks: 1,
              conflictCount: jsonRes.conflictKeys.length,
            };
          }
          return;
        }

        const isIndentSensitive = /\.(?:ya?ml|py|mk)$|(?:^|\/)Makefile$/i.test(entry.path);
        const merged = mergeThreeWayText(baseText, localText, remoteText, undefined, {
          ignoreIndentation: !isIndentSensitive,
        });
        if (merged.tooComplex) {
          entry.relation = 'conflict';
          entry.conflictReason = 'too-large';
        } else if (merged.ok) {
          const alreadyIncorporatedLocally =
            merged.mergedText.replace(/\r\n/g, '\n') === localText.replace(/\r\n/g, '\n');
          entry.relation = alreadyIncorporatedLocally ? 'local-only' : 'auto-mergeable';
          delete entry.conflictReason;
          if (!alreadyIncorporatedLocally) {
            entry.autoMergeSummary = {
              localHunks: merged.localHunks,
              remoteHunks: merged.remoteHunks,
              conflictCount: 0,
            };
          } else {
            delete entry.autoMergeSummary;
          }
        } else {
          entry.relation = 'conflict';
          entry.conflictReason = 'overlapping-lines';
          entry.autoMergeSummary = {
            localHunks: merged.localHunks,
            remoteHunks: merged.remoteHunks,
            conflictCount: merged.conflictCount,
          };
        }
      } catch {
        entry.relation = 'conflict';
        entry.conflictReason = 'no-base-content';
      }
    });
  }

  // Evaluate JSON key-preservation metadata for non-divergent modified files (e.g. package.json)
  if (jsonPolicyCandidates.length > 0) {
    await runWithConcurrency(jsonPolicyCandidates, 4, async (entry) => {
      const rule = findMatchingPolicyRule(entry.path, projectConfig);
      if (!rule?.json || !entry.remoteSha1 || !entry.policy) return;
      if (entry.sizeBytes > maxMergeBytes) return;
      try {
        const [localBuf, remoteBuf] = await Promise.all([
          fs.readFile(path.resolve(rootDir, entry.path)),
          fetchBlobBuffer(config, entry.remoteSha1, entry.path, fetchImpl, maxMergeBytes),
        ]);
        if (isEolOnlyDiffBuffers(localBuf, remoteBuf)) {
          entry.eolOnlyDiff = true;
        }
        const localText = localBuf.toString('utf8');
        const remoteText = remoteBuf.toString('utf8');
        const pullCheck = applyJsonPreserveKeysOnPull(null, localText, remoteText, rule.json);
        const pushWarn = inspectJsonPushWarnings(localText, remoteText, rule.json);
        const notes = Array.from(new Set([...pullCheck.notes, ...pushWarn.notes]));
        entry.policy = {
          ...entry.policy,
          preservedNotes: notes,
          envOnlyDiff: pullCheck.envOnlyDiff,
        };
      } catch {
        // Leave base policy label without notes on transient fetch error
      }
    });
  }

  // Inspect remaining modified text files for CRLF/LF EOL-only differences
  if (eolInspectCandidates.length > 0) {
    const slice = eolInspectCandidates.slice(0, MAX_EOL_INSPECT);
    await runWithConcurrency(slice, 4, async (entry) => {
      if (!entry.remoteSha1) return;
      try {
        const localBuf = await fs.readFile(path.resolve(rootDir, entry.path));
        if (isProbablyBinaryBuffer(localBuf)) {
          entry.isBinary = true;
          return;
        }
        const remoteBuf = await fetchBlobBuffer(
          config,
          entry.remoteSha1,
          entry.path,
          fetchImpl,
          maxMergeBytes,
        );
        if (isProbablyBinaryBuffer(remoteBuf)) {
          entry.isBinary = true;
          return;
        }
        if (isEolOnlyDiffBuffers(localBuf, remoteBuf)) {
          entry.eolOnlyDiff = true;
        }
      } catch {
        // Skip EOL inspection gracefully if remote blob is unavailable
      }
    });
  }

  // Deterministic conflict recommendations & remote test-regression checks
  if (anchorInfo.diffMode === '3-way' && params.preclassifyDivergent !== false) {
    const conflictEntries = entries.filter((e) => e.relation === 'conflict');
    const testRegressionCandidates = entries.filter(
      (e) =>
        isTestFilePath(e.path) &&
        e.localSha1 &&
        e.remoteSha1 &&
        e.localSha1 !== e.remoteSha1 &&
        (e.relation === 'auto-mergeable' || e.relation === 'remote-only') &&
        e.sizeBytes <= maxMergeBytes,
    );

    const ancestorTrees: Array<{ match: LocalAncestorMatch; blobs: Map<string, RemoteBlobInfo> }> =
      [];
    if (conflictEntries.length > 0) {
      try {
        const recentCommits = await fetchRecentBranchCommits(config, targetBranch, 4, fetchImpl);
        const preceding = recentCommits
          .filter((c) => c.sha.toLowerCase() !== headInfo.commit.sha.toLowerCase())
          .slice(0, 2);
        for (const commit of preceding) {
          try {
            const treeItems = await fetchRecursiveTree(config, commit.treeSha, fetchImpl);
            ancestorTrees.push({
              match: {
                sha: commit.sha,
                shortSha: commit.shortSha,
                label: formatCommitShortLabel(commit.message, commit.shortSha),
              },
              blobs: indexTreeBlobs(treeItems, rootDir, projectConfig).blobs,
            });
          } catch {
            // Skip unavailable ancestor tree gracefully
          }
        }
      } catch {
        // Gracefully fall back to pure heuristic recommendations if history API fails
      }
    }

    for (const entry of conflictEntries) {
      let cachedTexts = divergentTextCache.get(entry.path);
      if (
        !cachedTexts &&
        isTestFilePath(entry.path) &&
        entry.localSha1 &&
        entry.remoteSha1 &&
        entry.sizeBytes <= maxMergeBytes
      ) {
        try {
          const [localBuf, remoteBuf] = await Promise.all([
            fs.readFile(path.resolve(rootDir, entry.path)),
            fetchBlobBuffer(config, entry.remoteSha1, entry.path, fetchImpl, maxMergeBytes),
          ]);
          if (!isProbablyBinaryBuffer(localBuf) && !isProbablyBinaryBuffer(remoteBuf)) {
            cachedTexts = {
              localText: localBuf.toString('utf8'),
              remoteText: remoteBuf.toString('utf8'),
            };
          }
        } catch {
          // Proceed without text bodies
        }
      }

      let localMatchesAncestor: LocalAncestorMatch | null = null;
      if (entry.localSha1) {
        for (const anc of ancestorTrees) {
          const ancBlob = anc.blobs.get(entry.path);
          if (ancBlob && ancBlob.sha.toLowerCase() === entry.localSha1.toLowerCase()) {
            localMatchesAncestor = anc.match;
            break;
          }
        }
      }

      let remoteMatchesAncestor: LocalAncestorMatch | null = null;
      if (entry.remoteSha1) {
        for (const anc of ancestorTrees) {
          const ancBlob = anc.blobs.get(entry.path);
          if (ancBlob && ancBlob.sha.toLowerCase() === entry.remoteSha1.toLowerCase()) {
            remoteMatchesAncestor = anc.match;
            break;
          }
        }
      }

      entry.recommendedResolution = adviseConflictResolution({
        entry,
        localText: cachedTexts?.localText,
        remoteText: cachedTexts?.remoteText,
        localMatchesAncestor,
        remoteMatchesAncestor,
      });
    }

    if (testRegressionCandidates.length > 0) {
      await runWithConcurrency(testRegressionCandidates.slice(0, 12), 4, async (entry) => {
        if (!entry.remoteSha1) return;
        let cachedTexts = divergentTextCache.get(entry.path);
        if (!cachedTexts) {
          try {
            const [localBuf, remoteBuf] = await Promise.all([
              fs.readFile(path.resolve(rootDir, entry.path)),
              fetchBlobBuffer(config, entry.remoteSha1, entry.path, fetchImpl, maxMergeBytes),
            ]);
            if (isProbablyBinaryBuffer(localBuf) || isProbablyBinaryBuffer(remoteBuf)) return;
            cachedTexts = {
              localText: localBuf.toString('utf8'),
              remoteText: remoteBuf.toString('utf8'),
            };
          } catch {
            return;
          }
        }
        const regression = detectRemoteRegression({
          path: entry.path,
          localText: cachedTexts.localText,
          remoteText: cachedTexts.remoteText,
        });
        if (regression?.regressed) {
          entry.regressionWarning = regression.reason;
          entry.recommendedResolution = {
            resolution: 'keep-local',
            reason: regression.reason,
            confidence: 'high',
          };
        }
      });
    }
  }

  entries.sort((a, b) => a.path.localeCompare(b.path));
  added.sort((a, b) => a.path.localeCompare(b.path));
  modified.sort((a, b) => a.path.localeCompare(b.path));
  deleted.sort((a, b) => a.path.localeCompare(b.path));

  const counts3Way: ThreeWayCounts = {
    localOnly: 0,
    remoteOnly: 0,
    autoMergeable: 0,
    conflict: 0,
    unknown2Way: 0,
    policySpecial: 0,
  };
  for (const e of entries) {
    if (e.relation === 'local-only') counts3Way.localOnly += 1;
    else if (e.relation === 'remote-only') counts3Way.remoteOnly += 1;
    else if (e.relation === 'auto-mergeable') counts3Way.autoMergeable += 1;
    else if (e.relation === 'conflict') counts3Way.conflict += 1;
    else if (e.relation === 'unknown-2way') counts3Way.unknown2Way += 1;
    if (e.policy) counts3Way.policySpecial += 1;
  }

  const workspaceFingerprint = computeWorkspaceFingerprint(localScan.files);

  return {
    config,
    targetBranch,
    baseCommit: headInfo.commit,
    remoteTreeSha: headInfo.treeSha,
    remoteHasVersionAnchor,
    localScan,
    remoteBlobs,
    anchorInfo,
    entries,
    added,
    modified,
    deleted,
    unchangedCount,
    convergedCount,
    counts3Way,
    workspaceFingerprint,
  };
}

function buildPullRequestMarkdownBody(params: {
  description: string;
  actorEmail: string;
  baseCommitSha: string;
  anchoredOnBase: boolean;
  anchorCommitSha: string | null;
  counts: SyncPublishCounts;
  addedPaths: string[];
  modifiedPaths: string[];
  deletedPaths: string[];
  policyWarnings: string[];
}): string {
  const lines: string[] = [];
  if (params.description) {
    lines.push(params.description);
    lines.push('');
  }
  lines.push('### Metadados do envio');
  lines.push(`- **Administrador:** ${params.actorEmail}`);
  lines.push(`- **HEAD remoto verificado:** \`${params.baseCommitSha.slice(0, 7)}\``);
  if (params.anchoredOnBase && params.anchorCommitSha) {
    lines.push(
      `- **Commit pai (âncora 3-way):** \`${params.anchorCommitSha.slice(0, 7)}\` (permite ao GitHub detectar conflitos sem sobrescrever commits recentes)`,
    );
  }
  lines.push(
    `- **Arquivos:** +${params.counts.added} adicionados · ~${params.counts.modified} modificados · -${params.counts.deleted} removidos`,
  );

  if (params.policyWarnings.length > 0) {
    lines.push('');
    lines.push('### Avisos de política');
    for (const w of params.policyWarnings) {
      lines.push(`- ${w}`);
    }
  }

  const appendSection = (title: string, paths: string[]) => {
    if (paths.length === 0) return;
    lines.push('');
    lines.push(`#### ${title} (${paths.length})`);
    for (const p of paths.slice(0, 60)) {
      lines.push(`- \`${p}\``);
    }
    if (paths.length > 60) {
      lines.push(`- ... e mais ${paths.length - 60} arquivo(s)`);
    }
  };

  appendSection('Adicionados', params.addedPaths);
  appendSection('Modificados', params.modifiedPaths);
  appendSection('Removidos', params.deletedPaths);
  return lines.join('\n').trim();
}

export interface SyncCallOptions {
  rootDir?: string;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  lockStore?: LockStore;
}

export interface SyncEngine {
  readonly projectConfig: SyncProjectConfig;
  getStatus(options?: SyncCallOptions): Promise<SyncStatusResponse>;
  computeDiff(
    options?: SyncCallOptions & { now?: Date; branch?: string },
  ): Promise<SyncDiffResponse>;
  computeFileDiff(
    input: { path: string; branch?: string },
    options?: SyncCallOptions,
  ): Promise<FileDiffResponse>;
  publish(
    input: SyncPublishRequest,
    options: SyncCallOptions & { actorEmail: string },
  ): Promise<SyncPublishResponse>;
  pull(
    input: SyncPullRequest,
    options: SyncCallOptions & { actorEmail: string },
  ): Promise<SyncPullResponse>;
  adoptAnchor(
    input: AdoptAnchorRequest,
    options: SyncCallOptions & { actorEmail: string },
  ): Promise<AdoptAnchorResponse>;
  listBackups(options?: SyncCallOptions): Promise<BackupsListResponse>;
  rollback(
    input: RollbackRequest,
    options: SyncCallOptions & { actorEmail: string },
  ): Promise<RollbackResponse>;
  listLocks(options?: SyncCallOptions): Promise<{
    ok: true;
    status: 'ok' | 'unavailable' | 'no-token';
    locks: FileLockEntry[];
    warning?: string | null;
  }>;
  acquireLocks(
    input: { paths: string[]; reason?: string; ttlMinutes?: number },
    options: SyncCallOptions & { actorEmail: string },
  ): Promise<{
    ok: true;
    acquired: FileLockEntry[];
    conflicts: FileLockEntry[];
    locks: FileLockEntry[];
  }>;
  releaseLocks(
    input: { paths: string[]; force?: boolean },
    options: SyncCallOptions & { actorEmail: string },
  ): Promise<{
    ok: true;
    released: string[];
    denied: FileLockEntry[];
    locks: FileLockEntry[];
  }>;
  renewLocks(
    input: { paths: string[]; ttlMinutes?: number },
    options: SyncCallOptions & { actorEmail: string },
  ): Promise<{
    ok: true;
    renewed: FileLockEntry[];
    locks: FileLockEntry[];
  }>;
  runValidations(
    input: { checkIds: string[] },
    options?: SyncCallOptions,
  ): Promise<RunValidationResponse>;
  startValidations(
    input: { checkIds: string[] },
    options?: SyncCallOptions,
  ): Promise<ValidationRunResponse>;
  getValidationStatus(options?: SyncCallOptions): Promise<ValidationRunResponse>;
  cancelValidations(options?: SyncCallOptions): Promise<ValidationRunResponse>;
}

export function createSyncEngine(projectConfig: SyncProjectConfig = {}): SyncEngine {
  const anchorFileName = projectConfig.anchorFileName ?? DEFAULT_ANCHOR_FILE_NAME;
  const backupDirName = projectConfig.backupDirName ?? DEFAULT_BACKUP_DIR_NAME;
  const maxBackups = projectConfig.maxBackups ?? DEFAULT_MAX_BACKUPS;
  const maxFiles = projectConfig.maxFilesPerOperation ?? GITHUB_SYNC_MAX_PUBLISH_FILES;
  const maxFileBytes = projectConfig.maxFileBytes ?? GITHUB_SYNC_MAX_FILE_BYTES;
  const maxMergeBytes = projectConfig.maxMergeBytes ?? DEFAULT_MAX_MERGE_BYTES;

  const publicValidationChecks = (projectConfig.validationChecks ?? []).map((c) => ({
    id: c.id,
    label: c.label,
    ...(c.description ? { description: c.description } : {}),
    optional: Boolean(c.optional),
  }));

  function validateLockPaths(paths: string[], rootDir: string): string[] {
    if (!Array.isArray(paths) || paths.length === 0) {
      throw new SyncHttpError(400, 'Informe ao menos 1 caminho de arquivo.');
    }
    if (paths.length > 100) {
      throw new SyncHttpError(400, 'Limite de 100 arquivos por operação de reserva.');
    }
    const clean: string[] = [];
    for (const p of paths) {
      if (!isSafeRelativeRepoPath(p, rootDir) || isIgnoredRepoPath(p, projectConfig)) {
        throw new SyncHttpError(400, `Caminho inválido ou ignorado: "${String(p)}".`);
      }
      clean.push(p);
    }
    return clean;
  }

  return {
    projectConfig,

    async getStatus(options = {}): Promise<SyncStatusResponse> {
      const rootDir = options.rootDir ?? process.cwd();
      const fetchImpl = options.fetchImpl ?? fetch;
      const config = getGitHubSyncRuntimeConfig(options.env);
      const [{ anchor: localVersion, source: anchorSource }, backups] = await Promise.all([
        readLocalVersionAnchorWithSource(rootDir, anchorFileName),
        listBackupSnapshots(rootDir, backupDirName),
      ]);
      const ignoredRulesSummary = buildIgnoredRulesSummary(projectConfig);

      if (config.configError) {
        return {
          ok: true,
          environment: config.environment,
          availableInThisEnv: config.availableInThisEnv,
          directPushAllowed: config.directPushAllowed,
          repoFullName: config.repoFullName,
          baseBranch: config.baseBranch,
          tokenConfigured: config.tokenConfigured,
          connectionOk: false,
          connectionError: config.configError,
          remoteHead: null,
          localVersion,
          anchorSource,
          openPullRequests: [],
          ignoredRulesSummary,
          configError: config.configError,
          validationChecks: publicValidationChecks,
          requireValidationBeforePublish: Boolean(projectConfig.requireValidationBeforePublish),
          backupsCount: backups.length,
          activeLocksCount: 0,
          locksStatus: config.tokenConfigured ? 'unavailable' : 'no-token',
        };
      }

      let remoteHead: CommitSummary | null = null;
      let openPullRequests: OpenPrSummary[] = [];
      let connectionOk = false;
      let connectionError: string | null = null;

      try {
        const [headInfo, prs] = await Promise.all([
          fetchBranchHead(config, fetchImpl),
          fetchOpenPullRequests(config, fetchImpl),
        ]);
        remoteHead = headInfo.commit;
        openPullRequests = prs;
        connectionOk = true;
      } catch (error) {
        connectionError =
          error instanceof Error
            ? error.message
            : 'Não foi possível consultar o repositório remoto.';
      }

      const locksInfo = connectionOk
        ? await safeReadLocks(config, projectConfig, fetchImpl, options.lockStore)
        : {
            locks: [],
            status: (config.tokenConfigured ? 'unavailable' : 'no-token') as
              | 'ok'
              | 'unavailable'
              | 'no-token',
          };

      let lastPrStatus: LastPrStatusSummary | null = null;
      if (connectionOk && localVersion?.lastPr) {
        const trackedPr = localVersion.lastPr;
        const stillOpen = openPullRequests.some((p) => p.number === trackedPr.number);
        if (stillOpen) {
          lastPrStatus = {
            number: trackedPr.number,
            branchName: trackedPr.branchName,
            url: trackedPr.url,
            state: 'open',
          };
        } else {
          const detail = await fetchPullRequestByNumber(config, trackedPr.number, fetchImpl);
          if (detail) {
            lastPrStatus = {
              number: trackedPr.number,
              branchName: trackedPr.branchName,
              url: detail.htmlUrl || trackedPr.url,
              state: detail.merged ? 'merged' : detail.state === 'open' ? 'open' : 'closed',
              mergedAtIso: detail.mergedAtIso,
              mergeCommitSha: detail.mergeCommitSha,
            };
          }
        }
      }

      return {
        ok: true,
        environment: config.environment,
        availableInThisEnv: config.availableInThisEnv,
        directPushAllowed: config.directPushAllowed,
        repoFullName: config.repoFullName,
        baseBranch: config.baseBranch,
        tokenConfigured: config.tokenConfigured,
        connectionOk,
        connectionError,
        remoteHead,
        localVersion,
        anchorSource,
        openPullRequests,
        ignoredRulesSummary,
        configError: null,
        validationChecks: publicValidationChecks,
        requireValidationBeforePublish: Boolean(projectConfig.requireValidationBeforePublish),
        backupsCount: backups.length,
        activeLocksCount: locksInfo.locks.length,
        locksStatus: locksInfo.status,
        lastPrStatus,
      };
    },

    async computeDiff(options = {}): Promise<SyncDiffResponse> {
      const rootDir = options.rootDir ?? process.cwd();
      const fetchImpl = options.fetchImpl ?? fetch;
      const config = getGitHubSyncRuntimeConfig(options.env);
      const targetBranch =
        (options.branch ?? config.baseBranch).trim() || config.baseBranch;

      const [diff, openPullRequests, locksInfo] = await Promise.all([
        computeInternalDiff({
          rootDir,
          config,
          projectConfig,
          fetchImpl,
          targetBranch,
          preclassifyDivergent: true,
        }),
        config.configError
          ? Promise.resolve<OpenPrSummary[]>([])
          : fetchOpenPullRequests(config, fetchImpl, targetBranch).catch(() => []),
        safeReadLocks(config, projectConfig, fetchImpl, options.lockStore),
      ]);

      const { overlapsByPath, status: prOverlapStatus } = await fetchOpenPrFileOverlaps(
        config,
        openPullRequests,
        targetBranch,
        fetchImpl,
        {
          maxPrs: projectConfig.maxPrOverlapScan,
          cacheTtlMs: projectConfig.prOverlapCacheTtlMs,
        },
      );

      const lockByPath = new Map(locksInfo.locks.map((l) => [l.path, l]));
      for (const entry of diff.entries) {
        const overlaps: PrFileOverlap[] | undefined = overlapsByPath.get(entry.path);
        if (overlaps && overlaps.length > 0) {
          entry.prOverlaps = overlaps;
        }
        const lock = lockByPath.get(entry.path);
        if (lock) {
          entry.lock = lock;
        }
      }

      // Look up last remote commit author only for files that can be downloaded/merged
      const remoteAuthorCandidates = diff.entries
        .filter(
          (entry) =>
            entry.relation === 'remote-only' ||
            entry.relation === 'auto-mergeable' ||
            entry.relation === 'conflict' ||
            entry.remoteOp === 'deleted' ||
            ((entry.relation === 'unknown-2way' || !entry.relation) &&
              (entry.status === 'modified' || entry.status === 'deleted')),
        )
        .slice(0, MAX_REMOTE_AUTHOR_LOOKUPS);

      if (remoteAuthorCandidates.length > 0) {
        await runWithConcurrency(remoteAuthorCandidates, 4, async (entry) => {
          try {
            const author = await fetchLatestFileCommit(
              config,
              targetBranch,
              entry.path,
              fetchImpl,
            );
            if (author) {
              entry.remoteAuthor = author;
            }
          } catch {
            // Gracefully skip author metadata on rate limit, 404, or mock responses
          }
        });
      }

      const allChanged: Array<{ path: string; status: DiffFileStatus }> = diff.entries.map(
        (f) => ({ path: f.path, status: f.status }),
      );

      let changelogContent: string | null = null;
      if (allChanged.some((f) => f.path.toLowerCase() === 'changelog.md')) {
        try {
          changelogContent = await fs.readFile(
            path.join(path.resolve(rootDir), 'CHANGELOG.md'),
            'utf8',
          );
        } catch {
          changelogContent = null;
        }
      }

      const suggestion = generateGitHubSyncSuggestion(allChanged, {
        changelogContent,
        now: options.now,
        scopeRules: projectConfig.scopeRules,
        customChecklist: projectConfig.customChecklist,
      });

      return {
        ok: true,
        repoFullName: config.repoFullName,
        baseBranch: targetBranch,
        baseCommit: diff.baseCommit,
        added: diff.added,
        modified: diff.modified,
        deleted: diff.deleted,
        unchangedCount: diff.unchangedCount,
        skippedOversized: diff.localScan.skippedOversized,
        openPullRequests,
        ignoredRules: buildIgnoredRulesSummary(projectConfig),
        suggestion,
        diffMode: diff.anchorInfo.diffMode,
        anchorCommitSha: diff.anchorInfo.anchorCommitSha,
        anchorSource: diff.anchorInfo.anchorSource,
        anchorWarning: diff.anchorInfo.anchorWarning,
        entries: diff.entries,
        counts3Way: diff.counts3Way,
        convergedCount: diff.convergedCount,
        prOverlapStatus,
        locks: locksInfo.locks,
        locksStatus: locksInfo.status,
        workspaceFingerprint: diff.workspaceFingerprint,
        mixedBaseWarning: diff.anchorInfo.mixedBaseWarning,
      };
    },

    async computeFileDiff(input, options = {}): Promise<FileDiffResponse> {
      const rootDir = path.resolve(options.rootDir ?? process.cwd());
      const fetchImpl = options.fetchImpl ?? fetch;
      const config = getGitHubSyncRuntimeConfig(options.env);
      if (config.configError) throw new SyncHttpError(400, config.configError);

      const relPath = (input.path ?? '').trim();
      if (!isSafeRelativeRepoPath(relPath, rootDir) || isIgnoredRepoPath(relPath, projectConfig)) {
        throw new SyncHttpError(400, `Caminho inválido ou ignorado: "${relPath}".`);
      }

      const targetBranch =
        (input.branch ?? config.baseBranch).trim() || config.baseBranch;
      if (!isValidGitBranchName(targetBranch)) {
        throw new SyncHttpError(400, `Nome de branch inválido: "${targetBranch}".`);
      }

      const headInfo = await fetchBranchHead(config, fetchImpl, targetBranch);
      const remoteTreeItems = await fetchRecursiveTree(config, headInfo.treeSha, fetchImpl);
      const { blobs: remoteBlobs } = indexTreeBlobs(remoteTreeItems, rootDir, projectConfig);
      const anchorInfo = await resolveBaseAnchor({
        rootDir,
        config,
        projectConfig,
        targetBranch,
        remoteHeadSha: headInfo.commit.sha,
        remoteTreeSha: headInfo.treeSha,
        remoteBlobs,
        fetchImpl,
      });

      const remote = remoteBlobs.get(relPath);
      const base = anchorInfo.baseBlobs?.get(relPath);

      let localBuf: Buffer | null = null;
      let localSha: string | undefined;
      try {
        const absLocal = path.resolve(rootDir, relPath);
        const st = await fs.lstat(absLocal);
        if (st.isFile() && !st.isSymbolicLink()) {
          if (st.size > maxMergeBytes) {
            return {
              ok: true,
              path: relPath,
              branch: targetBranch,
              isBinary: false,
              tooLarge: true,
              sizeBytes: st.size,
              relation: 'conflict',
              conflictReason: 'too-large',
              hasBase: Boolean(base),
              hasLocal: true,
              hasRemote: Boolean(remote),
              policyNotes: [],
              mergeConflicts: 0,
              views: {
                'remote-vs-local': null,
                'base-vs-local': null,
                'base-vs-remote': null,
                'merged-vs-local': null,
                'merged-vs-remote': null,
              },
            };
          }
          localBuf = await fs.readFile(absLocal);
          localSha = computeGitBlobSha1(localBuf);
        }
      } catch {
        localBuf = null;
      }

      const maxKnownSize = Math.max(
        localBuf?.length ?? 0,
        remote?.size ?? 0,
        base?.size ?? 0,
      );
      if (maxKnownSize > maxMergeBytes) {
        return {
          ok: true,
          path: relPath,
          branch: targetBranch,
          isBinary: false,
          tooLarge: true,
          sizeBytes: maxKnownSize,
          relation: 'conflict',
          conflictReason: 'too-large',
          hasBase: Boolean(base),
          hasLocal: Boolean(localBuf),
          hasRemote: Boolean(remote),
          policyNotes: [],
          mergeConflicts: 0,
          views: {
            'remote-vs-local': null,
            'base-vs-local': null,
            'base-vs-remote': null,
            'merged-vs-local': null,
            'merged-vs-remote': null,
          },
        };
      }

      const [remoteBuf, baseBuf] = await Promise.all([
        remote
          ? fetchBlobBuffer(config, remote.sha, relPath, fetchImpl, maxMergeBytes)
          : Promise.resolve(null),
        base
          ? fetchBlobBuffer(config, base.sha, `${relPath} (base)`, fetchImpl, maxMergeBytes).catch(
              () => null,
            )
          : Promise.resolve(null),
      ]);

      const isBinary = Boolean(
        (localBuf && isProbablyBinaryBuffer(localBuf)) ||
          (remoteBuf && isProbablyBinaryBuffer(remoteBuf)) ||
          (baseBuf && isProbablyBinaryBuffer(baseBuf)),
      );

      let relation: ThreeWayRelation = 'unknown-2way';
      let conflictReason: ConflictReason | undefined;
      if (anchorInfo.diffMode === '3-way') {
        const lOp = resolveSideOp(base?.sha, localSha);
        const rOp = resolveSideOp(base?.sha, remote?.sha);
        if (localSha === remote?.sha) relation = 'converged';
        else if (lOp !== 'unchanged' && rOp === 'unchanged') relation = 'local-only';
        else if (lOp === 'unchanged' && rOp !== 'unchanged') relation = 'remote-only';
        else if (lOp === 'deleted' || rOp === 'deleted') {
          relation = 'conflict';
          conflictReason = 'modify-delete';
        } else if (lOp === 'added' && rOp === 'added') {
          relation = 'conflict';
          conflictReason = 'both-added';
        } else {
          relation = 'conflict';
          conflictReason = 'overlapping-lines';
        }
      }

      const emptyViews: Record<FileDiffViewKey, UnifiedDiffResult | null> = {
        'remote-vs-local': null,
        'base-vs-local': null,
        'base-vs-remote': null,
        'merged-vs-local': null,
        'merged-vs-remote': null,
      };

      if (isBinary) {
        return {
          ok: true,
          path: relPath,
          branch: targetBranch,
          isBinary: true,
          tooLarge: false,
          sizeBytes: maxKnownSize,
          relation,
          conflictReason: relation === 'conflict' ? 'binary' : conflictReason,
          hasBase: Boolean(baseBuf),
          hasLocal: Boolean(localBuf),
          hasRemote: Boolean(remoteBuf),
          policyNotes: [],
          mergeConflicts: 0,
          views: emptyViews,
        };
      }

      const localText = localBuf ? localBuf.toString('utf8') : '';
      const remoteText = remoteBuf ? remoteBuf.toString('utf8') : '';
      const baseText = baseBuf ? baseBuf.toString('utf8') : '';
      const eolOnlyDiff = Boolean(
        localBuf && remoteBuf && isEolOnlyDiffBuffers(localBuf, remoteBuf),
      );

      const views: Record<FileDiffViewKey, UnifiedDiffResult | null> = {
        'remote-vs-local':
          localBuf || remoteBuf ? buildUnifiedDiff(remoteText, localText) : null,
        'base-vs-local':
          baseBuf && (localBuf || baseBuf) ? buildUnifiedDiff(baseText, localText) : null,
        'base-vs-remote':
          baseBuf && (remoteBuf || baseBuf) ? buildUnifiedDiff(baseText, remoteText) : null,
        'merged-vs-local': null,
        'merged-vs-remote': null,
      };

      const policyNotes: string[] = [];
      let mergeConflicts = 0;

      const rule = findMatchingPolicyRule(relPath, projectConfig);
      if (localBuf && remoteBuf && rule?.action === 'json-preserve-keys' && rule.json) {
        const jsonRes = applyJsonPreserveKeysOnPull(
          baseBuf ? baseText : null,
          localText,
          remoteText,
          rule.json,
        );
        const pushWarn = inspectJsonPushWarnings(localText, remoteText, rule.json);
        policyNotes.push(...Array.from(new Set([...jsonRes.notes, ...pushWarn.notes])));
        mergeConflicts = jsonRes.conflictKeys.length;
        if (jsonRes.ok || jsonRes.conflictKeys[0] !== '<root>') {
          views['merged-vs-local'] = buildUnifiedDiff(localText, jsonRes.mergedText);
          views['merged-vs-remote'] = buildUnifiedDiff(remoteText, jsonRes.mergedText);
        }
        if (anchorInfo.diffMode === '3-way' && relation === 'conflict' && conflictReason === 'overlapping-lines') {
          if (jsonRes.ok) {
            relation = 'auto-mergeable';
            conflictReason = undefined;
          } else if (jsonRes.conflictKeys[0] === '<root>') {
            conflictReason = 'invalid-json';
          }
        }
      } else if (baseBuf && localBuf && remoteBuf && localSha !== remote?.sha && localSha !== base?.sha && remote?.sha !== base?.sha) {
        const merged = mergeThreeWayText(baseText, localText, remoteText, {
          local: 'LOCAL',
          remote: `REMOTO (${targetBranch})`,
        });
        mergeConflicts = merged.conflictCount;
        if (!merged.tooComplex) {
          views['merged-vs-local'] = buildUnifiedDiff(localText, merged.mergedText);
          views['merged-vs-remote'] = buildUnifiedDiff(remoteText, merged.mergedText);
          if (merged.ok) {
            const alreadyIncorporatedLocally =
              merged.mergedText.replace(/\r\n/g, '\n') === localText.replace(/\r\n/g, '\n');
            relation = alreadyIncorporatedLocally ? 'local-only' : 'auto-mergeable';
            conflictReason = undefined;
          }
        } else {
          conflictReason = 'too-large';
        }
      }

      return {
        ok: true,
        path: relPath,
        branch: targetBranch,
        isBinary: false,
        tooLarge: false,
        sizeBytes: maxKnownSize,
        ...(eolOnlyDiff ? { eolOnlyDiff: true } : {}),
        relation,
        ...(conflictReason ? { conflictReason } : {}),
        hasBase: Boolean(baseBuf),
        hasLocal: Boolean(localBuf),
        hasRemote: Boolean(remoteBuf),
        policyNotes,
        mergeConflicts,
        views,
      };
    },

    async publish(input, options): Promise<SyncPublishResponse> {
      const rootDir = path.resolve(options.rootDir ?? process.cwd());
      const fetchImpl = options.fetchImpl ?? fetch;
      const config = getGitHubSyncRuntimeConfig(options.env);

      if (config.configError) throw new SyncHttpError(400, config.configError);
      if (!config.availableInThisEnv) {
        throw new SyncHttpError(
          403,
          'Publicação bloqueada em produção (modo somente leitura).',
        );
      }
      if (!config.tokenConfigured) {
        throw new SyncHttpError(
          400,
          'GITHUB_TOKEN não configurado no servidor. Configure um Fine-grained PAT antes de publicar.',
        );
      }

      const mode = input.mode;
      if (mode !== 'pr' && mode !== 'direct') {
        throw new SyncHttpError(400, 'Modo de envio inválido.');
      }
      if (mode === 'direct' && !config.directPushAllowed) {
        throw new SyncHttpError(
          403,
          'Push direto desabilitado. Habilite GITHUB_SYNC_ALLOW_DIRECT_PUSH="true" no ambiente de desenvolvimento ou utilize Pull Request.',
        );
      }

      const targetBranch =
        (input.baseBranch ?? config.baseBranch).trim() || config.baseBranch;
      if (!isValidGitBranchName(targetBranch)) {
        throw new SyncHttpError(400, `Nome de branch base inválido: "${targetBranch}".`);
      }

      const commitMessage = sanitizeCommitTitle(input.commitMessage ?? '');
      if (commitMessage.length < 5 || commitMessage.length > 160) {
        throw new SyncHttpError(
          400,
          'A mensagem do commit deve ter entre 5 e 160 caracteres.',
        );
      }

      const prDescription = sanitizeDescription(input.prDescription);
      if (prDescription.length > 4000) {
        throw new SyncHttpError(
          400,
          'A descrição adicional não pode exceder 4000 caracteres.',
        );
      }

      let prTitle = commitMessage;
      let branchName = '';
      if (mode === 'pr') {
        prTitle = sanitizeCommitTitle(input.prTitle ?? commitMessage);
        if (prTitle.length < 5 || prTitle.length > 160) {
          throw new SyncHttpError(
            400,
            'O título do Pull Request deve ter entre 5 e 160 caracteres.',
          );
        }
        branchName = (input.branchName ?? '').trim();
        if (
          branchName.length < 3 ||
          branchName.length > 80 ||
          !isValidGitBranchName(branchName)
        ) {
          throw new SyncHttpError(
            400,
            'O nome da nova branch deve ter entre 3 e 80 caracteres e ser uma referência Git válida.',
          );
        }
        if (branchName === targetBranch) {
          throw new SyncHttpError(
            400,
            'No modo Pull Request, a nova branch deve ser diferente da branch base.',
          );
        }
        if (
          input.expectedBaseCommitSha &&
          !/^[a-f0-9]{40}$/i.test(input.expectedBaseCommitSha)
        ) {
          throw new SyncHttpError(400, 'expectedBaseCommitSha inválido.');
        }
      } else {
        if (input.confirmDirectPush !== true) {
          throw new SyncHttpError(
            400,
            'Confirmação explícita obrigatória para realizar push direto na branch base.',
          );
        }
        if (
          !input.expectedBaseCommitSha ||
          !/^[a-f0-9]{40}$/i.test(input.expectedBaseCommitSha)
        ) {
          throw new SyncHttpError(
            400,
            'expectedBaseCommitSha é obrigatório no modo push direto.',
          );
        }
      }

      if (!Array.isArray(input.selectedPaths) || input.selectedPaths.length === 0) {
        throw new SyncHttpError(400, 'Selecione ao menos 1 arquivo válido para publicar.');
      }
      if (input.selectedPaths.length > maxFiles) {
        throw new SyncHttpError(
          400,
          `Limite máximo de ${maxFiles} arquivos por envio excedido.`,
        );
      }

      const selectedSet = new Set<string>();
      for (const rawPath of input.selectedPaths) {
        if (
          !isSafeRelativeRepoPath(rawPath, rootDir) ||
          isIgnoredRepoPath(rawPath, projectConfig)
        ) {
          throw new SyncHttpError(
            400,
            `Caminho inválido ou protegido na seleção: "${String(rawPath)}".`,
          );
        }
        selectedSet.add(rawPath);
      }

      return withWorkspaceLock(rootDir, async () => {
        const serverDiff = await computeInternalDiff({
          rootDir,
          config,
          projectConfig,
          fetchImpl,
          targetBranch,
          preclassifyDivergent: true,
        });

        // Verify expectedBaseCommitSha whenever provided (required for direct, always sent by UI for PR)
        if (
          input.expectedBaseCommitSha &&
          input.expectedBaseCommitSha.toLowerCase() !==
            serverDiff.baseCommit.sha.toLowerCase()
        ) {
          throw new SyncHttpError(
            409,
            'A branch base avançou no GitHub desde sua última comparação. Refaça a comparação antes de enviar.',
            'BASE_COMMIT_MISMATCH',
            {
              expected: input.expectedBaseCommitSha,
              actual: serverDiff.baseCommit.sha,
            },
          );
        }

        // Check foreign file locks
        const lockInfo = await safeReadLocks(config, projectConfig, fetchImpl, options.lockStore);
        const actorNorm = options.actorEmail.trim().toLowerCase();
        if (!input.ignoreForeignLocks && lockInfo.locks.length > 0) {
          const foreign = lockInfo.locks.filter(
            (l) => selectedSet.has(l.path) && l.owner.trim().toLowerCase() !== actorNorm,
          );
          if (foreign.length > 0) {
            throw new SyncHttpError(
              409,
              `${foreign.length} arquivo(s) selecionado(s) estão reservados por outro desenvolvedor (${foreign
                .slice(0, 3)
                .map((f) => `${f.path}: ${f.owner}`)
                .join(', ')}).`,
              'FOREIGN_LOCKS',
              { locks: foreign },
            );
          }
        }

        // Optional required validation gate
        if (projectConfig.requireValidationBeforePublish && !input.skipValidationOverride) {
          const missing = getMissingRequiredValidations(
            rootDir,
            projectConfig,
            serverDiff.workspaceFingerprint,
          );
          if (missing.length > 0) {
            throw new SyncHttpError(
              409,
              `Execute e aprove as validações obrigatórias antes de publicar: ${missing.join(', ')}.`,
              'VALIDATION_REQUIRED',
              { missing },
            );
          }
        }

        const entryByPath = new Map(serverDiff.entries.map((e) => [e.path, e]));

        if (mode === 'direct' && serverDiff.anchorInfo.diffMode === '3-way') {
          const unsafe = Array.from(selectedSet)
            .map((p) => entryByPath.get(p))
            .filter(
              (e): e is DiffEntry =>
                Boolean(e) && (e!.relation === 'conflict' || e!.relation === 'remote-only'),
            );
          if (unsafe.length > 0) {
            throw new SyncHttpError(
              409,
              `Push direto bloqueado: ${unsafe.length} arquivo(s) possuem conflito ou alterações apenas remotas. Use Pull Request ou baixe antes.`,
              'DIRECT_PUSH_UNSAFE',
              { paths: unsafe.map((u) => u.path) },
            );
          }
        }

        // Determine parent commit & base tree (anchor on base B for PRs when available)
        const hasValidAnchor =
          serverDiff.anchorInfo.diffMode === '3-way' &&
          Boolean(serverDiff.anchorInfo.anchorCommitSha) &&
          Boolean(serverDiff.anchorInfo.anchorTreeSha) &&
          Boolean(serverDiff.anchorInfo.baseBlobs) &&
          !(
            serverDiff.anchorInfo.anchor?.fileBaseShas &&
            Object.keys(serverDiff.anchorInfo.anchor.fileBaseShas).length > 0
          );

        const useAnchoredPr =
          mode === 'pr' && hasValidAnchor && input.anchorStrategy !== 'head';

        const parentCommitSha = useAnchoredPr
          ? serverDiff.anchorInfo.anchorCommitSha!
          : serverDiff.baseCommit.sha;
        const parentTreeSha = useAnchoredPr
          ? serverDiff.anchorInfo.anchorTreeSha!
          : serverDiff.remoteTreeSha;
        const referenceBlobs = useAnchoredPr
          ? serverDiff.anchorInfo.baseBlobs!
          : serverDiff.remoteBlobs;

        const addedPaths: string[] = [];
        const modifiedPaths: string[] = [];
        const deletedPaths: string[] = [];
        const policyWarnings: string[] = [];

        for (const relPath of selectedSet) {
          const local = serverDiff.localScan.files.get(relPath);
          const refBlob = referenceBlobs.get(relPath);
          const diffEntry = entryByPath.get(relPath);

          if (diffEntry?.policy?.action === 'manual-review') {
            policyWarnings.push(
              `\`${relPath}\`: ${diffEntry.policy.reason ?? 'arquivo sensível marcado para revisão manual'}`,
            );
          } else if (diffEntry?.policy?.preservedNotes?.length) {
            policyWarnings.push(
              `\`${relPath}\`: ${diffEntry.policy.preservedNotes.join('; ')}`,
            );
          }

          if (local) {
            if (!refBlob) {
              addedPaths.push(relPath);
            } else if (refBlob.sha !== local.sha1) {
              modifiedPaths.push(relPath);
            }
          } else if (refBlob) {
            deletedPaths.push(relPath);
          }
        }

        if (addedPaths.length + modifiedPaths.length + deletedPaths.length === 0) {
          throw new SyncHttpError(
            400,
            'Nenhum dos arquivos selecionados possui alterações pendentes em relação à base selecionada.',
          );
        }

        addedPaths.sort((a, b) => a.localeCompare(b));
        modifiedPaths.sort((a, b) => a.localeCompare(b));
        deletedPaths.sort((a, b) => a.localeCompare(b));

        const upserts = [...addedPaths, ...modifiedPaths];
        const uploadedBlobs = await runWithConcurrency(
          upserts,
          GITHUB_SYNC_BLOB_CONCURRENCY,
          async (relPath) => {
            const abs = path.resolve(rootDir, relPath);
            const buf = await fs.readFile(abs);
            if (buf.length > maxFileBytes) {
              throw new SyncHttpError(
                400,
                `O arquivo "${relPath}" excede o limite de ${(maxFileBytes / (1024 * 1024)).toFixed(0)} MiB.`,
              );
            }
            const created = await createBlob(config, buf, fetchImpl);
            return {
              path: relPath,
              mode: '100644' as const,
              type: 'blob' as const,
              sha: created.sha,
            };
          },
        );

        const treeEntries: Array<{
          path: string;
          mode: '100644';
          type: 'blob';
          sha: string | null;
        }> = [
          ...uploadedBlobs,
          ...deletedPaths.map((d) => ({
            path: d,
            mode: '100644' as const,
            type: 'blob' as const,
            sha: null,
          })),
        ];

        const createdTree = await createTree(config, treeEntries, fetchImpl, parentTreeSha);

        const fullCommitMessage =
          mode === 'direct' && prDescription
            ? `${commitMessage}\n\n${prDescription}`
            : commitMessage;

        const createdCommit = await createCommit(
          config,
          {
            message: fullCommitMessage,
            treeSha: createdTree.sha,
            parents: [parentCommitSha],
          },
          fetchImpl,
        );

        const counts: SyncPublishCounts = {
          added: addedPaths.length,
          modified: modifiedPaths.length,
          deleted: deletedPaths.length,
        };

        const releaseOwnLocksIfRequested = async (): Promise<string[]> => {
          if (!input.releaseOwnLocks) return [];
          const store = resolveLockStore(config, projectConfig, fetchImpl, options.lockStore);
          if (!store) return [];
          try {
            const res = await store.releaseLocks({
              paths: Array.from(selectedSet),
              actor: options.actorEmail,
              force: false,
            });
            return res.released;
          } catch {
            return [];
          }
        };

        if (mode === 'pr') {
          await createRef(config, `refs/heads/${branchName}`, createdCommit.sha, fetchImpl);

          const prBody = buildPullRequestMarkdownBody({
            description: prDescription,
            actorEmail: options.actorEmail,
            baseCommitSha: serverDiff.baseCommit.sha,
            anchoredOnBase: useAnchoredPr,
            anchorCommitSha: useAnchoredPr ? parentCommitSha : null,
            counts,
            addedPaths,
            modifiedPaths,
            deletedPaths,
            policyWarnings,
          });

          const createdPr = await createPullRequest(
            config,
            {
              title: prTitle,
              head: branchName,
              base: targetBranch,
              body: prBody,
            },
            fetchImpl,
          );

          // Record lastPr metadata without moving the branch base anchor
          if (serverDiff.anchorInfo.anchor) {
            await writeLocalVersionAnchor(
              rootDir,
              {
                ...serverDiff.anchorInfo.anchor,
                lastPr: {
                  number: createdPr.number,
                  branchName,
                  url: createdPr.html_url,
                  createdAtIso: new Date().toISOString(),
                },
              },
              anchorFileName,
            ).catch(() => undefined);
          }

          const releasedLocks = await releaseOwnLocksIfRequested();

          return {
            ok: true,
            mode: 'pr',
            prNumber: createdPr.number,
            prUrl: createdPr.html_url,
            branchName,
            baseBranch: targetBranch,
            commitSha: createdCommit.sha,
            shortCommitSha: createdCommit.sha.slice(0, 7),
            counts,
            anchoredOnBase: useAnchoredPr,
            anchorCommitSha: useAnchoredPr ? parentCommitSha : null,
            ...(releasedLocks.length > 0 ? { releasedLocks } : {}),
          };
        }

        await updateRef(
          config,
          `heads/${targetBranch}`,
          createdCommit.sha,
          fetchImpl,
          false,
        );

        // Advance or initialize decoupled local anchor on direct push when state is clean
        const allDiffHandledByPush = serverDiff.entries.every(
          (e) => selectedSet.has(e.path) || isPullProtectedRepoPath(e.path, projectConfig),
        );
        if (
          (serverDiff.anchorInfo.anchor &&
            serverDiff.anchorInfo.anchor.branch === targetBranch) ||
          (!serverDiff.anchorInfo.anchor &&
            anchorFileName === DEFAULT_ANCHOR_FILE_NAME &&
            allDiffHandledByPush)
        ) {
          const prevOverrides = { ...(serverDiff.anchorInfo.anchor?.fileBaseShas ?? {}) };
          for (const p of [...addedPaths, ...modifiedPaths, ...deletedPaths]) {
            delete prevOverrides[p];
          }
          await writeLocalVersionAnchor(
            rootDir,
            buildAnchorFromCommit({
              repository: config.repoFullName,
              branch: targetBranch,
              commit: {
                sha: createdCommit.sha,
                shortSha: createdCommit.sha.slice(0, 7),
                message: commitMessage,
                authorName: options.actorEmail,
                dateIso: new Date().toISOString(),
                htmlUrl: `https://github.com/${config.repoFullName}/commit/${createdCommit.sha}`,
              },
              treeSha: createdTree.sha,
              syncSource: `github_direct_push:${options.actorEmail}`,
              fileBaseShas: Object.keys(prevOverrides).length > 0 ? prevOverrides : undefined,
            }),
            anchorFileName,
          ).catch(() => undefined);
        }

        const releasedLocks = await releaseOwnLocksIfRequested();

        return {
          ok: true,
          mode: 'direct',
          branchName: targetBranch,
          commitSha: createdCommit.sha,
          shortCommitSha: createdCommit.sha.slice(0, 7),
          commitUrl: `https://github.com/${config.repoFullName}/commit/${createdCommit.sha}`,
          counts,
          ...(releasedLocks.length > 0 ? { releasedLocks } : {}),
        };
      });
    },

    async pull(input, options): Promise<SyncPullResponse> {
      const rootDir = path.resolve(options.rootDir ?? process.cwd());
      const fetchImpl = options.fetchImpl ?? fetch;
      const config = getGitHubSyncRuntimeConfig(options.env);

      if (config.configError) throw new SyncHttpError(400, config.configError);
      if (config.environment === 'production') {
        throw new SyncHttpError(
          403,
          'Baixar alterações do GitHub é permitido apenas em ambiente de desenvolvimento.',
        );
      }
      if (input.confirmPull !== true) {
        throw new SyncHttpError(
          400,
          'Confirmação explícita obrigatória antes de aplicar alterações do GitHub no workspace.',
        );
      }
      if (
        !input.expectedRemoteCommitSha ||
        !/^[a-f0-9]{40}$/i.test(input.expectedRemoteCommitSha)
      ) {
        throw new SyncHttpError(
          400,
          'expectedRemoteCommitSha é obrigatório para confirmar a versão remota.',
        );
      }

      const targetBranch =
        (input.branch ?? config.baseBranch).trim() || config.baseBranch;
      if (!isValidGitBranchName(targetBranch)) {
        throw new SyncHttpError(400, `Nome de branch inválido: "${targetBranch}".`);
      }

      if (!Array.isArray(input.selectedPaths) || input.selectedPaths.length === 0) {
        throw new SyncHttpError(
          400,
          'Selecione ao menos 1 arquivo válido para baixar ou sincronizar.',
        );
      }
      if (input.selectedPaths.length > maxFiles) {
        throw new SyncHttpError(
          400,
          `Limite máximo de ${maxFiles} arquivos por sincronização excedido.`,
        );
      }

      const selectedSet = new Set<string>();
      for (const rawPath of input.selectedPaths) {
        if (
          !isSafeRelativeRepoPath(rawPath, rootDir) ||
          isIgnoredRepoPath(rawPath, projectConfig) ||
          isPullProtectedRepoPath(rawPath, projectConfig)
        ) {
          throw new SyncHttpError(
            400,
            `Caminho inválido ou protegido contra sobrescrita: "${String(rawPath)}".`,
          );
        }
        selectedSet.add(rawPath);
      }

      return withWorkspaceLock(rootDir, async () => {
        const [headInfo, localScan] = await Promise.all([
          fetchBranchHead(config, fetchImpl, targetBranch),
          scanLocalWorkspace(rootDir, projectConfig),
        ]);

        if (
          input.expectedRemoteCommitSha.toLowerCase() !==
          headInfo.commit.sha.toLowerCase()
        ) {
          throw new SyncHttpError(
            409,
            'A branch remota avançou no GitHub desde a última comparação. Refaça a comparação antes de baixar.',
            'REMOTE_COMMIT_MISMATCH',
          );
        }

        const remoteTreeItems = await fetchRecursiveTree(config, headInfo.treeSha, fetchImpl);
        const { blobs: allRemoteBlobs, hasAnchorFile: remoteHasVersionAnchor } = indexTreeBlobs(
          remoteTreeItems,
          rootDir,
          projectConfig,
        );

        const anchorInfo = await resolveBaseAnchor({
          rootDir,
          config,
          projectConfig,
          targetBranch,
          remoteHeadSha: headInfo.commit.sha,
          remoteTreeSha: headInfo.treeSha,
          remoteBlobs: allRemoteBlobs,
          fetchImpl,
        });

        const toDownload: Array<{
          path: string;
          remoteSha: string;
          remoteSize: number;
          baseSha?: string;
          existedLocally: boolean;
          localSha?: string;
        }> = [];
        const toDelete: string[] = [];

        for (const relPath of selectedSet) {
          const remote = allRemoteBlobs.get(relPath);
          const local = localScan.files.get(relPath);
          const base = anchorInfo.baseBlobs?.get(relPath);

          if (remote) {
            if (remote.size > maxFileBytes) {
              throw new SyncHttpError(
                400,
                `O arquivo remoto "${relPath}" excede o limite de ${(maxFileBytes / (1024 * 1024)).toFixed(0)} MiB.`,
              );
            }
            if (!local || local.sha1 !== remote.sha) {
              toDownload.push({
                path: relPath,
                remoteSha: remote.sha,
                remoteSize: remote.size,
                baseSha: base?.sha,
                existedLocally: Boolean(local),
                localSha: local?.sha1,
              });
            }
          } else if (local) {
            toDelete.push(relPath);
          }
        }

        if (toDownload.length + toDelete.length === 0) {
          throw new SyncHttpError(
            400,
            'Nenhum dos arquivos selecionados possui alterações pendentes para aplicar.',
          );
        }

        // Stage all remote blobs (and base blobs for divergent 3-way files) in memory with SHA-1 check
        interface PlannedWrite {
          path: string;
          buf: Buffer;
          existedLocally: boolean;
          merged: boolean;
          remoteSha: string;
        }

        const plannedWrites: PlannedWrite[] = [];
        const plannedDeletes: string[] = [];
        const skippedConflicts: string[] = [];
        const policyNotesByPath: Record<string, string[]> = {};
        const resolutions = input.conflictResolutions ?? {};

        const downloaded = await runWithConcurrency(
          toDownload,
          GITHUB_SYNC_BLOB_CONCURRENCY,
          async (item) => {
            const remoteBuf = await fetchBlobBuffer(
              config,
              item.remoteSha,
              item.path,
              fetchImpl,
              maxFileBytes,
            );
            let baseBuf: Buffer | null = null;
            if (
              anchorInfo.diffMode === '3-way' &&
              item.existedLocally &&
              item.baseSha &&
              item.baseSha !== item.localSha &&
              item.baseSha !== item.remoteSha &&
              remoteBuf.length <= maxMergeBytes
            ) {
              baseBuf = await fetchBlobBuffer(
                config,
                item.baseSha,
                `${item.path} (base)`,
                fetchImpl,
                maxMergeBytes,
              ).catch(() => null);
            }
            return { ...item, remoteBuf, baseBuf };
          },
        );

        for (const item of downloaded) {
          const resolution = resolutions[item.path];
          const rule = findMatchingPolicyRule(item.path, projectConfig);
          const hasJsonPolicy = Boolean(
            item.existedLocally && rule?.action === 'json-preserve-keys' && rule.json,
          );

          if (!item.existedLocally) {
            plannedWrites.push({
              path: item.path,
              buf: item.remoteBuf,
              existedLocally: false,
              merged: false,
              remoteSha: item.remoteSha,
            });
            continue;
          }

          const isDivergent3Way =
            anchorInfo.diffMode === '3-way' &&
            Boolean(item.localSha) &&
            item.localSha !== item.baseSha &&
            item.remoteSha !== item.baseSha;

          const localBuf = await fs.readFile(path.resolve(rootDir, item.path));

          if (hasJsonPolicy && rule?.json) {
            const localText = localBuf.toString('utf8');
            const remoteText = item.remoteBuf.toString('utf8');
            const baseText = item.baseBuf ? item.baseBuf.toString('utf8') : null;

            if (isDivergent3Way && baseText !== null) {
              const jsonRes = applyJsonPreserveKeysOnPull(baseText, localText, remoteText, rule.json);
              if (jsonRes.ok) {
                if (jsonRes.notes.length > 0) policyNotesByPath[item.path] = jsonRes.notes;
                plannedWrites.push({
                  path: item.path,
                  buf: Buffer.from(jsonRes.mergedText, 'utf8'),
                  existedLocally: true,
                  merged: true,
                  remoteSha: item.remoteSha,
                });
                continue;
              }
              if (resolution === 'accept-remote') {
                const forced = applyJsonPreserveKeysOnPull(null, localText, remoteText, rule.json);
                if (forced.notes.length > 0) policyNotesByPath[item.path] = forced.notes;
                plannedWrites.push({
                  path: item.path,
                  buf: forced.ok ? Buffer.from(forced.mergedText, 'utf8') : item.remoteBuf,
                  existedLocally: true,
                  merged: false,
                  remoteSha: item.remoteSha,
                });
                continue;
              }
              skippedConflicts.push(item.path);
              continue;
            }

            const jsonRes = applyJsonPreserveKeysOnPull(null, localText, remoteText, rule.json);
            if (jsonRes.notes.length > 0) policyNotesByPath[item.path] = jsonRes.notes;
            plannedWrites.push({
              path: item.path,
              buf: jsonRes.ok ? Buffer.from(jsonRes.mergedText, 'utf8') : item.remoteBuf,
              existedLocally: true,
              merged: false,
              remoteSha: item.remoteSha,
            });
            continue;
          }

          if (isDivergent3Way) {
            const bothAdded = !item.baseSha;
            const binaryOrLarge =
              !item.baseBuf ||
              localBuf.length > maxMergeBytes ||
              item.remoteBuf.length > maxMergeBytes ||
              isProbablyBinaryBuffer(localBuf) ||
              isProbablyBinaryBuffer(item.remoteBuf) ||
              isProbablyBinaryBuffer(item.baseBuf);

            if (!bothAdded && !binaryOrLarge && item.baseBuf) {
              const mergeRes = mergeThreeWayText(
                item.baseBuf.toString('utf8'),
                localBuf.toString('utf8'),
                item.remoteBuf.toString('utf8'),
              );
              if (mergeRes.ok) {
                plannedWrites.push({
                  path: item.path,
                  buf: Buffer.from(mergeRes.mergedText, 'utf8'),
                  existedLocally: true,
                  merged: true,
                  remoteSha: item.remoteSha,
                });
                continue;
              }
            }

            // Conflict: honor explicit resolution, default to skipping
            if (resolution === 'accept-remote') {
              plannedWrites.push({
                path: item.path,
                buf: item.remoteBuf,
                existedLocally: true,
                merged: false,
                remoteSha: item.remoteSha,
              });
            } else {
              skippedConflicts.push(item.path);
            }
            continue;
          }

          plannedWrites.push({
            path: item.path,
            buf: item.remoteBuf,
            existedLocally: true,
            merged: false,
            remoteSha: item.remoteSha,
          });
        }

        // Check modify-delete conflicts for deletes in 3-way mode
        for (const relPath of toDelete) {
          if (anchorInfo.diffMode === '3-way') {
            const local = localScan.files.get(relPath);
            const base = anchorInfo.baseBlobs?.get(relPath);
            const localModified = Boolean(local && base && local.sha1 !== base.sha);
            if (localModified && resolutions[relPath] !== 'accept-remote') {
              skippedConflicts.push(relPath);
              continue;
            }
          }
          plannedDeletes.push(relPath);
        }

        if (plannedWrites.length === 0 && plannedDeletes.length === 0) {
          return {
            ok: true,
            branch: targetBranch,
            commitSha: headInfo.commit.sha,
            shortCommitSha: headInfo.commit.shortSha,
            counts: {
              created: 0,
              updated: 0,
              deleted: 0,
              merged: 0,
              skipped: skippedConflicts.length,
            },
            appliedPaths: [],
            mergedPaths: [],
            skippedConflicts: skippedConflicts.sort((a, b) => a.localeCompare(b)),
            backupId: null,
            requiresInstall: false,
            requiresRestart: false,
            hasFirebaseRulesChanges: false,
          };
        }

        const realRoot = await fs.realpath(rootDir);

        // Pre-validate every target BEFORE creating backup or modifying disk
        for (const file of plannedWrites) {
          await assertTargetPreWriteSafe(rootDir, realRoot, file.path);
        }
        for (const relPath of plannedDeletes) {
          await assertConfinedDeleteTarget(rootDir, realRoot, relPath);
        }

        const anchorBeforeRaw = await readRawAnchorFile(rootDir, anchorFileName);
        const backupMeta = await createBackupSnapshot({
          rootDir,
          actorEmail: options.actorEmail,
          branch: targetBranch,
          targetCommitSha: headInfo.commit.sha,
          reason: 'pull',
          anchorCommitBefore: anchorInfo.anchor?.commitHash ?? null,
          anchorBeforeRaw,
          entries: [
            ...plannedWrites.map((w) => ({
              path: w.path,
              intent: (w.existedLocally ? 'overwrite' : 'create') as 'overwrite' | 'create',
            })),
            ...plannedDeletes.map((p) => ({ path: p, intent: 'delete' as const })),
          ],
          backupDirName,
        });

        const counts: SyncPullCounts = {
          created: 0,
          updated: 0,
          deleted: 0,
          merged: 0,
          skipped: skippedConflicts.length,
        };
        const appliedPaths: string[] = [];
        const mergedPaths: string[] = [];
        const expectedShaByPath: Record<string, string | null> = {};

        try {
          for (const file of plannedWrites) {
            const absTarget = await assertConfinedFileTarget(rootDir, realRoot, file.path);
            await writeFileAtomic(absTarget, file.buf);
            expectedShaByPath[file.path] = computeGitBlobSha1(file.buf);
            if (!file.existedLocally) counts.created += 1;
            else if (file.merged) {
              counts.merged = (counts.merged ?? 0) + 1;
              mergedPaths.push(file.path);
            } else {
              counts.updated += 1;
            }
            appliedPaths.push(file.path);
          }

          for (const relPath of plannedDeletes) {
            const absTarget = await assertConfinedDeleteTarget(rootDir, realRoot, relPath);
            await fs.unlink(absTarget);
            expectedShaByPath[relPath] = null;
            counts.deleted += 1;
            appliedPaths.push(relPath);
          }
        } catch (writeErr) {
          await restoreBackupSnapshot(rootDir, backupMeta.id, {
            createSafetyBackup: false,
            backupDirName,
            anchorFileName,
          }).catch(() => undefined);
          throw writeErr;
        }

        const integrityCheck = await verifyPulledFilesIntegrity(rootDir, expectedShaByPath);
        const revertedSet = new Set(integrityCheck.revertedPaths);

        await pruneBackups(rootDir, maxBackups, backupDirName);

        // Update decoupled local anchor (.github-sync-anchor.json) cleanly after pull
        const shouldTrackAnchor =
          anchorFileName === DEFAULT_ANCHOR_FILE_NAME ||
          anchorInfo.anchor !== null ||
          remoteHasVersionAnchor ||
          input.initializeAnchor === true;

        let anchorState: PullAnchorState = 'unchanged';
        if (shouldTrackAnchor && input.initializeAnchor !== false) {
          const appliedMap = new Map<string, string | null>();
          for (const w of plannedWrites) {
            if (!revertedSet.has(w.path)) appliedMap.set(w.path, w.remoteSha);
          }
          for (const d of plannedDeletes) {
            if (!revertedSet.has(d)) appliedMap.set(d, null);
          }

          let hasRemainingRemoteChanges = skippedConflicts.length > 0 || revertedSet.size > 0;
          if (!hasRemainingRemoteChanges) {
            for (const [remotePath, remoteBlob] of allRemoteBlobs.entries()) {
              if (isPullProtectedRepoPath(remotePath, projectConfig)) continue;
              if (appliedMap.has(remotePath)) continue;
              const local = localScan.files.get(remotePath);
              const base = anchorInfo.baseBlobs?.get(remotePath);
              if (local && local.sha1 === remoteBlob.sha) continue;
              if (anchorInfo.diffMode === '3-way' && base && base.sha === remoteBlob.sha) {
                continue; // local-only modification
              }
              hasRemainingRemoteChanges = true;
              break;
            }
            if (!hasRemainingRemoteChanges && anchorInfo.diffMode === '3-way' && anchorInfo.baseBlobs) {
              for (const [basePath, baseBlob] of anchorInfo.baseBlobs.entries()) {
                if (isPullProtectedRepoPath(basePath, projectConfig)) continue;
                if (appliedMap.has(basePath)) continue;
                if (allRemoteBlobs.has(basePath)) continue;
                const local = localScan.files.get(basePath);
                if (local && local.sha1 === baseBlob.sha) {
                  hasRemainingRemoteChanges = true;
                  break;
                }
              }
            }
          }

          if (
            hasRemainingRemoteChanges &&
            anchorInfo.anchor &&
            anchorInfo.anchor.branch === targetBranch &&
            anchorInfo.anchor.commitHash !== headInfo.commit.sha
          ) {
            const nextOverrides: Record<string, string | null> = {
              ...(anchorInfo.anchor.fileBaseShas ?? {}),
            };
            for (const [p, sha] of appliedMap.entries()) {
              nextOverrides[p] = sha;
            }
            const nextOverrideCount = Object.keys(nextOverrides).length;
            await writeLocalVersionAnchor(
              rootDir,
              {
                ...anchorInfo.anchor,
                syncedAtIso: new Date().toISOString(),
                syncSource: `github_pull:${options.actorEmail}`,
                ...(nextOverrideCount > 0
                  ? {
                      fileBaseShas: nextOverrides,
                      partialPullTargetSha: headInfo.commit.sha,
                      partialPullFileCount: nextOverrideCount,
                    }
                  : {}),
              },
              anchorFileName,
            );
            anchorState = 'partial';
          } else if (!hasRemainingRemoteChanges || input.initializeAnchor === true) {
            await writeLocalVersionAnchor(
              rootDir,
              buildAnchorFromCommit({
                repository: config.repoFullName,
                branch: targetBranch,
                commit: headInfo.commit,
                treeSha: headInfo.treeSha,
                syncSource: `github_pull:${options.actorEmail}`,
              }),
              anchorFileName,
            );
            anchorState = 'full';
          }
        }

        appliedPaths.sort((a, b) => a.localeCompare(b));
        mergedPaths.sort((a, b) => a.localeCompare(b));
        skippedConflicts.sort((a, b) => a.localeCompare(b));

        const requiresInstall = appliedPaths.some((p) =>
          DEPENDENCY_MANIFEST_FILES.has(p.toLowerCase()),
        );
        const requiresRestart = appliedPaths.some((p) => needsServerRestartForPath(p));
        const hasFirebaseRulesChanges = appliedPaths.some((p) =>
          FIREBASE_RULES_PATHS.has(p.toLowerCase()),
        );

        return {
          ok: true,
          branch: targetBranch,
          commitSha: headInfo.commit.sha,
          shortCommitSha: headInfo.commit.shortSha,
          counts,
          appliedPaths,
          mergedPaths,
          skippedConflicts,
          ...(Object.keys(policyNotesByPath).length > 0 ? { policyNotesByPath } : {}),
          backupId: backupMeta.id,
          requiresInstall,
          requiresRestart,
          hasFirebaseRulesChanges,
          anchorState,
          integrityCheck,
        };
      });
    },

    async adoptAnchor(input, options): Promise<AdoptAnchorResponse> {
      const rootDir = path.resolve(options.rootDir ?? process.cwd());
      const fetchImpl = options.fetchImpl ?? fetch;
      const config = getGitHubSyncRuntimeConfig(options.env);

      if (config.configError) throw new SyncHttpError(400, config.configError);
      if (config.environment === 'production') {
        throw new SyncHttpError(
          403,
          'Adotar âncora local é permitido apenas em ambiente de desenvolvimento.',
        );
      }
      if (input.confirmAdopt !== true) {
        throw new SyncHttpError(
          400,
          'Confirmação explícita obrigatória para adotar o commit remoto como âncora 3-way.',
        );
      }
      const targetBranch =
        (input.branch ?? config.baseBranch).trim() || config.baseBranch;
      if (!isValidGitBranchName(targetBranch)) {
        throw new SyncHttpError(400, `Nome de branch inválido: "${targetBranch}".`);
      }

      return withWorkspaceLock(rootDir, async () => {
        const headInfo = await fetchBranchHead(config, fetchImpl, targetBranch);
        if (
          input.expectedRemoteCommitSha &&
          input.expectedRemoteCommitSha.toLowerCase() !==
            headInfo.commit.sha.toLowerCase()
        ) {
          throw new SyncHttpError(
            409,
            'A branch remota mudou desde a última consulta. Atualize o status antes de adotar a âncora.',
          );
        }
        const anchor = buildAnchorFromCommit({
          repository: config.repoFullName,
          branch: targetBranch,
          commit: headInfo.commit,
          treeSha: headInfo.treeSha,
          syncSource: `github_anchor_adopt:${options.actorEmail}`,
        });
        await writeLocalVersionAnchor(rootDir, anchor, anchorFileName);
        return { ok: true, anchor };
      });
    },

    async listBackups(options = {}): Promise<BackupsListResponse> {
      const rootDir = options.rootDir ?? process.cwd();
      const backups = await listBackupSnapshots(rootDir, backupDirName);
      return { ok: true, backups };
    },

    async rollback(input, options): Promise<RollbackResponse> {
      const rootDir = path.resolve(options.rootDir ?? process.cwd());
      const config = getGitHubSyncRuntimeConfig(options.env);
      if (config.environment === 'production') {
        throw new SyncHttpError(
          403,
          'Restaurar backups é permitido apenas em ambiente de desenvolvimento.',
        );
      }
      if (input.confirmRollback !== true) {
        throw new SyncHttpError(
          400,
          'Confirmação explícita obrigatória para restaurar um backup.',
        );
      }
      return withWorkspaceLock(rootDir, () =>
        restoreBackupSnapshot(rootDir, input.snapshotId, {
          actorEmail: options.actorEmail,
          createSafetyBackup: true,
          backupDirName,
          anchorFileName,
          maxBackups,
        }),
      );
    },

    async listLocks(options = {}) {
      const fetchImpl = options.fetchImpl ?? fetch;
      const config = getGitHubSyncRuntimeConfig(options.env);
      if (config.configError) {
        return {
          ok: true as const,
          status: 'unavailable' as const,
          locks: [],
          warning: config.configError,
        };
      }
      const info = await safeReadLocks(config, projectConfig, fetchImpl, options.lockStore);
      return {
        ok: true as const,
        status: info.status,
        locks: info.locks,
        warning: info.warning ?? null,
      };
    },

    async acquireLocks(input, options) {
      const rootDir = options.rootDir ?? process.cwd();
      const fetchImpl = options.fetchImpl ?? fetch;
      const config = getGitHubSyncRuntimeConfig(options.env);
      if (config.configError) throw new SyncHttpError(400, config.configError);
      const store = resolveLockStore(config, projectConfig, fetchImpl, options.lockStore);
      if (!store) {
        throw new SyncHttpError(
          400,
          'GITHUB_TOKEN não configurado no servidor para gerenciar reservas.',
        );
      }
      const paths = validateLockPaths(input.paths, rootDir);
      const ttlMinutes = clampLockTtlMinutes(
        input.ttlMinutes,
        projectConfig.defaultLockTtlMinutes ?? DEFAULT_LOCK_TTL_MINUTES,
      );
      const res = await store.acquireLocks({
        paths,
        owner: options.actorEmail,
        reason: input.reason,
        ttlMinutes,
      });
      return {
        ok: true as const,
        acquired: res.acquired,
        conflicts: res.conflicts,
        locks: res.allLocks,
      };
    },

    async releaseLocks(input, options) {
      const rootDir = options.rootDir ?? process.cwd();
      const fetchImpl = options.fetchImpl ?? fetch;
      const config = getGitHubSyncRuntimeConfig(options.env);
      if (config.configError) throw new SyncHttpError(400, config.configError);
      const store = resolveLockStore(config, projectConfig, fetchImpl, options.lockStore);
      if (!store) {
        throw new SyncHttpError(
          400,
          'GITHUB_TOKEN não configurado no servidor para gerenciar reservas.',
        );
      }
      const paths = validateLockPaths(input.paths, rootDir);
      const res = await store.releaseLocks({
        paths,
        actor: options.actorEmail,
        force: Boolean(input.force),
      });
      return {
        ok: true as const,
        released: res.released,
        denied: res.denied,
        locks: res.allLocks,
      };
    },

    async renewLocks(input, options) {
      const rootDir = options.rootDir ?? process.cwd();
      const fetchImpl = options.fetchImpl ?? fetch;
      const config = getGitHubSyncRuntimeConfig(options.env);
      if (config.configError) throw new SyncHttpError(400, config.configError);
      const store = resolveLockStore(config, projectConfig, fetchImpl, options.lockStore);
      if (!store) {
        throw new SyncHttpError(
          400,
          'GITHUB_TOKEN não configurado no servidor para gerenciar reservas.',
        );
      }
      const paths = validateLockPaths(input.paths, rootDir);
      const ttlMinutes = clampLockTtlMinutes(
        input.ttlMinutes,
        projectConfig.defaultLockTtlMinutes ?? DEFAULT_LOCK_TTL_MINUTES,
      );
      const res = await store.renewLocks({
        paths,
        owner: options.actorEmail,
        ttlMinutes,
      });
      return {
        ok: true as const,
        renewed: res.renewed,
        locks: res.allLocks,
      };
    },

    async runValidations(input, options = {}): Promise<RunValidationResponse> {
      const rootDir = options.rootDir ?? process.cwd();
      const env = options.env ?? process.env;
      const scan = await scanLocalWorkspace(rootDir, projectConfig);
      const workspaceFingerprint = computeWorkspaceFingerprint(scan.files);
      const results = await runValidationChecks({
        rootDir,
        env,
        config: projectConfig,
        checkIds: input.checkIds,
        workspaceFingerprint,
      });
      return {
        ok: true,
        workspaceFingerprint,
        results,
      };
    },

    async startValidations(input, options = {}): Promise<ValidationRunResponse> {
      const rootDir = options.rootDir ?? process.cwd();
      const env = options.env ?? process.env;
      const run = startValidationRun({
        rootDir,
        env,
        config: projectConfig,
        checkIds: input.checkIds,
        computeFingerprint: async () => {
          const scan = await scanLocalWorkspace(rootDir, projectConfig);
          return computeWorkspaceFingerprint(scan.files);
        },
      });
      return { ok: true, run };
    },

    async getValidationStatus(options = {}): Promise<ValidationRunResponse> {
      const rootDir = options.rootDir ?? process.cwd();
      const env = options.env ?? process.env;
      const run = getValidationRunStatus({ rootDir, env });
      return { ok: true, run };
    },

    async cancelValidations(options = {}): Promise<ValidationRunResponse> {
      const rootDir = options.rootDir ?? process.cwd();
      const env = options.env ?? process.env;
      const run = await cancelValidationRun({ rootDir, env });
      return { ok: true, run };
    },
  };
}

const defaultEngine = createSyncEngine();

export const getGitHubSyncStatus = defaultEngine.getStatus.bind(defaultEngine);
export const computeGitHubSyncDiff = defaultEngine.computeDiff.bind(defaultEngine);
export const computeGitHubSyncFileDiff = defaultEngine.computeFileDiff.bind(defaultEngine);
export const publishGitHubSyncChanges = defaultEngine.publish.bind(defaultEngine);
export const pullGitHubSyncChanges = defaultEngine.pull.bind(defaultEngine);
export const adoptGitHubSyncAnchor = defaultEngine.adoptAnchor.bind(defaultEngine);
