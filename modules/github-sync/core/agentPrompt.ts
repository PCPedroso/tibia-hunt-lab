import type { DiffEntry, SyncDiffResponse, SyncStatusResponse } from '../types';

export type AgentPromptMode = 'anchor_only' | 'surgical_pull' | 'inspect';

export interface BuildAgentPromptInput {
  status: SyncStatusResponse | null;
  diff: SyncDiffResponse | null;
  branch: string;
  nowIso?: string;
}

export interface AgentPromptResult {
  mode: AgentPromptMode;
  label: string;
  tooltip: string;
  prompt: string;
  remoteFileCount: number;
  conflictFileCount: number;
}

const MAX_LISTED_FILES = 60;

function formatFirstLine(message: string): string {
  return (message ?? '').split(/\r?\n/, 1)[0].trim() || 'Sync update';
}

function collectActionableEntries(diff: SyncDiffResponse): DiffEntry[] {
  if (Array.isArray(diff.entries) && diff.entries.length > 0) {
    return diff.entries;
  }
  return [...(diff.added ?? []), ...(diff.modified ?? []), ...(diff.deleted ?? [])];
}

function formatFileSection(title: string, entries: DiffEntry[]): string[] {
  if (entries.length === 0) return [];
  const slice = entries.slice(0, MAX_LISTED_FILES);
  const lines = [`- ${title} (${entries.length}):`];
  for (const entry of slice) {
    const tag =
      entry.status === 'deleted'
        ? 'absent-local'
        : entry.status === 'added'
          ? 'added'
          : 'modified';
    lines.push(`  - \`${entry.path}\` (${tag})`);
  }
  if (entries.length > MAX_LISTED_FILES) {
    lines.push(`  - ... (+${entries.length - MAX_LISTED_FILES} more)`);
  }
  return lines;
}

/**
 * Generates a minimal, step-by-step prompt for the AI Studio coding agent.
 * Minimizes token usage by embedding exact commit metadata and listing only
 * the files that actually need action (or just the 12-line anchor when aligned).
 */
