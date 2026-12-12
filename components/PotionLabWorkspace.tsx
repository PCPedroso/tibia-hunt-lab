'use client';

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { MotionConfig, motion } from 'motion/react';
import {
  BookOpen,
  Check,
  ChevronDown,
  Cloud,
  Crown,
  FlaskConical,
  Globe,
  Home,
  LineChart,
  LogIn,
  LogOut,
  Map as MapIcon,
  Palette,
  PanelLeft,
  Swords,
  User as UserIcon,
} from 'lucide-react';
import { useI18n } from '@/lib/i18n/context';
import { LOCALE_OPTIONS } from '@/lib/i18n/types';
import { useAuth } from '@/lib/firebase/auth-context';
import {
  type CombatSimPayload,
  type HuntSimPayload,
  type SavedSimulation,
  type SimulationTool,
  type SuppliesSimPayload,
  type WorkspacePayload,
  deleteCharacterSlot,
  deleteSimulationSlot,
  ensureStarterCharacterOnLogin,
  fetchUserPlan,
  loadUserCharacters,
  loadUserSimulations,
  saveCharacterSlot,
  saveSimulationSlot,
  saveWorkspaceToCloud,
  serializeWorkspacePayload,
  subscribeWorkspaceSnapshot,
  syncWorkspaceOnLogin,
} from '@/lib/firebase/workspaceSync';
import { LoginView } from '@/components/LoginView';
import {
  DEFAULT_POTIONS,
  type PotionItem,
  formatNumber,
} from '@/lib/potions';
import { SuppliesLab } from '@/components/SuppliesLab';
import { AddCustomPotionModal } from '@/components/AddCustomPotionModal';
import { SpellDamageCalculator } from '@/components/SpellDamageCalculator';
import { HuntEvaluator } from '@/components/HuntEvaluator';
import { CalculationSources } from '@/components/CalculationSources';
import {
  CharacterEditorModal,
  PlansModal,
  VisitorAuthPromptModal,
} from '@/components/AccountModals';
import {
  DecisionHub,
  type WorkspaceSection,
} from '@/components/DecisionHub';
import {
  type CharacterCombatStats,
  DEFAULT_COMBAT_STATS,
  VOCATION_META,
  type VocationId,
} from '@/lib/spells';
import {
  DEFAULT_FREE_PLAN,
  type SubscriptionPlan,
  getNextAvailableCharacterSlotIndex,
  getNextAvailableSimSlotIndex,
} from '@/lib/plans';
import {
  type CharacterProfile,
  applyCharacterToCombatStats,
  characterFromCombatStats,
  makeDefaultCharacterName,
} from '@/lib/characters';
import {
  SERVER_PRESETS,
  type ServerPresetId,
  THEME_OPTIONS,
  type ThemeId,
} from '@/lib/theme';

const STORAGE_KEY = 'rubinot-potion-lab-v1';
const STORAGE_EVENT = 'rubinot-potion-lab-storage';
const STATS_STORAGE_KEY = 'rubinot-combat-stats-v1';
const STATS_STORAGE_EVENT = 'rubinot-combat-stats-storage';
const UI_PREFS_KEY = 'thl-ui-prefs-v1';
const UI_PREFS_EVENT = 'thl-ui-prefs-storage';
const LAST_SYNCED_UID_KEY = 'thl-last-synced-uid-v1';

interface UiPrefs {
  theme: ThemeId;
  serverPreset: ServerPresetId;
  animatedCover: boolean;
  sidebarCollapsed: boolean;
}

const DEFAULT_UI_PREFS: UiPrefs = {
  theme: 'obsidian-gold',
  serverPreset: 'global',
  animatedCover: true,
  sidebarCollapsed: false,
};

function subscribeKey(eventName: string, onStoreChange: () => void) {
  window.addEventListener('storage', onStoreChange);
  window.addEventListener(eventName, onStoreChange);
  return () => {
    window.removeEventListener('storage', onStoreChange);
    window.removeEventListener(eventName, onStoreChange);
  };
}

function getLocalStorageSnapshot(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function getServerNullSnapshot(): string | null {
  return null;
}

function writeJsonToStorage<T>(key: string, eventName: string, value: T) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    window.dispatchEvent(new Event(eventName));
  } catch {
    // Ignore quota errors
  }
}

const NAV_CONFIG: Array<{
  id: WorkspaceSection;
  labelKey: 'navHome' | 'navSupplies' | 'navSpells' | 'navHunt' | 'navSources';
  mobileLabelKey:
    | 'navHome'
    | 'navSupplies'
    | 'navSpellsMobile'
    | 'navHuntMobile'
    | 'navSources';
  topTitleKey: 'topHub' | 'topSupplies' | 'topSpells' | 'topHunt' | 'topSources';
  Icon: typeof Home;
}> = [
  {
    id: 'home',
    labelKey: 'navHome',
    mobileLabelKey: 'navHome',
    topTitleKey: 'topHub',
    Icon: Home,
  },
  {
    id: 'potions',
    labelKey: 'navSupplies',
    mobileLabelKey: 'navSupplies',
    topTitleKey: 'topSupplies',
    Icon: FlaskConical,
  },
  {
    id: 'spells',
    labelKey: 'navSpells',
    mobileLabelKey: 'navSpellsMobile',
    topTitleKey: 'topSpells',
    Icon: Swords,
  },
  {
    id: 'hunt',
    labelKey: 'navHunt',
    mobileLabelKey: 'navHuntMobile',
    topTitleKey: 'topHunt',
    Icon: MapIcon,
  },
  {
    id: 'sources',
    labelKey: 'navSources',
    mobileLabelKey: 'navSources',
    topTitleKey: 'topSources',
    Icon: BookOpen,
  },
];

