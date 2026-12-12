'use client';

import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from './client';
import { handleFirestoreError, OperationType } from './errors';
import { DEFAULT_POTIONS, type PotionItem } from '@/lib/potions';
import {
  type CharacterCombatStats,
  DEFAULT_COMBAT_STATS,
  type ElementSensitivities,
  type ElementalWeaponType,
  type KnightWeaponMode,
  type RunePrices,
  type VocationId,
} from '@/lib/spells';
import type { ServerPresetId, ThemeId } from '@/lib/theme';
import type { LocaleId } from '@/lib/i18n/types';
import {
  DEFAULT_FREE_PLAN,
  PLAN_LIMITS,
  type PlanTier,
  type SubscriptionPlan,
} from '@/lib/plans';
import {
  characterFromCombatStats,
  type CharacterProfile,
} from '@/lib/characters';

export interface SyncedUiPrefs {
  theme: ThemeId;
  serverPreset: ServerPresetId;
  animatedCover: boolean;
  sidebarCollapsed: boolean;
  locale: LocaleId;
}

export interface WorkspacePayload {
  potions: PotionItem[];
  combatStats: CharacterCombatStats;
  uiPrefs: SyncedUiPrefs;
  activeCharacterSlot?: string;
}

export interface LocalMergeContext {
  snapshot: WorkspacePayload;
  hasLocalPotions: boolean;
  hasLocalStats: boolean;
  hasLocalPrefs: boolean;
  lastSyncedUid: string | null;
  dirtyInSession: {
    potions: boolean;
    stats: boolean;
    prefs: boolean;
  };
}

export interface SyncReconcileResult {
  merged: WorkspacePayload;
  serialized: string;
  source: 'created-from-local' | 'merged' | 'cloud-loaded';
}

export type SimulationTool = 'supplies' | 'combat' | 'hunt';

export interface SuppliesSimPayload {
  calcPotionId: string;
  calcQty: number;
  priceSource: 'npc' | 'market';
  customUnitPrice: number; // -1 when null
  capMode: 'by-cap' | 'by-target';
  capOz: number;
  huntHours: number;
  targetPoints: number;
  simPotionAId: string;
  simPotionBId: string;
}

export interface CombatSimPayload {
  rotationMode: 'rtc' | 'fixed';
  humanDelaySec: number;
  aoeTargets: number;
  monsterMitigationPct: number;
  creaturePresetId: string;
  elementSensitivities: ElementSensitivities;
  rotationIds: string[];
  runePrices: RunePrices;
  dpsAoe: number;
  totalGpPerHour: number;
}

export interface HuntSimPayload {
  presetId: string;
  huntName: string;
  vocation: VocationId;
  grossXpPerHourKk: number;
  grossLootPerHourGp: number;
  extraCostPerHourGp: number;
  huntMinutes: number;
  availableCapOz: number;
  supplyPotionId: string;
  rotationCostPerHourGp: number;
  dpsAoe: number;
  netProfitPerHourGp: number;
  costPer1kkXpGp: number;
}

export interface SavedSimulation<
  TPayload = SuppliesSimPayload | CombatSimPayload | HuntSimPayload,
> {
  simId: string; // `${tool}_${slotIndex}`
  tool: SimulationTool;
  slotIndex: number;
  title: string;
  characterSlotId: string;
  characterName: string;
  summaryMetric: string;
  payload: TPayload;
  updatedAtMs?: number;
}

const VALID_THEMES: ThemeId[] = [
  'obsidian-gold',
  'midnight-slate',
  'amoled-black',
  'clean-daylight',
];
const VALID_SERVERS: ServerPresetId[] = ['global', 'rubinot', 'custom'];
const VALID_LOCALES: LocaleId[] = ['pt-BR', 'en-US', 'es-ES'];
const VALID_VOCATIONS: VocationId[] = ['ms', 'ed', 'ek', 'rp'];
const VALID_WEAPON_MODES: KnightWeaponMode[] = [
  'physical',
  'elemental-100',
  'imbuement-50',
];
const VALID_WEAPON_ELEMENTS: ElementalWeaponType[] = [
  'Fire',
  'Ice',
  'Energy',
  'Earth',
  'Death',
];

function clampNum(val: unknown, fallback: number, min: number, max: number): number {
  const num = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Math.min(max, Math.max(min, num));
}

function sanitizeSlotRef(slot: unknown): string {
  if (typeof slot === 'string' && /^(slot_([1-9]|1[0-5])|local)$/.test(slot)) {
    return slot;
  }
  return 'slot_1';
}

