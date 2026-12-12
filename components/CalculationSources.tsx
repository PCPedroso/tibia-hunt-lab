'use client';

import { useMemo, useState } from 'react';
import { ChevronDown, ExternalLink, Info } from 'lucide-react';
import {
  SPELL_CATALOG,
  type SpellDefinition,
  type SpellTargetType,
  VOCATION_META,
  type VocationId,
} from '@/lib/spells';
import { useI18n } from '@/lib/i18n/context';

type AuditFilter = 'all' | VocationId;

function formatFormulaExpression(
  spell: SpellDefinition,
  scaleLabel: string,
): string {
  if (spell.scaling === 'magic') {
    return `${scaleLabel}(Lv) + (ML × ${spell.minMlCoef ?? 0} + ${spell.minFlat ?? 0}) ~ (ML × ${spell.maxMlCoef ?? 0} + ${spell.maxFlat ?? 0})`;
  }
  if (spell.scaling === 'distance') {
    return `${scaleLabel}(Lv) + (Dist × ${spell.minDistCoef ?? 0} + ${spell.minDistFlat ?? 0}) ~ (Dist × ${spell.maxDistCoef ?? 0} + ${spell.maxDistFlat ?? 0})`;
  }
  return `${scaleLabel}(Lv) + ((Skill × Atk) × ${spell.minSkillCoef ?? 0} + ${spell.minSkillFlat ?? 0}) ~ ((Skill × Atk) × ${spell.maxSkillCoef ?? 0} + ${spell.maxSkillFlat ?? 0})`;
}

const PRIMARY_SOURCE_IDS = [
  'tibia-official-tibiadata',
  'tibiawiki-br-spells',
  'tibiawiki-formulae',
  'canary-opentibia',
];

