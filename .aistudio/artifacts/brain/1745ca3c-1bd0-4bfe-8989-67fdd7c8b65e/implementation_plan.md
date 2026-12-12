# Multi-Personagens, Simulações Salvas e Estrutura de Planos (Free, Pro & Elite)

Evolução do **Tibia HuntLab** para suportar cadastro de múltiplos personagens, salvamento nomeado de simulações em **Suprimentos**, **Dano & Rotação** e no novo **Avaliador de Hunt**, com separação rigorosa de limites entre **Visitante (Cache Local)**, **Usuário Logado Gratuito** e níveis pagos (**Pro** e **Elite**) protegidos diretamente no backend.

## Decisões Confirmadas e Pontos de Atenção

> [!IMPORTANT]
> Este planejamento incorpora integralmente as decisões confirmadas e traz ajustes de arquitetura para evitar falhas de segurança, frustração no fluxo do visitante e lacunas entre as ferramentas.

- **Estrutura de Planos Confirmada**: **Visitante** (apenas cache local sem salvamento em nuvem), **Gratuito Logado** (`1` personagem e `1` simulação salva por ferramenta), **Pro** (`5` personagens e até `25` simulações por ferramenta) e **Elite** (`15` personagens e até `100` simulações por ferramenta).
- **Fluxo do Visitante Confirmado**: O visitante visualiza os campos e botões de cadastrar personagem e salvar simulação; ao acioná-los, abre-se um convite contextual para entrar com o Google (mantendo em cache local tudo o que já testou).
- **Escopo das Simulações Salvas Confirmado**: Suporte completo nas ferramentas **Suprimentos**, **Dano & Rotação** e **Avaliador de Hunt** (destravando o módulo de Hunt no Hub).
- **Monetização Sem Checkout Real Nesta Etapa (Confirmado)**: Toda a modelagem de assinatura, controle de cota no Firestore e interface de planos/upgrade ficará pronta para plugar Stripe ou Mercado Pago futuramente, com alternância segura apenas via backend/Admin em produção (e simulação controlada apenas para validação).

---

## 1. Análise Crítica, Ajustes de Falhas e Sugestões

### Falhas Identificadas no Fluxo Base e Como Ajustamos

1. **Risco de Burla de Limites no Banco de Dados (Contagem no Cliente vs. Backend)**:
   - *Falha*: Se os personagens fossem criados com IDs aleatórios livres em uma lista comum, um usuário avançado poderia ignorar o bloqueio visual do navegador e gravar vários personagens no banco, pois regras de segurança do Firestore não contam coleções dinamicamente de forma segura.
   - *Ajuste*: Adoção de **Slots Indexados** (`slot_1` a `slot_15` para personagens e `sim_1` a `sim_N` por ferramenta) combinados com um documento de assinatura protegido contra escrita pelo cliente. Assim, o próprio banco rejeita qualquer tentativa de gravar em `slot_2` se o perfil estiver no plano Gratuito.
2. **Frustração ao Preencher Formulário sem Poder Salvar (Visitante)**:
   - *Falha*: Deixar o visitante preencher todo um cadastro novo de personagem e só bloquear na hora final de enviar gera sensação de erro.
   - *Ajuste*: Os campos do simulador continuam 100% editáveis em cache local para testes livres, mas os botões explícitos **Cadastrar Personagem** e **Salvar Simulação** abrem imediatamente o modal de convite para **Entrar com Google**, explicando que os dados atualmente na tela serão preservados automaticamente na primeira sincronização.
3. **Ferramentas sem Estado Completo Salvável e Avaliador "Em Breve"**:
   - *Falha*: Atualmente **Suprimentos** salva apenas preços globais de poções (sem guardar simulações específicas de lote ou comparação de carga/cap), e o **Avaliador de Hunt** ainda não possui tela funcional.
   - *Ajuste*: Padronização de um modelo de **Simulação Salva por Ferramenta** e entrega do **Avaliador de Hunt** funcional, cruzando XP/h e Loot/h com o custo real de poções e rotação calculado nas outras abas.
4. **Efeito de Downgrade de Plano**:
   - *Ajuste*: Caso um assinante **Pro/Elite** faça downgrade para o **Gratuito**, nenhum personagem extra é apagado — apenas o `slot_1` permanece editável e os demais slots ficam visíveis em modo somente leitura até reativação.

### Sugestões de Alto Valor para Expansão do Produto

- **Comparador Lado a Lado (Pro / Elite)**: Comparar duas simulações salvas (por exemplo, *Hunt A vs. Hunt B* ou *Build Física vs. Elemental*) exibindo a diferença exata de DPS, gasto por hora e lucro líquido.
- **Presets Rápidos de Hunts Conhecidas**: Biblioteca inicial embutida com matrizes elementais e mitigação de hunts populares (*Asura Mirror, Cobra Bastion, Flimsy, Roshamuul*) para preencher a criatura em 1 clique no simulador.
- **Indicador de Uso da Cota + Página de Planos Clara**: Barra discreta de capacidade (`1/1 personagem`, `1/1 simulação`) ao lado do seletor de personagens e comparativo objetivo entre os níveis **Visitante**, **Gratuito**, **Pro** e **Elite**.

