'use client';

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import Image from 'next/image';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Eraser,
  Eye,
  Flame,
  Hammer,
  Lock,
  Package,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  SkipForward,
  Skull,
  Sparkles,
  Swords,
  Trash2,
  X,
} from 'lucide-react';
import { CharacterBar } from '@/components/CharacterBar';
import { EquipmentSpriteImage } from '@/components/EquipmentSpriteImage';
import { NextUpgradeAdvisor } from '@/components/NextUpgradeAdvisor';
import { UpgradeComparisonModal } from '@/components/UpgradeComparisonModal';
import type { CharacterProfile } from '@/lib/characters';
import type { CreatureBestiaryInfo } from '@/lib/creatures';
import {
  CREATURE_DEFENSE_PRESETS,
  type CharacterEquipmentLoadout,
  EQUIPMENT_CATALOG_BY_SLOT,
  EQUIPMENT_ELEMENTS,
  EQUIPMENT_LOADOUTS_STORAGE_EVENT,
  EQUIPMENT_LOADOUTS_STORAGE_KEY,
  EQUIPMENT_SLOT_DEFINITIONS,
  type EquipmentElement,
  type EquipmentItem,
  type EquipmentSlotId,
  type EquippedImbuement,
  FORGE_TIER_CHANCE_PCT,
  type ImbuementTier,
  type ImbuementTypeId,
  type SurvivalRiskLevel,
  buildAppliedEquipmentBonuses,
  computeCharacterBaseCapOz,
  computeConsumableSlotHourlyCost,
  computeEquipmentAggregateStats,
  createEmptyEquipmentLoadout,
  equipItemOnLoadout,
  estimateCreatureIncomingDamage,
  getAmmoCompatibilityStatus,
  getEquipmentItem,
  getEquipmentLoadoutForSlot,
  getImbuementsForSlot,
  getMaxForgeTierForClass,
  getShieldSlotCompatibility,
  parseEquipmentLoadoutsMap,
  reconcileEquipmentBonusesOnCombatStats,
  shouldShowSpritePendingBadge,
} from '@/lib/equipment';
import { useUserSettings } from '@/hooks/useUserSettings';
import { formatGoldByPreference } from '@/lib/userSettings';
import {
  DEFAULT_RECOMMENDER_PREFS,
  RECOMMENDER_PREFS_STORAGE_EVENT,
  RECOMMENDER_PREFS_STORAGE_KEY,
  type RecommenderPreferences,
  type SlotUpgradeCandidate,
  inferKnightWeaponClass,
  inferPaladinWeaponClass,
  recommendNextEquipmentUpgrade,
  sanitizeRecommenderPrefsMap,
} from '@/lib/equipment-recommender';
import { useI18n } from '@/lib/i18n/context';
import type { SubscriptionPlan } from '@/lib/plans';
import { formatNumber } from '@/lib/potions';
import {
  type CharacterCombatStats,
  type SpellElement,
  VOCATION_META,
} from '@/lib/spells';

interface EquipmentBuilderProps {
  combatStats: CharacterCombatStats;
  onChangeCombatStats: (next: CharacterCombatStats) => void;
  onNavigateToSpells: () => void;
  isSignedIn: boolean;
  plan: SubscriptionPlan;
  characters: CharacterProfile[];
  activeCharacterSlot: string;
  currentCharacterPreview: CharacterProfile;
  onSelectCharacter: (slotId: string) => void;
  onRequestNewCharacter: () => void;
  onRequestEditCharacter: (char: CharacterProfile) => void;
  onRequestDeleteCharacter: (slotId: string) => void;
  onOpenPlans: () => void;
}

type ItemSortMode = 'armor-desc' | 'atk-desc' | 'ml-desc' | 'level-asc' | 'name-asc';

function getDefaultSortForSlot(slot: EquipmentSlotId): ItemSortMode {
  if (slot === 'weapon' || slot === 'ammo') return 'atk-desc';
  return 'armor-desc';
}

function getItemOffensivePower(item: EquipmentItem): number {
  return (item.attackPhysical ?? 0) + (item.attackElement ?? 0) + (item.atkMod ?? 0);
}

const INCOMING_ELEMENTS: Array<Exclude<SpellElement, 'Physical'>> = [
  'Fire',
  'Ice',
  'Energy',
  'Earth',
  'Death',
  'Holy',
];

const PAPERDOLL_SLOT_RECTS: Record<
  EquipmentSlotId,
  { left: string; top: string; width: string; height: string }
> = {
  amulet: { left: '3.59%', top: '12.11%', width: '26.97%', height: '20.70%' },
  weapon: { left: '3.59%', top: '36.93%', width: '26.97%', height: '20.70%' },
  ring: { left: '3.59%', top: '61.58%', width: '26.97%', height: '20.79%' },
  helmet: { left: '36.34%', top: '2.63%', width: '27.08%', height: '20.61%' },
  armor: { left: '36.34%', top: '27.28%', width: '27.08%', height: '20.79%' },
  legs: { left: '36.34%', top: '52.19%', width: '27.08%', height: '20.61%' },
  boots: { left: '36.34%', top: '76.93%', width: '27.08%', height: '20.53%' },
  backpack: { left: '69.33%', top: '12.11%', width: '27.08%', height: '20.70%' },
  shield: { left: '69.33%', top: '36.93%', width: '27.08%', height: '20.70%' },
  ammo: { left: '69.33%', top: '61.58%', width: '27.08%', height: '20.79%' },
};

function subscribeEquipmentStorage(onStoreChange: () => void) {
  window.addEventListener('storage', onStoreChange);
  window.addEventListener(EQUIPMENT_LOADOUTS_STORAGE_EVENT, onStoreChange);
  return () => {
    window.removeEventListener('storage', onStoreChange);
    window.removeEventListener(EQUIPMENT_LOADOUTS_STORAGE_EVENT, onStoreChange);
  };
}

function getEquipmentStorageSnapshot(): string | null {
  try {
    return window.localStorage.getItem(EQUIPMENT_LOADOUTS_STORAGE_KEY);
  } catch {
    return null;
  }
}

function getServerEquipmentSnapshot(): string | null {
  return null;
}

function subscribeRecommenderPrefsStorage(onStoreChange: () => void) {
  window.addEventListener('storage', onStoreChange);
  window.addEventListener(RECOMMENDER_PREFS_STORAGE_EVENT, onStoreChange);
  return () => {
    window.removeEventListener('storage', onStoreChange);
    window.removeEventListener(RECOMMENDER_PREFS_STORAGE_EVENT, onStoreChange);
  };
}

function getRecommenderPrefsSnapshot(): string | null {
  try {
    return window.localStorage.getItem(RECOMMENDER_PREFS_STORAGE_KEY);
  } catch {
    return null;
  }
}

function persistRecommenderPrefs(
  map: Record<string, RecommenderPreferences>,
  slotKey: string,
  nextPrefs: RecommenderPreferences,
) {
  try {
    const nextMap: Record<string, RecommenderPreferences> = {
      ...map,
      [slotKey]: nextPrefs,
    };
    window.localStorage.setItem(
      RECOMMENDER_PREFS_STORAGE_KEY,
      JSON.stringify(nextMap),
    );
    window.dispatchEvent(new Event(RECOMMENDER_PREFS_STORAGE_EVENT));
  } catch {
    // Ignore localStorage quota errors
  }
}

function persistCharacterEquipmentLoadout(
  map: Record<string, CharacterEquipmentLoadout>,
  slotKey: string,
  nextLoadout: CharacterEquipmentLoadout,
) {
  try {
    const nextMap: Record<string, CharacterEquipmentLoadout> = {
      ...map,
      [slotKey]: {
        ...nextLoadout,
        updatedAtMs: Date.now(),
      },
    };
    window.localStorage.setItem(
      EQUIPMENT_LOADOUTS_STORAGE_KEY,
      JSON.stringify(nextMap),
    );
    window.dispatchEvent(new Event(EQUIPMENT_LOADOUTS_STORAGE_EVENT));
  } catch {
    // Ignore localStorage quota errors
  }
}

