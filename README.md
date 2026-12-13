<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Tibia HuntLab

Ferramenta de análise tática para **Tibia** e **RubinOT** construída com **Next.js (App Router)**, **React 19**, **Tailwind CSS v4** e **Firebase (Auth + Cloud Firestore)**. Inclui laboratório de suprimentos/poções, simulador de dano e rotação (**RTC Caster 0ms** e **Ciclo Fixo**), avaliador econômico de hunts e hub de importação/comparação de **Relatórios Reais do Hunt Analyser**.

View your app in AI Studio: https://ai.studio/apps/4667c732-114d-4fe6-8792-c7983881103b

---

## Executando Localmente

**Pré-requisitos:** Node.js 20+

```bash
# 1. Instalar dependências
npm install

# 2. Configurar variáveis de ambiente (se aplicável)
cp .env.example .env.local

# 3. Rodar em modo de desenvolvimento (porta 3000)
npm run dev
```

---

## Testes & Qualidade

```bash
# Executar toda a suíte unitária e de componentes (Vitest)
npm test

# Executar suíte com relatório de cobertura
npm run test:coverage

# Validar ESLint + regras de segurança Firestore (@firebase/eslint-plugin-security-rules)
npm run lint

# Validar build de produção (Next.js + TypeScript)
npm run build
```

---

## Documentação & Aprendizados

- **[`docs/LEARNINGS.md`](./docs/LEARNINGS.md)** — Lições técnicas sobre o limite de ~1.000 expressões do Firestore Security Rules, uso de `let`, *short-circuit* em checagem de planos, defesa em duas camadas (regras enxutas + sanitização cliente) e protocolo de depuração.
- **[`docs/TESTING_CHECKLIST.md`](./docs/TESTING_CHECKLIST.md)** — Checklist passo a passo da suíte de testes e guia de continuidade/handoff.
- **[`ARCHITECTURE.md`](./ARCHITECTURE.md)** — Mapa de ferramentas e Registro de Decisões Arquiteturais (ADRs 01–09).
- **[`security_spec.md`](./security_spec.md)** — Invariantes de segurança e matriz adversarial (*Dirty Dozen+*) das regras do Firestore.
