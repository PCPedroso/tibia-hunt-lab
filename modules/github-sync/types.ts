export type SyncMode = 'pr' | 'direct';
export type SyncDirection = 'push' | 'pull';
export type DiffFileStatus = 'added' | 'modified' | 'deleted';

export type ThreeWayRelation =
  | 'local-only'
  | 'remote-only'
  | 'auto-mergeable'
  | 'conflict'
  | 'converged'
  | 'unknown-2way';

export type SideOperation = 'added' | 'modified' | 'deleted' | 'unchanged';

export type ConflictReason =
  | 'overlapping-lines'
  | 'modify-delete'
  | 'both-added'
  | 'binary'
  | 'too-large'
  | 'invalid-json'
  | 'no-base-content';

export type ConflictResolution = 'keep-local' | 'accept-remote' | 'skip-for-pr';

export type FilePolicyAction =
  | 'ignore'
  | 'protect-pull'
  | 'manual-review'
  | 'json-preserve-keys';

export interface JsonPreserveKeysRule {
  /** Dot-separated paths preserved from local JSON when pulling (e.g. "scripts.dev"). */
  preserveKeysOnPull?: string[];
  /** Nested object keys removed/blocked when pulling (e.g. { devDependencies: ["firebase-tools"] }). */
  blockObjectKeysOnPull?: Record<string, string[]>;
  /** Dot-separated paths that trigger a warning / opt-in review when pushing. */
  warnOnPushKeys?: string[];
  /** JSON indentation spaces when serializing merged output (default: 2). */
  indent?: number;
}

export interface FilePolicyRule {
  id: string;
  /** Exact repo-relative path, prefix glob ("dir/**"), extension glob ("*.lock"), or basename glob. */
  match: string | string[];
  action: FilePolicyAction;
  label?: string;
  reason?: string;
  json?: JsonPreserveKeysRule;
}

export interface AppliedFilePolicy {
  id: string;
  action: FilePolicyAction;
  label: string;
  reason?: string;
  preservedNotes?: string[];
  /** True when local vs. remote JSON differs exclusively in preserved/blocked environment keys. */
  envOnlyDiff?: boolean;
}

export interface AutoMergeSummary {
  localHunks: number;
  remoteHunks: number;
  conflictCount: number;
}

export interface PrFileOverlap {
  number: number;
  title: string;
  authorLogin: string;
  headRef: string;
  htmlUrl: string;
  status: string;
}

export interface FileLockEntry {
  path: string;
  owner: string;
  reason?: string;
  createdAtIso: string;
  expiresAtIso: string;
}

export interface LockStore {
  listLocks(): Promise<FileLockEntry[]>;
  acquireLocks(input: {
    paths: string[];
    owner: string;
    reason?: string;
    ttlMinutes: number;
  }): Promise<{ acquired: FileLockEntry[]; conflicts: FileLockEntry[]; allLocks: FileLockEntry[] }>;
  releaseLocks(input: {
    paths: string[];
    actor: string;
    force?: boolean;
  }): Promise<{ released: string[]; denied: FileLockEntry[]; allLocks: FileLockEntry[] }>;
  renewLocks(input: {
    paths: string[];
    owner: string;
    ttlMinutes: number;
  }): Promise<{ renewed: FileLockEntry[]; allLocks: FileLockEntry[] }>;
}

export interface RemoteFileAuthor {
  /** Short display handle without leading @ (e.g. "pclpedroso" from "pclpedroso@gmail.com"). */
  handle: string;
  commitSha?: string;
  shortSha?: string;
  dateIso?: string;
  message?: string;
  htmlUrl?: string;
}

export interface RecommendedConflictResolution {
  resolution: ConflictResolution;
  reason: string;
  confidence: 'high' | 'medium' | 'low';
}

export interface DiffEntry {
  path: string;
  status: DiffFileStatus;
  sizeBytes: number;
  localSha1?: string;
  remoteSha1?: string;
  baseSha1?: string;
  relation?: ThreeWayRelation;
  localOp?: SideOperation;
  remoteOp?: SideOperation;
  isBinary?: boolean;
  eolOnlyDiff?: boolean;
  autoMergeSummary?: AutoMergeSummary;
  conflictReason?: ConflictReason;
  policy?: AppliedFilePolicy;
  prOverlaps?: PrFileOverlap[];
  lock?: FileLockEntry;
  remoteAuthor?: RemoteFileAuthor;
  recommendedResolution?: RecommendedConflictResolution;
  regressionWarning?: string;
}

