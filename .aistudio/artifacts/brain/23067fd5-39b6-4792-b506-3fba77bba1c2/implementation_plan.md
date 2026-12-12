# Plano de Implementação: Aba de Relatórios Reais & Comparativo com Simulações

Nova aba dedicada para importar relatórios reais extraídos do jogo (JSON e texto), enriquecer sessões com dados do Supply Analyser e Impact Analyser (via texto colado, preenchimento manual ou leitura de foto), calcular projeções exatas por hora e cruzar o desempenho real lado a lado com suas simulações salvas de Combate e Hunt.

---

## Revisão do Usuário & Decisões Críticas

> [!IMPORTANT] As decisões abaixo foram confirmadas na etapa de alinhamento e orientam toda a implementação. Revise os pontos técnicos adicionais antes de aprovar.

- **Aba Dedicada ("Relatórios Reais")**: Toda a importação, histórico de sessões reais e painel comparativo ficarão organizados em uma nova aba principal na navegação do workspace.
- **Captura Tripla do Supply & Impact Analyser**: O usuário poderá adicionar dados extras de dano por elemento, Max-DPS, cura e itens gastos colando texto formatado, editando campos estruturados ou enviando uma foto da tela (útil quando o cliente RubinOT bloqueia captura nativa).
- **Normalização pela Duração Exata**: Sessões curtas (como `10m 34s`) terão todas as métricas por hora (`XP/h`, `Raw XP/h`, `Loot/h`, `Supplies/h`, `Balance/h`, `Damage/h`, `Healing/h`, `DPS Médio`, `Kills/h`) recalculadas pelos segundos exatos entre início e fim da sessão, exibindo também os valores brutos originais do jogo para transparência.
- **Comparativo Completo com Simulações Salvas**: Ao vincular um relatório real a uma simulação de Combate e/ou Hunt salva, o painel comparará **DPS real vs. simulado**, **distribuição elemental (%)**, **custo/h com quebra por item** e **lucro/h + XP/h**.
- **Leitura de Foto no Servidor & Sincronização na Nuvem**: A extração via foto usará uma rota segura no servidor sem solicitar chave de API ao usuário. Como o projeto utiliza um projeto Firebase externo configurado localmente, após implementar os novos campos de relatório será necessário publicar a atualização das regras de segurança no Console do Firebase para habilitar a sincronização em nuvem desse novo tipo de registro.

---

## 1. Visão Geral & Conceito Central

- **O que faz**: Transforma o Tibia HuntLab em um ciclo fechado entre **teoria e prática**. O jogador planeja uma rotação ou hunt nos simuladores, executa a hunt no jogo, importa o relatório bruto do Hunt Analyser (e opcionalmente o detalhamento do Supply/Impact Analyser) e enxerga imediatamente onde o desempenho real divergiu do simulado.
- **Público-alvo**: Jogadores de Tibia Global e RubinOT que testam hunts, ajustam prioridades do RTCaster, validam troca de munição/arma elemental ou conferem se o waste e o profit reais batem com o planejado.
- **Valor principal**: Elimina cálculos manuais em planilhas, corrige a distorção de sessões curtas no cliente do jogo (onde `Damage/h` e `Supplies/h` não são projetados abaixo de 1h) e identifica gargalos reais de DPS, downtime entre pulls, elementos ineficientes e consumo real de suprimentos.

---

## 2. Experiência do Usuário & Design Visual

### Fluxos Principais do Usuário

1. **Importação Rápida de Sessão (Estado Vazio e Modal/Painel de Importação)**
   - Ao abrir a aba **Relatórios Reais** sem registros, o usuário vê uma tela limpa explicando o fluxo em 3 passos com botão principal **"Importar Primeiro Relatório"** e um botão opcional para carregar um **exemplo demonstrativo** baseado em uma hunt real (ou colar/arrastar arquivos diretamente na área de drop).
   - O usuário pode enviar um arquivo `.json` exportado pelo jogo ou colar o texto copiado do Hunt Analyser (aceitando separadores tanto com ponto quanto com vírgula).
   - O sistema identifica automaticamente a duração exata (`SessionEnd - SessionStart`), lista de monstros mortos, itens saqueados e métricas principais, permitindo dar um nome amigável à sessão (ex.: *Stonerefiner — Teste Burst Arrow*), selecionar a vocação/servidor e salvar.

