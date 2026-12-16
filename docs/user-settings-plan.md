# Plano & Documentação Técnica — Área de Configurações Personalizadas (`UserSettings`)

> **Status:** Fase 1 implementada (cache local no navegador via `localStorage`).  
> **Gate futuro de Banco de Dados:** Persistência em nuvem (Firestore) restrita a contas **Pro** e **Elite** — implementar em conjunto no momento da ativação oficial dos planos pagos (ADR-10).

---

## 1. Visão Geral

A aba **Configurações** (`settings`, acessível pela barra lateral no desktop e pelo atalho dedicado no cabeçalho mobile) centraliza as preferências personalizadas por usuário no **Tibia HuntLab**:

1. **Itens, Sprites & Aparência**
   - **Estilo visual dos itens (`itemSpriteStyle`)**:
     - `'custom'` *(padrão)*: Artes exclusivas em alta resolução geradas para o Tibia HuntLab.
     - `'tibia'`: Sprites originais pixelados do TibiaWiki em todos os **1.313 equipamentos** dos 10 slots (`originalSpriteUrl`) e em todas as **11 poções padrão** (`ORIGINAL_POTION_SPRITE_BY_ID`).
     - **Regra visual fixa:** A moldura e a arte de fundo do Paperdoll (`paperdoll-frame.jpg`, `slot-bg.jpg`) permanecem **inalteradas** em ambos os modos. Quando `'tibia'` estiver ativo e o item possuir `originalSpriteUrl`, o selo `S/ arte` é ocultado (`shouldShowSpritePendingBadge`).
   - **Formato de Ouro (`goldFormat`)**: `'compact'` (`12,5k / 1,2kk`) vs `'exact'` (`12.500 gp`), aplicado via `formatGoldByPreference` em *Suprimentos*, *Equipamentos*, *Recomendador* e *Avaliador de Hunt*.
   - **Preferências de Shell (`uiPrefs`)**: Tema visual, idioma (`pt-BR`, `en-US`, `es-ES`), capa animada no Hub e estado recolhido do menu lateral.

2. **Servidor & Padrões das Calculadoras**
   - **Servidor ativo** (`Global 100%`, `RubinOT`, `Custom`)
   - **Fonte inicial de preço em Suprimentos** (`npc` | `market`)
   - **Delay humano padrão no RTC** (`0.0s` – `2.0s` em `SpellDamageCalculator.tsx`)
   - **Duração padrão de Hunt** (`15` – `480 min` em `HuntEvaluator.tsx`)

3. **Equipamentos & Indicação de Upgrade**
   - **Auto-sincronizar bônus de equipamentos com Dano & Rotação** (`autoSyncEquipmentBonuses`, **desligado por padrão**): opt-in seguro para que alterações manuais na aba de combate nunca sejam sobrescritas sem consentimento.
   - **Foco padrão** (`defense` | `attack` | `healing`), **Estilo de jogo padrão** (`solo` | `party`) e **Classe de arma preferida para Knight** (`sword` | `axe` | `club`).

4. **Diagnóstico de Cache Local & Reset**
   - Inspeção e limpeza seletiva de `thl-equipment-loadouts-v1`, `thl-equipment-recommender-prefs-v1`, `thl-creature-bestiary-cache-v1` e botão **Restaurar configurações padrão** (`resetUserSettingsInStorage`).

---

## 2. Arquitetura de Arquivos

