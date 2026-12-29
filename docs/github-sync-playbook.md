# Playbook — Push & Pull no GitHub dentro do AI Studio

Guia operacional definitivo para sincronizar o repositório **`PCPedroso/tibia-hunt-lab`** (`main`) dentro do AI Studio Build sem conflitos fantasmas nem rollbacks silenciosos.

> **Para um novo chat / novo agente:** leia este arquivo inteiro antes de sugerir ou executar qualquer operação de Pull, Push ou alinhamento de âncora.

---

## 1. Por que este playbook existe (lições aprendidas)

1. **Arquivos no `.gitignore` não persistem no AI Studio:**
   - Quando `.github-sync-anchor.json` estava no `.gitignore`, o container apagava o arquivo ao reiniciar e o motor fazia *fallback* silencioso para `VERSION.json` (congelado em commit antigo), gerando **falsos conflitos** em massa.
   - **Solução permanente:** `.github-sync-anchor.json` foi **removido do `.gitignore`**, mas continua bloqueado na política interna do sincronizador (`modules/github-sync/core/policies.ts`). Ou seja: ele persiste no AI Studio e **nunca** é enviado ao GitHub.
   - `.sync-backups/` permanece no `.gitignore` (são backups grandes e não afetam o cálculo de diff).
2. **Pull feito pelo app (`/api/github-sync/pull`) é revertido pelo snapshot do AI Studio:**
   - Alterações gravadas direto no disco pela rota Next.js **não** são registradas no snapshot interno do AI Studio Build.
   - Na próxima mensagem do chat, a plataforma reverte arquivos existentes para o estado anterior — mantendo apenas arquivos *novos* e o `.github-sync-anchor.json` (criando o descompasso `âncora nova + código antigo`).
   - **Solução permanente:** **Pull de arquivos existentes deve ser feito sempre pelo agente no chat**, usando as ferramentas de edição de arquivo da plataforma (`write_to_file` / `replace_file_content` / `multi_replace_file_content`) para que o AI Studio grave tudo no snapshot.
   - *(Arquivos novos também devem ser gravados pelas ferramentas do agente — não apenas por `curl`/shell — para não sumirem no build de produção.)*

---

## 2. Fluxo oficial de Push (AI Studio → GitHub)

1. Abra o painel **GitHub & Sync Administrativo** no app.
2. Confira se a **Âncora local** está **Alinhada** com o `HEAD REMOTO` da `main`.
   - Se não estiver alinhada ou aparecer aviso de *fallback legado*, **pare** e faça primeiro o alinhamento/Pull (seção 3).
3. Clique em **Comparar com main**.
   - Seus arquivos devem aparecer em **Só local**.
4. Mantenha o modo padrão **Pull Request ancorado** (nunca use push direto sem necessidade).
5. Selecione apenas os arquivos da entrega atual e publique o PR.
6. Após fazer **merge do PR na `main`**, execute a seção 3 (alinhar âncora ao commit de merge).

---

## 3. Fluxo oficial de Pull (GitHub → AI Studio)

**Não** use o botão **Baixar do GitHub** do painel para sobrescrever arquivos existentes dentro do AI Studio. Peça ao agente no chat:

> *"Leia `/docs/github-sync-playbook.md` e puxe as atualizações do GitHub (`PCPedroso/tibia-hunt-lab`, branch `main`) mantendo minhas alterações locais intactas."*

### Passo a passo que o agente deve seguir

1. **Ler a âncora atual:** abrir `/.github-sync-anchor.json` e usar **os próprios valores** de `repository`, `branch` e `commitHash` da âncora (nunca assumir cegamente se for outro repo/branch).
2. **Consultar o `HEAD` remoto e o diff (somente leitura):**
   - Consultar `https://api.github.com/repos/<repository>/commits/<branch>` e `compare/<baseSha>...<headSha>` (**nunca** peça nem exponha `GITHUB_TOKEN`).
   - Se a API retornar `403`/`404` (repositório privado ou limite de requisições), **pare imediatamente** e peça ao dev o diff ou sincronização externa em vez de insistir em chamadas.
   - Listar os arquivos `added`, `modified` e `removed` entre a âncora e o `HEAD` remoto.
3. **Classificar cada arquivo antes de alterar (verificando o Git blob SHA-1 local):**
   - **Sem mudança local** (`localSha === baseSha`) → aplicar a versão remota exata.
   - **Removido no remoto (`status: removed`)**:
     - Se `localSha === baseSha` → remover com `delete_file`.
     - Se o local foi editado → **não remover**; perguntar ao dev antes.
   - **Já igual ao remoto** (`localSha === remoteSha`) → não tocar.
   - **Com mudança nos dois lados (conflito real)**:
     - **Nunca** sobrescrever direto por nenhum dos dois lados.
     - Comparar `base → local` e `base → remoto` e fazer *merge* cirúrgico preservando as duas frentes (atenção especial a `lib/i18n/dictionaries.ts` e `lib/i18n/types.ts` nos 3 idiomas: `pt-BR`, `en-US`, `es-ES`).
     - **Arquivos de teste:** nunca aceitar versão que apague casos `it()`/`test()` ou blocos grandes de `expect()` sem confirmação explícita.
     - Se houver ambiguidade real de regra de negócio/UI, **parar e perguntar ao dev** mostrando apenas um resumo curto (1 linha por bloco conflitante) antes de gravar.
   - **Arquivos exclusivos locais / WIP** → não tocar.
   - **`package.json` / `next.config.ts` / regras de segurança** (`firestore.rules`) → mostrar resumo do diff antes se houver mudança sensível.