function sanitizeElementSensitivities(
  sensInput: Partial<ElementSensitivities> | undefined,
): ElementSensitivities {
  const base = DEFAULT_COMBAT_STATS.elementSensitivities;
  const s = sensInput ?? {};
  return {
    Physical: clampNum(s.Physical, base.Physical, 0, 500),
    Earth: clampNum(s.Earth, base.Earth, 0, 500),
    Fire: clampNum(s.Fire, base.Fire, 0, 500),
    Death: clampNum(s.Death, base.Death, 0, 500),
    Energy: clampNum(s.Energy, base.Energy, 0, 500),
    Holy: clampNum(s.Holy, base.Holy, 0, 500),
    Ice: clampNum(s.Ice, base.Ice, 0, 500),
    Healing: clampNum(s.Healing, base.Healing, 0, 500),
  };
}

function sanitizeRunePrices(runesInput: Partial<RunePrices> | undefined): RunePrices {
  const base = DEFAULT_COMBAT_STATS.runePrices;
  const r = runesInput ?? {};
  return {
    gfb: clampNum(r.gfb, base.gfb, 0, 100_000),
    avalanche: clampNum(r.avalanche, base.avalanche, 0, 100_000),
    stoneShower: clampNum(r.stoneShower, base.stoneShower, 0, 100_000),
    sd: clampNum(r.sd, base.sd, 0, 100_000),
  };
}

function sanitizePotionItem(item: PotionItem): PotionItem {
  const validCategory =
    item.category === 'mana' || item.category === 'health' || item.category === 'spirit'
      ? item.category
      : 'mana';

  const rawVocations =
    Array.isArray(item.vocations) && item.vocations.length > 0
      ? item.vocations
          .slice(0, 10)
          .map((v) => String(v).trim().slice(0, 60))
          .filter(Boolean)
      : ['Todas as vocações'];

  const rawTags = Array.isArray(item.vocationTags)
    ? item.vocationTags
        .filter(
          (t): t is 'mage' | 'knight' | 'paladin' =>
            t === 'mage' || t === 'knight' || t === 'paladin',
        )
        .slice(0, 4)
    : [];

  const sanitized: PotionItem = {
    id: String(item.id || `potion-${Date.now()}`).slice(0, 80),
    name: String(item.name || 'Custom Potion').slice(0, 80),
    shortName: String(item.shortName || 'CP').slice(0, 16),
    category: validCategory,
    minLevel: clampNum(item.minLevel, 1, 1, 5000),
    vocations: rawVocations.length > 0 ? rawVocations : ['Todas as vocações'],
    vocationTags: rawTags.length > 0 ? rawTags : ['mage'],
    priceGp: clampNum(item.priceGp, 0, 0, 100_000_000),
    manaMin: clampNum(item.manaMin, 0, 0, 100_000),
    manaMax: clampNum(item.manaMax, 0, 0, 100_000),
    hpMin: clampNum(item.hpMin, 0, 0, 100_000),
    hpMax: clampNum(item.hpMax, 0, 0, 100_000),
    weightOz: clampNum(item.weightOz, 1, 0, 1000),
  };

  if (typeof item.notes === 'string' && item.notes.trim().length > 0) {
    sanitized.notes = item.notes.trim().slice(0, 240);
  }
  if (typeof item.isCustom === 'boolean') {
    sanitized.isCustom = item.isCustom;
  }

  return sanitized;
}

export function sanitizePotions(list: PotionItem[]): PotionItem[] {
  const source = Array.isArray(list) && list.length > 0 ? list : DEFAULT_POTIONS;
  return source.slice(0, 40).map(sanitizePotionItem);
}

