# Plano de Execução — Seleção de Personagem na Importação & Sincronização Inteligente do Painel Skills

> **Status:** Planejamento aprovado para revisão antes da implementação.  
> **Escopo:** `RealReportsHub`, `AnalyserImageImport`, `PotionLabWorkspace`, novo módulo de heurística `lib/skillsAnomaly.ts`, i18n (`pt-BR`, `en-US`, `es-ES`) e testes.  
> **Impacto em Banco/Segurança:** **Zero** alteração necessária em `firestore.rules` ou `firebase-blueprint.json` — `RealHuntReport` já possui `characterSlotId`/`characterName` e `CharacterProfile` já possui `level`, `magicLevel`, `meleeSkill`, `distanceSkill`, `critChancePct` e `critExtraDmgPct`.

---

## 1. Objetivo

Permitir que, ao clicar em **"Importar Relatório"** e importar um PNG nativo com o container **Skills** aberto:

1. **Vínculo explícito com o personagem:** Se o usuário tiver **mais de 1 personagem** cadastrado, o app solicita qual personagem está recebendo aquele relatório **antes** de abrir o formulário de importação. Com 0 ou 1 personagem, segue direto sem fricção.
2. **Leitura unificada do PNG:** Aproveitar o mesmo `PixelImage` já decodificado em memória por `AnalyserImageImport` para executar também `readSkillsCapture(pixels)` — sem decodificar o arquivo duas vezes e sem quebrar quando o painel **Skills** não estiver no print.
3. **Atualização inteligente + pós-checagem de anomalias:** Sempre que houver mudanças entre o **Skills** lido e os dados salvos do personagem escolhido, atualizar de forma segura — **mas** passar primeiro por um motor de avaliação (`lib/skillsAnomaly.ts`) que detecta:
   - Possível print de **outro personagem** (nome no arquivo, regressão de level/skills, assinatura de vocação incompatível).
   - **Saltos muito discrepantes** calibrados por **servidor** (`global` vs `rubinot`/`custom`) e **faixa de nível** (tolerando evolução rápida de levels iniciais em OT).
   - **Desequilíbrio entre Melee / Distance / Fist / Magic** incompatível com a vocação selecionada.

---

## 2. Diagnóstico do Estado Atual (o que já temos pronto)

| Recurso | Local atual | Status |
| :--- | :--- | :--- |
| Leitura do painel `Skills` em PNG nativo | `lib/analyserImage.ts` → `readSkillsCapture(img)` | ✅ Pronto e testado |
| Aplicação segura em `CharacterCombatStats` | `lib/analyserImage.ts` → `applySkillsToCombatStats(skills, stats)` | ✅ Pronto (EK usa maior de Sword/Axe/Club; EM usa Fist; não sobrescreve `weaponAttack`/`monsterMitigationPct`) |
| Extração de nome e level pelo nome do PNG | `lib/analyserImage.ts` → `parseNativeCaptureFilename(name)` | ✅ Pronto |
| Campos de vínculo no relatório | `lib/realReports.ts` → `RealHuntReport.characterSlotId?` e `characterName?` | ✅ Existem no tipo e em `workspaceSync.ts`, mas **não** são preenchidos no `handleSubmit` de `ImportReportModal` |
| Persistência de personagem no Firestore | `lib/firebase/workspaceSync.ts` → `saveCharacterSlot(uid, profile, false)` | ✅ Pronto |
| Integração no importador de relatórios | `components/AnalyserImageImport.tsx` | ❌ Chama apenas `readAnalyserCapture(pixels)` — ignora `readSkillsCapture` |
| Propagação para outras telas | `components/RealReportsHub.tsx` / `PotionLabWorkspace.tsx` | ❌ `RealReportsHub` não recebe lista `characters` nem callback de atualização de Skills |

---

## 3. Fluxo de UX Proposto (Passo a Passo)

