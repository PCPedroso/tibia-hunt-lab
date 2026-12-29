# Checklist — Planos Pagos e Pix (Mercado Pago · API de Orders)

Guia prático para acompanharmos cada etapa da monetização do **Tibia HuntLab** com **Pix via Mercado Pago (Checkout Transparente · API de Orders)** e, em seguida, a promoção do **Discord** usando a mesma base de expiração (`expiresAt`).

> **Regra de ouro de segurança:** nunca cole tokens de produção no chat nem suba credenciais para o GitHub. Chaves privadas ficam apenas nas variáveis de ambiente do servidor (`.env.local` / segredos do deploy).

---

## 1. Preços e Estrutura Aprovada (Pix pré-pago por período)

Sem renovação automática surpresa (mesmo conceito de *Premium Time*):

| Plano | Limites (já no app) | 30 dias | 90 dias (~17% off) | 365 dias (~25% off) |
| :--- | :--- | :---: | :---: | :---: |
| **Free** | 1 char · 1 sim/ferramenta | R$ 0 | R$ 0 | R$ 0 |
| **Pró** | 5 chars · 25 sims/ferramenta · comparador + gráficos Economia e Suprimentos | **R$ 14,90** | **R$ 36,90** | **R$ 134,00** |
| **Elite** | 15 chars · 100 sims/ferramenta · + gráficos Eficiência (Scatter/Radar) | **R$ 29,90** | **R$ 74,90** | **R$ 269,00** |

- **Taxa estimada Pix Mercado Pago (Checkout Transparente):** `0,99%` por transação (recebimento imediato).
  - R$ 14,90 → ~R$ 14,75 líquidos · R$ 29,90 → ~R$ 29,60 líquidos.
- **Ao vencer o prazo:** a conta volta automaticamente para `free`, **sem apagar** personagens ou simulações extras (apenas bloqueia criar novos até renovar ou ficar dentro do limite).

---

## 2. Configurações Externas (O que você precisa preparar)

### Mercado Pago Developers
- [x] Criar aplicação com **Checkout Transparente** → **API de Orders**
- [x] Criar ambiente/credenciais de **Teste** no painel
- [ ] Confirmar **Chave Pix** cadastrada na conta Mercado Pago (para recebimentos reais)
- [ ] Localizar e guardar (fora do Git) as credenciais de **Teste**:
  - [ ] `MP_ACCESS_TOKEN` *(Access Token de Teste)*
  - [ ] `MP_WEBHOOK_SECRET` *(Assinatura secreta na aba Webhooks)*
- [x] Configurar URL de Webhook de Teste (após a Etapa 3 da implementação) apontando para `/api/payments/mercadopago/webhook`
- [x] Habilitar o tópico/evento **`Order (Mercado Pago)`** no webhook
- [ ] *(Somente no Go-Live)* Gerar e cadastrar credenciais de **Produção** + atualizar URL pública no webhook

### Firebase (`able-walker-pdrm3`) — Autenticação do Robô (Starter Tier)
- [x] **Confirmar tipo de propriedade do projeto `able-walker-pdrm3`:**
  - [ ] É projeto **próprio seu** (com faturamento/IAM no Google Cloud)?
  - [x] Ainda é **Starter Tier** gerenciado pelo AI Studio *(Admin SDK sem acesso IAM para gravar no Firestore pelo servidor)*
- [x] **Solução ativa no Starter Tier (sem `firebase-admin`):** usuário robô dedicado no Firebase Auth (E-mail/Senha, UID `nLCCfISOnQcCbxYdsFB1h4gQPAD2`) com regra de menor privilégio `isPaymentBot()` em `firestore.rules` (excluído de `isAdmin()`).
- [ ] Confirmar **Authentication → Método de login → E-mail/senha** ativado no Firebase Console (`able-walker-pdrm3`).
- [ ] Publicar as **`firestore.rules` atualizadas** (com `isPaymentBot()` e idempotência em `pix_orders`) no banco `ai-studio-rubinotpotionlab-b1501378-7293-43f1-a662-c8cc5737a831`.
- [ ] *(Futuro, opcional após Upgrade)* Migrar para `firebase-admin` com `roles/datastore.user` caso o projeto saia do Starter Tier.

