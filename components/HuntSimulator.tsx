'use client';

import { useMemo, useState } from 'react';
import {
  type PotionItem,
  computePotionMetrics,
  formatDurationSeconds,
  formatGpCompact,
  formatNumber,
  formatUnitCost,
} from '@/lib/potions';
import { PotionVialThumb } from '@/components/PotionVialThumb';

interface HuntSimulatorProps {
  potions: PotionItem[];
  potionAId: string;
  potionBId: string;
  onChangePotionA: (id: string) => void;
  onChangePotionB: (id: string) => void;
}

type SimulationMode = 'by-target' | 'by-flasks';
type TargetResource = 'mana' | 'health';

export function HuntSimulator({
  potions,
  potionAId,
  potionBId,
  onChangePotionA,
  onChangePotionB,
}: HuntSimulatorProps) {
  const [simMode, setSimMode] = useState<SimulationMode>('by-target');
  const [targetResource, setTargetResource] = useState<TargetResource>('mana');
  const [targetAmount, setTargetAmount] = useState<number>(100_000);
  const [flaskCount, setFlaskCount] = useState<number>(500);

  const potionA = useMemo(
    () => potions.find((p) => p.id === potionAId) ?? potions[0],
    [potions, potionAId],
  );
  const potionB = useMemo(
    () => potions.find((p) => p.id === potionBId) ?? potions[1] ?? potions[0],
    [potions, potionBId],
  );

  const simulatePotion = (potion: PotionItem) => {
    const metrics = computePotionMetrics(potion);
    const unitRecovery =
      targetResource === 'mana'
        ? metrics.avgMana > 0
          ? metrics.avgMana
          : metrics.avgCombined
        : metrics.avgHp > 0
          ? metrics.avgHp
          : metrics.avgCombined;

    if (simMode === 'by-target') {
      const neededFlasks =
        unitRecovery > 0 ? Math.ceil(targetAmount / unitRecovery) : 0;
      const totalCostGp = neededFlasks * potion.priceGp;
      const totalWeightOz = neededFlasks * potion.weightOz;
      const totalSeconds = neededFlasks; // 1 potion per 1s cooldown in Tibia
      const totalMana = neededFlasks * metrics.avgMana;
      const totalHp = neededFlasks * metrics.avgHp;

      return {
        potion,
        metrics,
        flasks: neededFlasks,
        totalCostGp,
        totalWeightOz,
        totalSeconds,
        totalMana,
        totalHp,
      };
    }

    const count = Math.max(0, Math.floor(flaskCount));
    return {
      potion,
      metrics,
      flasks: count,
      totalCostGp: count * potion.priceGp,
      totalWeightOz: count * potion.weightOz,
      totalSeconds: count,
      totalMana: count * metrics.avgMana,
      totalHp: count * metrics.avgHp,
    };
  };

  const resultA = simulatePotion(potionA);
  const resultB = simulatePotion(potionB);

  const gpDiff = resultB.totalCostGp - resultA.totalCostGp;
  const ozDiff = resultA.totalWeightOz - resultB.totalWeightOz;
  const timeDiff = resultA.totalSeconds - resultB.totalSeconds;

  return (
    <section
      id="simulador"
      aria-labelledby="simulator-heading"
      className="bg-[#131620] border border-[#242938] rounded-xl p-6 lg:p-8 space-y-6"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-[#222736]">
        <div>
          <h2
            id="simulator-heading"
            className="font-display text-xl lg:text-2xl font-semibold text-[#F4F5F8] tracking-tight"
          >
            Simulador Comparativo de Hunt e Treino
          </h2>
          <p className="text-sm text-[#9AA2B8] mt-1">
            Compare dois frascos lado a lado considerando custo total em GP, capacidade ocupada (oz) e tempo contínuo de uso.
          </p>
        </div>

        <div className="inline-flex p-1 rounded-lg bg-[#0C0E14] border border-[#232838] self-start lg:self-auto">
          <button
            type="button"
            onClick={() => setSimMode('by-target')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              simMode === 'by-target'
                ? 'bg-[#222738] text-[#F4D08A]'
                : 'text-[#8B93AA] hover:text-[#ECEEF4]'
            }`}
          >
            Por meta de Mana / Vida
          </button>
          <button
            type="button"
            onClick={() => setSimMode('by-flasks')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              simMode === 'by-flasks'
                ? 'bg-[#222738] text-[#F4D08A]'
                : 'text-[#8B93AA] hover:text-[#ECEEF4]'
            }`}
          >
            Por quantidade de frascos
          </button>
        </div>
      </div>

      {/* Inputs Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {simMode === 'by-target' ? (
          <>
            <div>
              <label
                htmlFor="sim-resource-select"
                className="block text-xs font-medium text-[#9AA2B8] mb-2"
              >
                Recurso da meta
              </label>
              <select
                id="sim-resource-select"
                value={targetResource}
                onChange={(e) =>
                  setTargetResource(e.target.value as TargetResource)
                }
                className="w-full h-11 px-3.5 rounded-lg bg-[#0C0E14] border border-[#272D3F] text-sm text-[#ECEEF4] focus:outline-none focus:border-[#D4A24C]"
              >
                <option value="mana">Mana total (treino ML / hunt)</option>
                <option value="health">Vida total (sustain / box)</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="sim-target-amount"
                className="block text-xs font-medium text-[#9AA2B8] mb-2"
              >
                Quantidade desejada de{' '}
                {targetResource === 'mana' ? 'Mana' : 'Vida'}
              </label>
              <input
                id="sim-target-amount"
                type="number"
                min={100}
                step={1000}
                value={targetAmount}
                onChange={(e) =>
                  setTargetAmount(Math.max(0, Number(e.target.value) || 0))
                }
                className="w-full h-11 px-3.5 rounded-lg bg-[#0C0E14] border border-[#272D3F] font-mono tabular-nums text-sm text-[#ECEEF4] focus:outline-none focus:border-[#D4A24C]"
              />
            </div>
            <div className="flex items-end gap-2">
              {[25_000, 100_000, 500_000].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setTargetAmount(preset)}
                  className={`h-11 px-3 rounded-lg border text-xs font-mono tabular-nums transition-colors whitespace-nowrap cursor-pointer ${
                    targetAmount === preset
                      ? 'bg-[#D4A24C]/15 border-[#D4A24C]/60 text-[#F4D08A]'
                      : 'bg-[#0C0E14] border-[#252B3C] text-[#9AA2B8] hover:text-[#ECEEF4]'
                  }`}
                >
                  {formatNumber(preset / 1000, 0)}k
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <div>
              <label
                htmlFor="sim-flask-count"
                className="block text-xs font-medium text-[#9AA2B8] mb-2"
              >
                Quantidade de frascos na backpack
              </label>
              <input
                id="sim-flask-count"
                type="number"
                min={1}
                step={50}
                value={flaskCount}
                onChange={(e) =>
                  setFlaskCount(Math.max(0, Number(e.target.value) || 0))
                }
                className="w-full h-11 px-3.5 rounded-lg bg-[#0C0E14] border border-[#272D3F] font-mono tabular-nums text-sm text-[#ECEEF4] focus:outline-none focus:border-[#D4A24C]"
              />
            </div>
            <div className="md:col-span-2 flex items-end gap-2">
              {[200, 500, 1000, 2000].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setFlaskCount(preset)}
                  className={`h-11 px-3.5 rounded-lg border text-xs font-mono tabular-nums transition-colors whitespace-nowrap cursor-pointer ${
                    flaskCount === preset
                      ? 'bg-[#D4A24C]/15 border-[#D4A24C]/60 text-[#F4D08A]'
                      : 'bg-[#0C0E14] border-[#252B3C] text-[#9AA2B8] hover:text-[#ECEEF4]'
                  }`}
                >
                  {preset} frascos
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Side-by-Side Comparison Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {[
          {
            label: 'Opção A',
            selectedId: potionA.id,
            onChange: onChangePotionA,
            res: resultA,
          },
          {
            label: 'Opção B',
            selectedId: potionB.id,
            onChange: onChangePotionB,
            res: resultB,
          },
        ].map((slot) => (
          <div
            key={slot.label}
            className="bg-[#0C0E14] border border-[#232838] rounded-xl p-5 space-y-5"
          >
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#1D2230]">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <PotionVialThumb
                  potionId={slot.res.potion.id}
                  category={slot.res.potion.category}
                  name={slot.res.potion.name}
                  size="md"
                />
                <div className="min-w-0 flex-1">
                  <span className="block text-[11px] font-medium text-[#8B93AA] mb-1">
                    {slot.label}
                  </span>
                  <select
                    value={slot.selectedId}
                    onChange={(e) => slot.onChange(e.target.value)}
                    aria-label={`Selecionar poção para ${slot.label}`}
                    className="w-full h-9 px-2.5 rounded-lg bg-[#131620] border border-[#282E42] text-sm font-medium text-[#F4F5F8] focus:outline-none focus:border-[#D4A24C]"
                  >
                    {potions.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.priceGp} gp)
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-xs text-[#8B93AA]">Custo total</p>
                <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-[#F4D08A]">
                  {formatGpCompact(slot.res.totalCostGp)}
                </p>
                <p className="font-mono tabular-nums text-[11px] text-[#6E768E]">
                  {formatNumber(slot.res.totalCostGp, 0)} gp
                </p>
              </div>
              <div>
                <p className="text-xs text-[#8B93AA]">Frascos necessários</p>
                <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-[#ECEEF4]">
                  {formatNumber(slot.res.flasks, 0)}
                </p>
                <p className="font-mono tabular-nums text-[11px] text-[#6E768E]">
                  {slot.res.potion.priceGp} gp / unid.
                </p>
              </div>
              <div>
                <p className="text-xs text-[#8B93AA]">Peso na backpack</p>
                <p className="mt-1 font-mono tabular-nums text-base font-semibold text-[#D5DAE8]">
                  {formatNumber(slot.res.totalWeightOz, 1)} oz
                </p>
              </div>
              <div>
                <p className="text-xs text-[#8B93AA]">Tempo contínuo (1s/pot)</p>
                <p className="mt-1 font-mono tabular-nums text-base font-semibold text-[#D5DAE8]">
                  {formatDurationSeconds(slot.res.totalSeconds)}
                </p>
              </div>
            </div>

            <div className="pt-4 border-t border-[#1D2230] flex flex-wrap items-center justify-between gap-2 text-xs text-[#8B93AA]">
              <span className="font-mono tabular-nums">
                {slot.res.totalMana > 0 && (
                  <span className="text-sky-300">
                    +{formatNumber(slot.res.totalMana, 0)} mana
                  </span>
                )}
                {slot.res.totalMana > 0 && slot.res.totalHp > 0 && ' · '}
                {slot.res.totalHp > 0 && (
                  <span className="text-rose-300">
                    +{formatNumber(slot.res.totalHp, 0)} vida
                  </span>
                )}
              </span>
              <span className="font-mono tabular-nums">
                {slot.res.metrics.costPerMana !== null
                  ? `${formatUnitCost(slot.res.metrics.costPerMana)}/mana`
                  : `${formatUnitCost(slot.res.metrics.costPerHp)}/vida`}
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Analytical Summary */}
      {potionA.id !== potionB.id && (
        <div className="bg-[#0E1118] border border-[#232838] rounded-lg px-5 py-4 text-sm text-[#C5CBDC] flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            {gpDiff === 0 ? (
              <span>As duas opções possuem exatamente o mesmo custo total.</span>
            ) : gpDiff > 0 ? (
              <span>
                <strong className="text-[#F4F5F8]">{potionA.name}</strong> sai{' '}
                <strong className="text-emerald-400 font-mono tabular-nums">
                  {formatGpCompact(gpDiff)} ({formatNumber(gpDiff, 0)} gp)
                </strong>{' '}
                mais barata que {potionB.name}.
              </span>
            ) : (
              <span>
                <strong className="text-[#F4F5F8]">{potionB.name}</strong> sai{' '}
                <strong className="text-emerald-400 font-mono tabular-nums">
                  {formatGpCompact(Math.abs(gpDiff))} (
                  {formatNumber(Math.abs(gpDiff), 0)} gp)
                </strong>{' '}
                mais barata que {potionA.name}.
              </span>
            )}
          </div>
          <div className="text-xs font-mono tabular-nums text-[#8B93AA] whitespace-nowrap">
            Diferença de peso: {ozDiff >= 0 ? '+' : ''}
            {formatNumber(ozDiff, 1)} oz · Tempo:{' '}
            {timeDiff >= 0 ? '+' : '-'}
            {formatDurationSeconds(Math.abs(timeDiff))}
          </div>
        </div>
      )}
    </section>
  );
}