2. **Enriquecimento Opcional: Supply & Impact Analyser (3 Formas de Entrada)**
   - Dentro do formulário de criação/edição da sessão (ou em um passo expansível *"Adicionar Supply & Impact Analyser — Plus de Precisão"*), o usuário alterna entre:
     - **Colar Texto**: Cola o bloco copiado manualmente (com tolerância a variações de escrita, como *Suplies* ou *Supplies*), extraindo instantaneamente Gold Value, itens consumidos, Damage Total, Max-DPS, All-Time High, linhas de elemento e Healing.
     - **Ler Foto da Tela (OCR Inteligente)**: Faz upload ou cola da área de transferência (`Ctrl+V`) uma foto tirada do monitor. Enquanto o servidor processa a imagem, o painel exibe estado de carregamento estruturado e, ao concluir, preenche os campos editáveis — inclusive mapeando os ícones elementais do cliente (Físico, Holy, Ice, Fire, Earth, Energy, Death) com destaque visual para conferência rápida caso o usuário queira ajustar algum ícone.
     - **Preenchimento Estruturado Manual**: Campos numéricos diretos para adicionar/remover itens consumidos (`Great Mana Potion`, `Avalanche Rune`, `Burst Arrow`, etc.), escolher elemento e informar dano absoluto/percentual, além de Max-DPS, All-Time High e Healing.

3. **Visão Detalhada do Relatório Normalizado**
   - Cabeçalho com metadados separados por `·` sem excesso de pílulas visuais: data/hora exata, duração calculada (`10m 34s · 634s`), servidor e vocação ativa.
   - **Grade de KPIs (Alinhamento Tabular)**: Exibe lado a lado as métricas normalizadas por hora (`XP/h`, `Raw XP/h`, `Loot/h`, `Supplies/h`, `Balance/h`, `DPS Médio` e `Damage/h`, `Healing/h`) com legenda sutil indicando quando o valor foi projetado a partir de sessão curta (`< 1h`) em comparação ao número bruto do jogo.
   - **Detalhamento Tático em Tabelas Densas**:
     - *Breakdown de Supplies*: Cada item consumido com quantidade na sessão, taxa `/h` exata, preço unitário puxado do catálogo do HuntLab (ou ajustável) e participação `%` no custo real, confrontando a soma com o `Supplies` oficial do relatório.
     - *Impacto & Elementos*: Barra proporcional horizontal limpa por elemento + tabela com dano total, `%` de participação, DPS médio por elemento, Max-DPS e All-Time High.
     - *Monstros & Loot*: Tabelas compactas filtráveis com `Kills/h` por criatura e principais itens dropados.

4. **Vínculo & Comparativo Completo com Simulações Salvas**
   - Na barra superior do relatório analisado, dois seletores permitem vincular:
     - **Simulação de Combate salva** (para comparar DPS, rotação, elementos e custo de mana/runas).
     - **Simulação de Hunt salva** (para comparar XP/h, Loot/h, Custo/h e Balance/h).
   - O painel **Real vs. Simulado** apresenta 4 blocos integrados:
     1. **DPS & Eficiência de Combate**: Compara `DPS Médio Real` e `Max-DPS Real` contra o `DPS Simulado` (Full Box ou Ponderado por Cenários), calculando a **Taxa de Aproveitamento Real (%)** — evidenciando se o jogador manteve a rotação ou teve alto downtime caminhando entre pulls.
     2. **Matriz Elemental Real vs. Esperada**: Confronta a fatia `%` real de cada elemento (ex.: *Holy 49.7% · Physical 40.1% · Ice 10.2%*) contra o esperado pelas magias da simulação e a sensibilidade das criaturas configuradas.
     3. **Custo/h & Consumo de Suprimentos**: Compara `Supplies/h Real` e `Custo por 1kk XP` contra a simulação, destacando quais insumos (poções, runas, munição) puxaram o gasto para cima ou para baixo.
     4. **Resultado Financeiro & XP (Hunt)**: Delta percentual (`+` em esmeralda ou `-` em âmbar/vermelho semântico) para `XP/h`, `Loot/h`, `Supplies/h` e `Balance/h`, acompanhado de dois botões práticos: **"Aplicar números reais no Avaliador de Hunt"** (preenche o simulador com os dados validados desta hunt) e **"Calibrar Simulação"**.

