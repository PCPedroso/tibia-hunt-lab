import type { ElementSensitivities, VocationId } from '@/lib/spells';
import type { PotionItem } from '@/lib/potions';

export interface HuntCreaturePreset {
  id: string;
  name: string;
  tierLabel: string;
  aoeTargets: number;
  monsterMitigationPct: number;
  elementSensitivities: ElementSensitivities;
  suggestedXpKk: number;
  suggestedLootGp: number;
  suggestedExtraCostGp: number;
}

export const HUNT_CREATURE_PRESETS: HuntCreaturePreset[] = [
  {
    id: 'asura-mirror',
    name: 'Asura Mirror',
    tierLabel: 'Mid / High',
    aoeTargets: 8,
    monsterMitigationPct: 12,
    elementSensitivities: {
      Physical: 90,
      Earth: 100,
      Fire: 90,
      Death: 95,
      Energy: 100,
      Holy: 110,
      Ice: 105,
      Healing: 100,
    },
    suggestedXpKk: 5.4,
    suggestedLootGp: 980_000,
    suggestedExtraCostGp: 110_000,
  },
  {
    id: 'cobra-bastion',
    name: 'Cobra Bastion',
    tierLabel: 'High',
    aoeTargets: 8,
    monsterMitigationPct: 14,
    elementSensitivities: {
      Physical: 90,
      Earth: 95,
      Fire: 105,
      Death: 100,
      Energy: 110,
      Holy: 100,
      Ice: 100,
      Healing: 100,
    },
    suggestedXpKk: 6.2,
    suggestedLootGp: 1_150_000,
    suggestedExtraCostGp: 140_000,
  },
  {
    id: 'flimsy-lost-soul',
    name: 'Flimsy Lost Soul',
    tierLabel: 'XP Meta',
    aoeTargets: 8,
    monsterMitigationPct: 15,
    elementSensitivities: {
      Physical: 85,
      Earth: 80,
      Fire: 100,
      Death: 85,
      Energy: 100,
      Holy: 115,
      Ice: 100,
      Healing: 100,
    },
    suggestedXpKk: 7.1,
    suggestedLootGp: 760_000,
    suggestedExtraCostGp: 165_000,
  },
  {
    id: 'roshamuul-bones',
    name: 'Roshamuul Bones',
    tierLabel: 'Profit',
    aoeTargets: 8,
    monsterMitigationPct: 16,
    elementSensitivities: {
      Physical: 100,
      Earth: 100,
      Fire: 105,
      Death: 105,
      Energy: 105,
      Holy: 110,
      Ice: 105,
      Healing: 100,
    },
    suggestedXpKk: 4.6,
    suggestedLootGp: 1_280_000,
    suggestedExtraCostGp: 130_000,
  },
  {
    id: 'rotten-blood',
    name: 'Rotten Blood',
    tierLabel: 'Endgame',
    aoeTargets: 8,
    monsterMitigationPct: 20,
    elementSensitivities: {
      Physical: 90,
      Earth: 80,
      Fire: 110,
      Death: 90,
      Energy: 105,
      Holy: 115,
      Ice: 105,
      Healing: 100,
    },
    suggestedXpKk: 9.4,
    suggestedLootGp: 1_650_000,
    suggestedExtraCostGp: 240_000,
  },
];

export interface HuntEvaluationInput {
  presetId: string;
  huntName: string;
  vocation: VocationId;
  grossXpPerHourKk: number;
  grossLootPerHourGp: number;
  extraCostPerHourGp: number;
  huntMinutes: number;
  availableCapOz: number;
  supplyPotion: PotionItem;
  manaCostPerHourGp: number;
  runeCostPerHourGp: number;
  dpsAoe: number;
}

export interface HuntEvaluationResult {
  rotationCostPerHourGp: number;
  totalCostPerHourGp: number;
  netProfitPerHourGp: number;
  costPer1kkXpGp: number;
  sessionXpKk: number;
  sessionProfitGp: number;
  flasksPerHour: number;
  requiredCapOz: number;
  autonomyMinutes: number | null;
}

export function evaluateHuntSession(input: HuntEvaluationInput): HuntEvaluationResult {
  const rotationCostPerHourGp = Math.max(0, input.manaCostPerHourGp + input.runeCostPerHourGp);
  const totalCostPerHourGp = rotationCostPerHourGp + Math.max(0, input.extraCostPerHourGp);
  const netProfitPerHourGp = Math.max(0, input.grossLootPerHourGp) - totalCostPerHourGp;
  const safeXp = Math.max(0, input.grossXpPerHourKk);
  const hours = Math.max(1, input.huntMinutes) / 60;

  const costPer1kkXpGp = safeXp > 0 ? totalCostPerHourGp / safeXp : 0;
  const sessionXpKk = safeXp * hours;
  const sessionProfitGp = netProfitPerHourGp * hours;

  const potionPrice = Math.max(1, input.supplyPotion.priceGp);
  const potionWeight = Math.max(0.1, input.supplyPotion.weightOz);
  const flasksPerHour = input.manaCostPerHourGp / potionPrice;
  const ozPerHour = flasksPerHour * potionWeight;
  const requiredCapOz = ozPerHour * hours;
  const autonomyMinutes =
    ozPerHour > 0 ? (Math.max(1, input.availableCapOz) / ozPerHour) * 60 : null;

  return {
    rotationCostPerHourGp,
    totalCostPerHourGp,
    netProfitPerHourGp,
    costPer1kkXpGp,
    sessionXpKk,
    sessionProfitGp,
    flasksPerHour,
    requiredCapOz,
    autonomyMinutes,
  };
}
