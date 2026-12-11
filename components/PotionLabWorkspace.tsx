'use client';

import { useMemo, useState, useSyncExternalStore } from 'react';
import { MotionConfig, motion } from 'motion/react';
import { Plus } from 'lucide-react';
import {
  DEFAULT_POTIONS,
  type PotionItem,
  computePotionMetrics,
  formatNumber,
  formatUnitCost,
} from '@/lib/potions';
import { QuickUnitCalculator } from '@/components/QuickUnitCalculator';
import { PotionComparisonTable } from '@/components/PotionComparisonTable';
import { HuntSimulator } from '@/components/HuntSimulator';
import { AddCustomPotionModal } from '@/components/AddCustomPotionModal';
import { SpellDamageCalculator } from '@/components/SpellDamageCalculator';
import { CalculationSources } from '@/components/CalculationSources';
import {
  type CharacterCombatStats,
  DEFAULT_COMBAT_STATS,
} from '@/lib/spells';

const STORAGE_KEY = 'rubinot-potion-lab-v1';
const STORAGE_EVENT = 'rubinot-potion-lab-storage';
const STATS_STORAGE_KEY = 'rubinot-combat-stats-v1';
const STATS_STORAGE_EVENT = 'rubinot-combat-stats-storage';

type WorkspaceTab = 'potions' | 'spells' | 'sources';

function subscribePotions(onStoreChange: () => void) {
  window.addEventListener('storage', onStoreChange);
  window.addEventListener(STORAGE_EVENT, onStoreChange);
  return () => {
    window.removeEventListener('storage', onStoreChange);
    window.removeEventListener(STORAGE_EVENT, onStoreChange);
  };
}

function getPotionsSnapshot(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function getPotionsServerSnapshot(): string | null {
  return null;
}

function writePotionsToStorage(next: PotionItem[]) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event(STORAGE_EVENT));
  } catch {
    // Ignore quota errors
  }
}

function subscribeCombatStats(onStoreChange: () => void) {
  window.addEventListener('storage', onStoreChange);
  window.addEventListener(STATS_STORAGE_EVENT, onStoreChange);
  return () => {
    window.removeEventListener('storage', onStoreChange);
    window.removeEventListener(STATS_STORAGE_EVENT, onStoreChange);
  };
}