```text
Usuário clica em "Importar Relatório"
   │
   ├─► Checagem de cota/overflow existente (Free 30min / Pro excluir mais antigo)
   │
   ├─► [NOVO] Quantos personagens o usuário tem?
   │      ├─ 0 ou 1 → define automaticamente (sem modal extra)
   │      └─ > 1   → abre modal rápido "Selecionar Personagem"
   │                   (mostra ícone da vocação, nome, Lvl, skill principal e servidor)
   │                   └─ Ao confirmar → define `selectedCharacter` e abre ImportReportModal
   │                                    • pré-seleciona `vocation = selectedCharacter.vocation`
   │                                    • prioriza builds vinculadas a esse personagem/vocação
   │                                    • grava `characterSlotId` e `characterName` no relatório
   │
   ├─► Usuário importa PNG em AnalyserImageImport
   │      ├─ readAnalyserCapture(pixels)  → Hunt/Supply/Impact/Loot/Input
   │      └─ readSkillsCapture(pixels)    → [NOVO] Skills (opcional, custo zero extra)
   │             ├─ Não encontrado / erro → silencioso (relatório segue normal)
   │             ├─ Recolhido (+)         → aviso discreto informativo (não bloqueia)
   │             └─ Lido com sucesso      → executa `evaluateSkillsUpdate(...)`
   │
   ├─► Avaliação de Anomalias (`lib/skillsAnomaly.ts`)
   │      ├─ 'none' / 'info'  → mostra diff compacto (ex.: Lvl 168 → 172, Dist 104 → 105)
   │      │                     com toggle marcado por padrão: "Atualizar personagem ao salvar"
   │      ├─ 'warn'           → alerta âmbar explicando o desvio (ex.: salto alto, queda leve de skill)
   │      │                     usuário escolhe explicitamente entre atualizar ou manter só o relatório
   │      └─ 'critical'       → alerta vermelho forte (ex.: nome diferente, vocação incompatível,
   │                            regressão brusca de level/skill). Toggle inicia **DESMARCADO**
   │                            para impedir sobrescrita acidental, exigindo confirmação explícita.
   │
   └─► Usuário clica em "Salvar Relatório"
          ├─ Salva o relatório já com `characterSlotId`, `characterName` e `vocation`
          └─ Se "Atualizar personagem" estiver confirmado e houver mudança real:
                • Se `isSignedIn`: `saveCharacterSlot(uid, updatedProfile, false)` + atualiza `charactersState`
                • Se `updatedProfile.slotId === activeCharacterSlot`: atualiza `combatStats` ao vivo
                  (propagando para Dano & Rotação, Suprimentos, Equipamentos e Avaliador de Hunt)
                • Se o usuário escolheu um **outro** personagem que não era o ativo:
                  atualiza apenas o slot salvo em `charactersState`/Firestore e oferece/exibe toast
                  ("Skills de [Nome] atualizados") — **sem** trocar o personagem ativo silenciosamente
```

---

## 4. Regras de Avaliação de Anomalias (`lib/skillsAnomaly.ts`)

O painel **Skills** do jogo mostra valores **efetivos** (incluindo bônus temporários de set, anel, comida, imbue e Loyalty). Por isso, o motor precisa diferenciar ruído normal de erro de imagem ou personagem trocado.

### 4.1 Referência de Progressão por Vocação (Constantes $b$ do Tibia)

Quanto menor a constante $b$, mais rápido a skill evolui:

| Vocação | Foco Principal ($b$ baixo) | Secundário | Off-skill ($b$ alto / muito lento) |
| :--- | :--- | :--- | :--- |
| **EK (Knight)** | Melee (`max(sword, axe, club)`): `1.1`, Shielding: `1.1` | Distance: `1.4` | Magic Level: `3.0` |
| **RP (Paladin)** | Distance: `1.2` | Magic Level: `1.4`, Shielding: `1.3` | Melee: `1.2` (raramente treinado alto na prática) |
| **ED (Druid)** | Magic Level: `1.1` | Shielding: `1.5` | Melee: `1.8`, Distance: `2.0` |
| **MS (Sorcerer)** | Magic Level: `1.1` | Shielding: `1.5` | Melee: `2.0`, Distance: `2.0` |
| **EM (Monk)** | Fist: `~1.0–1.1` | Magic Level: `~1.4`, Shielding: `~1.2` | Sword/Axe/Club e Distance: raramente acima de Fist |

> **Observação importante:** Servidores alternativos (como **RubinOT**) aceleram muito o **Level** inicial e podem ter rates de skill maiores, mas **mantêm a hierarquia de vocação** (um MS/ED não tem Distance 105 nem um EK tem ML 90 acima do Melee).

