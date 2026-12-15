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

## Fase 2 — Lógica de Domínio & Persistência (`/lib/equipment.ts`)
- [x] Definir tipos modulares para todos os 10 slots do Paperdoll (`helmet`, `armor`, `legs`, `boots`, `amulet`, `weapon`, `shield`, `ring`, `backpack`, `ammo`)
- [x] Implementar parser de `Infobox Object` (Armor, Resistências Elementais %, Atributos de Skill/ML/Crit/Leech, Imbuement Slots, Upgrade Class / Tier, Level, Vocação, Peso oz)
- [x] Implementar catálogo de Imbuements (Basic, Intricate, Powerful) e bônus de Forge Tier (`0–10`)
- [x] Implementar `computeEquipmentAggregateStats` (soma de Armor, Cap/Peso, Bônus de Skill/ML/Crítico, Proteções Elementais multiplicativas conforme regra do Tibia, Imbuements e Tier)
- [x] Implementar `estimateCreatureIncomingDamage` (mitigação física por Armor + Shield/Defesa + % Physical + redução elemental vs dano máximo da criatura, box de 8 criaturas e risco de HS em relação ao HP do personagem)
- [x] Persistência modular por personagem ativo (`localStorage` + helpers compatíveis sem quebrar regras do Firestore)

## Fase 3 — Interface Paperdoll & Integração de Combate
- [x] Criar `/components/EquipmentBuilder.tsx` com Paperdoll fiel ao layout do jogo (3 colunas + Soul/Cap dinâmicos)
- [x] Implementar modal/painel seletor por slot com busca instantânea, filtro por vocação e nível mínimo
- [x] Implementar configuração de Imbuements por item e Forge Tier (`0–10`)
- [x] Integrar simulador de sobrevivência contra criaturas (presets + busca real no Bestiário via `/api/creatures`)
- [x] Adicionar aba `Equipamentos` no menu de navegação (`PotionLabWorkspace.tsx` + `DecisionHub.tsx` + i18n `pt-BR`/`en-US`/`es-ES`)
- [x] Integrar botão **"Aplicar bônus no Dano & Rotação"** enviando Skill/ML e Crítico do set para `SpellDamageCalculator`

## Fase 4 — Testes & Verificação Final
- [x] Testes unitários da engine e parser (`/tests/lib/equipment.test.ts`)
- [x] Testes de componente do Paperdoll e seletor (`/tests/components/EquipmentBuilder.test.tsx`)
- [x] Rodar `npm test`, `npx tsc --noEmit`, `compile_applet` e `lint_applet` sem erros

---

## Como adicionar os próximos slots (Armaduras, Calças, Botas, Armas, etc.)
Quando as novas spritesheets estiverem prontas:
1. Salve as sheets e o `<slot>.json` em `public/assets/aistudio/` (ou pasta de entrada configurada)
2. Execute o script de fatiamento passando `--slot <armor|legs|boots|...>`
3. Execute `node scripts/build-equipment-catalog.mjs --slot <slot>`
4. Registre `/data/equipment/<slot>.json` no registry de `/lib/equipment.ts`
