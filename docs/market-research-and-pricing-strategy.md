# Pesquisa de Mercado & Estratégia de Precificação — Tibia HuntLab

> **Data:** 2026-12-23  
> **Escopo:** Análise competitiva (Tibia Global, RubinOT e companion apps de MMOs), avaliação do diferencial atual do **Tibia HuntLab**, sugestão de preços para os planos (`visitor`, `free`, `pro`, `elite`) e estimativa conservadora de potencial.  
> **Referências internas:** `ARCHITECTURE.md`, `lib/plans.ts`, `docs/PRO_CLOUD_MIGRATION_MAP.md`.

---

## 1. Resumo Executivo

- **Não existe hoje um concorrente gratuito** no ecossistema Tibia/RubinOT com o nível de integração ponta a ponta que o Tibia HuntLab já oferece (suprimentos + imbuements + rotação RTC Caster + equipamentos/upgrade + avaliador de hunt + relatórios reais com leitura local de prints).
- **Por outro lado, a cultura do Tibia é muito resistente a assinaturas mensais** em calculadoras básicas. O plano gratuito precisa continuar útil para gerar aquisição orgânica.
- **Faixa recomendada:**
  - **Visitante / Gratuito:** `R$ 0` (aquisição + hábito).
  - **Pro:** `R$ 14,90–19,90/mês` (ou `R$ 149/ano` · `US$ 3,90–4,90/mês`).
  - **Elite:** `R$ 34,90–49,90/mês` (ou `R$ 349/ano` · `US$ 8,90–9,90/mês`) — *recomendável reforçar com recursos exclusivos de histórico/compartilhamento/party antes de cobrar o topo da faixa*.
  - **Teste de lançamento (alternativa de baixa fricção):** **Passe Fundador Vitalício** (`R$ 59–79` ou `~250 TC / ~700–900 RTC`) para os primeiros apoiadores, inspirado no modelo do *Exevo Pro*.

---

## 2. Benchmarks de Mercado

### 2.1 Ferramentas de Tibia, RubinOT e MMOs

| Ferramenta / Categoria | Modelo | Preço de referência | O que entrega / Observação |
| :--- | :--- | :--- | :--- |
| **TibiaPal, Intibia, TibiaMaps.io, RubinOT Tools, TibiaTrade, NabBot** | Gratuito (anúncios / doações / YouTube) | **R$ 0** | Calculadoras soltas (loot split, exercise weapons, charms, guias, hunt finder). Sem paywall nas funções básicas. |
| **Exevo Pan (*Exevo Pro*)** | Pagamento único vitalício | **250 Tibia Coins** (~**US$ 8,99** / ~**R$ 55–60**) | Principal referência paga direta no Tibia. Desbloqueia filtros avançados do Bazaar, histórico e alertas/grupos privados de boss. |
| **Tibia Watch (Bots Discord / TeamSpeak)** | Assinatura mensal (guilda) | **R$ 150/mês** (Pix / TC / RTC) | Calculadoras do site são gratuitas (com plano *Watch Plus* para vantagens no portal). Monetização pesada fica no uso coletivo de guilda. |
| **Raidbots (WoW — simulador)** | SaaS mensal (Stripe) | **US$ 4–5/mês** (`US$ 13,50`/3m · `US$ 24`/6m) | Referência mais próxima em *theorycrafting*: cobra por fila prioritária, iterações maiores e **armazenamento de simulações**. |
| **Archon.gg / Warcraft Logs** | Assinatura escalonada (Patreon → SaaS) | **US$ 2 / US$ 5 / US$ 10 / US$ 25/mês** | O plano **Platinum (`US$ 10/mês`)** destrava justamente **análise combinada de múltiplos relatórios**. |
| **Raider.IO** | Assinatura escalonada | **US$ 5 / US$ 10 / US$ 20/mês** | Foco em perfil, sync frequente e recursos de recrutamento. |

### 2.2 Âncoras de bolso do jogador

| Referência | Preço aproximado (USD) | Preço aproximado (BRL) |
| :--- | :--- | :--- |
| **Tibia Premium Account (250 TC / 30 dias)** | US$ 9,90–11,99 | ~R$ 45–60 (revendedores BR: ~R$ 0,22–0,25/TC) |
| **Rubini Coins (RTC — 1.000 unidades)** | — | ~R$ 91 (~R$ 0,091/RTC) |
| **ExitLag** | US$ 9,99/mês (anual ~US$ 6,25/mês) | A partir de ~R$ 12,99/mês em promoções/canais regionais BR |

> *Observação:* os valores em moedas de jogo e revendedores variam continuamente conforme câmbio, taxas de meio de pagamento e oferta/demanda.

---

## 3. Diagnóstico Atual do Tibia HuntLab

