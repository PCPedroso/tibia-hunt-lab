# Plano de Desenvolvimento — Reconhecimento Automático de Hunts & Perfis Locais de RTC Caster

> **Status:** Proposta para revisão da equipe antes da implementação.  
> **Escopo:** Novo módulo de reconhecimento de hunts (`lib/huntRecognizer.ts`), registro central de capacidades/flags de persistência (`lib/storageCapabilities.ts`), mapa de migração futura para Firestore Pro+ (`docs/PRO_CLOUD_MIGRATION_MAP.md`), integração não bloqueante na importação do Hunt Analyser (`components/RealReportsHub.tsx`), rascunhos/perfis locais de RTC Caster e testes unitários/de componente.  
> **Impacto em Banco/Segurança (Fase atual):** **Zero** alteração em `firestore.rules` ou `firebase-blueprint.json` — tudo nasce em `localStorage` escopado por usuário (`${KEY}:${uid}`), já preparado com contratos de sanitização e flags para futura migração apenas **Pro / Elite**.

---

## 1. Objetivo

Sempre que um arquivo do **Hunt Analyser** (`.json` ou `.txt`, ou via imagem em `AnalyserImageImport`) for importado com a seção `KilledMonsters`:

1. **Reconhecimento de hunt (local por usuário):**
   - Calcular uma assinatura ponderada da sessão a partir dos monstros abatidos (`count × hp` quando houver Bestiary, ou `count` como fallback).
   - Sugerir automaticamente o nome do local de caça quando houver confiança suficiente (catálogo curado ou alias aprendido localmente pelo próprio usuário).
   - Exibir o resultado com **ícones discretos e hint explicativo** (origem + nível de confiança), permitindo **renomear** sem nunca sobrescrever nomes confirmados pelo usuário.
2. **Criação opcional de perfil RTC Caster (RubinOT, local por usuário):**
   - Reaproveitar os dados já coletados do Bestiary (`HuntBestiarySummary` + `recommendHuntRotation`) para gerar/atualizar, **em 1 clique**, um perfil local de RTC Caster calibrado para aquela hunt (magias, runas, arma elemental de EK e `maxDmg` de referência), deixando explícitas as limitações do que o TibiaWiki não informa.
3. **Preparação explícita para nuvem (Pro+):**
   - Marcar de forma padronizada (em código e em documento dedicado) quais caches locais são **candidatos a Firestore para Pro/Elite** no futuro e quais devem permanecer **sempre locais**.

---

## 2. Diagnóstico do Estado Atual (reaproveitamento real)

| Recurso | Local atual | Status | Observação crítica |
| :--- | :--- | :--- | :--- |
| Parsing de `KilledMonsters` | `lib/realReports.ts` → `RealHuntReport.killedMonsters` | ✅ Pronto | Formato `{ name, count }[]`. |
| Consulta em lote ao Bestiary (TibiaWiki) | `lib/creatureCache.ts` → `fetchCreaturesBestiary(names)` | ✅ Pronto | Cache local `thl-creature-bestiary-cache-v1` (TTL 14d, miss 24h, máx. 250 entradas, lotes de 25, dedupe `inflightRequests`). |
| Cálculo ponderado de fraquezas e mitigação | `lib/creatures.ts` → `computeHuntBestiarySummary(...)` | ✅ Pronto | Pondera por `count × hp`. **Lacuna:** `CreatureBestiaryInfo` guarda `maxDmg` total, mas **não** guarda divisão elemental do dano recebido. |
| Recomendação de rotação RTC / fixa | `lib/creatures.ts` → `recommendHuntRotation(...)` | ✅ Pronto | Já sugere `suggestedSpellSlots`, `suggestedRuneSlots`, `suggestedKnightWeaponElement`, `dpsGainPct` e `ineffectiveAlerts` (≤ 60%). |
| Ponte relatório → combate | `components/RealReportsHub.tsx` → `onApplyCombatSuggestion` | ✅ Pronto | Já aplica sugestão na aba de combate; não salva ainda como perfil nomeado/agrupado por hunt. |
| Edição inline de título | `components/RealReportsHub.tsx` → `startEditingTitle` / `handleSaveReportTitle` | ✅ Pronto | Atenção para não confundir `report.title` com o nome canônico/alias da hunt (ver Seção 6). |
| Padrão de `localStorage` por `uid` + gate Pro/Elite | `lib/userSettings.ts` | ✅ Pronto | Já usa `${STORAGE_KEY}:${cleanUid}`, `canSyncUserSettingsToCloud(planTier)` e `getLocalCacheDiagnostics()`. |
| `uid` dentro de `RealReportsHub` | `components/RealReportsHub.tsx` → `RealReportsHubProps` | ❌ Faltando | Recebe `isSignedIn` e `characters`, mas **não** recebe `userId?: string \| null`. Necessário para escopo por usuário. |
| Disparo de Bestiary no import | `components/RealReportsHub.tsx` | ❌ Tardio | Hoje `fetchCreaturesBestiary` roda só ao **selecionar** um relatório, não no momento da importação. |
| Catálogo de assinaturas de hunts | `lib/hunts.ts` | ❌ Insuficiente | Possui apenas 5 presets estáticos (`HUNT_CREATURE_PRESETS`) sem lista de monstros. |
| Registro central de flags Local → Cloud | — | ❌ Inexistente | Hoje só existe o helper isolado `canSyncUserSettingsToCloud` em `lib/userSettings.ts`. |

