# Auditoria do GitHub Sync & Prompt de Evolução das Regras (`modules/github-sync`)

> **Contexto observado:** Comparação contra `main@25f038d` exibindo `+10 adicionados · ~29 modificados · -33 removidos · 467 inalterados` (`61 selecionado(s)` no modo Pull, com `VERSION.json` travado como `Protegido` e `33` arquivos novos vindos do pacote `modules/github-sync/*`).

---

## Parte 1 — Levantamento Técnico do Que Ocorreu

1. **`VERSION.json` gera loop infinito de divergência (`Protegido` + SHA-1 sempre diferente)**
   - Em `lib/server/githubSync.ts`, `version.json` está incluído em `PULL_PROTECTED_EXACT_FILES` (junto de `firebase-applet-config.json` e `firebase_applet_config.xml`).
   - Por isso, no comparador (`GitHubSyncTab.tsx`), `VERSION.json` aparece sempre com cadeado **`🔒 Protegido`**, com o checkbox desabilitado.
   - Além disso, ao concluir o pull, `pullGitHubSyncChanges` tenta reescrever `VERSION.json` localmente usando `syncedAtIso: new Date().toISOString()` e `syncSource: "github_pull:<email>"`. Mesmo que exista um `VERSION.json` no repositório remoto, os campos de timestamp/autor geram um conteúdo diferente — logo, o **SHA-1 nunca bate com `main`**, fazendo `VERSION.json` reaparecer como `modified` ou `deleted` em toda nova comparação.
   - Outro detalhe: o fluxo de **Push/PR** (`publishGitHubSyncChanges`) não cria nem atualiza `VERSION.json`, deixando o workspace sem âncora real do último commit sincronizado.

2. **Comparação 2-vias (`Local vs Remoto`) mistura mudanças locais com atualizações do repositório**
   - `computeInternalDiff` compara apenas `localSha1` vs `remoteSha1`, sem consultar o commit ancestral comum (`baseCommit` / `VERSION.json`).
   - No estado atual (`main@25f038d`), existem mudanças feitas no AI Studio que ainda não foram enviadas para o GitHub (`+10` arquivos novos e parte dos `~29` modificados) misturadas com o novo pacote `modules/github-sync/*` que veio do remoto (`-33` removidos no diff de push / `+ Baixar` no modo pull).
   - Como não há classificação 3-vias (*Ancestral × Local × Remoto*):
     - No modo **Pull**, `added` (`Apenas locais`) fica desmarcado por padrão e os arquivos `modified` viram **`~ Sobrescrever`** (com risco de apagar código local recente caso o usuário deixe marcado).
     - Se o usuário desmarcar arquivos locais ou mantiver alterações próprias, na próxima comparação todos eles voltam a aparecer — passando a impressão de que o download não teve efeito.
     - Ao recarregar a página após o pull, `syncDirection` reseta para `'push'`, exibindo os mesmos caminhos sob a ótica invertida.

3. **Persistência efêmera no container do AI Studio + HMR desativado**
   - `/api/github-sync/pull` grava os arquivos diretamente no disco do container via `fs.writeFile`.
   - No runtime do AI Studio Build, escritas em disco feitas por rotas Next.js em tempo de execução não atualizam o snapshot persistente da IDE: quando o container hiberna, reinicia ou re-hidrata (como observado entre `15:17 UTC` e `15:23 UTC`, quando `tests/lib/githubSyncEngine3Way.test.ts` e outros arquivos baixados voltaram ao snapshot anterior), as alterações feitas pelo pull são perdidas e reaparecem como pendentes na próxima comparação.
   - Como o HMR fica desativado no preview, mesmo quando os arquivos permanecem em disco no container, código `.ts`/`.tsx` novo ou alterado exige reinício do `next dev` + hard reload (`Ctrl+Shift+R`) para passar a valer no navegador.

4. **Falsos positivos por diferença de quebra de linha (`CRLF` vs `LF`)**
   - `computeGitBlobSha1` compara bytes exatos. Arquivos comitados com `CRLF` no Windows vs `LF` no container Linux divergem no SHA-1 e aparecem como `modified` mesmo sem alteração funcional.

---

## Parte 2 — Planejamento Passo a Passo