export function PotionLabWorkspace() {
  const { locale, setLocale, dict } = useI18n();
  const { user, authReady, signOutUser } = useAuth();
  const storedRaw = useSyncExternalStore(
    (cb) => subscribeKey(STORAGE_EVENT, cb),
    () => getLocalStorageSnapshot(STORAGE_KEY),
    getServerNullSnapshot,
  );

  const storedStatsRaw = useSyncExternalStore(
    (cb) => subscribeKey(STATS_STORAGE_EVENT, cb),
    () => getLocalStorageSnapshot(STATS_STORAGE_KEY),
    getServerNullSnapshot,
  );

  const storedPrefsRaw = useSyncExternalStore(
    (cb) => subscribeKey(UI_PREFS_EVENT, cb),
    () => getLocalStorageSnapshot(UI_PREFS_KEY),
    getServerNullSnapshot,
  );

  const potions = useMemo<PotionItem[]>(() => {
    if (!storedRaw) return DEFAULT_POTIONS;
    try {
      const parsed = JSON.parse(storedRaw) as PotionItem[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    } catch {
      // Fallback
    }
    return DEFAULT_POTIONS;
  }, [storedRaw]);

  const combatStats = useMemo<CharacterCombatStats>(() => {
    if (!storedStatsRaw) return DEFAULT_COMBAT_STATS;
    try {
      const parsed = JSON.parse(
        storedStatsRaw,
      ) as Partial<CharacterCombatStats>;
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

  const uiPrefs = useMemo<UiPrefs>(() => {
    if (!storedPrefsRaw) return DEFAULT_UI_PREFS;
    try {
      const parsed = JSON.parse(storedPrefsRaw) as Partial<UiPrefs>;
      if (parsed && typeof parsed === 'object') {
        return {
          ...DEFAULT_UI_PREFS,
          ...parsed,
        };
      }
    } catch {
      // Fallback
    }
    return DEFAULT_UI_PREFS;
  }, [storedPrefsRaw]);

  const dirtyInSessionRef = useRef({
    potions: false,
    stats: false,
    prefs: false,
  });
  const lastCloudSerializedRef = useRef<string | null>(null);
  const isApplyingRemoteRef = useRef(false);
  const syncedUidRef = useRef<string | null>(null);
  const saveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const charSaveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const uid = user?.uid ?? null;
  const [cloudUid, setCloudUid] = useState<string | null>(null);
  const [planState, setPlanState] = useState<SubscriptionPlan>(DEFAULT_FREE_PLAN);
  const [charactersState, setCharactersState] = useState<CharacterProfile[]>([]);
  const [activeCharacterSlotState, setActiveCharacterSlotState] = useState<string>('slot_1');
  const [simulationsState, setSimulationsState] = useState<SavedSimulation[]>([]);

  const isCloudMatched = Boolean(uid && cloudUid === uid);
  const plan = isCloudMatched ? planState : DEFAULT_FREE_PLAN;
  const characters = useMemo(
    () => (isCloudMatched ? charactersState : []),
    [isCloudMatched, charactersState],
  );
  const activeCharacterSlot = isCloudMatched ? activeCharacterSlotState : 'slot_1';
  const simulations = useMemo(
    () => (isCloudMatched ? simulationsState : []),
    [isCloudMatched, simulationsState],
  );

  const [isVisitorPromptOpen, setIsVisitorPromptOpen] = useState(false);
  const [isPlansModalOpen, setIsPlansModalOpen] = useState(false);
  const [charEditorState, setCharEditorState] = useState<{
    isOpen: boolean;
    mode: 'create' | 'edit';
    character: CharacterProfile | null;
  }>({
    isOpen: false,
    mode: 'create',
    character: null,
  });

  const scheduleActiveCharacterSync = (
    nextStats: CharacterCombatStats,
    nextServerPreset: ServerPresetId,
  ) => {
    const activeUid = syncedUidRef.current;
    if (!activeUid || isApplyingRemoteRef.current) return;
    setCharactersState((prevChars) => {
      const target =
        prevChars.find((c) => c.slotId === activeCharacterSlot) ?? prevChars[0];
      if (!target || target.slotIndex > plan.maxCharacters) return prevChars;

      const updatedProfile: CharacterProfile = {
        ...target,
        serverPreset: nextServerPreset,
        vocation: nextStats.vocation,
        level: nextStats.level,
        magicLevel: nextStats.magicLevel,
        meleeSkill: nextStats.meleeSkill,
        distanceSkill: nextStats.distanceSkill,
        weaponAttack: nextStats.weaponAttack,
        knightWeaponMode: nextStats.knightWeaponMode,
        knightWeaponElement: nextStats.knightWeaponElement,
        critChancePct: nextStats.critChancePct,
        critExtraDmgPct: nextStats.critExtraDmgPct,
        wheelBonusPct: nextStats.wheelBonusPct,
        serverMultiplierPct: nextStats.serverMultiplierPct,
        referenceManaPotionId: nextStats.referenceManaPotionId,
      };

      if (charSaveTimeoutRef.current) {
        clearTimeout(charSaveTimeoutRef.current);
      }
      charSaveTimeoutRef.current = setTimeout(() => {
        void saveCharacterSlot(activeUid, updatedProfile, false).catch((err) => {
          console.error('Character auto-sync failed:', err);
        });
      }, 1100);

      return prevChars.map((c) =>
        c.slotId === updatedProfile.slotId ? updatedProfile : c,
      );
    });
  };

  const updateUiPrefs = (patch: Partial<UiPrefs>) => {
    if (!isApplyingRemoteRef.current) {
      dirtyInSessionRef.current.prefs = true;
    }
    writeJsonToStorage(UI_PREFS_KEY, UI_PREFS_EVENT, {
      ...uiPrefs,
      ...patch,
    });
  };

  const writeCombatStatsToStorage = (
    next: CharacterCombatStats,
    skipCharacterSync = false,
  ) => {
    if (!isApplyingRemoteRef.current) {
      dirtyInSessionRef.current.stats = true;
    }
    writeJsonToStorage(STATS_STORAGE_KEY, STATS_STORAGE_EVENT, next);
    if (!skipCharacterSync) {
      scheduleActiveCharacterSync(next, uiPrefs.serverPreset);
    }
  };

  const writePotionsToStorage = (next: PotionItem[]) => {
    if (!isApplyingRemoteRef.current) {
      dirtyInSessionRef.current.potions = true;
    }
    writeJsonToStorage(STORAGE_KEY, STORAGE_EVENT, next);
  };

  const handleChangeLocale = (nextLocale: typeof locale) => {
    if (!isApplyingRemoteRef.current) {
      dirtyInSessionRef.current.prefs = true;
    }
    setLocale(nextLocale);
  };

  const [activeSection, setActiveSection] = useState<WorkspaceSection>('home');
  const [showLoginView, setShowLoginView] = useState(false);
  const [syncStatus, setSyncStatus] = useState<
    'local' | 'syncing' | 'synced' | 'error'
  >('local');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isDesktopThemeOpen, setIsDesktopThemeOpen] = useState(false);
  const [isMobileThemeOpen, setIsMobileThemeOpen] = useState(false);
  const [isDesktopLangOpen, setIsDesktopLangOpen] = useState(false);
  const [isMobileLangOpen, setIsMobileLangOpen] = useState(false);
  const [isMobileAccountOpen, setIsMobileAccountOpen] = useState(false);

  const desktopThemeRef = useRef<HTMLDivElement>(null);
  const mobileThemeRef = useRef<HTMLDivElement>(null);
  const desktopLangRef = useRef<HTMLDivElement>(null);
  const mobileLangRef = useRef<HTMLDivElement>(null);
  const mobileAccountRef = useRef<HTMLDivElement>(null);

  const currentTheme = useMemo(
    () =>
      THEME_OPTIONS.find((t) => t.id === uiPrefs.theme) ?? THEME_OPTIONS[0],
    [uiPrefs.theme],
  );

  const currentServer = useMemo(
    () =>
      SERVER_PRESETS.find((s) => s.id === uiPrefs.serverPreset) ??
      SERVER_PRESETS[0],
    [uiPrefs.serverPreset],
  );

  // Sync theme attributes to <html>
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', currentTheme.id);
    if (currentTheme.isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [currentTheme]);

  // Close theme, language, and account dropdowns on outside click or Escape
  useEffect(() => {
    const handlePointerDown = (e: MouseEvent) => {
      if (
        desktopThemeRef.current &&
        !desktopThemeRef.current.contains(e.target as Node)
      ) {
        setIsDesktopThemeOpen(false);
      }
      if (
        mobileThemeRef.current &&
        !mobileThemeRef.current.contains(e.target as Node)
      ) {
        setIsMobileThemeOpen(false);
      }
      if (
        desktopLangRef.current &&
        !desktopLangRef.current.contains(e.target as Node)
      ) {
        setIsDesktopLangOpen(false);
      }
      if (
        mobileLangRef.current &&
        !mobileLangRef.current.contains(e.target as Node)
      ) {
        setIsMobileLangOpen(false);
      }
      if (
        mobileAccountRef.current &&
        !mobileAccountRef.current.contains(e.target as Node)
      ) {
        setIsMobileAccountOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsDesktopThemeOpen(false);
        setIsMobileThemeOpen(false);
        setIsDesktopLangOpen(false);
        setIsMobileLangOpen(false);
        setIsMobileAccountOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // Latest state ref updated safely inside an effect (never during render)
  const latestStateRef = useRef({
    potions,
    combatStats,
    uiPrefs,
    locale,
    activeCharacterSlot,
    hasLocalPotions: storedRaw !== null,
    hasLocalStats: storedStatsRaw !== null,
    hasLocalPrefs: storedPrefsRaw !== null,
  });
  useEffect(() => {
    latestStateRef.current = {
      potions,
      combatStats,
      uiPrefs,
      locale,
      activeCharacterSlot,
      hasLocalPotions: storedRaw !== null,
      hasLocalStats: storedStatsRaw !== null,
      hasLocalPrefs: storedPrefsRaw !== null,
    };
  }, [
    potions,
    combatStats,
    uiPrefs,
    locale,
    activeCharacterSlot,
    storedRaw,
    storedStatsRaw,
    storedPrefsRaw,
  ]);

  // Reconcile local + cloud data on Google login and attach live snapshot listener
  useEffect(() => {
    if (!authReady) return;

    if (!user || !uid) {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
        saveTimeoutRef.current = null;
      }
      if (charSaveTimeoutRef.current) {
        clearTimeout(charSaveTimeoutRef.current);
        charSaveTimeoutRef.current = null;
      }
      syncedUidRef.current = null;
      lastCloudSerializedRef.current = null;
      return;
    }

    let cancelled = false;
    let unsubscribeSnapshot: (() => void) | undefined;

    const applyRemotePayload = (payload: WorkspacePayload) => {
      isApplyingRemoteRef.current = true;
      writeJsonToStorage(STORAGE_KEY, STORAGE_EVENT, payload.potions);
      writeJsonToStorage(
        STATS_STORAGE_KEY,
        STATS_STORAGE_EVENT,
        payload.combatStats,
      );
      const { locale: nextLocale, ...restPrefs } = payload.uiPrefs;
      writeJsonToStorage(UI_PREFS_KEY, UI_PREFS_EVENT, restPrefs);
      setLocale(nextLocale);
      if (payload.activeCharacterSlot) {
        setActiveCharacterSlotState(payload.activeCharacterSlot);
      }
      window.setTimeout(() => {
        isApplyingRemoteRef.current = false;
      }, 0);
    };

    const runInitialSync = async () => {
      setSyncStatus('syncing');
      try {
        const snap = latestStateRef.current;
        const lastSyncedUid = getLocalStorageSnapshot(LAST_SYNCED_UID_KEY);
        const result = await syncWorkspaceOnLogin(user, {
          snapshot: {
            potions: snap.potions,
            combatStats: snap.combatStats,
            uiPrefs: {
              ...snap.uiPrefs,
              locale: snap.locale,
            },
            activeCharacterSlot: snap.activeCharacterSlot,
          },
          hasLocalPotions: snap.hasLocalPotions,
          hasLocalStats: snap.hasLocalStats,
          hasLocalPrefs: snap.hasLocalPrefs,
          lastSyncedUid,
          dirtyInSession: dirtyInSessionRef.current,
        });

        if (cancelled) return;

        lastCloudSerializedRef.current = result.serialized;
        syncedUidRef.current = uid;
        try {
          window.localStorage.setItem(LAST_SYNCED_UID_KEY, uid);
        } catch {
          // Ignore quota errors
        }
        dirtyInSessionRef.current = {
          potions: false,
          stats: false,
          prefs: false,
        };
        applyRemotePayload(result.merged);

        // Fetch subscription plan, indexed characters, and saved simulations in parallel
        const [userPlan, loadedChars, loadedSims] = await Promise.all([
          fetchUserPlan(uid),
          loadUserCharacters(uid),
          loadUserSimulations(uid),
        ]);

        if (cancelled) return;

        const ensuredChars = await ensureStarterCharacterOnLogin(
          uid,
          loadedChars,
          result.merged.combatStats,
          result.merged.uiPrefs.serverPreset,
        );

        if (cancelled) return;

        setCloudUid(uid);
        setPlanState(userPlan);
        setCharactersState(ensuredChars);
        setSimulationsState(loadedSims);

        const desiredSlot = result.merged.activeCharacterSlot || 'slot_1';
        const matchedChar =
          ensuredChars.find((c) => c.slotId === desiredSlot) ?? ensuredChars[0];
        if (matchedChar) {
          setActiveCharacterSlotState(matchedChar.slotId);
          isApplyingRemoteRef.current = true;
          writeJsonToStorage(
            STATS_STORAGE_KEY,
            STATS_STORAGE_EVENT,
            applyCharacterToCombatStats(matchedChar, result.merged.combatStats),
          );
          window.setTimeout(() => {
            isApplyingRemoteRef.current = false;
          }, 0);
        }

        setSyncStatus('synced');

        unsubscribeSnapshot = subscribeWorkspaceSnapshot(
          uid,
          (remotePayload, serialized) => {
            if (cancelled) return;
            if (serialized === lastCloudSerializedRef.current) return;
            lastCloudSerializedRef.current = serialized;
            applyRemotePayload(remotePayload);
            setSyncStatus('synced');
          },
        );
      } catch (error) {
        console.error('Workspace initial sync failed:', error);
        if (!cancelled) {
          setSyncStatus('error');
        }
      }
    };

    void runInitialSync();

    return () => {
      cancelled = true;
      if (unsubscribeSnapshot) {
        unsubscribeSnapshot();
      }
    };
  }, [authReady, user, uid, setLocale]);

  // Debounced cloud auto-save for authenticated user changes
  useEffect(() => {
    if (
      !authReady ||
      !uid ||
      syncedUidRef.current !== uid ||
      isApplyingRemoteRef.current
    ) {
      return;
    }

    const payload: WorkspacePayload = {
      potions,
      combatStats,
      uiPrefs: {
        ...uiPrefs,
        locale,
      },
      activeCharacterSlot,
    };
    const nextSerialized = serializeWorkspacePayload(payload);
    if (nextSerialized === lastCloudSerializedRef.current) {
      return;
    }

    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }

    saveTimeoutRef.current = setTimeout(() => {
      setSyncStatus('syncing');
      void saveWorkspaceToCloud(uid, payload)
        .then((savedSerialized) => {
          lastCloudSerializedRef.current = savedSerialized;
          setSyncStatus('synced');
        })
        .catch((error) => {
          console.error('Workspace cloud save failed:', error);
          setSyncStatus('error');
        });
    }, 900);

    return () => {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
        saveTimeoutRef.current = null;
      }
    };
  }, [authReady, uid, potions, combatStats, uiPrefs, locale, activeCharacterSlot]);

  const handleNavigate = (section: WorkspaceSection) => {
    setActiveSection(section);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectVocation = (vocation: VocationId) => {
    writeCombatStatsToStorage({
      ...combatStats,
      vocation,
    });
  };

  const handleSelectServer = (serverId: ServerPresetId) => {
    updateUiPrefs({ serverPreset: serverId });
    const preset = SERVER_PRESETS.find((s) => s.id === serverId);
    if (preset && serverId !== 'custom') {
      writeCombatStatsToStorage({
        ...combatStats,
        serverMultiplierPct: preset.defaultMultiplierPct,
      });
    }
  };

  const handleResetCombatStats = () => {
    dirtyInSessionRef.current.stats = true;
    try {
      window.localStorage.removeItem(STATS_STORAGE_KEY);
      window.dispatchEvent(new Event(STATS_STORAGE_EVENT));
    } catch {
      // Ignore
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
  };

  const handleResetDefaults = () => {
    dirtyInSessionRef.current.potions = true;
    try {
      window.localStorage.removeItem(STORAGE_KEY);
      window.dispatchEvent(new Event(STORAGE_EVENT));
    } catch {
      // Ignore
    }
  };

  const handleSignOut = async () => {
    try {
      window.localStorage.removeItem(LAST_SYNCED_UID_KEY);
    } catch {
      // Ignore
    }
    setIsMobileAccountOpen(false);
    setCloudUid(null);
    setPlanState(DEFAULT_FREE_PLAN);
    setCharactersState([]);
    setSimulationsState([]);
    setActiveCharacterSlotState('slot_1');
    await signOutUser();
  };

  const currentCharacterPreview = useMemo(
    () =>
      characterFromCombatStats(
        combatStats,
        uiPrefs.serverPreset,
        1,
        makeDefaultCharacterName(combatStats.vocation, 1),
      ),
    [combatStats, uiPrefs.serverPreset],
  );

  const activeCharacter = useMemo(
    () =>
      characters.find((c) => c.slotId === activeCharacterSlot) ??
      characters[0] ??
      currentCharacterPreview,
    [characters, activeCharacterSlot, currentCharacterPreview],
  );

  const handleSelectCharacter = (slotId: string) => {
    const target = characters.find((c) => c.slotId === slotId);
    if (!target) return;
    setActiveCharacterSlotState(target.slotId);
    updateUiPrefs({ serverPreset: target.serverPreset });
    writeCombatStatsToStorage(
      applyCharacterToCombatStats(target, combatStats),
      true,
    );
  };

  const handleRequestNewCharacter = () => {
    if (!user) {
      setIsVisitorPromptOpen(true);
      return;
    }
    const nextIdx = getNextAvailableCharacterSlotIndex(
      characters.map((c) => c.slotIndex),
      plan.maxCharacters,
    );
    if (nextIdx === null) {
      setIsPlansModalOpen(true);
      return;
    }
    setCharEditorState({
      isOpen: true,
      mode: 'create',
      character: characterFromCombatStats(
        combatStats,
        uiPrefs.serverPreset,
        nextIdx,
        makeDefaultCharacterName(combatStats.vocation, nextIdx),
      ),
    });
  };

  const handleRequestEditCharacter = (char: CharacterProfile) => {
    if (!user) {
      setIsVisitorPromptOpen(true);
      return;
    }
    if (char.slotIndex > plan.maxCharacters) {
      setIsPlansModalOpen(true);
      return;
    }
    setCharEditorState({
      isOpen: true,
      mode: 'edit',
      character: char,
    });
  };

  const handleSaveCharacterModal = async (char: CharacterProfile) => {
    if (!uid) return;
    const isCreate = charEditorState.mode === 'create';
    const saved = await saveCharacterSlot(uid, char, isCreate);
    setCharactersState((prev) => {
      const exists = prev.some((c) => c.slotId === saved.slotId);
      const next = exists
        ? prev.map((c) => (c.slotId === saved.slotId ? saved : c))
        : [...prev, saved];
      return next.sort((a, b) => a.slotIndex - b.slotIndex);
    });
    setActiveCharacterSlotState(saved.slotId);
    updateUiPrefs({ serverPreset: saved.serverPreset });
    writeCombatStatsToStorage(
      applyCharacterToCombatStats(saved, combatStats),
      true,
    );
  };

  const handleDeleteCharacter = async (slotId: string) => {
    if (!uid) return;
    await deleteCharacterSlot(uid, slotId);
    setCharactersState((prev) => {
      const remaining = prev.filter((c) => c.slotId !== slotId);
      if (activeCharacterSlot === slotId && remaining[0]) {
        setActiveCharacterSlotState(remaining[0].slotId);
        writeCombatStatsToStorage(
          applyCharacterToCombatStats(remaining[0], combatStats),
          true,
        );
      }
      return remaining;
    });
  };

  const handleSaveSimulation = async <
    T extends SuppliesSimPayload | CombatSimPayload | HuntSimPayload,
  >(
    tool: SimulationTool,
    title: string,
    summaryMetric: string,
    payload: T,
    existingSim?: SavedSimulation,
  ): Promise<SavedSimulation | void> => {
    if (!uid) {
      setIsVisitorPromptOpen(true);
      return;
    }

    if (existingSim) {
      if (existingSim.slotIndex > plan.maxSimsPerTool) {
        setIsPlansModalOpen(true);
        return;
      }
      const updated = await saveSimulationSlot(
        uid,
        {
          ...existingSim,
          title,
          characterSlotId: activeCharacter.slotId,
          characterName: activeCharacter.name,
          summaryMetric,
          payload,
        },
        false,
      );
      setSimulationsState((prev) =>
        prev.map((s) => (s.simId === updated.simId ? updated : s)),
      );
      return updated;
    }

    const occupiedForTool = simulations
      .filter((s) => s.tool === tool)
      .map((s) => s.slotIndex);
    const nextIdx = getNextAvailableSimSlotIndex(
      occupiedForTool,
      plan.maxSimsPerTool,
    );
    if (nextIdx === null) {
      setIsPlansModalOpen(true);
      return;
    }

    const created = await saveSimulationSlot(
      uid,
      {
        simId: `${tool}_${nextIdx}`,
        tool,
        slotIndex: nextIdx,
        title,
        characterSlotId: activeCharacter.slotId,
        characterName: activeCharacter.name,
        summaryMetric,
        payload,
      },
      true,
    );
    setSimulationsState((prev) =>
      [...prev, created].sort((a, b) => a.slotIndex - b.slotIndex),
    );
    return created;
  };

  const handleDeleteSimulation = async (simId: string) => {
    if (!uid) return;
    await deleteSimulationSlot(uid, simId);
    setSimulationsState((prev) => prev.filter((s) => s.simId !== simId));
  };

  const navItems = useMemo(
    () =>
      NAV_CONFIG.map((item) => ({
        ...item,
        label: dict.shell[item.labelKey],
        mobileLabel: dict.shell[item.mobileLabelKey],
        topTitle: dict.shell[item.topTitleKey],
      })),
    [dict.shell],
  );

  const activeNavMeta =
    navItems.find((n) => n.id === activeSection) ?? navItems[0];
  const activeVocShort = VOCATION_META[combatStats.vocation].short;
  const currentLocaleOption =
    LOCALE_OPTIONS.find((opt) => opt.id === locale) ?? LOCALE_OPTIONS[0];
  const getServerLabel = (id: ServerPresetId) => {
    if (id === 'global') return dict.shell.serverGlobal;
    if (id === 'rubinot') return dict.shell.serverRubinot;
    return dict.shell.serverCustom;
  };
  const getThemeDropdownLabel = (opt: (typeof THEME_OPTIONS)[number]) =>
    opt.id === 'obsidian-gold'
      ? `${opt.label} ${dict.shell.themeDefaultSuffix}`
      : opt.label;
  const serverDisplayLabel =
    uiPrefs.serverPreset === 'custom' && combatStats.serverMultiplierPct !== 100
      ? `${dict.shell.serverCustom} ${formatNumber(combatStats.serverMultiplierPct, 0, locale)}%`
      : getServerLabel(currentServer.id);

  const syncStatusLabel = !user
    ? dict.auth.statusLocal
    : syncStatus === 'syncing'
      ? dict.auth.statusSyncing
      : syncStatus === 'error'
        ? dict.auth.statusError
        : dict.auth.statusSynced;

  const userInitial = (
    user?.displayName?.[0] ||
    user?.email?.[0] ||
    'U'
  ).toUpperCase();

  if (showLoginView) {
    return (
      <MotionConfig reducedMotion="user">
        <LoginView
          currentThemeId={uiPrefs.theme}
          onSelectTheme={(themeId) => updateUiPrefs({ theme: themeId })}
          onContinueLocal={() => setShowLoginView(false)}
          onLoginSuccess={() => {
            window.setTimeout(() => setShowLoginView(false), 550);
          }}
        />
      </MotionConfig>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen flex flex-col md:flex-row bg-[var(--thl-bg)] text-[var(--thl-text)] pb-16 md:pb-0">
        {/* Desktop Collapsible Left Sidebar */}
        <aside
          className={`hidden md:flex shrink-0 min-h-screen sticky top-0 h-screen bg-[var(--thl-sidebar)] border-r border-[var(--thl-border)] flex-col justify-between p-4 transition-all duration-200 ${
            uiPrefs.sidebarCollapsed ? 'w-20' : 'w-64'
          }`}
        >
          <div className="flex flex-col gap-6">
            {/* Brand Mark + Collapse Toggle */}
            <div
              className={`flex items-center pt-1 ${
                uiPrefs.sidebarCollapsed
                  ? 'justify-center flex-col gap-3'
                  : 'justify-between px-2'
              }`}
            >
              <button
                type="button"
                onClick={() => handleNavigate('home')}
                className="flex items-center gap-2.5 text-left cursor-pointer"
                title={dict.shell.returnToHomeTitle}
              >
                <span className="w-8 h-8 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] flex items-center justify-center shrink-0">
                  <LineChart className="w-4 h-4" aria-hidden="true" />
                </span>
                {!uiPrefs.sidebarCollapsed && (
                  <div className="min-w-0">
                    <span className="font-display text-base font-semibold block leading-none text-[var(--thl-text)] whitespace-nowrap">
                      Tibia HuntLab
                    </span>
                    <span className="text-xs text-[var(--thl-text-muted)] block mt-0.5 whitespace-nowrap">
                      {dict.shell.tagline}
                    </span>
                  </div>
                )}
              </button>

              <button
                type="button"
                onClick={() =>
                  updateUiPrefs({
                    sidebarCollapsed: !uiPrefs.sidebarCollapsed,
                  })
                }
                aria-label={
                  uiPrefs.sidebarCollapsed
                    ? dict.shell.expandSidebar
                    : dict.shell.collapseSidebar
                }
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] hover:bg-[var(--thl-card)] transition-colors duration-100 cursor-pointer shrink-0"
              >
                <PanelLeft className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {/* Primary Navigation (4 Destinations) */}
            <nav
              aria-label={dict.shell.mainNavAria}
              className="flex flex-col gap-1"
            >
              {navItems.map(({ id, label, Icon }) => {
                const isActive = activeSection === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => handleNavigate(id)}
                    title={uiPrefs.sidebarCollapsed ? label : undefined}
                    className={`flex items-center min-h-[44px] rounded-lg text-sm font-medium transition-colors duration-100 cursor-pointer ${
                      uiPrefs.sidebarCollapsed
                        ? 'justify-center px-2'
                        : 'gap-2.5 px-3'
                    } ${
                      isActive
                        ? 'bg-[var(--thl-card-high)] text-[var(--thl-accent)] font-semibold'
                        : 'text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] hover:bg-[var(--thl-card)]'
                    }`}
                  >
                    <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
                    {!uiPrefs.sidebarCollapsed && (
                      <span className="whitespace-nowrap truncate">
                        {label}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Active Profile Summary in Sidebar Footer */}
          {!uiPrefs.sidebarCollapsed ? (
            <div className="p-3 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--thl-text-muted)]">
                  {dict.shell.activeProfile}
                </span>
                <span
                  className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                    user
                      ? 'text-[var(--thl-accent)]'
                      : 'text-[var(--thl-text-muted)]'
                  }`}
                >
                  {user && <Cloud className="w-3 h-3 shrink-0" aria-hidden="true" />}
                  <span>{syncStatusLabel}</span>
                </span>
              </div>

              <span className="font-mono text-xs font-medium tabular-nums text-[var(--thl-text)] block truncate">
                {user ? activeCharacter.name : activeVocShort} · {serverDisplayLabel}
              </span>

              {/* Quick Plan & Character Quota Row */}
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-mono font-semibold text-[var(--thl-accent)]">
                  {!user
                    ? dict.plans.badgeVisitor
                    : plan.tier === 'pro'
                      ? dict.plans.badgePro
                      : plan.tier === 'elite'
                        ? dict.plans.badgeElite
                        : dict.plans.badgeFree}
                </span>
                <button
                  type="button"
                  onClick={() => setIsPlansModalOpen(true)}
                  className="inline-flex items-center gap-1 text-[var(--thl-text-muted)] hover:text-[var(--thl-accent)] transition-colors cursor-pointer"
                >
                  <Crown className="w-3 h-3 text-[var(--thl-accent)]" aria-hidden="true" />
                  <span>{dict.plans.managePlansBtn}</span>
                </button>
              </div>

              {user && characters.length > 0 && (
                <select
                  aria-label={dict.characters.barLabel}
                  value={activeCharacter.slotId}
                  onChange={(e) => handleSelectCharacter(e.target.value)}
                  className="w-full min-h-[34px] px-2.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)] cursor-pointer"
                >
                  {characters.map((c) => (
                    <option key={c.slotId} value={c.slotId}>
                      {c.name} ({VOCATION_META[c.vocation].short} {c.level})
                    </option>
                  ))}
                </select>
              )}

              {user ? (
                <div className="pt-2 border-t border-[var(--thl-border)] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {user.photoURL ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={user.photoURL}
                        alt={user.displayName ?? 'Avatar'}
                        referrerPolicy="no-referrer"
                        className="w-7 h-7 rounded-full object-cover border border-[var(--thl-border)] shrink-0"
                      />
                    ) : (
                      <span className="w-7 h-7 rounded-full bg-[var(--thl-accent-soft)] text-[var(--thl-accent)] text-xs font-semibold flex items-center justify-center shrink-0">
                        {userInitial}
                      </span>
                    )}
                    <div className="min-w-0">
                      <span className="text-xs font-medium text-[var(--thl-text)] block truncate">
                        {user.displayName || user.email}
                      </span>
                      {user.displayName && user.email && (
                        <span className="text-[11px] text-[var(--thl-text-muted)] block truncate">
                          {user.email}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    title={dict.auth.signOutBtn}
                    aria-label={dict.auth.signOutBtn}
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] hover:bg-[var(--thl-card-high)] transition-colors cursor-pointer shrink-0"
                  >
                    <LogOut className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowLoginView(true)}
                  className="w-full min-h-[36px] px-3 rounded-lg bg-[var(--thl-card-high)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-xs font-medium text-[var(--thl-text)] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <LogIn
                    className="w-3.5 h-3.5 text-[var(--thl-accent)] shrink-0"
                    aria-hidden="true"
                  />
                  <span>{dict.auth.signInBtn}</span>
                </button>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() =>
                user ? void handleSignOut() : setShowLoginView(true)
              }
              title={
                user
                  ? `${user.displayName || user.email} · ${dict.auth.signOutBtn}`
                  : dict.auth.signInBtn
              }
              aria-label={user ? dict.auth.signOutBtn : dict.auth.signInBtn}
              className="w-11 h-11 mx-auto rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] flex items-center justify-center cursor-pointer transition-colors"
            >
              {user?.photoURL ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={user.photoURL}
                  alt={user.displayName ?? 'Avatar'}
                  referrerPolicy="no-referrer"
                  className="w-7 h-7 rounded-full object-cover"
                />
              ) : user ? (
                <span className="text-xs font-semibold text-[var(--thl-accent)]">
                  {userInitial}
                </span>
              ) : (
                <LogIn
                  className="w-4 h-4 text-[var(--thl-accent)]"
                  aria-hidden="true"
                />
              )}
            </button>
          )}
        </aside>

        {/* Main Workspace Column */}
        <div className="flex-1 min-w-0 flex flex-col bg-[var(--thl-bg)]">
          {/* Mobile Sticky Top Header */}
          <header className="md:hidden sticky top-0 z-30 h-14 px-4 bg-[var(--thl-bg)]/95 backdrop-blur-xs border-b border-[var(--thl-border)] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => handleNavigate('home')}
              className="flex items-center gap-2 text-left min-w-0 cursor-pointer"
            >
              <span className="w-8 h-8 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] flex items-center justify-center shrink-0">
                <LineChart className="w-4 h-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <span className="font-display text-sm font-semibold block leading-tight text-[var(--thl-text)] truncate">
                  {activeSection === 'home'
                    ? 'Tibia HuntLab'
                    : activeNavMeta.label}
                </span>
                <span className="text-xs text-[var(--thl-text-muted)] block leading-tight truncate">
                  {serverDisplayLabel}
                </span>
              </div>
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              {/* Mobile Language Selector */}
              <div className="relative" ref={mobileLangRef}>
                <button
                  type="button"
                  aria-label={dict.shell.changeLanguage}
                  aria-expanded={isMobileLangOpen}
                  onClick={() => {
                    setIsMobileLangOpen((v) => !v);
                    setIsMobileThemeOpen(false);
                    setIsMobileAccountOpen(false);
                  }}
                  className="inline-flex items-center justify-center gap-1 min-w-[44px] h-[44px] px-2 rounded-lg bg-[var(--thl-card)] border border-[var(--thl-border)] text-[var(--thl-text)] cursor-pointer"
                >
                  <Globe
                    className="w-4 h-4 text-[var(--thl-accent)]"
                    aria-hidden="true"
                  />
                  <span className="font-mono text-[11px] font-semibold">
                    {currentLocaleOption.shortLabel}
                  </span>
                </button>

                {isMobileLangOpen && (
                  <div className="absolute right-0 mt-1.5 w-44 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-1.5 z-40 shadow-lg">
                    {LOCALE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          handleChangeLocale(opt.id);
                          setIsMobileLangOpen(false);
                        }}
                        className={`w-full min-h-[44px] flex items-center justify-between px-3 rounded-lg text-left text-[13px] cursor-pointer transition-colors ${
                          locale === opt.id
                            ? 'bg-[var(--thl-card-high)] text-[var(--thl-accent)] font-semibold'
                            : 'text-[var(--thl-text)] hover:bg-[var(--thl-card-high)]'
                        }`}
                      >
                        <span>{opt.label}</span>
                        {locale === opt.id && (
                          <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Mobile Theme Selector */}
              <div className="relative" ref={mobileThemeRef}>
                <button
                  type="button"
                  aria-label={dict.shell.changeTheme}
                  aria-expanded={isMobileThemeOpen}
                  onClick={() => {
                    setIsMobileThemeOpen((v) => !v);
                    setIsMobileLangOpen(false);
                    setIsMobileAccountOpen(false);
                  }}
                  className="inline-flex items-center justify-center w-[44px] h-[44px] rounded-lg bg-[var(--thl-card)] border border-[var(--thl-border)] text-[var(--thl-text)] cursor-pointer"
                >
                  <Palette
                    className="w-5 h-5 text-[var(--thl-accent)]"
                    aria-hidden="true"
                  />
                </button>

                {isMobileThemeOpen && (
                  <div className="absolute right-0 mt-1.5 w-52 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-1.5 z-40 shadow-lg">
                    {THEME_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          updateUiPrefs({ theme: opt.id });
                          setIsMobileThemeOpen(false);
                        }}
                        className={`w-full min-h-[44px] flex items-center justify-between px-3 rounded-lg text-left text-[13px] cursor-pointer transition-colors ${
                          currentTheme.id === opt.id
                            ? 'bg-[var(--thl-card-high)] text-[var(--thl-accent)] font-semibold'
                            : 'text-[var(--thl-text)] hover:bg-[var(--thl-card-high)]'
                        }`}
                      >
                        <span>{getThemeDropdownLabel(opt)}</span>
                        <span
                          className="w-3 h-3 rounded-full shrink-0"
                          style={{
                            backgroundColor: opt.swatchColor,
                            border: opt.swatchBorder
                              ? `1px solid ${opt.swatchBorder}`
                              : undefined,
                          }}
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Mobile Active Profile & Account Menu */}
              <div className="relative" ref={mobileAccountRef}>
                <button
                  type="button"
                  aria-label={dict.auth.accountMenuAria}
                  aria-expanded={isMobileAccountOpen}
                  onClick={() => {
                    setIsMobileAccountOpen((v) => !v);
                    setIsMobileLangOpen(false);
                    setIsMobileThemeOpen(false);
                  }}
                  className="inline-flex items-center justify-center w-[44px] h-[44px] rounded-lg bg-[var(--thl-card)] border border-[var(--thl-border)] text-[var(--thl-text)] cursor-pointer"
                >
                  {user?.photoURL ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={user.photoURL}
                      alt={user.displayName ?? 'Avatar'}
                      referrerPolicy="no-referrer"
                      className="w-6 h-6 rounded-full object-cover"
                    />
                  ) : user ? (
                    <span className="text-xs font-semibold text-[var(--thl-accent)]">
                      {userInitial}
                    </span>
                  ) : (
                    <UserIcon
                      className="w-5 h-5 text-[var(--thl-accent)]"
                      aria-hidden="true"
                    />
                  )}
                </button>

                {isMobileAccountOpen && (
                  <div className="absolute right-0 mt-1.5 w-64 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-3 z-40 shadow-lg flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[var(--thl-text-muted)]">
                        {dict.shell.activeProfile}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                          user
                            ? 'text-[var(--thl-accent)]'
                            : 'text-[var(--thl-text-muted)]'
                        }`}
                      >
                        {user && (
                          <Cloud className="w-3 h-3 shrink-0" aria-hidden="true" />
                        )}
                        <span>{syncStatusLabel}</span>
                      </span>
                    </div>

                    <span className="font-mono text-xs font-medium tabular-nums text-[var(--thl-text)] block truncate">
                      {user ? activeCharacter.name : activeVocShort} · {serverDisplayLabel}
                    </span>

                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-mono font-semibold text-[var(--thl-accent)]">
                        {!user
                          ? dict.plans.badgeVisitor
                          : plan.tier === 'pro'
                            ? dict.plans.badgePro
                            : plan.tier === 'elite'
                              ? dict.plans.badgeElite
                              : dict.plans.badgeFree}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setIsMobileAccountOpen(false);
                          setIsPlansModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1 text-[var(--thl-text-muted)] hover:text-[var(--thl-accent)] cursor-pointer"
                      >
                        <Crown className="w-3 h-3 text-[var(--thl-accent)]" aria-hidden="true" />
                        <span>{dict.plans.managePlansBtn}</span>
                      </button>
                    </div>

                    {user && characters.length > 0 && (
                      <select
                        aria-label={dict.characters.barLabel}
                        value={activeCharacter.slotId}
                        onChange={(e) => handleSelectCharacter(e.target.value)}
                        className="w-full min-h-[38px] px-2.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs text-[var(--thl-text)] cursor-pointer"
                      >
                        {characters.map((c) => (
                          <option key={c.slotId} value={c.slotId}>
                            {c.name} ({VOCATION_META[c.vocation].short} {c.level})
                          </option>
                        ))}
                      </select>
                    )}

                    {user ? (
                      <div className="pt-2.5 border-t border-[var(--thl-border)] flex flex-col gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {user.photoURL ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={user.photoURL}
                              alt={user.displayName ?? 'Avatar'}
                              referrerPolicy="no-referrer"
                              className="w-8 h-8 rounded-full object-cover border border-[var(--thl-border)] shrink-0"
                            />
                          ) : (
                            <span className="w-8 h-8 rounded-full bg-[var(--thl-accent-soft)] text-[var(--thl-accent)] text-xs font-semibold flex items-center justify-center shrink-0">
                              {userInitial}
                            </span>
                          )}
                          <div className="min-w-0">
                            <span className="text-xs font-medium text-[var(--thl-text)] block truncate">
                              {user.displayName || user.email}
                            </span>
                            {user.displayName && user.email && (
                              <span className="text-[11px] text-[var(--thl-text-muted)] block truncate">
                                {user.email}
                              </span>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleSignOut()}
                          className="w-full min-h-[44px] px-3 rounded-lg bg-[var(--thl-card-high)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-xs font-medium text-[var(--thl-text)] flex items-center justify-center gap-2 transition-colors cursor-pointer"
                        >
                          <LogOut className="w-4 h-4" aria-hidden="true" />
                          <span>{dict.auth.signOutBtn}</span>
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setIsMobileAccountOpen(false);
                          setShowLoginView(true);
                        }}
                        className="w-full min-h-[44px] px-3 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                      >
                        <LogIn className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>{dict.auth.signInBtn}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </header>

          {/* Desktop Clean Topbar */}
          <header className="hidden md:flex h-16 px-6 lg:px-8 border-b border-[var(--thl-border)] items-center justify-between gap-4 bg-[var(--thl-bg)]">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-sm font-medium text-[var(--thl-text)] whitespace-nowrap">
                {activeNavMeta.topTitle}
              </span>
              <span className="text-[var(--thl-text-muted)]" aria-hidden="true">
                ·
              </span>
              <span className="text-[13px] text-[var(--thl-text-muted)] truncate">
                {serverDisplayLabel}
              </span>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {/* Server Quick Selector */}
              <div
                className="flex items-center gap-1 bg-[var(--thl-card)] border border-[var(--thl-border)] rounded-lg p-1"
                role="group"
                aria-label={dict.shell.serverSelector}
              >
                {SERVER_PRESETS.map((srv) => {
                  const active = uiPrefs.serverPreset === srv.id;
                  return (
                    <button
                      key={srv.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleSelectServer(srv.id)}
                      className={`min-h-[32px] px-2.5 rounded text-xs font-medium transition-colors duration-100 cursor-pointer whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] font-semibold'
                          : 'text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
                      }`}
                    >
                      {getServerLabel(srv.id)}
                    </button>
                  );
                })}
              </div>

              {/* Compact Language Control (PT / EN / ES) */}
              <div className="relative" ref={desktopLangRef}>
                <button
                  type="button"
                  aria-label={dict.shell.changeLanguage}
                  aria-expanded={isDesktopLangOpen}
                  onClick={() => {
                    setIsDesktopLangOpen((v) => !v);
                    setIsDesktopThemeOpen(false);
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-lg bg-[var(--thl-card)] border border-[var(--thl-border)] text-[var(--thl-text)] hover:border-[var(--thl-accent)] transition-colors duration-100 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Globe
                    className="w-4 h-4 text-[var(--thl-accent)]"
                    aria-hidden="true"
                  />
                  <span className="text-xs font-medium font-mono">
                    {currentLocaleOption.shortLabel}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                </button>

                {isDesktopLangOpen && (
                  <div className="absolute right-0 mt-1.5 w-44 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-1.5 z-40 shadow-lg">
                    {LOCALE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          handleChangeLocale(opt.id);
                          setIsDesktopLangOpen(false);
                        }}
                        className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-left text-[13px] cursor-pointer transition-colors ${
                          locale === opt.id
                            ? 'bg-[var(--thl-card-high)] text-[var(--thl-accent)] font-semibold'
                            : 'text-[var(--thl-text)] hover:bg-[var(--thl-card-high)]'
                        }`}
                      >
                        <span>{opt.label}</span>
                        {locale === opt.id && (
                          <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Compact Appearance Control (4 Themes) */}
              <div className="relative" ref={desktopThemeRef}>
                <button
                  type="button"
                  aria-label={dict.shell.changeTheme}
                  aria-expanded={isDesktopThemeOpen}
                  onClick={() => {
                    setIsDesktopThemeOpen((v) => !v);
                    setIsDesktopLangOpen(false);
                  }}
                  className="inline-flex items-center gap-2 min-h-[40px] px-3.5 rounded-lg bg-[var(--thl-card)] border border-[var(--thl-border)] text-[var(--thl-text)] hover:border-[var(--thl-accent)] transition-colors duration-100 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Palette
                    className="w-4 h-4 text-[var(--thl-accent)]"
                    aria-hidden="true"
                  />
                  <span className="text-xs font-medium">
                    {currentTheme.label}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                </button>

                {isDesktopThemeOpen && (
                  <div className="absolute right-0 mt-1.5 w-52 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-1.5 z-40 shadow-lg">
                    {THEME_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          updateUiPrefs({ theme: opt.id });
                          setIsDesktopThemeOpen(false);
                        }}
                        className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-left text-[13px] cursor-pointer transition-colors ${
                          currentTheme.id === opt.id
                            ? 'bg-[var(--thl-card-high)] text-[var(--thl-accent)] font-semibold'
                            : 'text-[var(--thl-text)] hover:bg-[var(--thl-card-high)]'
                        }`}
                      >
                        <span>{getThemeDropdownLabel(opt)}</span>
                        <span
                          className="w-3 h-3 rounded-full shrink-0"
                          style={{
                            backgroundColor: opt.swatchColor,
                            border: opt.swatchBorder
                              ? `1px solid ${opt.swatchBorder}`
                              : undefined,
                          }}
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </header>

          {/* Main Content Viewport */}
          <main className="flex-1 w-full max-w-6xl mx-auto px-4 py-4 md:p-8">
            <motion.div
              key={activeSection}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
            >
              {activeSection === 'home' ? (
                <DecisionHub
                  potions={potions}
                  combatStats={combatStats}
                  serverPreset={uiPrefs.serverPreset}
                  animatedCover={uiPrefs.animatedCover}
                  onToggleAnimatedCover={() =>
                    updateUiPrefs({ animatedCover: !uiPrefs.animatedCover })
                  }
                  onSelectVocation={handleSelectVocation}
                  onSelectServer={handleSelectServer}
                  onNavigate={handleNavigate}
                />
              ) : activeSection === 'potions' ? (
                <SuppliesLab
                  potions={potions}
                  onUpdatePotion={handleUpdatePotion}
                  onRemoveCustomPotion={handleRemoveCustomPotion}
                  onResetDefaults={handleResetDefaults}
                  onOpenNewPotionModal={() => setIsAddModalOpen(true)}
                  isSignedIn={Boolean(user)}
                  plan={plan}
                  simulations={simulations}
                  onSaveSimulation={handleSaveSimulation}
                  onDeleteSimulation={handleDeleteSimulation}
                  onRequireAuth={() => setIsVisitorPromptOpen(true)}
                  onOpenPlans={() => setIsPlansModalOpen(true)}
                />
              ) : activeSection === 'spells' ? (
                <SpellDamageCalculator
                  potions={potions}
                  stats={combatStats}
                  onChangeStats={writeCombatStatsToStorage}
                  onResetStats={handleResetCombatStats}
                  onOpenSources={() => handleNavigate('sources')}
                  isSignedIn={Boolean(user)}
                  plan={plan}
                  characters={characters}
                  activeCharacterSlot={activeCharacter.slotId}
                  currentCharacterPreview={currentCharacterPreview}
                  onSelectCharacter={handleSelectCharacter}
                  onRequestNewCharacter={handleRequestNewCharacter}
                  onRequestEditCharacter={handleRequestEditCharacter}
                  onRequestDeleteCharacter={handleDeleteCharacter}
                  onOpenPlans={() => setIsPlansModalOpen(true)}
                  simulations={simulations}
                  onSaveSimulation={handleSaveSimulation}
                  onDeleteSimulation={handleDeleteSimulation}
                  onRequireAuth={() => setIsVisitorPromptOpen(true)}
                />
              ) : activeSection === 'hunt' ? (
                <HuntEvaluator
                  potions={potions}
                  combatStats={combatStats}
                  onChangeCombatStats={writeCombatStatsToStorage}
                  onOpenCombat={() => handleNavigate('spells')}
                  isSignedIn={Boolean(user)}
                  plan={plan}
                  characters={characters}
                  activeCharacterSlot={activeCharacter.slotId}
                  currentCharacterPreview={currentCharacterPreview}
                  onSelectCharacter={handleSelectCharacter}
                  onRequestNewCharacter={handleRequestNewCharacter}
                  onRequestEditCharacter={handleRequestEditCharacter}
                  onRequestDeleteCharacter={handleDeleteCharacter}
                  onOpenPlans={() => setIsPlansModalOpen(true)}
                  simulations={simulations}
                  onSaveSimulation={handleSaveSimulation}
                  onDeleteSimulation={handleDeleteSimulation}
                  onRequireAuth={() => setIsVisitorPromptOpen(true)}
                />
              ) : (
                <CalculationSources />
              )}
            </motion.div>
          </main>

          {/* Quiet Footer (Desktop & Tablet) */}
          <footer className="hidden md:block border-t border-[var(--thl-border)] py-5">
            <div className="max-w-6xl mx-auto px-8 flex items-center justify-between gap-4 text-xs text-[var(--thl-text-muted)]">
              <span>
                {user ? dict.auth.footerCloudSave : dict.shell.footerLocalSave}
              </span>
              <div className="flex items-center gap-6">
                <button
                  type="button"
                  onClick={() => handleNavigate('sources')}
                  className="hover:text-[var(--thl-text)] transition-colors cursor-pointer"
                >
                  {dict.shell.footerSources}
                </button>
                <button
                  type="button"
                  onClick={handleResetDefaults}
                  className="hover:text-[var(--thl-text)] transition-colors cursor-pointer"
                >
                  {dict.shell.footerReset}
                </button>
              </div>
            </div>
          </footer>
        </div>

        {/* Fixed Mobile Bottom Tab Bar (5 Touch Targets >= 44px) */}
        <nav
          aria-label={dict.shell.bottomNavAria}
          className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-[var(--thl-sidebar)] border-t border-[var(--thl-border)] grid grid-cols-5 pb-[env(safe-area-inset-bottom)]"
        >
          {navItems.map(({ id, mobileLabel, Icon }) => {
            const isActive = activeSection === id;
            return (
              <button
                key={id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => handleNavigate(id)}
                className={`min-h-[56px] flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors duration-100 ${
                  isActive
                    ? 'text-[var(--thl-accent)] font-semibold'
                    : 'text-[var(--thl-text-muted)]'
                }`}
              >
                <Icon className="w-5 h-5" aria-hidden="true" />
                <span className="text-[11px] leading-none whitespace-nowrap">
                  {mobileLabel}
                </span>
              </button>
            );
          })}
        </nav>

        <AddCustomPotionModal
          isOpen={isAddModalOpen}
          onClose={() => setIsAddModalOpen(false)}
          onAddPotion={handleAddCustomPotion}
        />

        <VisitorAuthPromptModal
          isOpen={isVisitorPromptOpen}
          onClose={() => setIsVisitorPromptOpen(false)}
        />

        <PlansModal
          isOpen={isPlansModalOpen}
          onClose={() => setIsPlansModalOpen(false)}
          isSignedIn={Boolean(user)}
          plan={plan}
          charactersCount={characters.length}
          simulationsCount={simulations.length}
          onRequestSignIn={() => setShowLoginView(true)}
        />

        {charEditorState.character && (
          <CharacterEditorModal
            key={`${charEditorState.mode}-${charEditorState.character.slotId}-${charEditorState.isOpen ? 'open' : 'closed'}`}
            isOpen={charEditorState.isOpen}
            mode={charEditorState.mode}
            initialCharacter={charEditorState.character}
            onClose={() =>
              setCharEditorState((prev) => ({ ...prev, isOpen: false }))
            }
            onSave={handleSaveCharacterModal}
          />
        )}
      </div>
    </MotionConfig>
  );
}