---

## 3. Arquitetura de Flags: Local Agora → Firestore Pro/Elite Depois

Em vez de espalhar comentários `// TODO: salvar no BD`, usar **duas fontes sincronizadas**:

1. **Registro único tipado em código (`lib/storageCapabilities.ts`):**
   ```ts
   export type StorageScope = 'local-only' | 'local-now-cloud-pro';

   export interface StorageCapabilitySpec {
     id: string;
     storage: StorageScope;
     minCloudTier: 'pro' | 'elite' | null;
     localStorageKey: string;
     scopedByUid: boolean;
     plannedFirestorePath: string | null;
     status: 'cache-only' | 'ready-for-sync';
     notes: string;
   }
   ```
   - Exportar helper genérico `canSyncCapabilityToCloud(capabilityId, planTier)` reutilizando `PlanTier` de `lib/plans.ts`.
   - Benefícios: auditável via `grep`, fácil de plugar cadeados/hints de upgrade Pro na UI depois, e reutilizável por `getLocalCacheDiagnostics()`.

2. **Documento de referência (`docs/PRO_CLOUD_MIGRATION_MAP.md`):**
   - Espelha a tabela abaixo e registra cuidados de `firestore.rules` (limite de ~1.000 expressões por requisição documentado em `docs/LEARNINGS.md`).

### 3.1 Matriz Crítica (O que sobe para BD Pro+ vs o que fica sempre local)

| Capability ID | Recurso | Local agora | Futuro Firestore (Pro/Elite) | Motivo técnico / produto |
| :--- | :--- | :---: | :---: | :--- |
| `hunt-aliases` | Aliases aprendidos e nomes personalizados (`assinatura → nome`) | Sim (`:uid`) | **Sim — Pro+** | Baixíssimo volume, altíssimo valor entre dispositivos. |
| `report-hunt-links` | Vínculo local `reportId → huntSpotId / nome / confiança / origem` | Sim (`:uid`) | **Sim — Pro+** (campos opcionais no relatório ou mapa compacto) | Completa relatórios que já sincronizam no Pro/Elite. |
| `hunt-rtc-profiles` | Perfis RTC Caster criados a partir da hunt | Sim (`:uid`) | **Sim — Pro+** (integrado a `PLAN_LIMITS`: 25 Pro / 100 Elite) | Reutilizável no fluxo de builds de combate já existente. |
| `hunt-aggregates` | Médias históricas por hunt (XP/h, lucro/h, kills/h, Bestiary acumulado) | Sim (`:uid`) | **Sim — Pro+ ou Elite** | Compactável em 1 doc por hunt (econômico em leitura). |
| `creature-bestiary-cache` | Cache bruto da TibiaWiki (`thl-creature-bestiary-cache-v1`) | Sim | **Não (sempre local/servidor)** | Dado público e reconstruível; gravar por usuário desperdiça quota. |
| `hunt-match-scores` | Scores intermediários / ranking de detecção transitório | Em memória | **Não (nunca persistir)** | 100% determinístico e recalculável no cliente. |

---

## 4. Plano de Execução Passo a Passo

### Fase 1 — Fundação, Flags e Motor Puro de Reconhecimento
1. **Criar `lib/storageCapabilities.ts`** com o registro tipado acima e helpers `canSyncCapabilityToCloud` e `buildScopedStorageKey(baseKey, uid)`.
   - *Obs.:* chaves novas já nascem com `:uid` (visitante usa sufixo `:visitor` ou chave base sem misturar com contas logadas).
