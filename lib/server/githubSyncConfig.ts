import type { SyncProjectConfig } from '@/modules/github-sync/types';

export const TIBIA_HUNTLAB_SYNC_CONFIG: SyncProjectConfig = {
  appName: 'Tibia HuntLab',
  policies: [
    {
      id: 'ignore-external-lockfiles',
      match: ['bun.lock', 'bun.lockb', 'yarn.lock', 'pnpm-lock.yaml'],
      action: 'ignore',
      label: 'Lockfile externo',
      reason: 'Mantido fora da sincronização neste ambiente npm/Next.js.',
    },
    {
      id: 'protect-local-firebase-config',
      match: [
        'firebase-applet-config.json',
        'firebase_applet_config.xml',
        'VERSION.json',
      ],
      action: 'protect-pull',
      label: 'Protegido',
      reason: 'Configuração local do ambiente protegida contra sobrescrita no pull.',
    },
    {
      id: 'manual-review-infra-rules',
      match: [
        'firestore.rules',
        'firebase-blueprint.json',
        'storage.rules',
        'firestore.indexes.json',
        'next.config.*',
      ],
      action: 'manual-review',
      label: 'Revisão manual',
      reason: 'Arquivo sensível de segurança ou infraestrutura — revise o diff antes de enviar.',
    },
    {
      id: 'preserve-package-json-env',
      match: 'package.json',
      action: 'json-preserve-keys',
      label: 'JSON preservado',
      reason:
        'Preserva scripts.dev/start (-p 3000 -H 0.0.0.0) e bloqueia firebase-tools ao baixar.',
      json: {
        preserveKeysOnPull: ['scripts.dev', 'scripts.start'],
        blockObjectKeysOnPull: {
          dependencies: ['firebase-tools'],
          devDependencies: ['firebase-tools'],
        },
        warnOnPushKeys: ['scripts.dev', 'scripts.start'],
        indent: 2,
      },
    },
  ],
  validationChecks: [
    {
      id: 'lint',
      label: 'ESLint',
      description: 'Verifica regras de lint e segurança',
      command: 'npm',
      args: ['run', 'lint'],
      timeoutMs: 180_000,
    },
    {
      id: 'typecheck',
      label: 'TypeScript',
      description: 'Checagem estrita de tipos (tsc --noEmit)',
      command: 'npx',
      args: ['--no-install', 'tsc', '--noEmit'],
      timeoutMs: 120_000,
    },
    {
      id: 'test',
      label: 'Testes (Vitest)',
      description: 'Executa a suíte completa de testes unitários',
      command: 'npm',
      args: ['test'],
      timeoutMs: 240_000,
    },
    {
      id: 'rules',
      label: 'Contrato Firestore',
      description: 'Valida o contrato de regras de segurança',
      command: 'npx',
      args: ['--no-install', 'vitest', 'run', 'tests/firestore-rules-contract.test.ts'],
      timeoutMs: 120_000,
    },
    {
      id: 'build',
      label: 'Build Next.js',
      description:
        'Compilação de produção (~2 min). Opcional — usa muita memória junto ao servidor dev',
      command: 'npm',
      args: ['run', 'build'],
      timeoutMs: 240_000,
      optional: true,
      maxOldSpaceSizeMb: 1536,
      env: {
        NODE_ENV: 'production',
        NEXT_TELEMETRY_DISABLED: '1',
      },
    },
  ],
  requireValidationBeforePublish: false,
  maxFilesPerOperation: 1000,
  maxBackups: 10,
  lockRef: 'refs/notes/sync-locks',
  defaultLockTtlMinutes: 120,
};
