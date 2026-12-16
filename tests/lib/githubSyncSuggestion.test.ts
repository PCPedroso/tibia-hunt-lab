import { describe, expect, it } from 'vitest';
import {
  classifyPathScope,
  generateGitHubSyncSuggestion,
} from '@/lib/githubSyncSuggestion';

describe('githubSyncSuggestion', () => {
  it('classifies workspace file paths into deterministic scopes', () => {
    expect(classifyPathScope('components/GitHubSyncTab.tsx')).toBe('ui');
    expect(classifyPathScope('app/api/github-sync/status/route.ts')).toBe('api');
    expect(classifyPathScope('app/globals.css')).toBe('styles');
    expect(classifyPathScope('app/admin/page.tsx')).toBe('pages');
    expect(classifyPathScope('lib/server/githubSync.ts')).toBe('lib');
    expect(classifyPathScope('lib/firebase/adminService.ts')).toBe('firebase');
    expect(classifyPathScope('firestore.rules')).toBe('firebase');
    expect(classifyPathScope('tests/lib/githubSync.test.ts')).toBe('test');
    expect(classifyPathScope('public/sprites/helmet.png')).toBe('assets');
    expect(classifyPathScope('data/equipment.json')).toBe('data');
    expect(classifyPathScope('CHANGELOG.md')).toBe('docs');
    expect(classifyPathScope('package.json')).toBe('chore');
  });

  it('infers conventional commit type, branch slug, and impacted areas', () => {
    const fixedNow = new Date('2026-12-16T14:30:00Z');

    const addedUi = generateGitHubSyncSuggestion(
      [
        { path: 'components/GitHubSyncTab.tsx', status: 'added' },
        { path: 'app/api/github-sync/status/route.ts', status: 'added' },
      ],
      { now: fixedNow },
    );
    expect(addedUi.commitType).toBe('feat');
    expect(addedUi.commitMessage).toMatch(/^feat\(/);
    expect(addedUi.prTitle).toBe(addedUi.commitMessage);
    expect(addedUi.branchName).toBe('sync/api-2026-12-16-1430');
    expect(addedUi.impactedAreas).toContain('Componentes de UI');
    expect(addedUi.impactedAreas).toContain('Rotas de API (/api)');

    const modifiedLib = generateGitHubSyncSuggestion(
      [{ path: 'lib/combat.ts', status: 'modified' }],
      { now: fixedNow },
    );
    expect(modifiedLib.commitType).toBe('fix');

    const testsOnly = generateGitHubSyncSuggestion(
      [{ path: 'tests/lib/githubSync.test.ts', status: 'added' }],
      { now: fixedNow },
    );
    expect(testsOnly.commitType).toBe('test');
  });

  it('prioritizes CHANGELOG.md pending section and adds Firebase checklist when rules change', () => {
    const changelog = `# Changelog

## [Em andamento]
**Mensagem sugerida para commit:** \`feat(admin): add GitHub REST sync tab\`
- Implementa comparação local vs remoto sem git binário
- Adiciona abertura de Pull Request e push fast-forward

## [1.0.0] - 2026-12-01
- Versão anterior
`;

    const suggestion = generateGitHubSyncSuggestion(
      [
        { path: 'CHANGELOG.md', status: 'modified' },
        { path: 'firestore.rules', status: 'modified' },
        { path: 'components/GitHubSyncTab.tsx', status: 'added' },
      ],
      { changelogContent: changelog, now: new Date('2026-12-16T12:00:00Z') },
    );

    expect(suggestion.fromChangelog).toBe(true);
    expect(suggestion.hasFirebaseChanges).toBe(true);
    expect(suggestion.commitMessage).toBe('feat(admin): add GitHub REST sync tab');
    expect(suggestion.prDescription).toContain('### Resumo do CHANGELOG');
    expect(suggestion.prDescription).toContain('Implementa comparação local vs remoto sem git binário');
    expect(suggestion.prDescription).toContain('tests/firestore-rules-contract.test.ts');
  });
});
