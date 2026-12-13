# Plano de Testes Unitários, Segurança e Documentação de Aprendizados — Tibia HuntLab

Este plano estrutura a implantação de uma suíte abrangente de testes automatizados (lógica de domínio, sanitização de dados, regras de segurança do Firestore e componentes React interativos), a remoção dos logs temporários de debug e o registro estruturado de todos os aprendizados técnicos obtidos durante a depuração do Firestore.

---

## Revisão do Usuário & Decisões Críticas

> [!IMPORTANT] Todas as definições de escopo foram confirmadas na etapa de alinhamento e orientam a execução abaixo. O único ponto operacional que exige atenção no ambiente local é a execução dos testes contra o emulador do Firestore, que depende de runtime Java (JVM) caso queira rodá-los ao vivo; por isso, combinamos testes com emulador e testes de contrato offline que funcionam em qualquer máquina.

- **Abrangência dos Testes (Confirmado):** Cobertura completa incluindo lógica de negócio e cálculos, sanitizadores de persistência, regras de segurança do Firestore e componentes React interativos.
- **Documentação dos Aprendizados (Confirmado):** Criação de um documento dedicado de aprendizados técnicos somado a um resumo executivo com links no guia inicial do projeto.
- **Limpeza de Debug (Confirmado):** Remoção integral de todos os logs temporários adicionados durante a investigação de permissões antes de consolidar a suíte.

---

## 1. Visão Geral & Objetivos

- **O que entrega:** Confiança automatizada sobre todas as fórmulas matemáticas do Tibia HuntLab, parsers de relatórios do Hunt Analyser, controle de cotas por plano, regras de sanitização antes do envio ao banco, comportamento dos componentes interativos da interface e invariantes de segurança do Firestore.
- **Público-alvo:** Desenvolvimento e manutenção contínua do projeto, garantindo que futuras alterações de fórmulas, novos campos de relatório ou ajustes em regras de segurança não quebrem silenciosamente a persistência em nuvem.
- **Valor principal:** Elimina regressões manuais demoradas e registra de forma permanente as armadilhas reais encontradas no Firestore Security Rules para que nenhum ajuste futuro volte a estourar o orçamento de expressões.

---

## 2. Fluxos Cobertos & Experiência de Verificação

### Fluxos da Interface Cobertos nos Testes de Componentes
- **Laboratório de Suprimentos:** Cálculo unitário e por lote na calculadora rápida, exibição da tabela comparativa de eficiência e abertura/validação do modal de poção customizada.
- **Dano & Rotação + Barra de Personagens:** Troca de vocação/atributos, seleção de slots de personagem conforme limites do plano e acionamento do salvamento/carregamento/exclusão na barra de simulações salvas.
- **Avaliador de Hunt & Relatórios Reais:** Vinculação de simulação de combate, importação/listagem de relatórios e respeito visual às cotas de visitante, plano gratuito e planos pagos.
- **Modais de Conta e Limites:** Fluxo de login e exibição correta de travas de cota ao atingir o limite do plano ativo.

### Fluxo de Documentação & Execução Local
- **Execução unificada:** Comando único de testes capaz de validar cálculos, sanitização, componentes e contratos de segurança em segundos, além de um comando dedicado para a suíte completa com cobertura.
- **Documentação de aprendizados:** Guia claro explicando o problema raiz enfrentado no Firestore, a anatomia do orçamento de expressões, padrões recomendados para regras e protocolo passo a passo para investigar futuras negações de permissão.

---

## 3. Decisões Arquiteturais & Trade-Offs

- **Decisão 1 — Motor de Testes (Vitest + Testing Library + Ambiente DOM Simulado)**
  - *Abordagem escolhida:* Adotar Vitest com ambiente DOM simulado e utilitários da Testing Library para React.
  - *Por quê:* Suporte nativo a TypeScript moderno, resolução direta dos atalhos de importação do projeto, inicialização instantânea e compatibilidade limpa com React 19 e Next.js App Router.
  - *Alternativas consideradas:* Runner nativo do Node (exigiria configuração manual extra para JSX/DOM/aliases) ou Jest (configuração mais pesada para ESM/TypeScript).

- **Decisão 2 — Estratégia Dupla para Regras do Firestore (Emulador + Contrato Offline)**
  - *Abordagem escolhida:* Evoluir a especificação de testes adversariais existente para rodar contra o emulador oficial do Firestore quando disponível, mantendo paralelamente testes unitários offline que verificam se todos os payloads produzidos pelos sanitizadores obedecem exatamente aos campos e limites exigidos pelas regras de segurança.
  - *Por quê:* Garante validação real em runtime quando o emulador está ativo, sem impedir que o restante da suíte passe rapidamente em ambientes sem Java/emulador.

- **Decisão 3 — Remoção Prévia de Todos os Logs Temporários de Debug**
  - *Abordagem escolhida:* Limpar os diagnósticos de criação de workspace e os logs detalhados de depuração de simulações antes de finalizar a bateria de testes.
  - *Por quê:* Evita vazamento de payloads extensos no console do navegador em produção e mantém os testes de sincronização sem ruído no stdout.

- **Decisão 4 — Documento Dedicado de Aprendizados + Resumo no README**
  - *Abordagem escolhida:* Consolidar as lições técnicas (limite de expressões do Firestore, impacto de listas literais em validação de chaves, uso de variáveis `let`, *short-circuit* em leitura de planos e separação entre validação estrutural na borda e validação profunda no cliente) em um documento próprio referenciado a partir do README principal.
  - *Por quê:* Mantém os registros arquiteturais do produto separados das lições operacionais de infraestrutura e depuração.