export interface CommitSummary {
  sha: string;
  shortSha: string;
  message: string;
  authorName: string;
  dateIso: string;
  htmlUrl: string;
}

export interface OpenPrSummary {
  number: number;
  title: string;
  state: string;
  headRef: string;
  baseRef: string;
  htmlUrl: string;
  authorLogin: string;
  createdAtIso: string;
  headSha?: string;
}

export interface LocalVersionAnchor {
  repository: string;
  branch: string;
  commitHash: string;
  shortHash: string;
  treeSha?: string;
  commitDateIso: string;
  commitMessage: string;
  syncedAtIso: string;
  syncSource: string;
  /** Per-file base SHA-1 overrides created after partial pulls or merges (null = absent at base). */
  fileBaseShas?: Record<string, string | null>;
  /** Target remote commit SHA of the most recent partial pull that created fileBaseShas overrides. */
  partialPullTargetSha?: string;
  /** Number of files currently tracked as individual partial-pull overrides. */
  partialPullFileCount?: number;
  lastPr?: {
    number: number;
    branchName: string;
    url: string;
    createdAtIso: string;
  };
}

export type ConventionalCommitType = 'feat' | 'fix' | 'docs' | 'test' | 'chore';

export interface SyncSuggestion {
  commitMessage: string;
  prTitle: string;
  prDescription: string;
  branchName: string;
  commitType: ConventionalCommitType;
  detectedScopes: string[];
  impactedAreas: string[];
  fromChangelog: boolean;
  hasFirebaseChanges: boolean;
}

export interface ValidationCheckConfig {
  id: string;
  label: string;
  description?: string;
  command: string;
  args: string[];
  timeoutMs?: number;
  optional?: boolean;
  /** Optional static server-side env overrides for this check (null removes an inherited key). */
  env?: Record<string, string | null>;
  /** Optional V8 heap cap (MiB) merged into NODE_OPTIONS without dropping host flags. */
  maxOldSpaceSizeMb?: number;
}

export interface ValidationCheckPublicInfo {
  id: string;
  label: string;
  description?: string;
  optional: boolean;
}

export interface ValidationCheckResult {
  id: string;
  label: string;
  status: 'passed' | 'failed' | 'timeout' | 'error' | 'cancelled';
  exitCode: number | null;
  durationMs: number;
  output: string;
  truncated: boolean;
  ranAtIso: string;
  workspaceFingerprint: string;
}

export type ValidationRunStatus = 'running' | 'completed' | 'cancelled' | 'error';

export interface ValidationRunSnapshot {
  runId: string;
  status: ValidationRunStatus;
  startedAtIso: string;
  finishedAtIso: string | null;
  workspaceFingerprint: string | null;
  checkIds: string[];
  currentCheckId: string | null;
  results: ValidationCheckResult[];
  error?: string | null;
}

export interface BackupSnapshotMeta {
  id: string;
  createdAtIso: string;
  actorEmail: string;
  branch: string;
  targetCommitSha: string;
  shortCommitSha: string;
  reason: 'pull' | 'rollback';
  counts: {
    overwritten: number;
    created: number;
    deleted: number;
  };
  totalBytes: number;
  anchorCommitBefore: string | null;
}

export interface ThreeWayCounts {
  localOnly: number;
  remoteOnly: number;
  autoMergeable: number;
  conflict: number;
  unknown2Way: number;
  policySpecial: number;
}

export type AnchorSource = 'file' | 'legacy' | 'none';

export interface SyncStatusResponse {
  ok: boolean;
  environment: 'development' | 'production';
  availableInThisEnv: boolean;
  directPushAllowed: boolean;
  repoFullName: string;
  baseBranch: string;
  tokenConfigured: boolean;
  connectionOk: boolean;
  connectionError: string | null;
  remoteHead: CommitSummary | null;
  localVersion: LocalVersionAnchor | null;
  anchorSource?: AnchorSource;
  openPullRequests: OpenPrSummary[];
  ignoredRulesSummary: string[];
  configError: string | null;
  validationChecks?: ValidationCheckPublicInfo[];
  requireValidationBeforePublish?: boolean;
  backupsCount?: number;
  activeLocksCount?: number;
  locksStatus?: 'ok' | 'unavailable' | 'no-token';
  lastPrStatus?: LastPrStatusSummary | null;
}