2. **Criar `docs/PRO_CLOUD_MIGRATION_MAP.md`** documentando a matriz da Seção 3.1, estratégia de migração (`localStorage` → merge seguro no primeiro login Pro+) e restrições de regras do Firestore.
3. **Criar `lib/huntCatalog.ts`** (catálogo curado inicial de assinaturas de respawn):
   - Estrutura enxuta e extensível:
     ```ts
     export interface HuntSignatureDefinition {
       id: string;
       name: string;
       tierHint?: string;
       coreMonsters: string[];      // monstros definidores do local
       optionalMonsters?: string[]; // comuns no local, mas não obrigatórios
       excludeMonsters?: string[];  // ajudam a separar spawns parecidos
       rubinotAlias?: string[];     // variações de nome conhecidas no RubinOT
       typicalBox?: number;         // opcional (1..8) apenas como sugestão inicial
     }
     ```
   - Começar pequeno e preciso (15–25 hunts mais jogadas + as 5 de `lib/hunts.ts`: Asura Mirror, Cobra Bastion, Flimsy Lost Soul, Roshamuul Bones, Rotten Blood), com testes garantindo ausência de IDs duplicados e de colisões graves.
4. **Criar `lib/huntRecognizer.ts`** (100% puro, sem I/O):
   - **Normalização e filtro de ruído:** ignorar monstros com participação `< 3%` do peso total da sessão (`count × hp`, ou `count` se Bestiary estiver vazio) para evitar poluição por "mobs de passagem" (ex.: 1 Rat ou Wasp).
   - **Assinatura canônica (`computeHuntSignature`):** hash/chave estável dos top `N` (ex.: 5) monstros normalizados que passaram do corte de ruído, ordenada alfabeticamente (independente da ordem no `.json`).
   - **Matching em 3 camadas (ordem de prioridade):**
     1. **Alias aprendido pelo usuário (`user-renamed`):** verifica correspondência exata ou alta sobreposição (Jaccard ponderado ≥ 0.75) com assinaturas que o usuário já renomeou localmente.
     2. **Catálogo curado (`auto-catalog`):** calcula score combinando cobertura de `coreMonsters`, precisão sobre os monstros pesados da sessão e penalidade por `excludeMonsters`.
        - `high`: score ≥ 0.78 e margem ≥ 0.12 sobre o 2º colocado.
        - `medium`: score ≥ 0.55.
        - Abaixo disso → **não chutar**.
     3. **Fallback (`auto-dominant` / `mixed-session`):**
        - Se houver 1–2 monstros representando ≥ 70% do peso → sugerir nome baseado neles (ex.: *"Flimsy Lost Soul + Mean Lost Soul"*) marcado como baixa confiança (`fallback`).
        - Se os pesos estiverem muito pulverizados sem match (ex.: boss + caminho + respawn) → marcar como **Sessão mista**.
   - **Proteção contra sobrescrita:** funções puras preservam sempre registros com `nameSource === 'user-renamed'`.
5. **Criar `lib/huntLocalStore.ts`** (persistência local escopada por `uid`):
   - Gerencia 3 chaves versionadas registradas em `lib/storageCapabilities.ts`:
     - `thl-hunt-aliases-v1:${uid}` — assinaturas nomeadas/confirmadas pelo usuário (limite FIFO, ex.: 150 entradas).
     - `thl-report-hunt-meta-v1:${uid}` — metadados de reconhecimento por `reportId` (limite alinhado à cota máxima + poda de órfãos).
     - `thl-rtc-hunt-profiles-v1:${uid}` — perfis locais de RTC Caster vinculados por `huntKey` (`spotId` ou `signatureHash`).
   - Validar/sanitizar tudo na leitura (`try/catch` + guards de tipo + proteção de quota do `localStorage`).
   - Registrar as novas chaves em `getLocalCacheDiagnostics()` e na limpeza opcional em `lib/userSettings.ts`.

### Fase 2 — Análise Automática na Importação & UI Discreta
6. **Passar `userId` para `RealReportsHub`** (a partir de `PotionLabWorkspace.tsx`).
7. **Disparar análise no import (não bloqueante):**
   - Ao salvar um relatório recém-importado com `killedMonsters.length > 0`:
     1. Rodar reconhecimento imediato com `count` (instantâneo, zero latência).
     2. Em background, disparar `fetchCreaturesBestiary(names)` (já com cache de 14d).
     3. Quando o Bestiary responder, refinar a assinatura/score por `count × hp` **apenas** se `nameSource !== 'user-renamed'`.
     4. Nunca bloquear nem falhar o salvamento do relatório caso `/api/creatures` falhe ou fique offline.
   - Para relatórios já existentes sem análise em cache, permitir rodar lazily ao selecionar.