### Variáveis de ambiente (`.env.example` + AI Studio Secrets)
- [x] Declaradas no `.env.example`:
  - `MP_ACCESS_TOKEN=` *(server-only — nunca prefixar com `NEXT_PUBLIC_`)*
  - `MP_WEBHOOK_SECRET=` *(server-only)*
  - `MP_API_BASE_URL=https://api.mercadopago.com` *(padrão oficial com allowlist HTTPS)*
  - `APP_PUBLIC_URL=` *(opcional — **deixe em branco/não cadastrada**, sem `"none"`, para usar `APP_URL` automaticamente)*
  - `PAYMENT_BOT_EMAIL=` *(server-only — e-mail da conta robô `robo@tibiahuntlab.ai.studio`, UID `nLCCfISOnQcCbxYdsFB1h4gQPAD2`)*
  - `PAYMENT_BOT_PASSWORD=` *(server-only — senha da conta robô; nunca commitar no Git)*
- [ ] Preencher `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET`, `PAYMENT_BOT_EMAIL` e `PAYMENT_BOT_PASSWORD` nos **Secrets do AI Studio** (inclusive no ambiente de quem publica o app).

---

## 3. Etapas de Implementação Técnica

### Fase 1 — Preços, catálogo, expiração (`expiresAt`) e Promoções Discord *(Starter Tier Ready)*
- [x] Catálogo único (`lib/billing.ts`) com `tier`, `durationDays` (`30 | 90 | 365`) e `amountBrl`
- [x] `lib/plans.ts` e `lib/firebase/adminService.ts` atualizados para `expiresAt`, `source` e `promoCode`
- [x] `firebase-blueprint.json` atualizado com `UserSubscriptionPlan`, `PlanGrantRecord.expiresAt`, `promo_codes` e `promo_redemptions`
- [x] `firestore.rules` atualizadas:
  - [x] `expiresAt > request.time` dentro de `planTier(userId)` (expiração automática sem cron job)
  - [x] Clientes comuns continuam bloqueados de alterar `tier`/`expiresAt` arbitrariamente
  - [x] Resgate atômico de `promo_codes` + `promo_redemptions` via `writeBatch` (sem Admin SDK)
- [x] `tests/firestore-rules-contract.test.ts` e `tests/lib/billing.test.ts` criados/atualizados
- [x] **Publicar `firestore.rules` atualizadas** no console do Firebase (`able-walker-pdrm3`)
- [x] Preços reais atualizados em `lib/i18n/dictionaries.ts` (PT-BR, EN, ES)

### Fase 2 — Backend seguro (Mercado Pago · API de Orders + Robô Firebase)
- [x] Helper server-only `lib/server/mercadopago.ts` (validação HTTPS allowlist + HMAC `timingSafeEqual` + `uid` no `external_reference`, sem `firebase-admin`)
- [x] Helper server-only `lib/server/firebase-robot.ts` (instância Firebase nomeada `payment-bot` com `firestoreDatabaseId` explícito, login E-mail/Senha e `runTransaction` idempotente)
- [x] Rota `POST /api/payments/pix` (exige Firebase ID token verificado, deriva `uid`/`payerEmail` do token, preço exclusivamente de `lib/billing.ts`, retorna `activationMode: 'auto_robot'` quando configurado)
- [x] Rotas `GET /api/payments/[id]` e `POST /api/payments/[id]/cancel` (exigem Firebase ID token e validam dono do pedido ou admin)
- [x] Rota `POST /api/payments/mercadopago/webhook` (valida `x-signature` HMAC + reconsulta `/v1/orders/{id}` + confere `paid`, moeda `BRL` e valor exato contra `lib/billing.ts` + ativa automaticamente via robô + retorna `500` em erros temporários para retry)
- [x] Testes unitários em `tests/app/api-payments-webhook.test.ts` cobrindo HMAC, status, moeda, valor, idempotência e retry `500`
- [ ] *(Futuro, após Upgrade do Firebase)* Trocar opcionalmente o robô por `firebase-admin` com `roles/datastore.user`