- [ ] **Passo 1 — Corrigir o papel e o armazenamento do `VERSION.json` (Âncora fora do conflito do Git)**
  - Separar o conceito de **âncora local de sincronização** (ex.: `.github-sync-state.json` ignorado pelo repo ou `VERSION.json` gerenciado fora do diff) do `VERSION.json` versionado no repositório (caso o projeto queira manter um `VERSION.json` no Git).
  - Nunca exibir a âncora interna de sync como arquivo `Protegido` pendente no diff, **ou** se `VERSION.json` for versionado, removê-lo da lista de escrita automática com `syncedAtIso` divergente e usar um arquivo local ignorado (`.sync-anchor.json` em `.gitignore` / `isIgnoredRepoPath`) para guardar `{ commitHash, treeSha, fileShasByPath }`.
  - Atualizar essa âncora local tanto no **Pull** quanto no **Push direto / PR mergeado**.

- [ ] **Passo 2 — Integrar e ativar o Motor 3-Vias (`githubSyncEngine3Way`) na comparação e no Pull**
  - Ao comparar contra `branch` remota, buscar a árvore do commit-âncora (`baseTreeSha`) além da árvore local e da árvore remota (`remoteTreeSha`).
  - Classificar cada arquivo de forma inequívoca em 5 categorias:
    1. `remote_only_new` / `remote_only_update` (só mudou no GitHub → seguro baixar/atualizar).
    2. `local_only_new` / `local_only_update` (só mudou no workspace → pronto para Push/PR, **nunca** marcado para sobrescrever no Pull).
    3. `both_modified_conflict` (mudou nos dois lados desde a âncora → exige revisão explícita no `FileDiffModal`, com opção de merge/escolher lado/backup automático antes de aplicar).
    4. `both_identical` (inalterado ou convergido para o mesmo conteúdo).
    5. `protected_env` (`firebase-applet-config.json`, etc. → oculto ou filtrado fora do contador de pendências normais, em seção própria de "Configurações locais preservadas").

- [ ] **Passo 3 — Normalização opcional/aviso de `CRLF` vs `LF` + Diff por arquivo antes do Pull/Push**
  - No cálculo de divergência de texto, detectar quando `localBuf` e `remoteBuf` diferem **apenas** em `\r\n` vs `\n`, sinalizando com badge `Somente EOL (CRLF/LF)` (ou ignorando na seleção padrão de Pull).
  - Integrar o `FileDiffModal` já previsto no módulo `modules/github-sync/react` para inspeção linha a linha antes de aprovar qualquer sobrescrita ou conflito.

- [ ] **Passo 4 — Preservar o estado da UI após Pull e exibir resumo pós-sincronização real**
  - Persistir `syncDirection` (`pull` / `push`) em `sessionStorage` ou manter o resultado pós-pull sem confundir o usuário com reset silencioso para `push`.
  - Após concluir um Pull bem-sucedido, disparar automaticamente uma **revalidação do diff** (ou exibir os contadores atualizados: `0 atualizações pendentes no remoto` vs `X alterações locais aguardando Push`), deixando explícito o que já foi baixado e o que é trabalho local a enviar.

- [ ] **Passo 5 — Blindagem específica para o runtime do AI Studio (Efemeridade + Sem HMR)**
  - Exibir alerta explícito no painel de **Pull** quando `environment === 'development'` rodando em container efêmero:
    - Informar que arquivos gravados em runtime via API podem ser perdidos se o container reiniciar antes de um commit/export na plataforma;
    - Sempre gerar backup pré-pull (`BackupsPanel`) dos arquivos modificados localmente antes de sobrescrever;
    - Oferecer opção de **exportar pacote `.zip` / `.patch`** com os arquivos baixados (ou lista exata de caminhos) como plano B caso o usuário queira aplicar via editor/AI Studio;
    - Quando `requiresRestart === true`, exibir instrução clara de **reiniciar o dev server + `Ctrl+Shift+R`** antes de testar as telas alteradas.

- [ ] **Passo 6 — Testes automatizados obrigatórios**
  - Testar ciclo completo: `Âncora v1 → modificação local em A + modificação remota em B + modificação concorrente em C → Comparar (3 vias) → Pull aplica apenas B (preserva A e sinaliza conflito em C) → Nova comparação imediatamente mostra 0 pendentes de Pull e apenas A/C pendentes de Push`.
  - Testar que `VERSION.json` / âncora local e `firebase-applet-config.json` não geram falso positivo eterno de pendência após o Pull.