4. **Gravar de forma persistente no snapshot do AI Studio:**
   - Para arquivos de texto (`.ts`, `.tsx`, `.css`, `.json`, `.md`), **preferir ferramentas do agente (`write_to_file`, `replace_file_content`, `multi_replace_file_content`, `delete_file`)** para garantir persistência no snapshot interno.
   - Para arquivos binários (ex.: imagens em `public/`), baixar verificando o Git blob SHA-1.
5. **Atualizar a âncora (`/.github-sync-anchor.json`) via `write_to_file`:**
   - **Pull completo (todos os arquivos do `compare` tratados/mesclados):** atualizar `commitHash`, `shortHash`, `treeSha`, `commitDateIso`, `commitMessage`, `syncedAtIso`, `syncSource` (`"github_anchor_adopt:agent-sync"`) e remover `fileBaseShas`, `partialPullTargetSha` e `partialPullFileCount` antigos.
   - **Pull parcial (algum arquivo ficou pendente de decisão):** manter o `commitHash` global anterior e registrar apenas em `fileBaseShas` os arquivos efetivamente alinhados ao `headSha` (informando o dev claramente o que ficou pendente).
6. **Validar em sequência (nunca rodar vários comandos pesados em paralelo):**
   - Conferir SHA-1 dos arquivos trazidos sem alteração local.
   - Rodar `timeout 90 ./node_modules/.bin/tsc --noEmit`.
   - Rodar ESLint apenas nos arquivos alterados.
   - Rodar apenas os testes relevantes (`vitest run --no-file-parallelism <arquivos>`).
   - Se houver arquivo novo ou import alterado, rodar build de produção (`compile_applet`).

---

## 4. Cuidados obrigatórios (checklist rápido)

- [ ] **Nunca** adicionar `.github-sync-anchor.json` de volta ao `.gitignore`.
- [ ] **Nunca** clicar em **Baixar do GitHub** no painel para atualizar arquivos existentes dentro do AI Studio.
- [ ] **Nunca** clicar em **Enviar** em arquivos desatualizados quando a âncora estiver atrás da `main` (evita reverter PRs de outros devs).
- [ ] **Nunca** sobrescrever `lib/i18n/dictionaries.ts` ou `lib/i18n/types.ts` sem conferir se há chaves novas nos dois lados (`pt-BR`, `en-US`, `es-ES`).
- [ ] **Nunca** rodar `tsc`, `eslint` e `vitest` pesados em paralelo no mesmo turno (pode estourar timeout/RPC do container).
- [ ] **Nunca** colar `GITHUB_TOKEN` ou segredos no chat ou em arquivos versionados.
- [ ] Preservar `firebase-applet-config.json` e `.env*`.

---

## 5. Prompt pronto para abrir um novo chat

Copie e cole quando abrir uma nova conversa e quiser sincronizar:

```text
Antes de fazer qualquer Pull, Push ou ajuste de sincronização com o GitHub, leia /docs/github-sync-playbook.md e siga exatamente o fluxo documentado lá (nunca use o Pull do painel para sobrescrever arquivos existentes; aplique via ferramentas do agente e atualize /.github-sync-anchor.json).
```

---

## 6. Fluxo de branches `develop` → `main` (Promoção para Produção)

1. **Configuração das variáveis no servidor:**
   - `GITHUB_BASE_BRANCH="develop"` (branch diária de trabalho)
   - `GITHUB_PROD_BRANCH="main"` (branch estável de produção)
2. **Trabalho diário:**
   - Todo push/PR no painel **GitHub & Sync** vai para `develop`.
   - O CI (`.github/workflows/ci.yml`) valida `tsc`, `eslint`, `vitest` e `next build` em `develop` e `main`.
3. **Promoção para produção sem sair do painel:**
   - No card **Promoção para Produção** (topo da aba **GitHub & Sync**):
     - Se `develop` ainda não existir, clique em **Criar branch develop**.
     - Quando houver commits prontos em `develop`, clique em **Abrir PR (develop → main)**.
     - Com o CI verde e revisado, escolha **Merge commit** ou **Squash merge** e clique em **Fazer merge na main** (com confirmação inline).
   - Se a `main` estiver conectada ao Cloud Run / Vercel, o merge aciona automaticamente o deploy de produção.
   - *(Regras `firestore.rules` continuam tendo deploy separado quando alteradas.)*

