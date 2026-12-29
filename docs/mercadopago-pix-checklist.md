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

### Firebase (`able-walker-pdrm3`) — Verificação obrigatória antes do webhook
- [x] **Confirmar tipo de propriedade do projeto `able-walker-pdrm3`:**
  - [ ] É projeto **próprio seu** (com faturamento/IAM no Google Cloud)?
  - [x] Ainda é **Starter Tier** gerenciado pelo AI Studio *(Admin SDK sem acesso IAM para gravar no Firestore pelo servidor)*
- [ ] **Decisão pendente:** fazer **Upgrade** ("grow out") no Google Cloud Console para liberar o webhook automático com `firebase-admin`, **ou** começar sem webhook automático (ex.: Fase 1 + Promo Discord + liberação manual no Admin)
- [ ] Após upgrade: conceder apenas **`roles/datastore.user`** à conta de serviço do preview (e conferir novamente após publicar em produção)

### Variáveis de ambiente (`.env.example` + ambiente local/deploy)
- [x] Declaradas no `.env.example`:
  - `MP_ACCESS_TOKEN=` *(server-only — nunca prefixar com `NEXT_PUBLIC_`)*
  - `MP_WEBHOOK_SECRET=` *(server-only)*
  - `MP_API_BASE_URL=https://api.mercadopago.com` *(padrão oficial com allowlist HTTPS)*
  - `APP_PUBLIC_URL=` *(opcional — **deixe em branco/não cadastrada**, sem `"none"`, para usar `APP_URL` automaticamente)*
- [ ] Preencher `MP_ACCESS_TOKEN` e `MP_WEBHOOK_SECRET` de **Teste** nas variáveis do servidor / Secrets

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

### Fase 2 — Backend seguro (Mercado Pago · API de Orders)
- [x] Helper server-only `lib/server/mercadopago.ts` (validação HTTPS allowlist + HMAC `timingSafeEqual`, sem `firebase-admin`)
- [x] Rota `POST /api/payments/pix` (preço exclusivamente do catálogo do servidor, retorna QR Code + Copia e Cola + modo manual Starter Tier)
- [x] Rota `GET /api/payments/[id]` (consulta status real direto na API do Mercado Pago)
- [x] Rota `POST /api/payments/mercadopago/webhook` (valida `x-signature` HMAC + reconsulta `/v1/orders/{id}`)
- [ ] *(Após Upgrade do Firebase)* Inicializar `firebase-admin` com `roles/datastore.user` para gravar `payments` e ativar planos automaticamente pelo webhook

### Fase 3 — Interface de Checkout no `PlansModal` e Painel Admin
- [x] Seletor de período (**30 / 90 / 365 dias**) com destaque de economia (`-17%` / `-25%`)
- [x] Botão **Pagar com Pix** → exibe QR Code + Copia e Cola + contador + **Verificar pagamento**
- [x] Exibição da data de vencimento do plano ativo (`Válido até DD/MM/AAAA`) e aviso de expiração
- [x] Card **Código Promocional (Discord)** no `PlansModal` + leitura automática de `?promo=CODE`
- [x] Aba **Promoções** e campo **Duração** (7/30/90/365d/Sem vencimento) no **Painel Admin** para operar tanto campanhas do Discord quanto ativações manuais de Pix enquanto estiver no Starter Tier

---

## 4. Checklist de Testes (Ambiente de Teste / Sandbox)

- [x] Publicar `firestore.rules` atualizadas no Firebase Console
- [ ] Criar um código de teste na aba **Admin → Promoções** (ex.: `DISCORDTEST`, 7 dias, 5 vagas) e resgatar via `/?promo=DISCORDTEST`
- [ ] Configurar `MP_ACCESS_TOKEN` e `MP_WEBHOOK_SECRET` de Teste e gerar um Pix real de sandbox no modal **Planos & Limites**
- [ ] Validar assinatura inválida no webhook (`401`) e preço adulterado ignorado no `POST /api/payments/pix`
- [ ] Validar expiração (`expiresAt` no passado) voltando para `free` sem apagar dados extras

---

## 5. Checklist de Go-Live (Produção) e Futuro Upgrade

- [ ] Trocar `MP_ACCESS_TOKEN` e `MP_WEBHOOK_SECRET` para **Produção**
- [ ] Atualizar URL do Webhook no painel Mercado Pago para o domínio oficial
- [ ] Quando começar a faturar: fazer **Upgrade** do projeto `able-walker-pdrm3` + conceder `roles/datastore.user` para ativar baixa automática via webhook

---

## Status Atual
- [x] Preços e formato pré-pago definidos
- [x] Aplicação Mercado Pago criada (**Checkout Transparente · API de Orders**)
- [x] Modo **Starter Tier seguro** implementado (catálogo, expiração, rotas Mercado Pago Pix, UI de checkout e Promoções Discord)
- [x] `firestore.rules` publicadas no Firebase Console e webhook de teste configurado no Mercado Pago
- [ ] **Próxima ação sua:** preencher `MP_ACCESS_TOKEN` e `MP_WEBHOOK_SECRET` de Teste (deixando `APP_PUBLIC_URL` sem definir / em branco) e testar um código promocional + QR Code Pix
- [ ] **Lembrete para o Go-Live:** revisar e configurar `APP_PUBLIC_URL` se publicar em domínio próprio