---

## Parte 3 — Prompt Pronto para Enviar ao Desenvolvedor Responsável (`.md`)

````markdown
# Tarefa: Evolução das regras do GitHub Sync (`modules/github-sync`) — Comparação 3-vias, Âncora de Versão e Segurança no AI Studio

## Contexto do Problema Atual
Em produção de uso no ambiente de desenvolvimento (AI Studio), identificamos 4 falhas no fluxo atual de comparação e Pull do GitHub Sync (observadas ao comparar o workspace com `main@25f038d`, onde havia `+10` arquivos locais novos, `~29` modificados e `-33` arquivos novos no remoto, incluindo `modules/github-sync/*` e `VERSION.json`):

1. **`VERSION.json` entra em loop permanente no diff:**
   - Atualmente `version.json` está marcado em `PULL_PROTECTED_EXACT_FILES` (aparece como `Protegido` e desabilitado na lista), mas ao mesmo tempo o backend tenta gerar/atualizar `VERSION.json` com `syncedAtIso` e `syncSource` dinâmicos.
   - Resultado: quando `VERSION.json` existe no remoto (ou diverge do hash), ele nunca pode ser baixado e nunca bate o SHA-1 com `main`, aparecendo eternamente como arquivo pendente na comparação.
   - Além disso, o fluxo de Push/PR não atualiza nenhuma âncora local.

2. **Comparação 2-vias (`Local vs Remoto`) mistura mudanças locais com novidades do repositório:**
   - Sem ancestral comum (`baseCommit`), o comparador não diferencia "arquivo alterado localmente para subir" de "arquivo atualizado no GitHub para baixar".
   - No modo Pull, arquivos locais alterados caem em `Sobrescrever`, gerando risco de perda de trabalho local ou fazendo o usuário desmarcá-los — o que faz os mesmos arquivos reaparecerem na comparação seguinte como se o Pull não tivesse funcionado.
   - Ao recarregar após o Pull (necessário pois o ambiente tem HMR desativado), a direção volta para `push`, reforçando a impressão de que nada mudou.

3. **Falsos positivos de `CRLF` vs `LF`:**
   - Comparação estrita por SHA-1 marca arquivos com código idêntico como `modified` quando há diferença apenas de fim de linha entre commits do Windows e o container Linux.

4. **Comportamento em container efêmero (AI Studio):**
   - Alterações gravadas em runtime por `fs.writeFile` no `/api/github-sync/pull` podem ser revertidas se o container reiniciar/re-hidratar entre a operação e o próximo snapshot da IDE, e mudanças `.ts`/`.tsx` não refletem no navegador sem reinício do servidor + hard reload (`Ctrl+Shift+R`).

---

## O Que Deve Ser Implementado (Novas Regras)

### 1. Âncora de Sincronização Desacoplada do Diff (`baseCommit`)
- Substitua a dependência de `VERSION.json` visível no repositório por uma âncora local dedicada e ignorada no diff/push/pull (ex.: `.github-sync-anchor.json`, incluído em `.gitignore` e `isIgnoredRepoPath`), armazenando:
  - `repository`, `branch`, `commitHash`, `treeSha`, `syncedAtIso`, `syncSource` e opcionalmente o mapa de `baseBlobs` (`path -> sha1`) do último estado sincronizado.
- Caso `VERSION.json` exista no repositório remoto por escolha do time, **não** sobrescreva timestamps dinâmicos nele nem o deixe como item permanente de pendência fantasma: ou trate `VERSION.json` como arquivo versionado normal (baixável no Pull), ou remova `VERSION.json` do repositório usando apenas a âncora ignorada `.github-sync-anchor.json`.
- Atualize a âncora local automaticamente ao concluir **Pull** e ao concluir **Push direto** (e ofereça ação/detecção pós-merge de PR).
- Mova `firebase-applet-config.json` / `firebase_applet_config.xml` para uma seção separada ("Arquivos de ambiente preservados") para não poluir a lista nem o contador de pendências acionáveis.

