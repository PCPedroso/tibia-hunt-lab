# Checklist de Execução — Testes Unitários & Documentação (Tibia HuntLab)

Este arquivo funciona como **controle persistente de progresso e handoff**. Cada item só deve ser marcado com `[x]` após implementação e verificação bem-sucedida. Caso a sessão seja interrompida, o próximo desenvolvedor deve continuar a partir do primeiro item `[ ]`.

---

## Como Rodar e Continuar

```bash
# 1. Rodar toda a suíte de testes unitários e componentes
npm test

# 2. Rodar testes com cobertura
npm run test:coverage

# 3. Validar tipagem e regras de segurança + ESLint
npm run lint && npx tsc --noEmit
```

---

## Progresso Passo a Passo

### Etapa 1 — Limpeza de Debug & Controle
- [x] Remover logs temporários de debug (`SIM DEBUG`, `SIM FULL` e `diagnoseWorkspaceCreatePayload`) de `lib/firebase/workspaceSync.ts`
- [x] Criar este checklist persistente de progresso (`docs/TESTING_CHECKLIST.md`)

### Etapa 2 — Infraestrutura de Testes (Vitest + Testing Library)
- [x] Instalar dependências de teste (`vitest`, `@vitejs/plugin-react`, `@testing-library/react`, `@testing-library/jest-dom`, `@testing-library/user-event`, `jsdom`)
- [x] Configurar `vitest.config.ts`, `vitest.setup.ts` e scripts `test` / `test:coverage` em `package.json`

### Etapa 3 — Documentação de Aprendizados & README
- [x] Criar `docs/LEARNINGS.md` documentando os aprendizados sobre Firestore Security Rules, limite de ~1.000 expressões, `let`, *short-circuit* de planos e estratégia de testes
- [x] Atualizar `README.md` com resumo do projeto, comandos de teste e links para `docs/LEARNINGS.md`, `ARCHITECTURE.md` e `docs/TESTING_CHECKLIST.md`

### Etapa 4 — Testes Unitários dos Módulos de Domínio (`lib/`)
- [x] `tests/lib/potions.test.ts` — métricas de poções, custo/ponto, densidade/oz, formatação GP/números e filtros
- [x] `tests/lib/plans-characters-theme-utils.test.ts` — planos/cotas, perfis de personagem, temas/presets e `cn()`
- [x] `tests/lib/hunts.test.ts` — `evaluateHuntSession`, presets de hunt e autonomia de cap
- [x] `tests/lib/spells.test.ts` — cálculo de dano por vocação (`MS`, `ED`, `EK`, `RP`, `EM`), crítico/wheel, mitigação, sensibilidades, cenários de pull, RTC Caster 0ms e ciclo fixo

### Etapa 5 — Testes de Relatórios Reais, Sync Firebase & Regras Firestore
- [x] `tests/lib/realReports.test.ts` — `parseTibiaInteger`, duração exata, normalização horária, parsers JSON/TXT do Hunt Analyser, parser Supply/Impact Analyser e resolução de custos
- [x] `tests/lib/workspaceSync.test.ts` — sanitizadores de payload (`workspace`, `character`, `supplies`, `combat`, `hunt`, `reports`), merges no login, remoção de `undefined` e `handleFirestoreError`
- [x] `tests/firestore-rules-contract.test.ts` — contrato entre payloads sanitizados e `firestore.rules` (chaves `hasAll`/`hasOnly`, bounds, IDs, invariantes e especificação adversarial)

### Etapa 6 — Testes de Componentes React Interativos (`components/`)
- [x] `tests/test-utils.tsx` — wrapper com `I18nProvider` e mocks de `useAuth` / `next/image`
- [x] `tests/components/QuickUnitCalculator.test.tsx` e `tests/components/PotionComparisonTable.test.tsx`
- [x] `tests/components/CharacterBar.test.tsx` e `tests/components/SavedSimulationsBar.test.tsx`
- [x] `tests/components/AddCustomPotionModal.test.tsx` e `tests/components/AccountModals.test.tsx`
- [x] `tests/components/DecisionHub.test.tsx`, `tests/components/SuppliesLab.test.tsx` e `tests/components/HuntEvaluator.test.tsx`
- [x] `tests/components/RealReportsHub.test.tsx` e `tests/components/SpellDamageCalculator.test.tsx`

### Etapa 7 — Validação Final
- [x] Executar `npm test` (100% passando)
- [x] Executar `npm run build` + `npm run lint` (0 erros)
- [x] Marcar todos os itens concluídos neste checklist
