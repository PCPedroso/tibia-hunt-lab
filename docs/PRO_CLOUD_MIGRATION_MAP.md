# Mapa de Migração — Cache Local → Firestore (Pro / Elite)

> **Fonte única de verdade em código:** `lib/storageCapabilities.ts` (`STORAGE_CAPABILITIES`).  
> **Estado atual:** Todos os recursos de reconhecimento de hunts e perfis locais de RTC Caster operam **100% em `localStorage`** (escopados por `:${uid}` ou `:visitor`), sem alterações em `firestore.rules` ou `firebase-blueprint.json`.

---

## 1. Matriz de Recursos

| Capability ID | Recurso | Chave `localStorage` | Escopado por `uid` | Futuro Firestore | Plano mínimo | Decisão |
| :--- | :--- | :--- | :---: | :--- | :---: | :--- |
| `hunt-aliases` | Aliases aprendidos e nomes personalizados (`assinatura → nome`) | `thl-hunt-aliases-v1:{uid}` | Sim | `users/{uid}/huntAliases/{signatureHash}` | **Pro** | Sincronizar (baixo volume, alto valor entre dispositivos). |
| `report-hunt-links` | Vínculo `reportId → huntSpotId / nome / confiança / origem` | `thl-report-hunt-meta-v1:{uid}` | Sim | Campos opcionais em relatórios salvos ou `users/{uid}/huntMeta/reports` | **Pro** | Sincronizar (complementa relatórios que já sincronizam no Pro/Elite). |
| `hunt-rtc-profiles` | Perfis RTC Caster derivados de `KilledMonsters` (rascunho local) | `thl-rtc-hunt-profiles-v1:{uid}` | Sim | `users/{uid}/rtcHuntProfiles/{huntKey}` | **Pro** | Sincronizar (separado das simulações oficiais `PLAN_LIMITS` até o usuário promover). |
| `hunt-aggregates` | Médias históricas e Bestiary acumulado por hunt *(planejado)* | `thl-hunt-aggregates-v1:{uid}` | Sim | `users/{uid}/huntAggregates/{huntKey}` | **Pro** *(avaliar Elite)* | Sincronizar apenas agregado compacto (1 doc por hunt). |
| `user-settings` | Preferências de UI/exibição | `thl-user-settings-v1:{uid}` | Sim | `users/{uid}/preferences/settings` | **Pro** | Já possui helper `canSyncUserSettingsToCloud`. |
| `creature-bestiary-cache` | Cache bruto da TibiaWiki | `thl-creature-bestiary-cache-v1` | Não | — | — | **Manter local/servidor** (dado público e reconstruível; evita quota por usuário). |
| `hunt-match-scores` | Scores intermediários de detecção | *(memória)* | Não | — | — | **Nunca persistir** (determinístico e recalculável no cliente). |
| `equipment-loadouts` | Loadouts equipados | `thl-equipment-loadouts-v1` | **Não (dívida)** | `users/{uid}/equipmentLoadouts/{slotId}` | **Pro** | Migrar para `:uid` antes de ligar sync em nuvem. |
| `equipment-recommender-prefs` | Preferências/itens pulados do advisor | `thl-equipment-recommender-prefs-v1` | **Não (dívida)** | `users/{uid}/preferences/equipmentRecommender` | **Pro** | Migrar para `:uid` antes de ligar sync em nuvem. |

---

## 2. Estratégia Segura para Quando Ativar o Sync Pro/Elite

1. **Gate explícito no cliente e nas regras:**
   - Cliente usa `canSyncCapabilityToCloud(capabilityId, planTier)` de `lib/storageCapabilities.ts`.
   - `firestore.rules` deve validar `planTier in ['pro', 'elite']` (nunca confiar apenas na UI).
2. **Orçamento de expressões do `firestore.rules` (~1.000 expressões/req):**
   - Ver `docs/LEARNINGS.md`. Manter documentos de hunt compactos (sem arrays gigantes de monstros duplicados) e validar profundamente no sanitizador TypeScript + testes de contrato em `tests/firestore-rules-contract.test.ts`.
3. **Merge no primeiro login Pro+:**
   - Chaves com `nameSource === 'user-renamed'` sempre vencem sobre detecções automáticas (`auto-catalog` / `auto-dominant`).
   - Em conflito entre dois aliases `user-renamed` com mesma `signatureHash`, vence o `updatedAtMs` mais recente.
