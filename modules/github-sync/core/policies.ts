import path from 'node:path';
import type {
  AppliedFilePolicy,
  FilePolicyRule,
  SyncProjectConfig,
} from '../types';
import { matchesPolicyPattern, normalizeRepoPath } from './pathMatch';

export { matchesPolicyPattern, normalizeRepoPath };

export const DEFAULT_BACKUP_DIR_NAME = '.sync-backups';
export const DEFAULT_ANCHOR_FILE_NAME = '.github-sync-anchor.json';
export const LEGACY_ANCHOR_FILE_NAME = 'VERSION.json';

export const BASE_IGNORED_RULES_SUMMARY = [
  '.env e .env.* (mantendo .env.example)',
  '.git, .next, .next-dev, out, node_modules, dist, build, coverage, .turbo, .cache, .firebase, .sync-backups',
  '.DS_Store, *.log (incl. firebase-debug.log / firestore-debug.log), DRAFT_firestore.rules, tsconfig.tsbuildinfo, .github-sync-anchor.json',
  'Chaves privadas e service accounts (*firebase-adminsdk*.json, *service-account*.json, *.pem, *.key)',
  'Pastas internas de ambiente (.aistudio, public/assets/aistudio) e arquivos acima de 4 MiB',
  'Observação: preserve sempre firebase-applet-config.json em atualizações vindas do GitHub (ou exclua-o se optar por mantê-lo fora do repositório)',
];

const IGNORED_DIRECTORY_SEGMENTS = new Set([
  '.git',
  '.next',
  '.next-dev',
  'out',
  'node_modules',
  'dist',
  'build',
  'coverage',
  '.turbo',
  '.cache',
  '.firebase',
  '.aistudio',
  DEFAULT_BACKUP_DIR_NAME,
]);

const IGNORED_EXACT_PREFIXES = ['public/assets/aistudio/'];

const IGNORED_EXACT_FILES = new Set([
  '.ds_store',
  '.github-sync-anchor.json',
  'draft_firestore.rules',
  'tsconfig.tsbuildinfo',
]);

const DEFAULT_PULL_PROTECTED_FILES = new Set([
  'firebase-applet-config.json',
  'firebase_applet_config.xml',
]);



export function isSafeRelativeRepoPath(
  relPath: string,
  rootDir: string = process.cwd(),
): boolean {
  if (!relPath || typeof relPath !== 'string') return false;
  if (relPath.includes('\0') || relPath.includes('\\')) return false;
  if (relPath.startsWith('/') || /^[A-Za-z]:/.test(relPath)) return false;

  const segments = relPath.split('/');
  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..') return false;
  }

  const resolvedRoot = path.resolve(rootDir);
  const resolvedTarget = path.resolve(resolvedRoot, relPath);
  return resolvedTarget.startsWith(`${resolvedRoot}${path.sep}`);
}



export function findMatchingPolicyRule(
  relPath: string,
  config?: SyncProjectConfig,
): FilePolicyRule | null {
  const rules = config?.policies ?? [];
  for (const rule of rules) {
    const patterns = Array.isArray(rule.match) ? rule.match : [rule.match];
    if (patterns.some((p) => matchesPolicyPattern(relPath, p))) {
      return rule;
    }
  }
  return null;
}

export function isIgnoredRepoPath(
  relPath: string,
  config?: SyncProjectConfig,
): boolean {
  const normalized = normalizeRepoPath(relPath);
  const lower = normalized.toLowerCase();
  const backupDir = (config?.backupDirName ?? DEFAULT_BACKUP_DIR_NAME).toLowerCase();
  const anchorName = (config?.anchorFileName ?? DEFAULT_ANCHOR_FILE_NAME).toLowerCase();

  if (lower === anchorName) {
    return true;
  }

  for (const prefix of IGNORED_EXACT_PREFIXES) {
    if (lower.startsWith(prefix)) return true;
  }

  const segments = normalized.split('/');
  for (const seg of segments) {
    const segLower = seg.toLowerCase();
    if (IGNORED_DIRECTORY_SEGMENTS.has(segLower) || segLower === backupDir) {
      return true;
    }
    if (IGNORED_EXACT_FILES.has(segLower)) {
      return true;
    }
    if (segLower.endsWith('.log')) {
      return true;
    }
    if (segLower.startsWith('.gs-tmp-')) {
      return true;
    }
    if (
      (segLower === '.env' || segLower.startsWith('.env.')) &&
      segLower !== '.env.example'
    ) {
      return true;
    }
    if (
      segLower.endsWith('.pem') ||
      segLower.endsWith('.key') ||
      (segLower.endsWith('.json') &&
        (segLower.includes('firebase-adminsdk') ||
          segLower.includes('service-account')))
    ) {
      return true;
    }
  }

  const rule = findMatchingPolicyRule(normalized, config);
  return rule?.action === 'ignore';
}

export function isPullProtectedRepoPath(
  relPath: string,
  config?: SyncProjectConfig,
): boolean {
  const lower = normalizeRepoPath(relPath).toLowerCase();
  const anchorName = (config?.anchorFileName ?? DEFAULT_ANCHOR_FILE_NAME).toLowerCase();
  if (lower === anchorName || DEFAULT_PULL_PROTECTED_FILES.has(lower)) {
    return true;
  }
  const rule = findMatchingPolicyRule(relPath, config);
  return rule?.action === 'protect-pull';
}

export function resolveAppliedFilePolicy(
  relPath: string,
  config?: SyncProjectConfig,
): AppliedFilePolicy | undefined {
  const rule = findMatchingPolicyRule(relPath, config);
  if (rule) {
    const defaultLabel =
      rule.action === 'ignore'
        ? 'Ignorado'
        : rule.action === 'protect-pull'
          ? 'Protegido'
          : rule.action === 'manual-review'
            ? 'Revisão manual'
            : 'JSON preservado';
    return {
      id: rule.id,
      action: rule.action,
      label: rule.label ?? defaultLabel,
      reason: rule.reason,
    };
  }
  if (isPullProtectedRepoPath(relPath, config)) {
    return {
      id: 'default-protect-pull',
      action: 'protect-pull',
      label: 'Protegido',
      reason: 'Arquivo de configuração local protegido contra sobrescrita no pull.',
    };
  }
  return undefined;
}

export function buildIgnoredRulesSummary(config?: SyncProjectConfig): string[] {
  const list = [...BASE_IGNORED_RULES_SUMMARY];
  const customRules = config?.policies ?? [];
  for (const rule of customRules) {
    if (rule.action === 'ignore') {
      const patterns = Array.isArray(rule.match) ? rule.match.join(', ') : rule.match;
      list.push(`Política ignore (${rule.label ?? rule.id}): ${patterns}`);
    } else if (rule.action === 'json-preserve-keys') {
      const patterns = Array.isArray(rule.match) ? rule.match.join(', ') : rule.match;
      list.push(
        `Política JSON (${patterns}): ${rule.reason ?? 'preserva chaves locais do ambiente no pull'}`,
      );
    }
  }
  return list;
}
