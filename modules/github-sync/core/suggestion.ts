import type {
  ConventionalCommitType,
  DiffFileStatus,
  ScopeRule,
  SyncSuggestion,
} from '../types';
import { matchesPolicyPattern, normalizeRepoPath } from './pathMatch';

export interface SuggestionInputFile {
  path: string;
  status: DiffFileStatus;
}

export interface SuggestionOptions {
  changelogContent?: string | null;
  now?: Date;
  scopeRules?: ScopeRule[];
  customChecklist?: Array<{ match: string[]; item: string }>;
}

const FIREBASE_SENSITIVE_FILES = new Set([
  'firestore.rules',
  'storage.rules',
  'firestore.indexes.json',
  'firebase-blueprint.json',
]);

const CHORE_ROOT_FILES = new Set([
  'package.json',
  'package-lock.json',
  'bun.lock',
  'tsconfig.json',
  'version.json',
  '.env.example',
  '.gitignore',
  'eslint.config.mjs',
  '.eslintrc.json',
  'postcss.config.mjs',
  'vitest.config.ts',
  'vitest.setup.ts',
  'metadata.json',
]);

const DEFAULT_SCOPE_LABELS: Record<string, string> = {
  ui: 'Componentes de UI',
  pages: 'Páginas & Rotas App Router',
  api: 'Rotas de API (/api)',
  lib: 'Serviços & Regras de Domínio',
  firebase: 'Firebase & Regras de Segurança',
  styles: 'Estilos Tailwind / CSS',
  assets: 'Assets Públicos & Sprites',
  data: 'Catálogos & Scripts de Dados',
  test: 'Testes Automatizados',
  docs: 'Documentação',
  chore: 'Configuração & Dependências',
  module: 'Módulos Reutilizáveis',
  app: 'Aplicação',
};

export function classifyPathScope(
  filePath: string,
  customRules?: ScopeRule[],
): string {
  const norm = normalizeRepoPath(filePath);
  const lower = norm.toLowerCase();

  if (customRules && customRules.length > 0) {
    for (const rule of customRules) {
      if (rule.match.some((pattern) => matchesPolicyPattern(norm, pattern))) {
        return rule.scope;
      }
    }
  }

  if (
    lower.startsWith('lib/firebase/') ||
    FIREBASE_SENSITIVE_FILES.has(lower) ||
    lower === 'firebase-applet-config.json' ||
    lower === 'firestore.rules.test.ts'
  ) {
    return 'firebase';
  }
  if (lower.startsWith('app/api/')) return 'api';
  if (lower.startsWith('tests/') || /\.test\.(ts|tsx|js|jsx)$/.test(lower)) {
    return 'test';
  }
  if (lower.startsWith('modules/')) return 'module';
  if (lower.startsWith('components/')) return 'ui';
  if (lower.endsWith('.css') || lower === 'app/globals.css') return 'styles';
  if (lower.startsWith('app/')) return 'pages';
  if (lower.startsWith('lib/') || lower.startsWith('hooks/')) return 'lib';
  if (lower.startsWith('public/')) return 'assets';
  if (lower.startsWith('data/') || lower.startsWith('scripts/')) return 'data';
  if (lower.startsWith('docs/') || lower.endsWith('.md')) return 'docs';
  if (
    CHORE_ROOT_FILES.has(lower) ||
    /^next\.config\.(ts|mjs|js)$/.test(lower)
  ) {
    return 'chore';
  }
  return 'app';
}