export function sanitizeCombatStats(
  stats: Partial<CharacterCombatStats> | undefined,
): CharacterCombatStats {
  const base = DEFAULT_COMBAT_STATS;
  const s = stats ?? {};
  const vocation = VALID_VOCATIONS.includes(s.vocation as VocationId)
    ? (s.vocation as VocationId)
    : base.vocation;
  const knightWeaponMode = VALID_WEAPON_MODES.includes(
    s.knightWeaponMode as KnightWeaponMode,
  )
    ? (s.knightWeaponMode as KnightWeaponMode)
    : base.knightWeaponMode;
  const knightWeaponElement = VALID_WEAPON_ELEMENTS.includes(
    s.knightWeaponElement as ElementalWeaponType,
  )
    ? (s.knightWeaponElement as ElementalWeaponType)
    : base.knightWeaponElement;

  return {
    vocation,
    level: clampNum(s.level, base.level, 1, 5000),
    magicLevel: clampNum(s.magicLevel, base.magicLevel, 0, 1000),
    meleeSkill: clampNum(s.meleeSkill, base.meleeSkill, 1, 1000),
    distanceSkill: clampNum(s.distanceSkill, base.distanceSkill, 1, 1000),
    weaponAttack: clampNum(s.weaponAttack, base.weaponAttack, 1, 500),
    knightWeaponMode,
    knightWeaponElement,
    critChancePct: clampNum(s.critChancePct, base.critChancePct, 0, 100),
    critExtraDmgPct: clampNum(s.critExtraDmgPct, base.critExtraDmgPct, 0, 500),
    wheelBonusPct: clampNum(s.wheelBonusPct, base.wheelBonusPct, 0, 500),
    elementSensitivities: sanitizeElementSensitivities(s.elementSensitivities),
    monsterMitigationPct: clampNum(
      s.monsterMitigationPct,
      base.monsterMitigationPct,
      0,
      100,
    ),
    serverMultiplierPct: clampNum(
      s.serverMultiplierPct,
      base.serverMultiplierPct,
      1,
      10_000,
    ),
    aoeTargets: clampNum(s.aoeTargets, base.aoeTargets, 1, 50),
    referenceManaPotionId: String(
      s.referenceManaPotionId || base.referenceManaPotionId,
    ).slice(0, 80),
    runePrices: sanitizeRunePrices(s.runePrices),
  };
}

export function sanitizeUiPrefs(prefs: Partial<SyncedUiPrefs> | undefined): SyncedUiPrefs {
  const p = prefs ?? {};
  return {
    theme: VALID_THEMES.includes(p.theme as ThemeId)
      ? (p.theme as ThemeId)
      : 'obsidian-gold',
    serverPreset: VALID_SERVERS.includes(p.serverPreset as ServerPresetId)
      ? (p.serverPreset as ServerPresetId)
      : 'global',
    animatedCover: typeof p.animatedCover === 'boolean' ? p.animatedCover : true,
    sidebarCollapsed:
      typeof p.sidebarCollapsed === 'boolean' ? p.sidebarCollapsed : false,
    locale: VALID_LOCALES.includes(p.locale as LocaleId)
      ? (p.locale as LocaleId)
      : 'pt-BR',
  };
}

export function sanitizeWorkspacePayload(payload: WorkspacePayload): WorkspacePayload {
  return {
    potions: sanitizePotions(payload.potions),
    combatStats: sanitizeCombatStats(payload.combatStats),
    uiPrefs: sanitizeUiPrefs(payload.uiPrefs),
    activeCharacterSlot: sanitizeSlotRef(payload.activeCharacterSlot),
  };
}

export function serializeWorkspacePayload(payload: WorkspacePayload): string {
  return JSON.stringify(sanitizeWorkspacePayload(payload));
}

export function sanitizeCharacterProfile(char: CharacterProfile): CharacterProfile {
  const slotIndex = Math.round(clampNum(char.slotIndex, 1, 1, 15));
  const vocation = VALID_VOCATIONS.includes(char.vocation) ? char.vocation : 'ms';
  const serverPreset = VALID_SERVERS.includes(char.serverPreset)
    ? char.serverPreset
    : 'global';
  const knightWeaponMode = VALID_WEAPON_MODES.includes(char.knightWeaponMode)
    ? char.knightWeaponMode
    : 'physical';
  const knightWeaponElement = VALID_WEAPON_ELEMENTS.includes(char.knightWeaponElement)
    ? char.knightWeaponElement
    : 'Fire';

  return {
    slotId: `slot_${slotIndex}`,
    slotIndex,
    name: String(char.name || `Char #${slotIndex}`).trim().slice(0, 40) || `Char #${slotIndex}`,
    serverPreset,
    vocation,
    level: clampNum(char.level, 300, 1, 5000),
    magicLevel: clampNum(char.magicLevel, 95, 0, 1000),
    meleeSkill: clampNum(char.meleeSkill, 110, 1, 1000),
    distanceSkill: clampNum(char.distanceSkill, 115, 1, 1000),
    weaponAttack: clampNum(char.weaponAttack, 52, 1, 500),
    knightWeaponMode,
    knightWeaponElement,
    critChancePct: clampNum(char.critChancePct, 10, 0, 100),
    critExtraDmgPct: clampNum(char.critExtraDmgPct, 50, 0, 500),
    wheelBonusPct: clampNum(char.wheelBonusPct, 0, 0, 500),
    serverMultiplierPct: clampNum(char.serverMultiplierPct, 100, 1, 10_000),
    referenceManaPotionId: String(
      char.referenceManaPotionId || 'great-mana-potion',
    ).slice(0, 80),
  };
}