### Identidade Visual & Tema

- **Direção estética**: Segue integralmente o padrão **Tactical & Precision-First** do workspace atual.
- **Paleta & Superfícies**: Fundos e cards planos com borda hairline de `1px` (`--thl-bg`, `--thl-card`, `--thl-card-high`, `--thl-border`) e acento dourado (`--thl-accent`) em todos os 4 temas (*Obsidian Gold*, *Midnight Slate*, *AMOLED Black*, *Clean Daylight*), evitando cards aninhados com sombras pesadas.
- **Tipografia & Leitura Numérica**: Todas as cifras, percentuais, timestamps, deltas e colunas financeiras usam `font-mono tabular-nums` alinhadas à direita em linhas de altura compacta (`36px–44px`). Metadados contextuais usam texto limpo separado por `·`, reservando cores semânticas (verde para superávit/eficiência alta, âmbar para atenção/sessão curta, vermelho para waste/déficit) apenas aos indicadores de estado dos dados.
- **Navegação Desktop e Mobile**: No desktop, a barra lateral passa a listar os 6 módulos principais com conforto. No mobile, mantemos os **5 alvos táteis principais** (`>= 44px`) na barra inferior fixa incluindo **Relatórios**, movendo o acesso de leitura *Fontes & Fórmulas* para o menu superior mobile para evitar aperto ou quebra de texto em telas estreitas.

---

## 3. Decisões de Produto & Trade-Offs

- **Decisão 1 — Cálculo Proporcional pela Duração Exata com Transparência Visual**
  - *Abordagem escolhida*: Calcular `elapsedSeconds` exatamente a partir da diferença entre `SessionStart` e `SessionEnd` (com fallback para `SessionLength` apenas se os timestamps não existirem) e derivar todas as métricas `/h` por `(valorTotal * 3600) / elapsedSeconds`, mantendo um aviso discreto quando `elapsedSeconds < 900s` (menos de 15 minutos) de que a amostra é curta.
  - *Por quê*: Nos relatórios do jogo de `10m 34s`, `SessionLength` é truncado para `00:10h` e campos como `DamageHour` e `Supplies` não são extrapolados corretamente. Calcular pelos segundos exatos revela o ritmo real (ex.: `184.776` em `634s` = `291.4 DPS` reais e `1.049.138 Damage/h`, não `184.776/h`).
  - *Alternativas descartadas*: Exibir apenas os campos `/h` originais do arquivo, o que tornaria impossível comparar uma sessão de teste de 10–15 minutos com simulações baseadas em 1 hora.

- **Decisão 2 — Pipeline Híbrido de Parsing (Determinístico Local + Gemini Vision no Servidor para Fotos)**
  - *Abordagem escolhida*: Parsing 100% local e instantâneo em TypeScript para JSON do Hunt Analyser, texto copiado do Hunt Analyser e texto colado do Supply/Impact Analyser; uso exclusivo de rota Next.js no servidor chamando o modelo multimodal `gemini-4-hydrogen` com esquema JSON estrito para interpretar fotos tiradas do monitor.
  - *Por quê*: Garante resposta instantânea e offline-ready para arquivos e texto colado sem custo de API, enquanto resolve com precisão o caso real do RubinOT (onde capturas de tela nativas são bloqueadas e o usuário fotografa a janela do Supply + Impact Analyser, incluindo reconhecimento dos ícones de elemento sem texto ao lado). O usuário sempre vê e pode corrigir o resultado extraído antes de salvar.
  - *Alternativas descartadas*: OCR tradicional apenas no navegador (como Tesseract), que falha em fontes pixeladas de cliente sobre monitor fotografado em ângulo e não identifica os ícones coloridos de tipo de dano do Tibia.