### 3.1 Ferramentas já construídas

- **Hub de Decisão (`home`):** seleção de vocação (`MS`, `ED`, `EK`, `RP`, `EM`) e calibração de servidor (`Tibia Global`, `RubinOT`, `Personalizado`).
- **Laboratório de Suprimentos (`potions`):** comparador `NPC` vs. `Market` (`GP/Mana`, `GP/Vida`, `Pts/oz`), simulador de carga e poções customizadas.
- **Economia de Imbuements:** análise `Gold` vs. `Token`.
- **Dano & Rotação (`spells`):** atributos completos (**Bloco A**), matriz elemental 4×2, tabela auditável de magias/runas (`DPS`, `GP/1k`) e simulador **RTC Caster 0ms / Ciclo Fixo** com detecção de conflitos de cooldown.
- **Equipamentos (`equipment`):** paperdoll interativo com 10 slots, catálogo com 1.313 itens, tiers/imbuements e **recomendador de próximo upgrade** (`UpgradeComparisonModal`).
- **Avaliador de Hunt (`hunt`):** cruza `XP/h`, `Loot/h` e autonomia de cap com builds salvas do RTC Caster.
- **Relatórios Reais de Hunt (`reports`):**
  - Importação `.json/.txt` com normalização pela duração exata em sessões curtas (ADR-04).
  - Vínculo obrigatório ao snapshot `Bloco A + RTC Caster` (ADR-05 / ADR-06).
  - Isolamento estrito por personagem.
  - Reconhecimento automático de hunt por assinatura ponderada de monstros.
  - Comparador lado a lado e gráfico entre relatórios e builds.
  - **Leitura 100% local e determinística de prints nativos** (Supply, Impact, Loot, Input Analyser e Skills — ADR-11).
- **Base SaaS pronta:** `PLAN_LIMITS` (`visitor`, `free`, `pro`, `elite`) validado no Firestore (`firestore.rules`), painel administrativo de concessão de planos, **i18n completo** (`pt-BR`, `en-US`, `es-ES`) e `docs/PRO_CLOUD_MIGRATION_MAP.md`.

### 3.2 Diferencial competitivo (Moat)

1. **Integração ponta a ponta:** as ferramentas não são calculadoras isoladas — o preço editado em *Suprimentos* e os atributos do *Bloco A* alimentam *Dano & Rotação*, *Avaliador de Hunt* e *Relatórios Reais*.
2. **Suporte completo a `Exalted Monk (EM)` e calibração `RubinOT`**, além do `Tibia Global`.
3. **Custo marginal próximo de zero:** tanto as simulações quanto a leitura de prints rodam 100% no navegador (sem API de IA/OCR pago e sem armazenar imagens de terceiros).

### 3.3 Riscos e restrições reais

1. **Resistência da comunidade a assinatura recorrente:** trancar calculadoras básicas empurra o usuário de volta para alternativas gratuitas (*TibiaPal*, *RubinOT Tools*).
2. **Política de IP/Fansite da CipSoft:** cobrar por dados/ferramentas de Tibia Global dificulta selo *Supported/Promoted Fansite*. Posicionar o plano pago como **serviço pessoal de nuvem, armazenamento, multi-personagem e análise comparativa** (como Raidbots/Warcraft Logs) é mais sustentável — e no **RubinOT** o público já está acostumado a pagar via Pix/RTC.
3. **Percepção de valor do plano `Elite`:** hoje, aumentar apenas cotas de personagens (`5 → 15`) e simulações (`25 → 100`) pode não justificar sozinho `R$ 35–50/mês` sem recursos exclusivos de poder/colaboração.

---

## 4. Estrutura de Planos e Preços Sugerida

| Plano | Cotas atuais (`lib/plans.ts`) | Preço sugerido (BR) | Preço sugerido (Global) | Proposta de valor |
| :--- | :--- | :--- | :--- | :--- |
| **Visitante** | Local (1 relatório, sem nuvem) | **R$ 0** | **$0** | Experimentação sem fricção e SEO/boca a boca. |
| **Gratuito** | 1 char · 1 sim/ferramenta · relatório temp. 30 min (ADR-09) | **R$ 0** | **$0** | Uso real no dia a dia criando hábito para o upgrade. |
| **Pro** | 5 chars · 25 sims/ferramenta · comparador permanente | **R$ 14,90–19,90/mês**<br>*(ou **R$ 149/ano**)* | **US$ 3,90–4,90/mês**<br>*(ou **US$ 39/ano**)* | Sweet spot global (Raidbots/Archon Gold) e ~1/3 de uma Premium Account. Inclui sync na nuvem de `UserSettings`, `huntAliases`, vínculos de hunt, loadouts e histórico entre dispositivos. |
| **Elite** | 15 chars · 100 sims/ferramenta | **R$ 34,90–49,90/mês**<br>*(ou **R$ 349/ano**)* | **US$ 8,90–9,90/mês**<br>*(ou **US$ 89/ano**)* | Patamar do Archon Platinum (`US$ 10/mês`). Ideal para jogadores multi-char pesados, líderes de PT e criadores de conteúdo quando combinado com os recursos abaixo. |

