# Tibia HuntLab — Arquitetura, Ferramentas & Registro de Decisões (ADRs)

Este documento registra as ferramentas desenvolvidas, os fluxos de dados entre abas e todas as decisões arquiteturais consolidadas do **Tibia HuntLab**.  
**Regra de Governança:** Antes de implementar qualquer nova solicitação ou alteração, validar explicitamente se há conflito ou impacto com os ADRs abaixo. Caso exista atrito (ex.: limite de visitante vs. vínculo obrigatório de simulação), avaliar e propor a solução harmônica em conjunto antes de alterar comportamentos existentes.

---

## 1. Mapa de Ferramentas & Telas

| Rota / Aba | Componente Principal | Objetivo & Entradas/Saídas | Persistência |
| :--- | :--- | :--- | :--- |
| **Início** (`home`) | `components/DecisionHub.tsx` | Hub de decisão rápida: seleção de vocação (`MS`, `ED`, `EK`, `RP`, `EM`), calibração de servidor (`Tibia Global 100%`, `RubinOT`, `Personalizado`), KPIs de custo de poção e rotação ativa, fluxo guiado em 3 passos. | `thl-ui-prefs-v1` + Firestore (`workspace/state`) |
| **Suprimentos** (`potions`) | `components/SuppliesLab.tsx` | Calculadora unitária de lote, tabela comparativa NPC vs. Market (`GP/Mana`, `GP/Vida`, `Pts/oz`), simulador de carga/cap e criação de poções customizadas. | `rubinot-potion-lab-v1` + `simulations` (`tool: 'supplies'`) |
| **Dano & Rotação** (`spells`) | `components/SpellDamageCalculator.tsx` | **Bloco A** (Atributos do personagem, armas/imbuements, crit/wheel, escala do servidor, mitigação e matriz elemental 4×2 + cenários de pull), **Bloco B** (Tabela auditável de magias/runas com DPS e GP/1k), **Bloco C** (Simulador RTC Caster 0ms / Ciclo Fixo com prioridades e conflitos de cooldown). | `rubinot-combat-stats-v1`, `thl-combat-rotation-draft-v1` + `simulations` (`tool: 'combat'`) |
| **Equipamentos** (`equipment`) | `components/EquipmentBuilder.tsx` | Paperdoll interativo com os 10 slots, níveis de tier/imbuement, bônus consolidados, custo/h de consumíveis e recomendador de próximo upgrade (com alternância de sprites via `UserSettings`). | `thl-equipment-loadouts-v1`, `thl-equipment-recommender-prefs-v1` |
| **Avaliador de Hunt** (`hunt`) | `components/HuntEvaluator.tsx` | Cruza XP Bruta/h, Loot/h e extras com custo real de rotação/poções. Suporta seleção de build salva do RTC Caster (`linkedCombatSimId`), presets de hunt e autonomia de Cap (oz). | `thl-hunt-draft-v1` + `simulations` (`tool: 'hunt'`) |
| **Relatórios Reais** (`reports`) | `components/RealReportsHub.tsx` | Importação de sessões do Hunt Analyser (`.json`/`.txt`), normalização horária pela duração exata, enriquecimento opcional com Supply/Impact Analyser (texto ou manual), auditoria de custos unitários e comparativo com composições do RTC Caster. | `thl-real-reports-v1` + `simulations` (`tool: 'reports'`) |
| **Fontes & Fórmulas** (`sources`) | `components/CalculationSources.tsx` | Referências auditáveis (TibiaWiki Fandom, TibiaWiki BR, OpenTibiaBR/Canary e parâmetros de calibração RTC). | Estático |
| **Configurações** (`settings`) | `components/SettingsView.tsx` | Centraliza preferência de sprites dos itens (`Personalizado do App` vs `Padrão do Tibia`), formato de ouro (`GP`), padrões de calculadoras/recomendador, auto-sync opcional de equipamentos e diagnóstico/limpeza de cache local. | `thl-user-settings-v1` (cache local; sync BD exige **Pro+** — ADR-10) |

