'use client';

import { useMemo, useState } from 'react';
import { Search, RotateCcw, Trash2, ArrowUpDown } from 'lucide-react';
import {
  type PotionCategory,
  type PotionItem,
  type VocationKey,
  computePotionMetrics,
  formatNumber,
  formatUnitCost,
} from '@/lib/potions';
import { PotionVialThumb } from '@/components/PotionVialThumb';

interface PotionComparisonTableProps {
  potions: PotionItem[];
  onUpdatePotion: (
    id: string,
    updates: Partial<
      Pick<PotionItem, 'priceGp' | 'manaMin' | 'manaMax' | 'hpMin' | 'hpMax'>
    >,
  ) => void;
  onRemoveCustomPotion: (id: string) => void;
  onResetDefaults: () => void;
  onSelectForSimulator: (id: string) => void;
}

type CategoryFilter = 'all' | PotionCategory;
type SortKey = 'cost-asc' | 'avg-desc' | 'oz-desc' | 'level-asc';

export function PotionComparisonTable({
  potions,
  onUpdatePotion,
  onRemoveCustomPotion,
  onResetDefaults,
  onSelectForSimulator,
}: PotionComparisonTableProps) {
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [vocationFilter, setVocationFilter] = useState<VocationKey>('all');
  const [characterLevel, setCharacterLevel] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortBy, setSortBy] = useState<SortKey>('cost-asc');

  const parsedLevel = characterLevel.trim()
    ? Math.max(1, Number(characterLevel) || 1)
    : null;

  const enriched = useMemo(() => {
    return potions.map((potion) => ({
      potion,
      metrics: computePotionMetrics(potion),
    }));
  }, [potions]);

  const bestManaId = useMemo(() => {
    const manaCandidates = enriched.filter(
      (item) =>
        item.potion.category === 'mana' && item.metrics.costPerMana !== null,
    );
    if (manaCandidates.length === 0) return null;
    return manaCandidates.reduce((best, cur) =>
      (cur.metrics.costPerMana ?? Infinity) < (best.metrics.costPerMana ?? Infinity)
        ? cur
        : best,
    ).potion.id;
  }, [enriched]);

  const bestHealthId = useMemo(() => {
    const hpCandidates = enriched.filter(
      (item) =>
        item.potion.category === 'health' && item.metrics.costPerHp !== null,
    );
    if (hpCandidates.length === 0) return null;
    return hpCandidates.reduce((best, cur) =>
      (cur.metrics.costPerHp ?? Infinity) < (best.metrics.costPerHp ?? Infinity)
        ? cur
        : best,
    ).potion.id;
  }, [enriched]);

  const filteredAndSorted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const filtered = enriched.filter(({ potion }) => {
      if (categoryFilter !== 'all' && potion.category !== categoryFilter) {
        return false;
      }
      if (
        vocationFilter !== 'all' &&
        !potion.vocationTags.includes(vocationFilter)
      ) {
        return false;
      }
      if (q) {
        const hay = `${potion.name} ${potion.shortName} ${potion.vocations.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'level-asc') {
        return a.potion.minLevel - b.potion.minLevel;
      }
      if (sortBy === 'avg-desc') {
        return b.metrics.avgCombined - a.metrics.avgCombined;
      }
      if (sortBy === 'oz-desc') {
        return b.metrics.pointsPerOz - a.metrics.pointsPerOz;
      }
      // cost-asc
      const costA = a.metrics.costPerPoint ?? Infinity;
      const costB = b.metrics.costPerPoint ?? Infinity;
      return costA - costB;
    });
  }, [enriched, categoryFilter, vocationFilter, searchQuery, sortBy]);

  const handleClearFilters = () => {
    setCategoryFilter('all');
    setVocationFilter('all');
    setCharacterLevel('');
    setSearchQuery('');
  };

  return (
    <section
      id="comparativo"
      aria-labelledby="comparison-heading"
      className="bg-[#131620] border border-[#242938] rounded-xl overflow-hidden"
    >
      {/* Header & Controls */}
      <div className="p-6 border-b border-[#222736] space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2
              id="comparison-heading"
              className="font-display text-xl lg:text-2xl font-semibold text-[#F4F5F8] tracking-tight"
            >
              Tabela Comparativa de Eficiência
            </h2>
            <p className="text-sm text-[#9AA2B8] mt-1">
              Edite o preço em GP ou os valores de recuperação diretamente na tabela para refletir o Market do seu servidor.
            </p>
          </div>

          <button
            type="button"
            onClick={onResetDefaults}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#191D2A] hover:bg-[#222738] border border-[#2A3042] text-xs font-medium text-[#C5CBDC] transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start md:self-auto"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Restaurar preços NPC
          </button>
        </div>

        {/* Filter Bar */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            {/* Category Filter */}
            <div className="inline-flex p-1 rounded-lg bg-[#0C0E14] border border-[#232838]">
              {(
                [
                  { id: 'all', label: 'Todas' },
                  { id: 'mana', label: 'Mana' },
                  { id: 'health', label: 'Vida' },
                  { id: 'spirit', label: 'Spirit' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCategoryFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    categoryFilter === tab.id
                      ? 'bg-[#222738] text-[#F4D08A]'
                      : 'text-[#8B93AA] hover:text-[#ECEEF4]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Vocation Filter */}
            <div className="inline-flex p-1 rounded-lg bg-[#0C0E14] border border-[#232838]">
              {(
                [
                  { id: 'all', label: 'Qualquer vocação' },
                  { id: 'mage', label: 'MS / ED' },
                  { id: 'knight', label: 'EK' },
                  { id: 'paladin', label: 'RP' },
                  { id: 'monk', label: 'EM' },
                ] as const
              ).map((voc) => (
                <button
                  key={voc.id}
                  type="button"
                  onClick={() => setVocationFilter(voc.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    vocationFilter === voc.id
                      ? 'bg-[#222738] text-[#F4F5F8]'
                      : 'text-[#8B93AA] hover:text-[#ECEEF4]'
                  }`}
                >
                  {voc.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search
                className="w-4 h-4 text-[#6E768E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                placeholder="Buscar frasco..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Buscar frasco"
                className="h-9 pl-9 pr-3 w-48 rounded-lg bg-[#0C0E14] border border-[#252B3C] text-xs text-[#ECEEF4] placeholder:text-[#5E667D] focus:outline-none focus:border-[#D4A24C]"
              />
            </div>

            <div className="flex items-center gap-2">
              <label
                htmlFor="char-level-input"
                className="text-xs text-[#8B93AA] whitespace-nowrap"
              >
                Seu Nível
              </label>
              <input
                id="char-level-input"
                type="number"
                min={1}
                placeholder="Todos"
                value={characterLevel}
                onChange={(e) => setCharacterLevel(e.target.value)}
                className="h-9 w-20 px-2.5 rounded-lg bg-[#0C0E14] border border-[#252B3C] font-mono tabular-nums text-xs text-[#ECEEF4] placeholder:text-[#5E667D] focus:outline-none focus:border-[#D4A24C]"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <ArrowUpDown
                className="w-3.5 h-3.5 text-[#8B93AA]"
                aria-hidden="true"
              />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortKey)}
                aria-label="Ordenar tabela"
                className="h-9 px-2.5 rounded-lg bg-[#0C0E14] border border-[#252B3C] text-xs text-[#ECEEF4] focus:outline-none focus:border-[#D4A24C]"
              >
                <option value="cost-asc">Menor custo / ponto</option>
                <option value="avg-desc">Maior cura / turno</option>
                <option value="oz-desc">Maior eficiência / oz</option>
                <option value="level-asc">Nível mínimo</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Table */}
      {filteredAndSorted.length === 0 ? (
        <div className="p-12 text-center space-y-3">
          <p className="text-sm text-[#9AA2B8]">
            Nenhuma poção encontrada com os filtros selecionados.
          </p>
          <button
            type="button"
            onClick={handleClearFilters}
            className="px-4 py-2 rounded-lg bg-[#1C202E] hover:bg-[#252B3D] text-xs font-medium text-[#ECEEF4] transition-colors cursor-pointer"
          >
            Limpar filtros
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#0E1118] border-b border-[#222736] text-xs font-medium text-[#8B93AA]">
                <th className="py-3.5 px-6 whitespace-nowrap">Frasco</th>
                <th className="py-3.5 px-4 text-right whitespace-nowrap">
                  Preço (gp)
                </th>
                <th className="py-3.5 px-4 text-right whitespace-nowrap">
                  Recuperação (Mín ~ Máx)
                </th>
                <th className="py-3.5 px-4 text-right whitespace-nowrap">
                  Média / Frasco
                </th>
                <th className="py-3.5 px-4 text-right whitespace-nowrap">
                  Custo / Mana
                </th>
                <th className="py-3.5 px-4 text-right whitespace-nowrap">
                  Custo / Vida
                </th>
                <th className="py-3.5 px-4 text-right whitespace-nowrap">
                  Pontos / oz
                </th>
                <th className="py-3.5 px-6 text-right whitespace-nowrap">
                  Ação
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1D2230]">
              {filteredAndSorted.map(({ potion, metrics }) => {
                const isLevelLocked =
                  parsedLevel !== null && potion.minLevel > parsedLevel;
                const isBestMana = potion.id === bestManaId;
                const isBestHealth = potion.id === bestHealthId;

                return (
                  <tr
                    key={potion.id}
                    className={`transition-colors hover:bg-[#171B27] ${
                      isLevelLocked ? 'opacity-50' : ''
                    }`}
                  >
                    {/* Name + Unboxed Metadata */}
                    <td className="py-3.5 px-6 min-w-[260px]">
                      <div className="flex items-center gap-3.5">
                        <PotionVialThumb
                          potionId={potion.id}
                          category={potion.category}
                          name={potion.name}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-[#F4F5F8] truncate">
                              {potion.name}
                            </span>
                            {isBestMana && (
                              <span className="text-[11px] font-medium text-emerald-400 whitespace-nowrap">
                                · Melhor GP/Mana
                              </span>
                            )}
                            {isBestHealth && (
                              <span className="text-[11px] font-medium text-emerald-400 whitespace-nowrap">
                                · Melhor GP/Vida
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#7D859E] mt-0.5">
                            <span>Nv. {potion.minLevel}+</span>
                            <span aria-hidden="true">·</span>
                            <span>{potion.vocations.join(', ')}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {formatNumber(potion.weightOz, 2)} oz
                            </span>
                            {isLevelLocked && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-amber-400">
                                  Nível insuficiente
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Inline Price Input */}
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <input
                          type="number"
                          min={0}
                          aria-label={`Preço em GP de ${potion.name}`}
                          value={potion.priceGp}
                          onChange={(e) =>
                            onUpdatePotion(potion.id, {
                              priceGp: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-20 h-8 px-2 text-right rounded-md bg-[#0C0E14] border border-[#262C3D] font-mono tabular-nums text-xs font-medium text-[#F4D08A] focus:outline-none focus:border-[#D4A24C]"
                        />
                        <span className="text-xs font-mono text-[#6E768E]">
                          gp
                        </span>
                      </div>
                    </td>

                    {/* Inline Recovery Min~Max Inputs */}
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="flex flex-col items-end gap-1.5">
                        {(potion.category === 'mana' ||
                          potion.category === 'spirit') && (
                          <div className="inline-flex items-center gap-1 text-xs">
                            <span className="text-[11px] text-sky-400 mr-1">
                              Mana
                            </span>
                            <input
                              type="number"
                              min={0}
                              aria-label={`Mana mínima de ${potion.name}`}
                              value={potion.manaMin}
                              onChange={(e) =>
                                onUpdatePotion(potion.id, {
                                  manaMin: Math.max(
                                    0,
                                    Number(e.target.value) || 0,
                                  ),
                                })
                              }
                              className="w-14 h-7 px-1.5 text-right rounded bg-[#0C0E14] border border-[#262C3D] font-mono tabular-nums text-xs text-[#ECEEF4] focus:outline-none focus:border-sky-400"
                            />
                            <span className="text-[#6E768E]">~</span>
                            <input
                              type="number"
                              min={0}
                              aria-label={`Mana máxima de ${potion.name}`}
                              value={potion.manaMax}
                              onChange={(e) =>
                                onUpdatePotion(potion.id, {
                                  manaMax: Math.max(
                                    0,
                                    Number(e.target.value) || 0,
                                  ),
                                })
                              }
                              className="w-14 h-7 px-1.5 text-right rounded bg-[#0C0E14] border border-[#262C3D] font-mono tabular-nums text-xs text-[#ECEEF4] focus:outline-none focus:border-sky-400"
                            />
                          </div>
                        )}
                        {(potion.category === 'health' ||
                          potion.category === 'spirit') && (
                          <div className="inline-flex items-center gap-1 text-xs">
                            <span className="text-[11px] text-rose-400 mr-1">
                              Vida
                            </span>
                            <input
                              type="number"
                              min={0}
                              aria-label={`Vida mínima de ${potion.name}`}
                              value={potion.hpMin}
                              onChange={(e) =>
                                onUpdatePotion(potion.id, {
                                  hpMin: Math.max(
                                    0,
                                    Number(e.target.value) || 0,
                                  ),
                                })
                              }
                              className="w-14 h-7 px-1.5 text-right rounded bg-[#0C0E14] border border-[#262C3D] font-mono tabular-nums text-xs text-[#ECEEF4] focus:outline-none focus:border-rose-400"
                            />
                            <span className="text-[#6E768E]">~</span>
                            <input
                              type="number"
                              min={0}
                              aria-label={`Vida máxima de ${potion.name}`}
                              value={potion.hpMax}
                              onChange={(e) =>
                                onUpdatePotion(potion.id, {
                                  hpMax: Math.max(
                                    0,
                                    Number(e.target.value) || 0,
                                  ),
                                })
                              }
                              className="w-14 h-7 px-1.5 text-right rounded bg-[#0C0E14] border border-[#262C3D] font-mono tabular-nums text-xs text-[#ECEEF4] focus:outline-none focus:border-rose-400"
                            />
                          </div>
                        )}
                      </div>
                    </td>

                    {/* Avg per Flask */}
                    <td className="py-3.5 px-4 text-right whitespace-nowrap font-mono tabular-nums text-xs text-[#D5DAE8]">
                      {metrics.avgMana > 0 && (
                        <div className="text-sky-300">
                          {formatNumber(metrics.avgMana, 0)} mana
                        </div>
                      )}
                      {metrics.avgHp > 0 && (
                        <div className="text-rose-300">
                          {formatNumber(metrics.avgHp, 0)} vida
                        </div>
                      )}
                    </td>

                    {/* Cost per Mana */}
                    <td className="py-3.5 px-4 text-right whitespace-nowrap font-mono tabular-nums text-sm font-semibold">
                      {metrics.costPerMana !== null ? (
                        <span
                          className={
                            isBestMana ? 'text-emerald-400' : 'text-sky-300'
                          }
                        >
                          {formatUnitCost(metrics.costPerMana)}
                        </span>
                      ) : (
                        <span className="text-[#4F566B]">—</span>
                      )}
                    </td>

                    {/* Cost per HP */}
                    <td className="py-3.5 px-4 text-right whitespace-nowrap font-mono tabular-nums text-sm font-semibold">
                      {metrics.costPerHp !== null ? (
                        <span
                          className={
                            isBestHealth ? 'text-emerald-400' : 'text-rose-300'
                          }
                        >
                          {formatUnitCost(metrics.costPerHp)}
                        </span>
                      ) : (
                        <span className="text-[#4F566B]">—</span>
                      )}
                    </td>

                    {/* Points / oz */}
                    <td className="py-3.5 px-4 text-right whitespace-nowrap font-mono tabular-nums text-xs text-[#9AA2B8]">
                      {formatNumber(metrics.pointsPerOz, 1)} / oz
                    </td>

                    {/* Actions */}
                    <td className="py-3.5 px-6 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectForSimulator(potion.id)}
                          className="px-3 py-1.5 rounded-md bg-[#1B2030] hover:bg-[#252B3F] border border-[#2B3248] text-xs font-medium text-[#ECEEF4] transition-colors whitespace-nowrap cursor-pointer"
                        >
                          Simular
                        </button>
                        {potion.isCustom && (
                          <button
                            type="button"
                            onClick={() => onRemoveCustomPotion(potion.id)}
                            aria-label={`Remover ${potion.name}`}
                            title="Remover poção customizada"
                            className="p-1.5 rounded-md text-[#8B93AA] hover:text-rose-400 hover:bg-[#2B1B22] transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