function sanitizeSuppliesPayload(p: SuppliesSimPayload): SuppliesSimPayload {
  return {
    calcPotionId: String(p.calcPotionId || 'great-mana-potion').slice(0, 80),
    calcQty: clampNum(p.calcQty, 600, 0, 1_000_000),
    priceSource: p.priceSource === 'market' ? 'market' : 'npc',
    customUnitPrice: clampNum(p.customUnitPrice, -1, -1, 100_000_000),
    capMode: p.capMode === 'by-target' ? 'by-target' : 'by-cap',
    capOz: clampNum(p.capOz, 3200, 1, 1_000_000),
    huntHours: clampNum(p.huntHours, 2, 0.1, 100),
    targetPoints: clampNum(p.targetPoints, 100_000, 0, 100_000_000),
    simPotionAId: String(p.simPotionAId || 'great-mana-potion').slice(0, 80),
    simPotionBId: String(p.simPotionBId || 'ultimate-mana-potion').slice(0, 80),
  };
}

function sanitizeCombatSimPayload(p: CombatSimPayload): CombatSimPayload {
  return {
    rotationMode: p.rotationMode === 'fixed' ? 'fixed' : 'rtc',
    humanDelaySec: clampNum(p.humanDelaySec, 0, 0, 5),
    aoeTargets: clampNum(p.aoeTargets, 8, 1, 50),
    monsterMitigationPct: clampNum(p.monsterMitigationPct, 12, 0, 100),
    creaturePresetId: String(p.creaturePresetId || '').slice(0, 60),
    elementSensitivities: sanitizeElementSensitivities(p.elementSensitivities),
    rotationIds: Array.isArray(p.rotationIds)
      ? p.rotationIds.slice(0, 10).map((id) => String(id).slice(0, 80))
      : [],
    runePrices: sanitizeRunePrices(p.runePrices),
    dpsAoe: clampNum(p.dpsAoe, 0, 0, 100_000_000),
    totalGpPerHour: clampNum(p.totalGpPerHour, 0, 0, 1_000_000_000),
  };
}

function sanitizeHuntSimPayload(p: HuntSimPayload): HuntSimPayload {
  const voc = VALID_VOCATIONS.includes(p.vocation) ? p.vocation : 'ms';
  return {
    presetId: String(p.presetId || '').slice(0, 60),
    huntName: String(p.huntName || 'Custom Hunt').trim().slice(0, 60) || 'Custom Hunt',
    vocation: voc,
    grossXpPerHourKk: clampNum(p.grossXpPerHourKk, 5, 0, 500),
    grossLootPerHourGp: clampNum(p.grossLootPerHourGp, 900_000, 0, 1_000_000_000),
    extraCostPerHourGp: clampNum(p.extraCostPerHourGp, 100_000, 0, 1_000_000_000),
    huntMinutes: clampNum(p.huntMinutes, 120, 1, 1440),
    availableCapOz: clampNum(p.availableCapOz, 3000, 1, 1_000_000),
    supplyPotionId: String(p.supplyPotionId || 'great-mana-potion').slice(0, 80),
    rotationCostPerHourGp: clampNum(p.rotationCostPerHourGp, 0, 0, 1_000_000_000),
    dpsAoe: clampNum(p.dpsAoe, 0, 0, 100_000_000),
    netProfitPerHourGp: clampNum(p.netProfitPerHourGp, 0, -1_000_000_000, 1_000_000_000),
    costPer1kkXpGp: clampNum(p.costPer1kkXpGp, 0, 0, 1_000_000_000),
  };
}

export function sanitizeSavedSimulation(sim: SavedSimulation): SavedSimulation {
  const tool: SimulationTool =
    sim.tool === 'supplies' || sim.tool === 'combat' || sim.tool === 'hunt'
      ? sim.tool
      : 'hunt';
  const slotIndex = Math.round(clampNum(sim.slotIndex, 1, 1, 100));
  const payload =
    tool === 'supplies'
      ? sanitizeSuppliesPayload(sim.payload as SuppliesSimPayload)
      : tool === 'combat'
        ? sanitizeCombatSimPayload(sim.payload as CombatSimPayload)
        : sanitizeHuntSimPayload(sim.payload as HuntSimPayload);

  return {
    simId: `${tool}_${slotIndex}`,
    tool,
    slotIndex,
    title: String(sim.title || `Sim #${slotIndex}`).trim().slice(0, 60) || `Sim #${slotIndex}`,
    characterSlotId: sanitizeSlotRef(sim.characterSlotId),
    characterName: String(sim.characterName || '').trim().slice(0, 40),
    summaryMetric: String(sim.summaryMetric || '').trim().slice(0, 80),
    payload,
    updatedAtMs: sim.updatedAtMs,
  };
}