| Camada | Arquivo | Responsabilidade |
| :--- | :--- | :--- |
| Contrato & Storage | `lib/userSettings.ts` | Tipos `UserSettings`, `DEFAULT_USER_SETTINGS`, `sanitizeUserSettings`, CRUD em `localStorage` (`thl-user-settings-v1`), `canSyncUserSettingsToCloud`, `formatGoldByPreference`, `getLocalCacheDiagnostics`, `clearSelectiveLocalCache`. |
| Hook Reativo | `hooks/useUserSettings.ts` | `useSyncExternalStore` conectado ao evento `thl-user-settings-storage` e evento `storage` cross-tab. |
| Sprites Originais | `scripts/populate-original-sprites.mjs`, `data/equipment/*.json`, `lib/equipment.ts`, `lib/potions.ts` | Cobertura 100% (`1313/1313` equipamentos + `11` poções) e função `resolveEquipmentSpriteSrc` / `shouldShowSpritePendingBadge`. |
| Renderização de Sprites | `components/EquipmentSpriteImage.tsx`, `components/PotionVialThumb.tsx` | Leitura automática de `settings.itemSpriteStyle` (com suporte a `spriteStyleOverride` na prévia da tela de Configurações) e fallback resiliente `onError`. |
| Interface Dedicada | `components/SettingsView.tsx` | Tela completa com aviso de gate Pro+, prévia lado a lado dos sprites, controles e diagnóstico de cache. |
| Navegação | `components/DecisionHub.tsx`, `components/PotionLabWorkspace.tsx` | Rota `'settings'` na sidebar desktop, botão dedicado no header mobile e integração com `uiPrefs` e `PlansModal`. |
| Consumidores | `components/SuppliesLab.tsx`, `components/SpellDamageCalculator.tsx`, `components/EquipmentBuilder.tsx`, `components/NextUpgradeAdvisor.tsx`, `components/HuntEvaluator.tsx` | Aplicação reativa de `itemSpriteStyle`, `goldFormat`, `autoSyncEquipmentBonuses` e valores padrão. |

---

## 3. Convivência Free vs. Requisito Pro+ ao Lançar os Planos

- **Contas Free atuais:** Continuam sincronizando normalmente `uiPrefs` (`theme`, `serverPreset`, `locale`, `animatedCover`, `sidebarCollapsed`) em `users/{uid}/workspace/state` para evitar qualquer regressão.
- **Estado atual de `UserSettings`:** Armazenamento 100% local (`thl-user-settings-v1`) para todos os tiers (`visitor`, `free`, `pro`, `elite`). A tela exibe explicitamente que a sincronização dessas novas configurações no banco de dados requer **Pro** ou **Elite**.

### Checklist Obrigatório ao Efetivar Planos Pro/Elite no Futuro

Quando a cobrança e os planos pagos forem ativados em produção, executar **juntamente** os 4 passos abaixo:

1. **Schema & Blueprint (`firebase-blueprint.json`):**
   - Adicionar a entidade/subdocumento `users/{uid}/settings/preferences` (ou campo `userSettings` em `UserWorkspaceState`) documentando todas as propriedades tipadas de `UserSettings` + `updatedAt`.
2. **Regras de Segurança (`firestore.rules`):**
   - Garantir leitura/escrita apenas para `isOwner(userId)` **e** `userPlanTier(userId) in ['pro', 'elite']` (lendo `users/{userId}.planTier` ou custom claim equivalente).
   - Validar estritamente `.keys().hasOnly([...])`, ranges numéricos (`defaultRtcHumanDelaySec >= 0 && <= 2`, `defaultHuntMinutes >= 15 && <= 480`) e enums válidos.
   - Fazer deploy das rules após validação (`deploy_firebase` / RPC).
3. **Sincronização Híbrida (`lib/firebase/workspaceSync.ts` e `PotionLabWorkspace.tsx`):**
   - Utilizar `canSyncUserSettingsToCloud(plan.tier)` para:
     - Ao fazer login em conta `pro` ou `elite`: carregar `userSettings` da nuvem (com resolução por `updatedAt` ou fallback local caso seja o primeiro login com Pro).
     - Ao alterar qualquer opção em `SettingsView`: persistir imediatamente no `localStorage` **e** sincronizar em background no Firestore quando `canSyncUserSettingsToCloud(plan.tier) === true`.
     - Para `visitor` e `free`: manter somente `localStorage`, sem chamadas de escrita no Firestore.
4. **Atualização da UI & Testes:**
   - Atualizar o card informativo de `SettingsView.tsx` para refletir `"Sincronizado na nuvem (Pro/Elite)"` quando `canSyncUserSettingsToCloud(plan.tier)` estiver ativo com sync ligado.
   - Adicionar testes de contrato cobrindo `workspaceSync` para `free` (bloqueado) vs `pro`/`elite` (permitido).