8. **UI discreta (sem poluição visual):**
   - Na lista e no cabeçalho do detalhe em `RealReportsHub.tsx`:
     - Ícone discreto de localização (`MapPin` / `Compass`) + badge mínimo apenas sem pill pesada (ex.: texto sutil ou tooltip/hint no hover/focus):
       - **Alta confiança (catálogo):** ícone normal + hint *"Identificado pelo catálogo via monstros principais (X% match)"*.
       - **Aprendido localmente:** ícone com destaque + hint *"Reconhecido pelo seu apelido local"*.
       - **Fallback / Sessão mista:** ícone âmbar/neutro + hint explicando por que não houve match exato.
     - Ação discreta de **Renomear hunt** (lápis pequeno) que salva `nameSource: 'user-renamed'` **e** grava o alias local para os próximos imports parecidos.
   - i18n completo em `pt-BR`, `en-US` e `es-ES` (`lib/i18n/types.ts` + `lib/i18n/dictionaries.ts`).

### Fase 3 — Perfis Locais de RTC Caster a partir da Hunt
9. **Ação explícita em 1 clique** (não criar automaticamente em todo import para evitar duplicatas):
   - Botão/ícone discreto *"Criar perfil RTC desta hunt"* (ou *"Atualizar perfil RTC"* se já existir um perfil local para aquela `huntKey`).
   - Gera/atualiza entrada em `thl-rtc-hunt-profiles-v1:${uid}` contendo:
     - `huntKey`, `displayName`, `vocation`, `isRubinOt` (`rotationMode: 'rtc' | 'fixed'`).
     - `weightedElements`, `weightedMitigationPct`, `maxMonsterDmg` (maior `maxDmg` entre os monstros relevantes da hunt).
     - `suggestedSpellSlots`, `suggestedRuneSlots`, `suggestedKnightWeaponElement`, `ineffectiveAlerts`.
     - `pullAssumed` / `dataCoverage` (`matchedCount/totalCreatures`) + `updatedAtMs`.
     - `source: 'hunt-local-draft'`.
   - **Hint obrigatório de transparência:** informar de forma enxuta que a rotação/fraquezas vêm dos monstros abatidos no Bestiary, enquanto **dano elemental recebido**, **tamanho real de pull** e **perfil de cura/box** são estimativas ajustáveis (ou enriquecíveis com print do `Input Analyser`).
10. **Ponte para o simulador atual:**
    - Reutilizar `onApplyCombatSuggestion` para abrir/aplicar o perfil local no simulador de Dano & Rotação quando o usuário quiser testar ou promover o rascunho a uma simulação salva oficial (respeitando os limites de `PLAN_LIMITS`).

### Fase 4 — Testes e Verificação
11. **Testes unitários (`tests/lib/huntRecognizer.test.ts` e `tests/lib/huntLocalStore.test.ts`):**
    - Filtro de ruído (< 3% HP/kills).
    - Desempate entre hunts parecidas (ex.: Asura Palace vs Mirror; Seals sobrepostos).
    - Detecção de sessão mista.
    - Fallback para monstros custom do RubinOT sem match no TibiaWiki.
    - Invariante crítica: `user-renamed` nunca é sobrescrito por reanálise.
    - Escopo por `uid` (usuário A não lê aliases nem perfis RTC do usuário B).
    - Poda de órfãos e tolerância a `localStorage` corrompido / quota excedida.
    - Geração/atualização idempotente de perfil RTC local (sem duplicar ao reimportar a mesma hunt).
12. **Testes de componente em `tests/components/RealReportsHub.test.tsx` (ou novo arquivo dedicado):**
    - Importar relatório → exibe sugestão discreta + hint.
    - Renomear hunt → próximo import parecido reconhece automaticamente o apelido.
    - Criar/atualizar perfil RTC em 1 clique com hint de cobertura/limitações.
13. **Validação final:** ESLint direcionado, `npx tsc --noEmit` e Vitest nos arquivos tocados/relacionados.

---

## 5. Olhar Crítico: Furos, Riscos e Melhorias Mapeadas

1. **Relatórios sem Bestiary completo (RubinOT / monstros custom):**
   - *Risco:* ponderar por `count × hp` só funciona quando os monstros existem no TibiaWiki. Se 100% da lista for custom, todos terão `hp = 0`.
   - *Mitigação:* quando `matchedCount === 0`, degradar suavemente para ponderação por `count` (mantendo a assinatura local funcional para aliases!).