### 4.2 Matriz de Regras e Severidade

#### A. Identidade do Arquivo (prioridade máxima)
| Regra | Condição | Severidade |
| :--- | :--- | :--- |
| `filename_char_mismatch` | `parseNativeCaptureFilename(fileName).characterName` existe e, normalizado (lowercase, trim, `_`/espaço), difere do `selectedCharacter.name` *(nota: ignorar se `selectedCharacter.name` for nome genérico padrão como `"RP Principal"` ou `"EK #2"`)* | `critical` |
| `filename_level_mismatch` | `nativeName.level` existe, `capture.level` existe e `|nativeName.level - capture.level| >= 2` | `critical` |

#### B. Assinatura de Vocação (relação Melee / Distance / Fist / Magic)
| Regra | Condição | Severidade |
| :--- | :--- | :--- |
| `vocation_ek_looks_mage` | `voc === 'ek'` e `magic >= 45` e `magic > bestMelee` | `critical` |
| `vocation_ek_looks_rp` | `voc === 'ek'` e `distance >= 60` e `distance >= bestMelee + 15` | `critical` |
| `vocation_rp_looks_ek` | `voc === 'rp'` e `bestMelee >= 60` e `bestMelee >= distance + 15` | `critical` |
| `vocation_rp_looks_mage` | `voc === 'rp'` e `magic >= 60` e `distance < 40` e `(capture.level ?? 0) >= 80` | `critical` |
| `vocation_mage_high_physical` | `voc ∈ {'ms','ed'}` e (`bestMelee >= 65` ou `distance >= 65` ou `fist >= 65`) | `critical` |
| `vocation_mage_inverted_ml` | `voc ∈ {'ms','ed'}` e `(capture.level ?? 0) >= 50` e `magic < 25` e `max(bestMelee, distance, fist) >= magic + 30` | `critical` |
| `vocation_em_wrong_primary` | `voc === 'em'` e (`distance >= 60` ou `bestMelee >= 60`) e `max(distance, bestMelee) >= fist + 20` | `critical` |
| `vocation_ratio_soft` | Diferença incomum porém possível (ex.: RP com `distance` 50+ abaixo de `magic` após treino offline intenso, ou mage com `melee` 40–64 por treino de meme) | `warn` |

#### C. Delta em Relação ao Personagem Salvo (calibrado por Servidor e Level)

Definição de **servidor acelerado**:
```ts
const isFastServer = serverPreset !== 'global' || serverMultiplierPct > 100;
const isEarlyLevel = current.level < 150;
```

| Regra | Global | RubinOT / Custom (OT) | Severidade |
| :--- | :--- | :--- | :--- |
| **Queda de Level** (`deltaLvl = new - old`) | `deltaLvl <= -3` → `critical`; `-2..-1` → `warn` | `deltaLvl <= -3` → `critical`; `-2..-1` → `warn` | `critical` / `warn` |
| **Salto de Level positivo** | `old < 100`: `> +80` (`warn`), `> +200` (`critical`)<br>`old >= 100`: `> +40` (`warn`), `> +120` (`critical`) | **`old < 150`: ignorar alerta de salto positivo (`info` apenas)** — evolução rápida esperada!<br>`old >= 150`: `> +100` (`warn`), `> +250` (`critical`) | `info` / `warn` / `critical` |
| **Queda de Skill principal** (`melee` EK/EM, `distance` RP, `magic` MS/ED) | `-5..-1` → ignorado (pode ser set/anel/food/imbue)<br>`-12..-6` → `warn`<br>`<= -13` → `critical` | Mesmas faixas (troca de set/ring/loyalty não muda mais que isso) | `warn` / `critical` |
| **Salto de Skill principal** | `> +15` (`warn`), `> +30` (`critical`) | `> +25` (`warn`), `> +45` (`critical`) *(mais folga para treinos intensos e rates maiores)* | `warn` / `critical` |
| **Salto/queda brusca de Skill secundária** (ex.: ML de RP, Melee de EK não-ativo) | `|delta| >= 12` → `warn`; `|delta| >= 25` → `critical` | `|delta| >= 18` → `warn`; `|delta| >= 35` → `critical` | `warn` / `critical` |
| **Crit Chance / Extra Dmg** | Mudança `> 20%` em Chance ou `> 40%` em Extra → `warn` *(imbuements/armas trocam facilmente)* | Idem | `warn` |

