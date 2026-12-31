'use client';

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import Image from 'next/image';
import dynamic from 'next/dynamic';
import { MotionConfig, motion } from 'motion/react';
import {
  BarChart3,
  BookOpen,
  Check,
  ChevronDown,
  Cloud,
  Crown,
  Eclipse,
  ExternalLink,
  FlaskConical,
  Gem,
  Globe,
  Home,
  LineChart,
  LogIn,
  LogOut,
  Map as MapIcon,
  Moon,
  Palette,
  PanelLeft,
  Settings as SettingsIcon,
  Shield,
  ShieldCheck,
  Sun,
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
import {
  resolveAdminAccess,
  subscribeUserPlan,
  syncUserSubscriptionFromGrants,
} from '@/lib/firebase/adminService';
import {
  DEFAULT_POTIONS,
  type PotionItem,
  formatNumber,
} from '@/lib/potions';
import { AddCustomPotionModal } from '@/components/AddCustomPotionModal';

const SectionLoadingFallback = () => (
  <div
    aria-label="Loading section"
    className="flex min-h-[240px] items-center justify-center rounded-xl border border-[var(--thl-border)] bg-[var(--thl-surface)]/40"
  >
    <div className="h-6 w-6 animate-spin rounded-full border-2 border-[var(--thl-border)] border-t-[var(--thl-accent)]" />
  </div>
);

const LoginView = dynamic(
  () => import('@/components/LoginView').then((mod) => mod.LoginView),
  { ssr: false, loading: SectionLoadingFallback },
);
const SuppliesLab = dynamic(
  () => import('@/components/SuppliesLab').then((mod) => mod.SuppliesLab),
  { ssr: false, loading: SectionLoadingFallback },
);
const SpellDamageCalculator = dynamic(
  () =>
    import('@/components/SpellDamageCalculator').then(
      (mod) => mod.SpellDamageCalculator,
    ),
  { ssr: false, loading: SectionLoadingFallback },
);
const EquipmentBuilder = dynamic(
  () =>
    import('@/components/EquipmentBuilder').then((mod) => mod.EquipmentBuilder),
  { ssr: false, loading: SectionLoadingFallback },
);
const HuntEvaluator = dynamic(
  () => import('@/components/HuntEvaluator').then((mod) => mod.HuntEvaluator),
  { ssr: false, loading: SectionLoadingFallback },
);
const RealReportsHub = dynamic(
  () => import('@/components/RealReportsHub').then((mod) => mod.RealReportsHub),
  { ssr: false, loading: SectionLoadingFallback },
);
const CalculationSources = dynamic(
  () =>
    import('@/components/CalculationSources').then(
      (mod) => mod.CalculationSources,
    ),
  { ssr: false, loading: SectionLoadingFallback },
);
const SettingsView = dynamic(
  () => import('@/components/SettingsView').then((mod) => mod.SettingsView),
  { ssr: false, loading: SectionLoadingFallback },
);
const AdminPanel = dynamic(
  () => import('@/components/AdminPanel').then((mod) => mod.AdminPanel),
  { ssr: false, loading: SectionLoadingFallback },
);
import {
  COMBAT_ROTATION_DRAFT_EVENT,
  COMBAT_ROTATION_DRAFT_KEY,
  type RealHuntReport,
  formatDurationExact,
  normalizeHuntReport,
} from '@/lib/realReports';
import type { HuntRotationRecommendation } from '@/lib/creatures';
import {
  applySkillsToCombatStats,
  type SkillsCapture,
} from '@/lib/analyserImage';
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
  TEMP_REPORT_TTL_MS,
  pickOldestReport,
} from '@/lib/reportOverflow';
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
const REAL_REPORTS_STORAGE_KEY = 'thl-real-reports-v1';
const REAL_REPORTS_STORAGE_EVENT = 'thl-real-reports-storage';
const HUNT_DRAFT_KEY = 'thl-hunt-draft-v1';
const HUNT_DRAFT_EVENT = 'thl-hunt-draft-storage';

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

function subscribeNoop() {
  return () => {};
}

interface DevLinksInfo {
  devOrigin: string;
  preOrigin: string;
  inIframe: boolean;
}

function getDevLinksSnapshot(): string | null {
  if (typeof window === 'undefined') return null;
  const { protocol, hostname, port } = window.location;
  if (!/^ais-dev-/i.test(hostname)) return null;
  const portPart = port ? `:${port}` : '';
  const devOrigin = `${protocol}//${hostname}${portPart}`;
  const preHost = hostname.replace(/^ais-dev-/i, 'ais-pre-');
  const preOrigin = `${protocol}//${preHost}${portPart}`;
  let inIframe = false;
  try {
    inIframe = window.self !== window.top;
  } catch {
    inIframe = true;
  }
  const info: DevLinksInfo = { devOrigin, preOrigin, inIframe };
  return JSON.stringify(info);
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
  labelKey:
    | 'navHome'
    | 'navSupplies'
    | 'navSpells'
    | 'navEquipment'
    | 'navHunt'
    | 'navReports'
    | 'navSources'
    | 'navSettings';
  mobileLabelKey:
    | 'navHome'
    | 'navSupplies'
    | 'navSpellsMobile'
    | 'navEquipmentMobile'
    | 'navHuntMobile'
    | 'navReportsMobile'
    | 'navSources'
    | 'navSettings';
  topTitleKey:
    | 'topHub'
    | 'topSupplies'
    | 'topSpells'
    | 'topEquipment'
    | 'topHunt'
    | 'topReports'
    | 'topSources'
    | 'topSettings';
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
    id: 'equipment',
    labelKey: 'navEquipment',
    mobileLabelKey: 'navEquipmentMobile',
    topTitleKey: 'topEquipment',
    Icon: Shield,
  },
  {
    id: 'hunt',
    labelKey: 'navHunt',
    mobileLabelKey: 'navHuntMobile',
    topTitleKey: 'topHunt',
    Icon: MapIcon,
  },
  {
    id: 'reports',
    labelKey: 'navReports',
    mobileLabelKey: 'navReportsMobile',
    topTitleKey: 'topReports',
    Icon: BarChart3,
  },
  {
    id: 'sources',
    labelKey: 'navSources',
    mobileLabelKey: 'navSources',
    topTitleKey: 'topSources',
    Icon: BookOpen,
  },
  {
    id: 'settings',
    labelKey: 'navSettings',
    mobileLabelKey: 'navSettings',
    topTitleKey: 'topSettings',
    Icon: SettingsIcon,
  },
];