---

## 2. Experiência do Usuário e Design Visual

### Fluxos Principais do Usuário

1. **Visitante (Cache Local Ativo + Convite Inteligente)**:
   - Navega por **Início**, **Suprimentos**, **Dano & Rotação** e **Avaliador de Hunt** com tudo persistido localmente no navegador.
   - Enxerga a barra de **Personagem Ativo** no topo de **Dano & Rotação** (e no card **Perfil Ativo** da barra lateral / menu mobile) exibindo o perfil temporário local + botão **+ Novo Personagem** (com indicador discreto de conta necessária).
   - Ao clicar em **+ Novo Personagem** ou **Salvar Simulação**, abre um modal limpo explicando os benefícios da conta Google (1 personagem grátis na nuvem + sincronização entre PC e celular), com CTA primário **Continuar com o Google** e opção **Continuar só no cache local**.
2. **Usuário Logado (Plano Gratuito — 1 Personagem + 1 Simulação por Ferramenta)**:
   - Possui o **Slot 1** desbloqueado na nuvem para manter seu personagem principal (Nome, Vocação, Mundo/Servidor, Level, ML/Skills, Arma, Modo Elemental) e **1 simulação salva** em cada ferramenta (**Suprimentos**, **Dano & Rotação** e **Avaliador de Hunt**).
   - Ao clicar em **+ Novo Personagem** para criar um segundo personagem (ou salvar uma segunda simulação), abre o modal de planos mostrando a tabela comparativa **Gratuito vs. Pro (5 chars) vs. Elite (15 chars)**.
3. **Usuário Pro / Elite (Multi-Personagens + Biblioteca de Simulações)**:
   - Alterna entre seus **5 (Pro)** ou **15 (Elite)** personagens com 1 clique pelo seletor no **Perfil Ativo** (barra lateral / menu mobile) ou direto no cabeçalho de **Dano & Rotação** e **Avaliador de Hunt**.
   - Salva, renomeia, carrega e exclui múltiplas simulações nomeadas (ex.: *"Cobra Bastion - Fire Wave"*, *"Asura Mirror - 2h Hunt"*, *"Lote Economic UMP 800x"*) vinculando cada simulação ao personagem escolhido.
4. **Novo Módulo: Avaliador de Hunt**:
   - Integrado à navegação principal e ao card do Hub (substituindo o aviso "Em breve"), permite selecionar o personagem ativo, a poção/rotação de referência e informar **XP/h bruta**, **Loot/h estimado** e **Imbuements/Supply extra/h**, calculando automaticamente **Lucro Líquido/h**, **Custo por 1kk de XP** e **Autonomia da Cap**.

### Identidade Visual, Layout e Consistência

- **Direção Visual SaaS Tática (4 Temas + 3 Idiomas)**: Uso integral dos tokens `--thl-*` nos quatro temas (**Obsidian Gold**, **Midnight Slate**, **AMOLED Black**, **Clean Daylight**) e tradução completa em **PT-BR**, **EN-US** e **ES**.
- **Superfícies Limpas e Sem Ruído**: Controles de troca de personagem e lista de simulações salvas seguem elevação única (`1px solid var(--thl-border)`), sem cartões aninhados excessivos, sem cápsulas decorativas em metadados estáticos (usando texto limpo com separador `·`) e com números em `font-mono tabular-nums`.
- **Responsividade Mobile (`>= 44px`)**: No celular, a troca rápida de personagem e acesso aos planos aparece de forma tátil no drawer de **Perfil Ativo** do cabeçalho e em seletores compactos no topo de cada ferramenta, mantendo o foco da navegação principal.

---

## 3. Principais Decisões de Produto e Trade-Offs

- **Slots Indexados (`slot_1..slot_15`) vs. Coleção Aberta com IDs Aleatórios**:
  - *Escolha*: Documentos com identificadores fixos por índice de slot (`slot_1`, `slot_2`...) validados contra o nível do plano no documento de assinatura.
  - *Motivo*: Permite que as regras de segurança do Firestore bloqueiem matematicamente a criação além do limite do plano sem exigir servidor dedicado só para contar documentos.
- **Documento de Plano Somente-Leitura no Cliente**:
  - *Escolha*: O usuário autenticado apenas **lê** seu plano/cota no Firestore; alterações de plano (`free` -> `pro` -> `elite`) ficam bloqueadas para escrita direta via SDK do navegador.
  - *Motivo*: Garante integridade total da monetização quando o webhook de pagamento (Stripe ou Mercado Pago) for conectado no futuro.
- **Unificação de Preços Globais de Poções vs. Simulações por Personagem**:
  - *Escolha*: Preços editados do Market permanecem compartilhados no workspace (ajustados por servidor), enquanto atributos de combate pertencem a cada **Personagem**, e análises específicas pertencem às **Simulações Salvas**.
  - *Motivo*: Evita que o jogador tenha que re-digitar o preço da Great Mana Potion toda vez que trocar do seu Master Sorcerer para o seu Elder Druid.

