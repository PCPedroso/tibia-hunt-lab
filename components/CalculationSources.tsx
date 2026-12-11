'use client';

import { useMemo, useState } from 'react';
import { BookOpen, ExternalLink, Info, Scale } from 'lucide-react';
import {
  SPELL_CATALOG,
  type SpellDefinition,
  VOCATION_META,
  type VocationId,
} from '@/lib/spells';

interface ReferenceSource {
  id: string;
  title: string;
  domain: string;
  url: string;
  scope: string;
  details: string;
}

const REFERENCE_SOURCES: ReferenceSource[] = [
  {
    id: 'tibia-official-tibiadata',
    title: 'Tibia.com Library & TibiaData API v4',
    domain: 'api.tibiadata.com',
    url: 'https://api.tibiadata.com/v4/spells',
    scope: 'Lista estruturada oficial de magias, vocações, mana e level mínimo',
    details:
      'Espelho em JSON dos dados publicados na biblioteca oficial do Tibia.com, usado para conferir nomes, incantações, vocações elegíveis, custo de mana e level mínimo.',
  },
  {
    id: 'tibiawiki-formulae',
    title: 'TibiaWiki (Fandom) — Formulae',
    domain: 'tibia.fandom.com',
    url: 'https://tibia.fandom.com/wiki/Formulae',
    scope: 'Regra de Base Power ÷ 25 e escalonamento decrescente de Level 500+',
    details:
      'Documentação das constantes de dano: média de Magic Level igual a (Base Power ÷ 25) × ML + (Base Power ÷ 4), fórmula de Distance e faixas decrescentes de Level acima do 500.',
  },
  {
    id: 'tibiawiki-br-spells',
    title: 'TibiaWiki BR — Magias & Base Power',
    domain: 'tibiawiki.com.br',
    url: 'https://www.tibiawiki.com.br/wiki/Magias',
    scope: 'Base Power (Cyclopedia), cooldowns e links diretos por magia/runa',
    details:
      'Referência da comunidade para Base Power, cooldown individual vs. grupo (2s / 4s) e tipo de dano. Cada magia e runa na tabela abaixo aponta diretamente para sua página correspondente.',
  },
  {
    id: 'tibiawiki-br-potions',
    title: 'TibiaWiki BR — Poções & Runas',
    domain: 'tibiawiki.com.br',
    url: 'https://www.tibiawiki.com.br/wiki/Po%C3%A7%C3%B5es',
    scope: 'Preços de NPC, faixas de recuperação e peso (oz)',
    details:
      'Intervalos mínimos e máximos de restauração de Mana/HP, peso em oz por frasco e valores base de NPC das poções e runas (Avalanche, GFB, Stone Shower e SD).',
  },
  {
    id: 'tibiawiki-br-bestiary',
    title: 'TibiaWiki BR — Bestiário Elemental',
    domain: 'tibiawiki.com.br',
    url: 'https://www.tibiawiki.com.br/wiki/Besti%C3%A1rio',
    scope: 'Matriz 4×2 de sensibilidade elemental das criaturas',
    details:
      'Ordem padrão de leitura elemental (Physical, Earth, Fire, Death, Energy, Holy, Ice, Healing), onde valores abaixo de 100% representam resistência e acima de 100% representam fraqueza.',
  },
  {
    id: 'canary-opentibia',
    title: 'OpenTibiaBR / Canary Engine',
    domain: 'github.com/opentibiabr/canary',
    url: 'https://github.com/opentibiabr/canary',
    scope: 'Estrutura de combate, grupos de cooldown e conversão elemental',
    details:
      'Modelo de callbacks de combate, aplicação de conversão elemental de armas de Elite Knight (100% elemental ou 50%/50% por imbuement) e multiplicadores de servidor.',
  },
  {
    id: 'rubinot-calibration',
    title: 'Calibração do Servidor & RTC Caster',
    domain: 'Parâmetros configuráveis no app',
    url: '',
    scope: 'Simulação 0ms por prioridade e Escala do Servidor (%)',
    details:
      'O simulador de RTC Caster modela o disparo imediato da maior prioridade disponível a cada turno global (2s, ou 4s para UEs) sem atraso humano. Diferenças de balanceamento entre Tibia Global (100%) e servidores alternativos (como RubinOT) podem ser ajustadas em "Escala do Servidor (%)".',
  },
];