---

## 2. Registro de Decisões Arquiteturais (ADRs)

### ADR-01 — Vocações Oficiais e Abreviaturas
- **Decisão:** Utilizar as 5 vocações com rótulo completo em cabeçalhos/menus e iniciais padronizadas nos cartões e tabelas compactas:
  - **MS** — Master Sorcerer
  - **ED** — Elder Druid
  - **EK** — Elite Knight
  - **RP** — Royal Paladin
  - **EM** — Exalted Monk (incluído integralmente no catálogo de magias, fórmulas de Fist/ML/Weapon Atk, avatares e filtros).
- **Arquivos-chave:** `lib/spells.ts`, `lib/realReports.ts`, `firestore.rules`.

### ADR-02 — Modelo de Planos, Cotas e Persistência Híbrida
- **Decisão:**
  - **Visitante (sem login):** Sem personagens/simulações na nuvem. Trabalha em cache local (`localStorage`). **Limite explícito de 1 Relatório Real de Hunt** no modo visitante (sem comparador lado a lado entre dois relatórios); ao tentar adicionar o 2º relatório (ou demo adicional), orientar que é possível adicionar mais fazendo login gratuito ou adquirindo um plano.
  - **Gratuito (`free`):** 1 personagem na nuvem e **1 simulação salva por ferramenta** (`supplies`, `combat`, `hunt`, `reports` — 4 no total), além de 1 relatório temporário não persistido em Relatórios Reais, que é sempre o mais antigo deslocado pelo mais novo (ver ADR-09).
  - **Pro (`pro`):** 5 personagens na nuvem e **25 simulações por ferramenta** (100 no total), além de comparador lado a lado permanente. Com a cota cheia, o novo relatório substitui o mais antigo mediante confirmação (ADR-09).
  - **Elite (`elite`):** 15 personagens na nuvem e **100 simulações por ferramenta** (400 no total).
- **Validação:** Regras rígidas no Firestore (`firestore.rules`) e guardas no workspace (`components/PotionLabWorkspace.tsx`, `lib/plans.ts`).

### ADR-03 — Remoção de Leitura por Imagem (OCR) na Importação de Relatórios
> **Substituído pelo ADR-11** (leitura de prints nativos dos Analysers e remoção da Colagem de Texto). Mantido como histórico.

- **Decisão:** O modal **Importar Relatório do Hunt Analyser** (`RealReportsHub.tsx`) **não possui** opção de upload/leitura por imagem (OCR) para Supply & Impact Analyser.
- **Formas suportadas:**
  1. **Hunt Analyser (Base):** Upload/drop de arquivo `.json` ou `.txt`, ou colagem direta de texto/JSON.
  2. **Supply & Impact Analyser (Dados Extras / Plus):** Apenas **Colar Texto** (parser determinístico `parseSupplyAndDamageText`) e **Campos Manuais** (preenchimento direto).

### ADR-04 — Normalização pela Duração Exata em Sessões Curtas
- **Decisão:** Sessões curtas (ex.: 10–13 minutos) têm distorções nas projeções horárias do cliente (`Damage/h`, `Supplies/h`). O sistema calcula `durationSeconds` entre `sessionStart` e `sessionEnd` (ou fallback `Session length`) e projeta todas as métricas por hora multiplicando o valor bruto da sessão por `3600 / durationSeconds`, preservando o valor bruto reportado pelo jogo como referência auditável.
- **Arquivos-chave:** `lib/realReports.ts` (`computeSessionDurationSeconds`, `normalizeHuntReport`).