export interface LastPrStatusSummary {
  number: number;
  branchName: string;
  url: string;
  state: 'open' | 'merged' | 'closed';
  mergedAtIso?: string | null;
  mergeCommitSha?: string | null;
}

export interface SyncDiffResponse {
  ok: boolean;
  repoFullName: string;
  baseBranch: string;
  baseCommit: CommitSummary;
  added: DiffEntry[];
  modified: DiffEntry[];
  deleted: DiffEntry[];
  unchangedCount: number;
  skippedOversized: Array<{ path: string; sizeBytes: number }>;
  openPullRequests: OpenPrSummary[];
  ignoredRules: string[];
  suggestion: SyncSuggestion;
  diffMode?: '3-way' | '2-way';
  anchorCommitSha?: string | null;
  anchorSource?: AnchorSource;
  anchorWarning?: string | null;
  entries?: DiffEntry[];
  counts3Way?: ThreeWayCounts;
  convergedCount?: number;
  prOverlapStatus?: 'ok' | 'partial' | 'unavailable';
  locks?: FileLockEntry[];
  locksStatus?: 'ok' | 'unavailable' | 'no-token';
  workspaceFingerprint?: string;
  mixedBaseWarning?: string | null;
}

export interface UnifiedDiffLine {
  type: 'context' | 'add' | 'remove';
  oldLine: number | null;
  newLine: number | null;
  content: string;
}

export interface UnifiedDiffHunk {
  oldStart: number;
  oldCount: number;
  newStart: number;
  newCount: number;
  lines: UnifiedDiffLine[];
}

export interface UnifiedDiffResult {
  hunks: UnifiedDiffHunk[];
  additions: number;
  deletions: number;
  truncated: boolean;
}

export type FileDiffViewKey =
  | 'remote-vs-local'
  | 'base-vs-local'
  | 'base-vs-remote'
  | 'merged-vs-local'
  | 'merged-vs-remote';

export interface FileDiffResponse {
  ok: true;
  path: string;
  branch: string;
  isBinary: boolean;
  tooLarge: boolean;
  sizeBytes: number;
  eolOnlyDiff?: boolean;
  relation: ThreeWayRelation;
  conflictReason?: ConflictReason;
  hasBase: boolean;
  hasLocal: boolean;
  hasRemote: boolean;
  policyNotes: string[];
  mergeConflicts: number;
  views: Record<FileDiffViewKey, UnifiedDiffResult | null>;
}

export interface SyncPublishRequest {
  mode: SyncMode;
  commitMessage: string;
  prTitle?: string;
  prDescription?: string;
  branchName?: string;
  baseBranch?: string;
  selectedPaths: string[];
  expectedBaseCommitSha?: string;
  confirmDirectPush?: boolean;
  anchorStrategy?: 'base' | 'head';
  ignoreForeignLocks?: boolean;
  releaseOwnLocks?: boolean;
  validationFingerprint?: string;
  skipValidationOverride?: boolean;
}

export interface SyncPublishCounts {
  added: number;
  modified: number;
  deleted: number;
}

export type SyncPublishResponse =
  | {
      ok: true;
      mode: 'pr';
      prNumber: number;
      prUrl: string;
      branchName: string;
      baseBranch?: string;
      commitSha: string;
      shortCommitSha: string;
      counts: SyncPublishCounts;
      anchoredOnBase?: boolean;
      anchorCommitSha?: string | null;
      releasedLocks?: string[];
    }
  | {
      ok: true;
      mode: 'direct';
      branchName: string;
      commitSha: string;
      shortCommitSha: string;
      commitUrl: string;
      counts: SyncPublishCounts;
      releasedLocks?: string[];
    };

export interface SyncPullRequest {
  branch?: string;
  selectedPaths: string[];
  expectedRemoteCommitSha: string;
  confirmPull: boolean;
  conflictResolutions?: Record<string, ConflictResolution>;
  initializeAnchor?: boolean;
}

export interface SyncPullCounts {
  created: number;
  updated: number;
  deleted: number;
  merged?: number;
  skipped?: number;
}

export type PullAnchorState = 'full' | 'partial' | 'unchanged';

export interface PostPullIntegrityResult {
  checkedAtIso: string;
  expectedCount: number;
  verifiedCount: number;
  revertedPaths: string[];
  /** Git blob SHA-1 expected on disk immediately after pull (null = deleted). */
  expectedShaByPath: Record<string, string | null>;
}