function arePotionsEqual(a: PotionItem, b: PotionItem): boolean {
  return (
    a.id === b.id &&
    a.priceGp === b.priceGp &&
    a.manaMin === b.manaMin &&
    a.manaMax === b.manaMax &&
    a.hpMin === b.hpMin &&
    a.hpMax === b.hpMax
  );
}

function mergePotions(
  remote: PotionItem[],
  local: PotionItem[],
  preferLocalEdits: boolean,
): PotionItem[] {
  const defaultsById = new Map(DEFAULT_POTIONS.map((p) => [p.id, sanitizePotionItem(p)]));
  const localById = new Map(local.map((p) => [p.id, p]));
  const remoteIds = new Set(remote.map((p) => p.id));

  const merged: PotionItem[] = remote.map((remoteItem) => {
    const localItem = localById.get(remoteItem.id);
    if (!localItem) return remoteItem;
    const def = defaultsById.get(remoteItem.id);

    if (preferLocalEdits) {
      if (def) {
        const localDiffersFromDefault = !arePotionsEqual(localItem, def);
        const remoteEqualsDefault = arePotionsEqual(remoteItem, def);
        if (localDiffersFromDefault && (remoteEqualsDefault || !arePotionsEqual(localItem, remoteItem))) {
          return localItem;
        }
      } else if (!arePotionsEqual(localItem, remoteItem)) {
        return localItem;
      }
    }
    return remoteItem;
  });

  for (const localItem of local) {
    if (!remoteIds.has(localItem.id) && localItem.isCustom) {
      merged.push(localItem);
    }
  }

  return merged.slice(0, 40);
}

function mergeCombatStats(
  remote: CharacterCombatStats,
  local: CharacterCombatStats,
  preferLocalEdits: boolean,
): CharacterCombatStats {
  if (!preferLocalEdits) return remote;
  const def = DEFAULT_COMBAT_STATS;

  const pick = <K extends keyof CharacterCombatStats>(key: K): CharacterCombatStats[K] => {
    const localVal = local[key];
    const defVal = def[key];
    if (localVal !== defVal) return localVal;
    return remote[key];
  };

  const elementSensitivities: ElementSensitivities = {
    Physical:
      local.elementSensitivities.Physical !== def.elementSensitivities.Physical
        ? local.elementSensitivities.Physical
        : remote.elementSensitivities.Physical,
    Earth:
      local.elementSensitivities.Earth !== def.elementSensitivities.Earth
        ? local.elementSensitivities.Earth
        : remote.elementSensitivities.Earth,
    Fire:
      local.elementSensitivities.Fire !== def.elementSensitivities.Fire
        ? local.elementSensitivities.Fire
        : remote.elementSensitivities.Fire,
    Death:
      local.elementSensitivities.Death !== def.elementSensitivities.Death
        ? local.elementSensitivities.Death
        : remote.elementSensitivities.Death,
    Energy:
      local.elementSensitivities.Energy !== def.elementSensitivities.Energy
        ? local.elementSensitivities.Energy
        : remote.elementSensitivities.Energy,
    Holy:
      local.elementSensitivities.Holy !== def.elementSensitivities.Holy
        ? local.elementSensitivities.Holy
        : remote.elementSensitivities.Holy,
    Ice:
      local.elementSensitivities.Ice !== def.elementSensitivities.Ice
        ? local.elementSensitivities.Ice
        : remote.elementSensitivities.Ice,
    Healing:
      local.elementSensitivities.Healing !== def.elementSensitivities.Healing
        ? local.elementSensitivities.Healing
        : remote.elementSensitivities.Healing,
  };

  const runePrices: RunePrices = {
    gfb:
      local.runePrices.gfb !== def.runePrices.gfb
        ? local.runePrices.gfb
        : remote.runePrices.gfb,
    avalanche:
      local.runePrices.avalanche !== def.runePrices.avalanche
        ? local.runePrices.avalanche
        : remote.runePrices.avalanche,
    stoneShower:
      local.runePrices.stoneShower !== def.runePrices.stoneShower
        ? local.runePrices.stoneShower
        : remote.runePrices.stoneShower,
    sd:
      local.runePrices.sd !== def.runePrices.sd
        ? local.runePrices.sd
        : remote.runePrices.sd,
  };

  return sanitizeCombatStats({
    vocation: pick('vocation'),
    level: pick('level'),
    magicLevel: pick('magicLevel'),
    meleeSkill: pick('meleeSkill'),
    distanceSkill: pick('distanceSkill'),
    weaponAttack: pick('weaponAttack'),
    knightWeaponMode: pick('knightWeaponMode'),
    knightWeaponElement: pick('knightWeaponElement'),
    critChancePct: pick('critChancePct'),
    critExtraDmgPct: pick('critExtraDmgPct'),
    wheelBonusPct: pick('wheelBonusPct'),
    elementSensitivities,
    monsterMitigationPct: pick('monsterMitigationPct'),
    serverMultiplierPct: pick('serverMultiplierPct'),
    aoeTargets: pick('aoeTargets'),
    referenceManaPotionId: pick('referenceManaPotionId'),
    runePrices,
  });
}