### ADR-05 — Snapshot Completo do Bloco A + Custos Separados em `CombatSimPayload`
- **Decisão:** Ao salvar uma simulação em **Dano & Rotação**, além da rotação/matriz/RTC slots, o payload armazena `characterSnapshot` (todos os campos de **Bloco A · Personagem & Criatura**: vocação, level, ML, melee/fist, distance, weapon attack, modo elemental de EK, crit, wheel bonus, escala do servidor, poção de referência) e os custos separados `manaGpPerHour` e `runeGpPerHour`.
- **Justificativa:** Sem o `characterSnapshot`, simulações antigas mudavam de resultado sempre que o usuário trocava o personagem ativo no workspace, inviabilizando o cruzamento fiel com o **Avaliador de Hunt** e com os **Relatórios Reais de Hunt**.
- **Compatibilidade retroativa:** Simulações legadas sem `characterSnapshot` recebem fallback explícito para `combatStats` ativo com aviso na UI (`buildSnapshotFallback`).

### ADR-06 — Vínculo Obrigatório de Composição na Criação de Relatório Real de Hunt
- **Decisão:** Todo Relatório Real de Hunt adicionado (`create` ou `carregar exemplo`) deve nascer vinculado a uma composição de **Dano & Rotação** contendo **Bloco A · Personagem & Criatura** + **RTC Caster** (ou Ciclo Fixo equivalente).
- **Resolução de Conflito com ADR-02 (Visitante / Gratuito sem build salva em Combate):**
  - Visitantes não têm acesso a slots salvos de `Combat` na nuvem, e usuários Gratuitos podem ainda não ter salvo uma build de `Combat`. Exigir apenas simulações salvas em nuvem bloquearia a entrada de relatórios por visitantes.
  - **Solução adotada:** Ao importar um relatório, o usuário escolhe entre:
    1. Uma **Simulação de Combate salva** (`combatSims`), ou
    2. A **Composição Atual (Dano & Rotação)** ativa no momento (`combatStats` + rascunho persistido do RTC Caster em `thl-combat-rotation-draft-v1`).
  - O relatório persiste o `linkedCombatSnapshot` (`CombatSimPayload` completo), `linkedCombatTitle` e, quando aplicável, `linkedCombatSimId`, garantindo auditoria exata da condição do personagem no momento em que o relatório foi registrado.

### ADR-07 — Troca Posterior de Composição com Aviso de Distorção
- **Decisão:** Na aba **Comparar Simulações** de `RealReportsHub.tsx`, o usuário pode trocar a composição/build comparada posteriormente (tanto pelo seletor quanto pelo gráfico comparativo de builds do RTC Caster).
- **Proteção contra interpretação incorreta:** Ao trocar para outra composição após a importação (`linkedCombatChanged: true`), a UI exibe um **aviso explícito de risco de distorção**, alertando que eficiência de DPS, desvio elemental e custo/h podem ficar distorcidos caso os atributos do **Bloco A** ou a rotação do **RTC Caster** não correspondam à condição real do personagem durante aquela hunt. O snapshot original capturado na importação é preservado e pode ser restaurado em 1 clique.

### ADR-08 — Evolução Futura (Extensibilidade Planejada)
- **Contexto:** Dados granulares adicionais do Hunt Analyser (como análise individualizada por quantidade/tipo de criaturas abatidas, impacto por monstro, XP/h por pull etc.) serão incorporados em iterações futuras. Estruturas de relatório (`RealHuntReport`) e regras do Firestore devem manter compatibilidade para novos campos opcionais sanitizados.

### ADR-09 — Rotação de Relatórios com Cota Cheia: o Mais Novo Fica, o Mais Antigo Sai
- **Regra geral:** com a cota salva cheia, o relatório **mais novo** sempre assume o slot salvo e o **mais antigo** é quem sai. Vale só para usuários **logados**; visitantes seguem o ADR-02 (1 relatório local, sem slot temporário, sem esta rotação). A lógica pura está em `lib/reportOverflow.ts` (`resolveReportOverflow`, `pickOldestReport`).
- **Gratuito (`free`, cota 1):**
  1. 1º relatório: salvo na nuvem normalmente.
  2. 2º relatório (`free-demote`): o novo é salvo no slot (atualização de `payload`, sem mudar o schema) e o 1º é **rebaixado para memória de sessão**, com contagem de **30 minutos** (`TEMP_REPORT_TTL_MS`). Cronômetro regressivo `MM:SS` na lista e no inspetor.
  3. 3º relatório com o anterior ainda em contagem (`free-discard-and-demote`): o relatório em contagem é **apagado na hora**; o salvo (2º, agora o mais antigo) entra na contagem de 30 min; o 3º fica salvo. A regra se repete indefinidamente: sempre 1 salvo + no máximo 1 em contagem.
  4. O relatório em contagem **nunca** é gravado no Firestore nem em `localStorage`. Recarregar a página, sair da conta ou chegar a 0:00 o remove, e o aviso deve informar isso. Ele só existe para liberar o Comparador Lado a Lado temporariamente.