#### D. Regra de "houve mudança?" (`hasChanges`)
Só disparar gravação em `CharacterProfile` / `combatStats` se pelo menos um campo mapeado diferir do salvo (`level`, `magicLevel`, `meleeSkill`, `distanceSkill`, `critChancePct`, `critExtraDmgPct`).  
**Atenção ao `critChancePct` / `critExtraDmgPct`:** confirmar que `applySkillsToCombatStats` não zera valores existentes quando o campo não estiver visível no scroll do painel `Skills` (já validado: só sobrescreve se `!== undefined`).

#### E. Regra de Pré-configuração de Personagem Recém-Criado
Se o usuário ainda está com um personagem recém-criado (`isDefaultFreshProfile`: ex. level padrão inicial e nome genérico `"RP Principal"`), reduzir falsos positivos de salto positivo para `warn`/`info` em vez de bloquear a primeira calibração.

---

## 5. Plano de Implementação Passo a Passo

### Etapa 1 — Motor puro de avaliação (`lib/skillsAnomaly.ts`)
- Criar módulo TypeScript **sem dependências de React/DOM** contendo:
  - Tipos: `AnomalySeverity` (`'none' | 'info' | 'warn' | 'critical'`), `SkillsFieldDiff`, `SkillsAnomalyFlag`, `SkillsEvaluationResult`.
  - Função `evaluateSkillsUpdate({ current, capture, serverPreset, serverMultiplierPct, fileName? })`.
  - Funções auxiliares exportadas para teste:
    - `isGenericCharacterName(name)`
    - `normalizeCharacterName(name)`
    - `checkVocationSkillSignature(vocation, capture)`
    - `computeSkillsFieldDiffs(current, capture)`
- Garantir **zero** mutação nos objetos recebidos.

### Etapa 2 — Testes unitários do motor (`tests/lib/skillsAnomaly.test.ts`)
Cobrir explicitamente:
- Atualização normal de progressão (`info`/`none`, `hasChanges: true`).
- Mesmo print reimportado (`hasChanges: false`).
- Troca de ring/food/set (`-3` a `+4` em skill principal → sem falso alarme).
- Nome de arquivo nativo de outro personagem (`filename_char_mismatch` → `critical`).
- Servidor OT (`rubinot` / `custom`) com level baixo (`25 → 140`) → **sem** alerta falso de salto de level; mas queda de `140 → 80` gera `critical`.
- Servidor `global` com salto grande (`120 → 300`) → `critical`.
- Incompatibilidade de vocação: print de EK em slot MS, print de MS em slot RP, print de RP em slot EK, print de EK em slot EM.
- Scroll parcial no painel Skills (campos `undefined` não geram diff nem erro).

### Etapa 3 — Leitura opcional de `Skills` dentro de `AnalyserImageImport`
- Em `components/AnalyserImageImport.tsx`:
  - Adicionar prop opcional `onSkillsRead?: (capture: SkillsCapture | null, fileName?: string) => void` (ou incluir `skills?: SkillsCapture; fileName?: string` em um callback `onApplyWithSkills`, mantendo `onApply(extra)` 100% retrocompatível para os testes existentes!).
  - Ao ler o PNG em `readBlob(blob, fileName)`:
    - Executar `readSkillsCapture(pixels)` usando o mesmo `pixels`.
    - Se `skills.ok`, exibir um bloco compacto **"Painel Skills detectado"** logo abaixo do resumo dos analysers (mostrando campos lidos + badge/aviso se o painel estiver recolhido).
  - Passar `selectedCharacter`, `serverPreset`, `serverMultiplierPct` (ou receber `skillsEvaluation` calculado no pai) para exibir o diff `antes → depois` e o checkbox **"Atualizar Skills do personagem ao salvar"**:
    - Default **marcado** se severidade for `none`, `info` ou `warn`? Recomendação segura:
      - `none` / `info`: **marcado** por padrão.
      - `warn`: **desmarcado** (ou marcado com aviso âmbar destacado — recomendo **desmarcado** para garantir zero surpresa quando o salto/queda for estranho, e um clique do usuário autoriza).
      - `critical`: **desmarcado** por padrão com alerta vermelho explícito sugerindo conferir o personagem selecionado ou o arquivo PNG.
  - Garantir que o erro no painel `Skills` **nunca** bloqueie a importação do relatório (Hunt/Supply/Impact/Loot/Input).