- **Decisão 3 — Persistência Híbrida (Local + Estrutura de Simulações Existente no Firestore)**
  - *Abordagem escolhida*: Armazenar os relatórios reais no `localStorage` para visitantes e sincronizar na nuvem para usuários autenticados estendendo o catálogo de slots salvos já existente com o tipo `reports` (mantendo o sistema de cotas por plano e permitindo vincular relatórios diretamente aos IDs das simulações de Combate e Hunt salvas).
  - *Por quê*: Reaproveita o modelo de autenticação, planos e barra de gerenciamento já conhecidos pelo usuário, mantendo consistência de limites e funcionamento imediato offline/online.
  - *Alternativas descartadas*: Criar um sistema de banco separado incompatível com os slots salvos ou manter relatórios apenas em memória temporária sem histórico.

- **Decisão 4 — Cruzamento Automático de Preços de Suprimentos**
  - *Abordagem escolhida*: Ao listar os itens do Supply Analyser (como `Great Mana Potion`, `Avalanche Rune`, `Burst Arrow`), o sistema cruza os nomes com o catálogo de poções, runas e munições configurados pelo usuário no workspace (permitindo ajuste manual de preço unitário quando o item não existir no catálogo, como *Brown Mushrooms*) e exibe a reconciliação com o `Gold Value` total informado pelo jogo.
  - *Por quê*: Permite comparar não apenas o gasto em GP total, mas também o preço efetivo por hora de poções vs. runas vs. munição contra o simulador.
  - *Alternativas descartadas*: Tratar `Supplies` apenas como um número único opaco, o que impediria identificar qual suprimento causou variação no custo.

---

## 4. Arquitetura Técnica & Estratégia de Dados *(Referência Técnica)*

### Diagrama de Arquitetura e Fluxo de Dados

```
┌───────────────────────────────────────────────────────────────────────────┐
│                    Workspace Principal & Navegação                        │
│  Sidebar Desktop (6 abas) · Barra Mobile (5 abas) · Catálogo de Poções    │
└───────────────┬─────────────────────────────────────────┬─────────────────┘
                │ aciona aba / lê simulações salvas       │ sincroniza
                ▼                                         ▼
┌──────────────────────────────────────────┐   ┌────────────────────────────┐
│        Aba "Relatórios Reais"            │   │  Camada de Persistência    │
│ ┌──────────────────────────────────────┐ │   │  - LocalStorage (Visitante)│
│ │ Assistente de Importação             │ │   │  - Firestore (reports +    │
│ │  1. Arquivo .json ou Texto Hunt      │ │   │    vínculos combat/hunt)   │
│ │  2. Texto Supply/Impact (opcional)   │ │   └────────────────────────────┘
│ │  3. Foto Analyser -> Formulário      │ │
│ └──────┬──────────────────────────┬────┘ │
│        │ texto / json             │ foto │
│        ▼                          ▼      │
│ ┌─────────────────┐   ┌────────────────┐ │
│ │ Parsers Locais  │   │ Proxy Servidor │ │
│ │ (JSON + TXT +   │   │ Gemini Vision  │ │
│ │  Normalizador   │   │ (Schema JSON   │ │
│ │  de Duração)    │   │  Estruturado)  │ │
│ └──────┬──────────┘   └────────┬───────┘ │
│        └───────────┬───────────┘         │
│                    ▼                     │
│ ┌──────────────────────────────────────┐ │
│ │ Painel Analítico & Comparador        │ │
│ │  - KPIs exatos por hora (<1h alerta) │ │
│ │  - Quebra Supplies / Elementos / Mobs│ │
│ │  - Cruzamento Real vs. Combat & Hunt │◄┼── Lê Simulações Salvas
│ │  - Ação: Aplicar no Avaliador Hunt   │─┼──► Atualiza Avaliador de Hunt
│ └──────────────────────────────────────┘ │
└──────────────────────────────────────────┘
```

### Modelo de Dados & Estado