- **Pro/Elite (`replace-oldest`):** sem contagem de tempo. Com a cota cheia, o novo relatório **substitui o salvo mais antigo**, após confirmação que **nomeia** o relatório que será excluído. Justificativa: no jogo a informação mais recente é a mais relevante (o personagem evolui de level), e as comparações só fazem sentido com o "agora". Um relatório temporário já existente (ex.: usuário que fez upgrade) apenas expira normalmente.
- **Aviso obrigatório antes de agir:** toda importação (importar, colar ou carregar exemplo) que dispare a rotação abre antes um diálogo de confirmação (`alertdialog`) com texto específico para cada caso; cancelar não altera nada. Há também banner informativo na tela e aviso dentro do modal de importação.
- **Falha de gravação:** se a atualização do slot na nuvem falhar, o estado local é revertido (relatório salvo restaurado e contagem desfeita) para não perder o relatório deslocado.
- **Schema/regras:** nenhuma mudança em `firestore.rules`, `workspaceSync.ts` ou blueprint. A substituição usa a atualização já permitida de `title`, `characterSlotId`, `characterName`, `summaryMetric`, `payload`.
- Todo relatório, inclusive o que entra em contagem, respeita o **ADR-06** (vínculo obrigatório com Bloco A + RTC Caster).

### ADR-10 — Área de Configurações Personalizadas (`UserSettings`), Estilo de Sprites e Gate Pro+ no BD
- **Decisão:**
  1. **Escopo de `itemSpriteStyle` (`'custom' | 'tibia'`):** Controla exclusivamente os **itens** (todos os 1.313 equipamentos nos 10 slots e poções em tabelas, seletores, Paperdoll e calculadoras). A arte da moldura e do fundo do Paperdoll (`paperdoll-frame.jpg`, `slot-bg.jpg`) permanece sempre inalterada. Quando `'tibia'` está ativo e `originalSpriteUrl` existe, o selo discreto `S/ arte` é ocultado.
  2. **Preferências centralizadas (`lib/userSettings.ts`, chave `thl-user-settings-v1`):**
     - `itemSpriteStyle`: `'custom'` | `'tibia'` (padrão `'custom'`)
     - `goldFormat`: `'compact'` | `'exact'` (padrão `'compact'`)
     - `autoSyncEquipmentBonuses`: `boolean` (**padrão `false`**, opt-in para não sobrescrever edições manuais em *Dano & Rotação*)
     - `defaultRecommenderFocus`: `'defense' | 'attack' | 'healing'` (padrão `'defense'`)
     - `defaultRecommenderPlaystyle`: `'solo' | 'party'` (padrão `'solo'`)
     - `defaultKnightWeaponClass`: `'sword' | 'axe' | 'club'` (padrão `'sword'`)
     - `defaultSupplyPriceSource`: `'npc' | 'market'` (padrão `'npc'`)
     - `defaultRtcHumanDelaySec`: `0..2` (padrão `0`)
     - `defaultHuntMinutes`: `15..480` (padrão `60`)
  3. **Convivência com sync Free atual (`uiPrefs`):** O `workspace/state` atual continua sincronizando `theme`, `serverPreset`, `locale`, `animatedCover` e `sidebarCollapsed` para contas `free`, sem regressão.
  4. **Regra de persistência atual vs. ativação futura dos planos (OBRIGATÓRIO ao lançar Pro/Elite):**
     - **Nesta etapa:** Nenhuma alteração em `firestore.rules` ou `firebase-blueprint.json`; `UserSettings` permanece restrito ao cache do navegador (`localStorage`), com aviso explícito na UI de **Configurações** informando que salvar/sincronizar no banco de dados requer **Pro ou Elite**.
     - **Quando os planos forem efetivados:** Implementar em conjunto:
       1. Estender `firebase-blueprint.json` e `firestore.rules` com `userSettings` (ex.: documento `users/{uid}/settings/preferences` ou campo `userSettings` em `workspace/state`), validando `hasOnly([...])` para todos os campos de `UserSettings` e exigindo `planTier(userId) in ['pro', 'elite']` para persistência em nuvem.
       2. Integrar `canSyncUserSettingsToCloud(plan.tier)` em `lib/firebase/workspaceSync.ts` para ler/gravar e mesclar `thl-user-settings-v1` com o Firestore apenas quando `plan.tier` for `'pro'` ou `'elite'`, mantendo fallback local somente-leitura/cache para `'visitor'` e `'free'`.
       3. Atualizar o banner de `components/SettingsView.tsx` e o plano detalhado em `docs/user-settings-plan.md` indicando status ativo de sync na nuvem para Pro/Elite.