export function buildAgentSyncPrompt(input: BuildAgentPromptInput): AgentPromptResult {
  const { status, diff, branch } = input;
  const nowIso = input.nowIso ?? new Date().toISOString();
  const repo = diff?.repoFullName || status?.repoFullName || 'owner/repo';
  const targetBranch = diff?.baseBranch || branch || status?.baseBranch || 'develop';
  const targetCommit = diff?.baseCommit || status?.remoteHead || null;

  if (!targetCommit) {
    return {
      mode: 'inspect',
      label: 'Copiar prompt p/ Agente',
      tooltip: 'Copia um prompt enxuto para o agente verificar e alinhar a âncora local.',
      remoteFileCount: 0,
      conflictFileCount: 0,
      prompt: [
        `Leia /docs/github-sync-playbook.md e alinhe somente /.github-sync-anchor.json com o HEAD remoto de ${repo} (${targetBranch}).`,
        'Modo econômico: não reescreva arquivos já iguais ao remoto e não rode tsc/eslint/vitest se não houver merge de código.',
      ].join('\n'),
    };
  }

  const commitMessage = formatFirstLine(targetCommit.message);
  const anchorJsonLines = [
    '{',
    `  "repository": ${JSON.stringify(repo)},`,
    `  "branch": ${JSON.stringify(targetBranch)},`,
    `  "commitHash": ${JSON.stringify(targetCommit.sha)},`,
    `  "shortHash": ${JSON.stringify(targetCommit.shortSha)},`,
    `  "commitDateIso": ${JSON.stringify(targetCommit.dateIso)},`,
    `  "commitMessage": ${JSON.stringify(commitMessage)},`,
    `  "syncedAtIso": ${JSON.stringify(nowIso)},`,
    '  "syncSource": "github_anchor_adopt:agent-sync"',
    '}',
  ].join('\n');

  if (!diff) {
    return {
      mode: 'anchor_only',
      label: 'Prompt: alinhar âncora',
      tooltip: `Micro-prompt (~50 tokens) para atualizar só /.github-sync-anchor.json para ${targetCommit.shortSha}.`,
      remoteFileCount: 0,
      conflictFileCount: 0,
      prompt: [
        `Atualize SOMENTE /.github-sync-anchor.json (via write_to_file) para o HEAD ${targetCommit.shortSha} de ${repo} (${targetBranch}).`,
        'Modo econômico: não consulte a API do GitHub, não varra o repositório e não rode tsc/eslint/vitest.',
        '',
        '```json',
        anchorJsonLines,
        '```',
      ].join('\n'),
    };
  }

  const isThreeWay = diff.diffMode === '3-way';
  const entries = collectActionableEntries(diff).filter(
    (entry) =>
      !entry.eolOnlyDiff &&
      !entry.policy?.envOnlyDiff &&
      entry.policy?.action !== 'protect-pull',
  );

  const remoteOnly = entries.filter((entry) =>
    isThreeWay ? entry.relation === 'remote-only' : entry.status === 'deleted',
  );
  const autoMergeable = entries.filter((entry) =>
    isThreeWay ? entry.relation === 'auto-mergeable' : false,
  );
  const conflicts = entries.filter((entry) =>
    isThreeWay ? entry.relation === 'conflict' : false,
  );

  const totalRemote = remoteOnly.length + autoMergeable.length + conflicts.length;

  if (totalRemote === 0) {
    return {
      mode: 'anchor_only',
      label: 'Prompt: alinhar âncora',
      tooltip: `Sem mudanças remotas pendentes. Micro-prompt para atualizar só /.github-sync-anchor.json para ${targetCommit.shortSha}.`,
      remoteFileCount: 0,
      conflictFileCount: 0,
      prompt: [
        `Não há mudanças remotas pendentes em ${repo} (${targetBranch}). Atualize SOMENTE /.github-sync-anchor.json (via write_to_file) para ${targetCommit.shortSha}.`,
        'Modo econômico: não baixe arquivos, não varra o repositório e não rode tsc/eslint/vitest.',
        '',
        '```json',
        anchorJsonLines,
        '```',
      ].join('\n'),
    };
  }

  const sections = [
    ...formatFileSection('Remoto (aplicar direto via ferramentas do agente)', remoteOnly),
    ...formatFileSection('Mescláveis (merge 3-way automático)', autoMergeable),
    ...formatFileSection('Conflitos (merge cirúrgico preservando local)', conflicts),
  ];

  const validationStep =
    conflicts.length > 0 || autoMergeable.length > 0
      ? '4. Valide de forma enxuta e sequencial: `tsc --noEmit`, ESLint e testes apenas dos arquivos mesclados.'
      : '4. Como não houve conflitos nem merges, pule `tsc`/`eslint`/`vitest` completos (o CI do GitHub já valida) e apenas confirme o resultado.';

  return {
    mode: 'surgical_pull',
    label: `Prompt: Pull (${totalRemote})`,
    tooltip: `Prompt cirúrgico com ${totalRemote} arquivo(s) exatos (${conflicts.length} conflito(s)) para economizar tokens.`,
    remoteFileCount: totalRemote,
    conflictFileCount: conflicts.length,
    prompt: [
      `Execute um Pull cirúrgico de ${repo} (${targetBranch} @ ${targetCommit.shortSha} — "${commitMessage}") seguindo /docs/github-sync-playbook.md.`,
      'Modo econômico: opere APENAS nos arquivos listados abaixo (não varra outros arquivos e não altere arquivos só-locais).',
      '',
      ...sections,
      '',
      'Passos obrigatórios:',
      '1. Grave cada arquivo via ferramentas do agente (write_to_file / replace_file_content / delete_file) para persistir no snapshot do AI Studio.',
      '2. Em conflitos, preserve alterações locais e pare para perguntar antes de mexer em `firestore.rules`, remover testes ou resolver regra ambígua.',
      `3. Atualize /.github-sync-anchor.json com os dados abaixo (sem fileBaseShas antigos; se algum arquivo ficar pendente, mantenha o commit anterior e registre apenas os alinhados em fileBaseShas):`,
      '```json',
      anchorJsonLines,
      '```',
      validationStep,
    ].join('\n'),
  };
}