### 2. Ativar Comparação e Merge em 3 Vias (`Ancestral × Local × Remoto`)
- Integre completamente o motor 3-vias (`modules/github-sync` / `githubSyncEngine3Way`) nas rotas `/api/github-sync/diff` e `/api/github-sync/pull`:
  - Busque a árvore do `baseCommit` (da âncora local) junto da árvore local e da árvore remota atual.
  - Classifique cada alteração em categorias claras:
    - **Atualização do GitHub (seguro baixar):** inalterado localmente desde a âncora, alterado/criado/removido no remoto. Selecionado por padrão no modo **Pull**.
    - **Alteração local (seguro enviar):** alterado/criado localmente desde a âncora, inalterado no remoto. **Nunca** marcado por padrão no Pull; exibido como pendente de **Push**.
    - **Conflito (alterado em ambos os lados):** exige resolução explícita do usuário no `FileDiffModal` (ver diff lado a lado, escolher manter local, aceitar remoto ou aplicar merge 3-vias quando sem sobreposição), com backup automático antes de gravar (`BackupsPanel`).
  - Se não houver âncora local ainda (primeiro uso), exibir aviso claro de "Sem commit-base registrado — comparação 2-vias ativa" e oferecer botão para fixar a âncora ou baixar apenas arquivos inexistentes localmente (`+ Baixar`) sem sobrescrever mudanças locais por padrão.

### 3. Revalidação Imediata Pós-Pull e Preservação de Direção na UI
- Após concluir `POST /api/github-sync/pull`:
  - Não deixe a UI apenas com `diff = null` e reset silencioso de direção ao recarregar.
  - Persista a aba/direção ativa (`pull` vs `push`) na sessão e execute nova consulta de status/diff separando claramente:
    - `0 alterações remotas pendentes para baixar`
    - `N alterações locais pendentes para enviar ao GitHub` (para que o usuário veja imediatamente que o Pull funcionou e o que restou no diff é apenas trabalho local ainda não publicado).

### 4. Detecção de Diferença Apenas de Fim de Linha (`CRLF` / `LF`)
- Quando `localSha1 !== remoteSha1` em arquivos de texto, verifique se os buffers normalizados (`\r\n` → `\n`) são idênticos.
- Sinalize esses casos com tag visual **`Somente EOL (CRLF/LF)`** e deixe-os desmarcados por padrão para evitar ruído em comparações e PRs.

### 5. Segurança de Backup, Locks e Avisos de Runtime
- Garanta criação automática de snapshot local (`BackupsPanel`) antes de qualquer sobrescrita no Pull, permitindo rollback rápido se necessário.
- Mantenha bloqueio de escrita concorrida (`LocksPanel`) durante Pull/Publish.
- Quando `pull` aplicar arquivos `.ts`, `.tsx`, `next.config.*` ou `package.json`, exiba banner destacado avisando que, em ambientes sem HMR (como AI Studio preview), é obrigatório **reiniciar o servidor dev e fazer hard reload (`Ctrl+Shift+R`)**, além de alertar sobre persistência caso o container seja reiniciado antes do próximo snapshot da IDE.

---

## Critérios de Aceitação & Testes Obrigatórios
1. **Sem loop de `VERSION.json`:** Após concluir um Pull completo, uma nova comparação imediata não pode listar `VERSION.json` (nem a âncora de sync) como pendência eterna.
2. **Separação Pull vs Push:** Com alteração local em `ArquivoA.ts` e atualização remota em `ArquivoB.ts`, o modo Pull deve pré-selecionar **apenas** `ArquivoB.ts`, preservar `ArquivoA.ts` intacto e, após o Pull, mostrar `0` itens para baixar e apenas `ArquivoA.ts` para enviar.
3. **Conflito real:** Se `ArquivoC.ts` mudou no local e no remoto desde a âncora, deve ser classificado como **conflito**, abrir preview no `FileDiffModal` e gerar backup antes de sobrescrever.
4. **EOL:** Arquivo diferindo apenas em `CRLF` vs `LF` deve ser identificado como `Somente EOL` e não poluir a seleção padrão.
5. **Cobertura de testes:** Atualizar/manter testes unitários e de componente cobrindo o motor 3-vias, criação/atualização da âncora, proteção de arquivos de ambiente e fluxo completo da UI.
````