### ADR-11 — Leitura de Prints Nativos dos Analysers (substitui o ADR-03)
- **Contexto:** o ADR-03 removeu a leitura por imagem porque o cliente impedia a captura de tela pelo teclado. O cliente passou a oferecer **captura nativa** (PNG, tela inteira, sem opção de região), e a **Colagem de Texto** se mostrou pouco confiável (texto colado errado/incompleto).
- **Decisão:** o modal **Importar Relatório do Hunt Analyser** aceita um **print nativo** (colar com Ctrl+V, arrastar ou escolher arquivo) para os dados extras: **Supply**, **Impact**, **Loot** e **Input Analyser** (o painel do **Hunt Analyser** presente no print serve só de conferência). A **Colagem de Texto** e `parseSupplyAndDamageText` saem da interface; **Campos Manuais** permanecem como correção. Relatórios já salvos com `sourceMode: 'text'` continuam válidos.
- **Como lê:** 100% **local e determinístico** (`lib/analyserImage.ts`): os painéis têm tamanho e fonte bitmap fixos, então a leitura é por comparação exata de glifos e ícones (sem escala). **Nenhuma IA/OCR externo e nenhum envio da imagem**: o print contém chat com nomes de terceiros e é processado só no navegador, descartado após a leitura e **nunca persistido** (nem Firestore, nem `localStorage`), em linha com o ADR-09. O que não casa vira erro explícito, nunca um valor chutado.
- **Validações cruzadas obrigatórias** (`validateAnalyserCapture`): soma dos tipos de dano = Total; percentuais ≈ 100%; Loot − Supplies = Balance; Gold Value (Supply/Loot) = Hunt Analyser (tolerância 2 gp: o jogo mostra 1 gp de diferença às vezes); valor por hora × duração coerente com a sessão. Erros bloqueiam o salvamento da leitura; avisos são exibidos na revisão.
- **Valores "por hora" do cliente não são verdade** (ADR-04): são lidos apenas para validar. Tudo é recalculado pela duração.
- **Revisão obrigatória:** o usuário confere (e pode editar) todos os valores lidos antes de aplicá-los. Os dados entram em `analyserExtra` com `sourceMode: 'ocr'` (nome mantido por compatibilidade com o schema persistido).
- **Itens do Supply:** o print traz só o ícone e a quantidade. O nome vem de um **dicionário local** (`lib/supplyIconDictionary.ts`, `localStorage` `thl-supply-icon-dict-v1`, por dispositivo) preenchido pelo próprio usuário na revisão; sem nome, o item não entra em `suppliesUsed`, mas o **Gold Value** total do Supply já alimenta o custo real. Nenhum sprite do jogo é embutido no app. Lista possivelmente cortada pela rolagem é sinalizada.
- **Loot Analyser:** só `Gold Value` e `Per Hour` são persistidos (`lootGoldValue`, `lootPerHour`); a lista de itens do painel é cortada pela rolagem e o `.json/.txt` já traz o loot completo.
- **Originalidade da imagem:** não há como garantir ausência de edição (o PNG nativo não é assinado). Camadas leves: só PNG; assinatura estrutural do arquivo (`inspectPngFingerprint`, sinal fraco e falsificável, só para arquivo e não para imagem colada); consistência interna acima; glifos que não casam com a fonte do jogo. O resultado é um **selo informativo**, nunca um bloqueio: o relatório é pessoal e não há ranking/compartilhamento. Reavaliar se surgir compartilhamento público.
- **Dicas do nome do arquivo** (`Personagem_Level_AAAA-MM-DD_HH-MM-SS.png`): servem para sugerir personagem/horário (hora local, sem fuso). Nunca são regra.
- **Schema:** novos campos opcionais em `analyserExtra`: `lootGoldValue`, `lootPerHour`, `damageReceivedTotal`, `maxDamageReceivedDps` (sanitizados em `workspaceSync.ts`). `firestore.rules` **não muda**: `analyserExtra` é limitado a 30 chaves e agora usa no máximo 15.
- **Uso nos relatórios:** os dados lidos alimentam o que já existia, sem novo cálculo paralelo: custo real de supplies (`analyserExtra.goldValue` e `suppliesUsed` → `resolveSupplyItems`), elemento real × simulado (`damageByElement`), Max-DPS/All-Time High e Healing. O Input Analyser acrescenta **dano recebido** e a **cobertura de cura** (`computeSustainCoverage` = cura ÷ dano recebido, só quando ambos vêm do mesmo print). Ao nomear itens do Supply, o app sugere só nomes que sabe precificar (`listKnownSupplyNames`) e avisa quando o nome digitado fica sem preço (o usuário define o preço depois na aba Supplies). O print é conferido contra o `.json/.txt` importado (`crossCheckWithReport`): divergência vira aviso, nunca bloqueio.
- **Limites conhecidos:** validado com painéis docados na coluna esquerda e títulos em inglês (5 prints reais, 3 resoluções); contadores acima de 999 e painéis docados à direita/flutuantes ainda sem amostra.
- **Arquivos-chave:** `lib/analyserImage.ts`, `lib/analyserImageData.ts` (glifos/títulos/ícones gerados de capturas reais), `lib/supplyIconDictionary.ts`, `tests/lib/analyserImage.test.ts` e `tests/fixtures/analyser/`.