function formatFormulaExpression(spell: SpellDefinition): string {
  if (spell.scaling === 'magic') {
    return `Escala(Lv) + (ML × ${spell.minMlCoef ?? 0} + ${spell.minFlat ?? 0}) ~ (ML × ${spell.maxMlCoef ?? 0} + ${spell.maxFlat ?? 0})`;
  }
  if (spell.scaling === 'distance') {
    return `Escala(Lv) + (Dist × ${spell.minDistCoef ?? 0} + ${spell.minDistFlat ?? 0}) ~ (Dist × ${spell.maxDistCoef ?? 0} + ${spell.maxDistFlat ?? 0})`;
  }
  return `Escala(Lv) + ((Skill × Atk) × ${spell.minSkillCoef ?? 0} + ${spell.minSkillFlat ?? 0}) ~ ((Skill × Atk) × ${spell.maxSkillCoef ?? 0} + ${spell.maxSkillFlat ?? 0})`;
}

export function CalculationSources() {
  const [auditVocation, setAuditVocation] = useState<VocationId>('rp');

  const vocationSpells = useMemo(
    () => SPELL_CATALOG.filter((s) => s.vocation === auditVocation),
    [auditVocation],
  );

  return (
    <div className="space-y-10">
      {/* Overview & Transparency Notice */}
      <section
        aria-labelledby="sources-overview-heading"
        className="bg-[#131620] border border-[#242938] rounded-xl p-6 lg:p-8 space-y-5"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-[#222736]">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-medium text-[#D4A24C]">
              <BookOpen className="w-4 h-4" aria-hidden="true" />
              <span>Transparência Metodológica · Referência Dez/2026</span>
            </div>
            <h2
              id="sources-overview-heading"
              className="font-display text-xl lg:text-2xl font-semibold text-[#F4F5F8] tracking-tight"
            >
              Fontes, Fórmulas e Bases de Cálculo
            </h2>
            <p className="text-sm text-[#9AA2B8] max-w-3xl leading-relaxed">
              Todas as estimativas desta ferramenta combinam fórmulas públicas documentadas pela comunidade de Tibia com parâmetros editáveis pelo jogador. Como o balanceamento do Tibia Global e de servidores alternativos (como o RubinOT) evolui com updates, você pode auditar abaixo exatamente quais coeficientes estão ativos hoje.
            </p>
          </div>
        </div>

        <div className="flex items-start gap-3 rounded-lg border border-[#252B3C] bg-[#0C0E14] px-4 py-3.5">
          <Info
            className="w-4 h-4 text-sky-400 shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <p className="text-xs text-[#9AA2B8] leading-relaxed">
            <strong className="text-[#ECEEF4]">Regra importante sobre Base Power:</strong>{' '}
            o <span className="font-mono text-[#ECEEF4]">Base Power</span> da Cyclopedia só pode ser comparado diretamente dentro da <strong>mesma família de escalonamento</strong> (Magic Level entre si, Distance entre si, Melee entre si). Um Base Power 130 em Magic Level (<span className="font-mono">Exori Dir San</span>) e um Base Power 40 em Distance (<span className="font-mono">Exori Dir Moe</span>) usam divisores internos distintos no cliente/servidor.
          </p>
        </div>
      </section>

      {/* Primary Reference Sources */}
      <section
        aria-labelledby="primary-sources-heading"
        className="space-y-4"
      >
        <div>
          <h2
            id="primary-sources-heading"
            className="font-display text-lg font-semibold text-[#F4F5F8]"
          >
            1. Fontes utilizadas
          </h2>
          <p className="text-xs text-[#8B93AA] mt-1">
            Bases consultadas para dados de itens, cooldowns, bestiário e fórmulas de combate.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {REFERENCE_SOURCES.map((source) => (
            <article
              key={source.id}
              className="bg-[#131620] border border-[#242938] rounded-xl p-5 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-[#F4F5F8]">
                      {source.title}
                    </h3>
                    <p className="text-xs text-[#D4A24C] mt-0.5">
                      {source.scope}
                    </p>
                  </div>
                  {source.url ? (
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0C0E14] hover:bg-[#191D2A] border border-[#272D3F] text-xs font-medium text-[#C5CBDC] hover:text-[#F4D08A] transition-colors shrink-0"
                    >
                      <span>Abrir</span>
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  ) : (
                    <span className="text-[11px] font-mono text-[#7D859E] shrink-0">
                      {source.domain}
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#9AA2B8] leading-relaxed">
                  {source.details}
                </p>
              </div>
              {source.url && (
                <p className="text-[11px] font-mono text-[#6E768E] truncate">
                  {source.url}
                </p>
              )}
            </article>
          ))}
        </div>
      </section>

      {/* Core Mathematical Models */}
      <section
        aria-labelledby="math-models-heading"
        className="bg-[#131620] border border-[#242938] rounded-xl p-6 lg:p-8 space-y-6"
      >
        <div className="flex items-center gap-2.5 pb-4 border-b border-[#222736]">
          <Scale className="w-4 h-4 text-[#D4A24C]" aria-hidden="true" />
          <h2
            id="math-models-heading"
            className="font-display text-lg font-semibold text-[#F4F5F8]"
          >
            2. Regras matemáticas aplicadas no simulador
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs text-[#9AA2B8] leading-relaxed">
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-[#ECEEF4]">
              Poções e Custo de Mana / Vida
            </h3>
            <p className="font-mono text-[#F4D08A] bg-[#0C0E14] border border-[#232838] rounded-lg px-3 py-2">
              Média = (Mín + Máx) ÷ 2 · Custo/Ponto = Preço (gp) ÷ Média
            </p>
            <p>
              Todos os valores de preço, mínimo e máximo são editáveis na tabela da aba de Poções e alimentam em tempo real o gasto em GP por magia e por hora no simulador.
            </p>
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-[#ECEEF4]">
              Magias de Magic Level (Base Power ÷ 25)
            </h3>
            <p className="font-mono text-sky-300 bg-[#0C0E14] border border-[#232838] rounded-lg px-3 py-2">
              Média = Escala(Lv) + (ML × (BP ÷ 25)) + (BP ÷ 4)
            </p>
            <p>
              Todas as magias de Magic Level (MS, ED, RP San e runas de área como Avalanche BP 50 e GFB BP 50) seguem exatamente a proporção de <span className="text-[#ECEEF4]">Base Power ÷ 25</span> por ponto de Magic Level e <span className="text-[#ECEEF4]">Base Power ÷ 4</span> na constante base.
            </p>
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-[#ECEEF4]">
              Magias de Distance (RP Con / Gran Con / Dir Moe)
            </h3>
            <p className="font-mono text-amber-300 bg-[#0C0E14] border border-[#232838] rounded-lg px-3 py-2">
              Dano Bruto = Escala(Lv) + (Distance × Coef) + Flat
            </p>
            <p>
              Usa a proporção direta entre <span className="text-[#ECEEF4]">Exori Con</span> (BP 25), <span className="text-[#ECEEF4]">Exori Gran Con</span> (BP 38) e <span className="text-[#ECEEF4]">Exori Dir Moe</span> (BP 40), sem multiplicar pelo ataque do arco/munição.
            </p>
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-[#ECEEF4]">
              Escala(Lv) — Faixas decrescentes acima do Level 500
            </h3>
            <p className="font-mono text-emerald-300 bg-[#0C0E14] border border-[#232838] rounded-lg px-3 py-2">
              1–500: ÷5 · 501–1100: ÷6 · 1101–1800: ÷7 · 1801–2600: ÷8 · 2601–3500: ÷9 · 3501+: ÷10
            </p>
            <p>
              Aplica o ajuste oficial do Tibia (out/2022): além de considerar <span className="text-[#ECEEF4]">Level ÷ 5</span> até o 500, leveis superiores passam a contribuir gradualmente menos, evitando superestimação em builds 600+.
            </p>
          </div>

          <div className="space-y-2 md:col-span-2">
            <h3 className="text-sm font-semibold text-[#ECEEF4]">
              Modificadores, Crítico e Turno Global (RTC Caster)
            </h3>
            <p className="font-mono text-[#F4D08A] bg-[#0C0E14] border border-[#232838] rounded-lg px-3 py-2">
              Fator = (1 + Wheel%) × (Elem ÷ 100) × (1 − Mitig%) × Escala × Crít
            </p>
            <p>
              O RTC Caster percorre 3.600 segundos sem perda humana: cada disparo avança 2s do grupo de ataque (4s para Ultimate/UE) e marca como ocioso qualquer segundo sem magia pronta.
            </p>
          </div>
        </div>
      </section>

      {/* Auditable Coefficients Table */}
      <section
        aria-labelledby="audit-table-heading"
        className="bg-[#131620] border border-[#242938] rounded-xl overflow-hidden"
      >
        <div className="p-6 border-b border-[#222736] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2
              id="audit-table-heading"
              className="font-display text-lg font-semibold text-[#F4F5F8]"
            >
              3. Auditoria de coeficientes por magia
            </h2>
            <p className="text-xs text-[#8B93AA] mt-1">
              Parâmetros exatos carregados atualmente no catálogo para conferência ou revisão futura.
            </p>
          </div>

          <div className="inline-flex p-1 rounded-lg bg-[#0C0E14] border border-[#232838] self-start sm:self-auto">
            {(['ms', 'ed', 'ek', 'rp'] as const).map((voc) => (
              <button
                key={voc}
                type="button"
                onClick={() => setAuditVocation(voc)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  auditVocation === voc
                    ? 'bg-[#D4A24C] text-[#0C0E14] font-semibold'
                    : 'text-[#8B93AA] hover:text-[#ECEEF4]'
                }`}
              >
                {VOCATION_META[voc].short}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#0E1118] border-b border-[#222736] text-xs font-medium text-[#8B93AA]">
                <th className="py-3 px-6 whitespace-nowrap">Magia / Runa</th>
                <th className="py-3 px-4 whitespace-nowrap">Elemento · Tipo</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">
                  Base Power
                </th>
                <th className="py-3 px-4 text-right whitespace-nowrap">
                  Mana · CD
                </th>
                <th className="py-3 px-4 whitespace-nowrap">
                  Fórmula aplicada (Mín ~ Máx)
                </th>
                <th className="py-3 px-6 text-right whitespace-nowrap">
                  Fonte
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1D2230] text-xs">
              {vocationSpells.map((spell) => (
                <tr key={spell.id} className="hover:bg-[#171B27] transition-colors">
                  <td className="py-3 px-6">
                    <span className="font-semibold text-[#F4F5F8]">
                      {spell.incantation}
                    </span>
                    <span className="text-[#7D859E]"> · {spell.name}</span>
                    {spell.notes && (
                      <p className="text-[11px] text-[#6E768E] mt-0.5">
                        {spell.notes}
                      </p>
                    )}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap text-[#C5CBDC]">
                    {spell.element} · {spell.targetType}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap font-mono tabular-nums text-[#ECEEF4]">
                    {spell.basePower ?? '—'}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap font-mono tabular-nums text-[#C5CBDC]">
                    {spell.manaCost > 0 ? `${spell.manaCost}m` : 'Runa'} ·{' '}
                    {spell.cooldownSec}s
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-[#F4D08A] whitespace-nowrap">
                    {formatFormulaExpression(spell)}
                  </td>
                  <td className="py-3 px-6 text-right whitespace-nowrap">
                    {spell.sourceUrl ? (
                      <a
                        href={spell.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#9AA2B8] hover:text-[#F4D08A] transition-colors"
                        title="Abrir página da magia/runa no TibiaWiki BR"
                      >
                        <span>Wiki</span>
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    ) : (
                      <span className="text-[#6E768E]">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