### Etapa 4 — Modal rápido de Seleção de Personagem (`components/ReportCharacterPickerModal.tsx`)
- Disparado dentro de `RealReportsHub.tsx` no fluxo de clique em **"Importar Relatório"**:
  - Ordem exata:
    1. Checagem de cota/overflow existente (`pendingOverflowAction`).
    2. Se `characters.length > 1` → abre `ReportCharacterPickerModal` (com opção de cancelar, atalho de teclado `Escape`, seleção clara por card com ícone de vocação, nome, Lvl, skill principal e servidor; destaca o personagem atualmente ativo como padrão).
    3. Ao escolher → abre `ImportReportModal` com `selectedCharacter`.
  - Se `characters.length <= 1` → pula direto para `ImportReportModal` usando `characters[0]` (se existir) ou o preview derivado de `combatStats`.
- Respeitar `frontend-design`: zero pills decorativas, `tabular-nums` nos números, contraste WCAG AA, botões com altura mínima de `40–44px`.

### Etapa 5 — Propagação em `RealReportsHub.tsx` e `PotionLabWorkspace.tsx`
- Em `components/RealReportsHub.tsx`:
  - Novas props opcionais em `RealReportsHubProps`:
    - `characters?: CharacterProfile[]`
    - `activeCharacterSlotId?: string`
    - `onUpdateCharacterSkills?: (slotId: string, capture: SkillsCapture) => Promise<void> | void`
  - Em `ImportReportModal`:
    - Receber `targetCharacter: CharacterProfile | null`.
    - Pré-selecionar `vocation` com `targetCharacter.vocation` e priorizar build vinculada daquele personagem (`s.characterSlotId === targetCharacter.slotId`).
    - No `handleSubmit`, gravar `characterSlotId: targetCharacter?.slotId` e `characterName: targetCharacter?.name` no `RealHuntReport`.
    - Se o usuário confirmou a atualização de Skills e há mudanças reais, chamar `onUpdateCharacterSkills(targetCharacter.slotId, skillsCapture)`.
- Em `components/PotionLabWorkspace.tsx`:
  - Criar helper único `handleApplySkillsToCharacter(slotId: string, capture: SkillsCapture)`:
    - Busca o personagem em `characters` (ou aplica direto em `combatStats` se visitante / 0 slots).
    - Converte via `applySkillsToCombatStats(capture, baseStats)`.
    - Atualiza `CharacterProfile` preservando todos os campos que não vêm do Skills (`weaponAttack`, `wheelBonusPct`, `referenceManaPotionId`, etc.).
    - Se logado (`uid`), persiste com `saveCharacterSlot(uid, updated, false)` e atualiza `charactersState`.
    - Se `slotId === activeCharacterSlot`, chama `writeCombatStatsToStorage(nextStats, true)` — propagando imediatamente para **Dano & Rotação**, **Suprimentos**, **Equipamentos** e **Avaliador de Hunt**.
    - Exibe toast/feedback discreto confirmando quais campos foram atualizados (e para qual personagem).
  - Passar `characters`, `activeCharacterSlotId={activeCharacterSlot}` e `onUpdateCharacterSkills={handleApplySkillsToCharacter}` para `<RealReportsHub />`.

### Etapa 6 — Internacionalização (`lib/i18n/types.ts` e `lib/i18n/dictionaries.ts`)
Adicionar chaves nos 3 idiomas (`pt-BR`, `en-US`, `es-ES`):
- Modal de seleção de personagem (`charPickerTitle`, `charPickerSubtitle`, `charPickerConfirmBtn`, `charPickerActiveLabel`).
- Bloco Skills dentro da importação de PNG (`printSkillsDetectedTitle`, `printSkillsNoChanges`, `printSkillsCollapsedWarn`, `printSkillsApplyToggle`, `printSkillsSeverityWarnTitle`, `printSkillsSeverityCriticalTitle`, `printSkillsUpdatedToast`).
- Mensagens legíveis para cada código de anomalia (`skillsAnomalyMessages`), com placeholders dinâmicos (`{from}`, `{to}`, `{charName}`, `{fileName}`, `{voc}`).