function parseChangelogPendingSection(changelogContent: string): {
  suggestedCommit: string | null;
  bullets: string[];
} {
  const headingMatch = changelogContent.match(
    /^## \[(?:Em andamento|Unreleased)[^\n]*$/im,
  );
  if (!headingMatch || headingMatch.index === undefined) {
    return { suggestedCommit: null, bullets: [] };
  }

  const afterHeading = changelogContent.slice(
    headingMatch.index + headingMatch[0].length,
  );
  const nextSectionIdx = afterHeading.search(/^## \[/m);
  const sectionBody =
    nextSectionIdx >= 0 ? afterHeading.slice(0, nextSectionIdx) : afterHeading;

  const commitHintMatch = sectionBody.match(
    /\*\*Mensagem sugerida para commit:\*\*\s*`([^`]{3,160})`/i,
  );
  const suggestedCommit = commitHintMatch ? commitHintMatch[1].trim() : null;

  const bullets: string[] = [];
  for (const line of sectionBody.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (/^[-*]\s+/.test(trimmed)) {
      const text = trimmed.replace(/^[-*]\s+/, '').trim();
      if (text) bullets.push(text);
      if (bullets.length >= 8) break;
    }
  }

  return { suggestedCommit, bullets };
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatBranchTimestamp(now: Date): string {
  return `${now.getUTCFullYear()}-${pad2(now.getUTCMonth() + 1)}-${pad2(
    now.getUTCDate(),
  )}-${pad2(now.getUTCHours())}${pad2(now.getUTCMinutes())}`;
}

export function generateGitHubSyncSuggestion(
  files: SuggestionInputFile[],
  options: SuggestionOptions = {},
): SyncSuggestion {
  const now = options.now ?? new Date();
  const scopeCounts = new Map<string, number>();
  const labelMap: Record<string, string> = { ...DEFAULT_SCOPE_LABELS };
  for (const rule of options.scopeRules ?? []) {
    labelMap[rule.scope] = rule.label;
  }

  let addedCount = 0;
  let modifiedCount = 0;
  let deletedCount = 0;
  let hasFirebaseChanges = false;
  let hasChangelog = false;

  for (const file of files) {
    const scope = classifyPathScope(file.path, options.scopeRules);
    scopeCounts.set(scope, (scopeCounts.get(scope) ?? 0) + 1);
    if (file.status === 'added') addedCount += 1;
    else if (file.status === 'modified') modifiedCount += 1;
    else if (file.status === 'deleted') deletedCount += 1;

    const lower = normalizeRepoPath(file.path).toLowerCase();
    if (FIREBASE_SENSITIVE_FILES.has(lower)) hasFirebaseChanges = true;
    if (lower === 'changelog.md') hasChangelog = true;
  }

  const detectedScopes = Array.from(scopeCounts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([scope]) => scope);

  const impactedAreas = detectedScopes.map((s) => labelMap[s] ?? s);

  let commitType: ConventionalCommitType = 'chore';
  if (files.length > 0) {
    const nonMetaScopes = detectedScopes.filter(
      (s) => s !== 'test' && s !== 'docs' && s !== 'chore',
    );
    if (nonMetaScopes.length === 0) {
      if (detectedScopes.includes('test')) commitType = 'test';
      else if (detectedScopes.includes('docs')) commitType = 'docs';
      else commitType = 'chore';
    } else if (addedCount > 0) {
      commitType = 'feat';
    } else {
      commitType = 'fix';
    }
  }

  const primaryScope = detectedScopes[0] ?? 'app';
  const scopeLabel =
    detectedScopes.length <= 2
      ? detectedScopes.join(',')
      : `${detectedScopes[0]},${detectedScopes[1]}`;

  const defaultSummaryVerb =
    addedCount > 0 && modifiedCount === 0 && deletedCount === 0
      ? 'add'
      : deletedCount > 0 && addedCount === 0 && modifiedCount === 0
        ? 'remove'
        : 'update';

  const defaultMessage = `${commitType}(${scopeLabel}): ${defaultSummaryVerb} ${files.length} ${
    files.length === 1 ? 'file' : 'files'
  } across ${impactedAreas.slice(0, 2).join(' & ').toLowerCase() || 'workspace'}`.slice(
    0,
    160,
  );

  let commitMessage = defaultMessage;
  let fromChangelog = false;
  let changelogBullets: string[] = [];

  if (hasChangelog && options.changelogContent) {
    const parsed = parseChangelogPendingSection(options.changelogContent);
    changelogBullets = parsed.bullets;
    if (parsed.suggestedCommit) {
      commitMessage = parsed.suggestedCommit.slice(0, 160);
      fromChangelog = true;
    } else if (parsed.bullets.length > 0) {
      fromChangelog = true;
    }
  }

  const safeScopeSlug = primaryScope.replace(/[^a-z0-9_-]/gi, '').toLowerCase() || 'app';
  const branchName = `sync/${safeScopeSlug}-${formatBranchTimestamp(now)}`;

  const descLines: string[] = [];
  if (changelogBullets.length > 0) {
    descLines.push('### Resumo do CHANGELOG');
    for (const bullet of changelogBullets) {
      descLines.push(`- ${bullet}`);
    }
    descLines.push('');
  } else {
    descLines.push('### Áreas impactadas');
    for (const area of impactedAreas) {
      descLines.push(`- ${area}`);
    }
    descLines.push('');
  }

  descLines.push('### Checklist de revisão');
  descLines.push('- [ ] Executar `npm test && npm run lint && npm run build`');
  descLines.push('- [ ] Revisar diff dos arquivos alterados e validar comportamento');
  if (hasFirebaseChanges) {
    descLines.push(
      '- [ ] **Firebase:** Validar regras e blueprint (`npx vitest run tests/firestore-rules-contract.test.ts` / deploy de regras)',
    );
  }
  for (const extra of options.customChecklist ?? []) {
    if (
      files.some((f) =>
        extra.match.some((pattern) => matchesPolicyPattern(f.path, pattern)),
      )
    ) {
      descLines.push(`- [ ] ${extra.item}`);
    }
  }

  return {
    commitMessage,
    prTitle: commitMessage,
    prDescription: descLines.join('\n').trim(),
    branchName,
    commitType,
    detectedScopes,
    impactedAreas,
    fromChangelog,
    hasFirebaseChanges,
  };
}