export function CalculationSources() {
  const { locale, dict } = useI18n();
  const [auditFilter, setAuditFilter] = useState<AuditFilter>('all');
  const scaleWord = locale === 'en-US' ? 'Scale' : 'Escala';

  const filteredSpells = useMemo(
    () =>
      auditFilter === 'all'
        ? SPELL_CATALOG
        : SPELL_CATALOG.filter((s) => s.vocation === auditFilter),
    [auditFilter],
  );

  const sourceItems = dict.sources.sourceItems;

  const primarySources = useMemo(() => {
    const byId = new Map(sourceItems.map((s) => [s.id, s]));
    const picked = PRIMARY_SOURCE_IDS.map((id) => byId.get(id)).filter(
      (s): s is (typeof sourceItems)[number] => Boolean(s),
    );
    return picked.length > 0 ? picked : sourceItems.slice(0, 4);
  }, [sourceItems]);

  const getLocalizedFamily = (type: SpellTargetType): string => {
    if (type === 'Alvo único') return dict.spells.targetTypes.single;
    if (type === 'Área (AoE)') return dict.spells.targetTypes.aoe;
    if (type === 'Wave / Beam') return dict.spells.targetTypes.wave;
    return dict.spells.targetTypes.ue;
  };

  const filterButtons: Array<{ id: AuditFilter; label: string }> = [
    { id: 'all', label: dict.sources.filterAll },
    { id: 'ms', label: VOCATION_META.ms.short },
    { id: 'ed', label: VOCATION_META.ed.short },
    { id: 'ek', label: VOCATION_META.ek.short },
    { id: 'rp', label: VOCATION_META.rp.short },
    { id: 'em', label: VOCATION_META.em.short },
  ];

  const detailedEquations = [
    {
      title: dict.sources.mathRules.potionsTitle,
      formula: dict.sources.mathRules.potionsFormula,
      desc: dict.sources.mathRules.potionsDesc,
    },
    {
      title: dict.sources.mathRules.mlTitle,
      formula: dict.sources.mathRules.mlFormula,
      desc: dict.sources.mathRules.mlDesc,
    },
    {
      title: dict.sources.mathRules.distTitle,
      formula: dict.sources.mathRules.distFormula,
      desc: dict.sources.mathRules.distDesc,
    },
    {
      title: dict.sources.mathRules.levelTitle,
      formula: dict.sources.mathRules.levelFormula,
      desc: dict.sources.mathRules.levelDesc,
    },
    {
      title: dict.sources.mathRules.rtcTitle,
      formula: dict.sources.mathRules.rtcFormula,
      desc: dict.sources.mathRules.rtcDesc,
    },
  ];

  return (
    <div className="flex flex-col gap-5 md:gap-8">
      {/* ==================== MOBILE VIEW (< md) ==================== */}
      <div className="md:hidden flex flex-col gap-4">
        {/* Transparency Summary Card */}
        <section className="p-4 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] flex flex-col gap-1.5">
          <h1 className="font-display text-lg font-semibold text-[var(--thl-text)] leading-tight">
            {dict.sources.mobileSummaryTitle}
          </h1>
          <p className="text-[13px] text-[var(--thl-text-muted)] leading-relaxed">
            {dict.sources.mobileSummaryList}
          </p>
        </section>

        {/* 3 Mathematical Rules Cards */}
        <section
          aria-label={dict.sources.sec2Title}
          className="flex flex-col gap-2.5"
        >
          {dict.sources.highlightRules.map((rule) => (
            <article
              key={rule.kicker}
              className="p-4 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] flex flex-col gap-1"
            >
              <span className="font-mono text-xs font-medium text-[var(--thl-accent)]">
                {rule.kicker}
              </span>
              <p className="text-[13px] text-[var(--thl-text-muted)] leading-relaxed">
                {rule.bodyMobile}
              </p>
            </article>
          ))}
        </section>

        {/* Vocation Filter + Stackable Audit Cards */}
        <section className="flex flex-col gap-3">
          <div
            className="grid grid-cols-3 sm:grid-cols-6 gap-1.5"
            role="group"
            aria-label={dict.sources.filterAria}
          >
            {filterButtons.map(({ id, label }) => {
              const active = auditFilter === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setAuditFilter(id)}
                  className={`min-h-[44px] rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] font-semibold'
                      : 'bg-[var(--thl-card)] border border-[var(--thl-border)] text-[var(--thl-text-muted)]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-col gap-2.5">
            {filteredSpells.map((spell) => (
              <article
                key={spell.id}
                className="p-4 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] flex flex-col gap-1.5"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-semibold text-[15px] text-[var(--thl-text)] truncate">
                    {spell.name}
                  </span>
                  <span className="font-mono text-xs font-semibold tabular-nums text-[var(--thl-accent)] whitespace-nowrap shrink-0">
                    {VOCATION_META[spell.vocation].short} · BP{' '}
                    {spell.basePower ?? '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="font-mono text-xs text-[var(--thl-text-muted)] truncate">
                    {formatFormulaExpression(spell, scaleWord)}
                  </span>
                  {spell.sourceUrl ? (
                    <a
                      href={spell.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={dict.sources.wikiTitle}
                      className="inline-flex items-center gap-0.5 text-xs font-medium text-[var(--thl-accent)] underline whitespace-nowrap shrink-0"
                    >
                      <span>{dict.sources.wikiLabel}</span>
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  ) : (
                    <span className="text-xs text-[var(--thl-text-muted)] shrink-0">
                      —
                    </span>
                  )}
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* Expandable Full Catalog & Equations (Mobile) */}
        <details className="group rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4">
          <summary className="flex items-center justify-between gap-2 cursor-pointer list-none text-xs font-medium text-[var(--thl-text)]">
            <span>{dict.sources.moreEquationsToggle}</span>
            <ChevronDown
              className="w-4 h-4 text-[var(--thl-text-muted)] shrink-0 transition-transform duration-150 group-open:rotate-180"
              aria-hidden="true"
            />
          </summary>
          <div className="mt-3 pt-3 border-t border-[var(--thl-border)] flex flex-col gap-3">
            {detailedEquations.map((eq) => (
              <div key={eq.title} className="flex flex-col gap-1 text-xs">
                <span className="font-semibold text-[var(--thl-text)]">
                  {eq.title}
                </span>
                <p className="font-mono text-[11px] text-[var(--thl-accent)] bg-[var(--thl-bg)] border border-[var(--thl-border)] rounded-lg px-2.5 py-1.5">
                  {eq.formula}
                </p>
                <p className="text-[var(--thl-text-muted)] leading-relaxed">
                  {eq.desc}
                </p>
              </div>
            ))}
          </div>
        </details>

        <details className="group rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4">
          <summary className="flex items-center justify-between gap-2 cursor-pointer list-none text-xs font-medium text-[var(--thl-text)]">
            <span>{dict.sources.moreSourcesToggle}</span>
            <ChevronDown
              className="w-4 h-4 text-[var(--thl-text-muted)] shrink-0 transition-transform duration-150 group-open:rotate-180"
              aria-hidden="true"
            />
          </summary>
          <div className="mt-3 pt-3 border-t border-[var(--thl-border)] flex flex-col gap-3">
            {dict.sources.sourceItems.map((src) => (
              <div key={src.id} className="flex flex-col gap-1 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--thl-text)]">
                    {src.title}
                  </span>
                  {src.url && (
                    <a
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-0.5 text-[var(--thl-accent)] underline shrink-0"
                    >
                      <span>{dict.sources.openLink}</span>
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  )}
                </div>
                <p className="text-[var(--thl-text-muted)] leading-relaxed">
                  {src.details}
                </p>
              </div>
            ))}
          </div>
        </details>
      </div>

      {/* ==================== DESKTOP VIEW (>= md) ==================== */}
      <div className="hidden md:flex md:flex-col gap-8">
        {/* Editorial Intro & Clean 4-Source Strip */}
        <section
          aria-labelledby="sources-overview-heading"
          className="flex flex-col gap-4"
        >
          <div className="max-w-3xl flex flex-col gap-1">
            <h1
              id="sources-overview-heading"
              className="font-display text-2xl font-semibold text-[var(--thl-text)] tracking-tight"
            >
              {dict.sources.heading}
            </h1>
            <p className="text-sm text-[var(--thl-text-muted)] max-w-prose leading-relaxed">
              {dict.sources.intro}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {primarySources.map((src) => (
              <article
                key={src.id}
                className="p-4 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] flex flex-col justify-between gap-2"
              >
                <div className="flex flex-col gap-1">
                  <h2 className="text-[15px] font-semibold text-[var(--thl-text)] leading-snug">
                    {src.title}
                  </h2>
                  <p className="text-[13px] text-[var(--thl-text-muted)] leading-snug">
                    {src.scope}
                  </p>
                </div>
                {src.url ? (
                  <a
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-[var(--thl-accent)] hover:underline self-start"
                  >
                    <span>{src.domain}</span>
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </a>
                ) : (
                  <span className="text-xs font-mono text-[var(--thl-text-muted)]">
                    {src.domain}
                  </span>
                )}
              </article>
            ))}
          </div>

          <details className="group rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] px-5 py-3.5">
            <summary className="flex items-center justify-between gap-4 cursor-pointer list-none text-xs font-medium text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]">
              <span className="inline-flex items-center gap-2">
                <Info
                  className="w-4 h-4 text-[var(--thl-accent)] shrink-0"
                  aria-hidden="true"
                />
                <span>{dict.sources.moreSourcesToggle}</span>
              </span>
              <ChevronDown
                className="w-4 h-4 shrink-0 transition-transform duration-150 group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>

            <div className="mt-4 pt-4 border-t border-[var(--thl-border)] flex flex-col gap-4">
              <p className="text-xs text-[var(--thl-text-muted)] leading-relaxed">
                <strong className="text-[var(--thl-text)]">
                  {dict.sources.basePowerNoteTitle}
                </strong>{' '}
                {dict.sources.basePowerNoteBody}
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {dict.sources.sourceItems.map((src) => (
                  <div
                    key={src.id}
                    className="p-3.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] flex flex-col justify-between gap-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-xs font-semibold text-[var(--thl-text)]">
                          {src.title}
                        </h3>
                        <p className="text-[11px] text-[var(--thl-accent)] mt-0.5">
                          {src.scope}
                        </p>
                      </div>
                      {src.url && (
                        <a
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-[var(--thl-accent)] underline shrink-0"
                        >
                          <span>{dict.sources.openLink}</span>
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                    <p className="text-xs text-[var(--thl-text-muted)] leading-relaxed">
                      {src.details}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </details>
        </section>

        {/* 3 Mathematical Rules Cards */}
        <section
          aria-label={dict.sources.sec2Title}
          className="flex flex-col gap-4"
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
            {dict.sources.highlightRules.map((rule) => (
              <article
                key={rule.kicker}
                className="h-full flex flex-col gap-2 p-6 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)]"
              >
                <span className="font-mono text-xs font-medium text-[var(--thl-accent)]">
                  {rule.kicker}
                </span>
                <h2 className="text-base font-semibold text-[var(--thl-text)]">
                  {rule.title}
                </h2>
                <p className="text-[13px] text-[var(--thl-text-muted)] leading-relaxed">
                  {rule.bodyDesktop}
                </p>
              </article>
            ))}
          </div>

          <details className="group rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] px-5 py-3.5">
            <summary className="flex items-center justify-between gap-4 cursor-pointer list-none text-xs font-medium text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]">
              <span>{dict.sources.moreEquationsToggle}</span>
              <ChevronDown
                className="w-4 h-4 shrink-0 transition-transform duration-150 group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>

            <div className="mt-4 pt-4 border-t border-[var(--thl-border)] grid grid-cols-1 md:grid-cols-2 gap-5 text-xs">
              {detailedEquations.map((eq, index) => (
                <div
                  key={eq.title}
                  className={`flex flex-col gap-1.5 ${
                    index === detailedEquations.length - 1
                      ? 'md:col-span-2'
                      : ''
                  }`}
                >
                  <h3 className="text-[13px] font-semibold text-[var(--thl-text)]">
                    {eq.title}
                  </h3>
                  <p className="font-mono text-xs text-[var(--thl-accent)] bg-[var(--thl-bg)] border border-[var(--thl-border)] rounded-lg px-3 py-2">
                    {eq.formula}
                  </p>
                  <p className="text-[var(--thl-text-muted)] leading-relaxed">
                    {eq.desc}
                  </p>
                </div>
              ))}
            </div>
          </details>
        </section>

        {/* Auditable Table by Vocation */}
        <section
          aria-labelledby="audit-table-heading"
          className="flex flex-col gap-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h2
              id="audit-table-heading"
              className="font-display text-lg font-semibold text-[var(--thl-text)]"
            >
              {dict.sources.sec3Title}
            </h2>

            <div
              className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[var(--thl-card)] border border-[var(--thl-border)]"
              role="group"
              aria-label={dict.sources.filterAria}
            >
              {filterButtons.map(({ id, label }) => {
                const active = auditFilter === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setAuditFilter(id)}
                    className={`min-h-[34px] px-3.5 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] font-semibold'
                        : 'text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)]">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--thl-border)] text-xs font-medium text-[var(--thl-text-muted)]">
                  <th className="py-3 px-4 whitespace-nowrap">
                    {dict.sources.colSpellRune}
                  </th>
                  <th className="py-3 px-4 whitespace-nowrap">
                    {dict.sources.colVocFamily}
                  </th>
                  <th className="py-3 px-4 whitespace-nowrap">
                    {dict.sources.colFormula}
                  </th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">
                    {dict.sources.colBasePower}
                  </th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">
                    {dict.sources.colSource}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--thl-border)] font-mono text-xs tabular-nums">
                {filteredSpells.map((spell) => (
                  <tr
                    key={spell.id}
                    className="transition-colors hover:bg-[var(--thl-card-high)]/60"
                  >
                    <td className="py-2.5 px-4 font-sans whitespace-nowrap">
                      <span className="text-[13px] font-medium text-[var(--thl-text)]">
                        {spell.name}
                      </span>
                      <span className="text-xs text-[var(--thl-text-muted)]">
                        {' '}
                        · {spell.incantation}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-sans text-[13px] text-[var(--thl-text-muted)] whitespace-nowrap">
                      {VOCATION_META[spell.vocation].short} ·{' '}
                      {getLocalizedFamily(spell.targetType)}
                    </td>
                    <td className="py-2.5 px-4 text-[var(--thl-text)] whitespace-nowrap">
                      {formatFormulaExpression(spell, scaleWord)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-semibold text-[var(--thl-accent)] whitespace-nowrap">
                      {spell.basePower ?? '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-sans whitespace-nowrap">
                      {spell.sourceUrl ? (
                        <a
                          href={spell.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={dict.sources.wikiTitle}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[var(--thl-accent)] underline hover:opacity-80"
                        >
                          <span>{dict.sources.wikiFullLabel}</span>
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      ) : (
                        <span className="text-[var(--thl-text-muted)]">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