### Etapa 7 — Testes de Integração & Regressão
- Atualizar `tests/components/RealReportsHub.test.tsx`:
  - `characters.length === 1`: abre direto o modal de importação (sem picker).
  - `characters.length >= 2`: clicar em `"Importar Relatório"` abre primeiro o seletor de personagem; escolher o segundo personagem pré-seleciona vocação e salva `characterSlotId`/`characterName` no relatório.
  - Importar PNG com painel Skills válido (atualização normal → chama `onUpdateCharacterSkills`).
  - Importar PNG com Skills de outro personagem (`critical`) → alerta vermelho visível, checkbox **desmarcado**, não chama `onUpdateCharacterSkills` a menos que o usuário marque explicitamente.
- Verificar `tests/components/AnalyserImageImport.test.tsx`:
  - Prints sem Skills continuam funcionando idênticos.
  - Print com Skills dispara callback opcional corretamente.
- Verificar `tests/components/SkillsPrintImportPanel.test.tsx` (nenhuma regressão).
- Validar com `npx --no-install tsc --noEmit`, `vitest run`, `compile_applet` e `lint_applet`.

### Etapa 8 — Revisão do Tour Guiado & Ajuda
- Revisar `components/ImportReportTour.tsx` para garantir que os passos existentes continuam válidos e, se fizer sentido, mencionar no passo de dados extras que o painel **Skills** aberto no PNG agora atualiza o personagem selecionado com checagem de segurança.
- Validar que `components/ImportExportHelpButton.tsx` continua alinhado com o comportamento real (ele já cita `Skills` junto aos demais painéis!).

---

## 6. Riscos Mapeados & Mitigações

| Risco | Mitigação |
| :--- | :--- |
| **Falso positivo em OT / RubinOT** (personagem sobe de level rápido) | Relaxar regra de salto positivo de level quando `serverPreset !== 'global'` ou `serverMultiplierPct > 100` e `current.level < 150`; focar em regressões e assinatura de vocação. |
| **Falso positivo por bônus temporários** (anel, comida, set, imbue, loyalty) | Tolerar pequenas variações (`-5..+15` dependendo do servidor) sem alerta vermelho. |
| **Usuário atualizar personagem errado** ao importar print antigo ou de alt | Gate obrigatório de seleção de personagem quando houver `> 1` char + checagem de `filename_char_mismatch` + assinatura de vocação. |
| **Quebra de usuário visitante / sem personagens salvos** | Fallback seguro: quando `characters.length === 0`, não abre picker e aplica direto no `combatStats` atual se o usuário confirmar. |
| **Duplicação de decodificação de PNG** | Reutilizar exatamente o mesmo `PixelImage` já retornado por `decodePrintBlob(blob)` dentro de `AnalyserImageImport`. |
| **Sobrescrever personagem ativo quando editando outro** | Só atualizar `combatStats` ao vivo se `slotId === activeCharacterSlot`; para personagem não ativo, atualizar apenas o slot correspondente no estado/Firestore. |
| **Escrita desnecessária no Firestore** | Não chamar `saveCharacterSlot` se `hasChanges === false`. |

---

## 7. Ordem Recomendada de Entrega (Checkpoints)

1. **Checkpoint 1:** `lib/skillsAnomaly.ts` + `tests/lib/skillsAnomaly.test.ts` (validação matemática pura e rápida).
2. **Checkpoint 2:** `ReportCharacterPickerModal.tsx` + vínculo de `characterSlotId`/`characterName` em `RealReportsHub.tsx` + i18n.
3. **Checkpoint 3:** Leitura integrada de `Skills` em `AnalyserImageImport.tsx` + UI de diff/alertas + handler `handleApplySkillsToCharacter` em `PotionLabWorkspace.tsx`.
4. **Checkpoint 4:** Testes completos, revisão do tour e build/lint final.
