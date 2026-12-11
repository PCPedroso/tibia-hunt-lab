'use client';

import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ExternalLink,
  Flame,
  Heart,
  Leaf,
  RotateCcw,
  Skull,
  Snowflake,
  Sparkles,
  Sun,
  Swords,
  Zap,
} from 'lucide-react';
import {
  type PotionItem,
  computePotionMetrics,
  formatGpCompact,
  formatNumber,
  formatUnitCost,
} from '@/lib/potions';
import {
  type CharacterCombatStats,
  DEFAULT_RUNE_PRICES,
  EXAMPLE_CREATURE_SENSITIVITIES,
  type ElementSensitivities,
  type ElementalWeaponType,
  type KnightWeaponMode,
  NEUTRAL_ELEMENT_SENSITIVITIES,
  type RunePriceKey,
  SPELL_CATALOG,
  type SpellElement,
  VOCATION_META,
  type VocationId,
  buildOptimalRotationIds,
  computeSpellDamage,
  simulateFixedTurnCycle,
  simulateRtcCasterRotation,
} from '@/lib/spells';

interface SpellDamageCalculatorProps {
  potions: PotionItem[];
  stats: CharacterCombatStats;
  onChangeStats: (next: CharacterCombatStats) => void;
  onResetStats: () => void;
}

type SpellSortKey = 'avg-desc' | 'dps-desc' | 'eff-desc' | 'level-asc';

const ELEMENT_TEXT_COLOR: Record<SpellElement, string> = {
  Fire: 'text-orange-400',
  Energy: 'text-violet-400',
  Ice: 'text-sky-400',
  Earth: 'text-emerald-400',
  Death: 'text-zinc-300',
  Holy: 'text-amber-300',
  Physical: 'text-rose-300',
};

const BESTIARY_ELEMENT_ORDER: Array<{
  key: keyof ElementSensitivities;
  label: string;
  Icon: typeof Swords;
  iconColor: string;
}> = [
  { key: 'Physical', label: 'Physical', Icon: Swords, iconColor: 'text-rose-300' },
  { key: 'Earth', label: 'Earth', Icon: Leaf, iconColor: 'text-emerald-400' },
  { key: 'Fire', label: 'Fire', Icon: Flame, iconColor: 'text-orange-400' },
  { key: 'Death', label: 'Death', Icon: Skull, iconColor: 'text-zinc-300' },
  { key: 'Energy', label: 'Energy', Icon: Zap, iconColor: 'text-violet-400' },
  { key: 'Holy', label: 'Holy', Icon: Sun, iconColor: 'text-amber-300' },
  { key: 'Ice', label: 'Ice', Icon: Snowflake, iconColor: 'text-sky-400' },
  { key: 'Healing', label: 'Healing', Icon: Heart, iconColor: 'text-blue-400' },
];

type RotationMode = 'rtc' | 'fixed';