---

## 4. Arquitetura Técnica da Suíte & Plano de Execução

```
┌──────────────────────────────────────────────────────────────────────┐
│                    SUÍTE DE QUALIDADE TIBIA HUNTLAB                  │
├──────────────────────┬──────────────────────┬────────────────────────┤
│  Camada 1: Domínio   │ Camada 2: Sync/Dados │ Camada 3: Interface UI │
│  (Lógica Pura)       │ (Contratos & Regras) │ (Componentes React)    │
├──────────────────────┼──────────────────────┼────────────────────────┤
│ • Poções e Métricas  │ • Sanitizadores      │ • Calculadora Rápida   │
│ • Magias e RTC 0ms   │ • Merge Local/Nuvem  │ • Barra de Personagens │
│ • Cenários de Pull   │ • Tratamento Erros   │ • Barra de Simulações  │
│ • Avaliador de Hunt  │ • Contrato Payloads  │ • Modais e Fluxo Hunt  │
│ • Relatórios & Parse │ • Spec Firestore     │ • Relatórios & Conta   │
│ • Planos & Cotas     │   (Emulador/Regras)  │                        │
└──────────────────────┴──────────────────────┴────────────────────────┘
                                   │
                                   ▼
┌──────────────────────────────────────────────────────────────────────┐
│            LIMPEZA DE DEBUG + DOCUMENTAÇÃO DE APRENDIZADOS           │
├──────────────────────────────────────────────────────────────────────┤
│ • Remoção de diagnósticos temporários no módulo de sincronização     │
│ • Documento técnico dedicado: Firestore Rules, limites e diagnóstico │
│ • Resumo no README com comandos de teste e links principais          │
└──────────────────────────────────────────────────────────────────────┘
```

### Mapa de Cobertura por Camada

1. **Camada 1 — Núcleo Matemático e Regras de Negócio:**
   - **Poções & Suprimentos:** Cálculo de médias de mana/HP, custo por ponto, densidade por cap (`oz`), formatação compacta de GP e números localizados.
   - **Combate, Magias & RTC Caster:** Fórmulas por vocação (`MS`, `ED`, `EK`, `RP`, `EM`), bônus de crítico e Roda do Destino, modos elementais de Knight, mitigação de criatura, normalização e soma ponderada de cenários de pull, simulação do RTC Caster (0ms, prioridades e conflitos de cooldown) e ciclo fixo.
   - **Avaliador de Hunt:** Custo/h de rotação, lucro líquido, custo por 1kk de XP, consumo de frascos/h, cap necessária e autonomia em minutos.
   - **Relatórios Reais de Hunt:** Conversão de inteiros do Tibia, cálculo de duração exata entre timestamps (e fallback), normalização horária em sessões curtas, parsers `.json` e `.txt` do Hunt Analyser, parser do Supply & Impact Analyser, resolução de preços unitários e cálculo de participação elemental.
   - **Personagens, Planos, Temas & Utilitários:** Geração de nomes padrão, aplicação de perfil ao estado de combate, cálculo de próximo slot livre e verificação de escrita por tier (`free`, `pro`, `elite`).

2. **Camada 2 — Sincronização, Sanitização & Regras Firestore:**
   - **Sanitizadores de Payload:** Garantia de *clamping* numérico, remoção de `undefined`, preenchimento seguro de valores ausentes, limite máximo de 40 poções e preservação de campos opcionais de relatórios/combate.
   - **Reconciliação de Login:** Estratégias de merge entre cache local e estado da nuvem para poções, atributos e preferências.
   - **Contrato Cliente ↔ Firestore Rules:** Validação automatizada de que payloads sanitizados de perfil, workspace, personagem e simulações (`supplies`, `combat`, `hunt`, `reports`) atendem estritamente às chaves obrigatórias, chaves permitidas (`hasOnly`) e limites definidos nas regras publicadas, além da suíte contra o emulador cobrindo os vetores adversariais de acesso e cota.

3. **Camada 3 — Componentes React Interativos:**
   - **Provedores de Teste:** Wrapper reutilizável com contexto de idioma, tema e autenticação simulada (visitante vs. usuário autenticado).
   - **Testes de Comportamento:** Interações de formulário, cálculos reativos em tela, renderização de estados bloqueados por plano, criação/atualização/exclusão de simulações e modais principais.

4. **Camada 4 — Limpeza & Documentação dos Aprendizados:**
   - **Remoção de Debug:** Retirada dos blocos de log e diagnóstico temporário usados na depuração de `workspace/state` e `saveSimulationSlot`, sincronizando também a cópia local das regras publicadas no Firebase.
   - **Registro dos Aprendizados:** Documento dedicado registrando:
     - Por que o erro genérico `Missing or insufficient permissions` pode mascarar estouro do limite de ~1.000 expressões avaliadas por requisição;
     - Como listas literais (`hasOnly`, `hasAll`, `in`), acessos repetidos a mapas aninhados e chamadas múltiplas a `get()`/`exists()` consomem orçamento de expressões;
     - Quando usar `let` para cachear referências e como fazer *short-circuit* seguro antes de ler documentos de assinatura que podem não existir para contas Free;
     - O equilíbrio adotado entre validação profunda na borda (documentos enxutos como perfis/slots) e validação enxuta nas regras + sanitização rigorosa no cliente para documentos compostos (`workspace/state`, `combat`, `reports`);
     - Protocolo prático de depuração (Rules Playground, emulador local e alterações incrementais de uma regra por vez).
   - **Resumo no README:** Adição da seção de testes, comandos disponíveis e referência direta ao documento de aprendizados e à documentação de arquitetura.