### Fase 3 — Interface de Checkout no `PlansModal` e Painel Admin
- [x] Seletor de período (**30 / 90 / 365 dias**) com destaque de economia (`-17%` / `-25%`)
- [x] Botão **Pagar com Pix** → exibe QR Code + Copia e Cola + contador + **Verificar pagamento** (enviando `Authorization: Bearer <idToken>`)
- [x] Exibição da data de vencimento do plano ativo (`Válido até DD/MM/AAAA`) e aviso de expiração
- [x] Card **Código Promocional (Discord)** no `PlansModal` + leitura automática de `?promo=CODE`
- [x] Aba **Promoções** e campo **Duração** (7/30/90/365d/Sem vencimento) + aba **Pix** no **Painel Admin** mantida como reserva para ativação manual em caso de falha excepcional

---

## 4. Checklist de Testes (Ambiente de Teste / Sandbox)

- [ ] Publicar `firestore.rules` atualizadas (com `isPaymentBot()`) no Firebase Console
- [ ] Confirmar **E-mail/senha** ativado em *Authentication → Método de login*
- [ ] Criar um código de teste na aba **Admin → Promoções** (ex.: `DISCORDTEST`, 7 dias, 5 vagas) e resgatar via `/?promo=DISCORDTEST`
- [ ] Configurar `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET`, `PAYMENT_BOT_EMAIL` e `PAYMENT_BOT_PASSWORD` nos Secrets e testar um Pix ponta a ponta no modal **Planos & Limites**
- [ ] Validar assinatura inválida no webhook (`401`), moeda/valor divergentes bloqueados, ativação automática (`activated: true`, `activationMode: 'auto_robot'`) e reenvio idempotente (`alreadyActivated: true`)
- [ ] Validar expiração (`expiresAt` no passado) voltando para `free` sem apagar dados extras

---

## 5. Checklist de Go-Live (Produção) e Futuro Upgrade

- [ ] Trocar `MP_ACCESS_TOKEN` e `MP_WEBHOOK_SECRET` para **Produção** (e cadastrar `PAYMENT_BOT_EMAIL`/`PAYMENT_BOT_PASSWORD` no AI Studio do ambiente de publicação)
- [ ] Atualizar URL do Webhook no painel Mercado Pago para o domínio oficial publicado (`https://<DOMINIO>/api/payments/mercadopago/webhook`)
- [ ] Quando começar a faturar (opcional): fazer **Upgrade** do projeto `able-walker-pdrm3` + conceder `roles/datastore.user` e migrar do robô para `firebase-admin`

---

## Status Atual
- [x] Preços e formato pré-pago definidos em `lib/billing.ts`
- [x] Aplicação Mercado Pago criada (**Checkout Transparente · API de Orders**)
- [x] Ativação automática via **Robô Firebase (`auto_robot`, Starter Tier)** implementada com idempotência e validação server-side
- [x] Rotas de checkout/status/cancelamento protegidas por token Firebase e Painel Admin mantido como reserva manual
- [ ] **Próxima ação:** publicar as `firestore.rules` atualizadas (com `isPaymentBot()`), configurar `PAYMENT_BOT_EMAIL` e `PAYMENT_BOT_PASSWORD` nos Secrets (inclusive no ambiente do outro dev que publica o app) e validar um pagamento Pix ponta a ponta
- [ ] **Lembrete para o Go-Live:** conferir se a URL do webhook no Mercado Pago aponta para a URL publicada (`/api/payments/mercadopago/webhook`) e revisar `APP_PUBLIC_URL` se usar domínio próprio

