'use client';

import { useState, useMemo } from 'react';
import { RotateCcw, ArrowRight } from 'lucide-react';
import {
  type PotionCategory,
  type PotionItem,
  formatGpCompact,
  formatNumber,
  formatUnitCost,
} from '@/lib/potions';
import { PotionVialThumb } from '@/components/PotionVialThumb';

interface QuickUnitCalculatorProps {
  potions: PotionItem[];
  onApplyToPotion: (
    potionId: string,
    updates: Partial<
      Pick<PotionItem, 'priceGp' | 'manaMin' | 'manaMax' | 'hpMin' | 'hpMax'>
    >,
  ) => void;
  onSendToSimulator: (potionId: string) => void;
}

type InputMode = 'range' | 'average';
type ResourceMode = 'mana' | 'health';

export function QuickUnitCalculator({
  potions,
  onApplyToPotion,
  onSendToSimulator,
}: QuickUnitCalculatorProps) {
  const [selectedId, setSelectedId] = useState<string>('mana-potion');
  const [resourceMode, setResourceMode] = useState<ResourceMode>('mana');
  const [inputMode, setInputMode] = useState<InputMode>('range');
  const [priceGp, setPriceGp] = useState<number>(56);
  const [minVal, setMinVal] = useState<number>(70);
  const [maxVal, setMaxVal] = useState<number>(130);
  const [fixedAvg, setFixedAvg] = useState<number>(100);
  const [savedFeedback, setSavedFeedback] = useState<string | null>(null);

  const selectedPotion = useMemo(
    () => potions.find((p) => p.id === selectedId) ?? potions[0],
    [potions, selectedId],
  );

  const handleSelectPreset = (potionId: string) => {
    setSelectedId(potionId);
    const found = potions.find((p) => p.id === potionId);
    if (!found) return;

    setPriceGp(found.priceGp);
    if (found.category === 'health') {
      setResourceMode('health');
      setMinVal(found.hpMin);
      setMaxVal(found.hpMax);
      setFixedAvg((found.hpMin + found.hpMax) / 2);
      setInputMode(found.hpMin === found.hpMax ? 'average' : 'range');
    } else {
      setResourceMode('mana');
      setMinVal(found.manaMin);
      setMaxVal(found.manaMax);
      setFixedAvg((found.manaMin + found.manaMax) / 2);
      setInputMode(found.manaMin === found.manaMax ? 'average' : 'range');
    }
    setSavedFeedback(null);
  };

  const handleResourceSwitch = (mode: ResourceMode) => {
    setResourceMode(mode);
    if (!selectedPotion) return;
    if (mode === 'health' && selectedPotion.hpMax > 0) {
      setMinVal(selectedPotion.hpMin);
      setMaxVal(selectedPotion.hpMax);
      setFixedAvg((selectedPotion.hpMin + selectedPotion.hpMax) / 2);
    } else if (mode === 'mana' && selectedPotion.manaMax > 0) {
      setMinVal(selectedPotion.manaMin);
      setMaxVal(selectedPotion.manaMax);
      setFixedAvg((selectedPotion.manaMin + selectedPotion.manaMax) / 2);
    }
  };

  const effectiveAverage = useMemo(() => {
    if (inputMode === 'average') {
      return Math.max(0, fixedAvg);
    }
    return Math.max(0, (minVal + maxVal) / 2);
  }, [inputMode, fixedAvg, minVal, maxVal]);

  const costPerUnit =
    effectiveAverage > 0 && priceGp >= 0 ? priceGp / effectiveAverage : null;
  const unitsPer1k =
    priceGp > 0 && effectiveAverage > 0 ? (1000 / priceGp) * effectiveAverage : 0;
  const costFor10k = costPerUnit !== null ? costPerUnit * 10_000 : 0;
  const costFor100k = costPerUnit !== null ? costPerUnit * 100_000 : 0;

  const activeCategory: PotionCategory =
    selectedPotion?.category ?? (resourceMode === 'mana' ? 'mana' : 'health');

  const handleSaveToTable = () => {
    if (!selectedPotion) return;
    const minToSave = inputMode === 'average' ? fixedAvg : minVal;
    const maxToSave = inputMode === 'average' ? fixedAvg : maxVal;

    if (resourceMode === 'health') {
      onApplyToPotion(selectedPotion.id, {
        priceGp,
        hpMin: minToSave,
        hpMax: maxToSave,
      });
    } else {
      onApplyToPotion(selectedPotion.id, {
        priceGp,
        manaMin: minToSave,
        manaMax: maxToSave,
      });
    }
    setSavedFeedback(`Valores aplicados em ${selectedPotion.name}`);
    setTimeout(() => setSavedFeedback(null), 2600);
  };

  const handleQuickReset = () => {
    if (selectedPotion) {
      handleSelectPreset(selectedPotion.id);
    }
  };

  return (
    <section
      id="calculadora"
      aria-labelledby="quick-calc-heading"
      className="bg-[#131620] border border-[#242938] rounded-xl p-6 lg:p-8"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-[#222736]">
        <div className="flex items-center gap-4">
          <PotionVialThumb
            potionId={selectedPotion?.id}
            category={activeCategory}
            name={selectedPotion?.name ?? 'Poção'}
            size="lg"
          />
          <div>
            <h2
              id="quick-calc-heading"
              className="font-display text-xl lg:text-2xl font-semibold text-[#F4F5F8] tracking-tight"
            >
              Calculadora Rápida de Custo por Unidade
            </h2>
            <p className="text-sm text-[#9AA2B8] mt-1">
              Informe o preço em GP e a recuperação mínima/máxima ou média do frasco.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleSelectPreset('mana-potion')}
            className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              selectedId === 'mana-potion' && priceGp === 56
                ? 'bg-[#D4A24C]/15 border-[#D4A24C]/60 text-[#F4D08A]'
                : 'bg-[#191D2A] border-[#2A3042] text-[#C5CBDC] hover:border-[#3D455E]'
            }`}
          >
            Mana Potion (56 gp)
          </button>
          <button
            type="button"
            onClick={() => handleSelectPreset('strong-mana-potion')}
            className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              selectedId === 'strong-mana-potion' && priceGp === 108
                ? 'bg-[#D4A24C]/15 border-[#D4A24C]/60 text-[#F4D08A]'
                : 'bg-[#191D2A] border-[#2A3042] text-[#C5CBDC] hover:border-[#3D455E]'
            }`}
          >
            Strong Mana (108 gp)
          </button>
          <button
            type="button"
            onClick={handleQuickReset}
            title="Restaurar valores do frasco selecionado"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-[#191D2A] border border-[#2A3042] text-[#9AA2B8] hover:text-[#ECEEF4] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Resetar
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-6 items-start">
        {/* Left: Controls */}
        <div className="lg:col-span-7 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="preset-select"
                className="block text-xs font-medium text-[#9AA2B8] mb-2"
              >
                Frasco base (Tibia / OTServer)
              </label>
              <select
                id="preset-select"
                value={selectedId}
                onChange={(e) => handleSelectPreset(e.target.value)}
                className="w-full h-11 px-3.5 rounded-lg bg-[#0C0E14] border border-[#272D3F] text-sm text-[#ECEEF4] focus:outline-none focus:border-[#D4A24C]"
              >
                {potions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.priceGp} gp)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="quick-price-input"
                className="block text-xs font-medium text-[#9AA2B8] mb-2"
              >
                Preço pago por frasco (gp)
              </label>
              <div className="relative">
                <input
                  id="quick-price-input"
                  type="number"
                  min={0}
                  step={1}
                  value={Number.isNaN(priceGp) ? '' : priceGp}
                  onChange={(e) =>
                    setPriceGp(Math.max(0, Number(e.target.value) || 0))
                  }
                  className="w-full h-11 pl-3.5 pr-12 rounded-lg bg-[#0C0E14] border border-[#272D3F] font-mono tabular-nums text-sm text-[#F4D08A] focus:outline-none focus:border-[#D4A24C]"
                />
                <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-mono text-[#6E768E]">
                  gp
                </span>
              </div>
            </div>
          </div>

          {/* Mode Toggles */}
          <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
            <div>
              <span className="block text-xs font-medium text-[#9AA2B8] mb-2">
                Tipo de recurso calculado
              </span>
              <div className="inline-flex p-1 rounded-lg bg-[#0C0E14] border border-[#232838]">
                <button
                  type="button"
                  onClick={() => handleResourceSwitch('mana')}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    resourceMode === 'mana'
                      ? 'bg-[#1D283A] text-sky-300'
                      : 'text-[#8B93AA] hover:text-[#ECEEF4]'
                  }`}
                >
                  Mana
                </button>
                <button
                  type="button"
                  onClick={() => handleResourceSwitch('health')}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    resourceMode === 'health'
                      ? 'bg-[#331B24] text-rose-300'
                      : 'text-[#8B93AA] hover:text-[#ECEEF4]'
                  }`}
                >
                  Vida (HP)
                </button>
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-[#9AA2B8] mb-2">
                Informar recuperação por
              </span>
              <div className="inline-flex p-1 rounded-lg bg-[#0C0E14] border border-[#232838]">
                <button
                  type="button"
                  onClick={() => setInputMode('range')}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    inputMode === 'range'
                      ? 'bg-[#222738] text-[#F4F5F8]'
                      : 'text-[#8B93AA] hover:text-[#ECEEF4]'
                  }`}
                >
                  Intervalo (Mín ~ Máx)
                </button>
                <button
                  type="button"
                  onClick={() => setInputMode('average')}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    inputMode === 'average'
                      ? 'bg-[#222738] text-[#F4F5F8]'
                      : 'text-[#8B93AA] hover:text-[#ECEEF4]'
                  }`}
                >
                  Média fixa
                </button>
              </div>
            </div>
          </div>

          {/* Recovery Inputs */}
          {inputMode === 'range' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="quick-min-input"
                  className="block text-xs font-medium text-[#9AA2B8] mb-2"
                >
                  Recuperação mínima ({resourceMode === 'mana' ? 'mana' : 'vida'})
                </label>
                <input
                  id="quick-min-input"
                  type="number"
                  min={0}
                  value={Number.isNaN(minVal) ? '' : minVal}
                  onChange={(e) => {
                    const val = Math.max(0, Number(e.target.value) || 0);
                    setMinVal(val);
                    setFixedAvg((val + maxVal) / 2);
                  }}
                  className="w-full h-11 px-3.5 rounded-lg bg-[#0C0E14] border border-[#272D3F] font-mono tabular-nums text-sm text-[#ECEEF4] focus:outline-none focus:border-[#D4A24C]"
                />
              </div>
              <div>
                <label
                  htmlFor="quick-max-input"
                  className="block text-xs font-medium text-[#9AA2B8] mb-2"
                >
                  Recuperação máxima ({resourceMode === 'mana' ? 'mana' : 'vida'})
                </label>
                <input
                  id="quick-max-input"
                  type="number"
                  min={0}
                  value={Number.isNaN(maxVal) ? '' : maxVal}
                  onChange={(e) => {
                    const val = Math.max(0, Number(e.target.value) || 0);
                    setMaxVal(val);
                    setFixedAvg((minVal + val) / 2);
                  }}
                  className="w-full h-11 px-3.5 rounded-lg bg-[#0C0E14] border border-[#272D3F] font-mono tabular-nums text-sm text-[#ECEEF4] focus:outline-none focus:border-[#D4A24C]"
                />
              </div>
            </div>
          ) : (
            <div>
              <label
                htmlFor="quick-avg-input"
                className="block text-xs font-medium text-[#9AA2B8] mb-2"
              >
                Recuperação média ({resourceMode === 'mana' ? 'mana' : 'vida'})
              </label>
              <input
                id="quick-avg-input"
                type="number"
                min={0}
                value={Number.isNaN(fixedAvg) ? '' : fixedAvg}
                onChange={(e) => {
                  const val = Math.max(0, Number(e.target.value) || 0);
                  setFixedAvg(val);
                  setMinVal(val);
                  setMaxVal(val);
                }}
                className="w-full h-11 px-3.5 rounded-lg bg-[#0C0E14] border border-[#272D3F] font-mono tabular-nums text-sm text-[#ECEEF4] focus:outline-none focus:border-[#D4A24C]"
              />
            </div>
          )}

          {/* Action Row */}
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={handleSaveToTable}
              className="px-4 py-2.5 rounded-lg bg-[#D4A24C] hover:bg-[#E0B15E] text-[#0C0E14] text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Atualizar na tabela
            </button>
            {selectedPotion && (
              <button
                type="button"
                onClick={() => onSendToSimulator(selectedPotion.id)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#191D2A] hover:bg-[#212738] border border-[#2B3145] text-sm font-medium text-[#ECEEF4] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Simular hunt com este frasco
                <ArrowRight className="w-4 h-4 text-[#D4A24C]" aria-hidden="true" />
              </button>
            )}
            {savedFeedback && (
              <span className="text-xs font-medium text-emerald-400">
                {savedFeedback}
              </span>
            )}
          </div>
        </div>

        {/* Right: Primary Output Panel (flat surface separated by hairline border, zero card-sandwich) */}
        <div className="lg:col-span-5 bg-[#0C0E14] border border-[#232838] rounded-xl p-6 space-y-6">
          <div>
            <p className="text-xs font-medium text-[#8B93AA]">
              Custo por 1 ponto de {resourceMode === 'mana' ? 'Mana' : 'Vida'}
            </p>
            <div className="mt-2 flex items-baseline gap-2.5">
              <span
                className={`font-mono tabular-nums text-4xl font-semibold tracking-tight ${
                  resourceMode === 'mana' ? 'text-sky-400' : 'text-rose-400'
                }`}
              >
                {formatUnitCost(costPerUnit)}
              </span>
              <span className="text-sm text-[#8B93AA]">
                / {resourceMode === 'mana' ? 'mana' : 'HP'}
              </span>
            </div>
            <p className="text-xs text-[#6E768E] mt-2 font-mono tabular-nums">
              {priceGp} gp ÷ {formatNumber(effectiveAverage, 1)} média ={' '}
              {formatUnitCost(costPerUnit)}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4 pt-5 border-t border-[#1D2230]">
            <div>
              <p className="text-xs text-[#8B93AA]">Média recuperada</p>
              <p className="mt-1 font-mono tabular-nums text-lg font-semibold text-[#ECEEF4]">
                {formatNumber(effectiveAverage, 1)}{' '}
                <span className="text-xs font-normal text-[#8B93AA]">
                  {resourceMode === 'mana' ? 'mana' : 'HP'}
                </span>
              </p>
            </div>
            <div>
              <p className="text-xs text-[#8B93AA]">Rendimento por 1k gp</p>
              <p className="mt-1 font-mono tabular-nums text-lg font-semibold text-[#ECEEF4]">
                {formatNumber(unitsPer1k, 0)}{' '}
                <span className="text-xs font-normal text-[#8B93AA]">
                  {resourceMode === 'mana' ? 'mana' : 'HP'}
                </span>
              </p>
            </div>
            <div>
              <p className="text-xs text-[#8B93AA]">Custo para 10.000 pts</p>
              <p className="mt-1 font-mono tabular-nums text-lg font-semibold text-[#F4D08A]">
                {formatGpCompact(costFor10k)}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#8B93AA]">Custo para 100.000 pts</p>
              <p className="mt-1 font-mono tabular-nums text-lg font-semibold text-[#F4D08A]">
                {formatGpCompact(costFor100k)}
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