export function EquipmentBuilder({
  combatStats,
  onChangeCombatStats,
  onNavigateToSpells,
  isSignedIn,
  plan,
  characters,
  activeCharacterSlot,
  currentCharacterPreview,
  onSelectCharacter,
  onRequestNewCharacter,
  onRequestEditCharacter,
  onRequestDeleteCharacter,
  onOpenPlans,
}: EquipmentBuilderProps) {
  const { locale, dict, formatMsg } = useI18n();
  const { settings: userSettings } = useUserSettings();
  const eq = dict.equipment;

  const rawLoadoutsJson = useSyncExternalStore(
    subscribeEquipmentStorage,
    getEquipmentStorageSnapshot,
    getServerEquipmentSnapshot,
  );

  const loadoutsMap = useMemo(
    () => parseEquipmentLoadoutsMap(rawLoadoutsJson),
    [rawLoadoutsJson],
  );

  const storageSlotKey = isSignedIn ? activeCharacterSlot : 'local';
  const loadout = useMemo(
    () => getEquipmentLoadoutForSlot(loadoutsMap, storageSlotKey),
    [loadoutsMap, storageSlotKey],
  );

  const updateLoadout = (
    updater: (prev: CharacterEquipmentLoadout) => CharacterEquipmentLoadout,
    options?: { syncWithCombat?: boolean },
  ) => {
    const nextLoadout = updater(loadout);
    if (options?.syncWithCombat && userSettings.autoSyncEquipmentBonuses) {
      const nextAgg = computeEquipmentAggregateStats(nextLoadout);
      const { nextCombatStats, appliedBonuses } =
        reconcileEquipmentBonusesOnCombatStats(
          combatStats,
          nextAgg,
          nextLoadout.appliedBonuses,
        );
      onChangeCombatStats(nextCombatStats);
      persistCharacterEquipmentLoadout(loadoutsMap, storageSlotKey, {
        ...nextLoadout,
        appliedBonuses,
      });
      return;
    }
    persistCharacterEquipmentLoadout(loadoutsMap, storageSlotKey, nextLoadout);
  };

  const rawRecommenderPrefsJson = useSyncExternalStore(
    subscribeRecommenderPrefsStorage,
    getRecommenderPrefsSnapshot,
    getServerEquipmentSnapshot,
  );

  const recommenderPrefsMap = useMemo(
    () => sanitizeRecommenderPrefsMap(rawRecommenderPrefsJson),
    [rawRecommenderPrefsJson],
  );

  const savedSlotPrefs = recommenderPrefsMap[storageSlotKey];
  const recommenderPrefs: RecommenderPreferences = useMemo(
    () =>
      savedSlotPrefs ?? {
        ...DEFAULT_RECOMMENDER_PREFS,
        focus: userSettings.defaultRecommenderFocus,
        playstyle: userSettings.defaultRecommenderPlaystyle,
        knightWeaponClass:
          inferKnightWeaponClass(loadout) ?? userSettings.defaultKnightWeaponClass,
        paladinWeaponClass:
          inferPaladinWeaponClass(loadout) ?? userSettings.defaultPaladinWeaponClass,
      },
    [
      savedSlotPrefs,
      userSettings.defaultRecommenderFocus,
      userSettings.defaultRecommenderPlaystyle,
      userSettings.defaultKnightWeaponClass,
      userSettings.defaultPaladinWeaponClass,
      loadout,
    ],
  );

  const updateRecommenderPrefs = (
    updater: (prev: RecommenderPreferences) => RecommenderPreferences,
  ) => {
    persistRecommenderPrefs(
      recommenderPrefsMap,
      storageSlotKey,
      updater(recommenderPrefs),
    );
  };

  const [selectedSlot, setSelectedSlot] = useState<EquipmentSlotId>('helmet');
  const [pickerSlot, setPickerSlot] = useState<EquipmentSlotId | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [onlyMyVocation, setOnlyMyVocation] = useState(true);
  const [onlyWithinLevel, setOnlyWithinLevel] = useState(false);
  const [sortMode, setSortMode] = useState<ItemSortMode>('armor-desc');

  const [extraElemKey, setExtraElemKey] = useState<EquipmentElement>('Fire');
  const [combatSyncToast, setCombatSyncToast] = useState(false);
  const [inspectionCompareTarget, setInspectionCompareTarget] = useState<{
    slot: EquipmentSlotId;
    currentItem: EquipmentItem;
    candidate: SlotUpgradeCandidate;
  } | null>(null);

  const [selectedPresetId, setSelectedPresetId] = useState<string>(
    CREATURE_DEFENSE_PRESETS[0].id,
  );
  const [creatureName, setCreatureName] = useState<string>(
    CREATURE_DEFENSE_PRESETS[0].name,
  );
  const [creatureMaxDmg, setCreatureMaxDmg] = useState<number>(
    CREATURE_DEFENSE_PRESETS[0].maxDmg,
  );
  const [physicalSharePct, setPhysicalSharePct] = useState<number>(
    CREATURE_DEFENSE_PRESETS[0].physicalSharePct,
  );
  const [incomingElement, setIncomingElement] = useState<
    Exclude<SpellElement, 'Physical'>
  >(CREATURE_DEFENSE_PRESETS[0].incomingElement);
  const [boxCount, setBoxCount] = useState<number>(8);

  const [bestiaryQuery, setBestiaryQuery] = useState('');
  const [bestiaryLoading, setBestiaryLoading] = useState(false);
  const [bestiaryError, setBestiaryError] = useState<string | null>(null);
  const [matchedBestiary, setMatchedBestiary] =
    useState<CreatureBestiaryInfo | null>(null);

  useEffect(() => {
    if (!pickerSlot) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPickerSlot(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pickerSlot]);

  const aggregate = useMemo(
    () => computeEquipmentAggregateStats(loadout),
    [loadout],
  );

  const baseCapOz = useMemo(
    () => computeCharacterBaseCapOz(combatStats.level, combatStats.vocation),
    [combatStats.level, combatStats.vocation],
  );
  const boostedCapOz = useMemo(
    () => Math.round(baseCapOz * (1 + aggregate.capBoostPct / 100)),
    [baseCapOz, aggregate.capBoostPct],
  );
  const remainingCapOz = useMemo(
    () => Math.max(0, Math.round(boostedCapOz - aggregate.totalWeightOz)),
    [boostedCapOz, aggregate.totalWeightOz],
  );

  const armorMitigation = useMemo(() => {
    const safe = Math.max(0, Math.round(aggregate.totalArmor));
    if (safe <= 0) return { min: 0, max: 0, avg: 0 };
    const min = Math.floor(safe * 0.475);
    const max = Math.max(min, Math.floor(safe * 0.95) - 1);
    return { min, max, avg: Number(((min + max) / 2).toFixed(1)) };
  }, [aggregate.totalArmor]);

  const incomingEstimate = useMemo(
    () =>
      estimateCreatureIncomingDamage(aggregate, loadout.baseline, {
        creatureName,
        creatureMaxDmg,
        physicalSharePct,
        incomingElement,
        boxCount,
        characterLevel: combatStats.level,
        vocation: combatStats.vocation,
      }),
    [
      aggregate,
      loadout.baseline,
      creatureName,
      creatureMaxDmg,
      physicalSharePct,
      incomingElement,
      boxCount,
      combatStats.level,
      combatStats.vocation,
    ],
  );

  const shieldCompat = useMemo(
    () => getShieldSlotCompatibility(loadout),
    [loadout],
  );
  const ammoCompat = useMemo(
    () => getAmmoCompatibilityStatus(loadout),
    [loadout],
  );

  const recommendationResult = useMemo(
    () =>
      recommendNextEquipmentUpgrade({
        loadout,
        vocation: combatStats.vocation,
        level: combatStats.level,
        focus: recommenderPrefs.focus,
        playstyle: recommenderPrefs.playstyle,
        knightWeaponClass: recommenderPrefs.knightWeaponClass,
        paladinWeaponClass: recommenderPrefs.paladinWeaponClass,
        skippedItemIds: recommenderPrefs.skippedItemIds,
      }),
    [
      loadout,
      combatStats.vocation,
      combatStats.level,
      recommenderPrefs,
    ],
  );

  const currentProjectedApplied = useMemo(
    () => buildAppliedEquipmentBonuses(combatStats.vocation, aggregate),
    [combatStats.vocation, aggregate],
  );

  const isAlreadyInSync = useMemo(() => {
    const prev = loadout.appliedBonuses;
    if (!prev) return false;
    const statsMatch =
      prev.magicLevelBonus === currentProjectedApplied.magicLevelBonus &&
      prev.meleeBonus === currentProjectedApplied.meleeBonus &&
      prev.distanceBonus === currentProjectedApplied.distanceBonus &&
      prev.critChanceBonusPct === currentProjectedApplied.critChanceBonusPct &&
      prev.critExtraDmgBonusPct === currentProjectedApplied.critExtraDmgBonusPct &&
      (prev.weaponAttackApplied ?? 0) ===
        (currentProjectedApplied.weaponAttackApplied ?? 0);
    if (!statsMatch) return false;
    if (
      aggregate.weaponAttackTotal > 0 &&
      (combatStats.vocation === 'ek' || combatStats.vocation === 'em')
    ) {
      if (combatStats.knightWeaponMode !== aggregate.weaponMode) return false;
      if (
        aggregate.weaponElement &&
        combatStats.knightWeaponElement !== aggregate.weaponElement
      ) {
        return false;
      }
    }
    return true;
  }, [
    loadout.appliedBonuses,
    currentProjectedApplied,
    aggregate.weaponAttackTotal,
    aggregate.weaponMode,
    aggregate.weaponElement,
    combatStats.vocation,
    combatStats.knightWeaponMode,
    combatStats.knightWeaponElement,
  ]);

  const hasAnyAppliedBonuses = Boolean(
    loadout.appliedBonuses &&
      (loadout.appliedBonuses.magicLevelBonus !== 0 ||
        loadout.appliedBonuses.meleeBonus !== 0 ||
        loadout.appliedBonuses.distanceBonus !== 0 ||
        loadout.appliedBonuses.critChanceBonusPct !== 0 ||
        loadout.appliedBonuses.critExtraDmgBonusPct !== 0 ||
        (loadout.appliedBonuses.weaponAttackApplied ?? 0) > 0),
  );

  const handleApplyToCombat = () => {
    const { nextCombatStats, appliedBonuses } =
      reconcileEquipmentBonusesOnCombatStats(
        combatStats,
        aggregate,
        loadout.appliedBonuses,
      );
    onChangeCombatStats(nextCombatStats);
    updateLoadout((prev) => ({
      ...prev,
      appliedBonuses,
    }));
    setCombatSyncToast(true);
    window.setTimeout(() => setCombatSyncToast(false), 2600);
  };

  const handleRemoveAppliedCombatBonuses = () => {
    if (!loadout.appliedBonuses) return;
    const emptyAgg = computeEquipmentAggregateStats(
      createEmptyEquipmentLoadout(),
    );
    const { nextCombatStats } = reconcileEquipmentBonusesOnCombatStats(
      combatStats,
      emptyAgg,
      loadout.appliedBonuses,
    );
    onChangeCombatStats(nextCombatStats);
    updateLoadout((prev) => ({
      ...prev,
      appliedBonuses: undefined,
    }));
  };

  const selectedSlotDef = useMemo(
    () => EQUIPMENT_SLOT_DEFINITIONS.find((d) => d.id === selectedSlot)!,
    [selectedSlot],
  );
  const selectedSlotState = loadout.slots[selectedSlot];
  const selectedItem = selectedSlotState?.itemId
    ? getEquipmentItem(selectedSlot, selectedSlotState.itemId)
    : null;
  const selectedSlotAnalysis = useMemo(
    () =>
      recommendationResult.slotRankings.find(
        (entry) => entry.slot === selectedSlot,
      ) ?? null,
    [recommendationResult.slotRankings, selectedSlot],
  );
  const handleSkipRecommendedItem = (itemId: string) => {
    updateRecommenderPrefs((prev) => ({
      ...prev,
      skippedItemIds: prev.skippedItemIds.includes(itemId)
        ? prev.skippedItemIds
        : [...prev.skippedItemIds, itemId],
    }));
  };
  const activeFocusLabel =
    recommenderPrefs.focus === 'attack'
      ? eq.focusAttack
      : recommenderPrefs.focus === 'healing'
        ? eq.focusHealing
        : eq.focusDefense;

  const pickerCatalog = useMemo(() => {
    if (!pickerSlot) return [];
    const items = EQUIPMENT_CATALOG_BY_SLOT[pickerSlot] ?? [];
    const q = searchQuery.trim().toLowerCase();
    const filtered = items.filter((item) => {
      if (pickerSlot === 'shield' && shieldCompat.quiverOnly && item.category !== 'quiver') {
        return false;
      }
      if (q && !item.name.toLowerCase().includes(q)) return false;
      if (onlyMyVocation && !item.vocations.includes(combatStats.vocation)) {
        return false;
      }
      if (onlyWithinLevel && item.levelRequired > combatStats.level) {
        return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortMode === 'atk-desc') {
        const diff = getItemOffensivePower(b) - getItemOffensivePower(a);
        if (diff !== 0) return diff;
        return (
          (b.bonuses.magicLevel ?? 0) - (a.bonuses.magicLevel ?? 0) ||
          b.armor - a.armor ||
          a.name.localeCompare(b.name)
        );
      }
      if (sortMode === 'armor-desc') {
        const defA = a.armor || a.defense || a.volume || 0;
        const defB = b.armor || b.defense || b.volume || 0;
        if (defB !== defA) return defB - defA;
        return (
          (b.bonuses.magicLevel ?? 0) - (a.bonuses.magicLevel ?? 0) ||
          a.name.localeCompare(b.name)
        );
      }
      if (sortMode === 'ml-desc') {
        const diff = (b.bonuses.magicLevel ?? 0) - (a.bonuses.magicLevel ?? 0);
        if (diff !== 0) return diff;
        return b.armor - a.armor || a.name.localeCompare(b.name);
      }
      if (sortMode === 'level-asc') {
        if (a.levelRequired !== b.levelRequired) {
          return a.levelRequired - b.levelRequired;
        }
        return b.armor - a.armor || getItemOffensivePower(b) - getItemOffensivePower(a);
      }
      return a.name.localeCompare(b.name);
    });
  }, [
    pickerSlot,
    shieldCompat.quiverOnly,
    searchQuery,
    onlyMyVocation,
    onlyWithinLevel,
    sortMode,
    combatStats.vocation,
    combatStats.level,
  ]);

  const handleOpenPicker = (slotId: EquipmentSlotId) => {
    if (slotId === 'shield' && shieldCompat.blocked) return;
    setSearchQuery('');
    setSortMode(getDefaultSortForSlot(slotId));
    setPickerSlot(slotId);
  };

  const handleSlotClick = (slotId: EquipmentSlotId) => {
    setSelectedSlot(slotId);
    if (slotId === 'shield' && shieldCompat.blocked) {
      return;
    }
    const def = EQUIPMENT_SLOT_DEFINITIONS.find((d) => d.id === slotId);
    const equipped = loadout.slots[slotId];
    if (def?.hasCatalog && !equipped?.itemId) {
      handleOpenPicker(slotId);
    }
  };

  const handleEquipItem = (slotId: EquipmentSlotId, item: EquipmentItem) => {
    updateLoadout((prev) => equipItemOnLoadout(prev, slotId, item), {
      syncWithCombat: true,
    });
    if (slotId === 'weapon') {
      if (
        item.category === 'sword' ||
        item.category === 'axe' ||
        item.category === 'club'
      ) {
        const nextClass = item.category;
        updateRecommenderPrefs((prev) => ({
          ...prev,
          knightWeaponClass: nextClass,
        }));
      } else if (item.category === 'bow' || item.category === 'crossbow') {
        const nextClass = item.category;
        updateRecommenderPrefs((prev) => ({
          ...prev,
          paladinWeaponClass: nextClass,
        }));
      }
    }
    setSelectedSlot(slotId);
    setPickerSlot(null);
  };

  const handleUnequipSlot = (slotId: EquipmentSlotId) => {
    updateLoadout(
      (prev) => {
        const nextSlots = { ...prev.slots };
        delete nextSlots[slotId];
        return {
          ...prev,
          slots: nextSlots,
        };
      },
      { syncWithCombat: true },
    );
  };

  const handleClearSet = () => {
    updateLoadout(
      (prev) => ({
        ...createEmptyEquipmentLoadout(),
        appliedBonuses: prev.appliedBonuses,
      }),
      { syncWithCombat: true },
    );
  };

  const handleSetSlotTier = (slotId: EquipmentSlotId, tier: number) => {
    updateLoadout(
      (prev) => {
        const current = prev.slots[slotId];
        if (!current) return prev;
        return {
          ...prev,
          slots: {
            ...prev.slots,
            [slotId]: {
              ...current,
              tier,
            },
          },
        };
      },
      { syncWithCombat: true },
    );
  };

  const handleSetImbuement = (
    slotId: EquipmentSlotId,
    index: number,
    imbId: ImbuementTypeId | '',
    tier: ImbuementTier,
  ) => {
    updateLoadout(
      (prev) => {
        const current = prev.slots[slotId];
        if (!current) return prev;
        const nextList: Array<EquippedImbuement | null> = [
          current.imbuements[0] ?? null,
          current.imbuements[1] ?? null,
          current.imbuements[2] ?? null,
        ];
        nextList[index] = imbId ? { id: imbId, tier } : null;
        const compacted = nextList.filter(
          (x): x is EquippedImbuement => x !== null,
        );
        return {
          ...prev,
          slots: {
            ...prev.slots,
            [slotId]: {
              ...current,
              imbuements: compacted,
            },
          },
        };
      },
      { syncWithCombat: true },
    );
  };

  const handleSelectCreaturePreset = (presetId: string) => {
    const preset = CREATURE_DEFENSE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setSelectedPresetId(preset.id);
    setCreatureName(preset.name);
    setCreatureMaxDmg(preset.maxDmg);
    setPhysicalSharePct(preset.physicalSharePct);
    setIncomingElement(preset.incomingElement);
    setMatchedBestiary(null);
    setBestiaryError(null);
  };

  const handleSearchBestiary = async (e: React.FormEvent) => {
    e.preventDefault();
    const query = bestiaryQuery.trim();
    if (!query) return;
    setBestiaryLoading(true);
    setBestiaryError(null);
    try {
      const res = await fetch(
        `/api/creatures?names=${encodeURIComponent(query)}`,
      );
      if (!res.ok) {
        setBestiaryError(eq.creatureNotFoundMsg);
        return;
      }
      const data = (await res.json()) as {
        creatures?: Record<string, CreatureBestiaryInfo>;
      };
      const firstMatch = Object.values(data.creatures ?? {})[0];
      if (!firstMatch) {
        setBestiaryError(eq.creatureNotFoundMsg);
        return;
      }
      setMatchedBestiary(firstMatch);
      setSelectedPresetId('custom');
      setCreatureName(firstMatch.canonicalName || firstMatch.name);
      if (firstMatch.maxDmg > 0) {
        setCreatureMaxDmg(firstMatch.maxDmg);
      }
    } catch {
      setBestiaryError(eq.creatureNotFoundMsg);
    } finally {
      setBestiaryLoading(false);
    }
  };

  const riskConfig: Record<
    SurvivalRiskLevel,
    {
      label: string;
      desc: string;
      cardClass: string;
      textClass: string;
      Icon: typeof ShieldCheck;
    }
  > = {
    safe: {
      label: eq.riskSafe,
      desc: eq.riskSafeDesc,
      cardClass:
        'border-emerald-500/40 bg-emerald-500/10 dark:bg-emerald-500/10',
      textClass: 'text-emerald-700 dark:text-emerald-300',
      Icon: ShieldCheck,
    },
    moderate: {
      label: eq.riskModerate,
      desc: eq.riskModerateDesc,
      cardClass: 'border-amber-500/40 bg-amber-500/10 dark:bg-amber-500/10',
      textClass: 'text-amber-700 dark:text-amber-300',
      Icon: AlertTriangle,
    },
    high: {
      label: eq.riskHigh,
      desc: eq.riskHighDesc,
      cardClass: 'border-orange-500/45 bg-orange-500/10 dark:bg-orange-500/10',
      textClass: 'text-orange-700 dark:text-orange-300',
      Icon: ShieldAlert,
    },
    lethal: {
      label: eq.riskLethal,
      desc: eq.riskLethalDesc,
      cardClass: 'border-rose-500/50 bg-rose-500/12 dark:bg-rose-500/12',
      textClass: 'text-rose-700 dark:text-rose-300',
      Icon: Skull,
    },
  };

  const activeRisk = riskConfig[incomingEstimate.riskLevel];
  const RiskIcon = activeRisk.Icon;

  const activeStatRows = [
    { label: eq.statLabels.ml, value: aggregate.magicLevelBonus, suffix: '' },
    { label: eq.statLabels.melee, value: aggregate.effectiveMeleeBonusForKnight, suffix: '' },
    { label: eq.statLabels.fist, value: aggregate.fistBonus, suffix: '' },
    { label: eq.statLabels.dist, value: aggregate.distanceBonus, suffix: '' },
    { label: eq.statLabels.critChance, value: aggregate.critChanceBonusPct, suffix: '%' },
    { label: eq.statLabels.critDmg, value: aggregate.critExtraDmgBonusPct, suffix: '%' },
    { label: eq.statLabels.manaLeech, value: aggregate.manaLeechPct, suffix: '%' },
    { label: eq.statLabels.lifeLeech, value: aggregate.lifeLeechPct, suffix: '%' },
    { label: eq.statLabels.speed, value: aggregate.speedBonus, suffix: '' },
    { label: eq.statLabels.shielding, value: aggregate.shieldingBonus, suffix: '' },
    { label: eq.statLabels.capBoost, value: aggregate.capBoostPct, suffix: '%' },
  ].filter((row) => row.value !== 0);

  const activeResistRows = EQUIPMENT_ELEMENTS.map((el) => ({
    element: el,
    pct: aggregate.resistPct[el] ?? 0,
  })).filter((row) => row.pct !== 0);

  const slotImbuementsAvailable = getImbuementsForSlot(selectedSlot);

  return (
    <div className="flex flex-col gap-5 md:gap-6">
      <header className="flex flex-col gap-1.5">
        <h1 className="font-display text-2xl md:text-[28px] font-bold tracking-tight text-[var(--thl-text)]">
          {eq.pageTitle}
        </h1>
        <p className="text-sm text-[var(--thl-text-muted)] max-w-3xl">
          {eq.pageSubtitle}
        </p>
      </header>

      <CharacterBar
        isSignedIn={isSignedIn}
        plan={plan}
        characters={characters}
        activeCharacterSlot={activeCharacterSlot}
        currentCharacterPreview={currentCharacterPreview}
        onSelectCharacter={onSelectCharacter}
        onRequestNewCharacter={onRequestNewCharacter}
        onRequestEditCharacter={onRequestEditCharacter}
        onRequestDeleteCharacter={onRequestDeleteCharacter}
        onOpenPlans={onOpenPlans}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-5 flex flex-col gap-4">
          <section
            aria-label={eq.paperdollTitle}
            className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4 md:p-5 flex flex-col gap-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-[var(--thl-text)]">
                  {eq.paperdollTitle}
                </h2>
                <p className="text-xs text-[var(--thl-text-muted)]">
                  {eq.paperdollSubtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={handleClearSet}
                disabled={aggregate.equippedCount === 0}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 rounded-lg border border-[var(--thl-border)] bg-[var(--thl-bg)] text-xs font-medium text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] hover:border-[var(--thl-accent)] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors"
              >
                <Eraser className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{eq.clearAllSetBtn}</span>
              </button>
            </div>

            <div className="rounded-xl bg-[#161a1f] border border-[#2c333b] p-3 shadow-inner max-w-[346px] w-full mx-auto flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2 px-1">
                <span className="font-mono text-[11px] font-semibold text-zinc-300 tabular-nums">
                  {VOCATION_META[combatStats.vocation].short} · Lvl{' '}
                  {combatStats.level}
                </span>
                <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
                  {aggregate.equippedCount}/10 slots
                </span>
              </div>

              <div className="relative aspect-[864/1140] w-full rounded-lg overflow-hidden border border-[#2c333b] bg-[#14171b] select-none">
                <Image
                  src="/equipment/slots/paperdoll-frame.jpg"
                  alt={eq.paperdollTitle}
                  fill
                  sizes="340px"
                  referrerPolicy="no-referrer"
                  className="object-cover pointer-events-none"
                  priority
                />

                {EQUIPMENT_SLOT_DEFINITIONS.map((def) => {
                  const slotState = loadout.slots[def.id];
                  const item = slotState?.itemId
                    ? getEquipmentItem(def.id, slotState.itemId)
                    : null;
                  const isSelected = selectedSlot === def.id;
                  const slotLabel = eq.slotLabels[def.id];
                  const rect = PAPERDOLL_SLOT_RECTS[def.id];
                  const isShieldBlocked = def.id === 'shield' && shieldCompat.blocked;
                  const isAmmoWarn = def.id === 'ammo' && ammoCompat.status !== 'ok';
                  const pendingSprite = shouldShowSpritePendingBadge(
                    item,
                    userSettings.itemSpriteStyle,
                  );

                  return (
                    <div key={def.id} style={rect} className="absolute">
                      {item && (
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 z-0 rounded-[3px] overflow-hidden"
                        >
                          <Image
                            src="/equipment/slots/slot-bg.jpg"
                            alt=""
                            fill
                            sizes="96px"
                            referrerPolicy="no-referrer"
                            className="object-cover"
                          />
                          <div className="relative w-full h-full">
                            <EquipmentSpriteImage
                              key={item.id}
                              item={item}
                              slot={def.id}
                              sizes="96px"
                              className="drop-shadow-[0_2px_6px_rgba(0,0,0,0.92)]"
                            />
                          </div>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => handleSlotClick(def.id)}
                        aria-label={`${slotLabel}: ${
                          isShieldBlocked
                            ? eq.shieldBlockedShort
                            : item
                              ? item.name
                              : eq.slotEmptyLabel
                        }`}
                        aria-pressed={isSelected}
                        className={`group relative z-[1] block w-full h-full rounded-[3px] overflow-hidden cursor-pointer transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--thl-accent)] ${
                          isSelected
                            ? 'ring-2 ring-[var(--thl-accent)] shadow-[0_0_14px_-2px_var(--thl-accent)]'
                            : isAmmoWarn
                              ? 'ring-1 ring-amber-400/80'
                              : 'hover:ring-1 hover:ring-amber-300/65'
                        }`}
                      >

                        {isShieldBlocked && (
                          <span className="absolute inset-0 bg-black/70 flex flex-col items-center justify-center gap-0.5 text-zinc-300">
                            <Lock className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                            <span className="font-mono text-[8px] uppercase tracking-wide">
                              {eq.shieldBlockedShort}
                            </span>
                          </span>
                        )}

                        {slotState && slotState.tier > 0 && (
                          <span className="absolute top-1 left-1 px-1 py-0.5 rounded bg-amber-500/90 text-[9px] font-mono font-bold text-black leading-none tabular-nums">
                            T{slotState.tier}
                          </span>
                        )}
                        {slotState && slotState.imbuements.length > 0 && (
                          <span className="absolute bottom-1 left-1 px-1 py-0.5 rounded bg-sky-500/90 text-[9px] font-mono font-bold text-white leading-none tabular-nums">
                            {slotState.imbuements.length}I
                          </span>
                        )}
                        {def.id === 'weapon' &&
                          item?.hands === 2 &&
                          (!slotState || slotState.imbuements.length === 0) && (
                            <span className="absolute bottom-1 left-1 px-1 py-0.5 rounded bg-black/75 text-[8px] font-mono font-semibold text-amber-300 leading-none">
                              2H
                            </span>
                          )}
                        {item && pendingSprite && (
                          <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/80 text-[8px] font-mono text-zinc-300 leading-none">
                            {eq.spritePendingTag}
                          </span>
                        )}
                        {def.hasCatalog && !item && !isShieldBlocked && (
                          <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-[var(--thl-accent)] text-[9px] font-mono font-bold text-[var(--thl-on-accent)] leading-none tabular-nums">
                            {def.id === 'shield' && shieldCompat.quiverOnly
                              ? EQUIPMENT_CATALOG_BY_SLOT.shield.filter(
                                  (x) => x.category === 'quiver',
                                ).length
                              : EQUIPMENT_CATALOG_BY_SLOT[def.id].length}
                          </span>
                        )}
                        {!def.hasCatalog && !item && (
                          <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/75 text-[9px] font-mono text-zinc-300 leading-none">
                            Soon
                          </span>
                        )}
                      </button>

                      {item && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleUnequipSlot(def.id);
                          }}
                          aria-label={`${eq.clearSlotBtn}: ${slotLabel}`}
                          title={eq.clearSlotBtn}
                          className="absolute top-1 right-1 z-10 w-5 h-5 rounded bg-black/75 hover:bg-rose-600 text-zinc-200 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <X className="w-3 h-3" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  );
                })}

                <div
                  style={{
                    left: '69.33%',
                    top: '90.60%',
                    width: '27.08%',
                    height: '6.80%',
                  }}
                  className="absolute flex items-center justify-center pointer-events-none"
                >
                  <span
                    data-testid="paperdoll-cap-value"
                    aria-label={`${eq.capLabel} ${formatNumber(remainingCapOz, 0, locale)}`}
                    className="font-mono text-sm sm:text-base font-bold text-zinc-200 tabular-nums leading-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]"
                  >
                    {formatNumber(remainingCapOz, 0, locale)}
                  </span>
                </div>
              </div>

              <p className="text-[11px] text-center text-zinc-400 tabular-nums">
                {formatMsg(eq.capBaseLabel, {
                  base: formatNumber(boostedCapOz, 0, locale),
                  weight: formatNumber(aggregate.totalWeightOz, 1, locale),
                })}
              </p>
            </div>
          </section>

          <section
            aria-label={eq.inspectorTitle}
            className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4 md:p-5 flex flex-col gap-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[var(--thl-text)]">
                {eq.inspectorTitle} · {eq.slotLabels[selectedSlot]}
              </h2>
              {selectedSlotDef.hasCatalog &&
                !(selectedSlot === 'shield' && shieldCompat.blocked) && (
                  <button
                    type="button"
                    onClick={() => handleOpenPicker(selectedSlot)}
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-xs font-semibold hover:opacity-90 cursor-pointer transition-opacity"
                  >
                    <Search className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{selectedItem ? eq.changeItemBtn : eq.chooseItemBtn}</span>
                  </button>
                )}
            </div>

            {selectedSlot === 'shield' && shieldCompat.blocked && (
              <div className="p-3 rounded-lg border border-amber-500/40 bg-amber-500/10 flex items-start gap-2 text-xs text-amber-300">
                <Lock className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  {formatMsg(eq.shieldBlockedBy2h, {
                    weapon: shieldCompat.blockingWeaponName ?? '',
                  })}
                </span>
              </div>
            )}

            {selectedSlot === 'shield' && shieldCompat.quiverOnly && (
              <div className="p-2.5 rounded-lg border border-[var(--thl-border)] bg-[var(--thl-bg)] text-xs text-[var(--thl-text-muted)]">
                {eq.shieldQuiverOnlyNote}
              </div>
            )}

            {selectedSlot === 'ammo' && ammoCompat.status !== 'ok' && (
              <div className="p-3 rounded-lg border border-amber-500/40 bg-amber-500/10 flex items-start gap-2 text-xs text-amber-300">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  {ammoCompat.status === 'missing-ammo'
                    ? formatMsg(eq.ammoMissingWarning, {
                        weapon: ammoCompat.weaponName ?? '',
                      })
                    : formatMsg(eq.ammoMismatchWarning, {
                        weapon: ammoCompat.weaponName ?? '',
                        expected:
                          ammoCompat.status === 'mismatch-bow-bolt'
                            ? eq.ammoExpectedArrows
                            : eq.ammoExpectedBolts,
                      })}
                </span>
              </div>
            )}

            {selectedItem && selectedSlotState ? (
              <div className="flex flex-col gap-4">
                <div className="flex items-start gap-3 p-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)]">
                  <div className="relative w-14 h-14 rounded-lg bg-[#161a1f] border border-[#2c333b] shrink-0 p-1">
                    <EquipmentSpriteImage
                      key={selectedItem.id}
                      item={selectedItem}
                      slot={selectedSlot}
                      sizes="56px"
                    />
                    {shouldShowSpritePendingBadge(
                      selectedItem,
                      userSettings.itemSpriteStyle,
                    ) && (
                      <span className="absolute bottom-0.5 right-0.5 px-1 rounded bg-black/80 text-[8px] font-mono text-zinc-300 leading-tight">
                        {eq.spritePendingTag}
                      </span>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-semibold text-[var(--thl-text)] truncate">
                        {selectedItem.name}
                      </h3>
                      <button
                        type="button"
                        onClick={() => handleUnequipSlot(selectedSlot)}
                        aria-label={eq.clearSlotBtn}
                        className="inline-flex items-center gap-1 min-h-[28px] px-2 rounded border border-[var(--thl-border)] text-[11px] font-medium text-[var(--thl-text-muted)] hover:text-rose-400 hover:border-rose-400/50 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3 h-3" aria-hidden="true" />
                        <span>{eq.clearSlotBtn}</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-2 text-xs tabular-nums">
                      <div>
                        {selectedSlot === 'weapon' ? (
                          <>
                            <span className="text-[var(--thl-text-muted)] block text-[11px]">
                              {eq.attackLabel}
                            </span>
                            <span className="font-mono font-semibold text-[var(--thl-text)]">
                              {selectedItem.category === 'bow' ||
                              selectedItem.category === 'crossbow'
                                ? `Atk${selectedItem.atkMod && selectedItem.atkMod >= 0 ? `+${selectedItem.atkMod}` : selectedItem.atkMod ?? 0}`
                                : (selectedItem.attackPhysical ?? 0) +
                                      (selectedItem.attackElement ?? 0) >
                                    0
                                  ? `${(selectedItem.attackPhysical ?? 0) + (selectedItem.attackElement ?? 0)}${selectedItem.attackElementType ? ` (${selectedItem.attackElementType})` : ''}`
                                  : selectedItem.damageRange ?? '—'}
                              {selectedItem.hands
                                ? ` · ${selectedItem.hands === 2 ? '2H' : '1H'}`
                                : ''}
                            </span>
                          </>
                        ) : selectedSlot === 'shield' &&
                          selectedItem.category !== 'quiver' ? (
                          <>
                            <span className="text-[var(--thl-text-muted)] block text-[11px]">
                              {eq.defenseLabel}
                            </span>
                            <span className="font-mono font-semibold text-[var(--thl-text)]">
                              {selectedItem.defense ?? 0}
                              {selectedItem.defenseMod
                                ? ` (${selectedItem.defenseMod > 0 ? `+${selectedItem.defenseMod}` : selectedItem.defenseMod})`
                                : ''}
                            </span>
                          </>
                        ) : selectedSlot === 'backpack' ||
                          selectedItem.category === 'quiver' ? (
                          <>
                            <span className="text-[var(--thl-text-muted)] block text-[11px]">
                              {eq.volumeLabel}
                            </span>
                            <span className="font-mono font-semibold text-[var(--thl-text)]">
                              {selectedItem.volume ?? 0} {eq.slotsUnit}
                            </span>
                          </>
                        ) : (selectedSlot === 'ring' || selectedSlot === 'amulet') &&
                          (selectedItem.durationSeconds || selectedItem.charges) ? (
                          <>
                            <span className="text-[var(--thl-text-muted)] block text-[11px]">
                              {selectedItem.durationSeconds
                                ? eq.durationLabel
                                : eq.chargesLabel}
                            </span>
                            <span className="font-mono font-semibold text-[var(--thl-text)]">
                              {selectedItem.durationSeconds
                                ? `${Math.round(selectedItem.durationSeconds / 60)} min`
                                : `${selectedItem.charges}x`}
                            </span>
                          </>
                        ) : selectedSlot === 'ammo' &&
                          ((selectedItem.attackPhysical ?? 0) +
                            (selectedItem.attackElement ?? 0) >
                            0) ? (
                          <>
                            <span className="text-[var(--thl-text-muted)] block text-[11px]">
                              {eq.attackLabel}
                            </span>
                            <span className="font-mono font-semibold text-[var(--thl-text)]">
                              {(selectedItem.attackPhysical ?? 0) +
                                (selectedItem.attackElement ?? 0)}
                            </span>
                          </>
                        ) : (
                          <>
                            <span className="text-[var(--thl-text-muted)] block text-[11px]">
                              {eq.statLabels.armor}
                            </span>
                            <span className="font-mono font-semibold text-[var(--thl-text)]">
                              {selectedItem.armor}
                            </span>
                          </>
                        )}
                      </div>
                      <div>
                        <span className="text-[var(--thl-text-muted)] block text-[11px]">
                          Lvl
                        </span>
                        <span className="font-mono font-semibold text-[var(--thl-text)]">
                          {selectedItem.levelRequired || '—'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[var(--thl-text-muted)] block text-[11px]">
                          {eq.statLabels.weight}
                        </span>
                        <span className="font-mono font-semibold text-[var(--thl-text)]">
                          {selectedItem.weightOz} oz
                        </span>
                      </div>
                      <div>
                        <span className="text-[var(--thl-text-muted)] block text-[11px]">
                          Class / Imbue
                        </span>
                        <span className="font-mono font-semibold text-[var(--thl-text)]">
                          C{selectedItem.upgradeClass} · {selectedItem.imbueSlots}
                        </span>
                      </div>
                    </div>

                    {selectedItem.augments && (
                      <p className="mt-2 text-[11px] text-[var(--thl-accent)]">
                        {selectedItem.augments}
                      </p>
                    )}
                    {shouldShowSpritePendingBadge(
                      selectedItem,
                      userSettings.itemSpriteStyle,
                    ) && (
                      <p className="mt-1.5 text-[11px] text-[var(--thl-text-muted)]">
                        {eq.spritePendingNote}
                      </p>
                    )}
                  </div>
                </div>

                {(selectedSlot === 'ring' || selectedSlot === 'amulet') &&
                  (() => {
                    const consumable = computeConsumableSlotHourlyCost(
                      selectedSlot,
                      selectedItem,
                      loadout.slotCustomCostGp?.[selectedSlot],
                    );
                    if (!consumable) return null;
                    return (
                      <div className="p-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] flex flex-col gap-2">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-[var(--thl-text)] inline-flex items-center gap-1.5">
                            <Clock
                              className="w-3.5 h-3.5 text-[var(--thl-accent)]"
                              aria-hidden="true"
                            />
                            <span>{eq.consumableCostTitle}</span>
                          </span>
                          <span className="font-mono text-amber-400 font-semibold tabular-nums">
                            {formatGoldByPreference(
                              consumable.costPerHourGp,
                              userSettings.goldFormat,
                              locale,
                            )}
                            /h
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2.5 items-end">
                          <label className="flex flex-col gap-1 text-[11px]">
                            <span className="text-[var(--thl-text-muted)]">
                              {eq.consumableUnitPriceLabel}
                            </span>
                            <input
                              type="number"
                              min={0}
                              step={500}
                              value={consumable.costGpPerUnit}
                              onChange={(e) => {
                                const val = Math.max(
                                  0,
                                  Math.round(Number(e.target.value) || 0),
                                );
                                updateLoadout((prev) => ({
                                  ...prev,
                                  slotCustomCostGp: {
                                    ...prev.slotCustomCostGp,
                                    [selectedSlot]: val,
                                  },
                                }));
                              }}
                              className="min-h-[34px] px-2.5 rounded-lg bg-[var(--thl-card)] border border-[var(--thl-border)] font-mono text-xs text-[var(--thl-text)] tabular-nums"
                            />
                          </label>
                          <div className="text-right text-[11px] tabular-nums pb-1">
                            <span className="block text-[var(--thl-text-muted)]">
                              {eq.consumablePerHourLabel}
                            </span>
                            <span className="font-mono font-semibold text-[var(--thl-text)]">
                              {consumable.unitsPerHour}/h ·{' '}
                              {formatNumber(consumable.costPerHourGp, 0, locale)} gp/h
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[var(--thl-text)] inline-flex items-center gap-1.5">
                      <Hammer
                        className="w-3.5 h-3.5 text-[var(--thl-accent)]"
                        aria-hidden="true"
                      />
                      <span>{eq.forgeTierLabel}</span>
                    </span>
                    <span className="font-mono text-[var(--thl-text-muted)] tabular-nums">
                      {getMaxForgeTierForClass(selectedItem.upgradeClass) > 0
                        ? `Tier ${selectedSlotState.tier} / ${getMaxForgeTierForClass(
                            selectedItem.upgradeClass,
                          )} (${
                            FORGE_TIER_CHANCE_PCT[selectedSlotState.tier] ?? 0
                          }%)`
                        : eq.forgeNoClassNote}
                    </span>
                  </div>
                  {getMaxForgeTierForClass(selectedItem.upgradeClass) > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {Array.from(
                        {
                          length:
                            getMaxForgeTierForClass(selectedItem.upgradeClass) +
                            1,
                        },
                        (_, tierIdx) => {
                          const active = selectedSlotState.tier === tierIdx;
                          return (
                            <button
                              key={tierIdx}
                              type="button"
                              onClick={() =>
                                handleSetSlotTier(selectedSlot, tierIdx)
                              }
                              className={`min-w-[34px] min-h-[34px] px-2 rounded-lg font-mono text-xs font-semibold cursor-pointer transition-colors ${
                                active
                                  ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)]'
                                  : 'bg-[var(--thl-bg)] border border-[var(--thl-border)] text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
                              }`}
                            >
                              {tierIdx}
                            </button>
                          );
                        },
                      )}
                    </div>
                  )}
                </div>

                {selectedItem.imbueSlots > 0 && (
                  <div className="flex flex-col gap-2">
                    <span className="text-xs font-medium text-[var(--thl-text)] inline-flex items-center gap-1.5">
                      <Sparkles
                        className="w-3.5 h-3.5 text-[var(--thl-accent)]"
                        aria-hidden="true"
                      />
                      <span>
                        {eq.imbuementsTitle} ({selectedItem.imbueSlots})
                      </span>
                    </span>
                    <div className="flex flex-col gap-2">
                      {Array.from(
                        { length: selectedItem.imbueSlots },
                        (_, idx) => {
                          const currentImb = selectedSlotState.imbuements[idx];
                          return (
                            <div
                              key={idx}
                              className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center"
                            >
                              <select
                                aria-label={formatMsg(eq.imbuementSlotLabel, {
                                  index: idx + 1,
                                })}
                                value={currentImb?.id ?? ''}
                                onChange={(e) =>
                                  handleSetImbuement(
                                    selectedSlot,
                                    idx,
                                    e.target.value as ImbuementTypeId | '',
                                    currentImb?.tier ?? 3,
                                  )
                                }
                                className="flex-1 min-h-[38px] px-2.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs text-[var(--thl-text)] cursor-pointer focus:outline-none focus:border-[var(--thl-accent)]"
                              >
                                <option value="">
                                  {formatMsg(eq.imbuementSlotLabel, {
                                    index: idx + 1,
                                  })}{' '}
                                  — {eq.imbuementNone}
                                </option>
                                {slotImbuementsAvailable.map((opt) => (
                                  <option key={opt.id} value={opt.id}>
                                    {opt.name} (+{opt.valuesByTier[3]}
                                    {opt.unit})
                                  </option>
                                ))}
                              </select>
                              {currentImb && (
                                <div className="flex items-center gap-1 shrink-0">
                                  {([1, 2, 3] as ImbuementTier[]).map((t) => (
                                    <button
                                      key={t}
                                      type="button"
                                      onClick={() =>
                                        handleSetImbuement(
                                          selectedSlot,
                                          idx,
                                          currentImb.id,
                                          t,
                                        )
                                      }
                                      className={`min-w-[34px] min-h-[34px] rounded-lg font-mono text-xs font-semibold cursor-pointer ${
                                        currentImb.tier === t
                                          ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)]'
                                          : 'bg-[var(--thl-bg)] border border-[var(--thl-border)] text-[var(--thl-text-muted)]'
                                      }`}
                                    >
                                      {t === 1 ? 'I' : t === 2 ? 'II' : 'III'}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        },
                      )}
                    </div>
                  </div>
                )}

                {selectedSlotAnalysis && (
                  <div
                    data-testid="inspector-slot-upgrades"
                    className="pt-3.5 border-t border-[var(--thl-border)] flex flex-col gap-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-[var(--thl-text)] inline-flex items-center gap-1.5">
                        <Sparkles
                          className="w-3.5 h-3.5 text-[var(--thl-accent)]"
                          aria-hidden="true"
                        />
                        <span>
                          {eq.inspectorUpgradesTitle} · {activeFocusLabel}
                        </span>
                      </span>
                      <span className="font-mono text-[11px] text-[var(--thl-text-muted)] tabular-nums">
                        {formatMsg(eq.maturityLabel, {
                          pct: selectedSlotAnalysis.maturityPct,
                          lvl: combatStats.level,
                        })}
                      </span>
                    </div>

                    {selectedSlotAnalysis.atLevelCap ||
                    !selectedSlotAnalysis.nextUpgrade ? (
                      <p className="flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2
                          className="w-3.5 h-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span>
                          {formatMsg(eq.inspectorSlotCapped, {
                            lvl: combatStats.level,
                            focus: activeFocusLabel,
                          })}
                        </span>
                      </p>
                    ) : (
                      <div className="divide-y divide-[var(--thl-border)]/70">
                        {(
                          [
                            {
                              key: 'next',
                              title: eq.optionNextTitle,
                              candidate: selectedSlotAnalysis.nextUpgrade,
                              note:
                                selectedSlotAnalysis.bestForLevel?.item.id ===
                                selectedSlotAnalysis.nextUpgrade.item.id
                                  ? eq.optionSameAsNextNote
                                  : undefined,
                            },
                            ...(selectedSlotAnalysis.bestForLevel &&
                            selectedSlotAnalysis.bestForLevel.item.id !==
                              selectedSlotAnalysis.nextUpgrade.item.id
                              ? [
                                  {
                                    key: 'bis',
                                    title: formatMsg(eq.optionBestLevelTitle, {
                                      lvl: combatStats.level,
                                    }),
                                    candidate: selectedSlotAnalysis.bestForLevel,
                                    note: undefined,
                                  },
                                ]
                              : []),
                          ] as Array<{
                            key: string;
                            title: string;
                            candidate: SlotUpgradeCandidate;
                            note?: string;
                          }>
                        ).map((entry) => {
                          const pendingSprite = shouldShowSpritePendingBadge(
                            entry.candidate.item,
                            userSettings.itemSpriteStyle,
                          );
                          return (
                            <div
                              key={entry.key}
                              className="py-2.5 first:pt-1 last:pb-0 flex items-center justify-between gap-2.5"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className="relative w-10 h-10 rounded-md bg-[#161a1f] border border-[#2c333b] shrink-0 p-1">
                                  <EquipmentSpriteImage
                                    item={entry.candidate.item}
                                    slot={selectedSlotAnalysis.slot}
                                    sizes="40px"
                                  />
                                  {pendingSprite && (
                                    <span className="absolute bottom-0.5 right-0.5 px-1 rounded bg-black/85 text-[7px] font-mono text-zinc-300 leading-tight">
                                      {eq.spritePendingTag}
                                    </span>
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
                                    <span className="text-[var(--thl-text-muted)]">
                                      {entry.title}
                                    </span>
                                    <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                                      {formatMsg(eq.gainVsCurrentLabel, {
                                        pct: Math.round(entry.candidate.gainPct),
                                      })}
                                    </span>
                                  </div>
                                  <p className="text-xs font-semibold text-[var(--thl-text)] truncate">
                                    {entry.candidate.item.name}
                                  </p>
                                  <span className="block text-[11px] font-mono text-[var(--thl-text-muted)] tabular-nums truncate">
                                    Lvl {entry.candidate.item.levelRequired}
                                    {entry.candidate.item.upgradeClass > 0
                                      ? ` · C${entry.candidate.item.upgradeClass}`
                                      : ''}
                                    {entry.candidate.item.imbueSlots > 0
                                      ? ` · ${entry.candidate.item.imbueSlots} Imb`
                                      : ''}
                                    {entry.note ? ` · ${entry.note}` : ''}
                                  </span>
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setInspectionCompareTarget({
                                      slot: selectedSlotAnalysis.slot,
                                      currentItem:
                                        selectedSlotAnalysis.currentItem,
                                      candidate: entry.candidate,
                                    })
                                  }
                                  aria-label={`${eq.compareItemBtn}: ${entry.candidate.item.name}`}
                                  title={eq.compareItemBtn}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--thl-border)] bg-[var(--thl-bg)] text-[var(--thl-text-muted)] hover:border-[var(--thl-accent)] hover:text-[var(--thl-accent)] cursor-pointer transition-colors"
                                >
                                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleSkipRecommendedItem(
                                      entry.candidate.item.id,
                                    )
                                  }
                                  aria-label={`${eq.skipSuggestionBtn}: ${entry.candidate.item.name}`}
                                  title={eq.skipSuggestionBtn}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--thl-border)] bg-[var(--thl-bg)] text-[var(--thl-text-muted)] hover:border-[var(--thl-accent)] hover:text-[var(--thl-accent)] cursor-pointer transition-colors"
                                >
                                  <SkipForward
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleEquipItem(
                                      selectedSlotAnalysis.slot,
                                      entry.candidate.item,
                                    )
                                  }
                                  aria-label={`${eq.equipSuggestionBtn}: ${entry.candidate.item.name}`}
                                  title={eq.equipSuggestionBtn}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--thl-border)] bg-[var(--thl-bg)] text-emerald-600 dark:text-emerald-400 hover:border-emerald-500/70 hover:bg-emerald-500/10 cursor-pointer transition-colors"
                                >
                                  <Check
                                    className="h-4 w-4"
                                    aria-hidden="true"
                                  />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : selectedSlotDef.hasCatalog ? (
              <div className="p-3.5 rounded-lg bg-[var(--thl-bg)] border border-dashed border-[var(--thl-border)] flex flex-col gap-2">
                <p className="text-xs font-medium text-[var(--thl-text)]">
                  {formatMsg(eq.slotCatalogReady, {
                    count: EQUIPMENT_CATALOG_BY_SLOT[selectedSlot].length,
                  })}
                </p>
                <p className="text-xs text-[var(--thl-text-muted)]">
                  {eq.inspectorEmptyBody}
                </p>
              </div>
            ) : (
              <div className="p-3.5 rounded-lg bg-[var(--thl-bg)] border border-dashed border-[var(--thl-border)] flex items-start gap-3">
                <Package
                  className="w-5 h-5 text-[var(--thl-accent)] shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="flex flex-col gap-1">
                  <p className="text-xs font-semibold text-[var(--thl-text)]">
                    {formatMsg(eq.comingSoonCardTitle, {
                      slot: eq.slotLabels[selectedSlot],
                    })}
                  </p>
                  <p className="text-xs text-[var(--thl-text-muted)]">
                    {eq.comingSoonCardBody}
                  </p>
                </div>
              </div>
            )}
          </section>

          <section
            aria-label={eq.baselineTitle}
            className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4 md:p-5 flex flex-col gap-3"
          >
            <div>
              <h2 className="text-sm font-semibold text-[var(--thl-text)]">
                {eq.baselineTitle}
              </h2>
              <p className="text-xs text-[var(--thl-text-muted)] mt-0.5">
                {eq.baselineSub}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[var(--thl-text-muted)]">
                  {eq.baselineArmorLabel}
                </span>
                <input
                  type="number"
                  min={0}
                  max={120}
                  value={loadout.baseline.extraArmor}
                  onChange={(e) =>
                    updateLoadout((prev) => ({
                      ...prev,
                      baseline: {
                        ...prev.baseline,
                        extraArmor: Math.max(
                          0,
                          Math.min(120, Number(e.target.value) || 0),
                        ),
                      },
                    }))
                  }
                  className="min-h-[38px] px-2.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-sm text-[var(--thl-text)] tabular-nums"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[var(--thl-text-muted)]">
                  {eq.baselinePhysicalLabel}
                </span>
                <input
                  type="number"
                  min={0}
                  max={90}
                  value={loadout.baseline.extraPhysicalPct}
                  onChange={(e) =>
                    updateLoadout((prev) => ({
                      ...prev,
                      baseline: {
                        ...prev.baseline,
                        extraPhysicalPct: Math.max(
                          0,
                          Math.min(90, Number(e.target.value) || 0),
                        ),
                      },
                    }))
                  }
                  className="min-h-[38px] px-2.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-sm text-[var(--thl-text)] tabular-nums"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[var(--thl-text-muted)]">
                  {eq.baselineDefenseMitLabel}
                </span>
                <input
                  type="number"
                  min={0}
                  max={40}
                  value={loadout.baseline.extraDefenseMitigationPct}
                  onChange={(e) =>
                    updateLoadout((prev) => ({
                      ...prev,
                      baseline: {
                        ...prev.baseline,
                        extraDefenseMitigationPct: Math.max(
                          0,
                          Math.min(40, Number(e.target.value) || 0),
                        ),
                      },
                    }))
                  }
                  className="min-h-[38px] px-2.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-sm text-[var(--thl-text)] tabular-nums"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[var(--thl-text-muted)]">
                  {eq.baselineWeightLabel}
                </span>
                <input
                  type="number"
                  min={0}
                  max={500}
                  value={loadout.baseline.extraWeightOz}
                  onChange={(e) =>
                    updateLoadout((prev) => ({
                      ...prev,
                      baseline: {
                        ...prev.baseline,
                        extraWeightOz: Math.max(
                          0,
                          Math.min(500, Number(e.target.value) || 0),
                        ),
                      },
                    }))
                  }
                  className="min-h-[38px] px-2.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-sm text-[var(--thl-text)] tabular-nums"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[var(--thl-text-muted)]">
                  {eq.baselineElemLabel}
                </span>
                <select
                  value={extraElemKey}
                  onChange={(e) =>
                    setExtraElemKey(e.target.value as EquipmentElement)
                  }
                  className="min-h-[38px] px-2.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs text-[var(--thl-text)] cursor-pointer"
                >
                  {EQUIPMENT_ELEMENTS.filter((el) => el !== 'Physical').map(
                    (el) => (
                      <option key={el} value={el}>
                        {el}
                      </option>
                    ),
                  )}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[var(--thl-text-muted)]">
                  {eq.baselineElemValueLabel}
                </span>
                <input
                  type="number"
                  min={-50}
                  max={95}
                  value={loadout.baseline.extraElementalPct[extraElemKey] ?? 0}
                  onChange={(e) => {
                    const nextVal = Math.max(
                      -50,
                      Math.min(95, Number(e.target.value) || 0),
                    );
                    updateLoadout((prev) => ({
                      ...prev,
                      baseline: {
                        ...prev.baseline,
                        extraElementalPct: {
                          ...prev.baseline.extraElementalPct,
                          [extraElemKey]: nextVal,
                        },
                      },
                    }));
                  }}
                  className="min-h-[38px] px-2.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-sm text-[var(--thl-text)] tabular-nums"
                />
              </label>
            </div>
          </section>
        </div>

        <div className="lg:col-span-7 flex flex-col gap-4">
          <section
            aria-label={eq.summaryTitle}
            className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4 md:p-5 flex flex-col gap-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[var(--thl-text)] flex items-center gap-2">
                <Shield
                  className="w-4 h-4 text-[var(--thl-accent)]"
                  aria-hidden="true"
                />
                <span>{eq.summaryTitle}</span>
              </h2>
              <span className="font-mono text-xs text-[var(--thl-text-muted)] tabular-nums">
                {aggregate.equippedCount}/10 slots
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)]">
                <span className="text-xs text-[var(--thl-text-muted)] block">
                  {eq.summaryArmorLabel}
                </span>
                <span className="font-mono text-2xl font-bold text-[var(--thl-accent)] tabular-nums">
                  {aggregate.totalArmor}
                </span>
                <p className="text-[11px] text-[var(--thl-text-muted)] mt-1 tabular-nums">
                  {formatMsg(eq.summaryArmorMitLabel, {
                    min: armorMitigation.min,
                    max: armorMitigation.max,
                    avg: armorMitigation.avg,
                  })}
                </p>
              </div>

              <div className="p-3.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)]">
                <span className="text-xs text-[var(--thl-text-muted)] block">
                  {eq.summaryWeightLabel}
                </span>
                <span className="font-mono text-2xl font-bold text-[var(--thl-text)] tabular-nums">
                  {formatNumber(aggregate.totalWeightOz, 1, locale)} oz
                </span>
                <p className="text-[11px] text-[var(--thl-text-muted)] mt-1 tabular-nums">
                  Cap: {formatNumber(remainingCapOz, 0, locale)} /{' '}
                  {formatNumber(boostedCapOz, 0, locale)} oz
                </p>
              </div>
            </div>

            {(aggregate.weaponAttackTotal > 0 ||
              aggregate.backpackVolume > 0 ||
              aggregate.consumableHourlyCostGp > 0 ||
              ammoCompat.status !== 'ok') && (
              <div className="p-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] flex flex-col gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--thl-text-muted)]">
                  {eq.summaryWeaponTitle}
                </span>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs tabular-nums">
                  {aggregate.weaponAttackTotal > 0 && (
                    <div className="flex items-center gap-1.5">
                      <Swords className="w-3.5 h-3.5 text-[var(--thl-accent)]" aria-hidden="true" />
                      <span className="text-[var(--thl-text-muted)]">{eq.summaryWeaponAtkLabel}:</span>
                      <span className="font-mono font-semibold text-[var(--thl-text)]">
                        {aggregate.weaponAttackTotal}
                        {aggregate.weaponElement ? ` (${aggregate.weaponElement})` : ''}
                        {aggregate.weaponHands ? ` · ${aggregate.weaponHands}H` : ''}
                      </span>
                    </div>
                  )}
                  {aggregate.backpackVolume > 0 && (
                    <div className="flex items-center gap-1.5">
                      <Package className="w-3.5 h-3.5 text-[var(--thl-accent)]" aria-hidden="true" />
                      <span className="text-[var(--thl-text-muted)]">{eq.summaryVolumeLabel}:</span>
                      <span className="font-mono font-semibold text-[var(--thl-text)]">
                        {aggregate.backpackVolume} {eq.slotsUnit}
                      </span>
                    </div>
                  )}
                  {aggregate.consumableHourlyCostGp > 0 && (
                    <div className="flex items-center gap-1.5">
                      <Coins className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                      <span className="text-[var(--thl-text-muted)]">{eq.consumablePerHourLabel}:</span>
                      <span className="font-mono font-semibold text-amber-400">
                        {formatGoldByPreference(
                          aggregate.consumableHourlyCostGp,
                          userSettings.goldFormat,
                          locale,
                        )}
                        /h
                      </span>
                    </div>
                  )}
                </div>
                {ammoCompat.status !== 'ok' && (
                  <p className="text-[11px] text-amber-400 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {ammoCompat.status === 'missing-ammo'
                        ? formatMsg(eq.ammoMissingWarning, {
                            weapon: ammoCompat.weaponName ?? '',
                          })
                        : formatMsg(eq.ammoMismatchWarning, {
                            weapon: ammoCompat.weaponName ?? '',
                            expected:
                              ammoCompat.status === 'mismatch-bow-bolt'
                                ? eq.ammoExpectedArrows
                                : eq.ammoExpectedBolts,
                          })}
                    </span>
                  </p>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="flex flex-col gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--thl-text-muted)]">
                  {eq.summaryBonusesTitle}
                </h3>
                {activeStatRows.length > 0 ? (
                  <div className="grid grid-cols-2 gap-2">
                    {activeStatRows.map((row) => (
                      <div
                        key={row.label}
                        className="px-2.5 py-2 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] flex items-center justify-between gap-2 text-xs tabular-nums"
                      >
                        <span className="text-[var(--thl-text-muted)] truncate">
                          {row.label}
                        </span>
                        <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                          {row.value > 0 ? '+' : ''}
                          {row.value}
                          {row.suffix}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[var(--thl-text-muted)]">
                    {eq.summaryNoBonuses}
                  </p>
                )}

                {(aggregate.momentumChancePct > 0 ||
                  aggregate.ruseChancePct > 0 ||
                  aggregate.onslaughtChancePct > 0 ||
                  aggregate.transcendenceChancePct > 0) && (
                  <div className="mt-1 pt-2 border-t border-[var(--thl-border)] flex flex-col gap-1">
                    <span className="text-[11px] font-medium text-[var(--thl-text-muted)]">
                      {eq.summaryForgeChancesTitle}
                    </span>
                    <div className="flex flex-wrap gap-3 font-mono text-xs text-[var(--thl-accent)] tabular-nums">
                      {aggregate.momentumChancePct > 0 && (
                        <span>Momentum {aggregate.momentumChancePct}%</span>
                      )}
                      {aggregate.ruseChancePct > 0 && (
                        <span>Ruse {aggregate.ruseChancePct}%</span>
                      )}
                      {aggregate.onslaughtChancePct > 0 && (
                        <span>Onslaught {aggregate.onslaughtChancePct}%</span>
                      )}
                      {aggregate.transcendenceChancePct > 0 && (
                        <span>Transcendence {aggregate.transcendenceChancePct}%</span>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--thl-text-muted)]">
                  {eq.summaryResistsTitle}
                </h3>
                {activeResistRows.length > 0 ? (
                  <div className="grid grid-cols-2 gap-2">
                    {activeResistRows.map((row) => (
                      <div
                        key={row.element}
                        className="px-2.5 py-2 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] flex items-center justify-between gap-2 text-xs tabular-nums"
                      >
                        <span className="text-[var(--thl-text-muted)]">
                          {row.element}
                        </span>
                        <span
                          className={`font-mono font-semibold ${
                            row.pct > 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {row.pct > 0 ? '+' : ''}
                          {row.pct}%
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[var(--thl-text-muted)]">
                    {eq.summaryNoResists}
                  </p>
                )}
              </div>
            </div>

            <div className="pt-3 border-t border-[var(--thl-border)] flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleApplyToCombat}
                  className="inline-flex items-center gap-2 min-h-[42px] px-4 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-xs md:text-sm font-semibold hover:opacity-90 cursor-pointer transition-opacity"
                >
                  <Swords className="w-4 h-4" aria-hidden="true" />
                  <span>{eq.applyCombatBtn}</span>
                </button>

                {hasAnyAppliedBonuses && (
                  <button
                    type="button"
                    onClick={handleRemoveAppliedCombatBonuses}
                    className="inline-flex items-center gap-1.5 min-h-[42px] px-3 rounded-lg border border-[var(--thl-border)] bg-[var(--thl-bg)] text-xs font-medium text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] hover:border-[var(--thl-accent)] cursor-pointer transition-colors"
                  >
                    <span>{eq.resetAppliedBtn}</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-3">
                {combatSyncToast ? (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{eq.appliedCombatToast}</span>
                  </span>
                ) : isAlreadyInSync && hasAnyAppliedBonuses ? (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{eq.combatSyncInSync}</span>
                  </span>
                ) : null}

                <button
                  type="button"
                  onClick={onNavigateToSpells}
                  className="inline-flex items-center gap-1 min-h-[38px] text-xs font-medium text-[var(--thl-accent)] hover:underline underline-offset-4 cursor-pointer"
                >
                  <span>{eq.goToSpellsBtn}</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </section>

          <NextUpgradeAdvisor
            result={recommendationResult}
            vocation={combatStats.vocation}
            level={combatStats.level}
            focus={recommenderPrefs.focus}
            playstyle={recommenderPrefs.playstyle}
            knightWeaponClass={recommenderPrefs.knightWeaponClass}
            paladinWeaponClass={recommenderPrefs.paladinWeaponClass}
            skippedCount={recommenderPrefs.skippedItemIds.length}
            onChangeFocus={(focus) =>
              updateRecommenderPrefs((prev) => ({ ...prev, focus }))
            }
            onChangePlaystyle={(playstyle) =>
              updateRecommenderPrefs((prev) => ({ ...prev, playstyle }))
            }
            onChangeKnightWeaponClass={(knightWeaponClass) =>
              updateRecommenderPrefs((prev) => ({ ...prev, knightWeaponClass }))
            }
            onChangePaladinWeaponClass={(paladinWeaponClass) =>
              updateRecommenderPrefs((prev) => ({ ...prev, paladinWeaponClass }))
            }
            onOpenSlotPicker={handleOpenPicker}
            onEquipSuggestedItem={handleEquipItem}
            onSkipItem={handleSkipRecommendedItem}
            onRestoreSkipped={() =>
              updateRecommenderPrefs((prev) => ({ ...prev, skippedItemIds: [] }))
            }
          />

          <section
            aria-label={eq.survivabilityTitle}
            className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4 md:p-5 flex flex-col gap-4"
          >
            <div>
              <h2 className="text-base font-semibold text-[var(--thl-text)] flex items-center gap-2">
                <Flame
                  className="w-4 h-4 text-[var(--thl-accent)]"
                  aria-hidden="true"
                />
                <span>{eq.survivabilityTitle}</span>
              </h2>
              <p className="text-xs text-[var(--thl-text-muted)] mt-0.5">
                {eq.survivabilitySubtitle}
              </p>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-[var(--thl-text-muted)]">
                {eq.creaturePresetLabel}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {CREATURE_DEFENSE_PRESETS.map((preset) => {
                  const active = selectedPresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectCreaturePreset(preset.id)}
                      className={`min-h-[34px] px-2.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                        active
                          ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] font-semibold'
                          : 'bg-[var(--thl-bg)] border border-[var(--thl-border)] text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
                      }`}
                    >
                      {preset.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <form
              onSubmit={handleSearchBestiary}
              className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-end"
            >
              <label className="flex-1 flex flex-col gap-1 text-xs">
                <span className="text-[var(--thl-text-muted)]">
                  {eq.creatureSearchLabel}
                </span>
                <input
                  type="text"
                  value={bestiaryQuery}
                  onChange={(e) => setBestiaryQuery(e.target.value)}
                  placeholder={eq.creatureSearchPlaceholder}
                  className="min-h-[38px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
                />
              </label>
              <button
                type="submit"
                disabled={bestiaryLoading || !bestiaryQuery.trim()}
                className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-4 rounded-lg bg-[var(--thl-card-high)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-xs font-semibold text-[var(--thl-text)] disabled:opacity-50 cursor-pointer transition-colors"
              >
                <Search className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {bestiaryLoading
                    ? eq.creatureSearchingLabel
                    : eq.creatureSearchBtn}
                </span>
              </button>
            </form>

            {bestiaryError && (
              <p className="text-xs text-rose-500">{bestiaryError}</p>
            )}
            {matchedBestiary && (
              <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400 tabular-nums">
                {formatMsg(eq.creatureMatchedBadge, {
                  name: matchedBestiary.canonicalName || matchedBestiary.name,
                  maxDmg: formatNumber(matchedBestiary.maxDmg, 0, locale),
                  hp: formatNumber(matchedBestiary.hp, 0, locale),
                })}
              </p>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[var(--thl-text-muted)]">
                  {eq.creatureMaxDmgLabel}
                </span>
                <input
                  type="number"
                  min={0}
                  max={30000}
                  value={creatureMaxDmg}
                  onChange={(e) => {
                    setSelectedPresetId('custom');
                    setCreatureMaxDmg(Math.max(0, Number(e.target.value) || 0));
                  }}
                  className="min-h-[38px] px-2.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-sm text-[var(--thl-text)] tabular-nums"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[var(--thl-text-muted)]">
                  {eq.physicalShareLabel}
                </span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={physicalSharePct}
                  onChange={(e) =>
                    setPhysicalSharePct(
                      Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                    )
                  }
                  className="min-h-[38px] px-2.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-sm text-[var(--thl-text)] tabular-nums"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[var(--thl-text-muted)]">
                  {eq.incomingElementLabel}
                </span>
                <select
                  value={incomingElement}
                  onChange={(e) =>
                    setIncomingElement(
                      e.target.value as Exclude<SpellElement, 'Physical'>,
                    )
                  }
                  className="min-h-[38px] px-2.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs text-[var(--thl-text)] cursor-pointer"
                >
                  {INCOMING_ELEMENTS.map((el) => (
                    <option key={el} value={el}>
                      {el}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[var(--thl-text-muted)]">
                  {eq.boxCountLabel}
                </span>
                <select
                  value={boxCount}
                  onChange={(e) => setBoxCount(Number(e.target.value) || 1)}
                  className="min-h-[38px] px-2.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-xs text-[var(--thl-text)] cursor-pointer"
                >
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                    <option key={n} value={n}>
                      {formatMsg(eq.boxOptionLabel, {
                        count: n,
                        targetWord:
                          n === 1
                            ? dict.common.targetSingular
                            : dict.common.targetPlural,
                      })}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)]">
                <span className="text-[11px] text-[var(--thl-text-muted)] block">
                  {formatMsg(eq.simMaxHpLabel, {
                    voc: VOCATION_META[combatStats.vocation].short,
                    lvl: combatStats.level,
                  })}
                </span>
                <span className="font-mono text-lg font-bold text-[var(--thl-text)] tabular-nums">
                  {formatNumber(incomingEstimate.characterMaxHp, 0, locale)} HP
                </span>
              </div>

              <div className="p-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)]">
                <span className="text-[11px] text-[var(--thl-text-muted)] block">
                  {eq.simSingleHitLabel}
                </span>
                <span className="font-mono text-base font-bold text-[var(--thl-text)] tabular-nums">
                  {formatNumber(incomingEstimate.mitigatedSingleMin, 0, locale)}{' '}
                  / {formatNumber(incomingEstimate.mitigatedSingleAvg, 0, locale)}{' '}
                  / {formatNumber(incomingEstimate.mitigatedSingleMax, 0, locale)}
                </span>
                <span className="text-[11px] text-[var(--thl-text-muted)] block tabular-nums">
                  -{incomingEstimate.damageReducedPct}% {eq.simReductionLabel}
                </span>
              </div>

              <div className="p-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)]">
                <span className="text-[11px] text-[var(--thl-text-muted)] block">
                  {eq.simBoxAvgLabel}
                </span>
                <span className="font-mono text-lg font-bold text-[var(--thl-text)] tabular-nums">
                  {formatNumber(incomingEstimate.boxAvgDamage, 0, locale)}
                </span>
              </div>

              <div className="p-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)]">
                <span className="text-[11px] text-[var(--thl-text-muted)] block">
                  {eq.simBoxPeakLabel}
                </span>
                <span className="font-mono text-lg font-bold text-[var(--thl-accent)] tabular-nums">
                  {formatNumber(incomingEstimate.boxPeakDamage, 0, locale)}
                </span>
                <span className="text-[11px] text-[var(--thl-text-muted)] block tabular-nums">
                  {formatMsg(eq.simHpPctLabel, {
                    pct: incomingEstimate.boxPeakHpPct,
                  })}
                </span>
              </div>
            </div>

            <div
              className={`p-3.5 rounded-lg border flex items-start gap-3 ${activeRisk.cardClass}`}
            >
              <RiskIcon
                className={`w-5 h-5 shrink-0 mt-0.5 ${activeRisk.textClass}`}
                aria-hidden="true"
              />
              <div className="flex flex-col gap-0.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className={`text-sm font-bold ${activeRisk.textClass}`}>
                    {activeRisk.label}
                  </span>
                  <span className="font-mono text-xs text-[var(--thl-text-muted)] tabular-nums">
                    {creatureName} ·{' '}
                    {formatMsg(eq.simHpPctLabel, {
                      pct: incomingEstimate.boxPeakHpPct,
                    })}
                  </span>
                </div>
                <p className="text-xs text-[var(--thl-text-muted)]">
                  {activeRisk.desc}
                </p>
              </div>
            </div>
          </section>
        </div>
      </div>

      {pickerSlot && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={formatMsg(eq.pickerTitle, {
            slot: eq.slotLabels[pickerSlot],
          })}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPickerSlot(null)}
        >
          <div
            className="w-full max-w-3xl max-h-[85vh] rounded-2xl bg-[var(--thl-card)] border border-[var(--thl-border)] flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 md:p-5 border-b border-[var(--thl-border)] flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[var(--thl-text)]">
                  {formatMsg(eq.pickerTitle, {
                    slot: eq.slotLabels[pickerSlot],
                  })}
                </h2>
                <p className="text-xs text-[var(--thl-text-muted)] tabular-nums">
                  {formatMsg(eq.pickerResultsCount, {
                    count: pickerCatalog.length,
                  })}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {loadout.slots[pickerSlot]?.itemId && (
                  <button
                    type="button"
                    onClick={() => {
                      handleUnequipSlot(pickerSlot);
                      setPickerSlot(null);
                    }}
                    className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs font-medium text-rose-500 hover:bg-rose-500/20 cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{eq.clearSlotBtn}</span>
                  </button>
                )}
                <button
                  type="button"
                  aria-label={dict.common.close}
                  onClick={() => setPickerSlot(null)}
                  className="w-9 h-9 rounded-lg border border-[var(--thl-border)] bg-[var(--thl-bg)] flex items-center justify-center text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="p-4 border-b border-[var(--thl-border)] bg-[var(--thl-bg)]/50 flex flex-col gap-3">
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Search
                    className="w-4 h-4 text-[var(--thl-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    autoFocus
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={eq.pickerSearchPlaceholder}
                    className="w-full min-h-[40px] pl-9 pr-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-sm text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
                  />
                </div>

                <select
                  aria-label={eq.pickerSortLabel}
                  value={sortMode}
                  onChange={(e) => setSortMode(e.target.value as ItemSortMode)}
                  className="min-h-[40px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs text-[var(--thl-text)] cursor-pointer"
                >
                  <option value="armor-desc">{eq.pickerSortArmor}</option>
                  <option value="atk-desc">{eq.pickerSortAttack}</option>
                  <option value="ml-desc">{eq.pickerSortMl}</option>
                  <option value="level-asc">{eq.pickerSortLevel}</option>
                  <option value="name-asc">{eq.pickerSortName}</option>
                </select>
              </div>

              {pickerSlot === 'shield' && shieldCompat.quiverOnly && (
                <p className="text-xs text-amber-400">
                  {eq.shieldQuiverOnlyNote}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setOnlyMyVocation((v) => !v)}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                    onlyMyVocation
                      ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] font-semibold'
                      : 'bg-[var(--thl-bg)] border border-[var(--thl-border)] text-[var(--thl-text-muted)]'
                  }`}
                >
                  {onlyMyVocation
                    ? formatMsg(eq.pickerVocFilterMine, {
                        voc: VOCATION_META[combatStats.vocation].short,
                      })
                    : eq.pickerVocFilterAll}
                </button>

                <button
                  type="button"
                  onClick={() => setOnlyWithinLevel((v) => !v)}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                    onlyWithinLevel
                      ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] font-semibold'
                      : 'bg-[var(--thl-bg)] border border-[var(--thl-border)] text-[var(--thl-text-muted)]'
                  }`}
                >
                  {formatMsg(eq.pickerMaxLevelLabel, {
                    lvl: combatStats.level,
                  })}
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              {pickerCatalog.length === 0 ? (
                <div className="py-12 text-center flex flex-col items-center gap-2">
                  <p className="text-sm font-semibold text-[var(--thl-text)]">
                    {eq.pickerEmptyTitle}
                  </p>
                  <p className="text-xs text-[var(--thl-text-muted)]">
                    {eq.pickerEmptyBody}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {pickerCatalog.map((item) => {
                    const isEquipped =
                      loadout.slots[pickerSlot]?.itemId === item.id;
                    const resistEntries = Object.entries(item.resist ?? {});
                    const bonusSummary: string[] = [];
                    if (item.bonuses.magicLevel) {
                      bonusSummary.push(`ML +${item.bonuses.magicLevel}`);
                    }
                    if (item.bonuses.distanceSkill) {
                      bonusSummary.push(`Dist +${item.bonuses.distanceSkill}`);
                    }
                    if (item.bonuses.swordSkill) {
                      bonusSummary.push(`Sword +${item.bonuses.swordSkill}`);
                    }
                    if (item.bonuses.axeSkill) {
                      bonusSummary.push(`Axe +${item.bonuses.axeSkill}`);
                    }
                    if (item.bonuses.clubSkill) {
                      bonusSummary.push(`Club +${item.bonuses.clubSkill}`);
                    }
                    if (item.bonuses.fistSkill) {
                      bonusSummary.push(`Fist +${item.bonuses.fistSkill}`);
                    }
                    if (item.bonuses.shielding) {
                      bonusSummary.push(`Shield +${item.bonuses.shielding}`);
                    }
                    if (item.bonuses.critChancePct) {
                      bonusSummary.push(`Crit +${item.bonuses.critChancePct}%`);
                    }
                    if (item.bonuses.speed) {
                      bonusSummary.push(`Spd +${item.bonuses.speed}`);
                    }
                    const pendingSprite = shouldShowSpritePendingBadge(
                      item,
                      userSettings.itemSpriteStyle,
                    );
                    const totalAtk =
                      (item.attackPhysical ?? 0) + (item.attackElement ?? 0);

                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleEquipItem(pickerSlot, item)}
                        className={`text-left p-3 rounded-xl border flex items-start gap-3 cursor-pointer transition-colors ${
                          isEquipped
                            ? 'bg-[var(--thl-accent-soft)] border-[var(--thl-accent)]'
                            : 'bg-[var(--thl-bg)] border-[var(--thl-border)] hover:border-[var(--thl-accent)]'
                        }`}
                      >
                        <div className="relative w-12 h-12 rounded-lg bg-[#161a1f] border border-[#2c333b] shrink-0 p-1">
                          <EquipmentSpriteImage
                            item={item}
                            slot={pickerSlot}
                            sizes="48px"
                          />
                          {pendingSprite && (
                            <span className="absolute bottom-0.5 right-0.5 px-1 rounded bg-black/85 text-[8px] font-mono text-zinc-300 leading-tight">
                              {eq.spritePendingTag}
                            </span>
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-[var(--thl-text)] truncate">
                              {item.name}
                            </span>
                            {isEquipped && (
                              <span className="text-[11px] font-semibold text-[var(--thl-accent)] shrink-0">
                                {eq.pickerEquippedTag}
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-mono text-[var(--thl-text-muted)] mt-1 tabular-nums">
                            {pickerSlot === 'weapon' && (
                              <>
                                {item.category === 'bow' ||
                                item.category === 'crossbow' ? (
                                  <span>
                                    Atk
                                    {item.atkMod && item.atkMod >= 0
                                      ? `+${item.atkMod}`
                                      : item.atkMod ?? 0}
                                  </span>
                                ) : totalAtk > 0 ? (
                                  <span>
                                    Atk {totalAtk}
                                    {item.attackElementType
                                      ? ` (${item.attackElementType})`
                                      : ''}
                                  </span>
                                ) : item.damageRange ? (
                                  <span>
                                    {item.damageRange} {item.damageElement ?? ''}
                                  </span>
                                ) : null}
                                {item.hands && <span>{item.hands}H</span>}
                              </>
                            )}
                            {pickerSlot === 'shield' &&
                              item.category !== 'quiver' && (
                                <span>
                                  Def {item.defense ?? 0}
                                  {item.defenseMod
                                    ? ` (${item.defenseMod > 0 ? `+${item.defenseMod}` : item.defenseMod})`
                                    : ''}
                                </span>
                              )}
                            {(pickerSlot === 'backpack' ||
                              item.category === 'quiver') &&
                              item.volume && <span>Vol {item.volume}</span>}
                            {pickerSlot === 'ammo' && totalAtk > 0 && (
                              <span>Atk {totalAtk}</span>
                            )}
                            {(item.armor > 0 ||
                              pickerSlot === 'helmet' ||
                              pickerSlot === 'armor' ||
                              pickerSlot === 'legs' ||
                              pickerSlot === 'boots') && (
                              <span>Arm {item.armor}</span>
                            )}
                            {item.durationSeconds && (
                              <span>{Math.round(item.durationSeconds / 60)}m</span>
                            )}
                            {item.charges && <span>{item.charges}x</span>}
                            {item.levelRequired > 0 && (
                              <span>Lvl {item.levelRequired}</span>
                            )}
                            {item.imbueSlots > 0 && (
                              <span>{item.imbueSlots} Imb</span>
                            )}
                            {item.upgradeClass > 0 && (
                              <span>C{item.upgradeClass}</span>
                            )}
                          </div>

                          {(bonusSummary.length > 0 ||
                            resistEntries.length > 0) && (
                            <p className="text-[11px] mt-1 text-emerald-600 dark:text-emerald-400 truncate tabular-nums">
                              {[
                                ...bonusSummary,
                                ...resistEntries.map(
                                  ([el, val]) =>
                                    `${el} ${val && val > 0 ? '+' : ''}${val}%`,
                                ),
                              ].join(' · ')}
                            </p>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {inspectionCompareTarget && (
        <UpgradeComparisonModal
          slot={inspectionCompareTarget.slot}
          currentItem={inspectionCompareTarget.currentItem}
          candidate={inspectionCompareTarget.candidate}
          scoringContext={{
            vocation: combatStats.vocation,
            focus: recommenderPrefs.focus,
            playstyle: recommenderPrefs.playstyle,
            knightWeaponClass: recommendationResult.effectiveKnightWeaponClass,
          }}
          onClose={() => setInspectionCompareTarget(null)}
          onEquip={() =>
            handleEquipItem(
              inspectionCompareTarget.slot,
              inspectionCompareTarget.candidate.item,
            )
          }
          onSkip={() =>
            handleSkipRecommendedItem(inspectionCompareTarget.candidate.item.id)
          }
        />
      )}
    </div>
  );
}