export function SpellDamageCalculator({
  potions,
  stats,
  onChangeStats,
  onResetStats,
}: SpellDamageCalculatorProps) {
  const [sortBy, setSortBy] = useState<SpellSortKey>('dps-desc');
  const [rotationMode, setRotationMode] = useState<RotationMode>('rtc');
  const [manualRotationIds, setManualRotationIds] = useState<string[] | null>(
    null,
  );
  const [humanDelaySec, setHumanDelaySec] = useState<number>(0);

  const manaPotions = useMemo(
    () => potions.filter((p) => p.manaMax > 0),
    [potions],
  );

  const activeManaPotion = useMemo(
    () =>
      manaPotions.find((p) => p.id === stats.referenceManaPotionId) ??
      manaPotions[0] ??
      potions[0],
    [manaPotions, potions, stats.referenceManaPotionId],
  );

  const costPerManaGp = useMemo(() => {
    if (!activeManaPotion) return 0.56;
    const m = computePotionMetrics(activeManaPotion);
    return m.costPerMana ?? 0.56;
  }, [activeManaPotion]);

  const vocationSpells = useMemo(
    () => SPELL_CATALOG.filter((s) => s.vocation === stats.vocation),
    [stats.vocation],
  );

  const computedSpells = useMemo(() => {
    const list = vocationSpells.map((spell) =>
      computeSpellDamage(spell, stats, costPerManaGp),
    );

    return [...list].sort((a, b) => {
      if (sortBy === 'avg-desc') {
        return b.expectedWithCrit - a.expectedWithCrit;
      }
      if (sortBy === 'eff-desc') {
        return b.damagePerMana - a.damagePerMana;
      }
      if (sortBy === 'level-asc') {
        return a.spell.minLevel - b.spell.minLevel;
      }
      return b.dpsTotal - a.dpsTotal;
    });
  }, [vocationSpells, stats, costPerManaGp, sortBy]);

  const handleVocationChange = (voc: VocationId) => {
    onChangeStats({
      ...stats,
      vocation: voc,
    });
    setManualRotationIds(null);
  };

  const updateField = <K extends keyof CharacterCombatStats>(
    key: K,
    value: CharacterCombatStats[K],
  ) => {
    onChangeStats({
      ...stats,
      [key]: value,
    });
  };

  // Top KPI highlights for current vocation
  const highlights = useMemo(() => {
    if (computedSpells.length === 0) {
      return { topSingle: null, topDps: null, topEfficiency: null };
    }
    const topSingle = [...computedSpells].sort(
      (a, b) => b.expectedWithCrit - a.expectedWithCrit,
    )[0];
    const topDps = [...computedSpells].sort(
      (a, b) => b.dpsTotal - a.dpsTotal,
    )[0];
    const manaSpells = computedSpells.filter((c) => c.spell.manaCost > 0);
    const topEfficiency = [...manaSpells].sort(
      (a, b) => b.damagePerMana - a.damagePerMana,
    )[0];
    return { topSingle, topDps, topEfficiency };
  }, [computedSpells]);

  const optimalRotationIds = useMemo(
    () => buildOptimalRotationIds(computedSpells, stats),
    [computedSpells, stats],
  );

  const rotationIds = manualRotationIds ?? optimalRotationIds;

  const activeRotationIds = useMemo(
    () => rotationIds.filter((id) => Boolean(id) && id !== 'none'),
    [rotationIds],
  );

  const avgPotionMana = useMemo(() => {
    if (!activeManaPotion) return 100;
    const avg = computePotionMetrics(activeManaPotion).avgMana;
    return avg > 0 ? avg : 100;
  }, [activeManaPotion]);

  const rtcResult = useMemo(
    () => simulateRtcCasterRotation(activeRotationIds, computedSpells),
    [activeRotationIds, computedSpells],
  );

  const fixedResult = useMemo(
    () =>
      simulateFixedTurnCycle(
        activeRotationIds,
        computedSpells,
        humanDelaySec,
      ),
    [activeRotationIds, computedSpells, humanDelaySec],
  );

  const moveRotationSlot = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= rotationIds.length) return;
    if (target === 0 && rotationIds[index] === 'none') return;
    if (index === 0 && rotationIds[target] === 'none') return;
    const next = [...rotationIds];
    const tmp = next[index];
    next[index] = next[target];
    next[target] = tmp;
    setManualRotationIds(next);
  };

  const applySuggestedRtcOrder = () => {
    if (rtcResult.suggestedOrderIds.length === 0) return;
    const suggested = rtcResult.suggestedOrderIds;
    setManualRotationIds([
      suggested[0] ?? vocationSpells[0]?.id ?? 'none',
      suggested[1] ?? 'none',
      suggested[2] ?? 'none',
      suggested[3] ?? 'none',
    ]);
  };

  const showMagicInput =
    stats.vocation === 'ms' ||
    stats.vocation === 'ed' ||
    stats.vocation === 'rp';
  const showMeleeInputs = stats.vocation === 'ek';
  const showDistanceInputs = stats.vocation === 'rp';

  return (
    <div className="space-y-10">
      {/* Vocation Selector & Character Combat Metrics */}
      <section
        aria-labelledby="spell-metrics-heading"
        className="bg-[#131620] border border-[#242938] rounded-xl p-6 lg:p-8 space-y-6"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-[#222736]">
          <div>
            <h2
              id="spell-metrics-heading"
              className="font-display text-xl lg:text-2xl font-semibold text-[#F4F5F8] tracking-tight"
            >
              Parâmetros do Personagem e Métricas de Dano
            </h2>
            <p className="text-sm text-[#9AA2B8] mt-1">
              Métricas ativas para {VOCATION_META[stats.vocation].label}:{' '}
              {VOCATION_META[stats.vocation].primaryMetrics}.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex p-1 rounded-lg bg-[#0C0E14] border border-[#232838]">
              {(['ms', 'ed', 'ek', 'rp'] as const).map((voc) => (
                <button
                  key={voc}
                  type="button"
                  onClick={() => handleVocationChange(voc)}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    stats.vocation === voc
                      ? 'bg-[#D4A24C] text-[#0C0E14] font-semibold'
                      : 'text-[#8B93AA] hover:text-[#ECEEF4]'
                  }`}
                >
                  {VOCATION_META[voc].label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                onResetStats();
                setManualRotationIds(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#191D2A] hover:bg-[#222738] border border-[#2A3042] text-xs font-medium text-[#9AA2B8] hover:text-[#ECEEF4] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Resetar build
            </button>
          </div>
        </div>

        {/* Core Attributes */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          <div>
            <label
              htmlFor="spell-level"
              className="block text-xs font-medium text-[#9AA2B8] mb-2"
            >
              Level (escala por faixa)
            </label>
            <input
              id="spell-level"
              type="number"
              min={1}
              value={stats.level}
              onChange={(e) =>
                updateField('level', Math.max(1, Number(e.target.value) || 1))
              }
              className="w-full h-10 px-3 rounded-lg bg-[#0C0E14] border border-[#272D3F] font-mono tabular-nums text-sm text-[#ECEEF4] focus:outline-none focus:border-[#D4A24C]"
            />
          </div>

          {showMagicInput && (
            <div>
              <label
                htmlFor="spell-ml"
                className="block text-xs font-medium text-sky-300/90 mb-2"
              >
                Magic Level (efetivo)
              </label>
              <input
                id="spell-ml"
                type="number"
                min={0}
                value={stats.magicLevel}
                onChange={(e) =>
                  updateField(
                    'magicLevel',
                    Math.max(0, Number(e.target.value) || 0),
                  )
                }
                className="w-full h-10 px-3 rounded-lg bg-[#0C0E14] border border-[#272D3F] font-mono tabular-nums text-sm text-sky-300 focus:outline-none focus:border-[#D4A24C]"
              />
            </div>
          )}

          {showMeleeInputs && (
            <>
              <div>
                <label
                  htmlFor="spell-melee-skill"
                  className="block text-xs font-medium text-rose-300/90 mb-2"
                >
                  Melee Skill (efetivo)
                </label>
                <input
                  id="spell-melee-skill"
                  type="number"
                  min={10}
                  value={stats.meleeSkill}
                  onChange={(e) =>
                    updateField(
                      'meleeSkill',
                      Math.max(10, Number(e.target.value) || 10),
                    )
                  }
                  className="w-full h-10 px-3 rounded-lg bg-[#0C0E14] border border-[#272D3F] font-mono tabular-nums text-sm text-rose-300 focus:outline-none focus:border-[#D4A24C]"
                />
              </div>
              <div>
                <label
                  htmlFor="spell-weapon-atk"
                  className="block text-xs font-medium text-[#9AA2B8] mb-2"
                >
                  Ataque da Arma
                </label>
                <input
                  id="spell-weapon-atk"
                  type="number"
                  min={1}
                  value={stats.weaponAttack}
                  onChange={(e) =>
                    updateField(
                      'weaponAttack',
                      Math.max(1, Number(e.target.value) || 1),
                    )
                  }
                  className="w-full h-10 px-3 rounded-lg bg-[#0C0E14] border border-[#272D3F] font-mono tabular-nums text-sm text-[#ECEEF4] focus:outline-none focus:border-[#D4A24C]"
                />
              </div>
            </>
          )}

          {showDistanceInputs && (
            <div>
              <label
                htmlFor="spell-dist-skill"
                className="block text-xs font-medium text-amber-300/90 mb-2"
              >
                Distance Fighting
              </label>
              <input
                id="spell-dist-skill"
                type="number"
                min={10}
                value={stats.distanceSkill}
                onChange={(e) =>
                  updateField(
                    'distanceSkill',
                    Math.max(10, Number(e.target.value) || 10),
                  )
                }
                className="w-full h-10 px-3 rounded-lg bg-[#0C0E14] border border-[#272D3F] font-mono tabular-nums text-sm text-amber-300 focus:outline-none focus:border-[#D4A24C]"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="spell-crit-chance"
              className="block text-xs font-medium text-[#9AA2B8] mb-2"
            >
              Chance Crítico (%)
            </label>
            <input
              id="spell-crit-chance"
              type="number"
              min={0}
              max={100}
              value={stats.critChancePct}
              onChange={(e) =>
                updateField(
                  'critChancePct',
                  Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                )
              }
              className="w-full h-10 px-3 rounded-lg bg-[#0C0E14] border border-[#272D3F] font-mono tabular-nums text-sm text-[#ECEEF4] focus:outline-none focus:border-[#D4A24C]"
            />
          </div>

          <div>
            <label
              htmlFor="spell-crit-dmg"
              className="block text-xs font-medium text-[#9AA2B8] mb-2"
            >
              Dano Extra Crít. (%)
            </label>
            <input
              id="spell-crit-dmg"
              type="number"
              min={0}
              value={stats.critExtraDmgPct}
              onChange={(e) =>
                updateField(
                  'critExtraDmgPct',
                  Math.max(0, Number(e.target.value) || 0),
                )
              }
              className="w-full h-10 px-3 rounded-lg bg-[#0C0E14] border border-[#272D3F] font-mono tabular-nums text-sm text-[#ECEEF4] focus:outline-none focus:border-[#D4A24C]"
            />
          </div>

          <div>
            <label
              htmlFor="spell-aoe-targets"
              className="block text-xs font-medium text-[#9AA2B8] mb-2"
            >
              Alvos na Box (AoE)
            </label>
            <input
              id="spell-aoe-targets"
              type="number"
              min={1}
              max={20}
              value={stats.aoeTargets}
              onChange={(e) =>
                updateField(
                  'aoeTargets',
                  Math.min(20, Math.max(1, Number(e.target.value) || 1)),
                )
              }
              className="w-full h-10 px-3 rounded-lg bg-[#0C0E14] border border-[#272D3F] font-mono tabular-nums text-sm text-[#F4D08A] focus:outline-none focus:border-[#D4A24C]"
            />
          </div>
        </div>

        {/* Combat Environment & Potion Cost Integration */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-[#1E2332]">
          <div>
            <label
              htmlFor="spell-wheel-bonus"
              className="block text-xs font-medium text-[#9AA2B8] mb-2"
            >
              Wheel / Gemas (%)
            </label>
            <input
              id="spell-wheel-bonus"
              type="number"
              min={0}
              max={100}
              value={stats.wheelBonusPct}
              onChange={(e) =>
                updateField(
                  'wheelBonusPct',
                  Math.max(0, Number(e.target.value) || 0),
                )
              }
              className="w-full h-10 px-3 rounded-lg bg-[#0C0E14] border border-[#272D3F] font-mono tabular-nums text-sm text-[#ECEEF4] focus:outline-none focus:border-[#D4A24C]"
            />
          </div>

          <div>
            <label
              htmlFor="spell-mitigation"
              className="block text-xs font-medium text-[#9AA2B8] mb-2"
            >
              Mitigação da Criatura (%)
            </label>
            <input
              id="spell-mitigation"
              type="number"
              min={0}
              max={80}
              value={stats.monsterMitigationPct}
              onChange={(e) =>
                updateField(
                  'monsterMitigationPct',
                  Math.min(80, Math.max(0, Number(e.target.value) || 0)),
                )
              }
              className="w-full h-10 px-3 rounded-lg bg-[#0C0E14] border border-[#272D3F] font-mono tabular-nums text-sm text-[#ECEEF4] focus:outline-none focus:border-[#D4A24C]"
            />
          </div>

          <div>
            <label
              htmlFor="spell-server-mult"
              className="block text-xs font-medium text-[#9AA2B8] mb-2"
            >
              Escala do Servidor (%)
            </label>
            <input
              id="spell-server-mult"
              type="number"
              min={10}
              max={300}
              value={stats.serverMultiplierPct}
              onChange={(e) =>
                updateField(
                  'serverMultiplierPct',
                  Math.max(10, Number(e.target.value) || 100),
                )
              }
              className="w-full h-10 px-3 rounded-lg bg-[#0C0E14] border border-[#272D3F] font-mono tabular-nums text-sm text-[#ECEEF4] focus:outline-none focus:border-[#D4A24C]"
            />
          </div>

          <div>
            <label
              htmlFor="spell-ref-potion"
              className="block text-xs font-medium text-[#9AA2B8] mb-2"
            >
              Poção base ({formatUnitCost(costPerManaGp)}/mana)
            </label>
            <select
              id="spell-ref-potion"
              value={activeManaPotion?.id ?? ''}
              onChange={(e) =>
                updateField('referenceManaPotionId', e.target.value)
              }
              className="w-full h-10 px-3 rounded-lg bg-[#0C0E14] border border-[#272D3F] text-xs text-[#F4D08A] focus:outline-none focus:border-[#D4A24C]"
            >
              {manaPotions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.priceGp} gp)
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Knight Weapon Element Conversion (when EK is active) */}
        {stats.vocation === 'ek' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[#1E2332]">
            <div>
              <label
                htmlFor="ek-weapon-mode"
                className="block text-xs font-medium text-[#9AA2B8] mb-2"
              >
                Conversão elemental da arma (Exori / Gran / Mas)
              </label>
              <select
                id="ek-weapon-mode"
                value={stats.knightWeaponMode}
                onChange={(e) =>
                  updateField(
                    'knightWeaponMode',
                    e.target.value as KnightWeaponMode,
                  )
                }
                className="w-full h-10 px-3 rounded-lg bg-[#0C0E14] border border-[#272D3F] text-xs text-[#ECEEF4] focus:outline-none focus:border-[#D4A24C]"
              >
                <option value="physical">100% Físico (arma sem elemento)</option>
                <option value="elemental-100">
                  100% Elemental (arma elemental nativa)
                </option>
                <option value="imbuement-50">
                  50% Físico + 50% Elemental (Imbuement)
                </option>
              </select>
            </div>

            {stats.knightWeaponMode !== 'physical' && (
              <div>
                <label
                  htmlFor="ek-weapon-element"
                  className="block text-xs font-medium text-[#9AA2B8] mb-2"
                >
                  Elemento da arma / imbuement
                </label>
                <select
                  id="ek-weapon-element"
                  value={stats.knightWeaponElement}
                  onChange={(e) =>
                    updateField(
                      'knightWeaponElement',
                      e.target.value as ElementalWeaponType,
                    )
                  }
                  className="w-full h-10 px-3 rounded-lg bg-[#0C0E14] border border-[#272D3F] text-xs text-[#ECEEF4] focus:outline-none focus:border-[#D4A24C]"
                >
                  <option value="Ice">Ice</option>
                  <option value="Fire">Fire</option>
                  <option value="Energy">Energy</option>
                  <option value="Earth">Earth</option>
                  <option value="Death">Death</option>
                </select>
              </div>
            )}
          </div>
        )}

        {/* Bestiary / Wiki 4x2 Creature Elemental Sensitivity Table */}
        <div className="pt-5 border-t border-[#1E2332] space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#ECEEF4]">
                Sensibilidade Elemental da Criatura (ordem Bestiário / TibiaWiki)
              </h3>
              <p className="text-xs text-[#8B93AA] mt-0.5">
                Abaixo de 100% indica resistência (0% = imune) e acima de 100% indica fraqueza elemental.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  updateField('elementSensitivities', {
                    ...NEUTRAL_ELEMENT_SENSITIVITIES,
                  })
                }
                className="px-3 py-1.5 rounded-lg bg-[#191D2A] hover:bg-[#222738] border border-[#2A3042] text-xs font-medium text-[#C5CBDC] transition-colors whitespace-nowrap cursor-pointer"
              >
                Tudo Neutro (100%)
              </button>
              <button
                type="button"
                onClick={() =>
                  updateField('elementSensitivities', {
                    ...EXAMPLE_CREATURE_SENSITIVITIES,
                  })
                }
                className="px-3 py-1.5 rounded-lg bg-[#191D2A] hover:bg-[#222738] border border-[#2A3042] text-xs font-medium text-[#F4D08A] transition-colors whitespace-nowrap cursor-pointer"
              >
                Exemplo (120/80/110/120)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {BESTIARY_ELEMENT_ORDER.map(({ key, label, Icon, iconColor }) => {
              const val = stats.elementSensitivities[key] ?? 100;
              const statusText =
                val === 0
                  ? 'Imune'
                  : val < 100
                    ? `Resist. (${val - 100}%)`
                    : val > 100
                      ? `Fraco (+${val - 100}%)`
                      : 'Neutro';

              const statusColor =
                val === 0
                  ? 'text-rose-400'
                  : val < 100
                    ? 'text-amber-300'
                    : val > 100
                      ? 'text-emerald-400'
                      : 'text-[#6E768E]';

              return (
                <div
                  key={key}
                  className="bg-[#0C0E14] border border-[#232838] rounded-lg px-3 py-2.5 flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${iconColor}`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <label
                        htmlFor={`elem-${key}`}
                        className="block text-xs font-medium text-[#ECEEF4] truncate"
                      >
                        {label}
                      </label>
                      <span className={`block text-[11px] ${statusColor}`}>
                        {statusText}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <input
                      id={`elem-${key}`}
                      type="number"
                      min={0}
                      max={300}
                      value={val}
                      onChange={(e) => {
                        const nextVal = Math.min(
                          300,
                          Math.max(0, Number(e.target.value) || 0),
                        );
                        updateField('elementSensitivities', {
                          ...stats.elementSensitivities,
                          [key]: nextVal,
                        });
                      }}
                      className={`w-14 h-8 px-1.5 text-right rounded bg-[#131620] border border-[#272D3F] font-mono tabular-nums text-xs font-semibold focus:outline-none focus:border-[#D4A24C] ${
                        val > 100
                          ? 'text-emerald-400'
                          : val < 100
                            ? 'text-amber-300'
                            : 'text-[#ECEEF4]'
                      }`}
                    />
                    <span className="text-xs font-mono text-[#6E768E]">%</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-5 border-t border-[#1E2332]">
          <div>
            <p className="text-xs text-[#8B93AA]">Maior hit esperado (c/ crítico)</p>
            <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-[#F4F5F8]">
              {highlights.topSingle
                ? `${formatNumber(highlights.topSingle.expectedWithCrit, 0)} dano`
                : '—'}
            </p>
            <p className="text-xs text-[#7D859E]">
              {highlights.topSingle?.spell.incantation ?? '—'}
            </p>
          </div>
          <div className="sm:border-l sm:border-[#1E2332] sm:pl-6">
            <p className="text-xs text-[#8B93AA]">
              Maior DPS em {stats.aoeTargets} alvos
            </p>
            <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-sky-400">
              {highlights.topDps
                ? `${formatNumber(highlights.topDps.dpsTotal, 0)} / s`
                : '—'}
            </p>
            <p className="text-xs text-[#7D859E]">
              {highlights.topDps?.spell.incantation ?? '—'}
            </p>
          </div>
          <div className="sm:border-l sm:border-[#1E2332] sm:pl-6">
            <p className="text-xs text-[#8B93AA]">
              Melhor eficiência (Dano / Mana)
            </p>
            <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-emerald-400">
              {highlights.topEfficiency
                ? `${formatNumber(highlights.topEfficiency.damagePerMana, 1)} dano/mana`
                : '—'}
            </p>
            <p className="text-xs text-[#7D859E]">
              {highlights.topEfficiency?.spell.incantation ?? '—'}
            </p>
          </div>
        </div>
      </section>

      {/* Spells Data Grid */}
      <section
        aria-labelledby="spell-table-heading"
        className="bg-[#131620] border border-[#242938] rounded-xl overflow-hidden"
      >
        <div className="p-6 border-b border-[#222736] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2
              id="spell-table-heading"
              className="font-display text-xl font-semibold text-[#F4F5F8] tracking-tight"
            >
              Dano Estimado das Magias — {VOCATION_META[stats.vocation].label}
            </h2>
            <p className="text-sm text-[#9AA2B8] mt-1">
              Valores calculados com base em Level {stats.level} e modificadores ativos.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <ArrowUpDown className="w-3.5 h-3.5 text-[#8B93AA]" aria-hidden="true" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SpellSortKey)}
              aria-label="Ordenar magias"
              className="h-9 px-3 rounded-lg bg-[#0C0E14] border border-[#252B3C] text-xs text-[#ECEEF4] focus:outline-none focus:border-[#D4A24C]"
            >
              <option value="dps-desc">Maior DPS (Área)</option>
              <option value="avg-desc">Maior dano por hit</option>
              <option value="eff-desc">Maior dano por mana</option>
              <option value="level-asc">Nível mínimo</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#0E1118] border-b border-[#222736] text-xs font-medium text-[#8B93AA]">
                <th className="py-3.5 px-6 whitespace-nowrap">Magia / Runa</th>
                <th className="py-3.5 px-4 text-right whitespace-nowrap">
                  Mín ~ Máx
                </th>
                <th className="py-3.5 px-4 text-right whitespace-nowrap">
                  Média (c/ Crít.)
                </th>
                <th className="py-3.5 px-4 text-right whitespace-nowrap">
                  Total ({stats.aoeTargets} alvos)
                </th>
                <th className="py-3.5 px-4 text-right whitespace-nowrap">
                  DPS (Área)
                </th>
                <th className="py-3.5 px-4 text-right whitespace-nowrap">
                  Dano / Mana
                </th>
                <th className="py-3.5 px-6 text-right whitespace-nowrap">
                  GP / 1k Dano
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1D2230]">
              {computedSpells.map((row) => {
                const isLocked = row.spell.minLevel > stats.level;

                return (
                  <tr
                    key={row.spell.id}
                    className={`transition-colors hover:bg-[#171B27] ${
                      isLocked ? 'opacity-50' : ''
                    }`}
                  >
                    <td className="py-3.5 px-6 min-w-[260px]">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-[#F4F5F8]">
                          {row.spell.incantation}
                        </span>
                        <span className="text-xs text-[#7D859E]">
                          · {row.spell.name}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#7D859E] mt-0.5">
                        <span className={ELEMENT_TEXT_COLOR[row.spell.element]}>
                          {row.effectiveElementLabel}
                        </span>
                        <span
                          className={`font-mono tabular-nums ${
                            row.elementSensitivityPct > 100
                              ? 'text-emerald-400'
                              : row.elementSensitivityPct < 100
                                ? 'text-amber-300'
                                : 'text-[#8B93AA]'
                          }`}
                        >
                          ({formatNumber(row.elementSensitivityPct, 0)}%)
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{row.spell.targetType}</span>
                        <span aria-hidden="true">·</span>
                        <span>Nv. {row.spell.minLevel}+</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {row.spell.manaCost > 0
                            ? `${row.spell.manaCost} mana`
                            : `${formatNumber(row.runeCostGp, 0)} gp/runa`}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          CD {row.spell.cooldownSec}s
                        </span>
                        {row.spell.basePower !== undefined && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums text-[#C5CBDC]">
                              Base Power {row.spell.basePower}
                            </span>
                          </>
                        )}
                        {row.spell.sourceUrl && (
                          <>
                            <span aria-hidden="true">·</span>
                            <a
                              href={row.spell.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[#9AA2B8] hover:text-[#F4D08A] transition-colors"
                              title="Abrir página de referência no TibiaWiki BR"
                            >
                              <span>Fonte</span>
                              <ExternalLink className="w-3 h-3" aria-hidden="true" />
                            </a>
                          </>
                        )}
                        {isLocked && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-amber-400">
                              Nível insuficiente
                            </span>
                          </>
                        )}
                      </div>
                      {row.spell.notes && (
                        <p className="text-[11px] text-[#6E768E] mt-1">
                          {row.spell.notes}
                        </p>
                      )}
                    </td>

                    <td className="py-3.5 px-4 text-right whitespace-nowrap font-mono tabular-nums text-xs text-[#C5CBDC]">
                      {formatNumber(row.finalMin, 0)} ~{' '}
                      {formatNumber(row.finalMax, 0)}
                    </td>

                    <td className="py-3.5 px-4 text-right whitespace-nowrap font-mono tabular-nums text-sm font-semibold text-[#F4F5F8]">
                      {formatNumber(row.expectedWithCrit, 0)}
                    </td>

                    <td className="py-3.5 px-4 text-right whitespace-nowrap font-mono tabular-nums text-sm font-semibold text-sky-300">
                      {formatNumber(row.totalAoeAvg, 0)}
                      {!row.spell.isAoE && (
                        <span className="block text-[11px] font-normal text-[#6E768E]">
                          1 alvo
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 text-right whitespace-nowrap font-mono tabular-nums text-sm text-[#ECEEF4]">
                      {formatNumber(row.dpsTotal, 0)}/s
                    </td>

                    <td className="py-3.5 px-4 text-right whitespace-nowrap font-mono tabular-nums text-xs text-emerald-400">
                      {row.spell.manaCost > 0
                        ? formatNumber(row.damagePerMana, 1)
                        : '—'}
                    </td>

                    <td className="py-3.5 px-6 text-right whitespace-nowrap font-mono tabular-nums text-xs text-[#F4D08A]">
                      {row.totalCastCostGp > 0
                        ? `${formatNumber(row.gpPer1kDamage, 1)} gp`
                        : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* RTC Caster & Fixed-Turn Rotation Planner */}
      <section
        aria-labelledby="rotation-heading"
        className="bg-[#131620] border border-[#242938] rounded-xl p-6 lg:p-8 space-y-6"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-[#222736]">
          <div>
            <h2
              id="rotation-heading"
              className="font-display text-xl font-semibold text-[#F4F5F8] tracking-tight"
            >
              Simulador de Rotação e RTC Caster
            </h2>
            <p className="text-sm text-[#9AA2B8] mt-1">
              Simula os cooldowns reais (Runas 2s vs Magias em área 4s–8s) com 0ms de perda no RTC Caster ou em ciclo fixo.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 self-start lg:self-auto">
            {manualRotationIds !== null ? (
              <button
                type="button"
                onClick={() => setManualRotationIds(null)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#191D2A] hover:bg-[#222738] border border-[#D4A24C]/50 text-xs font-medium text-[#F4D08A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                Aplicar melhor DPS
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs text-emerald-400 whitespace-nowrap">
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                Pré-seleção automática (Maior DPS)
              </span>
            )}

            <div className="inline-flex p-1 rounded-lg bg-[#0C0E14] border border-[#232838]">
              <button
                type="button"
                onClick={() => setRotationMode('rtc')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  rotationMode === 'rtc'
                    ? 'bg-[#D4A24C] text-[#0C0E14] font-semibold'
                    : 'text-[#8B93AA] hover:text-[#ECEEF4]'
                }`}
              >
                RTC Caster (Prioridade · 0ms)
              </button>
              <button
                type="button"
                onClick={() => setRotationMode('fixed')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  rotationMode === 'fixed'
                    ? 'bg-[#D4A24C] text-[#0C0E14] font-semibold'
                    : 'text-[#8B93AA] hover:text-[#ECEEF4]'
                }`}
              >
                Ciclo Fixo por Turno
              </button>
            </div>
          </div>
        </div>

        {/* Priority / Turn Slots */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {rotationIds.map((slotId, idx) => {
            const isOptional = idx > 0;
            const upDisabled = idx === 0 || (idx === 1 && slotId === 'none');
            const downDisabled =
              idx === rotationIds.length - 1 ||
              (idx === 0 && rotationIds[1] === 'none');

            return (
              <div key={idx} className="space-y-2">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor={`rot-slot-${idx}`}
                    className="text-xs font-medium text-[#9AA2B8]"
                  >
                    {rotationMode === 'rtc'
                      ? isOptional
                        ? `${idx + 1}ª Prioridade (opcional)`
                        : `${idx + 1}ª Prioridade`
                      : isOptional
                        ? `Turno ${idx + 1} (opcional)`
                        : `Turno ${idx + 1}`}
                  </label>
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      disabled={upDisabled}
                      onClick={() => moveRotationSlot(idx, -1)}
                      aria-label={`Subir slot ${idx + 1}`}
                      className="p-1 rounded text-[#8B93AA] hover:text-[#ECEEF4] disabled:opacity-30 cursor-pointer disabled:cursor-default"
                    >
                      <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={downDisabled}
                      onClick={() => moveRotationSlot(idx, 1)}
                      aria-label={`Descer slot ${idx + 1}`}
                      className="p-1 rounded text-[#8B93AA] hover:text-[#ECEEF4] disabled:opacity-30 cursor-pointer disabled:cursor-default"
                    >
                      <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
                <select
                  id={`rot-slot-${idx}`}
                  value={
                    slotId && (isOptional || slotId !== 'none')
                      ? slotId
                      : vocationSpells[0]?.id ?? ''
                  }
                  onChange={(e) => {
                    const next = [...rotationIds];
                    next[idx] = e.target.value;
                    setManualRotationIds(next);
                  }}
                  className="w-full h-11 px-3 rounded-lg bg-[#0C0E14] border border-[#272D3F] text-sm text-[#ECEEF4] focus:outline-none focus:border-[#D4A24C]"
                >
                  {isOptional && (
                    <option value="none">Não usar {idx + 1}º slot</option>
                  )}
                  {vocationSpells.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.incantation} (CD {s.cooldownSec}s · {s.manaCost}m)
                    </option>
                  ))}
                </select>
              </div>
            );
          })}
        </div>

        {/* Editable Rune Prices (NPC / Market) */}
        {stats.vocation !== 'ek' && (
          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 pb-1">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs font-medium text-[#9AA2B8]">
                Preço das runas (gp):
              </span>
              {(
                [
                  { key: 'avalanche', label: 'Avalanche' },
                  { key: 'gfb', label: 'GFB' },
                  { key: 'stoneShower', label: 'Stone Shower' },
                  { key: 'sd', label: 'SD' },
                ] as { key: RunePriceKey; label: string }[]
              ).map(({ key, label }) => (
                <div key={key} className="inline-flex items-center gap-1.5">
                  <label
                    htmlFor={`rune-price-${key}`}
                    className="text-xs text-[#8B93AA]"
                  >
                    {label}
                  </label>
                  <input
                    id={`rune-price-${key}`}
                    type="number"
                    min={0}
                    value={stats.runePrices[key]}
                    onChange={(e) =>
                      updateField('runePrices', {
                        ...stats.runePrices,
                        [key]: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-16 h-8 px-2 text-right rounded-md bg-[#0C0E14] border border-[#272D3F] font-mono tabular-nums text-xs text-[#F4D08A] focus:outline-none focus:border-[#D4A24C]"
                  />
                  <span className="text-[11px] font-mono text-[#6E768E]">
                    gp
                  </span>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() =>
                updateField('runePrices', { ...DEFAULT_RUNE_PRICES })
              }
              className="text-xs text-[#8B93AA] hover:text-[#ECEEF4] transition-colors cursor-pointer"
            >
              Preços NPC padrão
            </button>
          </div>
        )}

        {rotationMode === 'rtc' ? (
          <>
            {/* RTC Starvation Warning */}
            {rtcResult.hasStarvation && rtcResult.starvationWarning && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3.5">
                <div className="flex items-start gap-3">
                  <AlertTriangle
                    className="w-4 h-4 text-amber-400 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <p className="text-xs text-amber-200 leading-relaxed">
                    {rtcResult.starvationWarning}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={applySuggestedRtcOrder}
                  className="px-3.5 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-[#0C0E14] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Corrigir ordem automaticamente
                </button>
              </div>
            )}

            {/* Global Turn Efficiency Loss Warning */}
            {rtcResult.efficiencyWarning && (
              <div className="flex items-start gap-3 rounded-lg border border-orange-500/40 bg-orange-500/10 px-4 py-3.5">
                <AlertTriangle
                  className="w-4 h-4 text-orange-400 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <p className="text-xs text-orange-200 leading-relaxed">
                  {rtcResult.efficiencyWarning}
                </p>
              </div>
            )}

            {/* RTC KPI Summary */}
            <div className="grid grid-cols-2 md:grid-cols-3 gap-6 bg-[#0C0E14] border border-[#232838] rounded-xl p-5">
              <div>
                <p className="text-xs text-[#8B93AA]">DPS real (1 alvo)</p>
                <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-[#F4F5F8]">
                  {formatNumber(rtcResult.dpsSingle, 0)} / s
                </p>
              </div>
              <div>
                <p className="text-xs text-[#8B93AA]">
                  DPS real ({stats.aoeTargets} alvos)
                </p>
                <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-emerald-400">
                  {formatNumber(rtcResult.dpsAoe, 0)} / s
                </p>
                <p className="text-[11px] font-mono tabular-nums text-[#7D859E]">
                  {formatGpCompact(rtcResult.damagePerHourAoe)} dano/h
                </p>
              </div>
              <div>
                <p className="text-xs text-[#8B93AA]">Consumo de mana / hora</p>
                <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-sky-400">
                  {formatNumber(rtcResult.manaPerHour, 0)}
                </p>
                <p className="text-[11px] font-mono tabular-nums text-[#7D859E]">
                  Tempo ocioso: {formatNumber(rtcResult.idleSecondsPerHour, 0)}s/h
                </p>
              </div>
              <div>
                <p className="text-xs text-[#8B93AA]">
                  Gasto com Mana ({activeManaPotion?.shortName ?? 'MP'})
                </p>
                <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-[#ECEEF4]">
                  {formatGpCompact(rtcResult.manaGpPerHour)}/h
                </p>
                <p className="text-[11px] font-mono tabular-nums text-[#7D859E]">
                  {formatNumber(
                    Math.ceil(rtcResult.manaPerHour / avgPotionMana),
                    0,
                  )}{' '}
                  frascos/h
                </p>
              </div>
              <div>
                <p className="text-xs text-[#8B93AA]">Gasto com Runas</p>
                <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-[#ECEEF4]">
                  {formatGpCompact(rtcResult.runeGpPerHour)}/h
                </p>
                <p className="text-[11px] font-mono tabular-nums text-[#7D859E]">
                  {formatNumber(rtcResult.runesPerHour, 0)} runas/h
                </p>
              </div>
              <div>
                <p className="text-xs text-[#8B93AA]">
                  Gasto Total / Hora (Mana + Runas)
                </p>
                <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-[#F4D08A]">
                  {formatGpCompact(rtcResult.totalGpPerHour)}/h
                </p>
                <p className="text-[11px] font-mono tabular-nums text-[#7D859E]">
                  {formatNumber(rtcResult.totalGpPerHour, 0)} gp/h
                </p>
              </div>
            </div>

            {/* Real Timeline & Cast Breakdown */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 bg-[#0C0E14] border border-[#232838] rounded-xl p-5 space-y-3">
                <h3 className="text-xs font-semibold text-[#C5CBDC]">
                  Sequência real disparada pelo RTC Caster (primeiros turnos)
                </h3>
                <div className="divide-y divide-[#1A1F2C]">
                  {rtcResult.timeline.map((ev, i) => (
                    <div
                      key={`${ev.timeSec}-${i}`}
                      className="py-2 flex items-center justify-between gap-4 text-xs"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="font-mono tabular-nums text-[#D4A24C] w-8 shrink-0">
                          {ev.timeSec}s
                        </span>
                        <span
                          className={`truncate font-medium ${
                            ev.isIdle ? 'text-amber-400' : 'text-[#ECEEF4]'
                          }`}
                        >
                          {ev.incantation}
                        </span>
                        {!ev.isIdle && (
                          <span className="text-[#6E768E] font-mono tabular-nums shrink-0">
                            CD {ev.cooldownSec}s
                          </span>
                        )}
                      </div>
                      <span className="font-mono tabular-nums text-sky-300 shrink-0">
                        {ev.isIdle
                          ? '—'
                          : `${formatNumber(ev.damageAoe, 0)} dano`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-5 bg-[#0C0E14] border border-[#232838] rounded-xl p-5 space-y-3">
                <h3 className="text-xs font-semibold text-[#C5CBDC]">
                  Participação por magia em 1 hora
                </h3>
                <div className="divide-y divide-[#1A1F2C]">
                  {rtcResult.slotBreakdown.map((item) => (
                    <div
                      key={item.spell.id}
                      className="py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-[#ECEEF4] truncate">
                          {item.slotIndex + 1}º {item.spell.incantation}
                        </p>
                        <p className="text-[11px] text-[#7D859E] font-mono tabular-nums">
                          {item.isStarved
                            ? `Bloqueada por ${item.starvedBySpell ?? 'prioridade superior'}`
                            : `${formatNumber(item.castsPerHour, 0)} disparos/h`}
                        </p>
                      </div>
                      <span
                        className={`font-mono tabular-nums font-semibold shrink-0 ${
                          item.isStarved ? 'text-rose-400' : 'text-emerald-400'
                        }`}
                      >
                        {formatNumber(item.damageSharePct, 1)}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </>
        ) : (
          <>
            {/* Fixed Cycle Delay Control */}
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <label
                  htmlFor="fixed-human-delay"
                  className="text-xs font-medium text-[#9AA2B8]"
                >
                  Perda humana entre turnos (s)
                </label>
                <input
                  id="fixed-human-delay"
                  type="number"
                  min={0}
                  max={2}
                  step={0.1}
                  value={humanDelaySec}
                  onChange={(e) =>
                    setHumanDelaySec(
                      Math.min(2, Math.max(0, Number(e.target.value) || 0)),
                    )
                  }
                  className="w-20 h-9 px-2.5 rounded-lg bg-[#0C0E14] border border-[#272D3F] font-mono tabular-nums text-xs text-[#ECEEF4] focus:outline-none focus:border-[#D4A24C]"
                />
                <span className="text-xs text-[#6E768E]">
                  Use 0s para simular RTC Caster sem atraso ou 0,2s–0,4s para jogo manual.
                </span>
              </div>
            </div>

            {fixedResult.hasCooldownConflict && fixedResult.conflictMessage && (
              <div className="flex items-start gap-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3.5">
                <AlertTriangle
                  className="w-4 h-4 text-rose-400 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <p className="text-xs text-rose-200 leading-relaxed">
                  {fixedResult.conflictMessage}
                </p>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              {fixedResult.turns.map((turn) => (
                <div
                  key={turn.turnIndex}
                  className={`rounded-lg border px-4 py-3 text-xs ${
                    turn.canCast
                      ? 'bg-[#0C0E14] border-[#232838]'
                      : 'bg-rose-950/20 border-rose-500/40'
                  }`}
                >
                  <div className="flex items-center justify-between text-[#8B93AA] font-mono tabular-nums">
                    <span>Turno {turn.turnIndex + 1}</span>
                    <span>{formatNumber(turn.timeSec, 1)}s</span>
                  </div>
                  <p className="mt-1 font-semibold text-[#F4F5F8] truncate">
                    {turn.spell.incantation}
                  </p>
                  <p
                    className={`mt-1 font-mono tabular-nums ${
                      turn.canCast ? 'text-sky-300' : 'text-rose-400'
                    }`}
                  >
                    {turn.canCast
                      ? `${formatNumber(turn.damageAoe, 0)} dano · CD ${turn.spell.cooldownSec}s`
                      : `Bloqueada (faltam ${formatNumber(turn.remainingCdSec, 1)}s)`}
                  </p>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 gap-6 bg-[#0C0E14] border border-[#232838] rounded-xl p-5">
              <div>
                <p className="text-xs text-[#8B93AA]">Duração do ciclo</p>
                <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-[#F4F5F8]">
                  {formatNumber(fixedResult.cycleSeconds, 1)}s
                </p>
                <p className="text-[11px] font-mono tabular-nums text-[#7D859E]">
                  {formatNumber(fixedResult.dpsSingle, 0)} / s (1 alvo)
                </p>
              </div>
              <div>
                <p className="text-xs text-[#8B93AA]">
                  DPS ({stats.aoeTargets} alvos)
                </p>
                <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-emerald-400">
                  {formatNumber(fixedResult.dpsAoe, 0)} / s
                </p>
                <p className="text-[11px] font-mono tabular-nums text-[#7D859E]">
                  {formatGpCompact(fixedResult.damagePerHourAoe)} dano/h
                </p>
              </div>
              <div>
                <p className="text-xs text-[#8B93AA]">Consumo de mana / hora</p>
                <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-sky-400">
                  {formatNumber(fixedResult.manaPerHour, 0)}
                </p>
                <p className="text-[11px] font-mono tabular-nums text-[#7D859E]">
                  {formatNumber(
                    Math.ceil(fixedResult.manaPerHour / avgPotionMana),
                    0,
                  )}{' '}
                  frascos/h
                </p>
              </div>
              <div>
                <p className="text-xs text-[#8B93AA]">
                  Gasto com Mana ({activeManaPotion?.shortName ?? 'MP'})
                </p>
                <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-[#ECEEF4]">
                  {formatGpCompact(fixedResult.manaGpPerHour)}/h
                </p>
              </div>
              <div>
                <p className="text-xs text-[#8B93AA]">Gasto com Runas</p>
                <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-[#ECEEF4]">
                  {formatGpCompact(fixedResult.runeGpPerHour)}/h
                </p>
                <p className="text-[11px] font-mono tabular-nums text-[#7D859E]">
                  {formatNumber(fixedResult.runesPerHour, 0)} runas/h
                </p>
              </div>
              <div>
                <p className="text-xs text-[#8B93AA]">
                  Gasto Total / Hora (Mana + Runas)
                </p>
                <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-[#F4D08A]">
                  {formatGpCompact(fixedResult.totalGpPerHour)}/h
                </p>
                <p className="text-[11px] font-mono tabular-nums text-[#7D859E]">
                  {formatNumber(fixedResult.totalGpPerHour, 0)} gp/h
                </p>
              </div>
            </div>
          </>
        )}
      </section>

      {/* Metrics Documentation */}
      <section
        aria-labelledby="metrics-guide-heading"
        className="pt-4 pb-6 grid grid-cols-1 md:grid-cols-3 gap-8 border-t border-[#1E2332]"
      >
        <div>
          <h2
            id="metrics-guide-heading"
            className="font-display text-lg font-semibold text-[#F4F5F8]"
          >
            Métricas utilizadas no cálculo
          </h2>
          <p className="mt-2 text-sm text-[#9AA2B8] leading-relaxed">
            O motor de dano do Tibia e servidores baseados em Canary divide as magias em duas grandes famílias de escalonamento, combinadas com modificadores de combate.
          </p>
        </div>

        <div className="space-y-2 text-xs text-[#9AA2B8] leading-relaxed">
          <h3 className="text-sm font-semibold text-[#ECEEF4]">
            1. Escalonamento Base (MS, ED, EK, RP)
          </h3>
          <p>
            <strong className="text-[#ECEEF4]">Mages, Runas e Paladins (San):</strong>{' '}
            seguem a regra{' '}
            <span className="font-mono text-sky-300">
              Escala(Lv) + (Magic Level × Base Power ÷ 25) + (Base Power ÷ 4)
            </span>
            .
          </p>
          <p>
            <strong className="text-[#ECEEF4]">Faixas de Level (500+):</strong>{' '}
            +1 de dano a cada 5 leveis até 500; depois{' '}
            <span className="font-mono text-[#ECEEF4]">
              ÷6 (501–1100), ÷7 (1101–1800), ÷8 (1801–2600), ÷9 (2601–3500) e ÷10 (3501+)
            </span>
            .
          </p>
          <p>
            <strong className="text-[#ECEEF4]">Knights (Exori) e Paladins (Con / Dir Moe):</strong>{' '}
            Knights escalam por <span className="font-mono text-rose-300">(Skill × Ataque)</span> + Escala(Lv), enquanto Paladins de Distance escalam direto por{' '}
            <span className="font-mono text-amber-300">Distance Fighting</span> + Escala(Lv).
          </p>
        </div>

        <div className="space-y-2 text-xs text-[#9AA2B8] leading-relaxed">
          <h3 className="text-sm font-semibold text-[#ECEEF4]">
            2. Multiplicadores e Custo-Benefício
          </h3>
          <p>
            <strong className="text-[#ECEEF4]">Dano Esperado:</strong> aplica
            Wheel/Gemas, Fraqueza elemental, Mitigação e a expectativa de Crítico{' '}
            <span className="font-mono text-[#F4D08A]">1 + (Chance × Bônus)</span>.
          </p>
          <p>
            <strong className="text-[#ECEEF4]">GP / 1k Dano:</strong> cruza o
            gasto de mana ou o preço unitário da runa com o custo por mana da poção escolhida.
          </p>
        </div>
      </section>
    </div>
  );
}
