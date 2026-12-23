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

1. **Ler a âncora atual:** abrir `/.github-sync-anchor.json` e anotar `commitHash` atual (ex.: `1608746`).
2. **Consultar o `HEAD` remoto e o diff (somente leitura):**
   - Consultar `https://api.github.com/repos/PCPedroso/tibia-hunt-lab/commits/main` e `compare/<baseSha>...<headSha>` (o repositório é público; **nunca** peça nem exponha `GITHUB_TOKEN`).
   - Listar apenas os arquivos modificados/adicionados/removidos entre a âncora e o `HEAD` remoto.
3. **Classificar cada arquivo antes de alterar:**
   - **Sem mudança local** → aplicar a versão remota exata (conferindo Git blob SHA-1).
   - **Com mudança nos dois lados** (ex.: `lib/i18n/dictionaries.ts`, `lib/i18n/types.ts`) → **nunca** sobrescrever; fazer *merge* cirúrgico preservando as duas frentes.
   - **Arquivos exclusivos locais / WIP** → não tocar.
   - **`package.json` / `next.config.ts` / regras de segurança** → mostrar o diff antes se houver mudança sensível.
4. **Gravar de forma persistente no snapshot do AI Studio:**
   - Para arquivos de texto (`.ts`, `.tsx`, `.css`, `.json`, `.md`), **preferir ferramentas do agente (`write_to_file`, `replace_file_content`, `multi_replace_file_content`)** para garantir persistência no snapshot interno.
   - Para arquivos binários (ex.: imagens em `public/`), baixar com verificação de Git blob SHA-1.
5. **Atualizar a âncora (`/.github-sync-anchor.json`) via `write_to_file`:**
   - Atualizar `commitHash`, `shortHash`, `treeSha`, `commitDateIso`, `commitMessage`, `syncedAtIso` e `syncSource` (`"github_anchor_adopt:agent-sync"`) apenas quando a árvore estiver realmente alinhada ao `HEAD` remoto (remover `fileBaseShas`, `partialPullTargetSha` e `partialPullFileCount` antigos).
6. **Validar em sequência (evitar rodar vários comandos pesados em paralelo):**
   - Conferir SHA-1 dos arquivos trazidos do remoto.
   - Rodar `timeout 90 ./node_modules/.bin/tsc --noEmit`.
   - Rodar ESLint apenas nos arquivos alterados.
   - Rodar apenas os testes relevantes (`vitest run --no-file-parallelism <arquivos>`).
   - Se houver mudança estrutural/import novo, rodar build de produção (`compile_applet`).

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