2. **Muitos relatórios importados sem `reportId` estável ou deletados:**
   - *Risco:* `thl-report-hunt-meta-v1:${uid}` acumular lixo ou perder vínculo ao excluir relatório.
   - *Mitigação:* ao excluir um relatório em `RealReportsHub`, remover também sua entrada no meta local; adicionar poda automática contra a lista atual de IDs ao abrir a tela.
3. **Conflito entre `report.title` e `huntDisplayName`:**
   - *Risco:* usuário renomeia o título do relatório achando que renomeou a hunt (ou vice-versa).
   - *Mitigação:* manter os dois conceitos visualmente claros (ex.: título da sessão vs ícone/tag discreta do local de caça) e oferecer opção/pergunta simples na decisão de UX (ver Seção 6).
4. **Dano recebido vs dano causado no perfil RTC:**
   - *Risco:* o usuário esperar que o perfil RTC automático também calibre defesa/cura exata com base apenas em `KilledMonsters`.
   - *Mitigação:* mostrar `maxDmg` apenas como referência bruta e exibir hint claro sobre a falta de distribuição elemental do dano recebido no TibiaWiki (podendo evoluir depois cruzando com `Input Analyser` / `EquipmentBuilder`).
5. **Reclassificação silenciosa ao atualizar o catálogo:**
   - *Risco:* melhorar `huntCatalog.ts` no futuro mudar o nome de hunts antigas já vistas pelo usuário.
   - *Mitigação:* se for `auto-catalog`, pode refinar tranquilamente (ou mostrar mudança sutil); se for `user-renamed`, **imutável**.
6. **Privacidade / troca de conta no mesmo navegador:**
   - *Risco:* usuário A desloga e usuário B loga no mesmo browser e vê aliases/perfis de A.
   - *Mitigação:* todas as 3 novas chaves **devem** usar sufixo `:${uid}` desde o dia 1.
   - *Dívida técnica observada:* `thl-equipment-loadouts-v1` e `thl-equipment-recommender-prefs-v1` hoje ainda não usam `:uid` — vale registrar como melhoria separada em `PRO_CLOUD_MIGRATION_MAP.md`.
7. **Limite de quota do `localStorage` (~5 MB por origem):**
   - *Risco:* guardar cópias inteiras de `HuntBestiarySummary` ou listas gigantes de monstros em cada perfil/alias.
   - *Mitigação:* guardar **somente** assinatura compacta + IDs/números essenciais (poucos KB mesmo com 150 hunts), com limite FIFO.
8. **Possível evolução futura (fora deste escopo, mas já prevista):**
   - Consolidação histórica por hunt (XP/h, lucro/h, kills/h comparando "esta sessão vs sua média nesse local").
   - Acúmulo real de Bestiary/Charm entre múltiplos relatórios da mesma hunt/personagem.
   - Envio rápido do `maxDmg` da hunt para o simulador de sobrevivência em `EquipmentBuilder`.

---

## 6. Dúvidas em Aberto (para validar antes da implementação)

1. **Título da sessão vs Nome da Hunt:** quando o usuário renomear a hunt reconhecida, devemos atualizar **apenas** o nome/alias da hunt (mantendo o `title` da sessão independente) ou também oferecer atualizar o `title` do relatório quando ele ainda estiver com o nome padrão de importação?
2. **Escopo do aprendizado de alias:** ao renomear uma hunt, o apelido vale para **todos os personagens da mesma conta** (`:uid`, já que o respawn é o mesmo independente da vocação) — correto?
3. **Perfis locais de RTC Caster:** prefere que eles fiquem **separados** como *"Perfis de Hunt (rascunho local)"* (com botão para promover/aplicar no Dano & Rotação) para não misturar com as simulações oficiais limitadas pelo plano (`PLAN_LIMITS`)?
4. **Lista inicial do catálogo (`lib/huntCatalog.ts`):** há hunts específicas do **RubinOT** (com nomes/variações próprias) que você e a equipe já querem incluir logo no seed inicial, além das clássicas de Tibia Global (Asura Mirror, Cobra Bastion, Flimsy, Roshamuul, Rotten Blood, Prison, Library, Issavi, etc.)?
5. **Mapeamento Pro vs Elite no futuro:** os **perfis RTC de hunt** e as **médias históricas consolidadas** devem liberar já no **Pro** (`pro` e `elite`) ou deixar as médias históricas exclusivas do **Elite**?
6. **Gatilho na importação:** quando o relatório tiver **muito poucos kills** ou duração muito curta (ex.: < 5 min ou < 20 kills), devemos ainda tentar reconhecer a hunt ou apenas marcar como *"Amostra curta demais"* para evitar falsos positivos?
