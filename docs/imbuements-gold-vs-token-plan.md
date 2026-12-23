# Imbuements: Gold (Market) vs. Gold Token — Estudo Técnico & Plano de Arquitetura

> **Status:** Implementação em andamento (v1 aprovada com **Otimizador Híbrido em Degraus 0 / 2 / 4 / 6 GT**).
> **Localização:** Nova sub-aba **`imbuements`** dentro da tela de **Suprimentos** (`components/SuppliesLab.tsx`), **sem adicionar novo item ao menu lateral**.

---

## 1. Objetivo

Ajudar o jogador de **Tibia / RubinOT** a responder com precisão e rapidez:

1. **Para cada imbuement elegível (`Void`, `Vampirism`, `Strike`) e tier (`Basic`, `Intricate`, `Powerful`), qual combinação exata entre Gold Tokens na NPC Yana e creature products no Market entrega o menor custo real?**
2. Qual é o **preço de equilíbrio (Break-Even)** do Gold Token para cada receita e por degrau?
3. Qual é a **lista de compras pronta** para o kit de hunt do jogador, o **custo total com taxa da Shrine** e o **custo por hora (`gp/h`)**?

---

## 2. Regra Fundamental: Quais Imbuements Aceitam Gold Token?

No Tibia Global (e por padrão no RubinOT), **apenas 3 imbuements** podem ser adquiridos com **Gold Tokens** por meio da NPC **Yana** (localizada na *Adventurers' Guild*):

| Imbuement | ID em `IMBUEMENT_CATALOG` | Efeito Principal | Slots Aplicáveis | Aceita Gold Token? |
| :--- | :--- | :--- | :--- | :---: |
| **Void** | `void` | Mana Leech (3% / 5% / 8%) | Capacete, Arma | Sim |
| **Vampirism** | `vampirism` | Life Leech (5% / 10% / 25%) | Armadura, Arma | Sim |
| **Strike** | `strike` | Critical Hit (detalhe abaixo) | Arma | Sim |
| Todos os demais* | `epiphany`, `chop`, `slash`, `bash`, `precision`, `blockade`, proteções elementais, `featherweight`, `swiftness`, etc. | Skill / ML / Proteção / Utilidade | Variados | **Não** |

> *Observação:* Proteções elementais, boosts de skill/ML e utilitários só podem ser feitos com creature products (Market/farm) ou via **Imbuement Scroll** pronto no Market.

### Bônus de `Strike` (Critical Hit)

Os personagens já possuem valor base nativo de **5% de chance / +10% de dano crítico extra**. O imbuement **Strike** *soma* a esse valor base:

| Tier | Bônus do Imbuement | Total no Personagem |
| :--- | :--- | :--- |
| **Basic** | +5% chance · +5% dano extra | 10% chance · **+15%** dano extra |
| **Intricate** | +5% chance · +15% dano extra | 10% chance · **+25%** dano extra |
| **Powerful** | +5% chance · +40% dano extra | 10% chance · **+50%** dano extra |

---

## 3. Receitas Exatas & Custos em Gold Token (NPC Yana)

A NPC **Yana** vende pacotes **cumulativos por tier**:

- **Basic (Tier 1) = 2 Gold Tokens** (itens do Tier 1)
- **Intricate (Tier 2) = 4 Gold Tokens** (itens do Tier 1 + Tier 2)
- **Powerful (Tier 3) = 6 Gold Tokens** (itens do Tier 1 + Tier 2 + Tier 3)

| Imbuement | Basic (2 GT) | + Intricate (+2 GT = 4 GT) | + Powerful (+2 GT = 6 GT) | Duração |
| :--- | :--- | :--- | :--- | :---: |
| **Void** | `25× Rope Belt` | `25× Silencer Claws` | `5× Some Grimeleech Wings` | 20h |
| **Vampirism** | `25× Vampire Teeth` | `15× Bloody Pincers` | `5× Piece of Dead Brain` | 20h |
| **Strike (Critical)** | `20× Protective Charm` | `25× Sabretooth` | `5× Vexclaw Talon` | 20h |

---

## 4. Otimizador Híbrido em Degraus (0 / 2 / 4 / 6 GT)

A maioria das planilhas usa uma comparação binária **All-or-Nothing** (`0 GT` vs. `6 GT`). Como os pacotes da Yana são cumulativos, existem até **4 rotas reais** para um imbuement **Powerful**:

1. **0 GT (Tudo Market):** compra T1 + T2 + T3 no Market.
2. **2 GT (Basic na Yana) + Market:** troca T1 na Yana e compra T2 + T3 no Market.
3. **4 GT (Intricate na Yana) + Market:** troca T1 + T2 na Yana e compra **apenas T3** no Market.
4. **6 GT (Powerful na Yana):** troca o pacote cheio na Yana.

Para **Basic** existem 2 rotas (`0 / 2 GT`); para **Intricate**, 3 rotas (`0 / 2 / 4 GT`).

### Estudo de Caso Real (Planilha de Referência)

Com `Gold Token = 69.778 gp` (`2 GT = 139.556 gp`, `4 GT = 279.112 gp`, `6 GT = 418.668 gp`):

| Item | Qtd | Unitário | Subtotal |
| :--- | :---: | :---: | :---: |
| Rope Belt | 25 | 9.000 gp | 225.000 gp |
| Silencer Claws | 25 | 12.500 gp | 312.500 gp |
| Some Grimeleech Wings | 5 | 24.200 gp | 121.000 gp |
| Vampire Teeth | 25 | 4.700 gp | 117.500 gp |
| Bloody Pincers | 15 | 17.000 gp | 255.000 gp |
| Piece of Dead Brain | 5 | 45.000 gp | 225.000 gp |
| Protective Charm | 20 | 2.000 gp | 40.000 gp |
| Sabretooth | 25 | 16.500 gp | 412.500 gp |
| Vexclaw Talon | 5 | 13.687 gp | 68.435 gp |

Resultado comparativo para **Powerful (Tier 3)**:

| Imbuement | Tudo Market (0 GT) | Tudo GT (6 GT) | **Melhor Rota Híbrida** | Extra economizado vs. 6 GT |
| :--- | :---: | :---: | :--- | :---: |
| **Void** | 658.500 gp | 418.668 gp | **4 GT + 5× Grimeleech Wings** = **400.112 gp** | **+18.556 gp** |
| **Vampirism** | 597.500 gp | 418.668 gp | **6 GT (pacote cheio)** = **418.668 gp** | — |
| **Strike (Critical)** | 520.935 gp | 418.668 gp | **4 GT + 5× Vexclaw Talon** = **347.547 gp** | **+71.121 gp** |

- **Total do kit (1× Void + 1× Vampirism + 1× Strike):**
  - Tudo no Market: **1.776.935 gp**
  - Tudo em Gold Token (18 GT): **1.256.004 gp** (economia de `520.931 gp`)
  - **Rota Híbrida Ótima (14 GT + 5× Wings + 5× Talons): 1.166.327 gp** — **`89.677 gp` abaixo do "tudo GT"** e **`610.608 gp` abaixo do Market**.

> **Nota para Basic (Tier 1):** com os mesmos preços, `25× Vampire Teeth` (`117.500 gp`) e `20× Protective Charm` (`40.000 gp`) são mais baratos no **Market** do que `2 GT` (`139.556 gp`), enquanto `25× Rope Belt` (`225.000 gp`) compensa em **2 GT**.

---

## 5. Mudanças do Summer Update 2025 (Taxas, Sucesso e Scrolls)

- **100% de sucesso garantido** (taxa extra de proteção removida).
- **Taxas fixas da Imbuing Shrine** (editáveis no painel avançado para compatibilidade com servidores alternativos):
  - **Basic:** `7.500 gp`
  - **Intricate:** `60.000 gp`
  - **Powerful:** `250.000 gp`
- **Impacto econômico:** como a taxa da Shrine é igual em todas as rotas de craft, ela **não altera** o vencedor entre Market e GT nem o Break-Even, mas soma no **Custo Total** e no **`gp/h` (`÷ 20h`)**.
- **Imbuement Scrolls:** `Blank Imbuement Scroll` vendido pelo NPC **Albinius** por **`25.000 gp`**. Permite comparar uma **3ª rota** opcional (`precoScrollPronto` vs. melhor rota de craft + shrine).
- **Taxa do Market (opcional):** `2,5%` por oferta criada (**mínimo `20 gp`**, **máximo `2.500.000 gp`**). Relevante para *Buy Offers*; compra instantânea em *Sell Offer* paga `0%` extra.

---

## 6. Fórmulas Matemáticas & Casos de Borda

1. **Taxa de Market:**
   $$\text{Fee}(v) = \begin{cases} 0 & \text{se } v \le 0 \\ \min(2{.}500{.}000,\; \max(20,\; \lfloor v \times 0{,}025 \rfloor)) & \text{caso contrário} \end{cases}$$
2. **Custo da Rota `(bundleTier ∈ {0..tier})`:**
   - Itens de `t ≤ bundleTier` vêm da Yana: `bundleTokens × goldTokenPrice` (`0, 2, 4 ou 6 GT`).
   - Itens de `t > bundleTier` vêm do Market:
     - **Custo Econômico:** `Σ (qty × unitPrice)` (+ taxa opcional por item se ativada).
     - **Desembolso Imediato (com estoque no depot):** `Σ (max(0, qty - ownedQty) × unitPrice)` (+ taxa opcional).
3. **Break-Even Global (All Market vs. All Token):**
   $$\text{BreakEvenGT} = \frac{\text{MarketMaterialsCost}(0\text{ GT})}{T_{\text{tier}}}$$
4. **Margem Apertada (Empate Técnico):**
   - Quando a diferença entre a melhor rota e a segunda melhor (ou entre `0 GT` e `6 GT`) for inferior a **`2%`**, exibir aviso discreto para evitar deslocamento desnecessário por poucos `gp`.
5. **Custo Total & Custo/Hora:**
   $$\text{TotalCost} = \text{BestMaterialsCost} + \text{ShrineFee}_{\text{tier}}, \qquad \text{CostPerHour} = \frac{\text{TotalCost}}{20}$$

---

## 7. Arquitetura Implementada (v1)

- **Menu lateral:** inalterado.
- **Módulo puro de cálculo:** `lib/imbuements-economy.ts` (reusa IDs `'void' | 'vampirism' | 'strike'` de `IMBUEMENT_CATALOG` em `lib/equipment.ts`, inclui catálogo, constantes, parser seguro de `localStorage`, avaliador de rotas em degraus e agregador de kit + lista de compras).
- **Testes unitários:** `tests/lib/imbuements-economy.test.ts` (valida todos os números da planilha real, degraus híbridos, taxas, estoque, scrolls e margem apertada).
- **Componente de UI:** `components/ImbuementsEconomyPanel.tsx` (controles diretos no topo, 3 KPIs de resumo, 3 cards com tabela de degraus `0/2/4/6 GT` e inputs inline, seção avançada recolhível para taxa do Market / Shrine / estoque / Imbuement Scroll, e lista de compras consolidada com cópia rápida).
- **Integração:** 4ª sub-aba **`imbuements`** em `components/SuppliesLab.tsx` (`SuppliesSubTab = 'calc' | 'table' | 'cap' | 'imbuements'`).
- **Persistência:** `localStorage` (`rubinot-imbuement-prices-v1`), no mesmo padrão de `rubinot-potion-lab-v1`.
- **Idiomas:** `pt-BR`, `en` e `es` em `lib/i18n/types.ts` e `lib/i18n/dictionaries.ts`.

---

## 8. Pontos Opcionais para Validar no RubinOT (Editáveis no App)

- Taxas da Shrine (`7.500 / 60.000 / 250.000 gp`) — editáveis em **Opções avançadas**.
- Taxa do Market (`2,5%`, mín. `20 gp`, máx. `2.500.000 gp`) — toggle opcional em **Opções avançadas**.
- Preço do `Blank Imbuement Scroll` (`25.000 gp` no Global) — comparação direta opcional com o preço do scroll pronto no Market.
- Sincronização em nuvem (Firestore) — pode ser adicionada em etapa futura se desejado.
