export type GitHubSyncMode = 'pr' | 'direct';

export type GitHubSyncDirection = 'push' | 'pull';

export type GitHubDiffFileStatus = 'added' | 'modified' | 'deleted';

export interface GitHubDiffEntry {
  path: string;
  status: GitHubDiffFileStatus;
  sizeBytes: number;
  localSha1?: string;
  remoteSha1?: string;
}

export interface GitHubCommitSummary {
  sha: string;
  shortSha: string;
  message: string;
  authorName: string;
  dateIso: string;
  htmlUrl: string;
}

export interface GitHubOpenPrSummary {
  number: number;
  title: string;
  state: string;
  headRef: string;
  baseRef: string;
  htmlUrl: string;
  authorLogin: string;
  createdAtIso: string;
}

export interface LocalVersionAnchor {
  repository: string;
  branch: string;
  commitHash: string;
  shortHash: string;
  commitDateIso: string;
  commitMessage: string;
  syncedAtIso: string;
  syncSource: string;
}

export type ConventionalCommitType = 'feat' | 'fix' | 'docs' | 'test' | 'chore';

export interface GitHubSuggestion {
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

export interface GitHubSyncStatusResponse {
  ok: boolean;
  environment: 'development' | 'production';
  availableInThisEnv: boolean;
  directPushAllowed: boolean;
  repoFullName: string;
  baseBranch: string;
  tokenConfigured: boolean;
  connectionOk: boolean;
  connectionError: string | null;
  remoteHead: GitHubCommitSummary | null;
  localVersion: LocalVersionAnchor | null;
  openPullRequests: GitHubOpenPrSummary[];
  ignoredRulesSummary: string[];
  configError: string | null;
}

export interface GitHubSyncDiffResponse {
  ok: boolean;
  repoFullName: string;
  baseBranch: string;
  baseCommit: GitHubCommitSummary;
  added: GitHubDiffEntry[];
  modified: GitHubDiffEntry[];
  deleted: GitHubDiffEntry[];
  unchangedCount: number;
  skippedOversized: Array<{ path: string; sizeBytes: number }>;
  openPullRequests: GitHubOpenPrSummary[];
  ignoredRules: string[];
  suggestion: GitHubSuggestion;
}

export interface GitHubPublishRequest {
  mode: GitHubSyncMode;
  commitMessage: string;
  prTitle?: string;
  prDescription?: string;
  branchName?: string;
  selectedPaths: string[];
  expectedBaseCommitSha?: string;
  confirmDirectPush?: boolean;
}

export interface GitHubPublishCounts {
  added: number;
  modified: number;
  deleted: number;
}

export type GitHubPublishResponse =
  | {
      ok: true;
      mode: 'pr';
      prNumber: number;
      prUrl: string;
      branchName: string;
      commitSha: string;
      shortCommitSha: string;
      counts: GitHubPublishCounts;
    }
  | {
      ok: true;
      mode: 'direct';
      branchName: string;
      commitSha: string;
      shortCommitSha: string;
      commitUrl: string;
      counts: GitHubPublishCounts;
    };

export interface GitHubPullRequest {
  branch?: string;
  selectedPaths: string[];
  expectedRemoteCommitSha: string;
  confirmPull: boolean;
}

export interface GitHubPullCounts {
  created: number;
  updated: number;
  deleted: number;
}

export interface GitHubPullResponse {
  ok: true;
  branch: string;
  commitSha: string;
  shortCommitSha: string;
  counts: GitHubPullCounts;
  appliedPaths: string[];
  requiresInstall: boolean;
  requiresRestart: boolean;
  hasFirebaseRulesChanges: boolean;
}
