# Plano de Implementação — Equipment Set Builder & Simulador Defensivo

Este documento acompanha passo a passo a construção do sistema modular de **Equipamentos (Paperdoll)**, **Bônus Ofensivos para Dano & Rotação** e **Simulador de Dano Recebido & Sobrevivência** do Tibia HuntLab.

## Fase 1 — Pipeline de Sprites & Catálogo TibiaWiki
- [x] Criar documento de checklist e arquitetura modular
- [x] Extrair ícones base dos 10 slots e emblema do Paperdoll (`/public/equipment/slots/`)
- [x] Recortar todos os 151 capacetes (`sheet_1` a `sheet_10`) com fundo transparente (`/public/equipment/helmets/`)
  - [x] Tratar remoção automática da legenda inferior exclusiva da `sheet_2`
  - [x] Suportar grid esparso `3×3` da `sheet_10`
- [x] Criar script reutilizável `/scripts/build-equipment-catalog.mjs` para consultar a API do TibiaWiki (`Infobox Object`) e gerar `/data/equipment/helmets.json`
- [x] Verificar visualmente amostras dos PNGs gerados (`sheet_1`, `sheet_2`, `sheet_10`, `slots`)
- [x] Recortar todas as 165 armaduras (`sheet_1` a `sheet_11`) com fundo transparente (`/public/equipment/armors/`) e gerar `/data/equipment/armors.json` via TibiaWiki (165/165)
- [x] Gerar catálogos curados via TibiaWiki (`/scripts/build-curated-equipment-catalogs.mjs`) para os 8 slots restantes (`legs`, `boots`, `shields`, `weapons`, `rings`, `amulets`, `backpacks`, `ammo`) com flag `hasSprite: false`

## Fase 2 — Lógica de Domínio & Persistência (`/lib/equipment.ts`)
- [x] Definir tipos modulares para todos os 10 slots do Paperdoll (`helmet`, `armor`, `legs`, `boots`, `amulet`, `weapon`, `shield`, `ring`, `backpack`, `ammo`)
- [x] Implementar parser de `Infobox Object` (Armor, Ataque físico/elemental, Defesa, Volume, Duração/Cargas, Resistências Elementais %, Atributos de Skill/ML/Crit/Leech, Imbuement Slots, Upgrade Class / Tier, Level, Vocação, Peso oz)
- [x] Implementar catálogo de Imbuements (Basic, Intricate, Powerful) e bônus de Forge Tier (`0–10`) incluindo `Transcendence` (`legs`) e `Bash` (`club`)
- [x] Implementar `computeEquipmentAggregateStats` (soma de Armor, Cap/Peso, Volume de mochila/quiver, ataque físico/elemental + bow/ammo, Bônus de Skill/ML/Crítico, Proteções Elementais multiplicativas, Imbuements, Tier e custo/h de anéis/amuletos consumíveis)
- [x] Implementar regras de 2 mãos (`equipItemOnLoadout` / `getShieldSlotCompatibility`), quivers em arco/besta e validação de munição (`getAmmoCompatibilityStatus`)
- [x] Implementar `estimateCreatureIncomingDamage` (mitigação física por Armor + Shield/Defesa + % Physical + redução elemental vs dano máximo da criatura, box de 8 criaturas e risco de HS em relação ao HP do personagem)
- [x] Persistência modular por personagem ativo (`localStorage` + helpers compatíveis sem quebrar regras do Firestore)

## Fase 3 — Interface Paperdoll & Integrações Cruzadas
- [x] Criar `/components/EquipmentBuilder.tsx` com Paperdoll de 10 slots ativos, fallback seguro para ícone base do slot quando `hasSprite: false` e selo discreto `S/ arte`
- [x] Implementar modal/painel seletor por slot com busca instantânea, ordenação por Ataque/Armor/ML/Nível, filtro de Quivers, filtro por vocação e nível mínimo
- [x] Implementar configuração de Imbuements por item, Forge Tier (`0–10`) e preço unitário customizável para cálculo de `GP/h` em anéis/amuletos
- [x] Integrar simulador de sobrevivência contra criaturas (presets + busca real no Bestiário via `/api/creatures`)
- [x] Adicionar aba `Equipamentos` no menu de navegação (`PotionLabWorkspace.tsx` + `DecisionHub.tsx` + i18n `pt-BR`/`en-US`/`es-ES`)
- [x] Integrar botão **"Aplicar bônus no Dano & Rotação"** enviando Skill/ML, Crítico, ataque efetivo da arma e elemento/modo de EK/EM para `SpellDamageCalculator`
- [x] Integrar sincronização em 1 clique do custo horário de anéis e amuletos consumíveis para os custos extras do **Avaliador de Hunt** (`HuntEvaluator.tsx`)

## Fase 4 — Testes & Verificação Final
- [x] Testes unitários da engine, regras 2H/quiver/ammo, fallback de sprites e custo/h (`/tests/lib/equipment.test.ts`)
- [x] Testes de componente do Paperdoll, seletor 10 slots e sincronização no Avaliador de Hunt (`/tests/components/EquipmentBuilder.test.tsx`, `/tests/components/HuntEvaluator.test.tsx`)
- [x] Rodar `npm test`, `npx tsc --noEmit`, `compile_applet` e `lint_applet` sem erros

---

## Como adicionar as imagens finais dos próximos slots
Quando as novas spritesheets estiverem prontas para qualquer um dos 8 slots curados:
1. Salve as sheets e o `<slot>.json` em `public/assets/aistudio/` (ou pasta de entrada configurada)
2. Execute o script de fatiamento passando `--slot <legs|boots|weapons|shields|rings|amulets|backpacks|ammo>`
3. Atualize o catálogo correspondente marcando `hasSprite: true` nos itens com PNG gerado em `/public/equipment/<slot>s/` (os IDs e loadouts salvos permanecem 100% compatíveis)