function mergeUiPrefs(
  remote: SyncedUiPrefs,
  local: SyncedUiPrefs,
  preferLocalEdits: boolean,
): SyncedUiPrefs {
  if (!preferLocalEdits) return remote;
  return sanitizeUiPrefs({
    theme: local.theme !== 'obsidian-gold' ? local.theme : remote.theme,
    serverPreset: local.serverPreset !== 'global' ? local.serverPreset : remote.serverPreset,
    animatedCover: local.animatedCover !== true ? local.animatedCover : remote.animatedCover,
    sidebarCollapsed:
      local.sidebarCollapsed !== false ? local.sidebarCollapsed : remote.sidebarCollapsed,
    locale: local.locale !== 'pt-BR' ? local.locale : remote.locale,
  });
}

export async function ensureUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  const profileRef = doc(db, 'users', user.uid);
  const displayName = (user.displayName ?? '').trim().slice(0, 120);
  const email = (user.email ?? '').trim().slice(0, 254);
  const photoURL = (user.photoURL ?? '').trim().slice(0, 500);

  let existingSnap;
  try {
    existingSnap = await getDoc(profileRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (!existingSnap.exists()) {
    try {
      await setDoc(profileRef, {
        uid: user.uid,
        displayName,
        email,
        photoURL,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
    return;
  }

  const prev = existingSnap.data();
  if (
    prev.displayName !== displayName ||
    prev.email !== email ||
    prev.photoURL !== photoURL
  ) {
    try {
      await updateDoc(profileRef, {
        displayName,
        email,
        photoURL,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }
}

export async function fetchUserPlan(uid: string): Promise<SubscriptionPlan> {
  const path = `users/${uid}/subscription/plan`;
  const planRef = doc(db, 'users', uid, 'subscription', 'plan');
  try {
    const snap = await getDoc(planRef);
    if (!snap.exists()) {
      return DEFAULT_FREE_PLAN;
    }
    const raw = snap.data();
    const tier: PlanTier =
      raw.tier === 'pro' || raw.tier === 'elite' ? raw.tier : 'free';
    return PLAN_LIMITS[tier];
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function loadUserCharacters(uid: string): Promise<CharacterProfile[]> {
  const path = `users/${uid}/characters`;
  try {
    const q = query(
      collection(db, 'users', uid, 'characters'),
      where('ownerId', '==', uid),
      limit(20),
    );
    const snap = await getDocs(q);
    const list: CharacterProfile[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      list.push(
        sanitizeCharacterProfile({
          slotId: docSnap.id,
          slotIndex: Number(d.slotIndex ?? 1),
          name: String(d.name ?? 'Main'),
          serverPreset: d.serverPreset as ServerPresetId,
          vocation: d.vocation as VocationId,
          level: Number(d.level ?? 300),
          magicLevel: Number(d.magicLevel ?? 95),
          meleeSkill: Number(d.meleeSkill ?? 110),
          distanceSkill: Number(d.distanceSkill ?? 115),
          weaponAttack: Number(d.weaponAttack ?? 52),
          knightWeaponMode: d.knightWeaponMode as KnightWeaponMode,
          knightWeaponElement: d.knightWeaponElement as ElementalWeaponType,
          critChancePct: Number(d.critChancePct ?? 10),
          critExtraDmgPct: Number(d.critExtraDmgPct ?? 50),
          wheelBonusPct: Number(d.wheelBonusPct ?? 0),
          serverMultiplierPct: Number(d.serverMultiplierPct ?? 100),
          referenceManaPotionId: String(d.referenceManaPotionId ?? 'great-mana-potion'),
        }),
      );
    });
    return list.sort((a, b) => a.slotIndex - b.slotIndex);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCharacterSlot(
  uid: string,
  profile: CharacterProfile,
  isCreate: boolean,
): Promise<CharacterProfile> {
  const clean = sanitizeCharacterProfile(profile);
  const path = `users/${uid}/characters/${clean.slotId}`;
  const ref = doc(db, 'users', uid, 'characters', clean.slotId);

  const fields = {
    name: clean.name,
    serverPreset: clean.serverPreset,
    vocation: clean.vocation,
    level: clean.level,
    magicLevel: clean.magicLevel,
    meleeSkill: clean.meleeSkill,
    distanceSkill: clean.distanceSkill,
    weaponAttack: clean.weaponAttack,
    knightWeaponMode: clean.knightWeaponMode,
    knightWeaponElement: clean.knightWeaponElement,
    critChancePct: clean.critChancePct,
    critExtraDmgPct: clean.critExtraDmgPct,
    wheelBonusPct: clean.wheelBonusPct,
    serverMultiplierPct: clean.serverMultiplierPct,
    referenceManaPotionId: clean.referenceManaPotionId,
  };

  if (isCreate) {
    try {
      await setDoc(ref, {
        ownerId: uid,
        slotIndex: clean.slotIndex,
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
    return clean;
  }

  try {
    await updateDoc(ref, {
      ...fields,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
  return clean;
}

export async function deleteCharacterSlot(
  uid: string,
  slotId: string,
): Promise<void> {
  const path = `users/${uid}/characters/${slotId}`;
  const ref = doc(db, 'users', uid, 'characters', slotId);
  try {
    await deleteDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadUserSimulations(uid: string): Promise<SavedSimulation[]> {
  const path = `users/${uid}/simulations`;
  try {
    const q = query(
      collection(db, 'users', uid, 'simulations'),
      where('ownerId', '==', uid),
      limit(120),
    );
    const snap = await getDocs(q);
    const list: SavedSimulation[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      const updatedTs = d.updatedAt as { toMillis?: () => number } | undefined;
      list.push(
        sanitizeSavedSimulation({
          simId: docSnap.id,
          tool: d.tool as SimulationTool,
          slotIndex: Number(d.slotIndex ?? 1),
          title: String(d.title ?? 'Sim'),
          characterSlotId: String(d.characterSlotId ?? 'slot_1'),
          characterName: String(d.characterName ?? ''),
          summaryMetric: String(d.summaryMetric ?? ''),
          payload: d.payload as SuppliesSimPayload | CombatSimPayload | HuntSimPayload,
          updatedAtMs:
            updatedTs && typeof updatedTs.toMillis === 'function'
              ? updatedTs.toMillis()
              : undefined,
        }),
      );
    });
    return list.sort((a, b) => a.slotIndex - b.slotIndex);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveSimulationSlot(
  uid: string,
  sim: SavedSimulation,
  isCreate: boolean,
): Promise<SavedSimulation> {
  const clean = sanitizeSavedSimulation(sim);
  const path = `users/${uid}/simulations/${clean.simId}`;
  const ref = doc(db, 'users', uid, 'simulations', clean.simId);

  const mutableFields = {
    title: clean.title,
    characterSlotId: clean.characterSlotId,
    characterName: clean.characterName,
    summaryMetric: clean.summaryMetric,
    payload: clean.payload,
  };

  if (isCreate) {
    try {
      await setDoc(ref, {
        ownerId: uid,
        tool: clean.tool,
        slotIndex: clean.slotIndex,
        ...mutableFields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
    return { ...clean, updatedAtMs: Date.now() };
  }

  try {
    await updateDoc(ref, {
      ...mutableFields,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
  return { ...clean, updatedAtMs: Date.now() };
}

export async function deleteSimulationSlot(
  uid: string,
  simId: string,
): Promise<void> {
  const path = `users/${uid}/simulations/${simId}`;
  const ref = doc(db, 'users', uid, 'simulations', simId);
  try {
    await deleteDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function ensureStarterCharacterOnLogin(
  uid: string,
  existingChars: CharacterProfile[],
  combatStats: CharacterCombatStats,
  serverPreset: ServerPresetId,
): Promise<CharacterProfile[]> {
  if (existingChars.length > 0) return existingChars;
  const starter = characterFromCombatStats(combatStats, serverPreset, 1);
  const saved = await saveCharacterSlot(uid, starter, true);
  return [saved];
}

export async function syncWorkspaceOnLogin(
  user: User,
  ctx: LocalMergeContext,
): Promise<SyncReconcileResult> {
  await ensureUserProfile(user);

  const statePath = `users/${user.uid}/workspace/state`;
  const stateRef = doc(db, 'users', user.uid, 'workspace', 'state');
  const cleanLocal = sanitizeWorkspacePayload(ctx.snapshot);

  let snap;
  try {
    snap = await getDoc(stateRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, statePath);
  }

  if (!snap.exists()) {
    try {
      await setDoc(stateRef, {
        ownerId: user.uid,
        potions: cleanLocal.potions,
        combatStats: cleanLocal.combatStats,
        uiPrefs: cleanLocal.uiPrefs,
        activeCharacterSlot: cleanLocal.activeCharacterSlot ?? 'slot_1',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, statePath);
    }
    return {
      merged: cleanLocal,
      serialized: JSON.stringify(cleanLocal),
      source: 'created-from-local',
    };
  }

  const rawRemote = snap.data();
  const cleanRemote = sanitizeWorkspacePayload({
    potions: rawRemote.potions as PotionItem[],
    combatStats: rawRemote.combatStats as CharacterCombatStats,
    uiPrefs: rawRemote.uiPrefs as SyncedUiPrefs,
    activeCharacterSlot: (rawRemote.activeCharacterSlot as string | undefined) ?? 'slot_1',
  });

  const isDifferentAccountOrOffline = ctx.lastSyncedUid !== user.uid;
  const preferLocalPotions =
    ctx.dirtyInSession.potions ||
    (ctx.hasLocalPotions && isDifferentAccountOrOffline);
  const preferLocalStats =
    ctx.dirtyInSession.stats ||
    (ctx.hasLocalStats && isDifferentAccountOrOffline);
  const preferLocalPrefs =
    ctx.dirtyInSession.prefs ||
    (ctx.hasLocalPrefs && isDifferentAccountOrOffline);

  const merged = sanitizeWorkspacePayload({
    potions: mergePotions(cleanRemote.potions, cleanLocal.potions, preferLocalPotions),
    combatStats: mergeCombatStats(
      cleanRemote.combatStats,
      cleanLocal.combatStats,
      preferLocalStats,
    ),
    uiPrefs: mergeUiPrefs(cleanRemote.uiPrefs, cleanLocal.uiPrefs, preferLocalPrefs),
    activeCharacterSlot: cleanRemote.activeCharacterSlot ?? cleanLocal.activeCharacterSlot ?? 'slot_1',
  });

  const serializedMerged = JSON.stringify(merged);
  const serializedRemote = JSON.stringify(cleanRemote);

  if (serializedMerged !== serializedRemote) {
    try {
      await updateDoc(stateRef, {
        potions: merged.potions,
        combatStats: merged.combatStats,
        uiPrefs: merged.uiPrefs,
        activeCharacterSlot: merged.activeCharacterSlot ?? 'slot_1',
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, statePath);
    }
    return {
      merged,
      serialized: serializedMerged,
      source: 'merged',
    };
  }

  return {
    merged: cleanRemote,
    serialized: serializedRemote,
    source: 'cloud-loaded',
  };
}

export async function saveWorkspaceToCloud(
  uid: string,
  payload: WorkspacePayload,
): Promise<string> {
  const statePath = `users/${uid}/workspace/state`;
  const stateRef = doc(db, 'users', uid, 'workspace', 'state');
  const clean = sanitizeWorkspacePayload(payload);

  try {
    await updateDoc(stateRef, {
      potions: clean.potions,
      combatStats: clean.combatStats,
      uiPrefs: clean.uiPrefs,
      activeCharacterSlot: clean.activeCharacterSlot ?? 'slot_1',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, statePath);
  }

  return JSON.stringify(clean);
}

export function subscribeWorkspaceSnapshot(
  uid: string,
  onRemoteUpdate: (payload: WorkspacePayload, serialized: string) => void,
): () => void {
  const statePath = `users/${uid}/workspace/state`;
  const stateRef = doc(db, 'users', uid, 'workspace', 'state');

  return onSnapshot(
    stateRef,
    (snap) => {
      if (!snap.exists() || snap.metadata.hasPendingWrites) return;
      const raw = snap.data();
      const clean = sanitizeWorkspacePayload({
        potions: raw.potions as PotionItem[],
        combatStats: raw.combatStats as CharacterCombatStats,
        uiPrefs: raw.uiPrefs as SyncedUiPrefs,
        activeCharacterSlot: (raw.activeCharacterSlot as string | undefined) ?? 'slot_1',
      });
      onRemoteUpdate(clean, JSON.stringify(clean));
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, statePath);
    },
  );
}