### 4.1 Alternativa recomendada para validação inicial

- **Passe Fundador Vitalício (`Pro` — lote limitado de 100–300 contas):**
  - Preço sugerido: **R$ 59–79** (ou **~250 TC / ~700–900 RTC**).
  - Objetivo: validar disposição real de pagamento com atrito mínimo (modelo *Exevo Pro*) antes de depender exclusivamente de assinatura recorrente.
  - Após o lote inicial, novos usuários entram no modelo mensal/anual (Pix / Stripe / Mercado Pago).

### 4.2 Recursos recomendados para justificar o `Elite` (e futuro `Guild`)

- **Médias históricas acumuladas por hunt** (evolução de XP/h, lucro/h e dano/h por personagem — já previsto em `docs/PRO_CLOUD_MIGRATION_MAP.md`).
- **Links compartilháveis de build e relatório** (útil para PT, Discord e criadores de conteúdo; funciona também como canal de aquisição orgânica).
- **Comparador de Party (4–5 jogadores)** e exportação `CSV / PDF`.
- **Futuro tier `Guild / Team`:** `R$ 79–99/mês` (bem abaixo dos `R$ 150/mês` cobrados por bots de guilda no mercado).

---

## 5. Potencial Estimado (Cenários Conservadores)

Em ferramentas freemium de nicho gamer, taxas típicas de conversão de usuários ativos mensais (**MAU**) ficam entre **1% e 3%**. Considerando um *ARPU* médio conservador de **~R$ 20/mês** (mix de `Pro` mensal/anual e pequena parcela de `Elite`):

| Cenário | MAU (ativos/mês) | Conversão | Pagantes | Receita bruta mensal estimada |
| :--- | :---: | :---: | :---: | :---: |
| **Validação (RubinOT inicial)** | 1.000 | 1,5% | ~15 | **~R$ 300/mês** |
| **Tração nicho (RubinOT + BR)** | 5.000 | 2,0% | ~100 | **~R$ 2.000/mês** |
| **Escala (BR + Global + criadores)** | 20.000 | 2,5% | ~500 | **~R$ 10.000/mês** |

> *Estes números são estimativas referenciais de planejamento, não garantias de receita.* Como o processamento pesado (prints, simulações e cálculos) é local no navegador, a margem bruta após domínio, Firebase e taxas de gateway tende a ser alta.

---

## 6. Checklist Prático Antes de Ativar Cobrança

- [ ] Manter o plano **Gratuito** generoso (todas as calculadoras abertas + rotação ADR-09).
- [ ] Ativar sync em nuvem de **`Pro+`** (`UserSettings`, `huntAliases`, `report-hunt-links`, `hunt-rtc-profiles`, loadouts e preferências do recomendador — ver `docs/PRO_CLOUD_MIGRATION_MAP.md`).
- [ ] Implementar checkout (Pix / Mercado Pago para BRL; Stripe para USD/Global) atualizando `users/{uid}/subscription/plan` exclusivamente via servidor/webhook.
- [ ] Atualizar os rótulos `Em breve` em `lib/i18n/dictionaries.ts` (`pt-BR`, `en-US`, `es-ES`) quando o checkout estiver ativo.
- [ ] Para o **Elite**, priorizar entrega de agregados históricos por hunt e compartilhamento de links antes de cobrar o topo da faixa (`R$ 49,90/mês`).

---

## 7. Fontes Consultadas

- **TibiaPal:** `https://tibiapal.com`
- **Intibia:** `https://intibia.com`
- **TibiaMaps.io:** `https://tibiamaps.io`
- **Exevo Pan / Exevo Pro:** `https://exevopan.com`
- **TibiaTrade:** `https://tibiatrade.gg`
- **RubinOT / RubinOT Tools:** `https://rubinot.com` · `https://rubinottools.com`
- **Tibia Watch:** `https://tibiawatch.com`
- **Raidbots:** `https://www.raidbots.com`
- **Archon.gg / Warcraft Logs:** `https://www.archon.gg`
- **Raider.IO:** `https://raider.io`
- **ExitLag:** `https://www.exitlag.com`
- **Tibia / Rei dos Coins / Rubini Coins:** `https://www.tibia.com` · `https://www.reidoscoins.com.br` · `https://rubinotcoins.com.br`