- **Relatório Real Normalizado (`RealHuntReport`)**:
  - Metadados da sessão: identificador, título editável, servidor (`global` / `rubinot` / `custom`), vocação, `sessionStartIso`, `sessionEndIso`, duração exata em segundos (`durationSeconds`) e formato de origem (`json` ou `txt`).
  - Métricas brutas do jogo: `rawXpGain`, `xpGain`, `lootGp`, `suppliesGp`, `balanceGp`, `damageTotal`, `healingTotal`, além dos valores `/h` originais informados pelo cliente.
  - Métricas normalizadas calculadas dinamicamente: `rawXpPerHour`, `xpPerHour`, `lootPerHour`, `suppliesPerHour`, `balancePerHour`, `damagePerHour`, `averageDps`, `healingPerHour`, `averageHps`, `killsPerHour` e `costPer1kkXp`.
  - Listas estruturadas: `killedMonsters` (`name`, `count`) e `lootedItems` (`name`, `count`).
- **Bloco Plus de Supply & Impact Analyser (`AnalyserBreakdown`)**:
  - `supplies`: valor em ouro informado, valor por hora e lista de itens consumidos (`name`, `count`, preço unitário resolvido opcional).
  - `damage`: `total`, `maxDps`, `allTimeHigh` e array `damageTypes` (`element`: `physical` | `holy` | `ice` | `fire` | `earth` | `energy` | `death` | `lifedrain` | `unknown`, `amount`, `percent`).
  - `healing`: `total`, `maxHps`, `allTimeHigh`.
- **Vínculos de Comparação (`SimulationLinks`)**:
  - Identificadores opcionais `linkedCombatSimId` e `linkedHuntSimId` apontando para as simulações salvas do usuário, permitindo trocar o comparativo em tempo real sem duplicar dados da simulação.

### Mapeamento de Componentes Interativos & Estados

- **Painel de Importação Multi-Entrada**:
  - Drag-and-drop / seletor de arquivo `.json`/`.txt` + área de texto para colar relatórios do Hunt Analyser com detecção automática de formato e feedback imediato de erros de formato (sem perder o texto colado).
  - Subpainel expansível para o **Supply & Impact Analyser** com três abas internas (*Colar Texto*, *Ler Foto*, *Manual*), mantendo sincronia bidirecional: o texto colado ou a foto analisada pelo servidor preenchem os mesmos campos editáveis do modo manual para revisão final.
  - Validação visual de soma dos elementos (`sum(damageTypes)` vs `damageTotal`) e conciliação de itens com o custo total da sessão.
- **Lista de Sessões & Filtros**:
  - Barra de histórico com busca por nome da hunt ou criatura abatida, filtro por vocação e seleção instantânea da sessão ativa, além de botão para importar exemplo demonstrativo em 1 clique.
- **Painel Comparativo Real vs. Simulado**:
  - Seletores vinculados diretamente às simulações salvas de Combate e Hunt do usuário (mostrando estado vazio orientativo caso ainda não existam simulações salvas, com atalho para ir até o simulador e salvar uma).
  - Cards e tabelas de comparação exibindo:
    - *Combate*: `DPS Médio Real` vs. `DPS Simulado`, indicador de eficiência (`%`), `Max-DPS Real` e distribuição elemental comparada.
    - *Economia*: `Supplies/h Real` vs. `Custo/h Simulado`, breakdown por poção/runa/munição e `Balance/h`.
    - *Transferência de Dados*: Botão **"Aplicar dados reais no Avaliador de Hunt"** que preenche os campos de XP/h, Loot/h, Custo/h e duração na aba de Hunt e navega suavemente para ajustes finos.
- **Integração de Segurança & Idiomas**:
  - Rota de API no servidor para análise multimodal de imagem configurada com `gemini-4-hydrogen`, validação de tipo/tamanho de arquivo e retorno tipado com JSON Schema, sem expor credenciais no cliente.
  - Atualização das regras de segurança e esquema do Firestore para validar o novo tipo `reports` mantendo compatibilidade com simulações anteriores, além de traduções completas em PT, EN e ES.