function getCombatStatsSnapshot(): string | null {
  try {
    return window.localStorage.getItem(STATS_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeCombatStatsToStorage(next: CharacterCombatStats) {
  try {
    window.localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event(STATS_STORAGE_EVENT));
  } catch {
    // Ignore quota errors
  }
}

export function PotionLabWorkspace() {
  const storedRaw = useSyncExternalStore(
    subscribePotions,
    getPotionsSnapshot,
    getPotionsServerSnapshot,
  );

  const storedStatsRaw = useSyncExternalStore(
    subscribeCombatStats,
    getCombatStatsSnapshot,
    getPotionsServerSnapshot,
  );

  const potions = useMemo<PotionItem[]>(() => {
    if (!storedRaw) return DEFAULT_POTIONS;
    try {
      const parsed = JSON.parse(storedRaw) as PotionItem[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    } catch {
      // Fallback to defaults if stored payload is malformed
    }
    return DEFAULT_POTIONS;
  }, [storedRaw]);

  const combatStats = useMemo<CharacterCombatStats>(() => {
    if (!storedStatsRaw) return DEFAULT_COMBAT_STATS;
    try {
      const parsed = JSON.parse(storedStatsRaw) as Partial<CharacterCombatStats>;
      if (parsed && typeof parsed === 'object' && parsed.vocation) {
        return {
          ...DEFAULT_COMBAT_STATS,
          ...parsed,
          elementSensitivities: {
            ...DEFAULT_COMBAT_STATS.elementSensitivities,
            ...(parsed.elementSensitivities ?? {}),
          },
          runePrices: {
            ...DEFAULT_COMBAT_STATS.runePrices,
            ...(parsed.runePrices ?? {}),
          },
        };
      }
    } catch {
      // Fallback
    }
    return DEFAULT_COMBAT_STATS;
  }, [storedStatsRaw]);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('potions');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [simPotionAId, setSimPotionAId] = useState<string>('mana-potion');
  const [simPotionBId, setSimPotionBId] = useState<string>(
    'strong-mana-potion',
  );

  const handleResetCombatStats = () => {
    try {
      window.localStorage.removeItem(STATS_STORAGE_KEY);
      window.dispatchEvent(new Event(STATS_STORAGE_EVENT));
    } catch {
      // Ignore
    }
  };

  const handleNavigateSection = (tab: WorkspaceTab, sectionId?: string) => {
    setActiveTab(tab);
    if (sectionId) {
      requestAnimationFrame(() => {
        const el = document.getElementById(sectionId);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleUpdatePotion = (
    id: string,
    updates: Partial<
      Pick<PotionItem, 'priceGp' | 'manaMin' | 'manaMax' | 'hpMin' | 'hpMax'>
    >,
  ) => {
    const next = potions.map((item) =>
      item.id === id ? { ...item, ...updates } : item,
    );
    writePotionsToStorage(next);
  };

  const handleAddCustomPotion = (newPotion: PotionItem) => {
    writePotionsToStorage([...potions, newPotion]);
  };

  const handleRemoveCustomPotion = (id: string) => {
    const next = potions.filter((item) => item.id !== id);
    writePotionsToStorage(next);
    if (simPotionAId === id) setSimPotionAId('mana-potion');
    if (simPotionBId === id) setSimPotionBId('strong-mana-potion');
  };

  const handleResetDefaults = () => {
    setSimPotionAId('mana-potion');
    setSimPotionBId('strong-mana-potion');
    try {
      window.localStorage.removeItem(STORAGE_KEY);
      window.dispatchEvent(new Event(STORAGE_EVENT));
    } catch {
      // Ignore
    }
  };

  const handleSendToSimulator = (potionId: string) => {
    setSimPotionAId(potionId);
    const el = document.getElementById('simulador');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  // Summary highlights derived from live state
  const summaryStats = useMemo(() => {
    const withMetrics = potions.map((potion) => ({
      potion,
      metrics: computePotionMetrics(potion),
    }));

    const bestMana = withMetrics
      .filter((x) => x.metrics.costPerMana !== null)
      .sort(
        (a, b) =>
          (a.metrics.costPerMana ?? Infinity) -
          (b.metrics.costPerMana ?? Infinity),
      )[0];

    const bestHealth = withMetrics
      .filter((x) => x.metrics.costPerHp !== null)
      .sort(
        (a, b) =>
          (a.metrics.costPerHp ?? Infinity) -
          (b.metrics.costPerHp ?? Infinity),
      )[0];

    const bestOz = [...withMetrics].sort(
      (a, b) => b.metrics.pointsPerOz - a.metrics.pointsPerOz,
    )[0];

    return { bestMana, bestHealth, bestOz };
  }, [potions]);

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen flex flex-col bg-[#0C0E14] text-[#ECEEF4]">
        {/* Top Bar Contract: 3 zones separated by gap-8 */}
        <header className="sticky top-0 z-30 bg-[#0C0E14]/92 backdrop-blur-md border-b border-[#1E2332]">
          <div className="max-w-[1280px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
            {/* Zone 1: Brand Title */}
            <a
              href="#top"
              className="font-display text-lg font-bold tracking-tight text-[#F4F5F8] whitespace-nowrap shrink-0"
            >
              Tibia HuntLab
            </a>

            {/* Zone 2: Concise Navigation Links */}
            <nav
              aria-label="Navegação principal"
              className="hidden md:flex items-center gap-7 text-sm font-medium text-[#9AA2B8]"
            >
              <button
                type="button"
                onClick={() => handleNavigateSection('potions', 'calculadora')}
                className={`hover:text-[#F4F5F8] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'potions' ? 'text-[#F4F5F8]' : ''
                }`}
              >
                Poções
              </button>
              <button
                type="button"
                onClick={() => handleNavigateSection('potions', 'comparativo')}
                className="hover:text-[#F4F5F8] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Comparativo
              </button>
              <button
                type="button"
                onClick={() => handleNavigateSection('potions', 'simulador')}
                className="hover:text-[#F4F5F8] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Simulador
              </button>
              <button
                type="button"
                onClick={() => handleNavigateSection('spells')}
                className={`hover:text-[#F4F5F8] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'spells' ? 'text-[#F4D08A]' : ''
                }`}
              >
                Dano de Magias
              </button>
              <button
                type="button"
                onClick={() => handleNavigateSection('sources')}
                className={`hover:text-[#F4F5F8] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'sources' ? 'text-[#F4D08A]' : ''
                }`}
              >
                Fontes &amp; Bases
              </button>
            </nav>

            {/* Zone 3: Single Primary Action */}
            <div className="flex items-center shrink-0">
              <button
                type="button"
                onClick={() => setIsAddModalOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4A24C] hover:bg-[#E0B15E] text-[#0C0E14] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Nova Poção
              </button>
            </div>
          </div>
        </header>

        {/* Main Workspace */}
        <main
          id="top"
          className="flex-1 max-w-[1280px] w-full mx-auto px-6 py-10 lg:py-12 space-y-10"
        >
          {/* Hero Summary + Live Benchmarks */}
          <motion.section
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="flex flex-col lg:flex-row lg:items-end justify-between gap-8 pb-8 border-b border-[#1E2332]"
          >
            <div className="max-w-2xl space-y-3">
              <p className="text-xs font-medium text-[#D4A24C]">
                Tibia &amp; Servidores Alternativos · Eficiência de Hunt
              </p>
              <h1 className="font-display text-3xl lg:text-4xl font-bold text-[#F4F5F8] tracking-tight text-balance">
                Decisões de hunt baseadas em custo real e dano por turno
              </h1>
              <p className="text-base text-[#9AA2B8] leading-relaxed">
                Compare poções pelos preços de NPC ou Market, avalie quanto cada gold coin recupera na prática, simule rotações e otimize seus suprimentos em qualquer servidor.
              </p>
            </div>

            {/* Clean unboxed KPI strip */}
            <div className="grid grid-cols-3 gap-6 lg:gap-8 shrink-0">
              <div>
                <p className="text-xs text-[#8B93AA]">Menor GP / Mana</p>
                <p className="mt-1 font-mono tabular-nums text-lg font-semibold text-sky-400">
                  {summaryStats.bestMana
                    ? formatUnitCost(summaryStats.bestMana.metrics.costPerMana)
                    : '—'}
                </p>
                <p className="text-xs text-[#7D859E] truncate max-w-[140px]">
                  {summaryStats.bestMana?.potion.name ?? '—'}
                </p>
              </div>
              <div className="border-l border-[#1E2332] pl-6">
                <p className="text-xs text-[#8B93AA]">Menor GP / Vida</p>
                <p className="mt-1 font-mono tabular-nums text-lg font-semibold text-rose-400">
                  {summaryStats.bestHealth
                    ? formatUnitCost(summaryStats.bestHealth.metrics.costPerHp)
                    : '—'}
                </p>
                <p className="text-xs text-[#7D859E] truncate max-w-[140px]">
                  {summaryStats.bestHealth?.potion.name ?? '—'}
                </p>
              </div>
              <div className="border-l border-[#1E2332] pl-6">
                <p className="text-xs text-[#8B93AA]">Melhor Densidade</p>
                <p className="mt-1 font-mono tabular-nums text-lg font-semibold text-[#F4D08A]">
                  {summaryStats.bestOz
                    ? `${formatNumber(summaryStats.bestOz.metrics.pointsPerOz, 1)} / oz`
                    : '—'}
                </p>
                <p className="text-xs text-[#7D859E] truncate max-w-[140px]">
                  {summaryStats.bestOz?.potion.name ?? '—'}
                </p>
              </div>
            </div>
          </motion.section>

          {/* Workspace Mode Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div
              role="tablist"
              aria-label="Ferramentas do laboratório"
              className="inline-flex p-1 rounded-lg bg-[#131620] border border-[#242938]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'potions'}
                onClick={() => setActiveTab('potions')}
                className={`px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'potions'
                    ? 'bg-[#D4A24C] text-[#0C0E14] font-semibold'
                    : 'text-[#9AA2B8] hover:text-[#ECEEF4]'
                }`}
              >
                Calculadora de Poções
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'spells'}
                onClick={() => setActiveTab('spells')}
                className={`px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'spells'
                    ? 'bg-[#D4A24C] text-[#0C0E14] font-semibold'
                    : 'text-[#9AA2B8] hover:text-[#ECEEF4]'
                }`}
              >
                Dano de Magias por Vocação
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'sources'}
                onClick={() => setActiveTab('sources')}
                className={`px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'sources'
                    ? 'bg-[#D4A24C] text-[#0C0E14] font-semibold'
                    : 'text-[#9AA2B8] hover:text-[#ECEEF4]'
                }`}
              >
                Fontes e Bases de Cálculo
              </button>
            </div>
            <p className="text-xs text-[#7D859E]">
              {activeTab === 'potions'
                ? 'Os preços editados alimentam o custo por dano na aba de Magias.'
                : activeTab === 'spells'
                  ? 'O custo em GP por dano usa os preços ativos da aba de Poções.'
                  : 'Referências públicas, fórmulas e coeficientes ativos para auditoria.'}
            </p>
          </div>

          {activeTab === 'potions' ? (
            <>
              {/* Primary Interactive Unit Calculator */}
              <QuickUnitCalculator
                potions={potions}
                onApplyToPotion={handleUpdatePotion}
                onSendToSimulator={handleSendToSimulator}
              />

              {/* Interactive Comparison Grid */}
              <PotionComparisonTable
                potions={potions}
                onUpdatePotion={handleUpdatePotion}
                onRemoveCustomPotion={handleRemoveCustomPotion}
                onResetDefaults={handleResetDefaults}
                onSelectForSimulator={handleSendToSimulator}
              />

              {/* Side-by-Side Hunt Simulator */}
              <HuntSimulator
                potions={potions}
                potionAId={simPotionAId}
                potionBId={simPotionBId}
                onChangePotionA={setSimPotionAId}
                onChangePotionB={setSimPotionBId}
              />

              {/* Formulas & Reference Guide */}
              <section
                id="formulas"
                aria-labelledby="formulas-heading"
                className="pt-4 pb-6 grid grid-cols-1 md:grid-cols-3 gap-8 border-t border-[#1E2332]"
              >
                <div>
                  <h2
                    id="formulas-heading"
                    className="font-display text-lg font-semibold text-[#F4F5F8]"
                  >
                    Como o cálculo é feito
                  </h2>
                  <p className="mt-2 text-sm text-[#9AA2B8] leading-relaxed">
                    Cada poção possui um intervalo aleatório de cura ou restauração. A média estatística representa o ganho esperado por turno ao longo de dezenas ou centenas de frascos.
                  </p>
                </div>
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-[#ECEEF4]">
                    Fórmula do custo unitário
                  </h3>
                  <p className="font-mono tabular-nums text-xs text-[#F4D08A] bg-[#131620] border border-[#232838] rounded-lg px-3.5 py-2.5">
                    Custo/Unidade = Preço (gp) ÷ ((Mín + Máx) ÷ 2)
                  </p>
                  <p className="text-xs text-[#8B93AA] leading-relaxed">
                    Exemplo: Mana Potion a 56 gp recuperando 70~130 (média 100) resulta em 0,560 gp por ponto de mana.
                  </p>
                </div>
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-[#ECEEF4]">
                    Quando pagar mais caro por mana compensa
                  </h3>
                  <p className="text-xs text-[#9AA2B8] leading-relaxed">
                    Frascos menores (Mana Potion) oferecem o menor custo em GP para treino de Magic Level. Frascos maiores (Great / Ultimate) custam mais por ponto, mas liberam Cap (oz) e recuperam mais rápido em hunts perigosas (1 frasco por turno de 1 segundo).
                  </p>
                </div>
              </section>
            </>
          ) : activeTab === 'spells' ? (
            <SpellDamageCalculator
              potions={potions}
              stats={combatStats}
              onChangeStats={writeCombatStatsToStorage}
              onResetStats={handleResetCombatStats}
            />
          ) : (
            <CalculationSources />
          )}
        </main>

        {/* Quiet Footer */}
        <footer className="border-t border-[#1A1F2C] py-6">
          <div className="max-w-[1280px] mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#6E768E]">
            <span>
              Tibia HuntLab · Preços e configurações salvos localmente no navegador
            </span>
            <div className="flex items-center gap-6">
              <button
                type="button"
                onClick={() => handleNavigateSection('sources')}
                className="hover:text-[#ECEEF4] transition-colors cursor-pointer"
              >
                Fontes e fórmulas
              </button>
              <button
                type="button"
                onClick={handleResetDefaults}
                className="hover:text-[#ECEEF4] transition-colors cursor-pointer"
              >
                Restaurar valores padrão
              </button>
            </div>
          </div>
        </footer>

        <AddCustomPotionModal
          isOpen={isAddModalOpen}
          onClose={() => setIsAddModalOpen(false)}
          onAddPotion={handleAddCustomPotion}
        />
      </div>
    </MotionConfig>
  );
}
