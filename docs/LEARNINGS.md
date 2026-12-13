# Aprendizados de Engenharia — Firestore Security Rules & Testes (Tibia HuntLab)

Este documento consolida as lições técnicas aprendidas durante a depuração das permissões do Cloud Firestore (`users/{uid}/workspace/state` e `users/{uid}/simulations/{simId}`) e a estruturação da suíte de testes automatizados do **Tibia HuntLab**.

---

## 1. Causa Raiz: `Missing or insufficient permissions` por Estouro de Expressões

Durante a integração do Firestore, operações válidas em `workspace/state`, simulações de `Combat` e `Reports` com `linkedCombatSnapshot` retornavam `Missing or insufficient permissions.`, mesmo quando cada sub-validação funcionava isoladamente:

- `potions[0]` + `combatStats` (núcleo) → **passava**
- `combatStats` (núcleo) + `runePrices` → **passava**
- `potions[0]` + `combatStats` + `runePrices` juntos → **falhava**

### Por que isso acontece?
O motor de Security Rules do Cloud Firestore impõe limites rígidos por requisição:
- **~1.000 expressões avaliadas por requisição** (incluindo operadores, acessos a propriedades, chamadas de função, cada elemento literal em listas de `hasOnly(...)` / `hasAll(...)` / `in [...]` e reavaliações de parâmetros aninhados).
- **Máximo de 10 chamadas `get()` / `exists()`** por operação em documento único.
- **Máximo de 10 variáveis `let` por função** e profundidade máxima de chamadas de função de **20**.

Quando uma regra ultrapassa o limite de expressões em runtime, o Firestore interrompe a avaliação e **devolve exatamente o mesmo erro genérico** (`permission-denied` / `Missing or insufficient permissions`) de uma regra que retornou `false`.

---

## 2. Padrões que Economizam Expressões Sem Perder Segurança

### A. `let` para evitar reavaliação de mapas aninhados e chamadas `get()`
No Firestore Rules, parâmetros de função podem ser reavaliados a cada acesso quando o argumento é um caminho aninhado (ex.: `incoming().combatStats.elementSensitivities`). Guardar o sub-objeto ou resultado de `get()` em uma variável `let` garante avaliação única:

```javascript
function isPaidSimulationSlot(userId, simId) {
  let tier = planTier(userId);
  return (tier == 'pro' && simId.matches('^(supplies|combat|hunt|reports)_([1-9]|1[0-9]|2[0-5])$')) ||
    (tier == 'elite' && simId.matches('^(supplies|combat|hunt|reports)_([1-9]|[1-9][0-9]|100)$'));
}
```

### B. *Short-circuit* seguro antes de consultar `subscription/plan`
Contas do plano gratuito (`free`) podem não possuir o documento `users/{uid}/subscription/plan` criado no banco. Se a regra lê o plano antes de checar o slot gratuito (`slot_1` ou `*_1`), gera leitura desnecessária ou erro de documento ausente.

Padrão adotado em `firestore.rules`:
1. O `return` principal verifica primeiro `slotId == 'slot_1' || isPaidCharacterSlot(userId, slotId)`.
2. A função auxiliar `planTier(userId)` usa `exists(...) ? get(...).data.tier : 'free'`.
3. Assim, usuários `free` usando o slot 1 nem sequer acionam `exists`/`get`.

### C. Onde aplicar validação profunda vs. validação enxuta nas regras
- **Documentos simples e críticos** (`users/{uid}`, `characters/{slotId}`, simulações `supplies` e `hunt`): mantêm `hasAll`, `hasOnly`, enums e faixas numéricas completas diretamente no `firestore.rules`.
- **Documentos compostos e profundos** (`workspace/state`, `combat` e `reports` com `linkedCombatSnapshot`): validar cada sub-campo profundamente em conjunto estoura o orçamento de expressões. A fronteira segura ficou dividida em:
  1. **No Firestore Rules (borda obrigatória):** autenticação verificada (`isVerifiedUser()`), isolamento de dono (`isOwner(userId)` e `ownerId == request.auth.uid`), integridade de chaves no nível raiz (`keys().hasOnly(...)` e `affectedKeys().hasOnly(...)`), timestamps do servidor (`request.time`), limites de tamanho de listas/mapas (`.size() <= N`) e validação dos campos principais.
  2. **No Cliente (`lib/firebase/workspaceSync.ts`):** sanitização determinística (`sanitizeWorkspacePayload`, `sanitizeCombatSimPayload`, `sanitizeReportSimPayload`, etc.) garantindo tipos, *clamping* numérico, ausência de `undefined` e truncamento antes de qualquer `setDoc`/`updateDoc`.
  3. **Nos Testes de Contrato (`tests/firestore-rules-contract.test.ts`):** garantia automatizada de que tudo que os sanitizadores produzem continua 100% compatível com o `firestore.rules`.

### D. Atenção a `null` vs. `undefined` e campos opcionais
- O Firestore **rejeita `undefined`** em payloads do SDK cliente; campos ausentes devem ser omitidos ou explicitamente `null`.
- Em `isValidUserProfile`, aceitar `displayName == null || (displayName is string && ...)` e `photoURL == null || ...` evita falhas caso o provedor OAuth retorne `null`.
- Em `isValidReportSimPayload`, aceitar `null` em campos opcionais como `linkedCombatSnapshot` e `analyserExtra` protege contra serializações vindas do estado da UI.

---

## 3. ESLint vs. Comportamento Real

O plugin `@firebase/eslint-plugin-security-rules` (executado via `npm run lint`) valida sintaxe e vulnerabilidades clássicas (`openRead`, `openWrite`, `redundantMatch`), **mas não detecta**:
- estouro do limite de 1.000 expressões em runtime;
- divergências entre o payload real enviado pelo cliente e as listas `hasAll`/`hasOnly`;
- valores reais que violam regex ou limites numéricos.

Por isso, toda alteração futura deve seguir este protocolo:
1. Alterar **uma regra por vez** em `firestore.rules`.
2. Conferir o payload real sanitizado (via teste unitário de contrato em `tests/` ou Rules Playground).
3. Evitar deixar logs de debug (`console.log` de payloads) em código de produção após concluir a depuração.
4. Rodar `npm test` + `npm run lint` + `npm run build` antes de publicar novas regras.

---

## 4. Organização da Suíte de Testes

A suíte do projeto usa **Vitest** + **Testing Library** (`jsdom`) cobrindo quatro camadas:
1. **Domínio (`tests/lib/`):** cálculos de poções, magias, RTC Caster 0ms, cenários de pull, avaliador de hunt, parser de Hunt Analyser e planos/personagens.
2. **Persistência (`tests/lib/workspaceSync.test.ts`):** sanitização completa, merge entre cache local e nuvem e tratamento de erros do Firestore.
3. **Contrato & Segurança (`tests/firestore-rules-contract.test.ts`):** validação de sincronia entre sanitizadores e regras do `firestore.rules`, além da especificação adversarial (`firestore.rules.test.ts`).
4. **Componentes React (`tests/components/`):** testes de interação nos formulários, calculadoras, barras de personagem/simulação, modais e fluxos principais.