---

## 3. Checklist de Validação Antes de Novas Alterações
1. **Conferir `firestore.rules` e `firebase-blueprint.json`:** Qualquer novo campo persistido em `RealHuntReport`, `CombatSimPayload`, `HuntSimPayload`, `SuppliesSimPayload` ou `UserSettings` (ADR-10) exige atualização simultânea de `hasOnly([...])` em `firestore.rules` e da função de sanitização em `lib/firebase/workspaceSync.ts`. Dados estritamente em memória (como o relatório temporário do ADR-09) não devem alterar o schema persistido.
2. **Conferir limites de Visitante vs. Free/Pro/Elite (`lib/plans.ts`):** Verificar se a nova funcionalidade respeita o limite de 1 relatório para visitantes, as cotas `maxCharacters` / `maxSimsPerTool`, a rotação do ADR-09 para contas logadas e o gate **Pro+** para persistência em nuvem de `UserSettings` (ADR-10).
3. **Conferir padrão visual (`skills/system_skills/frontend_design`):** Cartões com borda `1px` (`--thl-border`), sem pills arredondadas com badges coloridos em excesso, números em `font-mono tabular-nums`, e, no modal de importação de relatórios, **sem Colagem de Texto** e com a leitura de print restrita ao ADR-11 (local, sem envio da imagem, com revisão obrigatória).
4. **Conferir verificação técnica:** Executar `npx tsc --noEmit && npx eslint . && npm test` após as edições e validar servidor em `http://localhost:3000`.