---

## 4. Arquitetura Técnica e Estratégia de Dados *(Referência Técnica)*

### Diagrama de Arquitetura e Controle de Níveis

```
┌────────────────────────────────────────────────────────────────────────────┐
│                        Interface do Usuário (UI)                           │
│                                                                            │
│  ┌─────────────────────┐  ┌──────────────────────┐  ┌───────────────────┐  │
│  │ Seletor Personagem  │  │ Ferramentas:         │  │ Modais Contextuais│  │
│  │ (Perfil Ativo +     │◄►│ • Suprimentos        │◄►│ • Convite Google  │  │
│  │  Barra do Simulador)│  │ • Dano & Rotação     │  │   (Visitante)     │  │
│  └──────────┬──────────┘  │ • Avaliador de Hunt  │  │ • Planos / Upgrade│  │
│             │             └──────────┬───────────┘  │   (Free→Pro/Elite)│  │
└─────────────┼────────────────────────┼──────────────┴───────────────────┘
              │                        │
              ▼                        ▼
┌────────────────────────────────────────────────────────────────────────────┐
│              Orquestrador de Estado, Cache & Cotas (Cliente)               │
│                                                                            │
│  • Visitante: lê/grava 100% em localStorage (bloqueia gravação em nuvem)   │
│  • Logado: consulta Plano (Free=1 | Pro=5 | Elite=15) e sincroniza slots   │
│  • Troca de Personagem carrega instantaneamente Level, Skills e Vocação    │
└─────────────────────────────┬──────────────────────────────────────────────┘
                              │
                              ▼
┌────────────────────────────────────────────────────────────────────────────┐
│               Cloud Firestore + Regras de Segurança (Backend)              │
│                                                                            │
│  /users/{uid}                      → Perfil privado (somente dono)         │
│  /users/{uid}/subscription/plan    → { tier, maxChars, maxSimsPerTool }    │
│                                      (leitura dono; escrita bloqueada)     │
│  /users/{uid}/workspace/state      → Poções, prefs e activeCharacterSlot   │
│  /users/{uid}/characters/{slotId}  → slot_1..slot_15 (validado pelo tier)  │
│  /users/{uid}/simulations/{simId}  → supplies_*, combat_*, hunt_*          │
└────────────────────────────────────────────────────────────────────────────┘
```

### Modelo de Dados e Limites por Nível

| Recurso | Visitante (Sem Conta) | Logado Gratuito (`free`) | Plano Pro (`pro`) | Plano Elite (`elite`) |
| :--- | :--- | :--- | :--- | :--- |
| **Armazenamento** | Cache local do navegador | Nuvem + Cache local | Nuvem + Cache local | Nuvem + Cache local |
| **Personagens Salvos** | `0` na nuvem (1 rascunho local) | `1` personagem (`slot_1`) | Até `5` personagens (`slot_1..5`) | Até `15` personagens (`slot_1..15`) |
| **Simulações — Suprimentos** | Rascunho local | `1` salva (`supplies_1`) | Até `25` nomeadas | Até `100` nomeadas |
| **Simulações — Dano & Rotação** | Rascunho local | `1` salva (`combat_1`) | Até `25` nomeadas | Até `100` nomeadas |
| **Simulações — Avaliador Hunt** | Rascunho local | `1` salva (`hunt_1`) | Até `25` nomeadas | Até `100` nomeadas |

### Mapeamento de Interações e Segurança

- **Carregamento em 1 Clique de Personagem**: Ao selecionar outro personagem salvo na lista (`slot_1` .. `slot_N`), o estado ativo do simulador atualiza imediatamente com `name`, `serverPreset`, `vocation`, `level`, `magicLevel`, `meleeSkill`, `distanceSkill`, `weaponAttack`, `knightWeaponMode`, `knightWeaponElement` e `referenceManaPotionId`, preservando o preço global de mercado das poções.
- **Criação e Edição Protegidas por Regra**:
  - Antes de escrever em qualquer `slot_K` (`K > 1`) ou `sim_K` (`K > 1`), a regra no Firestore consulta `/users/{uid}/subscription/plan` (via leitura única no documento pai, respeitando a ordem anti-Denial-of-Wallet) e valida se o índice solicitado pertence à faixa permitida para aquele `tier`.
  - Se o documento de assinatura ainda não existir no primeiro login, a primeira gravação permitida cobre exclusivamente `slot_1` e `*_1` (o equivalente ao plano Gratuito padrão), impedindo escalonamento de privilégio mesmo sem backend de pagamento ativo.
- **Conversão e Transição Segura do Visitante**:
  - Se o visitante clicar em **+ Novo Personagem** ou **Salvar Simulação**, nenhum dado é enviado ao Firestore; o modal convida para autenticar com Google.
  - Concluindo o login, o rascunho atual de atributos em `localStorage` é promovido automaticamente para o `slot_1` (se ainda não houver personagem salvo na conta), garantindo continuidade imediata sem perda de configuração.