export interface SyncPullResponse {
  ok: true;
  branch: string;
  commitSha: string;
  shortCommitSha: string;
  counts: SyncPullCounts;
  appliedPaths: string[];
  mergedPaths?: string[];
  skippedConflicts?: string[];
  policyNotesByPath?: Record<string, string[]>;
  backupId?: string | null;
  requiresInstall: boolean;
  requiresRestart: boolean;
  hasFirebaseRulesChanges: boolean;
  anchorState?: PullAnchorState;
  integrityCheck?: PostPullIntegrityResult;
}

export interface AdoptAnchorRequest {
  branch?: string;
  expectedRemoteCommitSha?: string;
  confirmAdopt: boolean;
}

export interface AdoptAnchorResponse {
  ok: true;
  anchor: LocalVersionAnchor;
}

export interface BackupsListResponse {
  ok: true;
  backups: BackupSnapshotMeta[];
}

export interface RollbackRequest {
  snapshotId: string;
  confirmRollback: boolean;
}

export interface RollbackResponse {
  ok: true;
  restoredSnapshotId: string;
  safetyBackupId: string | null;
  restoredFilesCount: number;
  removedFilesCount: number;
  restoredAnchorCommit: string | null;
}

export interface LocksListResponse {
  ok: true;
  status: 'ok' | 'unavailable' | 'no-token';
  locks: FileLockEntry[];
  warning?: string | null;
}

export interface AcquireLocksRequest {
  paths: string[];
  reason?: string;
  ttlMinutes?: number;
}

export interface ReleaseLocksRequest {
  paths: string[];
  force?: boolean;
}

export interface RenewLocksRequest {
  paths: string[];
  ttlMinutes?: number;
}

export interface RunValidationRequest {
  checkIds: string[];
}

export interface RunValidationResponse {
  ok: true;
  workspaceFingerprint: string;
  results: ValidationCheckResult[];
}

export interface ValidationRunResponse {
  ok: true;
  run: ValidationRunSnapshot | null;
}

export interface SyncActor {
  id?: string;
  email: string;
  name?: string;
  isRoot?: boolean;
}

export interface ScopeRule {
  scope: string;
  label: string;
  match: string[];
}

export interface SyncProjectConfig {
  appName?: string;
  policies?: FilePolicyRule[];
  validationChecks?: ValidationCheckConfig[];
  requireValidationBeforePublish?: boolean;
  maxFilesPerOperation?: number;
  maxFileBytes?: number;
  maxMergeBytes?: number;
  maxBackups?: number;
  lockRef?: string;
  defaultLockTtlMinutes?: number;
  maxPrOverlapScan?: number;
  prOverlapCacheTtlMs?: number;
  anchorFileName?: string;
  backupDirName?: string;
  scopeRules?: ScopeRule[];
  customChecklist?: Array<{ match: string[]; item: string }>;
}

export interface SyncRuntimeConfig {
  environment: 'development' | 'production';
  availableInThisEnv: boolean;
  directPushAllowed: boolean;
  repoFullName: string;
  owner: string;
  repo: string;
  baseBranch: string;
  token: string;
  tokenConfigured: boolean;
  configError: string | null;
}

export class SyncHttpError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly details?: unknown;

  constructor(status: number, message: string, code?: string, details?: unknown) {
    super(message);
    this.name = 'SyncHttpError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export class SyncAuthError extends SyncHttpError {
  constructor(status: 401 | 403, message: string) {
    super(status, message, status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN');
    this.name = 'SyncAuthError';
  }
}

// Legacy aliases kept for seamless drop-in compatibility with existing callers
export type GitHubSyncMode = SyncMode;
export type GitHubSyncDirection = SyncDirection;
export type GitHubDiffFileStatus = DiffFileStatus;
export type GitHubDiffEntry = DiffEntry;
export type GitHubCommitSummary = CommitSummary;
export type GitHubOpenPrSummary = OpenPrSummary;
export type GitHubSuggestion = SyncSuggestion;
export type GitHubSyncStatusResponse = SyncStatusResponse;
export type GitHubSyncDiffResponse = SyncDiffResponse;
export type GitHubPublishRequest = SyncPublishRequest;
export type GitHubPublishCounts = SyncPublishCounts;
export type GitHubPublishResponse = SyncPublishResponse;
export type GitHubPullRequest = SyncPullRequest;
export type GitHubPullCounts = SyncPullCounts;
export type GitHubPullResponse = SyncPullResponse;
export type GitHubSyncRuntimeConfig = SyncRuntimeConfig;
export { SyncHttpError as GitHubSyncHttpError };
