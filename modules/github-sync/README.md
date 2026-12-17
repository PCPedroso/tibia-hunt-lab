# `@pcpedroso/github-sync`

Módulo autocontido de sincronização bidirecional **3-way** com o GitHub (sem depender de `.git` local), dividido em três camadas independentes:

- **`./core`** — Motor puro em Node.js (zero dependências externas): diff/merge 3-way (Myers/diff3), PRs ancorados na base, políticas por arquivo (incluindo preservação de chaves JSON), backups atômicos com rollback automático, detecção de sobreposição com PRs abertos, runner de validações por allowlist e `LockStore` plugável (padrão via ref oculta `refs/notes/sync-locks` no próprio GitHub).
- **`./next`** — Adaptador fino para Next.js App Router (`createNextGitHubSyncHandlers`).
- **`./react`** — Painel React agnóstico (`GitHubSyncPanel`) estilizado com Tailwind CSS e tokens `--gs-*`.

## Variáveis de ambiente (apenas servidor)

```bash
GITHUB_TOKEN=""                  # Fine-grained PAT (Contents: R/W, Pull requests: R/W)
GITHUB_REPO="dono/repositorio"
GITHUB_BASE_BRANCH="main"
GITHUB_SYNC_ALLOW_IN_PROD="false"
GITHUB_SYNC_ALLOW_DIRECT_PUSH="false"
```

> Nunca exponha `GITHUB_TOKEN` em variáveis `NEXT_PUBLIC_*` ou `VITE_*`. O runner de validações também remove `GITHUB_TOKEN` do ambiente dos subprocessos.

## Como acoplar em um projeto Next.js (App Router)

1. Copie a pasta `modules/github-sync/` (ou publique como pacote npm privado).
2. Crie a fábrica de handlers com a verificação de autenticação do seu projeto:

```ts
import { createNextGitHubSyncHandlers } from '@/modules/github-sync/next';
import { verifyAdmin } from '@/lib/auth';

export const syncHandlers = createNextGitHubSyncHandlers({
  verifyActor: async (req) => verifyAdmin(req),
  config: {
    policies: [
      {
        id: 'preserve-pkg',
        match: 'package.json',
        action: 'json-preserve-keys',
        json: {
          preserveKeysOnPull: ['scripts.dev', 'scripts.start'],
          warnOnPushKeys: ['scripts.dev', 'scripts.start'],
        },
      },
    ],
    validationChecks: [
      { id: 'lint', label: 'Lint', command: 'npm', args: ['run', 'lint'] },
      { id: 'test', label: 'Testes', command: 'npm', args: ['test'] },
    ],
  },
});
```

3. Exponha as rotas em `app/api/github-sync/` (`status`, `diff`, `file-diff`, `publish`, `pull`, `anchor`, `backups`, `rollback`, `locks`, `validate` com `GET`/`POST`/`DELETE`) com `export const runtime = 'nodejs'` e `export const dynamic = 'force-dynamic'`.
4. Monte o componente React e mapeie os tokens CSS `--gs-*` no wrapper:

```tsx
'use client';
import { useCallback } from 'react';
import { GitHubSyncPanel } from '@/modules/github-sync/react';

export function SyncView({ getToken, email }: { getToken: () => Promise<string>; email: string }) {
  const getAuthHeaders = useCallback(async () => ({ Authorization: `Bearer ${await getToken()}` }), [getToken]);
  return (
    <div className="my-sync-theme">
      <GitHubSyncPanel getAuthHeaders={getAuthHeaders} currentActorEmail={email} />
    </div>
  );
}
```

## Tokens CSS suportados

```css
.my-sync-theme {
  --gs-bg: #0c0e14;
  --gs-surface: #131620;
  --gs-surface-high: #1a1e2b;
  --gs-border: #1f2430;
  --gs-text: #f1f3f9;
  --gs-muted: #9ca3af;
  --gs-accent: #d4a24c;
  --gs-on-accent: #1c1302;
  --gs-ok: #34d399;
  --gs-ok-bg: rgba(16, 185, 129, 0.14);
  --gs-warn: #fbbf24;
  --gs-warn-bg: rgba(245, 158, 11, 0.14);
  --gs-danger: #f87171;
  --gs-danger-bg: rgba(239, 68, 68, 0.14);
  --gs-info: #60a5fa;
  --gs-info-bg: rgba(59, 130, 246, 0.14);
}
```

## Uso com Express / Fastify / Vite

Importe `createSyncEngine` diretamente de `@pcpedroso/github-sync/core` e conecte seus próprios middlewares de autenticação e limite de payload (64 KiB) nos mesmos 10 endpoints HTTP com `Cache-Control: no-store`.

## Extração para repositório npm independente

1. Adicione `.sync-backups/` ao `.gitignore` e exclua de empacotadores de produção.
2. Mova `modules/github-sync/` para um repositório próprio, defina `"private": false` no `package.json` (se desejar publicar) e adicione um passo de build TypeScript (`tsup` ou `tsc`) emitindo `.js` e `.d.ts` correspondentes aos subpaths em `exports`.