export function PotionLabWorkspace() {
  const { locale, setLocale, dict, formatMsg } = useI18n();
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

  const storedReportsRaw = useSyncExternalStore(
    (cb) => subscribeKey(REAL_REPORTS_STORAGE_EVENT, cb),
    () => getLocalStorageSnapshot(REAL_REPORTS_STORAGE_KEY),
    getServerNullSnapshot,
  );

  const devLinksRaw = useSyncExternalStore(
    subscribeNoop,
    getDevLinksSnapshot,
    getServerNullSnapshot,
  );

  const devLinks = useMemo<DevLinksInfo | null>(() => {
    if (!devLinksRaw) return null;
    try {
      return JSON.parse(devLinksRaw) as DevLinksInfo;
    } catch {
      return null;
    }
  }, [devLinksRaw]);

  const potions = useMemo<PotionItem[]>(() => {
    if (!storedRaw) return DEFAULT_POTIONS;
    try {
      const parsed = JSON.parse(storedRaw) as PotionItem[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        const defaultsById = new Map(DEFAULT_POTIONS.map((d) => [d.id, d]));
        return parsed.map((item) => {
          if (item.isCustom) return item;
          const builtin = defaultsById.get(item.id);
          if (!builtin) return item;
          return {
            ...item,
            vocations: builtin.vocations,
            vocationTags: builtin.vocationTags,
          };
        });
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

  const localRealReports = useMemo<RealHuntReport[]>(() => {
    if (!storedReportsRaw) return [];
    try {
      const parsed = JSON.parse(storedReportsRaw) as RealHuntReport[];
      if (Array.isArray(parsed)) {
        return parsed.filter((r) => r && typeof r === 'object' && Boolean(r.id));
      }
    } catch {
      // Fallback
    }
    return [];
  }, [storedReportsRaw]);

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
  const [isAdminState, setIsAdminState] = useState(false);
  const [planState, setPlanState] = useState<SubscriptionPlan>(DEFAULT_FREE_PLAN);
  const [charactersState, setCharactersState] = useState<CharacterProfile[]>([]);
  const [activeCharacterSlotState, setActiveCharacterSlotState] = useState<string>('slot_1');
  const [simulationsState, setSimulationsState] = useState<SavedSimulation[]>([]);
  const [temporaryRealReportState, setTemporaryRealReportState] = useState<{
    uid: string;
    report: RealHuntReport;
    expiresAtMs: number;
  } | null>(null);
  const [temporaryReportExpired, setTemporaryReportExpired] = useState(false);
  const [skillsToast, setSkillsToast] = useState<string | null>(null);
  const skillsToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return () => {
      if (skillsToastTimerRef.current) {
        clearTimeout(skillsToastTimerRef.current);
      }
    };
  }, []);

  const isCloudMatched = Boolean(uid && cloudUid === uid);
  const isAdmin = Boolean(isCloudMatched && isAdminState && user?.emailVerified);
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
  const activeTemporaryReportEntry = useMemo(
    () =>
      isCloudMatched && uid && temporaryRealReportState?.uid === uid
        ? temporaryRealReportState
        : null,
    [isCloudMatched, uid, temporaryRealReportState],
  );

  const [isVisitorPromptOpen, setIsVisitorPromptOpen] = useState(false);
  const [isPlansModalOpen, setIsPlansModalOpen] = useState(false);
  const [initialPromoCode, setInitialPromoCode] = useState('');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const rawPromo = params.get('promo');
    if (!rawPromo) return;
    const cleaned = rawPromo.trim().toUpperCase().slice(0, 32);
    if (!/^[A-Z0-9_-]{4,32}$/.test(cleaned)) return;
    params.delete('promo');
    const nextSearch = params.toString();
    const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
    window.history.replaceState({}, '', nextUrl);
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      setInitialPromoCode(cleaned);
      setIsPlansModalOpen(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);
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
  const [isDesktopPrefsOpen, setIsDesktopPrefsOpen] = useState(false);
  const [isMobilePrefsOpen, setIsMobilePrefsOpen] = useState(false);
  const [isMobileAccountOpen, setIsMobileAccountOpen] = useState(false);

  const desktopPrefsRef = useRef<HTMLDivElement>(null);
  const mobilePrefsRef = useRef<HTMLDivElement>(null);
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

  // Close preferences and account dropdowns on outside click or Escape
  useEffect(() => {
    const handlePointerDown = (e: MouseEvent) => {
      if (
        desktopPrefsRef.current &&
        !desktopPrefsRef.current.contains(e.target as Node)
      ) {
        setIsDesktopPrefsOpen(false);
      }
      if (
        mobilePrefsRef.current &&
        !mobilePrefsRef.current.contains(e.target as Node)
      ) {
        setIsMobilePrefsOpen(false);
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
        setIsDesktopPrefsOpen(false);
        setIsMobilePrefsOpen(false);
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
    let unsubscribePlan: (() => void) | undefined;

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

        // Fetch subscription plan (with email grant sync), admin status, characters, and simulations in parallel
        const [userPlan, hasAdminAccess, loadedChars, loadedSims] =
          await Promise.all([
            syncUserSubscriptionFromGrants(user),
            resolveAdminAccess(user),
            loadUserCharacters(uid),
            loadUserSimulations(uid),
          ]);

        if (cancelled) return;

        const ensuredChars =
          userPlan.maxCharacters >= 1
            ? await ensureStarterCharacterOnLogin(
                uid,
                loadedChars,
                result.merged.combatStats,
                result.merged.uiPrefs.serverPreset,
              )
            : loadedChars;

        if (cancelled) return;

        // Migrate a visitor's single local report once if their cloud report slots are still empty
        let reconciledSims = loadedSims;
        const hasCloudReports = loadedSims.some((s) => s.tool === 'reports');
        if (!hasCloudReports && userPlan.maxSimsPerTool >= 1) {
          try {
            const rawLocalReps = getLocalStorageSnapshot(REAL_REPORTS_STORAGE_KEY);
            if (rawLocalReps) {
              const parsedLocalReps = JSON.parse(rawLocalReps) as RealHuntReport[];
              const firstVisitorRep = Array.isArray(parsedLocalReps)
                ? parsedLocalReps.find((r) => r && typeof r === 'object' && Boolean(r.id))
                : undefined;
              if (firstVisitorRep) {
                const norm = normalizeHuntReport(firstVisitorRep);
                const summary = `${formatDurationExact(firstVisitorRep.durationSeconds)} · ${Math.round(norm.dpsAvgReal)} DPS`;
                const activeCharForMigration =
                  ensuredChars.find(
                    (c) => c.slotId === (result.merged.activeCharacterSlot || 'slot_1'),
                  ) ?? ensuredChars[0];
                const createdMigration = await saveSimulationSlot(
                  uid,
                  {
                    simId: 'reports_1',
                    tool: 'reports',
                    slotIndex: 1,
                    title: firstVisitorRep.title,
                    characterSlotId: activeCharForMigration?.slotId ?? 'slot_1',
                    characterName: activeCharForMigration?.name ?? '',
                    summaryMetric: summary,
                    payload: firstVisitorRep,
                  },
                  true,
                );
                reconciledSims = [...loadedSims, createdMigration];
                writeJsonToStorage(
                  REAL_REPORTS_STORAGE_KEY,
                  REAL_REPORTS_STORAGE_EVENT,
                  [],
                );
              }
            }
          } catch (migrationErr) {
            console.error('Visitor report migration failed:', migrationErr);
          }
        }

        if (cancelled) return;

        setCloudUid(uid);
        setIsAdminState(hasAdminAccess);
        setPlanState(userPlan);
        setCharactersState(ensuredChars);
        setSimulationsState(reconciledSims);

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

        unsubscribePlan = subscribeUserPlan(uid, (nextPlan) => {
          if (cancelled) return;
          setPlanState(nextPlan);
        });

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
      if (unsubscribePlan) {
        unsubscribePlan();
      }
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
    if (section === 'admin' && !isAdmin) {
      setActiveSection('home');
      return;
    }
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
    setIsAdminState(false);
    setPlanState(DEFAULT_FREE_PLAN);
    setCharactersState([]);
    setSimulationsState([]);
    setActiveCharacterSlotState('slot_1');
    setActiveSection((prev) => (prev === 'admin' ? 'home' : prev));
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

  const handleApplySkillsToCharacter = async (
    slotId: string | null,
    capture: SkillsCapture,
  ) => {
    const showSkillsToast = (message: string) => {
      setSkillsToast(message);
      if (skillsToastTimerRef.current) {
        clearTimeout(skillsToastTimerRef.current);
      }
      skillsToastTimerRef.current = setTimeout(() => {
        setSkillsToast(null);
      }, 4500);
    };

    const target = slotId
      ? charactersState.find((c) => c.slotId === slotId) ?? null
      : null;

    if (!target) {
      const result = applySkillsToCombatStats(capture, combatStats);
      const changedLabels: string[] = [];
      if (result.next.level !== combatStats.level)
        changedLabels.push(dict.reports.printSkillsFieldLabels.level);
      if (result.next.magicLevel !== combatStats.magicLevel)
        changedLabels.push(dict.reports.printSkillsFieldLabels.magicLevel);
      if (result.next.meleeSkill !== combatStats.meleeSkill)
        changedLabels.push(dict.reports.printSkillsFieldLabels.meleeSkill);
      if (result.next.distanceSkill !== combatStats.distanceSkill)
        changedLabels.push(dict.reports.printSkillsFieldLabels.distanceSkill);
      if (result.next.critChancePct !== combatStats.critChancePct)
        changedLabels.push(dict.reports.printSkillsFieldLabels.critChancePct);
      if (result.next.critExtraDmgPct !== combatStats.critExtraDmgPct)
        changedLabels.push(dict.reports.printSkillsFieldLabels.critExtraDmgPct);
      if (changedLabels.length === 0) return;
      writeCombatStatsToStorage(result.next, true);
      showSkillsToast(
        formatMsg(dict.reports.printSkillsUpdatedToast, {
          charName: dict.reports.charPickerTargetLabel,
          fields: changedLabels.join(', '),
        }),
      );
      return;
    }

    const baseStats = applyCharacterToCombatStats(target, combatStats);
    const result = applySkillsToCombatStats(capture, baseStats);
    const changedLabels: string[] = [];
    if (result.next.level !== target.level)
      changedLabels.push(dict.reports.printSkillsFieldLabels.level);
    if (result.next.magicLevel !== target.magicLevel)
      changedLabels.push(dict.reports.printSkillsFieldLabels.magicLevel);
    if (result.next.meleeSkill !== target.meleeSkill)
      changedLabels.push(dict.reports.printSkillsFieldLabels.meleeSkill);
    if (result.next.distanceSkill !== target.distanceSkill)
      changedLabels.push(dict.reports.printSkillsFieldLabels.distanceSkill);
    if (result.next.critChancePct !== target.critChancePct)
      changedLabels.push(dict.reports.printSkillsFieldLabels.critChancePct);
    if (result.next.critExtraDmgPct !== target.critExtraDmgPct)
      changedLabels.push(dict.reports.printSkillsFieldLabels.critExtraDmgPct);
    if (changedLabels.length === 0) return;

    const updatedProfile: CharacterProfile = {
      ...target,
      level: result.next.level,
      magicLevel: result.next.magicLevel,
      meleeSkill: result.next.meleeSkill,
      distanceSkill: result.next.distanceSkill,
      critChancePct: result.next.critChancePct,
      critExtraDmgPct: result.next.critExtraDmgPct,
    };

    setCharactersState((prev) =>
      prev.map((c) => (c.slotId === updatedProfile.slotId ? updatedProfile : c)),
    );
    if (target.slotId === activeCharacterSlot) {
      writeCombatStatsToStorage(result.next, true);
    }
    if (uid) {
      try {
        await saveCharacterSlot(uid, updatedProfile, false);
      } catch (err) {
        console.warn('Falha ao persistir atualização de Skills:', err);
      }
    }
    showSkillsToast(
      formatMsg(dict.reports.printSkillsUpdatedToast, {
        charName: updatedProfile.name,
        fields: changedLabels.join(', '),
      }),
    );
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

  // Automatically expire the temporary non-persisted report after TEMP_REPORT_TTL_MS
  useEffect(() => {
    if (!activeTemporaryReportEntry) return;
    const remainingMs = activeTemporaryReportEntry.expiresAtMs - Date.now();
    const timeoutId = window.setTimeout(
      () => {
        setTemporaryRealReportState(null);
        setTemporaryReportExpired(true);
      },
      Math.max(0, remainingMs),
    );
    return () => window.clearTimeout(timeoutId);
  }, [activeTemporaryReportEntry]);

  const savedRealReports = useMemo<RealHuntReport[]>(() => {
    if (!isCloudMatched) {
      return [...localRealReports]
        .sort((a, b) => b.createdAtMs - a.createdAtMs)
        .slice(0, 1);
    }
    const cloudList: RealHuntReport[] = [];
    for (const sim of simulations) {
      if (sim.tool === 'reports') {
        const rep = sim.payload as RealHuntReport;
        if (rep && rep.id) {
          cloudList.push(rep);
        }
      }
    }
    return cloudList.sort((a, b) => b.createdAtMs - a.createdAtMs);
  }, [isCloudMatched, simulations, localRealReports]);

  const realReports = useMemo<RealHuntReport[]>(() => {
    if (!activeTemporaryReportEntry) {
      return savedRealReports;
    }
    return [
      activeTemporaryReportEntry.report,
      ...savedRealReports.filter(
        (r) => r.id !== activeTemporaryReportEntry.report.id,
      ),
    ].sort((a, b) => b.createdAtMs - a.createdAtMs);
  }, [savedRealReports, activeTemporaryReportEntry]);

  const handleCreateRealReport = (report: RealHuntReport) => {
    if (!uid) {
      if (realReports.length >= 1) {
        setIsVisitorPromptOpen(true);
        return;
      }
      writeJsonToStorage(
        REAL_REPORTS_STORAGE_KEY,
        REAL_REPORTS_STORAGE_EVENT,
        [report],
      );
      return;
    }

    const cloudReportSims = simulations.filter((s) => s.tool === 'reports');
    if (cloudReportSims.length < plan.maxSimsPerTool) {
      const occupiedForTool = cloudReportSims.map((s) => s.slotIndex);
      const nextIdx = getNextAvailableSimSlotIndex(
        occupiedForTool,
        plan.maxSimsPerTool,
      );
      if (nextIdx !== null) {
        const norm = normalizeHuntReport(report);
        const summary = `${formatDurationExact(report.durationSeconds)} · ${Math.round(norm.dpsAvgReal)} DPS`;
        const simId = `reports_${nextIdx}`;
        const optimisticSim: SavedSimulation = {
          simId,
          tool: 'reports',
          slotIndex: nextIdx,
          title: report.title,
          characterSlotId: activeCharacter.slotId,
          characterName: activeCharacter.name,
          summaryMetric: summary,
          payload: report,
          updatedAtMs: Date.now(),
        };
        setSimulationsState((prev) =>
          [...prev.filter((s) => s.simId !== simId), optimisticSim].sort(
            (a, b) => a.slotIndex - b.slotIndex,
          ),
        );
        void saveSimulationSlot(
          uid,
          {
            simId,
            tool: 'reports',
            slotIndex: nextIdx,
            title: report.title,
            characterSlotId: activeCharacter.slotId,
            characterName: activeCharacter.name,
            summaryMetric: summary,
            payload: report,
          },
          true,
        )
          .then((created) => {
            setSimulationsState((prev) =>
              prev
                .map((s) => (s.simId === created.simId ? created : s))
                .sort((a, b) => a.slotIndex - b.slotIndex),
            );
          })
          .catch((err) => {
            console.error('Real report cloud save failed:', err);
          });
        return;
      }
    }

    // Saved quota is full for a logged-in user: the NEWEST report always takes the
    // saved slot of the OLDEST one (same slot, payload update).
    //  - Free: the displaced oldest report moves to memory only (never persisted)
    //    for TEMP_REPORT_TTL_MS. A report already on that countdown is discarded
    //    instantly (ADR-09).
    //  - Pro/Elite: the displaced oldest report is simply replaced (the UI asks
    //    for confirmation first); there is no countdown.
    const oldestSavedReport = pickOldestReport(
      cloudReportSims
        .map((s) => s.payload as RealHuntReport | undefined)
        .filter((r): r is RealHuntReport => Boolean(r && r.id)),
    );
    const oldestSim = oldestSavedReport
      ? cloudReportSims.find(
          (s) =>
            (s.payload as RealHuntReport | undefined)?.id ===
            oldestSavedReport.id,
        )
      : undefined;
    if (!oldestSim || !oldestSavedReport) {
      setIsPlansModalOpen(true);
      return;
    }

    const previousTemporaryState = temporaryRealReportState;
    const norm = normalizeHuntReport(report);
    const summary = `${formatDurationExact(report.durationSeconds)} · ${Math.round(norm.dpsAvgReal)} DPS`;
    const replacedSim: SavedSimulation = {
      ...oldestSim,
      title: report.title,
      characterSlotId: activeCharacter.slotId,
      characterName: activeCharacter.name,
      summaryMetric: summary,
      payload: report,
      updatedAtMs: Date.now(),
    };

    setSimulationsState((prev) =>
      prev.map((s) => (s.simId === oldestSim.simId ? replacedSim : s)),
    );
    if (plan.tier === 'free') {
      setTemporaryReportExpired(false);
      setTemporaryRealReportState({
        uid,
        report: oldestSavedReport,
        expiresAtMs: Date.now() + TEMP_REPORT_TTL_MS,
      });
    }

    void saveSimulationSlot(
      uid,
      {
        ...oldestSim,
        title: report.title,
        characterSlotId: activeCharacter.slotId,
        characterName: activeCharacter.name,
        summaryMetric: summary,
        payload: report,
      },
      false,
    )
      .then((saved) => {
        setSimulationsState((prev) =>
          prev.map((s) => (s.simId === saved.simId ? saved : s)),
        );
      })
      .catch((err) => {
        console.error('Real report cloud replace failed:', err);
        // Roll back so the user does not lose the displaced report on a failed save.
        setSimulationsState((prev) =>
          prev.map((s) => (s.simId === oldestSim.simId ? oldestSim : s)),
        );
        if (plan.tier === 'free') {
          setTemporaryRealReportState(previousTemporaryState);
        }
      });
  };

  const handleUpdateRealReport = (updated: RealHuntReport) => {
    if (!uid) {
      let currentLocal = localRealReports;
      try {
        const raw = getLocalStorageSnapshot(REAL_REPORTS_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : null;
        if (Array.isArray(parsed)) {
          currentLocal = parsed as RealHuntReport[];
        }
      } catch {
        // Fallback to memoized localRealReports
      }
      const nextLocal = currentLocal.map((r) =>
        r.id === updated.id ? updated : r,
      );
      writeJsonToStorage(
        REAL_REPORTS_STORAGE_KEY,
        REAL_REPORTS_STORAGE_EVENT,
        nextLocal,
      );
      return;
    }

    if (activeTemporaryReportEntry?.report.id === updated.id) {
      setTemporaryRealReportState((prev) =>
        prev && prev.uid === uid ? { ...prev, report: updated } : prev,
      );
      return;
    }

    const cloudSim = simulations.find(
      (s) =>
        s.tool === 'reports' &&
        (s.payload as RealHuntReport | undefined)?.id === updated.id,
    );
    if (cloudSim) {
      const norm = normalizeHuntReport(updated);
      const summary = `${formatDurationExact(updated.durationSeconds)} · ${Math.round(norm.dpsAvgReal)} DPS`;
      const targetSlotId =
        updated.characterSlotId ?? cloudSim.characterSlotId ?? activeCharacter.slotId;
      const targetCharName =
        updated.characterName ?? cloudSim.characterName ?? activeCharacter.name;
      setSimulationsState((prev) =>
        prev.map((s) =>
          s.simId === cloudSim.simId
            ? {
                ...s,
                title: updated.title,
                characterSlotId: targetSlotId,
                characterName: targetCharName,
                summaryMetric: summary,
                payload: updated,
                updatedAtMs: Date.now(),
              }
            : s,
        ),
      );
      void saveSimulationSlot(
        uid,
        {
          ...cloudSim,
          title: updated.title,
          characterSlotId: targetSlotId,
          characterName: targetCharName,
          summaryMetric: summary,
          payload: updated,
        },
        false,
      )
        .then((saved) => {
          setSimulationsState((prev) =>
            prev.map((s) => (s.simId === saved.simId ? saved : s)),
          );
        })
        .catch((err) => {
          console.error('Real report cloud update failed:', err);
        });
    }
  };

  const handleDeleteRealReport = (reportId: string) => {
    if (!uid) {
      const nextLocal = localRealReports.filter((r) => r.id !== reportId);
      writeJsonToStorage(
        REAL_REPORTS_STORAGE_KEY,
        REAL_REPORTS_STORAGE_EVENT,
        nextLocal,
      );
      return;
    }

    if (activeTemporaryReportEntry?.report.id === reportId) {
      setTemporaryRealReportState(null);
      return;
    }

    const cloudSim = simulations.find(
      (s) =>
        s.tool === 'reports' &&
        (s.payload as RealHuntReport | undefined)?.id === reportId,
    );
    if (cloudSim) {
      setSimulationsState((prev) =>
        prev.filter((s) => s.simId !== cloudSim.simId),
      );
      void deleteSimulationSlot(uid, cloudSim.simId).catch((err) => {
        console.error('Real report cloud delete failed:', err);
      });
    }
  };

  const handleApplyReportToHunt = (report: RealHuntReport) => {
    const m = normalizeHuntReport(report);
    let existingCap = 3200;
    let existingPotion =
      combatStats.referenceManaPotionId || 'great-mana-potion';
    let existingLinkedCombatSimId: string | undefined;
    try {
      const rawDraft = getLocalStorageSnapshot(HUNT_DRAFT_KEY);
      if (rawDraft) {
        const parsedDraft = JSON.parse(rawDraft) as {
          availableCapOz?: number;
          supplyPotionId?: string;
          linkedCombatSimId?: string;
        };
        if (typeof parsedDraft.availableCapOz === 'number') {
          existingCap = parsedDraft.availableCapOz;
        }
        if (typeof parsedDraft.supplyPotionId === 'string') {
          existingPotion = parsedDraft.supplyPotionId;
        }
        if (typeof parsedDraft.linkedCombatSimId === 'string') {
          existingLinkedCombatSimId = parsedDraft.linkedCombatSimId;
        }
      }
    } catch {
      // Ignore draft parse errors
    }

    writeJsonToStorage(HUNT_DRAFT_KEY, HUNT_DRAFT_EVENT, {
      presetId: 'custom',
      huntName: report.title.slice(0, 60),
      grossXpPerHourKk: Number(m.xpPerHourKkReal.toFixed(2)),
      grossLootPerHourGp: Math.round(m.lootPerHourReal),
      extraCostPerHourGp: Math.round(m.suppliesPerHourReal),
      huntMinutes: Math.max(10, Math.round(report.durationSeconds / 60)),
      availableCapOz: existingCap,
      supplyPotionId: existingPotion,
      linkedCombatSimId: report.linkedCombatSimId ?? existingLinkedCombatSimId,
    });
    handleNavigate('hunt');
  };

  const handleApplyCombatSuggestion = (rec: HuntRotationRecommendation) => {
    const isRubinOt = uiPrefs.serverPreset === 'rubinot';
    writeJsonToStorage(
      COMBAT_ROTATION_DRAFT_KEY,
      COMBAT_ROTATION_DRAFT_EVENT,
      {
        vocation: combatStats.vocation,
        rotationMode: rec.rotationMode,
        humanDelaySec: 0,
        creaturePresetId: '',
        manualRtcState: {
          isRubinOt,
          spellSlots: rec.suggestedSpellSlots,
          runeSlots: rec.suggestedRuneSlots,
        },
      },
    );
    writeCombatStatsToStorage({
      ...combatStats,
      monsterMitigationPct: rec.weightedMitigationPct,
      elementSensitivities: { ...rec.weightedElements },
      ...(combatStats.vocation === 'ek' && rec.suggestedKnightWeaponElement
        ? {
            knightWeaponMode:
              combatStats.knightWeaponMode === 'physical'
                ? 'elemental-100'
                : combatStats.knightWeaponMode,
            knightWeaponElement: rec.suggestedKnightWeaponElement,
          }
        : {}),
    });
    handleNavigate('spells');
  };

  const safeActiveSection: WorkspaceSection =
    activeSection === 'admin' && !isAdmin ? 'home' : activeSection;

  const navItems = useMemo(() => {
    const base = NAV_CONFIG.map((item) => ({
      ...item,
      label: dict.shell[item.labelKey],
      mobileLabel: dict.shell[item.mobileLabelKey],
      topTitle: dict.shell[item.topTitleKey],
    }));
    if (isAdmin) {
      base.push({
        id: 'admin',
        labelKey: 'navSources',
        mobileLabelKey: 'navSources',
        topTitleKey: 'topSources',
        label: dict.shell.navAdmin,
        mobileLabel: dict.shell.navAdmin,
        topTitle: dict.shell.topAdmin,
        Icon: ShieldCheck,
      });
    }
    return base;
  }, [dict.shell, isAdmin]);

  const mobileNavItems = useMemo(
    () =>
      navItems.filter(
        (item) =>
          item.id !== 'sources' &&
          item.id !== 'settings' &&
          item.id !== 'admin',
      ),
    [navItems],
  );

  const activeNavMeta =
    navItems.find((n) => n.id === safeActiveSection) ?? navItems[0];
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
  const renderThemeIcon = (themeId: ThemeId, className = 'w-4 h-4 shrink-0') => {
    switch (themeId) {
      case 'obsidian-gold':
        return (
          <Gem
            className={className}
            style={{ color: '#D4A24C' }}
            aria-hidden="true"
          />
        );
      case 'midnight-slate':
        return (
          <Moon
            className={className}
            style={{ color: '#38BDF8' }}
            aria-hidden="true"
          />
        );
      case 'amoled-black':
        return (
          <Eclipse
            className={className}
            style={{ color: currentTheme.isDark ? '#E2E8F0' : '#0F172A' }}
            aria-hidden="true"
          />
        );
      case 'clean-daylight':
        return (
          <Sun
            className={className}
            style={{ color: '#F59E0B' }}
            aria-hidden="true"
          />
        );
    }
  };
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
                const isActive = safeActiveSection === id;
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

          {/* Active Profile Summary & Dev Shortcut in Sidebar Footer */}
          {!uiPrefs.sidebarCollapsed ? (
            <div className="flex flex-col gap-3">
              {devLinks && (
                <div className="flex flex-col gap-1.5">
                  {devLinks.inIframe && (
                    <a
                      href={devLinks.devOrigin}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={dict.shell.openDevExternalShortcutTitle}
                      className="flex items-center justify-between gap-2 min-h-[40px] px-3 rounded-lg border border-dashed border-[var(--thl-accent)]/40 bg-[var(--thl-card)]/60 hover:bg-[var(--thl-card)] hover:border-[var(--thl-accent)] text-xs font-medium text-[var(--thl-accent)] transition-colors duration-100"
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span className="truncate">
                          {dict.shell.openDevExternalShortcut}
                        </span>
                      </span>
                      <span className="font-mono text-[10px] opacity-80 shrink-0">
                        DEV
                      </span>
                    </a>
                  )}
                  <a
                    href={devLinks.preOrigin}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={dict.shell.openPreShortcutTitle}
                    className={`flex items-center justify-between gap-2 px-3 rounded-lg border border-dashed transition-colors duration-100 ${
                      devLinks.inIframe
                        ? 'min-h-[32px] border-[var(--thl-border)] bg-transparent hover:bg-[var(--thl-card)] hover:border-[var(--thl-accent)]/60 text-[11px] text-[var(--thl-text-muted)] hover:text-[var(--thl-accent)]'
                        : 'min-h-[40px] border-[var(--thl-accent)]/40 bg-[var(--thl-card)]/60 hover:bg-[var(--thl-card)] hover:border-[var(--thl-accent)] text-xs font-medium text-[var(--thl-accent)]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">{dict.shell.openPreShortcut}</span>
                    </span>
                    <span className="font-mono text-[10px] opacity-80 shrink-0">
                      PRE
                    </span>
                  </a>
                </div>
              )}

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

                <div className="flex items-center gap-2 min-w-0">
                  <div className="relative w-6 h-6 rounded overflow-hidden border border-[var(--thl-accent)]/60 shrink-0 bg-[var(--thl-bg)]">
                    <Image
                      src={VOCATION_META[combatStats.vocation].iconSrc}
                      alt={VOCATION_META[combatStats.vocation].label}
                      fill
                      sizes="24px"
                      unoptimized
                      className="object-cover"
                    />
                  </div>
                  <span className="font-mono text-xs font-medium tabular-nums text-[var(--thl-text)] block truncate">
                    {user ? activeCharacter.name : activeVocShort} ·{' '}
                    {serverDisplayLabel}
                  </span>
                </div>

                {/* Quick Plan & Character Quota Row */}
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-mono font-semibold text-[var(--thl-accent)]">
                    {!user || plan.tier === 'visitor'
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
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2.5">
              {devLinks && (
                <a
                  href={devLinks.inIframe ? devLinks.devOrigin : devLinks.preOrigin}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={
                    devLinks.inIframe
                      ? dict.shell.openDevExternalShortcutTitle
                      : dict.shell.openPreShortcutTitle
                  }
                  aria-label={
                    devLinks.inIframe
                      ? dict.shell.openDevExternalShortcut
                      : dict.shell.openPreShortcut
                  }
                  className="w-11 h-11 mx-auto rounded-xl border border-dashed border-[var(--thl-accent)]/40 bg-[var(--thl-card)]/60 hover:bg-[var(--thl-card)] hover:border-[var(--thl-accent)] text-[var(--thl-accent)] flex items-center justify-center transition-colors duration-100"
                >
                  <ExternalLink className="w-4 h-4" aria-hidden="true" />
                </a>
              )}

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
            </div>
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
                  {safeActiveSection === 'home'
                    ? 'Tibia HuntLab'
                    : activeNavMeta.label}
                </span>
                <span className="text-xs text-[var(--thl-text-muted)] block leading-tight truncate">
                  {serverDisplayLabel}
                </span>
              </div>
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              {/* Mobile Unified Language & Theme Selector */}
              <div className="relative" ref={mobilePrefsRef}>
                <button
                  type="button"
                  aria-label={`${dict.shell.changeLanguage} · ${dict.shell.changeTheme}`}
                  title={`${currentLocaleOption.label} · ${currentTheme.label}`}
                  aria-expanded={isMobilePrefsOpen}
                  onClick={() => {
                    setIsMobilePrefsOpen((v) => !v);
                    setIsMobileAccountOpen(false);
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 min-w-[44px] h-[44px] px-2.5 rounded-lg border text-[var(--thl-text)] cursor-pointer transition-colors ${
                    isMobilePrefsOpen
                      ? 'bg-[var(--thl-card-high)] border-[var(--thl-accent)]'
                      : 'bg-[var(--thl-card)] border-[var(--thl-border)] hover:border-[var(--thl-accent)]'
                  }`}
                >
                  <Globe
                    className="w-4 h-4 text-[var(--thl-accent)] shrink-0"
                    aria-hidden="true"
                  />
                  <span className="font-mono text-[11px] font-semibold">
                    {currentLocaleOption.shortLabel}
                  </span>
                  {renderThemeIcon(currentTheme.id, 'w-4 h-4 shrink-0')}
                </button>

                {isMobilePrefsOpen && (
                  <div className="absolute right-0 mt-1.5 w-60 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-2 z-40 shadow-xl">
                    <div className="px-1.5 pb-1.5 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--thl-text-muted)]">
                        <Globe className="w-3.5 h-3.5 text-[var(--thl-accent)]" aria-hidden="true" />
                        {dict.settings.languageLabel}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {LOCALE_OPTIONS.map((opt) => {
                        const active = locale === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            aria-pressed={active}
                            title={opt.label}
                            onClick={() => handleChangeLocale(opt.id)}
                            className={`min-h-[40px] px-2 rounded-lg text-xs font-mono font-semibold cursor-pointer transition-colors ${
                              active
                                ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)]'
                                : 'bg-[var(--thl-bg)] text-[var(--thl-text)] hover:bg-[var(--thl-card-high)] border border-[var(--thl-border)]'
                            }`}
                          >
                            {opt.shortLabel}
                          </button>
                        );
                      })}
                    </div>
                    <p className="px-1.5 pt-1 text-[11px] text-[var(--thl-text-muted)] truncate">
                      {currentLocaleOption.label}
                    </p>

                    <div className="my-2 border-t border-[var(--thl-border)]" />

                    <div className="px-1.5 pb-1.5 flex items-center gap-1.5">
                      <Palette className="w-3.5 h-3.5 text-[var(--thl-accent)]" aria-hidden="true" />
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--thl-text-muted)]">
                        {dict.settings.themeLabel}
                      </span>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      {THEME_OPTIONS.map((opt) => {
                        const active = currentTheme.id === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => updateUiPrefs({ theme: opt.id })}
                            className={`w-full min-h-[42px] flex items-center justify-between gap-2 px-2.5 rounded-lg text-left text-[13px] cursor-pointer transition-colors ${
                              active
                                ? 'bg-[var(--thl-card-high)] text-[var(--thl-accent)] font-semibold'
                                : 'text-[var(--thl-text)] hover:bg-[var(--thl-card-high)]'
                            }`}
                          >
                            <span className="inline-flex items-center gap-2 min-w-0 truncate">
                              {renderThemeIcon(opt.id, 'w-4 h-4 shrink-0')}
                              <span className="truncate">{getThemeDropdownLabel(opt)}</span>
                            </span>
                            {active && (
                              <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Mobile Settings Button */}
              <button
                type="button"
                aria-label={dict.shell.navSettings}
                aria-current={safeActiveSection === 'settings' ? 'page' : undefined}
                onClick={() => {
                  setIsMobilePrefsOpen(false);
                  setIsMobileAccountOpen(false);
                  handleNavigate('settings');
                }}
                className={`inline-flex items-center justify-center w-[44px] h-[44px] rounded-lg border cursor-pointer transition-colors ${
                  safeActiveSection === 'settings'
                    ? 'bg-[var(--thl-card-high)] border-[var(--thl-accent)] text-[var(--thl-accent)]'
                    : 'bg-[var(--thl-card)] border-[var(--thl-border)] text-[var(--thl-text)]'
                }`}
              >
                <SettingsIcon className="w-5 h-5" aria-hidden="true" />
              </button>

              {/* Mobile Active Profile & Account Menu */}
              <div className="relative" ref={mobileAccountRef}>
                <button
                  type="button"
                  aria-label={dict.auth.accountMenuAria}
                  aria-expanded={isMobileAccountOpen}
                  onClick={() => {
                    setIsMobileAccountOpen((v) => !v);
                    setIsMobilePrefsOpen(false);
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
                        {!user || plan.tier === 'visitor'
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

                      <button
                        type="button"
                        onClick={() => {
                          setIsMobileAccountOpen(false);
                          handleNavigate('sources');
                        }}
                        className="w-full min-h-[38px] px-2.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-xs font-medium text-[var(--thl-text)] flex items-center gap-2 transition-colors cursor-pointer"
                      >
                        <BookOpen
                          className="w-3.5 h-3.5 text-[var(--thl-accent)] shrink-0"
                          aria-hidden="true"
                        />
                        <span>{dict.shell.footerSources}</span>
                      </button>

                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsMobileAccountOpen(false);
                            handleNavigate('admin');
                          }}
                          className="w-full min-h-[38px] px-2.5 rounded-lg bg-[var(--thl-accent-soft)] border border-[var(--thl-accent)]/40 hover:border-[var(--thl-accent)] text-xs font-semibold text-[var(--thl-accent)] flex items-center gap-2 transition-colors cursor-pointer"
                        >
                          <ShieldCheck
                            className="w-3.5 h-3.5 shrink-0"
                            aria-hidden="true"
                          />
                          <span>{dict.shell.topAdmin}</span>
                        </button>
                      )}

                      {devLinks && (
                        <div className="flex flex-col gap-1.5">
                          {devLinks.inIframe && (
                            <a
                              href={devLinks.devOrigin}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => setIsMobileAccountOpen(false)}
                              title={dict.shell.openDevExternalShortcutTitle}
                              className="w-full min-h-[38px] px-2.5 rounded-lg bg-[var(--thl-bg)] border border-dashed border-[var(--thl-accent)]/40 hover:border-[var(--thl-accent)] text-xs font-medium text-[var(--thl-accent)] flex items-center justify-between gap-2 transition-colors"
                            >
                              <span className="inline-flex items-center gap-2 min-w-0">
                                <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span className="truncate">
                                  {dict.shell.openDevExternalShortcut}
                                </span>
                              </span>
                              <span className="font-mono text-[10px] opacity-80 shrink-0">
                                DEV
                              </span>
                            </a>
                          )}
                          <a
                            href={devLinks.preOrigin}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => setIsMobileAccountOpen(false)}
                            title={dict.shell.openPreShortcutTitle}
                            className="w-full min-h-[34px] px-2.5 rounded-lg bg-[var(--thl-bg)] border border-dashed border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-[11px] font-medium text-[var(--thl-text-muted)] hover:text-[var(--thl-accent)] flex items-center justify-between gap-2 transition-colors"
                          >
                            <span className="inline-flex items-center gap-2 min-w-0">
                              <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                              <span className="truncate">
                                {dict.shell.openPreShortcut}
                              </span>
                            </span>
                            <span className="font-mono text-[10px] opacity-80 shrink-0">
                              PRE
                            </span>
                          </a>
                        </div>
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
              {/* Persistent Plans & Limits Icon Button (Visible on all screens) */}
              <button
                type="button"
                onClick={() => setIsPlansModalOpen(true)}
                aria-label={
                  user && (plan.tier === 'pro' || plan.tier === 'elite')
                    ? `${plan.tier === 'elite' ? dict.plans.badgeElite : dict.plans.badgePro} · ${dict.plans.managePlansBtn}`
                    : dict.plans.managePlansBtn
                }
                title={
                  user && (plan.tier === 'pro' || plan.tier === 'elite')
                    ? `${plan.tier === 'elite' ? dict.plans.badgeElite : dict.plans.badgePro} · ${dict.plans.managePlansBtn}`
                    : dict.plans.managePlansBtn
                }
                className={`group inline-flex items-center justify-center w-10 h-10 rounded-lg border transition-all duration-150 cursor-pointer shrink-0 ${
                  user && (plan.tier === 'pro' || plan.tier === 'elite')
                    ? 'bg-[var(--thl-card)] border-[var(--thl-accent)]/50 hover:border-[var(--thl-accent)] hover:bg-[var(--thl-card-high)]'
                    : 'bg-gradient-to-br from-[var(--thl-accent)]/25 via-[var(--thl-accent)]/12 to-[var(--thl-card)] border-[var(--thl-accent)]/60 hover:border-[var(--thl-accent)] hover:from-[var(--thl-accent)]/35 hover:via-[var(--thl-accent)]/20 shadow-[0_0_16px_-4px_var(--thl-accent)]'
                }`}
              >
                <Crown
                  className="w-[18px] h-[18px] text-[var(--thl-accent)] transition-transform duration-150 group-hover:scale-110 shrink-0"
                  aria-hidden="true"
                />
              </button>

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

              {/* Unified Language & Theme Control */}
              <div className="relative" ref={desktopPrefsRef}>
                <button
                  type="button"
                  aria-label={`${dict.shell.changeLanguage} · ${dict.shell.changeTheme}`}
                  title={`${currentLocaleOption.label} · ${currentTheme.label}`}
                  aria-expanded={isDesktopPrefsOpen}
                  onClick={() => setIsDesktopPrefsOpen((v) => !v)}
                  className={`inline-flex items-center gap-2 min-h-[40px] px-3 rounded-lg border text-[var(--thl-text)] transition-colors duration-100 cursor-pointer whitespace-nowrap shrink-0 ${
                    isDesktopPrefsOpen
                      ? 'bg-[var(--thl-card-high)] border-[var(--thl-accent)]'
                      : 'bg-[var(--thl-card)] border-[var(--thl-border)] hover:border-[var(--thl-accent)]'
                  }`}
                >
                  <Globe
                    className="w-4 h-4 text-[var(--thl-accent)] shrink-0"
                    aria-hidden="true"
                  />
                  <span className="text-xs font-medium font-mono">
                    {currentLocaleOption.shortLabel}
                  </span>
                  <span
                    className="h-3.5 w-px bg-[var(--thl-border)] shrink-0"
                    aria-hidden="true"
                  />
                  {renderThemeIcon(currentTheme.id, 'w-4 h-4 shrink-0')}
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-[var(--thl-text-muted)] transition-transform duration-150 shrink-0 ${
                      isDesktopPrefsOpen ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>

                {isDesktopPrefsOpen && (
                  <div className="absolute right-0 mt-1.5 w-60 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-2 z-40 shadow-xl">
                    <div className="px-1.5 pb-1.5 flex items-center gap-1.5">
                      <Globe
                        className="w-3.5 h-3.5 text-[var(--thl-accent)]"
                        aria-hidden="true"
                      />
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--thl-text-muted)]">
                        {dict.settings.languageLabel}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {LOCALE_OPTIONS.map((opt) => {
                        const active = locale === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            aria-pressed={active}
                            title={opt.label}
                            onClick={() => handleChangeLocale(opt.id)}
                            className={`min-h-[34px] px-2 rounded-lg text-xs font-mono font-semibold cursor-pointer transition-colors ${
                              active
                                ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)]'
                                : 'bg-[var(--thl-bg)] text-[var(--thl-text)] hover:bg-[var(--thl-card-high)] border border-[var(--thl-border)]'
                            }`}
                          >
                            {opt.shortLabel}
                          </button>
                        );
                      })}
                    </div>
                    <p className="px-1.5 pt-1 text-[11px] text-[var(--thl-text-muted)] truncate">
                      {currentLocaleOption.label}
                    </p>

                    <div className="my-2 border-t border-[var(--thl-border)]" />

                    <div className="px-1.5 pb-1.5 flex items-center gap-1.5">
                      <Palette
                        className="w-3.5 h-3.5 text-[var(--thl-accent)]"
                        aria-hidden="true"
                      />
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--thl-text-muted)]">
                        {dict.settings.themeLabel}
                      </span>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      {THEME_OPTIONS.map((opt) => {
                        const active = currentTheme.id === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => updateUiPrefs({ theme: opt.id })}
                            className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left text-[13px] cursor-pointer transition-colors ${
                              active
                                ? 'bg-[var(--thl-card-high)] text-[var(--thl-accent)] font-semibold'
                                : 'text-[var(--thl-text)] hover:bg-[var(--thl-card-high)]'
                            }`}
                          >
                            <span className="inline-flex items-center gap-2 min-w-0 truncate">
                              {renderThemeIcon(opt.id, 'w-4 h-4 shrink-0')}
                              <span className="truncate">
                                {getThemeDropdownLabel(opt)}
                              </span>
                            </span>
                            {active && (
                              <Check
                                className="w-3.5 h-3.5 shrink-0"
                                aria-hidden="true"
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </header>

          {/* Main Content Viewport */}
          <main className="flex-1 w-full max-w-6xl mx-auto px-4 py-4 md:p-8">
            <motion.div
              key={safeActiveSection}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
            >
              {safeActiveSection === 'home' ? (
                <DecisionHub
                  potions={potions}
                  combatStats={combatStats}
                  serverPreset={uiPrefs.serverPreset}
                  onSelectVocation={handleSelectVocation}
                  onSelectServer={handleSelectServer}
                  onNavigate={handleNavigate}
                />
              ) : safeActiveSection === 'potions' ? (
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
              ) : safeActiveSection === 'spells' ? (
                <SpellDamageCalculator
                  potions={potions}
                  stats={combatStats}
                  serverPreset={uiPrefs.serverPreset}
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
                  reports={realReports}
                  userId={user?.uid ?? null}
                />
              ) : safeActiveSection === 'equipment' ? (
                <EquipmentBuilder
                  combatStats={combatStats}
                  onChangeCombatStats={writeCombatStatsToStorage}
                  onNavigateToSpells={() => handleNavigate('spells')}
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
                />
              ) : safeActiveSection === 'hunt' ? (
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
              ) : safeActiveSection === 'reports' ? (
                <RealReportsHub
                  reports={realReports}
                  savedReportsCount={savedRealReports.length}
                  temporaryReportId={activeTemporaryReportEntry?.report.id ?? null}
                  temporaryReportExpiresAtMs={
                    activeTemporaryReportEntry?.expiresAtMs ?? null
                  }
                  temporaryReportExpired={Boolean(isCloudMatched && temporaryReportExpired)}
                  onDismissExpiredNotice={() => setTemporaryReportExpired(false)}
                  potions={potions}
                  combatStats={combatStats}
                  serverPreset={uiPrefs.serverPreset}
                  simulations={simulations}
                  isSignedIn={Boolean(user)}
                  isAdmin={isAdmin}
                  userId={user?.uid ?? null}
                  plan={plan}
                  onRequireAuth={() => setIsVisitorPromptOpen(true)}
                  onOpenPlans={() => setIsPlansModalOpen(true)}
                  onCreateReport={handleCreateRealReport}
                  onUpdateReport={handleUpdateRealReport}
                  onDeleteReport={handleDeleteRealReport}
                  onApplyToHunt={handleApplyReportToHunt}
                  onApplyCombatSuggestion={handleApplyCombatSuggestion}
                  characters={characters}
                  activeCharacterSlotId={activeCharacterSlot}
                  onUpdateCharacterSkills={handleApplySkillsToCharacter}
                />
              ) : safeActiveSection === 'settings' ? (
                <SettingsView
                  uiPrefs={uiPrefs}
                  onUpdateUiPrefs={updateUiPrefs}
                  onSelectServer={handleSelectServer}
                  onChangeLocale={handleChangeLocale}
                  plan={plan}
                  isSignedIn={Boolean(user)}
                  onOpenPlans={() => setIsPlansModalOpen(true)}
                  onNavigate={handleNavigate}
                  onRefreshPlan={async () => {
                    if (!user) return;
                    try {
                      const fresh = await fetchUserPlan(user.uid);
                      setPlanState(fresh);
                    } catch {
                      // Leave current plan state untouched on transient error.
                    }
                  }}
                />
              ) : safeActiveSection === 'admin' && isAdmin && user ? (
                <AdminPanel
                  currentUser={user}
                  isAdmin={isAdmin}
                  onOwnPlanUpdated={(nextPlan) => setPlanState(nextPlan)}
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

        {/* Fixed Mobile Bottom Tab Bar (6 Touch Targets >= 44px) */}
        <nav
          aria-label={dict.shell.bottomNavAria}
          className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-[var(--thl-sidebar)] border-t border-[var(--thl-border)] grid grid-cols-6 pb-[env(safe-area-inset-bottom)]"
        >
          {mobileNavItems.map(({ id, mobileLabel, Icon }) => {
            const isActive = safeActiveSection === id;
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
        {skillsToast && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-20 md:bottom-5 right-4 z-50 rounded-lg border border-emerald-500/45 bg-[var(--thl-card)] px-4 py-2.5 text-xs font-medium text-[var(--thl-text)] shadow-xl"
          >
            {skillsToast}
          </div>
        )}

        <PlansModal
          isOpen={isPlansModalOpen}
          onClose={() => setIsPlansModalOpen(false)}
          isSignedIn={Boolean(user)}
          plan={plan}
          charactersCount={characters.length}
          simulationsCount={simulations.length}
          onRequestSignIn={() => setShowLoginView(true)}
          initialPromoCode={initialPromoCode}
          onPlanUpdated={(nextPlan) => setPlanState(nextPlan)}
          onRefreshPlan={async () => {
            if (!user) return;
            try {
              const fresh = await fetchUserPlan(user.uid);
              setPlanState(fresh);
            } catch {
              // Leave current plan state untouched on transient error.
            }
          }}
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
