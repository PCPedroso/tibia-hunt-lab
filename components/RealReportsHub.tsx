'use client';

import {
  type ChangeEvent,
  type DragEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  BarChart3,
  BookOpen,
  BookmarkCheck,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Columns2,
  Compass,
  Crown,
  FileJson,
  Flame,
  Info,
  Lock,
  LogIn,
  MapPin,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Swords,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import { AnalyserImageImport } from '@/components/AnalyserImageImport';
import { ImportExportHelpButton } from '@/components/ImportExportHelpButton';
import { ImportFolderBar } from '@/components/ImportFolderBar';
import {
  ImportReportTour,
  hasSeenImportTour,
  markImportTourSeen,
  type ImportTourStep,
} from '@/components/ImportReportTour';
import dynamic from 'next/dynamic';
import { ReportCharacterPickerModal } from '@/components/ReportCharacterPickerModal';
import { SupplyItemCombobox } from '@/components/SupplyItemCombobox';
import type { SkillsCapture } from '@/lib/analyserImage';
import type { CharacterProfile } from '@/lib/characters';
import {
  evaluateSkillsUpdate,
  type SkillsProfileSnapshot,
} from '@/lib/skillsAnomaly';
import { useUserSettings } from '@/hooks/useUserSettings';
import { useI18n } from '@/lib/i18n/context';
import {
  type PotionItem,
  formatGpCompact,
  formatNumber,
} from '@/lib/potions';
import type { SubscriptionPlan } from '@/lib/plans';
import type { ServerPresetId } from '@/lib/theme';
import {
  type CharacterCombatStats,
  VOCATION_META,
  type VocationId,
} from '@/lib/spells';
import type {
  CombatSimPayload,
  HuntSimPayload,
  SavedSimulation,
} from '@/lib/firebase/workspaceSync';
import {
  ANALYSER_ELEMENTS,
  type AnalyserElementType,
  type AnalyserExtraData,
  type EvaluatedCombatSimulation,
  type RealHuntReport,
  buildActiveCombatSimPayload,
  computeCombatSimulationElementShares,
  computeSustainCoverage,
  listKnownSupplyNames,
  formatDurationExact,
  normalizeHuntReport,
  parseHuntAnalyserInput,
  readCombatRotationDraft,
  resolveSupplyItems,
  sortReportsByRecency,
} from '@/lib/realReports';
import {
  type ReportOverflowKind,
  TEMP_REPORT_TTL_MINUTES,
  pickOldestReport,
  resolveReportOverflow,
} from '@/lib/reportOverflow';
import {
  type CreatureBestiaryInfo,
  type HuntRotationRecommendation,
  computeHuntBestiarySummary,
  normalizeCreatureLookupKey,
  recommendHuntRotation,
} from '@/lib/creatures';
import {
  fetchCreaturesBestiary,
  getCachedCreaturesSnapshot,
} from '@/lib/creatureCache';
import {
  recognizeHuntFromMonsters,
} from '@/lib/huntRecognizer';
import {
  HUNT_LOCAL_STORE_EVENT,
  type LocalRtcHuntProfile,
  type ReportHuntMetaEntry,
  pruneOrphanedReportHuntMeta,
  readHuntAliases,
  readLocalRtcHuntProfiles,
  readReportHuntMetaMap,
  removeReportHuntMeta,
  saveReportHuntMeta,
  upsertHuntAlias,
  upsertLocalRtcHuntProfile,
} from '@/lib/huntLocalStore';

const ReportsChartComparisonPanel = dynamic(
  () =>
    import('@/components/ReportsChartComparisonPanel').then(
      (m) => m.ReportsChartComparisonPanel,
    ),
  {
    ssr: false,
    loading: () => (
      <div className="min-h-[260px] w-full animate-pulse rounded-xl border border-[var(--thl-border)] bg-[var(--thl-card)]/60 p-6" />
    ),
  },
);

interface RealReportsHubProps {
  reports: RealHuntReport[];
  savedReportsCount: number;
  temporaryReportId: string | null;
  temporaryReportExpiresAtMs: number | null;
  temporaryReportExpired: boolean;
  onDismissExpiredNotice: () => void;
  potions: PotionItem[];
  combatStats: CharacterCombatStats;
  serverPreset: ServerPresetId;
  simulations: SavedSimulation[];
  isSignedIn: boolean;
  isAdmin?: boolean;
  userId?: string | null;
  plan: SubscriptionPlan;
  onRequireAuth: () => void;
  onOpenPlans: () => void;
  onCreateReport: (report: RealHuntReport) => void;
  onUpdateReport: (report: RealHuntReport) => void;
  onDeleteReport: (reportId: string) => void;
  onApplyToHunt: (report: RealHuntReport) => void;
  onApplyCombatSuggestion?: (
    rec: HuntRotationRecommendation,
    report: RealHuntReport,
  ) => void;
  characters?: CharacterProfile[];
  activeCharacterSlotId?: string;
  onUpdateCharacterSkills?: (
    slotId: string | null,
    capture: SkillsCapture,
  ) => Promise<void> | void;
}

type DetailTab = 'overview' | 'supplies' | 'monsters' | 'compare';
type ExtraInputMode = 'image' | 'manual';

const VOCATION_LIST: VocationId[] = ['ms', 'ed', 'ek', 'rp', 'em'];

const ELEMENT_COLOR_CLASS: Record<AnalyserElementType, string> = {
  Physical: 'bg-zinc-400',
  Holy: 'bg-amber-400',
  Ice: 'bg-sky-400',
  Fire: 'bg-orange-500',
  Energy: 'bg-violet-400',
  Earth: 'bg-emerald-500',
  Death: 'bg-purple-500',
};

const ELEMENT_TEXT_CLASS: Record<AnalyserElementType, string> = {
  Physical: 'text-zinc-300',
  Holy: 'text-amber-300',
  Ice: 'text-sky-300',
  Fire: 'text-orange-400',
  Energy: 'text-violet-300',
  Earth: 'text-emerald-400',
  Death: 'text-purple-400',
};

function hasExtraContent(extra: AnalyserExtraData | undefined): boolean {
  if (!extra) return false;
  if (extra.suppliesUsed.length > 0) return true;
  if (typeof extra.goldValue === 'number' && extra.goldValue > 0) return true;
  if (typeof extra.damageTotal === 'number' && extra.damageTotal > 0) return true;
  if (typeof extra.maxDps === 'number' && extra.maxDps > 0) return true;
  if (typeof extra.healingTotal === 'number' && extra.healingTotal > 0) return true;
  if (typeof extra.lootGoldValue === 'number' && extra.lootGoldValue > 0) return true;
  if (typeof extra.damageReceivedTotal === 'number' && extra.damageReceivedTotal > 0) return true;
  return ANALYSER_ELEMENTS.some((el) => (extra.damageByElement[el] ?? 0) > 0);
}

function emptyExtraData(): AnalyserExtraData {
  return {
    suppliesUsed: [],
    damageByElement: {},
  };
}

function normalizePriceKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

function formatBuildSkillSpec(evalRes: EvaluatedCombatSimulation): string {
  const s = evalRes.resolvedStats;
  if (evalRes.vocation === 'ek') {
    const modeSuffix =
      s.knightWeaponMode === 'elemental-100'
        ? `100% ${s.knightWeaponElement}`
        : s.knightWeaponMode === 'imbuement-50'
          ? `50% ${s.knightWeaponElement}`
          : 'Physical';
    return `Skill ${s.meleeSkill} · Atk ${s.weaponAttack} (${modeSuffix})`;
  }
  if (evalRes.vocation === 'rp') {
    return `Dist ${s.distanceSkill} · ML ${s.magicLevel}`;
  }
  if (evalRes.vocation === 'em') {
    return `Fist ${s.meleeSkill} · ML ${s.magicLevel} · Atk ${s.weaponAttack}`;
  }
  return `ML ${s.magicLevel}`;
}

function formatCountdownMmSs(
  expiresAtMs: number | null,
  nowMs: number,
): string {
  if (!expiresAtMs) return '15:00';
  const remainingSec = Math.max(0, Math.ceil((expiresAtMs - nowMs) / 1000));
  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function computeReportElementShares(report: RealHuntReport): Array<{
  element: AnalyserElementType;
  damage: number;
  sharePct: number;
}> {
  const map = report.analyserExtra?.damageByElement;
  if (!map) return [];
  const totalFromElements = ANALYSER_ELEMENTS.reduce(
    (acc, el) => acc + Math.max(0, map[el] ?? 0),
    0,
  );
  const total =
    totalFromElements > 0
      ? totalFromElements
      : report.analyserExtra?.damageTotal ?? report.damage ?? 0;
  if (total <= 0) return [];
  return ANALYSER_ELEMENTS.map((el) => {
    const dmg = Math.max(0, map[el] ?? 0);
    return {
      element: el,
      damage: dmg,
      sharePct: (dmg / total) * 100,
    };
  }).filter((item) => item.damage > 0);
}

function getReportComparisonScope(report: RealHuntReport): string {
  if (report.characterSlotId) return `slot:${report.characterSlotId}`;
  return `voc:${report.vocation}`;
}

function doesReportBelongToCharacter(
  report: RealHuntReport,
  targetChar: CharacterProfile,
  allCharacters: CharacterProfile[],
): boolean {
  if (report.characterSlotId) {
    return report.characterSlotId === targetChar.slotId;
  }
  // Legacy reports without characterSlotId only belong to the first character of the same vocation
  if (report.vocation !== targetChar.vocation) return false;
  const firstOfVocation = allCharacters.find(
    (c) => c.vocation === targetChar.vocation,
  );
  return !firstOfVocation || firstOfVocation.slotId === targetChar.slotId;
}

export function RealReportsHub({
  reports,
  savedReportsCount,
  temporaryReportId,
  temporaryReportExpiresAtMs,
  temporaryReportExpired,
  onDismissExpiredNotice,
  potions,
  combatStats,
  serverPreset,
  simulations,
  isSignedIn,
  isAdmin = false,
  userId = null,
  plan,
  onRequireAuth,
  onOpenPlans,
  onCreateReport,
  onUpdateReport,
  onDeleteReport,
  onApplyToHunt,
  onApplyCombatSuggestion,
  characters = [],
  activeCharacterSlotId,
  onUpdateCharacterSkills,
}: RealReportsHubProps) {
  const { locale, dict, formatMsg } = useI18n();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<DetailTab>('overview');
  const [xpKpiMode, setXpKpiMode] = useState<'raw' | 'gain'>('raw');
  const [searchQuery, setSearchQuery] = useState('');
  const [vocFilter, setVocFilter] = useState<VocationId | 'all'>('all');
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [appliedToastId, setAppliedToastId] = useState<string | null>(null);
  const [appliedCombatToastId, setAppliedCombatToastId] = useState<string | null>(
    null,
  );
  const [fetchedCreaturesMap, setFetchedCreaturesMap] = useState<
    Record<string, CreatureBestiaryInfo>
  >({});
  const [loadedBatchKey, setLoadedBatchKey] = useState<string | null>(null);
  const [editingPriceItemKey, setEditingPriceItemKey] = useState<string | null>(null);
  const [editingPriceValue, setEditingPriceValue] = useState<string>('');
  const [editingTitleTarget, setEditingTitleTarget] = useState<{
    reportId: string;
    area: 'list' | 'detail';
  } | null>(null);
  const [editingTitleValue, setEditingTitleValue] = useState<string>('');
  const [huntStoreVersion, setHuntStoreVersion] = useState<number>(0);
  const [editingHuntReportId, setEditingHuntReportId] = useState<string | null>(null);
  const [editingHuntValue, setEditingHuntValue] = useState<string>('');
  const [rtcProfileToast, setRtcProfileToast] = useState<string | null>(null);
  const [isSideBySideOpen, setIsSideBySideOpen] = useState(false);
  const [isChartCompareOpen, setIsChartCompareOpen] = useState(false);
  const [compareReportAId, setCompareReportAId] = useState<string>('');
  const [compareReportBId, setCompareReportBId] = useState<string>('');
  const [chartSelectedIdsState, setChartSelectedIdsState] = useState<string[] | null>(null);
  const [chartBaselineIdState, setChartBaselineIdState] = useState<string>('');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const onStoreChange = () => setHuntStoreVersion((v) => v + 1);
    window.addEventListener(HUNT_LOCAL_STORE_EVENT, onStoreChange);
    return () => window.removeEventListener(HUNT_LOCAL_STORE_EVENT, onStoreChange);
  }, []);

  const reportHuntMetaMap = useMemo<Record<string, ReportHuntMetaEntry>>(() => {
    void huntStoreVersion;
    return readReportHuntMetaMap(userId);
  }, [userId, huntStoreVersion]);

  const huntLocationByReportId = useMemo<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const [reportId, meta] of Object.entries(reportHuntMetaMap)) {
      const displayName = meta?.displayName?.trim();
      if (displayName) {
        map[reportId] = displayName;
      }
    }
    return map;
  }, [reportHuntMetaMap]);

  const localRtcProfilesMap = useMemo<Record<string, LocalRtcHuntProfile>>(() => {
    void huntStoreVersion;
    return readLocalRtcHuntProfiles(userId);
  }, [userId, huntStoreVersion]);

  // Prune orphaned metadata entries when reports are deleted or cleared
  useEffect(() => {
    if (reports.length === 0) return;
    pruneOrphanedReportHuntMeta(
      reports.map((r) => r.id),
      userId,
    );
  }, [reports, userId]);

  useEffect(() => {
    if (!temporaryReportExpiresAtMs) return;
    const intervalId = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(intervalId);
  }, [temporaryReportExpiresAtMs]);

  const tempCountdown = formatCountdownMmSs(temporaryReportExpiresAtMs, nowMs);

  const maxReportsAllowed = isSignedIn ? plan.maxSimsPerTool : 1;
  const isVisitorCapReached = !isSignedIn && reports.length >= 1;
  const canSaveToCloud = isSignedIn && savedReportsCount < plan.maxSimsPerTool;
  // Signed-in users with a full saved quota never get locked out: the newest report
  // takes the slot of the oldest one (see lib/reportOverflow.ts, ADR-09).
  const overflowKind = resolveReportOverflow({
    isSignedIn,
    tier: plan.tier,
    savedCount: savedReportsCount,
    maxSaved: plan.maxSimsPerTool,
    hasTemporary: Boolean(temporaryReportId),
  });
  const isAtCap = isVisitorCapReached;
  const overflowOldestReport = overflowKind
    ? pickOldestReport(reports.filter((r) => r.id !== temporaryReportId))
    : null;
  const overflowTempReport = temporaryReportId
    ? (reports.find((r) => r.id === temporaryReportId) ?? null)
    : null;
  const [pendingOverflowAction, setPendingOverflowAction] = useState<
    'import' | null
  >(null);
  const activeCharacter = useMemo(
    () =>
      characters.find((c) => c.slotId === activeCharacterSlotId) ??
      characters[0] ??
      null,
    [characters, activeCharacterSlotId],
  );

  const characterReports = useMemo(() => {
    if (!activeCharacter) return reports;
    return reports.filter((r) =>
      doesReportBelongToCharacter(r, activeCharacter, characters),
    );
  }, [reports, activeCharacter, characters]);

  const otherCharacterReportsCount = Math.max(
    0,
    reports.length - characterReports.length,
  );

  const [modalState, setModalState] = useState<{
    isOpen: boolean;
    mode: 'create' | 'edit-extra';
    targetReport: RealHuntReport | null;
  }>({
    isOpen: false,
    mode: 'create',
    targetReport: null,
  });
  const [selectedCharacterSlotId, setSelectedCharacterSlotId] = useState<
    string | null
  >(null);
  const [charPickerState, setCharPickerState] = useState<{
    isOpen: boolean;
    returnToImport: boolean;
  }>({ isOpen: false, returnToImport: false });
  const [reassignModalState, setReassignModalState] = useState<{
    isOpen: boolean;
    reports: RealHuntReport[];
  }>({ isOpen: false, reports: [] });

  const unassignedCharacterReports = useMemo(
    () => characterReports.filter((r) => !r.characterSlotId),
    [characterReports],
  );

  const sortedReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...characterReports]
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .filter((r) => {
        if (!activeCharacter && vocFilter !== 'all' && r.vocation !== vocFilter) {
          return false;
        }
        if (!q) return true;
        if (r.title.toLowerCase().includes(q)) return true;
        return r.killedMonsters.some((m) => m.name.toLowerCase().includes(q));
      });
  }, [characterReports, activeCharacter, searchQuery, vocFilter]);

  const selectedReport = useMemo(() => {
    if (sortedReports.length === 0) return null;
    if (selectedId) {
      const found = sortedReports.find((r) => r.id === selectedId);
      if (found) return found;
    }
    return sortedReports[0];
  }, [sortedReports, selectedId]);

  const normalized = useMemo(
    () => (selectedReport ? normalizeHuntReport(selectedReport) : null),
    [selectedReport],
  );

  const combatSims = useMemo(
    () =>
      simulations.filter(
        (s): s is SavedSimulation<CombatSimPayload> => s.tool === 'combat',
      ),
    [simulations],
  );

  const huntSims = useMemo(
    () =>
      simulations.filter(
        (s): s is SavedSimulation<HuntSimPayload> => s.tool === 'hunt',
      ),
    [simulations],
  );

  const linkedCombatSim = useMemo(() => {
    if (!selectedReport) return null;
    if (selectedReport.linkedCombatSimId) {
      return (
        combatSims.find((s) => s.simId === selectedReport.linkedCombatSimId) ??
        null
      );
    }
    if (selectedReport.linkedCombatSnapshot) {
      return null;
    }
    return (
      combatSims.find((s) => {
        if (
          selectedReport.characterSlotId &&
          s.characterSlotId &&
          s.characterSlotId !== selectedReport.characterSlotId
        ) {
          return false;
        }
        const simVoc = s.payload.characterSnapshot?.vocation;
        if (simVoc && simVoc !== selectedReport.vocation) return false;
        return true;
      }) ?? null
    );
  }, [combatSims, selectedReport]);

  const activeCombatPayload = useMemo<CombatSimPayload | null>(() => {
    if (!selectedReport) return null;
    if (linkedCombatSim) return linkedCombatSim.payload;
    if (selectedReport.linkedCombatSnapshot) return selectedReport.linkedCombatSnapshot;
    return null;
  }, [linkedCombatSim, selectedReport]);

  const isUsingImportSnapshot = Boolean(
    selectedReport &&
      !linkedCombatSim &&
      selectedReport.linkedCombatSnapshot,
  );

  const linkedHuntSim = useMemo(() => {
    if (!selectedReport) return null;
    if (selectedReport.linkedHuntSimId) {
      return (
        huntSims.find((s) => s.simId === selectedReport.linkedHuntSimId) ?? null
      );
    }
    return huntSims[0] ?? null;
  }, [huntSims, selectedReport]);

  // Comparator defaults: A (left, base) = the most recent session, B = the session just
  // before it. Recency comes from the session date inside each report, not from import order.
  // Strictly isolated to the active character's reports and matching character/vocation scope.
  const reportsByRecency = useMemo(
    () => sortReportsByRecency(characterReports),
    [characterReports],
  );

  const canSideBySideCompare = useMemo(() => {
    if (!isSignedIn || reportsByRecency.length < 2) return false;
    const scopeCounts = new Map<string, number>();
    for (const rep of reportsByRecency) {
      const scope = getReportComparisonScope(rep);
      const next = (scopeCounts.get(scope) ?? 0) + 1;
      if (next >= 2) return true;
      scopeCounts.set(scope, next);
    }
    return false;
  }, [isSignedIn, reportsByRecency]);

  const resolvedCompareReportA = useMemo(() => {
    if (reportsByRecency.length === 0) return null;
    if (compareReportAId) {
      const exact = reportsByRecency.find((r) => r.id === compareReportAId);
      if (exact) return exact;
    }
    const grouped = new Map<string, RealHuntReport[]>();
    for (const rep of reportsByRecency) {
      const scope = getReportComparisonScope(rep);
      const list = grouped.get(scope);
      if (list) {
        if (list.length === 1) {
          // Default Base (A) to the penultimate hunt in the newest comparable scope
          return rep;
        }
        list.push(rep);
      } else {
        grouped.set(scope, [rep]);
      }
    }
    return reportsByRecency[0];
  }, [reportsByRecency, compareReportAId]);

  const comparableReportsB = useMemo(() => {
    if (!resolvedCompareReportA) return [];
    const scopeA = getReportComparisonScope(resolvedCompareReportA);
    return reportsByRecency.filter((r) => getReportComparisonScope(r) === scopeA);
  }, [reportsByRecency, resolvedCompareReportA]);

  const resolvedCompareReportB = useMemo(() => {
    if (comparableReportsB.length < 2) return null;
    if (compareReportBId) {
      const exact = comparableReportsB.find((r) => r.id === compareReportBId);
      if (exact && exact.id !== resolvedCompareReportA?.id) return exact;
    }
    return (
      comparableReportsB.find((r) => r.id !== resolvedCompareReportA?.id) ??
      comparableReportsB[0] ??
      null
    );
  }, [comparableReportsB, compareReportBId, resolvedCompareReportA]);

  const resolvedChartSelectedIds = useMemo(() => {
    const byId = new Map(reportsByRecency.map((r) => [r.id, r]));
    if (chartSelectedIdsState !== null) {
      const validReports = chartSelectedIdsState
        .map((id) => byId.get(id))
        .filter((r): r is RealHuntReport => Boolean(r));
      if (validReports.length === 0) return [];
      const anchorScope = getReportComparisonScope(validReports[0]);
      return validReports
        .filter((r) => getReportComparisonScope(r) === anchorScope)
        .map((r) => r.id);
    }
    const first = reportsByRecency[0];
    if (!first) return [];
    const anchorScope = getReportComparisonScope(first);
    return reportsByRecency
      .filter((r) => getReportComparisonScope(r) === anchorScope)
      .slice(0, 3)
      .map((r) => r.id);
  }, [reportsByRecency, chartSelectedIdsState]);

  const resolvedChartBaselineId = useMemo(() => {
    if (
      chartBaselineIdState &&
      resolvedChartSelectedIds.includes(chartBaselineIdState)
    ) {
      return chartBaselineIdState;
    }
    return (
      resolvedChartSelectedIds[resolvedChartSelectedIds.length - 1] ??
      resolvedChartSelectedIds[0] ??
      ''
    );
  }, [resolvedChartSelectedIds, chartBaselineIdState]);

  const resolvedSupplies = useMemo(() => {
    if (!selectedReport?.analyserExtra) return [];
    return resolveSupplyItems(
      selectedReport.analyserExtra.suppliesUsed,
      selectedReport.durationSeconds,
      potions,
      combatStats.runePrices,
      selectedReport.customItemPrices,
    );
  }, [selectedReport, potions, combatStats.runePrices]);

  const realElementShares = useMemo(
    () => (selectedReport ? computeReportElementShares(selectedReport) : []),
    [selectedReport],
  );

  const evaluatedCombatBuilds = useMemo(
    () =>
      combatSims.map((sim) => ({
        sim,
        eval: computeCombatSimulationElementShares(
          sim.payload,
          potions,
          combatStats,
        ),
      })),
    [combatSims, potions, combatStats],
  );

  const snapshotCombatAnalysis = useMemo(() => {
    if (!selectedReport?.linkedCombatSnapshot) return null;
    return computeCombatSimulationElementShares(
      selectedReport.linkedCombatSnapshot,
      potions,
      combatStats,
    );
  }, [selectedReport, potions, combatStats]);

  const simulatedCombatAnalysis = useMemo(() => {
    if (linkedCombatSim) {
      return (
        evaluatedCombatBuilds.find((b) => b.sim.simId === linkedCombatSim.simId)
          ?.eval ??
        computeCombatSimulationElementShares(
          linkedCombatSim.payload,
          potions,
          combatStats,
        )
      );
    }
    if (selectedReport?.linkedCombatSnapshot) {
      return snapshotCombatAnalysis;
    }
    return null;
  }, [
    evaluatedCombatBuilds,
    linkedCombatSim,
    selectedReport,
    snapshotCombatAnalysis,
    potions,
    combatStats,
  ]);

  const elementMatrixRows = useMemo(() => {
    const realMap = new Map(
      realElementShares.map((item) => [item.element, item.sharePct]),
    );
    const simMap = new Map(
      (simulatedCombatAnalysis?.elementShares ?? []).map((item) => [
        item.element,
        item.sharePct,
      ]),
    );
    return ANALYSER_ELEMENTS.map((el) => {
      const realPct = realMap.get(el) ?? 0;
      const simPct = simMap.get(el) ?? 0;
      return {
        element: el,
        realPct,
        simPct,
        deltaPct: realPct - simPct,
      };
    }).filter((row) => row.realPct > 0 || row.simPct > 0);
  }, [realElementShares, simulatedCombatAnalysis]);

  const selectedMonsterNames = useMemo(
    () => selectedReport?.killedMonsters.map((m) => m.name) ?? [],
    [selectedReport],
  );

  const monsterNamesKey = useMemo(
    () =>
      selectedMonsterNames
        .map((n) => normalizeCreatureLookupKey(n))
        .filter(Boolean)
        .sort()
        .join('|'),
    [selectedMonsterNames],
  );

  const cachedCreaturesSnapshot = useMemo(
    () => getCachedCreaturesSnapshot(selectedMonsterNames),
    [selectedMonsterNames],
  );

  const resolvedCreatureMap = useMemo(
    () => ({ ...cachedCreaturesSnapshot, ...fetchedCreaturesMap }),
    [cachedCreaturesSnapshot, fetchedCreaturesMap],
  );

  useEffect(() => {
    if (!monsterNamesKey || selectedMonsterNames.length === 0) return;
    let cancelled = false;
    void fetchCreaturesBestiary(selectedMonsterNames)
      .then((res) => {
        if (cancelled) return;
        setFetchedCreaturesMap((prev) => ({ ...prev, ...res }));
      })
      .catch(() => {
        // Non-fatal fallback when network/wiki is unavailable
      })
      .finally(() => {
        if (cancelled) return;
        setLoadedBatchKey(monsterNamesKey);
      });
    return () => {
      cancelled = true;
    };
  }, [monsterNamesKey, selectedMonsterNames]);

  const isBestiaryLoading = Boolean(
    selectedReport &&
      monsterNamesKey &&
      loadedBatchKey !== monsterNamesKey &&
      selectedMonsterNames.some(
        (n) => !resolvedCreatureMap[normalizeCreatureLookupKey(n)],
      ),
  );

  const bestiarySummary = useMemo(() => {
    if (!selectedReport) return null;
    return computeHuntBestiarySummary(
      selectedReport.killedMonsters,
      resolvedCreatureMap,
      selectedReport.durationSeconds,
      selectedReport.damage,
      selectedReport.rawXpGain,
    );
  }, [selectedReport, resolvedCreatureMap]);

  const huntRotationRec = useMemo(() => {
    if (!bestiarySummary) return null;
    return recommendHuntRotation(
      bestiarySummary,
      combatStats,
      potions,
      serverPreset === 'rubinot',
      activeCombatPayload,
    );
  }, [bestiarySummary, combatStats, potions, serverPreset, activeCombatPayload]);

  const runHuntRecognitionForReport = useCallback(
    (
      report: RealHuntReport,
      creatureMap?: Record<string, CreatureBestiaryInfo>,
      options?: { fetchBestiaryInBackground?: boolean },
    ) => {
      if (!report.killedMonsters || report.killedMonsters.length === 0) return;
      const aliases = readHuntAliases(userId);
      const cached =
        creatureMap ??
        getCachedCreaturesSnapshot(report.killedMonsters.map((m) => m.name));
      const initialRec = recognizeHuntFromMonsters({
        killedMonsters: report.killedMonsters,
        durationSeconds: report.durationSeconds,
        creatureMap: cached,
        userAliases: aliases,
      });
      if (initialRec) {
        saveReportHuntMeta(report.id, initialRec, userId, {
          preserveUserRenamed: true,
        });
      }

      if (options?.fetchBestiaryInBackground) {
        const names = report.killedMonsters.map((m) => m.name);
        void fetchCreaturesBestiary(names)
          .then((fetched) => {
            if (!fetched || Object.keys(fetched).length === 0) return;
            const merged = { ...cached, ...fetched };
            setFetchedCreaturesMap((prev) => ({ ...prev, ...fetched }));
            const refined = recognizeHuntFromMonsters({
              killedMonsters: report.killedMonsters,
              durationSeconds: report.durationSeconds,
              creatureMap: merged,
              userAliases: readHuntAliases(userId),
            });
            if (refined) {
              saveReportHuntMeta(report.id, refined, userId, {
                preserveUserRenamed: true,
              });
            }
          })
          .catch(() => {
            // Non-blocking fallback when wiki/network is unavailable
          });
      }
    },
    [userId],
  );

  // Refine hunt recognition lazily for selected reports (preserving user-renamed)
  useEffect(() => {
    if (!selectedReport || selectedReport.killedMonsters.length === 0) return;
    const existing = reportHuntMetaMap[selectedReport.id];
    if (existing?.nameSource === 'user-renamed') return;
    const hasHpData = Object.keys(resolvedCreatureMap).length > 0;
    if (existing && (existing.weightedBy === 'hp' || !hasHpData)) return;
    const rec = recognizeHuntFromMonsters({
      killedMonsters: selectedReport.killedMonsters,
      durationSeconds: selectedReport.durationSeconds,
      creatureMap: resolvedCreatureMap,
      userAliases: readHuntAliases(userId),
    });
    if (rec) {
      saveReportHuntMeta(selectedReport.id, rec, userId, {
        preserveUserRenamed: true,
      });
    }
  }, [selectedReport, resolvedCreatureMap, reportHuntMetaMap, userId]);

  const getHuntMetaHint = (meta: ReportHuntMetaEntry): string => {
    if (meta.nameSource === 'user-renamed') {
      return dict.reports.huntRecognizedAliasHint;
    }
    if (meta.nameSource === 'auto-catalog') {
      return formatMsg(dict.reports.huntRecognizedCatalogHint, {
        score: meta.matchScorePct,
        weight: meta.weightedBy === 'hp' ? 'HP' : 'kills',
      });
    }
    if (meta.nameSource === 'short-sample') {
      return dict.reports.huntRecognizedShortHint;
    }
    if (meta.nameSource === 'mixed-session') {
      return dict.reports.huntRecognizedMixedHint;
    }
    return formatMsg(dict.reports.huntRecognizedDominantHint, {
      score: meta.matchScorePct,
    });
  };

  const handleSaveHuntRename = (report: RealHuntReport) => {
    const trimmed = editingHuntValue.trim();
    const existingMeta = reportHuntMetaMap[report.id];
    if (!trimmed) {
      setEditingHuntReportId(null);
      return;
    }
    const baseRec =
      existingMeta ??
      recognizeHuntFromMonsters({
        killedMonsters: report.killedMonsters,
        durationSeconds: report.durationSeconds,
        creatureMap: resolvedCreatureMap,
        userAliases: readHuntAliases(userId),
      });
    if (baseRec) {
      upsertHuntAlias(
        {
          signatureHash: baseRec.signatureHash,
          displayName: trimmed,
          monsterKeys: Object.keys(baseRec.monsterWeights),
          monsterWeights: baseRec.monsterWeights,
          updatedAtMs: Date.now(),
        },
        userId,
      );
      saveReportHuntMeta(
        report.id,
        {
          ...baseRec,
          displayName: trimmed,
          nameSource: 'user-renamed',
          confidence: 'high',
          matchScorePct: 100,
        },
        userId,
        { preserveUserRenamed: false },
      );
    }
    setEditingHuntReportId(null);
  };

  const handleSaveLocalRtcProfile = () => {
    if (!selectedReport || !bestiarySummary || !huntRotationRec) return;
    const meta =
      reportHuntMetaMap[selectedReport.id] ??
      recognizeHuntFromMonsters({
        killedMonsters: selectedReport.killedMonsters,
        durationSeconds: selectedReport.durationSeconds,
        creatureMap: resolvedCreatureMap,
        userAliases: readHuntAliases(userId),
      });
    const huntKey = meta?.huntKey ?? `report_${selectedReport.id}`;
    const displayName = meta?.displayName ?? selectedReport.title;
    const maxMonsterDmg = bestiarySummary.rows.reduce(
      (max, row) => Math.max(max, row.bestiary?.maxDmg ?? 0),
      0,
    );
    const saved = upsertLocalRtcHuntProfile(
      {
        huntKey,
        displayName,
        vocation: huntRotationRec.vocation,
        rotationMode: huntRotationRec.rotationMode,
        weightedElements: huntRotationRec.weightedElements,
        weightedMitigationPct: huntRotationRec.weightedMitigationPct,
        maxMonsterDmg,
        suggestedSpellSlots: huntRotationRec.suggestedSpellSlots,
        suggestedRuneSlots: huntRotationRec.suggestedRuneSlots,
        suggestedOrderNames: huntRotationRec.suggestedOrderNames,
        suggestedDpsAoe: huntRotationRec.suggestedDpsAoe,
        suggestedGpPerHour: huntRotationRec.suggestedGpPerHour,
        suggestedKnightWeaponElement: huntRotationRec.suggestedKnightWeaponElement,
        ineffectiveAlerts: huntRotationRec.ineffectiveAlerts,
        matchedCount: bestiarySummary.matchedCount,
        totalCreatures: bestiarySummary.totalCreatures,
        pullAssumed: meta?.typicalBox ?? combatStats.aoeTargets ?? 8,
        source: 'hunt-local-draft',
        updatedAtMs: Date.now(),
      },
      userId,
    );
    setRtcProfileToast(
      formatMsg(dict.reports.huntRtcSavedHint, {
        name: saved.displayName,
        order:
          saved.suggestedOrderNames.slice(0, 3).join(' → ') || '—',
      }),
    );
    window.setTimeout(() => setRtcProfileToast(null), 3200);
  };

  const selectedHuntMeta = selectedReport
    ? (reportHuntMetaMap[selectedReport.id] ?? null)
    : null;
  const selectedRtcProfile = selectedHuntMeta
    ? (localRtcProfilesMap[selectedHuntMeta.huntKey] ?? null)
    : null;

  const openImportModal = () => {
    if (characters.length > 1) {
      setCharPickerState({ isOpen: true, returnToImport: false });
      return;
    }
    setSelectedCharacterSlotId(characters[0]?.slotId ?? null);
    setModalState({
      isOpen: true,
      mode: 'create',
      targetReport: null,
    });
  };

  const openImportWithGate = () => {
    if (isVisitorCapReached) {
      onRequireAuth();
      return;
    }
    if (overflowKind) {
      setPendingOverflowAction('import');
      return;
    }
    openImportModal();
  };

  const confirmOverflowAction = () => {
    const action = pendingOverflowAction;
    setPendingOverflowAction(null);
    if (action === 'import') openImportModal();
  };

  const handleSaveUnitPrice = (itemName: string) => {
    if (!selectedReport) return;
    const parsed = Number.parseFloat(editingPriceValue.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed < 0) {
      setEditingPriceItemKey(null);
      return;
    }
    const key = normalizePriceKey(itemName);
    const nextPrices = {
      ...(selectedReport.customItemPrices ?? {}),
      [key]: Math.round(parsed),
    };
    onUpdateReport({
      ...selectedReport,
      customItemPrices: nextPrices,
    });
    setEditingPriceItemKey(null);
  };

  const startEditingTitle = (
    report: RealHuntReport,
    area: 'list' | 'detail',
  ) => {
    setEditingTitleTarget({ reportId: report.id, area });
    setEditingTitleValue(report.title);
  };

  const handleSaveReportTitle = (report: RealHuntReport) => {
    const trimmed = editingTitleValue.trim();
    if (!trimmed) {
      setEditingTitleTarget(null);
      return;
    }
    if (trimmed !== report.title) {
      onUpdateReport({
        ...report,
        title: trimmed,
      });
    }
    setEditingTitleTarget(null);
  };

  const handleAssignReportsToCharacter = (
    targetReports: RealHuntReport[],
    chosen: CharacterProfile,
  ) => {
    const movedIds = new Set<string>();
    for (const rep of targetReports) {
      const sameCharAndVoc =
        rep.characterSlotId === chosen.slotId &&
        rep.vocation === chosen.vocation &&
        rep.characterName === chosen.name;
      if (sameCharAndVoc) continue;
      movedIds.add(rep.id);
      const changedOwnerOrVoc =
        rep.characterSlotId !== chosen.slotId ||
        rep.vocation !== chosen.vocation;
      onUpdateReport({
        ...rep,
        characterSlotId: chosen.slotId,
        characterName: chosen.name,
        vocation: chosen.vocation,
        linkedCombatSimId: changedOwnerOrVoc
          ? undefined
          : rep.linkedCombatSimId,
      });
    }
    if (movedIds.size > 0) {
      setChartSelectedIdsState(null);
      setChartBaselineIdState('');
      if (
        activeCharacter &&
        chosen.slotId !== activeCharacter.slotId &&
        selectedId &&
        movedIds.has(selectedId)
      ) {
        setSelectedId(null);
      }
    }
    setReassignModalState({ isOpen: false, reports: [] });
  };

  const handleApplyHunt = (report: RealHuntReport) => {
    onApplyToHunt(report);
    setAppliedToastId(report.id);
    window.setTimeout(() => {
      setAppliedToastId((curr) => (curr === report.id ? null : curr));
    }, 2600);
  };

  const handleApplyCombatClick = () => {
    if (!selectedReport || !huntRotationRec || !onApplyCombatSuggestion) return;
    onApplyCombatSuggestion(huntRotationRec, selectedReport);
    setAppliedCombatToastId(selectedReport.id);
    window.setTimeout(() => {
      setAppliedCombatToastId((curr) => (curr === selectedReport.id ? null : curr));
    }, 2600);
  };

  const sustainCoverage = useMemo(
    () => computeSustainCoverage(selectedReport?.analyserExtra),
    [selectedReport?.analyserExtra],
  );

  const calculatedSuppliesSum = useMemo(
    () => resolvedSupplies.reduce((acc, row) => acc + row.totalGp, 0),
    [resolvedSupplies],
  );

  const suppliesGameTarget =
    selectedReport?.analyserExtra?.goldValue ?? selectedReport?.supplies ?? 0;

  return (
    <div className="flex flex-col gap-4 md:gap-6">
      {/* Top Action Header */}
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-2 border-b border-[var(--thl-border)]">
        <div className="min-w-0">
          <h1 className="font-display text-xl md:text-2xl font-bold text-[var(--thl-text)] tracking-tight">
            {dict.reports.pageTitle}
          </h1>
          <p className="text-[13px] text-[var(--thl-text-muted)] mt-0.5 max-w-2xl">
            {dict.reports.pageSubtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span className="font-mono text-xs tabular-nums text-[var(--thl-text-muted)] mr-1">
            {formatMsg(dict.reports.quotaText, {
              used: isSignedIn ? savedReportsCount : reports.length,
              max: maxReportsAllowed,
            })}
            {temporaryReportId
              ? formatMsg(dict.reports.tempQuotaSuffix, { time: tempCountdown })
              : ''}
          </span>

          {canSideBySideCompare && (
            <>
              <button
                type="button"
                onClick={() => {
                  setIsChartCompareOpen((v) => {
                    const next = !v;
                    if (next) setIsSideBySideOpen(false);
                    return next;
                  });
                }}
                className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  isChartCompareOpen
                    ? 'bg-[var(--thl-card-high)] border-[var(--thl-accent)] text-[var(--thl-accent)] font-semibold'
                    : 'bg-[var(--thl-card)] border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-[var(--thl-text)]'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {isChartCompareOpen
                    ? dict.reports.chartCompareCloseBtn
                    : dict.reports.chartCompareBtn}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsSideBySideOpen((v) => {
                    const next = !v;
                    if (next) setIsChartCompareOpen(false);
                    return next;
                  });
                }}
                className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  isSideBySideOpen
                    ? 'bg-[var(--thl-card-high)] border-[var(--thl-accent)] text-[var(--thl-accent)] font-semibold'
                    : 'bg-[var(--thl-card)] border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-[var(--thl-text)]'
                }`}
              >
                <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {isSideBySideOpen
                    ? dict.reports.sideCompareCloseBtn
                    : dict.reports.sideCompareBtn}
                </span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={openImportWithGate}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap"
          >
            {isAtCap ? (
              <Lock className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Plus className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{dict.reports.importBtn}</span>
          </button>
        </div>
      </header>

      {/* Visitor 1-Report Limit / Temporary Session Report / Plan Quota Notices */}
      {!isSignedIn ? (
        <div className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <Lock className="w-4 h-4 text-[var(--thl-accent)] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[var(--thl-text)]">
                {formatMsg(dict.reports.visitorLimitBannerTitle, {
                  used: Math.min(reports.length, 1),
                })}
              </p>
              <p className="text-xs text-[var(--thl-text-muted)] mt-0.5">
                {dict.reports.visitorLimitBannerBody}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenPlans}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-xs font-medium text-[var(--thl-text)] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Crown className="w-3.5 h-3.5 text-[var(--thl-accent)]" aria-hidden="true" />
              <span>{dict.reports.visitorLimitCtaPlans}</span>
            </button>
            <button
              type="button"
              onClick={onRequireAuth}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{dict.reports.visitorLimitCtaSignIn}</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          {temporaryReportExpired && !temporaryReportId && (
            <div className="rounded-xl bg-[var(--thl-card)] border border-amber-500/35 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <Clock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-amber-200">
                    {dict.reports.tempExpiredBannerTitle}
                  </p>
                  <p className="text-xs text-[var(--thl-text-muted)] mt-0.5">
                    {formatMsg(dict.reports.tempExpiredBannerBody, {
                      minutes: TEMP_REPORT_TTL_MINUTES,
                    })}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onOpenPlans}
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-xs font-medium text-[var(--thl-text)] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Crown className="w-3.5 h-3.5 text-[var(--thl-accent)]" aria-hidden="true" />
                  <span>{dict.reports.visitorLimitCtaPlans}</span>
                </button>
                <button
                  type="button"
                  onClick={onDismissExpiredNotice}
                  aria-label={dict.common.close}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] hover:bg-[var(--thl-bg)] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {temporaryReportId ? (
            <div className="rounded-xl bg-[var(--thl-card)] border border-amber-500/35 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <Clock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-amber-200 font-mono tabular-nums">
                    {formatMsg(dict.reports.tempActiveBannerTitle, {
                      time: tempCountdown,
                    })}
                  </p>
                  <p className="text-xs text-[var(--thl-text-muted)] mt-0.5">
                    {dict.reports.tempActiveBannerBody}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {canSideBySideCompare && !isSideBySideOpen && (
                  <button
                    type="button"
                    onClick={() => setIsSideBySideOpen(true)}
                    className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap"
                  >
                    <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{dict.reports.sideCompareBtn}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenPlans}
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-xs font-medium text-[var(--thl-text)] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Crown className="w-3.5 h-3.5 text-[var(--thl-accent)]" aria-hidden="true" />
                  <span>{dict.reports.visitorLimitCtaPlans}</span>
                </button>
              </div>
            </div>
          ) : overflowKind ? (
            <div className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <Columns2 className="w-4 h-4 text-[var(--thl-accent)] shrink-0 mt-0.5" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[var(--thl-text)]">
                    {formatMsg(dict.reports.overflowBannerTitle, {
                      used: savedReportsCount,
                      max: plan.maxSimsPerTool,
                    })}
                  </p>
                  <p className="text-xs text-[var(--thl-text-muted)] mt-0.5">
                    {overflowKind === 'replace-oldest'
                      ? dict.reports.overflowPaidBannerBody
                      : formatMsg(dict.reports.overflowFreeBannerBody, {
                          minutes: TEMP_REPORT_TTL_MINUTES,
                        })}
                  </p>
                </div>
              </div>
              {overflowKind !== 'replace-oldest' && (
                <button
                  type="button"
                  onClick={onOpenPlans}
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-xs font-medium text-[var(--thl-text)] transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                >
                  <Crown className="w-3.5 h-3.5 text-[var(--thl-accent)]" aria-hidden="true" />
                  <span>{dict.reports.visitorLimitCtaPlans}</span>
                </button>
              )}
            </div>
          ) : null}
        </>
      )}

      {/* Multi-Report Graphical Comparison Panel (Logged-in users with 2+ reports) */}
      {isChartCompareOpen && canSideBySideCompare && (
        <ReportsChartComparisonPanel
          reports={reportsByRecency}
          selectedIds={resolvedChartSelectedIds}
          baselineId={resolvedChartBaselineId}
          potions={potions}
          combatStats={combatStats}
          huntLocationByReportId={huntLocationByReportId}
          planTier={plan.tier}
          isSignedIn={isSignedIn}
          isAdmin={isAdmin}
          userId={userId}
          onOpenPlans={onOpenPlans}
          onRequireAuth={onRequireAuth}
          onChangeSelectedIds={setChartSelectedIdsState}
          onChangeBaselineId={setChartBaselineIdState}
          onClose={() => setIsChartCompareOpen(false)}
        />
      )}

      {/* Side-by-Side 2-Report Comparator Panel (Logged-in users with 2+ reports) */}
      {isSideBySideOpen &&
        canSideBySideCompare &&
        resolvedCompareReportA &&
        resolvedCompareReportB && (
          <ReportsSideBySidePanel
            reports={reportsByRecency}
            reportsB={comparableReportsB}
            reportA={resolvedCompareReportA}
            reportB={resolvedCompareReportB}
            temporaryReportId={temporaryReportId}
            tempCountdown={tempCountdown}
            combatSims={combatSims}
            potions={potions}
            combatStats={combatStats}
            huntLocationByReportId={huntLocationByReportId}
            locale={locale}
            dict={dict}
            formatMsg={formatMsg}
            onSelectA={setCompareReportAId}
            onSelectB={setCompareReportBId}
            onClose={() => setIsSideBySideOpen(false)}
          />
        )}

      {/* Empty State */}
      {characterReports.length === 0 ? (
        <section className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-6 md:p-10 text-center flex flex-col items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-[var(--thl-accent-soft)] border border-[var(--thl-accent)]/30 flex items-center justify-center text-[var(--thl-accent)]">
            <BarChart3 className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="max-w-lg flex flex-col gap-1.5">
            <h2 className="font-display text-lg font-semibold text-[var(--thl-text)]">
              {activeCharacter && otherCharacterReportsCount > 0
                ? `Nenhum relatório para ${activeCharacter.name} (${VOCATION_META[activeCharacter.vocation].short})`
                : dict.reports.emptyTitle}
            </h2>
            <p className="text-[13px] text-[var(--thl-text-muted)] leading-relaxed">
              {activeCharacter && otherCharacterReportsCount > 0
                ? `${otherCharacterReportsCount} relatório(s) de outros personagens estão isolados para não misturar análises entre vocações ou personagens diferentes.`
                : dict.reports.emptyBody}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={openImportWithGate}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer"
            >
              <Upload className="w-4 h-4" aria-hidden="true" />
              <span>{dict.reports.emptyCta}</span>
            </button>
            <ImportExportHelpButton />
          </div>
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 md:gap-6 items-start">
          {/* Left Column: Saved Reports List + Filters */}
          <aside className="lg:col-span-4 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-3.5 md:p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--thl-text-muted)]">
                {formatMsg(dict.reports.sessionCountText, {
                  count: characterReports.length,
                })}
              </span>
              <span className="font-mono text-[11px] tabular-nums text-[var(--thl-text-muted)]">
                {formatMsg(dict.reports.quotaText, {
                  used: isSignedIn ? savedReportsCount : reports.length,
                  max: maxReportsAllowed,
                })}
                {temporaryReportId
                  ? formatMsg(dict.reports.tempQuotaSuffix, { time: tempCountdown })
                  : ''}
              </span>
            </div>

            {/* Search Input */}
            <div className="relative">
              <Search
                className="w-4 h-4 text-[var(--thl-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={dict.reports.searchPlaceholder}
                className="w-full min-h-[40px] pl-9 pr-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs text-[var(--thl-text)] placeholder:text-[var(--thl-text-muted)] focus:outline-none focus:border-[var(--thl-accent)]"
              />
            </div>

            {/* Vocation Filter (shown when no single active character is selected) */}
            {!activeCharacter ? (
              <div className="flex flex-wrap gap-1">
                <button
                  type="button"
                  onClick={() => setVocFilter('all')}
                  className={`min-h-[30px] px-2.5 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                    vocFilter === 'all'
                      ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] font-semibold'
                      : 'bg-[var(--thl-bg)] text-[var(--thl-text-muted)] border border-[var(--thl-border)] hover:text-[var(--thl-text)]'
                  }`}
                >
                  {dict.common.all}
                </button>
                {VOCATION_LIST.map((voc) => (
                  <button
                    key={voc}
                    type="button"
                    onClick={() => setVocFilter(voc)}
                    className={`min-h-[30px] px-2 rounded font-mono text-[11px] font-medium cursor-pointer transition-colors ${
                      vocFilter === voc
                        ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] font-semibold'
                        : 'bg-[var(--thl-bg)] text-[var(--thl-text-muted)] border border-[var(--thl-border)] hover:text-[var(--thl-text)]'
                    }`}
                  >
                    {VOCATION_META[voc].short}
                  </button>
                ))}
              </div>
            ) : (
              <div className="flex flex-col gap-1.5 px-1">
                <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--thl-text-muted)]">
                  <span className="truncate">
                    Personagem:{' '}
                    <strong className="font-semibold text-[var(--thl-text)]">
                      {activeCharacter.name}
                    </strong>{' '}
                    <span className="font-mono">
                      ({VOCATION_META[activeCharacter.vocation].short})
                    </span>
                  </span>
                  {otherCharacterReportsCount > 0 && (
                    <span className="font-mono tabular-nums shrink-0">
                      +{otherCharacterReportsCount} em outros
                    </span>
                  )}
                </div>
                {unassignedCharacterReports.length > 0 && (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-[11px]">
                    <span className="text-amber-200 truncate">
                      {unassignedCharacterReports.length} sem personagem
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setReassignModalState({
                          isOpen: true,
                          reports: unassignedCharacterReports,
                        })
                      }
                      className="inline-flex items-center gap-1 font-semibold text-amber-300 hover:text-amber-200 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <UserCheck className="w-3 h-3" aria-hidden="true" />
                      <span>Associar todos</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Report List */}
            <div className="flex flex-col gap-2 max-h-[460px] overflow-y-auto pr-0.5">
              {sortedReports.map((rep) => {
                const isSelected = selectedReport?.id === rep.id;
                const metrics = normalizeHuntReport(rep);
                const topMonster = rep.killedMonsters[0];
                const isConfirmDelete = pendingDeleteId === rep.id;
                const isEditingListTitle =
                  editingTitleTarget?.reportId === rep.id &&
                  editingTitleTarget?.area === 'list';

                return (
                  <div
                    key={rep.id}
                    className={`rounded-lg border p-3 transition-colors ${
                      isSelected
                        ? 'bg-[var(--thl-card-high)] border-[var(--thl-accent)]'
                        : 'bg-[var(--thl-bg)] border-[var(--thl-border)] hover:border-[var(--thl-text-muted)]/60'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      {isEditingListTitle ? (
                        <div className="flex items-center gap-1 min-w-0 flex-1">
                          <input
                            type="text"
                            value={editingTitleValue}
                            onChange={(e) => setEditingTitleValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                handleSaveReportTitle(rep);
                              } else if (e.key === 'Escape') {
                                setEditingTitleTarget(null);
                              }
                            }}
                            aria-label={dict.reports.renameReportInputLabel}
                            maxLength={80}
                            className="min-w-0 flex-1 px-2 py-0.5 rounded bg-[var(--thl-bg)] border border-[var(--thl-accent)] text-xs font-semibold text-[var(--thl-text)] focus:outline-none"
                            autoFocus
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveReportTitle(rep)}
                            aria-label={dict.common.save}
                            className="p-1 text-emerald-400 hover:text-emerald-300 cursor-pointer shrink-0"
                          >
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingTitleTarget(null)}
                            aria-label={dict.common.cancel}
                            className="p-1 text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] cursor-pointer shrink-0"
                          >
                            <X className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1 min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedId(rep.id);
                              setPendingDeleteId(null);
                            }}
                            title={rep.title}
                            className="min-w-0 text-left text-xs font-semibold tabular-nums text-[var(--thl-text)] hover:text-[var(--thl-accent)] truncate cursor-pointer transition-colors"
                          >
                            {rep.title}
                          </button>
                          <button
                            type="button"
                            onClick={() => startEditingTitle(rep, 'list')}
                            aria-label={`${dict.reports.renameReportBtn}: ${rep.title}`}
                            title={dict.reports.renameReportBtn}
                            className="p-0.5 rounded text-[var(--thl-accent)] opacity-70 hover:opacity-100 cursor-pointer shrink-0"
                          >
                            <Pencil className="w-3 h-3" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                      <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[var(--thl-card)] border border-[var(--thl-border)] text-[var(--thl-accent)] shrink-0">
                        {rep.vocation
                          ? VOCATION_META[rep.vocation].short
                          : rep.sourceFormat.toUpperCase()}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedId(rep.id);
                        setPendingDeleteId(null);
                      }}
                      className="w-full text-left flex flex-col gap-1.5 mt-1.5 cursor-pointer"
                    >
                      {reportHuntMetaMap[rep.id] && (
                        <div
                          className="flex items-center gap-1 text-[10px] text-[var(--thl-accent)]/90 truncate"
                          title={getHuntMetaHint(reportHuntMetaMap[rep.id])}
                        >
                          {reportHuntMetaMap[rep.id].nameSource ===
                          'user-renamed' ? (
                            <BookmarkCheck
                              className="w-3 h-3 shrink-0"
                              aria-hidden="true"
                            />
                          ) : reportHuntMetaMap[rep.id].nameSource ===
                            'auto-catalog' ? (
                            <Compass
                              className="w-3 h-3 shrink-0"
                              aria-hidden="true"
                            />
                          ) : (
                            <MapPin
                              className="w-3 h-3 shrink-0 text-amber-400/90"
                              aria-hidden="true"
                            />
                          )}
                          <span className="truncate font-medium">
                            {reportHuntMetaMap[rep.id].displayName}
                          </span>
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--thl-text-muted)]">
                        <span className="truncate">
                          {topMonster
                            ? `${formatNumber(topMonster.count, 0, locale)}x ${topMonster.name}`
                            : rep.sessionStart || '—'}
                        </span>
                        <span className="font-mono tabular-nums shrink-0">
                          {metrics.durationFormatted}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--thl-border)]/70 font-mono text-[11px] tabular-nums">
                        <span className="text-[var(--thl-text)]">
                          {formatGpCompact(metrics.xpPerHourReal, locale)} XP/h
                        </span>
                        <span
                          className={
                            metrics.balancePerHourReal >= 0
                              ? 'text-emerald-400'
                              : 'text-rose-400'
                          }
                        >
                          {metrics.balancePerHourReal >= 0 ? '+' : ''}
                          {formatGpCompact(metrics.balancePerHourReal, locale)}/h
                        </span>
                      </div>
                    </button>

                    <div className="flex items-center justify-between gap-2 mt-2 pt-1.5 border-t border-[var(--thl-border)]/50">
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <span className="text-[10px] text-[var(--thl-text-muted)] font-mono">
                          {hasExtraContent(rep.analyserExtra)
                            ? 'Supply + Impact OK'
                            : rep.sourceFormat.toUpperCase()}
                        </span>
                        {rep.id === temporaryReportId && (
                          <span className="font-mono text-[10px] tabular-nums px-1.5 py-0.5 rounded bg-amber-500/10 border border-amber-500/35 text-amber-300">
                            {formatMsg(dict.reports.tempCardBadge, {
                              time: tempCountdown,
                            })}
                          </span>
                        )}
                        {!rep.characterSlotId && characters.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setReassignModalState({
                                isOpen: true,
                                reports: [rep],
                              })
                            }
                            aria-label={`Associar personagem: ${rep.title}`}
                            title="Associar este relatório a um personagem"
                            className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-500/10 border border-amber-500/35 text-amber-300 hover:bg-amber-500/20 cursor-pointer whitespace-nowrap transition-colors"
                          >
                            <UserCheck className="w-3 h-3" aria-hidden="true" />
                            <span>Associar</span>
                          </button>
                        )}
                      </div>

                      {isConfirmDelete ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              removeReportHuntMeta(rep.id, userId);
                              onDeleteReport(rep.id);
                              setPendingDeleteId(null);
                            }}
                            className="px-2 py-0.5 rounded bg-rose-500/20 border border-rose-500/50 text-[10px] font-semibold text-rose-300 cursor-pointer"
                          >
                            Confirmar
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDeleteId(null)}
                            className="px-1.5 py-0.5 rounded text-[10px] text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] cursor-pointer"
                          >
                            {dict.common.cancel}
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-0.5 shrink-0">
                          {rep.characterSlotId && characters.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setReassignModalState({
                                  isOpen: true,
                                  reports: [rep],
                                })
                              }
                              aria-label={`Alterar personagem: ${rep.title}`}
                              title="Alterar personagem associado"
                              className="p-1 rounded text-[var(--thl-text-muted)] hover:text-[var(--thl-accent)] cursor-pointer"
                            >
                              <UserCheck
                                className="w-3.5 h-3.5"
                                aria-hidden="true"
                              />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setPendingDeleteId(rep.id)}
                            aria-label={dict.reports.deleteReportBtn}
                            title={dict.reports.deleteReportBtn}
                            className="p-1 rounded text-[var(--thl-text-muted)] hover:text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </aside>

          {/* Right Column: Selected Report Inspector */}
          {selectedReport && normalized && (
            <section className="lg:col-span-8 flex flex-col gap-4">
              {/* Report Title & Quick Actions Card */}
              <div className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4 md:p-5 flex flex-col gap-3.5">
                <div className="flex flex-col gap-3">
                  {/* Top Row: Title + Badges | Action Buttons */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
                      {editingTitleTarget?.reportId === selectedReport.id &&
                      editingTitleTarget?.area === 'detail' ? (
                        <div className="flex items-center gap-1.5 min-w-0 flex-1 max-w-md">
                          <input
                            type="text"
                            value={editingTitleValue}
                            onChange={(e) => setEditingTitleValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                handleSaveReportTitle(selectedReport);
                              } else if (e.key === 'Escape') {
                                setEditingTitleTarget(null);
                              }
                            }}
                            aria-label={dict.reports.renameReportInputLabel}
                            maxLength={80}
                            className="min-w-0 flex-1 px-2.5 py-1 rounded-md bg-[var(--thl-bg)] border border-[var(--thl-accent)] font-display text-base md:text-lg font-bold text-[var(--thl-text)] focus:outline-none"
                            autoFocus
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveReportTitle(selectedReport)}
                            aria-label={dict.common.save}
                            className="p-1.5 text-emerald-400 hover:text-emerald-300 cursor-pointer shrink-0"
                          >
                            <Check className="w-4 h-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingTitleTarget(null)}
                            aria-label={dict.common.cancel}
                            className="p-1.5 text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] cursor-pointer shrink-0"
                          >
                            <X className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 min-w-0">
                          <h2 className="font-display text-lg md:text-xl font-bold text-[var(--thl-text)] truncate">
                            {selectedReport.title}
                          </h2>
                          <button
                            type="button"
                            onClick={() =>
                              startEditingTitle(selectedReport, 'detail')
                            }
                            aria-label={dict.reports.renameReportBtn}
                            title={dict.reports.renameReportBtn}
                            className="p-1 rounded text-[var(--thl-accent)] opacity-70 hover:opacity-100 cursor-pointer shrink-0"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                      {selectedReport.vocation && (
                        <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded bg-[var(--thl-accent-soft)] text-[var(--thl-accent)] border border-[var(--thl-accent)]/30 shrink-0 whitespace-nowrap">
                          {VOCATION_META[selectedReport.vocation].label}
                        </span>
                      )}
                      {selectedReport.id === temporaryReportId && (
                        <span className="font-mono text-[11px] font-medium tabular-nums px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/35 text-amber-300 shrink-0 whitespace-nowrap">
                          {formatMsg(dict.reports.tempBadgeLabel, {
                            time: tempCountdown,
                          })}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setModalState({
                            isOpen: true,
                            mode: 'edit-extra',
                            targetReport: selectedReport,
                          })
                        }
                        className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-xs font-medium text-[var(--thl-text)] transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Pencil className="w-3.5 h-3.5 text-[var(--thl-accent)]" aria-hidden="true" />
                        <span>{dict.reports.editExtraBtn}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleApplyHunt(selectedReport)}
                        className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap"
                      >
                        <span>{dict.reports.applyToHuntBtn}</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {/* Full-width Metadata Rows: Duration, Session Timestamps & Hunt Location */}
                  <div className="flex flex-col gap-1.5 pt-2.5 border-t border-[var(--thl-border)]/50 text-xs text-[var(--thl-text-muted)]">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                      <span className="inline-flex items-center gap-1.5 font-mono tabular-nums whitespace-nowrap">
                        <Clock className="w-3.5 h-3.5 text-[var(--thl-accent)] shrink-0" aria-hidden="true" />
                        <span>
                          {dict.reports.exactDurationLabel}:{' '}
                          <strong className="text-[var(--thl-text)]">
                            {normalized.durationFormatted}
                          </strong>
                        </span>
                      </span>

                      {selectedReport.sessionStart && (
                        <span className="font-mono text-[11px] tabular-nums whitespace-nowrap">
                          {selectedReport.sessionStart} → {selectedReport.sessionEnd}
                        </span>
                      )}
                    </div>

                    {selectedHuntMeta && (
                      <div
                        data-testid="selected-hunt-recognition"
                        className="flex items-center gap-1.5 min-w-0"
                      >
                        {editingHuntReportId === selectedReport.id ? (
                          <div className="flex items-center gap-1 w-full max-w-sm">
                            <input
                              type="text"
                              value={editingHuntValue}
                              onChange={(e) => setEditingHuntValue(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  handleSaveHuntRename(selectedReport);
                                } else if (e.key === 'Escape') {
                                  setEditingHuntReportId(null);
                                }
                              }}
                              aria-label={dict.reports.huntRenameInputLabel}
                              maxLength={80}
                              autoFocus
                              className="min-w-0 flex-1 px-2 py-0.5 rounded bg-[var(--thl-bg)] border border-[var(--thl-accent)] text-xs text-[var(--thl-text)] focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveHuntRename(selectedReport)}
                              aria-label={dict.common.save}
                              className="p-1 text-emerald-400 hover:text-emerald-300 cursor-pointer shrink-0"
                            >
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingHuntReportId(null)}
                              aria-label={dict.common.cancel}
                              className="p-1 text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] cursor-pointer shrink-0"
                            >
                              <X className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        ) : (
                          <>
                            <span
                              title={getHuntMetaHint(selectedHuntMeta)}
                              className="inline-flex items-center gap-1.5 text-[11px] text-[var(--thl-text-muted)] min-w-0"
                            >
                              {selectedHuntMeta.nameSource === 'user-renamed' ? (
                                <BookmarkCheck
                                  className="w-3.5 h-3.5 text-emerald-400 shrink-0"
                                  aria-hidden="true"
                                />
                              ) : selectedHuntMeta.nameSource === 'auto-catalog' ? (
                                <Compass
                                  className="w-3.5 h-3.5 text-[var(--thl-accent)] shrink-0"
                                  aria-hidden="true"
                                />
                              ) : (
                                <MapPin
                                  className="w-3.5 h-3.5 text-amber-400 shrink-0"
                                  aria-hidden="true"
                                />
                              )}
                              <span className="font-medium text-[var(--thl-text)] truncate">
                                {selectedHuntMeta.displayName}
                              </span>
                              <span className="font-mono text-[10px] tabular-nums text-[var(--thl-text-muted)] shrink-0">
                                ({selectedHuntMeta.matchScorePct}%)
                              </span>
                              <Info
                                className="w-3 h-3 text-[var(--thl-text-muted)]/70 shrink-0"
                                aria-hidden="true"
                              />
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingHuntReportId(selectedReport.id);
                                setEditingHuntValue(selectedHuntMeta.displayName);
                              }}
                              aria-label={dict.reports.huntRenameBtn}
                              title={dict.reports.huntRenameBtn}
                              className="p-0.5 rounded text-[var(--thl-text-muted)] hover:text-[var(--thl-accent)] cursor-pointer shrink-0"
                            >
                              <Pencil className="w-3 h-3" aria-hidden="true" />
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {appliedToastId === selectedReport.id && (
                  <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-300 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{dict.reports.appliedToHuntToast}</span>
                  </div>
                )}

                {/* Short Session Notice */}
                {normalized.isShortSession && (
                  <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 px-3.5 py-2.5 flex items-start gap-2.5">
                    <AlertTriangle
                      className="w-4 h-4 text-amber-400 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div className="text-xs leading-relaxed">
                      <p className="font-semibold text-amber-300">
                        {formatMsg(dict.reports.shortSessionBannerTitle, {
                          duration: normalized.durationFormatted,
                        })}
                      </p>
                      <p className="text-[var(--thl-text-muted)] mt-0.5">
                        {formatMsg(dict.reports.shortSessionBannerBody, {
                          seconds: normalized.durationSeconds,
                          gameDmg: formatNumber(selectedReport.damageHourGame, 0, locale),
                        })}
                      </p>
                    </div>
                  </div>
                )}

                {/* 6 Normalized KPIs */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 md:gap-3">
                  <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-[var(--thl-text-muted)] block">
                        {xpKpiMode === 'raw'
                          ? dict.reports.kpiRawXpHour
                          : dict.reports.kpiXpGainHour}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setXpKpiMode((prev) => (prev === 'raw' ? 'gain' : 'raw'))
                        }
                        aria-label={
                          xpKpiMode === 'raw'
                            ? dict.reports.kpiXpToggleToGain
                            : dict.reports.kpiXpToggleToRaw
                        }
                        title={
                          xpKpiMode === 'raw'
                            ? dict.reports.kpiXpToggleToGain
                            : dict.reports.kpiXpToggleToRaw
                        }
                        className="shrink-0 rounded p-0.5 text-[var(--thl-text-muted)] hover:text-[var(--thl-accent)] hover:bg-[var(--thl-card-high)] transition-colors cursor-pointer"
                      >
                        <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                    <span className="font-mono text-base md:text-lg font-bold tabular-nums text-[var(--thl-text)] block mt-0.5">
                      {formatGpCompact(
                        xpKpiMode === 'raw'
                          ? normalized.rawXpPerHourReal
                          : normalized.xpPerHourReal,
                        locale,
                      )}
                    </span>
                    <span className="font-mono text-[10px] text-[var(--thl-text-muted)] tabular-nums block mt-0.5">
                      {dict.reports.rawTotalLabel}:{' '}
                      {formatGpCompact(
                        xpKpiMode === 'raw'
                          ? selectedReport.rawXpGain
                          : selectedReport.xpGain,
                        locale,
                      )}
                    </span>
                  </div>

                  <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-3">
                    <span className="text-[11px] text-[var(--thl-text-muted)] block">
                      {dict.reports.kpiLootHour}
                    </span>
                    <span className="font-mono text-base md:text-lg font-bold tabular-nums text-[var(--thl-text)] block mt-0.5">
                      {formatGpCompact(normalized.lootPerHourReal, locale)}
                    </span>
                    <span className="font-mono text-[10px] text-[var(--thl-text-muted)] tabular-nums block mt-0.5">
                      {dict.reports.rawTotalLabel}:{' '}
                      {formatNumber(selectedReport.loot, 0, locale)} gp
                    </span>
                  </div>

                  <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-3">
                    <span className="text-[11px] text-[var(--thl-text-muted)] block">
                      {dict.reports.kpiSuppliesHour}
                    </span>
                    <span className="font-mono text-base md:text-lg font-bold tabular-nums text-[var(--thl-text)] block mt-0.5">
                      {formatGpCompact(normalized.suppliesPerHourReal, locale)}
                    </span>
                    <span className="font-mono text-[10px] text-[var(--thl-text-muted)] tabular-nums block mt-0.5">
                      {dict.reports.rawTotalLabel}:{' '}
                      {formatNumber(selectedReport.supplies, 0, locale)} gp
                    </span>
                  </div>

                  <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-3">
                    <span className="text-[11px] text-[var(--thl-text-muted)] block">
                      {dict.reports.kpiBalanceHour}
                    </span>
                    <span
                      className={`font-mono text-base md:text-lg font-bold tabular-nums block mt-0.5 ${
                        normalized.balancePerHourReal >= 0
                          ? 'text-emerald-400'
                          : 'text-rose-400'
                      }`}
                    >
                      {normalized.balancePerHourReal >= 0 ? '+' : ''}
                      {formatGpCompact(normalized.balancePerHourReal, locale)}
                    </span>
                    <span className="font-mono text-[10px] text-[var(--thl-text-muted)] tabular-nums block mt-0.5">
                      {dict.reports.rawTotalLabel}:{' '}
                      {selectedReport.balance >= 0 ? '+' : ''}
                      {formatNumber(selectedReport.balance, 0, locale)} gp
                    </span>
                  </div>

                  <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-3">
                    <span className="text-[11px] text-[var(--thl-text-muted)] block">
                      {dict.reports.kpiDpsReal}
                    </span>
                    <span className="font-mono text-base md:text-lg font-bold tabular-nums text-[var(--thl-accent)] block mt-0.5">
                      {formatNumber(Math.round(normalized.dpsAvgReal), 0, locale)} DPS
                    </span>
                    <span className="font-mono text-[10px] text-[var(--thl-text-muted)] tabular-nums block mt-0.5">
                      {formatGpCompact(normalized.damagePerHourReal, locale)} dmg/h
                    </span>
                  </div>

                  <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-3">
                    <span className="text-[11px] text-[var(--thl-text-muted)] block">
                      {dict.reports.kpiCostPer1kkXp}
                    </span>
                    <span className="font-mono text-base md:text-lg font-bold tabular-nums text-[var(--thl-text)] block mt-0.5">
                      {formatGpCompact(normalized.costPer1kkXpReal, locale)}
                    </span>
                    <span className="font-mono text-[10px] text-[var(--thl-text-muted)] tabular-nums block mt-0.5">
                      {xpKpiMode === 'raw'
                        ? `XP Gain: ${formatGpCompact(normalized.xpPerHourReal, locale)}/h`
                        : `Raw: ${formatGpCompact(normalized.rawXpPerHourReal, locale)}/h`}
                    </span>
                  </div>
                </div>

                {/* Inspector Sub-Tabs */}
                <div
                  role="tablist"
                  className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-1 border-t border-[var(--thl-border)]"
                >
                  {(
                    [
                      { id: 'overview', label: dict.reports.tabOverview },
                      { id: 'supplies', label: dict.reports.tabSuppliesElements },
                      { id: 'monsters', label: dict.reports.tabMonstersLoot },
                      { id: 'compare', label: dict.reports.tabCompare },
                    ] as Array<{ id: DetailTab; label: string }>
                  ).map((tab) => {
                    const active = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setActiveTab(tab.id)}
                        className={`min-h-[38px] px-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap truncate ${
                          active
                            ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] font-semibold'
                            : 'bg-[var(--thl-bg)] text-[var(--thl-text-muted)] border border-[var(--thl-border)] hover:text-[var(--thl-text)]'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Tab 1: Overview */}
              {activeTab === 'overview' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4 flex flex-col gap-3">
                    <div className="flex items-center gap-2">
                      <Swords className="w-4 h-4 text-[var(--thl-accent)]" aria-hidden="true" />
                      <h3 className="text-sm font-semibold text-[var(--thl-text)]">
                        Combat & Damage
                      </h3>
                    </div>
                    <dl className="grid grid-cols-2 gap-3 text-xs">
                      <div>
                        <dt className="text-[var(--thl-text-muted)]">
                          {dict.reports.totalDamageLabel}
                        </dt>
                        <dd className="font-mono text-sm font-semibold tabular-nums text-[var(--thl-text)] mt-0.5">
                          {formatNumber(selectedReport.damage, 0, locale)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[var(--thl-text-muted)]">
                          {dict.reports.killsHourLabel}
                        </dt>
                        <dd className="font-mono text-sm font-semibold tabular-nums text-[var(--thl-text)] mt-0.5">
                          {formatNumber(Math.round(normalized.killsPerHourReal), 0, locale)} / h
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[var(--thl-text-muted)]">
                          {dict.reports.maxDpsLabel}
                        </dt>
                        <dd className="font-mono text-sm font-semibold tabular-nums text-[var(--thl-accent)] mt-0.5">
                          {selectedReport.analyserExtra?.maxDps
                            ? `${formatNumber(selectedReport.analyserExtra.maxDps, 0, locale)} DPS`
                            : '—'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[var(--thl-text-muted)]">
                          {dict.reports.allTimeHighDmgLabel}
                        </dt>
                        <dd className="font-mono text-sm font-semibold tabular-nums text-[var(--thl-text)] mt-0.5">
                          {selectedReport.analyserExtra?.allTimeHighDamage
                            ? formatNumber(
                                selectedReport.analyserExtra.allTimeHighDamage,
                                0,
                                locale,
                              )
                            : '—'}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4 flex flex-col gap-3">
                    <div className="flex items-center gap-2">
                      <Coins className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                      <h3 className="text-sm font-semibold text-[var(--thl-text)]">
                        Healing & Sustain
                      </h3>
                    </div>
                    <dl className="grid grid-cols-2 gap-3 text-xs">
                      <div>
                        <dt className="text-[var(--thl-text-muted)]">
                          {dict.reports.totalHealingLabel}
                        </dt>
                        <dd className="font-mono text-sm font-semibold tabular-nums text-[var(--thl-text)] mt-0.5">
                          {formatNumber(selectedReport.healing, 0, locale)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[var(--thl-text-muted)]">
                          {dict.reports.avgHpsLabel}
                        </dt>
                        <dd className="font-mono text-sm font-semibold tabular-nums text-emerald-400 mt-0.5">
                          {formatNumber(Math.round(normalized.hpsAvgReal), 0, locale)} HPS
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[var(--thl-text-muted)]">
                          {dict.reports.maxHpsLabel}
                        </dt>
                        <dd className="font-mono text-sm font-semibold tabular-nums text-[var(--thl-text)] mt-0.5">
                          {selectedReport.analyserExtra?.maxHps
                            ? `${formatNumber(selectedReport.analyserExtra.maxHps, 0, locale)} HPS`
                            : '—'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[var(--thl-text-muted)]">
                          {dict.reports.allTimeHighHealLabel}
                        </dt>
                        <dd className="font-mono text-sm font-semibold tabular-nums text-[var(--thl-text)] mt-0.5">
                          {selectedReport.analyserExtra?.allTimeHighHealing
                            ? formatNumber(
                                selectedReport.analyserExtra.allTimeHighHealing,
                                0,
                                locale,
                              )
                            : '—'}
                        </dd>
                      </div>
                      {selectedReport.analyserExtra?.damageReceivedTotal ? (
                        <>
                          <div>
                            <dt className="text-[var(--thl-text-muted)]">
                              {dict.reports.extraDamageReceivedLabel}
                            </dt>
                            <dd className="font-mono text-sm font-semibold tabular-nums text-[var(--thl-text)] mt-0.5">
                              {formatNumber(
                                selectedReport.analyserExtra.damageReceivedTotal,
                                0,
                                locale,
                              )}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[var(--thl-text-muted)]">
                              {dict.reports.extraMaxDamageReceivedDpsLabel}
                            </dt>
                            <dd className="font-mono text-sm font-semibold tabular-nums text-[var(--thl-text)] mt-0.5">
                              {selectedReport.analyserExtra.maxDamageReceivedDps
                                ? `${formatNumber(selectedReport.analyserExtra.maxDamageReceivedDps, 0, locale)} DPS`
                                : '—'}
                            </dd>
                          </div>
                          {sustainCoverage !== null && (
                            <div>
                              <dt className="text-[var(--thl-text-muted)]">
                                {dict.reports.healingCoverageLabel}
                              </dt>
                              <dd className="font-mono text-sm font-semibold tabular-nums text-emerald-400 mt-0.5">
                                {formatNumber(sustainCoverage, 0, locale)}%
                              </dd>
                            </div>
                          )}
                        </>
                      ) : null}
                    </dl>
                  </div>
                </div>
              )}

              {/* Tab 2: Supplies & Elements */}
              {activeTab === 'supplies' && (
                <div className="flex flex-col gap-4">
                  {!hasExtraContent(selectedReport.analyserExtra) ? (
                    <div className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-6 text-center flex flex-col items-center gap-3">
                      <h3 className="text-sm font-semibold text-[var(--thl-text)]">
                        {dict.reports.noExtraDataTitle}
                      </h3>
                      <p className="text-xs text-[var(--thl-text-muted)] max-w-md">
                        {dict.reports.noExtraDataBody}
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          setModalState({
                            isOpen: true,
                            mode: 'edit-extra',
                            targetReport: selectedReport,
                          })
                        }
                        className="inline-flex items-center gap-1.5 min-h-[38px] px-4 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-xs font-semibold cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{dict.reports.addExtraDataBtn}</span>
                      </button>
                    </div>
                  ) : (
                    <>
                      {/* Elemental Breakdown */}
                      {realElementShares.length > 0 && (
                        <div className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4 flex flex-col gap-3">
                          <div className="flex items-center gap-2">
                            <Flame className="w-4 h-4 text-[var(--thl-accent)]" aria-hidden="true" />
                            <h3 className="text-sm font-semibold text-[var(--thl-text)]">
                              {dict.reports.damageTypesTitle}
                            </h3>
                          </div>

                          <div className="flex flex-col gap-2.5">
                            {realElementShares.map((item) => (
                              <div key={item.element} className="flex flex-col gap-1">
                                <div className="flex items-center justify-between text-xs">
                                  <span
                                    className={`font-medium ${ELEMENT_TEXT_CLASS[item.element]}`}
                                  >
                                    {item.element}
                                  </span>
                                  <span className="font-mono tabular-nums text-[var(--thl-text)]">
                                    {formatNumber(item.damage, 0, locale)} (
                                    {item.sharePct.toFixed(1)}%)
                                  </span>
                                </div>
                                <div className="h-2 rounded-full bg-[var(--thl-bg)] overflow-hidden">
                                  <div
                                    className={`h-full rounded-full ${ELEMENT_COLOR_CLASS[item.element]}`}
                                    style={{
                                      width: `${Math.min(100, Math.max(2, item.sharePct))}%`,
                                    }}
                                  />
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Supplies Breakdown Table + Inline GP Price Editing */}
                      {resolvedSupplies.length > 0 && (
                        <div className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4 flex flex-col gap-3">
                          <h3 className="text-sm font-semibold text-[var(--thl-text)]">
                            {dict.reports.suppliesBreakdownTitle}
                          </h3>

                          <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse text-xs">
                              <thead>
                                <tr className="border-b border-[var(--thl-border)] text-[var(--thl-text-muted)]">
                                  <th className="py-2 pr-3 font-medium">
                                    {dict.reports.colItem}
                                  </th>
                                  <th className="py-2 px-2 font-medium text-right">
                                    {dict.reports.colQtySession}
                                  </th>
                                  <th className="py-2 px-2 font-medium text-right">
                                    {dict.reports.colQtyHour}
                                  </th>
                                  <th className="py-2 px-2 font-medium text-right">
                                    {dict.reports.colUnitPrice}
                                  </th>
                                  <th className="py-2 px-2 font-medium text-right">
                                    {dict.reports.colTotalCost}
                                  </th>
                                  <th className="py-2 pl-2 font-medium text-right">
                                    {dict.reports.colCostHour}
                                  </th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[var(--thl-border)]/60">
                                {resolvedSupplies.map((row) => {
                                  const priceKey = normalizePriceKey(row.name);
                                  const isEditing = editingPriceItemKey === priceKey;
                                  const sourceLabel =
                                    row.priceSource === 'potions'
                                      ? dict.reports.priceSourcePotions
                                      : row.priceSource === 'runes'
                                        ? dict.reports.priceSourceRunes
                                        : row.priceSource === 'ammo'
                                          ? dict.reports.priceSourceAmmo
                                          : row.priceSource === 'custom'
                                            ? dict.reports.priceSourceCustom
                                            : dict.reports.priceSourceUnknown;

                                  return (
                                    <tr key={row.name}>
                                      <td className="py-2.5 pr-3">
                                        <span className="font-medium text-[var(--thl-text)] block">
                                          {row.name}
                                        </span>
                                        <span className="text-[10px] text-[var(--thl-text-muted)]">
                                          {sourceLabel}
                                        </span>
                                      </td>
                                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[var(--thl-text)]">
                                        {formatNumber(row.count, 0, locale)}
                                      </td>
                                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[var(--thl-text-muted)]">
                                        {formatNumber(Math.round(row.perHourCount), 0, locale)}
                                      </td>
                                      <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                                        {isEditing ? (
                                          <div className="inline-flex items-center justify-end gap-1">
                                            <input
                                              type="number"
                                              min={0}
                                              value={editingPriceValue}
                                              onChange={(e) =>
                                                setEditingPriceValue(e.target.value)
                                              }
                                              onKeyDown={(e) => {
                                                if (e.key === 'Enter') {
                                                  handleSaveUnitPrice(row.name);
                                                } else if (e.key === 'Escape') {
                                                  setEditingPriceItemKey(null);
                                                }
                                              }}
                                              className="w-16 px-1.5 py-0.5 rounded bg-[var(--thl-bg)] border border-[var(--thl-accent)] text-right text-xs text-[var(--thl-text)]"
                                              autoFocus
                                            />
                                            <button
                                              type="button"
                                              onClick={() => handleSaveUnitPrice(row.name)}
                                              className="p-1 text-emerald-400 cursor-pointer"
                                            >
                                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                            </button>
                                          </div>
                                        ) : (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setEditingPriceItemKey(priceKey);
                                              setEditingPriceValue(
                                                row.unitPriceGp !== null
                                                  ? String(row.unitPriceGp)
                                                  : '',
                                              );
                                            }}
                                            className="inline-flex items-center gap-1 text-[var(--thl-accent)] hover:underline cursor-pointer"
                                          >
                                            <span>
                                              {row.unitPriceGp !== null
                                                ? `${formatNumber(row.unitPriceGp, 0, locale)} gp`
                                                : '— gp'}
                                            </span>
                                            <Pencil className="w-3 h-3 opacity-70" aria-hidden="true" />
                                          </button>
                                        )}
                                      </td>
                                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[var(--thl-text)]">
                                        {formatNumber(Math.round(row.totalGp), 0, locale)} gp
                                      </td>
                                      <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-[var(--thl-text)]">
                                        {formatGpCompact(row.perHourGp, locale)}/h
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>

                          {/* Reconciliation Box */}
                          <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-3 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                            <div>
                              <span className="text-[var(--thl-text-muted)] block">
                                {dict.reports.reconcileGameSupplies}
                              </span>
                              <span className="font-mono font-semibold tabular-nums text-[var(--thl-text)]">
                                {formatNumber(suppliesGameTarget, 0, locale)} gp
                              </span>
                            </div>
                            <div>
                              <span className="text-[var(--thl-text-muted)] block">
                                {dict.reports.reconcileCalculatedSum}
                              </span>
                              <span className="font-mono font-semibold tabular-nums text-[var(--thl-text)]">
                                {formatNumber(Math.round(calculatedSuppliesSum), 0, locale)} gp
                              </span>
                            </div>
                            <div>
                              <span className="text-[var(--thl-text-muted)] block">
                                {dict.reports.reconcileDiff}
                              </span>
                              <span className="font-mono font-semibold tabular-nums text-[var(--thl-accent)]">
                                {formatNumber(
                                  Math.round(calculatedSuppliesSum - suppliesGameTarget),
                                  0,
                                  locale,
                                )}{' '}
                                gp
                              </span>
                            </div>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* Tab 3: Monsters & Loot */}
              {activeTab === 'monsters' && (
                <div className="flex flex-col gap-4">
                  {selectedReport.killedMonsters.length > 0 && bestiarySummary && (
                    <div className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4 flex flex-col gap-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <BookOpen
                            className="w-4 h-4 text-[var(--thl-accent)] shrink-0"
                            aria-hidden="true"
                          />
                          <h3 className="text-sm font-semibold text-[var(--thl-text)] truncate">
                            {dict.reports.bestiaryCardTitle}
                          </h3>
                        </div>
                        <span className="text-[11px] font-mono text-[var(--thl-text-muted)]">
                          {isBestiaryLoading
                            ? dict.reports.bestiaryLoadingLabel
                            : dict.reports.bestiaryCacheBadge}
                        </span>
                      </div>

                      {bestiarySummary.matchedCount > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                          <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-3">
                            <span className="text-[11px] text-[var(--thl-text-muted)] block">
                              {dict.reports.bestiaryHpAuditLabel}
                            </span>
                            <span className="font-mono text-sm font-bold tabular-nums text-[var(--thl-text)] block mt-0.5">
                              {formatNumber(bestiarySummary.theoreticalTotalHp, 0, locale)}{' '}
                              HP
                            </span>
                            <span className="font-mono text-[10px] text-[var(--thl-text-muted)] tabular-nums block mt-0.5">
                              Real: {formatNumber(selectedReport.damage, 0, locale)}
                              {bestiarySummary.damageToHpRatio !== null
                                ? ` (${(bestiarySummary.damageToHpRatio * 100).toFixed(1)}%)`
                                : ''}
                            </span>
                          </div>

                          <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-3">
                            <span className="text-[11px] text-[var(--thl-text-muted)] block">
                              {dict.reports.bestiaryXpAuditLabel}
                            </span>
                            <span className="font-mono text-sm font-bold tabular-nums text-[var(--thl-text)] block mt-0.5">
                              {formatNumber(bestiarySummary.theoreticalBaseExp, 0, locale)}{' '}
                              XP
                            </span>
                            <span className="font-mono text-[10px] text-[var(--thl-text-muted)] tabular-nums block mt-0.5">
                              Raw: {formatNumber(selectedReport.rawXpGain, 0, locale)}
                              {bestiarySummary.rawXpToBaseXpRatio !== null
                                ? ` (${bestiarySummary.rawXpToBaseXpRatio.toFixed(2)}x)`
                                : ''}
                            </span>
                          </div>

                          <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-3">
                            <span className="text-[11px] text-[var(--thl-text-muted)] block">
                              {dict.reports.bestiaryWeightedMitLabel}
                            </span>
                            <span className="font-mono text-sm font-bold tabular-nums text-[var(--thl-accent)] block mt-0.5">
                              {bestiarySummary.weightedMitigationPct.toFixed(2)}%
                            </span>
                            <span className="font-mono text-[10px] text-[var(--thl-text-muted)] tabular-nums block mt-0.5">
                              {bestiarySummary.matchedCount}/{bestiarySummary.totalCreatures}
                            </span>
                          </div>

                          <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-3 flex flex-col gap-1.5">
                            <div>
                              <span className="text-[11px] text-[var(--thl-text-muted)] block">
                                {dict.reports.bestiaryBestElementsLabel}
                              </span>
                              <div className="flex flex-wrap gap-1 mt-0.5">
                                {bestiarySummary.bestElements.map((item) => (
                                  <span
                                    key={item.element}
                                    className={`inline-flex items-center px-1.5 py-0.5 rounded bg-[var(--thl-card)] border border-[var(--thl-border)] font-mono text-[10px] font-semibold ${
                                      ELEMENT_TEXT_CLASS[
                                        item.element as AnalyserElementType
                                      ] ?? 'text-emerald-400'
                                    }`}
                                  >
                                    {item.element} {item.pct}%
                                  </span>
                                ))}
                              </div>
                            </div>

                            {bestiarySummary.avoidElements.length > 0 && (
                              <div>
                                <span className="text-[11px] text-[var(--thl-text-muted)] block">
                                  {dict.reports.bestiaryAvoidElementsLabel}
                                </span>
                                <div className="flex flex-wrap gap-1 mt-0.5">
                                  {bestiarySummary.avoidElements.map((item) => (
                                    <span
                                      key={item.element}
                                      className="inline-flex items-center px-1.5 py-0.5 rounded bg-rose-500/10 border border-rose-500/30 font-mono text-[10px] font-semibold text-rose-300"
                                    >
                                      {item.element} {item.pct}%
                                    </span>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      {bestiarySummary.unmatchedNames.length > 0 && !isBestiaryLoading && (
                        <p className="text-[11px] text-[var(--thl-text-muted)]">
                          {dict.reports.bestiaryPartialNotice} (
                          {bestiarySummary.unmatchedNames.join(', ')})
                        </p>
                      )}

                      {huntRotationRec && huntRotationRec.hasMatch && (
                        <div className="pt-3 border-t border-[var(--thl-border)] flex flex-col gap-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2 min-w-0">
                              <span className="text-xs font-medium text-[var(--thl-text)] inline-flex items-center gap-1.5">
                                <Sparkles
                                  className="w-3.5 h-3.5 text-[var(--thl-accent)] shrink-0"
                                  aria-hidden="true"
                                />
                                <span>
                                  RTC Caster ·{' '}
                                  {selectedRtcProfile?.displayName ??
                                    selectedHuntMeta?.displayName ??
                                    selectedReport.title}
                                </span>
                              </span>
                              <span className="font-mono text-[10px] text-[var(--thl-text-muted)]">
                                {dict.reports.huntRtcLocalDraftTag}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={handleSaveLocalRtcProfile}
                                className="inline-flex items-center gap-1.5 min-h-[32px] px-2.5 rounded-lg border border-[var(--thl-border)] bg-[var(--thl-bg)] text-[11px] font-medium text-[var(--thl-text)] hover:border-[var(--thl-accent)] hover:text-[var(--thl-accent)] cursor-pointer transition-colors"
                              >
                                <BookmarkCheck
                                  className="w-3.5 h-3.5"
                                  aria-hidden="true"
                                />
                                <span>
                                  {selectedRtcProfile
                                    ? dict.reports.huntRtcUpdateBtn
                                    : dict.reports.huntRtcCreateBtn}
                                </span>
                              </button>

                              {onApplyCombatSuggestion && selectedRtcProfile && (
                                <button
                                  type="button"
                                  onClick={handleApplyCombatClick}
                                  className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-[11px] font-semibold hover:opacity-90 cursor-pointer transition-opacity"
                                >
                                  <Swords
                                    className="w-3.5 h-3.5"
                                    aria-hidden="true"
                                  />
                                  <span>{dict.reports.huntRtcApplyBtn}</span>
                                </button>
                              )}
                            </div>
                          </div>

                          <p className="text-[11px] text-[var(--thl-text-muted)] leading-relaxed">
                            {dict.reports.huntRtcDisclaimerHint}
                          </p>

                          {rtcProfileToast && (
                            <p className="text-[11px] text-emerald-400 font-medium">
                              {rtcProfileToast}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                    <div className="lg:col-span-7 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4 flex flex-col gap-3">
                      <h3 className="text-sm font-semibold text-[var(--thl-text)]">
                        {dict.reports.killedMonstersTitle}
                      </h3>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="border-b border-[var(--thl-border)] text-[var(--thl-text-muted)]">
                              <th className="py-2 pr-2 font-medium">
                                {dict.reports.colCreature}
                              </th>
                              <th className="py-2 px-2 font-medium text-right">
                                {dict.reports.colCount}
                              </th>
                              <th className="py-2 px-2 font-medium text-right">
                                {dict.reports.colRateHour}
                              </th>
                              <th className="py-2 px-2 font-medium text-right">
                                {dict.reports.bestiaryColStats}
                              </th>
                              <th className="py-2 px-2 font-medium">
                                {dict.reports.bestiaryColElements}
                              </th>
                              <th className="py-2 pl-2 font-medium text-right">
                                {dict.reports.bestiaryColPace}
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--thl-border)]/60">
                            {(bestiarySummary?.rows ?? []).map((row) => (
                              <tr key={row.name}>
                                <td className="py-2 pr-2 text-[var(--thl-text)] font-medium">
                                  <span>{row.name}</span>
                                  {row.bestiary?.bestiaryClass && (
                                    <span className="block text-[10px] text-[var(--thl-text-muted)]">
                                      {row.bestiary.bestiaryClass}
                                      {row.bestiary.bestiaryLevel
                                        ? ` · ${row.bestiary.bestiaryLevel}`
                                        : ''}
                                    </span>
                                  )}
                                </td>
                                <td className="py-2 px-2 text-right font-mono tabular-nums text-[var(--thl-text)]">
                                  {formatNumber(row.count, 0, locale)}
                                </td>
                                <td className="py-2 px-2 text-right font-mono tabular-nums text-[var(--thl-text-muted)]">
                                  {formatNumber(Math.round(row.killsPerHour), 0, locale)}/h
                                </td>
                                <td className="py-2 px-2 text-right font-mono tabular-nums text-[11px]">
                                  {row.bestiary ? (
                                    <div className="flex flex-col items-end">
                                      <span className="text-[var(--thl-text)]">
                                        {formatNumber(row.bestiary.hp, 0, locale)} HP ·{' '}
                                        {formatNumber(row.bestiary.exp, 0, locale)} XP
                                      </span>
                                      <span className="text-[10px] text-[var(--thl-text-muted)]">
                                        Mit {row.bestiary.mitigationPct}%
                                      </span>
                                    </div>
                                  ) : (
                                    <span className="text-[10px] text-[var(--thl-text-muted)]">
                                      {isBestiaryLoading
                                        ? '...'
                                        : dict.reports.bestiaryUnmatchedLabel}
                                    </span>
                                  )}
                                </td>
                                <td className="py-2 px-2 text-[11px]">
                                  {row.bestiary ? (
                                    <div className="flex flex-wrap gap-1">
                                      {row.topElement && (
                                        <span
                                          className={`px-1.5 py-0.5 rounded bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-[10px] ${
                                            ELEMENT_TEXT_CLASS[
                                              row.topElement
                                                .element as AnalyserElementType
                                            ] ?? 'text-emerald-400'
                                          }`}
                                        >
                                          {row.topElement.element} {row.topElement.pct}%
                                        </span>
                                      )}
                                      {row.worstElement &&
                                        row.worstElement.pct <= 85 && (
                                          <span className="px-1.5 py-0.5 rounded bg-rose-500/10 border border-rose-500/30 font-mono text-[10px] text-rose-300">
                                            {row.worstElement.element}{' '}
                                            {row.worstElement.pct}%
                                          </span>
                                        )}
                                    </div>
                                  ) : (
                                    <span className="text-[var(--thl-text-muted)]">—</span>
                                  )}
                                </td>
                                <td className="py-2 pl-2 text-right font-mono tabular-nums text-[11px]">
                                  {row.bestiary &&
                                  row.bestiary.bestiaryKills > 0 &&
                                  row.estimatedHoursToFinish !== null ? (
                                    <div className="flex flex-col items-end">
                                      <span className="text-[var(--thl-text)]">
                                        {formatMsg(dict.reports.bestiaryEtaLabel, {
                                          hours: row.estimatedHoursToFinish.toFixed(1),
                                          target: formatNumber(
                                            row.bestiary.bestiaryKills,
                                            0,
                                            locale,
                                          ),
                                          pts: String(row.bestiary.charmPoints),
                                        })}
                                      </span>
                                      {row.bestiaryProgressPct !== null && (
                                        <span className="text-[10px] text-[var(--thl-accent)]">
                                          {formatMsg(
                                            dict.reports.bestiaryDoneSessionLabel,
                                            {
                                              pct: row.bestiaryProgressPct.toFixed(1),
                                            },
                                          )}
                                        </span>
                                      )}
                                    </div>
                                  ) : (
                                    <span className="text-[var(--thl-text-muted)]">—</span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    <div className="lg:col-span-5 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4 flex flex-col gap-3">
                      <h3 className="text-sm font-semibold text-[var(--thl-text)]">
                        {dict.reports.lootedItemsTitle}
                      </h3>
                      <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="border-b border-[var(--thl-border)] text-[var(--thl-text-muted)]">
                              <th className="py-2 pr-2 font-medium">
                                {dict.reports.colLootItem}
                              </th>
                              <th className="py-2 px-2 font-medium text-right">
                                {dict.reports.colCount}
                              </th>
                              <th className="py-2 pl-2 font-medium text-right">
                                {dict.reports.colRateHour}
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--thl-border)]/60">
                            {selectedReport.lootedItems.map((item) => (
                              <tr key={item.name}>
                                <td className="py-2 pr-2 text-[var(--thl-text)]">
                                  {item.name}
                                </td>
                                <td className="py-2 px-2 text-right font-mono tabular-nums text-[var(--thl-text)]">
                                  {formatNumber(item.count, 0, locale)}
                                </td>
                                <td className="py-2 pl-2 text-right font-mono tabular-nums text-[var(--thl-text-muted)]">
                                  {formatNumber(
                                    Math.round(
                                      (item.count * 3600) /
                                        Math.max(1, selectedReport.durationSeconds),
                                    ),
                                    0,
                                    locale,
                                  )}
                                  /h
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Tab 4: Compare with Saved Simulations */}
              {activeTab === 'compare' && (
                <div className="flex flex-col gap-4">
                  <div className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4 flex flex-col gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-[var(--thl-text)]">
                        {dict.reports.compareHeaderTitle}
                      </h3>
                      <p className="text-xs text-[var(--thl-text-muted)] mt-0.5">
                        {dict.reports.compareHeaderSub}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <label className="flex flex-col gap-1 text-xs">
                        <span className="text-[var(--thl-text-muted)] font-medium">
                          {dict.reports.selectCombatSimLabel}
                        </span>
                        <select
                          value={
                            linkedCombatSim
                              ? linkedCombatSim.simId
                              : selectedReport.linkedCombatSnapshot
                                ? '__snapshot__'
                                : ''
                          }
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === '__snapshot__') {
                              onUpdateReport({
                                ...selectedReport,
                                linkedCombatSimId: undefined,
                                linkedCombatChanged: false,
                              });
                              return;
                            }
                            onUpdateReport({
                              ...selectedReport,
                              linkedCombatSimId: val || undefined,
                              linkedCombatChanged: true,
                            });
                          }}
                          className="min-h-[40px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs text-[var(--thl-text)] cursor-pointer"
                        >
                          {selectedReport.linkedCombatSnapshot ? (
                            <option value="__snapshot__">
                              {formatMsg(dict.reports.snapshotRestoreOption, {
                                title:
                                  selectedReport.linkedCombatTitle ||
                                  dict.reports.importCompActiveOption,
                              })}
                            </option>
                          ) : (
                            <option value="">{dict.reports.noCombatSimsOption}</option>
                          )}
                          {combatSims.map((sim) => (
                            <option key={sim.simId} value={sim.simId}>
                              {sim.title} ({sim.summaryMetric})
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="flex flex-col gap-1 text-xs">
                        <span className="text-[var(--thl-text-muted)] font-medium">
                          {dict.reports.selectHuntSimLabel}
                        </span>
                        <select
                          value={linkedHuntSim?.simId ?? ''}
                          onChange={(e) =>
                            onUpdateReport({
                              ...selectedReport,
                              linkedHuntSimId: e.target.value || undefined,
                            })
                          }
                          className="min-h-[40px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs text-[var(--thl-text)] cursor-pointer"
                        >
                          <option value="">{dict.reports.noHuntSimsOption}</option>
                          {huntSims.map((sim) => (
                            <option key={sim.simId} value={sim.simId}>
                              {sim.title} ({sim.summaryMetric})
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    {/* Distortion Warning when composition changed after import or vocation mismatches */}
                    {(selectedReport.linkedCombatChanged ||
                      (simulatedCombatAnalysis &&
                        simulatedCombatAnalysis.vocation !==
                          (selectedReport.vocation ?? combatStats.vocation))) && (
                      <div className="rounded-lg bg-amber-500/10 border border-amber-500/35 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div className="flex items-start gap-2 text-xs text-amber-200 min-w-0">
                          <AlertTriangle
                            className="w-4 h-4 text-amber-400 shrink-0 mt-0.5"
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <p className="font-semibold text-amber-300">
                              {dict.reports.compareDistortionWarningTitle}
                            </p>
                            <p className="text-amber-200/90 mt-0.5 leading-relaxed">
                              {dict.reports.compareDistortionWarningBody}
                            </p>
                          </div>
                        </div>
                        {selectedReport.linkedCombatChanged &&
                          selectedReport.linkedCombatSnapshot && (
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateReport({
                                  ...selectedReport,
                                  linkedCombatSimId: undefined,
                                  linkedCombatChanged: false,
                                })
                              }
                              className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-lg bg-[var(--thl-bg)] border border-amber-500/40 hover:border-amber-400 text-[11px] font-semibold text-amber-200 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                            >
                              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{dict.reports.restoreOriginalCompBtn}</span>
                            </button>
                          )}
                      </div>
                    )}

                    {!activeCombatPayload && !linkedHuntSim && (
                      <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] px-3.5 py-2.5 text-xs text-[var(--thl-text-muted)]">
                        {dict.reports.noLinkedSimWarning}
                      </div>
                    )}
                  </div>

                  {/* Hunt-Specific Damage & Rotation Advisor */}
                  {huntRotationRec && huntRotationRec.hasMatch && (
                    <div className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4 flex flex-col gap-3">
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h4 className="text-sm font-semibold text-[var(--thl-text)] flex items-center gap-2">
                            <Sparkles
                              className="w-4 h-4 text-[var(--thl-accent)] shrink-0"
                              aria-hidden="true"
                            />
                            <span>{dict.reports.advisorTitle}</span>
                          </h4>
                          <p className="text-xs text-[var(--thl-text-muted)] mt-0.5">
                            {formatMsg(dict.reports.advisorSubtitle, {
                              voc: VOCATION_META[huntRotationRec.vocation].label,
                            })}
                          </p>
                        </div>

                        {onApplyCombatSuggestion && (
                          <button
                            type="button"
                            onClick={handleApplyCombatClick}
                            className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-xs font-semibold hover:opacity-95 transition-opacity cursor-pointer shrink-0 whitespace-nowrap"
                          >
                            <span>{dict.reports.advisorApplyCombatBtn}</span>
                            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>

                      {appliedCombatToastId === selectedReport.id && (
                        <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
                          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>{dict.reports.advisorAppliedCombatToast}</span>
                        </div>
                      )}

                      {huntRotationRec.ineffectiveAlerts.length > 0 && (
                        <div className="rounded-lg bg-rose-500/10 border border-rose-500/35 px-3.5 py-2.5 flex items-start gap-2 text-xs text-rose-200">
                          <AlertTriangle
                            className="w-4 h-4 text-rose-400 shrink-0 mt-0.5"
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <p className="font-semibold text-rose-300">
                              {dict.reports.advisorAlertImmunityTitle}
                            </p>
                            <ul className="mt-1 flex flex-wrap gap-2">
                              {huntRotationRec.ineffectiveAlerts.map((alert) => (
                                <li
                                  key={`${alert.spellName}-${alert.element}`}
                                  className="px-2 py-0.5 rounded bg-[var(--thl-bg)] border border-rose-500/30 font-mono text-[11px] text-rose-200"
                                >
                                  {formatMsg(dict.reports.advisorAlertImmunityItem, {
                                    spell: alert.spellName,
                                    element: alert.element,
                                    pct: String(alert.sensitivityPct),
                                  })}
                                </li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-3">
                          <span className="text-[11px] text-[var(--thl-text-muted)] block">
                            {dict.reports.advisorSuggestedDpsLabel}
                          </span>
                          <span className="font-mono text-base font-bold tabular-nums text-[var(--thl-accent)] block mt-0.5">
                            {formatNumber(huntRotationRec.suggestedDpsAoe, 0, locale)} DPS
                          </span>
                          <span className="font-mono text-[10px] text-[var(--thl-text-muted)] block mt-0.5">
                            {huntRotationRec.rotationMode.toUpperCase()} · -
                            {huntRotationRec.weightedMitigationPct.toFixed(2)}% mit
                          </span>
                        </div>

                        {huntRotationRec.linkedDpsOnHunt !== null && (
                          <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-3">
                            <span className="text-[11px] text-[var(--thl-text-muted)] block">
                              {dict.reports.advisorLinkedDpsHuntLabel}
                            </span>
                            <span className="font-mono text-base font-bold tabular-nums text-[var(--thl-text)] block mt-0.5">
                              {formatNumber(huntRotationRec.linkedDpsOnHunt, 0, locale)}{' '}
                              DPS
                            </span>
                          </div>
                        )}

                        {huntRotationRec.dpsGainPct !== null && (
                          <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-3">
                            <span className="text-[11px] text-[var(--thl-text-muted)] block">
                              {dict.reports.advisorDpsGainLabel}
                            </span>
                            <span
                              className={`font-mono text-base font-bold tabular-nums block mt-0.5 ${
                                huntRotationRec.dpsGainPct >= 1
                                  ? 'text-emerald-400'
                                  : 'text-[var(--thl-text)]'
                              }`}
                            >
                              {huntRotationRec.dpsGainPct >= 0 ? '+' : ''}
                              {huntRotationRec.dpsGainPct.toFixed(1)}%
                            </span>
                          </div>
                        )}

                        {huntRotationRec.vocation === 'ek' &&
                          huntRotationRec.suggestedKnightWeaponElement && (
                            <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-3">
                              <span className="text-[11px] text-[var(--thl-text-muted)] block">
                                {dict.reports.advisorEkElementLabel}
                              </span>
                              <span
                                className={`font-mono text-base font-bold block mt-0.5 ${
                                  ELEMENT_TEXT_CLASS[
                                    huntRotationRec.suggestedKnightWeaponElement as AnalyserElementType
                                  ] ?? 'text-[var(--thl-accent)]'
                                }`}
                              >
                                {huntRotationRec.suggestedKnightWeaponElement}
                              </span>
                              {huntRotationRec.knightElementDpsGainPct !== null &&
                                huntRotationRec.knightElementDpsGainPct > 0.5 && (
                                  <span className="font-mono text-[10px] text-emerald-400 block mt-0.5">
                                    {formatMsg(dict.reports.advisorEkElementGainNote, {
                                      pct: huntRotationRec.knightElementDpsGainPct.toFixed(1),
                                      current:
                                        huntRotationRec.currentKnightWeaponElement ??
                                        'Physical',
                                    })}
                                  </span>
                                )}
                            </div>
                          )}
                      </div>

                      {huntRotationRec.suggestedOrderNames.length > 0 && (
                        <div className="flex flex-col gap-1.5 pt-1 border-t border-[var(--thl-border)]/70">
                          <span className="text-[11px] font-medium text-[var(--thl-text-muted)]">
                            {dict.reports.advisorSuggestedRotationLabel}
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {huntRotationRec.suggestedOrderNames.map((name, idx) => (
                              <span
                                key={`${name}-${idx}`}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-[11px] text-[var(--thl-text)]"
                              >
                                <span className="text-[10px] text-[var(--thl-accent)] font-bold">
                                  {idx + 1}.
                                </span>
                                <span>{name}</span>
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* DPS & Efficiency Card */}
                  {(activeCombatPayload || linkedHuntSim) && (
                    <div className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4 flex flex-col gap-3">
                      <h4 className="text-sm font-semibold text-[var(--thl-text)]">
                        {dict.reports.dpsComparisonTitle}
                      </h4>
                      {(() => {
                        const simDps =
                          simulatedCombatAnalysis?.dpsAoe ??
                          activeCombatPayload?.dpsAoe ??
                          linkedHuntSim?.payload.dpsAoe ??
                          0;
                        const effPct =
                          simDps > 0 ? (normalized.dpsAvgReal / simDps) * 100 : 0;
                        return (
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-3">
                              <span className="text-[11px] text-[var(--thl-text-muted)] block">
                                {dict.reports.realAvgDpsLabel}
                              </span>
                              <span className="font-mono text-lg font-bold tabular-nums text-[var(--thl-accent)]">
                                {formatNumber(Math.round(normalized.dpsAvgReal), 0, locale)}{' '}
                                DPS
                              </span>
                            </div>
                            <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-3">
                              <span className="text-[11px] text-[var(--thl-text-muted)] block">
                                {dict.reports.simExpectedDpsLabel}
                              </span>
                              <span className="font-mono text-lg font-bold tabular-nums text-[var(--thl-text)]">
                                {simDps > 0
                                  ? `${formatNumber(Math.round(simDps), 0, locale)} DPS`
                                  : '—'}
                              </span>
                            </div>
                            <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-3">
                              <span className="text-[11px] text-[var(--thl-text-muted)] block">
                                {dict.reports.rotationEfficiencyLabel}
                              </span>
                              <span className="font-mono text-lg font-bold tabular-nums text-emerald-400">
                                {simDps > 0 ? `${effPct.toFixed(1)}%` : '—'}
                              </span>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  )}

                  {/* Linked Build Block A Specs */}
                  {activeCombatPayload && simulatedCombatAnalysis && (
                    <div className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4 flex flex-col gap-3">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h4 className="text-sm font-semibold text-[var(--thl-text)]">
                          {dict.reports.buildSnapshotTitle}
                        </h4>
                        <span className="text-[11px] text-[var(--thl-text-muted)]">
                          {isUsingImportSnapshot
                            ? `${dict.reports.activeSnapshotLabel}${
                                selectedReport.linkedCombatTitle
                                  ? ` · ${selectedReport.linkedCombatTitle}`
                                  : ''
                              }`
                            : simulatedCombatAnalysis.hasCharacterSnapshot
                              ? dict.reports.buildSnapshotExact
                              : dict.reports.buildSnapshotFallback}
                        </span>
                      </div>
                      <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs border-t border-[var(--thl-border)] pt-3">
                        <div className="flex flex-col gap-0.5">
                          <dt className="text-[11px] text-[var(--thl-text-muted)]">
                            {dict.common.vocation}
                          </dt>
                          <dd className="font-mono font-semibold tabular-nums text-[var(--thl-text)]">
                            {VOCATION_META[simulatedCombatAnalysis.vocation].short} · Lv{' '}
                            {simulatedCombatAnalysis.resolvedStats.level}
                          </dd>
                        </div>
                        <div className="flex flex-col gap-0.5">
                          <dt className="text-[11px] text-[var(--thl-text-muted)]">
                            Skills
                          </dt>
                          <dd className="font-mono font-semibold tabular-nums text-[var(--thl-text)]">
                            {formatBuildSkillSpec(simulatedCombatAnalysis)}
                          </dd>
                        </div>
                        <div className="flex flex-col gap-0.5">
                          <dt className="text-[11px] text-[var(--thl-text-muted)]">
                            Crit / Wheel / {dict.common.server}
                          </dt>
                          <dd className="font-mono font-semibold tabular-nums text-[var(--thl-text)]">
                            {simulatedCombatAnalysis.resolvedStats.critChancePct}% (+
                            {simulatedCombatAnalysis.resolvedStats.critExtraDmgPct}%) · +
                            {simulatedCombatAnalysis.resolvedStats.wheelBonusPct}% ·{' '}
                            {simulatedCombatAnalysis.resolvedStats.serverMultiplierPct}%
                          </dd>
                        </div>
                        <div className="flex flex-col gap-0.5">
                          <dt className="text-[11px] text-[var(--thl-text-muted)]">
                            Box &amp; Mode
                          </dt>
                          <dd className="font-mono font-semibold tabular-nums text-[var(--thl-text)]">
                            {activeCombatPayload.rotationMode.toUpperCase()} ·{' '}
                            {activeCombatPayload.aoeTargets}{' '}
                            {activeCombatPayload.aoeTargets === 1
                              ? dict.common.targetSingular
                              : dict.common.targetPlural}{' '}
                            · -{activeCombatPayload.monsterMitigationPct}% mit
                          </dd>
                        </div>
                      </dl>
                    </div>
                  )}

                  {/* Visual RTC Caster Builds Comparison Chart */}
                  <div className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4 flex flex-col gap-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-semibold text-[var(--thl-text)] flex items-center gap-2">
                          <BarChart3 className="w-4 h-4 text-[var(--thl-accent)]" aria-hidden="true" />
                          <span>{dict.reports.buildsChartTitle}</span>
                        </h4>
                        <p className="text-xs text-[var(--thl-text-muted)] mt-0.5">
                          {dict.reports.buildsChartSubtitle}
                        </p>
                      </div>
                    </div>

                    {evaluatedCombatBuilds.length === 0 && !snapshotCombatAnalysis ? (
                      <p className="text-xs text-[var(--thl-text-muted)] py-2">
                        {dict.reports.noCombatBuildsChartMsg}
                      </p>
                    ) : (
                      (() => {
                        const maxDps = Math.max(
                          1,
                          normalized.dpsAvgReal,
                          snapshotCombatAnalysis?.dpsAoe ?? 0,
                          ...evaluatedCombatBuilds.map((b) => b.eval.dpsAoe),
                        );
                        const realBarPct = Math.min(
                          100,
                          (normalized.dpsAvgReal / maxDps) * 100,
                        );
                        return (
                          <div className="flex flex-col divide-y divide-[var(--thl-border)]">
                            <div className="hidden lg:grid lg:grid-cols-12 gap-3 pb-2 text-[11px] font-medium text-[var(--thl-text-muted)]">
                              <span className="lg:col-span-4">{dict.reports.colBuildSpec}</span>
                              <span className="lg:col-span-4">{dict.reports.colDpsVsReal}</span>
                              <span className="lg:col-span-2 text-right">{dict.reports.colCostHourShort}</span>
                              <span className="lg:col-span-2">{dict.reports.colElementsMix}</span>
                            </div>

                            {/* Real Session Baseline Row */}
                            <div className="py-3 grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
                              <div className="lg:col-span-4 flex flex-col gap-0.5 min-w-0">
                                <span className="text-xs font-semibold text-[var(--thl-accent)] truncate">
                                  {dict.reports.realBaselineLabel}
                                </span>
                                <span className="text-[11px] text-[var(--thl-text-muted)] truncate">
                                  {VOCATION_META[selectedReport.vocation ?? combatStats.vocation].short} ·{' '}
                                  {formatDurationExact(selectedReport.durationSeconds)} ·{' '}
                                  {selectedReport.title}
                                </span>
                              </div>

                              <div className="lg:col-span-4 flex flex-col gap-1">
                                <div className="flex items-center justify-between gap-2 text-xs">
                                  <span className="font-mono font-bold tabular-nums text-[var(--thl-accent)]">
                                    {formatNumber(Math.round(normalized.dpsAvgReal), 0, locale)}{' '}
                                    DPS
                                  </span>
                                  <span className="font-mono text-[11px] tabular-nums text-[var(--thl-text-muted)]">
                                    100%
                                  </span>
                                </div>
                                <div className="h-2 w-full rounded-full bg-[var(--thl-bg)] overflow-hidden">
                                  <div
                                    className="h-full rounded-full bg-[var(--thl-accent)]"
                                    style={{ width: `${realBarPct}%` }}
                                  />
                                </div>
                              </div>

                              <div className="lg:col-span-2 flex flex-col lg:items-end">
                                <span className="text-[11px] text-[var(--thl-text-muted)] lg:hidden">
                                  {dict.reports.colCostHourShort}
                                </span>
                                <span className="font-mono text-xs tabular-nums text-[var(--thl-text)]">
                                  {formatGpCompact(normalized.suppliesPerHourReal, locale)}/h
                                </span>
                              </div>

                              <div className="lg:col-span-2 flex flex-col gap-1">
                                <div className="h-2.5 w-full rounded-full bg-[var(--thl-bg)] overflow-hidden flex">
                                  {realElementShares.length > 0 ? (
                                    realElementShares.map((item) => (
                                      <div
                                        key={item.element}
                                        className={ELEMENT_COLOR_CLASS[item.element]}
                                        style={{ width: `${item.sharePct}%` }}
                                        title={`${item.element}: ${item.sharePct.toFixed(1)}%`}
                                      />
                                    ))
                                  ) : (
                                    <div className="w-full bg-[var(--thl-border)]" />
                                  )}
                                </div>
                              </div>
                            </div>

                            {/* Imported Composition Snapshot Row */}
                            {snapshotCombatAnalysis && selectedReport.linkedCombatSnapshot && (
                              (() => {
                                const isSnapshotSelected = !linkedCombatSim;
                                const barPct = Math.min(
                                  100,
                                  (snapshotCombatAnalysis.dpsAoe / maxDps) * 100,
                                );
                                const effVsReal =
                                  snapshotCombatAnalysis.dpsAoe > 0
                                    ? (normalized.dpsAvgReal / snapshotCombatAnalysis.dpsAoe) *
                                      100
                                    : 0;
                                return (
                                  <div
                                    className={`py-3 grid grid-cols-1 lg:grid-cols-12 gap-3 items-center transition-colors ${
                                      isSnapshotSelected
                                        ? 'bg-[var(--thl-bg)]/40 -mx-2 px-2 rounded-lg'
                                        : ''
                                    }`}
                                  >
                                    <div className="lg:col-span-4 flex flex-col gap-0.5 min-w-0">
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="text-xs font-semibold text-[var(--thl-text)] truncate">
                                          {formatMsg(dict.reports.snapshotRestoreOption, {
                                            title:
                                              selectedReport.linkedCombatTitle ||
                                              dict.reports.importCompActiveOption,
                                          })}
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            onUpdateReport({
                                              ...selectedReport,
                                              linkedCombatSimId: undefined,
                                              linkedCombatChanged: false,
                                            })
                                          }
                                          className={`shrink-0 px-2.5 py-1 rounded-md border text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                                            isSnapshotSelected
                                              ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] border-[var(--thl-accent)]'
                                              : 'bg-[var(--thl-bg)] text-[var(--thl-text-muted)] border-[var(--thl-border)] hover:text-[var(--thl-text)] hover:border-[var(--thl-accent)]'
                                          }`}
                                        >
                                          {isSnapshotSelected
                                            ? dict.reports.selectedBuildBadge
                                            : dict.reports.selectBuildCta}
                                        </button>
                                      </div>
                                      <span className="font-mono text-[11px] tabular-nums text-[var(--thl-text-muted)] truncate">
                                        {VOCATION_META[snapshotCombatAnalysis.vocation].short} · Lv{' '}
                                        {snapshotCombatAnalysis.resolvedStats.level} ·{' '}
                                        {formatBuildSkillSpec(snapshotCombatAnalysis)} · Crit{' '}
                                        {snapshotCombatAnalysis.resolvedStats.critChancePct}%
                                      </span>
                                    </div>

                                    <div className="lg:col-span-4 flex flex-col gap-1">
                                      <div className="flex items-center justify-between gap-2 text-xs">
                                        <span className="font-mono font-semibold tabular-nums text-[var(--thl-text)]">
                                          {formatNumber(
                                            Math.round(snapshotCombatAnalysis.dpsAoe),
                                            0,
                                            locale,
                                          )}{' '}
                                          DPS
                                        </span>
                                        <span className="font-mono text-[11px] tabular-nums text-emerald-400">
                                          {snapshotCombatAnalysis.dpsAoe > 0
                                            ? `${effVsReal.toFixed(1)}% real`
                                            : '—'}
                                        </span>
                                      </div>
                                      <div className="h-2 w-full rounded-full bg-[var(--thl-bg)] overflow-hidden">
                                        <div
                                          className={`h-full rounded-full ${
                                            isSnapshotSelected ? 'bg-sky-400' : 'bg-sky-500/75'
                                          }`}
                                          style={{ width: `${barPct}%` }}
                                        />
                                      </div>
                                    </div>

                                    <div className="lg:col-span-2 flex flex-col lg:items-end">
                                      <span className="text-[11px] text-[var(--thl-text-muted)] lg:hidden">
                                        {dict.reports.colCostHourShort}
                                      </span>
                                      <span className="font-mono text-xs tabular-nums text-[var(--thl-text)]">
                                        {formatGpCompact(snapshotCombatAnalysis.totalGpPerHour, locale)}
                                        /h
                                      </span>
                                    </div>

                                    <div className="lg:col-span-2 flex flex-col gap-1">
                                      <div className="h-2.5 w-full rounded-full bg-[var(--thl-bg)] overflow-hidden flex">
                                        {snapshotCombatAnalysis.elementShares.length > 0 ? (
                                          snapshotCombatAnalysis.elementShares.map((item) => (
                                            <div
                                              key={item.element}
                                              className={ELEMENT_COLOR_CLASS[item.element]}
                                              style={{ width: `${item.sharePct}%` }}
                                              title={`${item.element}: ${item.sharePct.toFixed(1)}%`}
                                            />
                                          ))
                                        ) : (
                                          <div className="w-full bg-[var(--thl-border)]" />
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                );
                              })()
                            )}

                            {/* Saved RTC Caster Builds */}
                            {evaluatedCombatBuilds.map(({ sim, eval: evalRes }) => {
                              const isSelected = linkedCombatSim?.simId === sim.simId;
                              const barPct = Math.min(
                                100,
                                (evalRes.dpsAoe / maxDps) * 100,
                              );
                              const effVsReal =
                                evalRes.dpsAoe > 0
                                  ? (normalized.dpsAvgReal / evalRes.dpsAoe) * 100
                                  : 0;
                              return (
                                <div
                                  key={sim.simId}
                                  className={`py-3 grid grid-cols-1 lg:grid-cols-12 gap-3 items-center transition-colors ${
                                    isSelected ? 'bg-[var(--thl-bg)]/40 -mx-2 px-2 rounded-lg' : ''
                                  }`}
                                >
                                  <div className="lg:col-span-4 flex flex-col gap-0.5 min-w-0">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-xs font-semibold text-[var(--thl-text)] truncate">
                                        {sim.title}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onUpdateReport({
                                            ...selectedReport,
                                            linkedCombatSimId: sim.simId,
                                            linkedCombatChanged: true,
                                          })
                                        }
                                        className={`shrink-0 px-2.5 py-1 rounded-md border text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                                          isSelected
                                            ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] border-[var(--thl-accent)]'
                                            : 'bg-[var(--thl-bg)] text-[var(--thl-text-muted)] border-[var(--thl-border)] hover:text-[var(--thl-text)] hover:border-[var(--thl-accent)]'
                                        }`}
                                      >
                                        {isSelected
                                          ? dict.reports.selectedBuildBadge
                                          : dict.reports.selectBuildCta}
                                      </button>
                                    </div>
                                    <span className="font-mono text-[11px] tabular-nums text-[var(--thl-text-muted)] truncate">
                                      {VOCATION_META[evalRes.vocation].short} · Lv{' '}
                                      {evalRes.resolvedStats.level} ·{' '}
                                      {formatBuildSkillSpec(evalRes)} · Crit{' '}
                                      {evalRes.resolvedStats.critChancePct}%
                                    </span>
                                  </div>

                                  <div className="lg:col-span-4 flex flex-col gap-1">
                                    <div className="flex items-center justify-between gap-2 text-xs">
                                      <span className="font-mono font-semibold tabular-nums text-[var(--thl-text)]">
                                        {formatNumber(Math.round(evalRes.dpsAoe), 0, locale)}{' '}
                                        DPS
                                      </span>
                                      <span className="font-mono text-[11px] tabular-nums text-emerald-400">
                                        {evalRes.dpsAoe > 0
                                          ? `${effVsReal.toFixed(1)}% real`
                                          : '—'}
                                      </span>
                                    </div>
                                    <div className="h-2 w-full rounded-full bg-[var(--thl-bg)] overflow-hidden">
                                      <div
                                        className={`h-full rounded-full ${
                                          isSelected ? 'bg-sky-400' : 'bg-sky-500/75'
                                        }`}
                                        style={{ width: `${barPct}%` }}
                                      />
                                    </div>
                                  </div>

                                  <div className="lg:col-span-2 flex flex-col lg:items-end">
                                    <span className="text-[11px] text-[var(--thl-text-muted)] lg:hidden">
                                      {dict.reports.colCostHourShort}
                                    </span>
                                    <span className="font-mono text-xs tabular-nums text-[var(--thl-text)]">
                                      {formatGpCompact(evalRes.totalGpPerHour, locale)}/h
                                    </span>
                                  </div>

                                  <div className="lg:col-span-2 flex flex-col gap-1">
                                    <div className="h-2.5 w-full rounded-full bg-[var(--thl-bg)] overflow-hidden flex">
                                      {evalRes.elementShares.length > 0 ? (
                                        evalRes.elementShares.map((item) => (
                                          <div
                                            key={item.element}
                                            className={ELEMENT_COLOR_CLASS[item.element]}
                                            style={{ width: `${item.sharePct}%` }}
                                            title={`${item.element}: ${item.sharePct.toFixed(1)}%`}
                                          />
                                        ))
                                      ) : (
                                        <div className="w-full bg-[var(--thl-border)]" />
                                      )}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })()
                    )}
                  </div>

                  {/* Elemental Matrix Comparison */}
                  {elementMatrixRows.length > 0 && (
                    <div className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4 flex flex-col gap-3">
                      <h4 className="text-sm font-semibold text-[var(--thl-text)]">
                        {dict.reports.elementalMatrixTitle}
                      </h4>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="border-b border-[var(--thl-border)] text-[var(--thl-text-muted)]">
                              <th className="py-2 pr-2 font-medium">
                                {dict.reports.colElement}
                              </th>
                              <th className="py-2 px-2 font-medium text-right">
                                {dict.reports.colRealShare}
                              </th>
                              <th className="py-2 px-2 font-medium text-right">
                                {dict.reports.colSimShare}
                              </th>
                              <th className="py-2 pl-2 font-medium text-right">
                                {dict.reports.colDelta}
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--thl-border)]/60">
                            {elementMatrixRows.map((row) => (
                              <tr key={row.element}>
                                <td
                                  className={`py-2 pr-2 font-medium ${ELEMENT_TEXT_CLASS[row.element]}`}
                                >
                                  {row.element}
                                </td>
                                <td className="py-2 px-2 text-right font-mono tabular-nums text-[var(--thl-text)]">
                                  {row.realPct.toFixed(1)}%
                                </td>
                                <td className="py-2 px-2 text-right font-mono tabular-nums text-[var(--thl-text-muted)]">
                                  {simulatedCombatAnalysis
                                    ? `${row.simPct.toFixed(1)}%`
                                    : '—'}
                                </td>
                                <td
                                  className={`py-2 pl-2 text-right font-mono tabular-nums ${
                                    !simulatedCombatAnalysis
                                      ? 'text-[var(--thl-text-muted)]'
                                      : Math.abs(row.deltaPct) <= 5
                                        ? 'text-emerald-400'
                                        : 'text-amber-300'
                                  }`}
                                >
                                  {simulatedCombatAnalysis
                                    ? `${row.deltaPct >= 0 ? '+' : ''}${row.deltaPct.toFixed(1)} pp`
                                    : '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* Cost / XP / Net Profit Table */}
                  <div className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] p-4 flex flex-col gap-3">
                    <h4 className="text-sm font-semibold text-[var(--thl-text)]">
                      {dict.reports.costAndProfitTitle}
                    </h4>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-[var(--thl-border)] text-[var(--thl-text-muted)]">
                            <th className="py-2 pr-2 font-medium">Métrica</th>
                            <th className="py-2 px-2 font-medium text-right">
                              {dict.reports.colRealNormalized}
                            </th>
                            <th className="py-2 px-2 font-medium text-right">
                              {dict.reports.colHuntSim}
                            </th>
                            <th className="py-2 pl-2 font-medium text-right">
                              {dict.reports.colCombatSim}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--thl-border)]/60">
                          <tr>
                            <td className="py-2 pr-2 text-[var(--thl-text)]">
                              {dict.reports.metricSuppliesHour}
                            </td>
                            <td className="py-2 px-2 text-right font-mono tabular-nums text-[var(--thl-text)]">
                              {formatGpCompact(normalized.suppliesPerHourReal, locale)}/h
                            </td>
                            <td className="py-2 px-2 text-right font-mono tabular-nums text-[var(--thl-text-muted)]">
                              {linkedHuntSim
                                ? `${formatGpCompact(
                                    linkedHuntSim.payload.rotationCostPerHourGp +
                                      linkedHuntSim.payload.extraCostPerHourGp,
                                    locale,
                                  )}/h`
                                : '—'}
                            </td>
                            <td className="py-2 pl-2 text-right font-mono tabular-nums text-[var(--thl-text-muted)]">
                              {simulatedCombatAnalysis
                                ? `${formatGpCompact(
                                    simulatedCombatAnalysis.totalGpPerHour,
                                    locale,
                                  )}/h`
                                : activeCombatPayload
                                  ? `${formatGpCompact(
                                      activeCombatPayload.totalGpPerHour,
                                      locale,
                                    )}/h`
                                  : '—'}
                            </td>
                          </tr>
                          <tr>
                            <td className="py-2 pr-2 text-[var(--thl-text)]">
                              {dict.reports.metricLootHour}
                            </td>
                            <td className="py-2 px-2 text-right font-mono tabular-nums text-[var(--thl-text)]">
                              {formatGpCompact(normalized.lootPerHourReal, locale)}/h
                            </td>
                            <td className="py-2 px-2 text-right font-mono tabular-nums text-[var(--thl-text-muted)]">
                              {linkedHuntSim
                                ? `${formatGpCompact(
                                    linkedHuntSim.payload.grossLootPerHourGp,
                                    locale,
                                  )}/h`
                                : '—'}
                            </td>
                            <td className="py-2 pl-2 text-right font-mono tabular-nums text-[var(--thl-text-muted)]">
                              —
                            </td>
                          </tr>
                          <tr>
                            <td className="py-2 pr-2 text-[var(--thl-text)]">
                              {dict.reports.metricBalanceHour}
                            </td>
                            <td
                              className={`py-2 px-2 text-right font-mono tabular-nums font-semibold ${
                                normalized.balancePerHourReal >= 0
                                  ? 'text-emerald-400'
                                  : 'text-rose-400'
                              }`}
                            >
                              {normalized.balancePerHourReal >= 0 ? '+' : ''}
                              {formatGpCompact(normalized.balancePerHourReal, locale)}/h
                            </td>
                            <td className="py-2 px-2 text-right font-mono tabular-nums text-[var(--thl-text-muted)]">
                              {linkedHuntSim
                                ? `${
                                    linkedHuntSim.payload.netProfitPerHourGp >= 0 ? '+' : ''
                                  }${formatGpCompact(
                                    linkedHuntSim.payload.netProfitPerHourGp,
                                    locale,
                                  )}/h`
                                : '—'}
                            </td>
                            <td className="py-2 pl-2 text-right font-mono tabular-nums text-[var(--thl-text-muted)]">
                              —
                            </td>
                          </tr>
                          <tr>
                            <td className="py-2 pr-2 text-[var(--thl-text)]">
                              {dict.reports.metricXpHour}
                            </td>
                            <td className="py-2 px-2 text-right font-mono tabular-nums text-[var(--thl-text)]">
                              {normalized.xpPerHourKkReal.toFixed(2)} kk/h
                            </td>
                            <td className="py-2 px-2 text-right font-mono tabular-nums text-[var(--thl-text-muted)]">
                              {linkedHuntSim
                                ? `${linkedHuntSim.payload.grossXpPerHourKk.toFixed(2)} kk/h`
                                : '—'}
                            </td>
                            <td className="py-2 pl-2 text-right font-mono tabular-nums text-[var(--thl-text-muted)]">
                              —
                            </td>
                          </tr>
                          <tr>
                            <td className="py-2 pr-2 text-[var(--thl-text)]">
                              {dict.reports.metricCostPer1kkXp}
                            </td>
                            <td className="py-2 px-2 text-right font-mono tabular-nums text-[var(--thl-text)]">
                              {formatGpCompact(normalized.costPer1kkXpReal, locale)}
                            </td>
                            <td className="py-2 px-2 text-right font-mono tabular-nums text-[var(--thl-text-muted)]">
                              {linkedHuntSim
                                ? formatGpCompact(
                                    linkedHuntSim.payload.costPer1kkXpGp,
                                    locale,
                                  )
                                : '—'}
                            </td>
                            <td className="py-2 pl-2 text-right font-mono tabular-nums text-[var(--thl-text-muted)]">
                              —
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* Overflow confirmation: warns before the oldest report is displaced */}
      {pendingOverflowAction && overflowKind && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 md:p-6 overflow-y-auto"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="overflow-confirm-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-[var(--thl-card)] border border-[var(--thl-border)] shadow-2xl flex flex-col">
            <div className="px-5 py-4 border-b border-[var(--thl-border)] flex items-center gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
              <h2
                id="overflow-confirm-title"
                className="font-display text-base font-bold text-[var(--thl-text)]"
              >
                {dict.reports.overflowConfirmTitle}
              </h2>
            </div>
            <p className="px-5 py-4 text-sm text-[var(--thl-text-muted)]">
              {overflowKind === 'replace-oldest'
                ? formatMsg(dict.reports.overflowPaidBody, {
                    used: savedReportsCount,
                    max: plan.maxSimsPerTool,
                    oldTitle: overflowOldestReport?.title ?? '',
                  })
                : overflowKind === 'free-discard-and-demote'
                  ? formatMsg(dict.reports.overflowFreeDiscardBody, {
                      tempTitle: overflowTempReport?.title ?? '',
                      oldTitle: overflowOldestReport?.title ?? '',
                      minutes: TEMP_REPORT_TTL_MINUTES,
                    })
                  : formatMsg(dict.reports.overflowFreeDemoteBody, {
                      used: savedReportsCount,
                      max: plan.maxSimsPerTool,
                      oldTitle: overflowOldestReport?.title ?? '',
                      minutes: TEMP_REPORT_TTL_MINUTES,
                    })}
            </p>
            <div className="px-5 py-4 border-t border-[var(--thl-border)] flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingOverflowAction(null)}
                className="inline-flex items-center min-h-[40px] px-4 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-xs font-medium text-[var(--thl-text)] transition-colors cursor-pointer"
              >
                {dict.reports.overflowCancelBtn}
              </button>
              <button
                type="button"
                onClick={confirmOverflowAction}
                className="inline-flex items-center min-h-[40px] px-4 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
              >
                {overflowKind === 'replace-oldest'
                  ? dict.reports.overflowPaidConfirmBtn
                  : dict.reports.overflowConfirmBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Import / Edit Extra Modal */}
      {modalState.isOpen && (
        <ImportReportModal
          key={`${modalState.mode}-${modalState.targetReport?.id ?? 'new'}`}
          mode={modalState.mode}
          targetReport={modalState.targetReport}
          targetCharacter={
            modalState.mode === 'create'
              ? (characters.find((c) => c.slotId === selectedCharacterSlotId) ??
                  characters.find((c) => c.slotId === activeCharacterSlotId) ??
                  characters[0] ??
                  null)
              : (characters.find(
                  (c) => c.slotId === modalState.targetReport?.characterSlotId,
                ) ??
                  characters.find((c) => c.slotId === activeCharacterSlotId) ??
                  characters[0] ??
                  null)
          }
          canSwitchCharacter={characters.length > 1}
          onRequestSwitchCharacter={() =>
            setCharPickerState({ isOpen: true, returnToImport: true })
          }
          defaultVocation={combatStats.vocation}
          potions={potions}
          combatStats={combatStats}
          serverPreset={serverPreset}
          combatSims={combatSims}
          isAdmin={isAdmin}
          overflowKind={modalState.mode === 'create' ? overflowKind : null}
          savedReportsCount={savedReportsCount}
          maxReportsAllowed={maxReportsAllowed}
          onClose={() => {
            setCharPickerState({ isOpen: false, returnToImport: false });
            setModalState({
              isOpen: false,
              mode: 'create',
              targetReport: null,
            });
          }}
          onSave={(savedReport, skillsUpdate) => {
            if (modalState.mode === 'edit-extra') {
              onUpdateReport(savedReport);
              runHuntRecognitionForReport(savedReport, undefined, {
                fetchBestiaryInBackground: true,
              });
            } else {
              onCreateReport(savedReport);
              runHuntRecognitionForReport(savedReport, undefined, {
                fetchBestiaryInBackground: true,
              });
              setSelectedId(savedReport.id);
              setActiveTab('overview');
            }
            if (skillsUpdate && onUpdateCharacterSkills) {
              void onUpdateCharacterSkills(
                skillsUpdate.slotId,
                skillsUpdate.capture,
              );
            }
            setCharPickerState({ isOpen: false, returnToImport: false });
            setModalState({
              isOpen: false,
              mode: 'create',
              targetReport: null,
            });
          }}
        />
      )}

      {/* Character Picker Modal (before import when >1 char, or switch from critical alert) */}
      {charPickerState.isOpen && characters.length > 1 && (
        <ReportCharacterPickerModal
          characters={characters}
          activeCharacterSlotId={activeCharacterSlotId}
          initialSelectedSlotId={
            selectedCharacterSlotId ?? activeCharacterSlotId
          }
          onClose={() =>
            setCharPickerState({ isOpen: false, returnToImport: false })
          }
          onSelect={(chosen) => {
            setSelectedCharacterSlotId(chosen.slotId);
            const returning = charPickerState.returnToImport;
            setCharPickerState({ isOpen: false, returnToImport: false });
            if (!returning) {
              setModalState({
                isOpen: true,
                mode: 'create',
                targetReport: null,
              });
            }
          }}
        />
      )}

      {/* Reassign / Associate Saved Report(s) to Character Modal */}
      {reassignModalState.isOpen &&
        reassignModalState.reports.length > 0 &&
        characters.length > 0 && (
          <ReportCharacterPickerModal
            characters={characters}
            activeCharacterSlotId={activeCharacterSlotId}
            initialSelectedSlotId={
              reassignModalState.reports[0]?.characterSlotId ??
              activeCharacterSlotId
            }
            title={
              reassignModalState.reports.length === 1
                ? 'Associar relatório ao personagem'
                : `Associar ${reassignModalState.reports.length} relatórios`
            }
            subtitle={
              reassignModalState.reports.length === 1
                ? `Escolha a qual personagem "${reassignModalState.reports[0].title}" pertence. A vocação será ajustada se necessário e builds vinculadas incompatíveis serão removidas.`
                : 'Escolha a qual personagem todos os relatórios sem atribuição exibidos nesta lista pertencem. A vocação será ajustada se necessário.'
            }
            confirmLabel="Confirmar associação"
            onClose={() =>
              setReassignModalState({ isOpen: false, reports: [] })
            }
            onSelect={(chosen) =>
              handleAssignReportsToCharacter(reassignModalState.reports, chosen)
            }
          />
        )}
    </div>
  );
}

interface ReportsSideBySidePanelProps {
  reports: RealHuntReport[];
  reportsB: RealHuntReport[];
  reportA: RealHuntReport;
  reportB: RealHuntReport;
  temporaryReportId: string | null;
  tempCountdown: string;
  combatSims: Array<SavedSimulation<CombatSimPayload>>;
  potions: PotionItem[];
  combatStats: CharacterCombatStats;
  huntLocationByReportId?: Record<string, string>;
  locale: 'pt-BR' | 'en-US' | 'es-ES';
  dict: ReturnType<typeof useI18n>['dict'];
  formatMsg: (template: string, vars: Record<string, string | number>) => string;
  onSelectA: (id: string) => void;
  onSelectB: (id: string) => void;
  onClose: () => void;
}

function ReportsSideBySidePanel({
  reports,
  reportsB,
  reportA,
  reportB,
  temporaryReportId,
  tempCountdown,
  combatSims,
  potions,
  combatStats,
  huntLocationByReportId,
  locale,
  dict,
  formatMsg,
  onSelectA,
  onSelectB,
  onClose,
}: ReportsSideBySidePanelProps) {
  const normA = normalizeHuntReport(reportA);
  const normB = normalizeHuntReport(reportB);

  const getLocationForReport = (rep: RealHuntReport): string | null => {
    const mapped = huntLocationByReportId?.[rep.id]?.trim();
    if (mapped) return mapped;
    const top = [...rep.killedMonsters].sort((a, b) => b.count - a.count)[0]?.name?.trim();
    return top || null;
  };
  const shouldShowLocation = (rep: RealHuntReport, loc: string | null): loc is string =>
    Boolean(loc && !rep.title.toLowerCase().includes(loc.toLowerCase()));
  const locationA = getLocationForReport(reportA);
  const locationB = getLocationForReport(reportB);

  const resolveLinkedBuild = (rep: RealHuntReport) => {
    const linkedSim = rep.linkedCombatSimId
      ? combatSims.find((s) => s.simId === rep.linkedCombatSimId) ?? null
      : null;
    const payload = linkedSim?.payload ?? rep.linkedCombatSnapshot ?? null;
    if (!payload) return null;
    const evalRes = computeCombatSimulationElementShares(
      payload,
      potions,
      combatStats,
    );
    return {
      title:
        linkedSim?.title ??
        rep.linkedCombatTitle ??
        dict.reports.importCompActiveOption,
      payload,
      evalRes,
    };
  };

  const buildA = resolveLinkedBuild(reportA);
  const buildB = resolveLinkedBuild(reportB);
  const elemA = computeReportElementShares(reportA);
  const elemB = computeReportElementShares(reportB);

  const renderDeltaPct = (valA: number, valB: number, higherIsBetter: boolean, suffix = '') => {
    const diff = valB - valA;
    const absDiff = Math.abs(diff);
    const pct = valA !== 0 ? (diff / Math.abs(valA)) * 100 : null;
    const isGood = higherIsBetter ? diff >= 0 : diff <= 0;
    const sign = diff > 0 ? '+' : diff < 0 ? '-' : '';
    return (
      <span
        className={`font-mono tabular-nums font-semibold ${
          diff === 0
            ? 'text-[var(--thl-text-muted)]'
            : isGood
              ? 'text-emerald-400'
              : 'text-rose-400'
        }`}
      >
        {sign}
        {suffix === 'gp'
          ? `${formatGpCompact(absDiff, locale)}/h`
          : suffix === 'gpFlat'
            ? formatGpCompact(absDiff, locale)
            : suffix === 'kk'
              ? `${(absDiff / 1_000_000).toFixed(2)}kk`
              : formatNumber(Math.round(absDiff), 0, locale)}
        {pct !== null && Number.isFinite(pct)
          ? ` (${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%)`
          : ''}
      </span>
    );
  };

  return (
    <section className="rounded-xl bg-[var(--thl-card)] border border-[var(--thl-accent)]/40 p-4 md:p-5 flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3 pb-3 border-b border-[var(--thl-border)]">
        <div>
          <h2 className="font-display text-base md:text-lg font-bold text-[var(--thl-text)] flex items-center gap-2">
            <Columns2 className="w-4 h-4 text-[var(--thl-accent)] shrink-0" aria-hidden="true" />
            <span>{dict.reports.sideCompareTitle}</span>
          </h2>
          <p className="text-xs text-[var(--thl-text-muted)] mt-0.5">
            {dict.reports.sideCompareSubtitle}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={dict.common.close}
          className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] hover:bg-[var(--thl-bg)] cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Report A & Report B Selectors */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <label className="flex flex-col gap-1 text-xs">
          <span className="text-[11px] font-medium text-[var(--thl-text-muted)]">
            {dict.reports.sideCompareSelectA}
          </span>
          <select
            value={reportA.id}
            onChange={(e) => onSelectA(e.target.value)}
            className="min-h-[40px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs text-[var(--thl-text)] cursor-pointer"
          >
            {reports.map((rep) => {
              const loc = getLocationForReport(rep);
              return (
                <option key={rep.id} value={rep.id}>
                  {rep.title}
                  {shouldShowLocation(rep, loc) ? ` · ${loc}` : ''}
                  {rep.vocation ? ` · ${VOCATION_META[rep.vocation].short}` : ''}
                  {` · ${formatDurationExact(rep.durationSeconds)}`}
                  {rep.id === temporaryReportId
                    ? ` (${formatMsg(dict.reports.tempCardBadge, { time: tempCountdown })})`
                    : ''}
                </option>
              );
            })}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-xs">
          <span className="text-[11px] font-medium text-[var(--thl-text-muted)]">
            {dict.reports.sideCompareSelectB}
          </span>
          <select
            value={reportB.id}
            onChange={(e) => onSelectB(e.target.value)}
            className="min-h-[40px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs text-[var(--thl-text)] cursor-pointer"
          >
            {reportsB.map((rep) => {
              const loc = getLocationForReport(rep);
              return (
                <option key={rep.id} value={rep.id}>
                  {rep.title}
                  {shouldShowLocation(rep, loc) ? ` · ${loc}` : ''}
                  {rep.vocation ? ` · ${VOCATION_META[rep.vocation].short}` : ''}
                  {` · ${formatDurationExact(rep.durationSeconds)}`}
                  {rep.id === temporaryReportId
                    ? ` (${formatMsg(dict.reports.tempCardBadge, { time: tempCountdown })})`
                    : ''}
                </option>
              );
            })}
          </select>
        </label>
      </div>

      {/* Normalized Side-by-Side KPI Matrix */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[var(--thl-border)] text-[var(--thl-text-muted)]">
              <th className="py-2 pr-3 font-medium">
                {dict.reports.sideCompareColMetric}
              </th>
              <th className="py-2 px-3 font-medium text-right">
                <span className="inline-flex flex-col items-end gap-0.5">
                  <span className="inline-flex items-center gap-1.5">
                    <span>{reportA.title}</span>
                    {reportA.id === temporaryReportId && (
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-amber-500/10 border border-amber-500/35 text-amber-300">
                        {formatMsg(dict.reports.tempCardBadge, { time: tempCountdown })}
                      </span>
                    )}
                  </span>
                  {shouldShowLocation(reportA, locationA) && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[var(--thl-accent)]/90">
                      <MapPin className="w-2.5 h-2.5 text-amber-400/90 shrink-0" aria-hidden="true" />
                      <span>{locationA}</span>
                    </span>
                  )}
                </span>
              </th>
              <th className="py-2 px-3 font-medium text-right">
                <span className="inline-flex flex-col items-end gap-0.5">
                  <span className="inline-flex items-center gap-1.5">
                    <span>{reportB.title}</span>
                    {reportB.id === temporaryReportId && (
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-amber-500/10 border border-amber-500/35 text-amber-300">
                        {formatMsg(dict.reports.tempCardBadge, { time: tempCountdown })}
                      </span>
                    )}
                  </span>
                  {shouldShowLocation(reportB, locationB) && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[var(--thl-accent)]/90">
                      <MapPin className="w-2.5 h-2.5 text-amber-400/90 shrink-0" aria-hidden="true" />
                      <span>{locationB}</span>
                    </span>
                  )}
                </span>
              </th>
              <th className="py-2 pl-3 font-medium text-right">
                {dict.reports.sideCompareColDiff}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--thl-border)]/60">
            <tr>
              <td className="py-2 pr-3 text-[var(--thl-text-muted)]">
                {dict.reports.sideCompareMetricDuration}
              </td>
              <td className="py-2 px-3 text-right font-mono tabular-nums text-[var(--thl-text)]">
                {normA.durationFormatted} · {formatNumber(Math.round(normA.killsPerHourReal), 0, locale)}/h
              </td>
              <td className="py-2 px-3 text-right font-mono tabular-nums text-[var(--thl-text)]">
                {normB.durationFormatted} · {formatNumber(Math.round(normB.killsPerHourReal), 0, locale)}/h
              </td>
              <td className="py-2 pl-3 text-right">
                {renderDeltaPct(normA.killsPerHourReal, normB.killsPerHourReal, true)}
              </td>
            </tr>
            <tr>
              <td className="py-2 pr-3 text-[var(--thl-text)]">
                {dict.reports.sideCompareMetricXp}
              </td>
              <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-[var(--thl-text)]">
                {formatGpCompact(normA.xpPerHourReal, locale)}/h
              </td>
              <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-[var(--thl-text)]">
                {formatGpCompact(normB.xpPerHourReal, locale)}/h
              </td>
              <td className="py-2 pl-3 text-right">
                {renderDeltaPct(normA.xpPerHourReal, normB.xpPerHourReal, true, 'kk')}
              </td>
            </tr>
            <tr>
              <td className="py-2 pr-3 text-[var(--thl-text)]">
                {dict.reports.sideCompareMetricLoot}
              </td>
              <td className="py-2 px-3 text-right font-mono tabular-nums text-[var(--thl-text)]">
                {formatGpCompact(normA.lootPerHourReal, locale)}/h
              </td>
              <td className="py-2 px-3 text-right font-mono tabular-nums text-[var(--thl-text)]">
                {formatGpCompact(normB.lootPerHourReal, locale)}/h
              </td>
              <td className="py-2 pl-3 text-right">
                {renderDeltaPct(normA.lootPerHourReal, normB.lootPerHourReal, true, 'gp')}
              </td>
            </tr>
            <tr>
              <td className="py-2 pr-3 text-[var(--thl-text)]">
                {dict.reports.sideCompareMetricSupplies}
              </td>
              <td className="py-2 px-3 text-right font-mono tabular-nums text-[var(--thl-text)]">
                {formatGpCompact(normA.suppliesPerHourReal, locale)}/h
              </td>
              <td className="py-2 px-3 text-right font-mono tabular-nums text-[var(--thl-text)]">
                {formatGpCompact(normB.suppliesPerHourReal, locale)}/h
              </td>
              <td className="py-2 pl-3 text-right">
                {renderDeltaPct(normA.suppliesPerHourReal, normB.suppliesPerHourReal, false, 'gp')}
              </td>
            </tr>
            <tr>
              <td className="py-2 pr-3 font-medium text-[var(--thl-text)]">
                {dict.reports.sideCompareMetricBalance}
              </td>
              <td
                className={`py-2 px-3 text-right font-mono tabular-nums font-semibold ${
                  normA.balancePerHourReal >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {normA.balancePerHourReal >= 0 ? '+' : '-'}
                {formatGpCompact(Math.abs(normA.balancePerHourReal), locale)}/h
              </td>
              <td
                className={`py-2 px-3 text-right font-mono tabular-nums font-semibold ${
                  normB.balancePerHourReal >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {normB.balancePerHourReal >= 0 ? '+' : '-'}
                {formatGpCompact(Math.abs(normB.balancePerHourReal), locale)}/h
              </td>
              <td className="py-2 pl-3 text-right">
                {renderDeltaPct(normA.balancePerHourReal, normB.balancePerHourReal, true, 'gp')}
              </td>
            </tr>
            <tr>
              <td className="py-2 pr-3 text-[var(--thl-text)]">
                {dict.reports.sideCompareMetricDps}
              </td>
              <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-[var(--thl-accent)]">
                {formatNumber(Math.round(normA.dpsAvgReal), 0, locale)} DPS
              </td>
              <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-[var(--thl-accent)]">
                {formatNumber(Math.round(normB.dpsAvgReal), 0, locale)} DPS
              </td>
              <td className="py-2 pl-3 text-right">
                {renderDeltaPct(normA.dpsAvgReal, normB.dpsAvgReal, true)}
              </td>
            </tr>
            <tr>
              <td className="py-2 pr-3 text-[var(--thl-text)]">
                {dict.reports.sideCompareMetricCostXp}
              </td>
              <td className="py-2 px-3 text-right font-mono tabular-nums text-[var(--thl-text)]">
                {formatGpCompact(normA.costPer1kkXpReal, locale)}
              </td>
              <td className="py-2 px-3 text-right font-mono tabular-nums text-[var(--thl-text)]">
                {formatGpCompact(normB.costPer1kkXpReal, locale)}
              </td>
              <td className="py-2 pl-3 text-right">
                {renderDeltaPct(normA.costPer1kkXpReal, normB.costPer1kkXpReal, false, 'gpFlat')}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Linked Compositions & Elemental Mix Side by Side */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
        <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-3 flex flex-col gap-2">
          <span className="text-[11px] font-semibold text-[var(--thl-text-muted)]">
            {dict.reports.sideCompareCompTitle} · A
          </span>
          {buildA ? (
            <div className="text-xs flex flex-col gap-1">
              <span className="font-semibold text-[var(--thl-text)] truncate">
                {buildA.title}
              </span>
              <span className="font-mono text-[11px] tabular-nums text-[var(--thl-text-muted)]">
                {VOCATION_META[buildA.evalRes.vocation].short} · Lv{' '}
                {buildA.evalRes.resolvedStats.level} ·{' '}
                {formatBuildSkillSpec(buildA.evalRes)}
              </span>
              <span className="font-mono text-[11px] tabular-nums text-[var(--thl-accent)]">
                {formatNumber(Math.round(buildA.evalRes.dpsAoe), 0, locale)} DPS ({dict.reports.simExpectedDpsLabel}) ·{' '}
                {buildA.evalRes.dpsAoe > 0
                  ? `${((normA.dpsAvgReal / buildA.evalRes.dpsAoe) * 100).toFixed(1)}% real`
                  : '—'}
              </span>
            </div>
          ) : (
            <span className="text-xs text-[var(--thl-text-muted)]">—</span>
          )}
        </div>

        <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-3 flex flex-col gap-2">
          <span className="text-[11px] font-semibold text-[var(--thl-text-muted)]">
            {dict.reports.sideCompareCompTitle} · B
          </span>
          {buildB ? (
            <div className="text-xs flex flex-col gap-1">
              <span className="font-semibold text-[var(--thl-text)] truncate">
                {buildB.title}
              </span>
              <span className="font-mono text-[11px] tabular-nums text-[var(--thl-text-muted)]">
                {VOCATION_META[buildB.evalRes.vocation].short} · Lv{' '}
                {buildB.evalRes.resolvedStats.level} ·{' '}
                {formatBuildSkillSpec(buildB.evalRes)}
              </span>
              <span className="font-mono text-[11px] tabular-nums text-[var(--thl-accent)]">
                {formatNumber(Math.round(buildB.evalRes.dpsAoe), 0, locale)} DPS ({dict.reports.simExpectedDpsLabel}) ·{' '}
                {buildB.evalRes.dpsAoe > 0
                  ? `${((normB.dpsAvgReal / buildB.evalRes.dpsAoe) * 100).toFixed(1)}% real`
                  : '—'}
              </span>
            </div>
          ) : (
            <span className="text-xs text-[var(--thl-text-muted)]">—</span>
          )}
        </div>
      </div>

      {/* Elemental Mix Comparison Bars */}
      <div className="rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] p-3 flex flex-col gap-2.5">
        <span className="text-[11px] font-semibold text-[var(--thl-text-muted)]">
          {dict.reports.sideCompareElementsTitle}
        </span>
        {elemA.length === 0 && elemB.length === 0 ? (
          <p className="text-xs text-[var(--thl-text-muted)]">
            {dict.reports.sideCompareNoElements}
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {[
              { label: reportA.title, shares: elemA },
              { label: reportB.title, shares: elemB },
            ].map((item, idx) => (
              <div key={idx} className="flex flex-col gap-1.5">
                <span className="text-[11px] font-medium text-[var(--thl-text)] truncate">
                  {item.label}
                </span>
                <div className="h-2.5 w-full rounded bg-[var(--thl-card)] overflow-hidden flex">
                  {item.shares.length > 0 ? (
                    item.shares.map((s) => (
                      <div
                        key={s.element}
                        className={ELEMENT_COLOR_CLASS[s.element]}
                        style={{ width: `${s.sharePct}%` }}
                        title={`${s.element}: ${s.sharePct.toFixed(1)}%`}
                      />
                    ))
                  ) : (
                    <div className="w-full bg-[var(--thl-border)]" />
                  )}
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-[10px] tabular-nums">
                  {item.shares.length > 0 ? (
                    item.shares.map((s) => (
                      <span key={s.element} className={ELEMENT_TEXT_CLASS[s.element]}>
                        {s.element} {s.sharePct.toFixed(1)}%
                      </span>
                    ))
                  ) : (
                    <span className="text-[var(--thl-text-muted)]">—</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

interface ImportReportModalProps {
  mode: 'create' | 'edit-extra';
  targetReport: RealHuntReport | null;
  targetCharacter: CharacterProfile | null;
  canSwitchCharacter: boolean;
  onRequestSwitchCharacter: () => void;
  defaultVocation: VocationId;
  potions: PotionItem[];
  combatStats: CharacterCombatStats;
  serverPreset: ServerPresetId;
  combatSims: Array<SavedSimulation<CombatSimPayload>>;
  isAdmin?: boolean;
  overflowKind: ReportOverflowKind | null;
  savedReportsCount: number;
  maxReportsAllowed: number;
  onClose: () => void;
  onSave: (
    report: RealHuntReport,
    skillsUpdate?: { slotId: string | null; capture: SkillsCapture },
  ) => void;
}

function ImportReportModal({
  mode,
  targetReport,
  targetCharacter,
  canSwitchCharacter,
  onRequestSwitchCharacter,
  defaultVocation,
  potions,
  combatStats,
  serverPreset,
  combatSims,
  isAdmin = false,
  overflowKind,
  savedReportsCount,
  maxReportsAllowed,
  onClose,
  onSave,
}: ImportReportModalProps) {
  const { locale, dict, formatMsg } = useI18n();
  const { settings: userSettings } = useUserSettings();
  const initialVocation =
    targetReport?.vocation ?? targetCharacter?.vocation ?? defaultVocation;
  const [rawHuntInput, setRawHuntInput] = useState('');
  const [customTitle, setCustomTitle] = useState(targetReport?.title ?? '');
  const currentTargetSlotId = targetCharacter?.slotId ?? null;
  const pickPreferredSimId = useCallback(
    (char: CharacterProfile | null, voc: VocationId) => {
      if (char) {
        const bySlot = combatSims.find((s) => s.characterSlotId === char.slotId);
        if (bySlot) return bySlot.simId;
      }
      const sameVoc = combatSims.find(
        (s) => s.payload.characterSnapshot?.vocation === voc,
      );
      return sameVoc?.simId ?? combatSims[0]?.simId ?? 'active';
    },
    [combatSims],
  );
  const [vocationOverride, setVocationOverride] = useState<{
    slotId: string | null;
    value: VocationId;
  } | null>(null);
  const vocation: VocationId =
    vocationOverride && vocationOverride.slotId === currentTargetSlotId
      ? vocationOverride.value
      : (targetCharacter?.vocation ?? initialVocation);
  const setVocation = useCallback(
    (value: VocationId) =>
      setVocationOverride({ slotId: currentTargetSlotId, value }),
    [currentTargetSlotId],
  );
  const [compSourceOverride, setCompSourceOverride] = useState<{
    slotId: string | null;
    value: string;
  } | null>(() =>
    targetReport?.linkedCombatSimId
      ? { slotId: currentTargetSlotId, value: targetReport.linkedCombatSimId }
      : null,
  );
  const selectedCompSource: string =
    compSourceOverride && compSourceOverride.slotId === currentTargetSlotId
      ? compSourceOverride.value
      : (targetReport?.linkedCombatSimId ??
          pickPreferredSimId(targetCharacter, vocation));
  const setSelectedCompSource = useCallback(
    (value: string) =>
      setCompSourceOverride({ slotId: currentTargetSlotId, value }),
    [currentTargetSlotId],
  );
  const [pendingSkills, setPendingSkills] = useState<{
    capture: SkillsCapture | null;
    fileName?: string;
    seq: number;
  }>({ capture: null, seq: 0 });
  const skillsProfileSnapshot: SkillsProfileSnapshot = useMemo(
    () =>
      targetCharacter
        ? {
            name: targetCharacter.name,
            vocation: targetCharacter.vocation,
            level: targetCharacter.level,
            magicLevel: targetCharacter.magicLevel,
            meleeSkill: targetCharacter.meleeSkill,
            distanceSkill: targetCharacter.distanceSkill,
            critChancePct: targetCharacter.critChancePct,
            critExtraDmgPct: targetCharacter.critExtraDmgPct,
          }
        : {
            name: '',
            vocation: combatStats.vocation,
            level: combatStats.level,
            magicLevel: combatStats.magicLevel,
            meleeSkill: combatStats.meleeSkill,
            distanceSkill: combatStats.distanceSkill,
            critChancePct: combatStats.critChancePct,
            critExtraDmgPct: combatStats.critExtraDmgPct,
          },
    [targetCharacter, combatStats],
  );
  const skillsEvaluation = useMemo(() => {
    if (!pendingSkills.capture || !pendingSkills.capture.ok) return null;
    return evaluateSkillsUpdate({
      current: skillsProfileSnapshot,
      capture: pendingSkills.capture,
      serverPreset: targetCharacter?.serverPreset ?? serverPreset,
      serverMultiplierPct:
        targetCharacter?.serverMultiplierPct ?? combatStats.serverMultiplierPct,
      fileName: pendingSkills.fileName,
    });
  }, [
    pendingSkills,
    skillsProfileSnapshot,
    targetCharacter,
    serverPreset,
    combatStats.serverMultiplierPct,
  ]);
  const handleSkillsRead = useCallback(
    (capture: SkillsCapture | null, fileName?: string) => {
      setPendingSkills((prev) => ({ capture, fileName, seq: prev.seq + 1 }));
    },
    [],
  );
  const applySkillsEvalKey = `${currentTargetSlotId ?? 'none'}:${pendingSkills.seq}:${skillsEvaluation?.severity ?? 'none'}:${skillsEvaluation?.defaultApplyChecked ? 1 : 0}`;
  const [applySkillsOverride, setApplySkillsOverride] = useState<{
    key: string;
    checked: boolean;
  } | null>(null);
  const applySkillsChecked =
    applySkillsOverride && applySkillsOverride.key === applySkillsEvalKey
      ? applySkillsOverride.checked
      : Boolean(skillsEvaluation?.defaultApplyChecked);
  const setApplySkillsChecked = useCallback(
    (checked: boolean) =>
      setApplySkillsOverride({ key: applySkillsEvalKey, checked }),
    [applySkillsEvalKey],
  );
  const [huntError, setHuntError] = useState<string | null>(null);
  const [parsedBaseReport, setParsedBaseReport] = useState<RealHuntReport | null>(
    targetReport,
  );

  const [extraMode, setExtraMode] = useState<ExtraInputMode>(
    mode === 'edit-extra' ? 'manual' : 'image',
  );
  const [printApplied, setPrintApplied] = useState(false);
  const knownSupplyNames = useMemo(() => listKnownSupplyNames(potions), [potions]);
  const isSupplyPriced = useCallback(
    (name: string) =>
      resolveSupplyItems(
        [{ name, count: 1 }],
        600,
        potions,
        combatStats.runePrices,
        targetReport?.customItemPrices,
      )[0]?.priceSource !== 'unknown',
    [potions, combatStats.runePrices, targetReport?.customItemPrices],
  );
  const [extraDraft, setExtraDraft] = useState<AnalyserExtraData>(
    () => targetReport?.analyserExtra ?? emptyExtraData(),
  );

  const huntFileInputRef = useRef<HTMLInputElement>(null);
  const modalBodyRef = useRef<HTMLDivElement>(null);
  const [activeStep, setActiveStep] = useState<1 | 2>(
    mode === 'edit-extra' ? 2 : 1,
  );
  const [isHuntDragging, setIsHuntDragging] = useState(false);
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const [isTourOpen, setIsTourOpen] = useState(
    () => mode === 'create' && !hasSeenImportTour(),
  );

  const closeTourAndRemember = useCallback(() => {
    markImportTourSeen();
    setIsTourOpen(false);
  }, []);

  const tourSteps: ImportTourStep[] = useMemo(() => {
    const base: ImportTourStep[] = [
      {
        targetId: 'import-help',
        title: dict.reports.importTourStepHelpTitle,
        body: dict.reports.importTourStepHelpBody,
        actionLabel: dict.reports.importTourOpenHelpBtn,
        onAction: () => setIsHelpOpen(true),
      },
    ];
    if (mode === 'create') {
      base.push(
        {
          targetId: 'import-meta',
          title: dict.reports.importTourStepMetaTitle,
          body: dict.reports.importTourStepMetaBody,
          onEnter: () => setActiveStep(1),
        },
        {
          targetId: 'import-hunt-source',
          title: dict.reports.importTourStepFileTitle,
          body: dict.reports.importTourStepFileBody,
          onEnter: () => setActiveStep(1),
        },
      );
      if (isAdmin) {
        base.push({
          targetId: 'import-build-link',
          title: dict.reports.importTourStepBuildTitle,
          body: dict.reports.importTourStepBuildBody,
          onEnter: () => setActiveStep(1),
        });
      }
    }
    base.push({
      targetId: 'import-extra',
      title: dict.reports.importTourStepExtraTitle,
      body: dict.reports.importTourStepExtraBody,
      onEnter: () => setActiveStep(2),
    });
    return base;
  }, [mode, isAdmin, dict.reports]);

  const activeCombatPayload = useMemo(
    () =>
      buildActiveCombatSimPayload(
        potions,
        combatStats,
        serverPreset === 'rubinot',
        readCombatRotationDraft(),
      ),
    [potions, combatStats, serverPreset],
  );

  const selectedCombatSimObj = useMemo(
    () =>
      selectedCompSource !== 'active'
        ? combatSims.find((s) => s.simId === selectedCompSource) ?? null
        : null,
    [combatSims, selectedCompSource],
  );

  const selectedCompPayload =
    selectedCombatSimObj?.payload ?? activeCombatPayload;

  const selectedCompTitle = selectedCombatSimObj
    ? selectedCombatSimObj.title
    : dict.reports.importCompActiveOption;

  const selectedCompEval = useMemo(
    () =>
      computeCombatSimulationElementShares(
        selectedCompPayload,
        potions,
        combatStats,
      ),
    [selectedCompPayload, potions, combatStats],
  );

  const tryParseHuntText = useCallback(
    (input: string) => {
      setRawHuntInput(input);
      if (!input.trim()) {
        setParsedBaseReport(null);
        setHuntError(null);
        return;
      }
      try {
        const parsed = parseHuntAnalyserInput(input, {
          defaultTitle: customTitle.trim() || undefined,
          titleTimeRef: userSettings.reportTitleTimeRef,
          locale,
        });
        setParsedBaseReport(parsed);
        if (!customTitle.trim()) {
          setCustomTitle(parsed.title);
        }
        setHuntError(null);
      } catch {
        setParsedBaseReport(null);
        setHuntError(dict.reports.errInvalidHuntReport);
      }
    },
    [
      customTitle,
      dict.reports.errInvalidHuntReport,
      locale,
      userSettings.reportTitleTimeRef,
    ],
  );

  const handleHuntFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    tryParseHuntText(text);
  };

  const handleHuntDragOver = (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    if (!isHuntDragging) setIsHuntDragging(true);
  };

  const handleHuntDragLeave = (e: DragEvent<HTMLElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setIsHuntDragging(false);
    }
  };

  const handleHuntDrop = async (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    setIsHuntDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    const text = await file.text();
    tryParseHuntText(text);
  };

  const handlePrintActivity = useCallback(() => {
    setActiveStep(2);
  }, []);

  const handleClearHuntReport = () => {
    setRawHuntInput('');
    setParsedBaseReport(null);
    setHuntError(null);
  };

  const handleApplyPrintExtra = (extra: AnalyserExtraData) => {
    setExtraDraft(extra);
    setPrintApplied(true);
    setExtraMode('manual');
  };

  const elementsSum = ANALYSER_ELEMENTS.reduce(
    (acc, el) => acc + Math.max(0, extraDraft.damageByElement[el] ?? 0),
    0,
  );
  const expectedDmgTotal =
    extraDraft.damageTotal ?? parsedBaseReport?.damage ?? 0;

  const parsedMetrics = parsedBaseReport
    ? normalizeHuntReport(parsedBaseReport)
    : null;

  const handleSubmit = () => {
    if (!parsedBaseReport) {
      setHuntError(dict.reports.errInvalidHuntReport);
      return;
    }
    const cleanExtra: AnalyserExtraData | undefined = hasExtraContent(extraDraft)
      ? {
          ...extraDraft,
          suppliesUsed: extraDraft.suppliesUsed.filter(
            (s) => s.name.trim().length > 0 && s.count > 0,
          ),
        }
      : undefined;

    const skillsUpdate =
      applySkillsChecked &&
      skillsEvaluation?.hasChanges &&
      pendingSkills.capture?.ok
        ? {
            slotId: targetCharacter?.slotId ?? null,
            capture: pendingSkills.capture,
          }
        : undefined;

    if (mode === 'edit-extra') {
      onSave(
        {
          ...parsedBaseReport,
          title: customTitle.trim() || parsedBaseReport.title,
          vocation,
          characterSlotId:
            parsedBaseReport.characterSlotId ?? targetCharacter?.slotId,
          characterName:
            parsedBaseReport.characterName ?? targetCharacter?.name,
          analyserExtra: cleanExtra,
        },
        skillsUpdate,
      );
      return;
    }

    onSave(
      {
        ...parsedBaseReport,
        title: customTitle.trim() || parsedBaseReport.title,
        vocation,
        characterSlotId: targetCharacter?.slotId,
        characterName: targetCharacter?.name,
        analyserExtra: cleanExtra,
        linkedCombatSimId: selectedCombatSimObj?.simId,
        linkedCombatSnapshot: selectedCompPayload,
        linkedCombatTitle: selectedCompTitle,
        linkedCombatChanged: false,
      },
      skillsUpdate,
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 md:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-[720px] rounded-2xl bg-[var(--thl-card)] border border-[var(--thl-border)] shadow-2xl flex flex-col max-h-[90vh] overflow-hidden">
        {/* Modal Header (Fixed Top, Compact) */}
        <div className="px-5 py-3.5 border-b border-[var(--thl-border)] flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <h2 className="font-display text-base md:text-lg font-bold text-[var(--thl-text)] truncate">
            {mode === 'edit-extra'
              ? dict.reports.modalEditExtraTitle
              : dict.reports.modalNewTitle}
          </h2>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsTourOpen(true)}
              aria-label={dict.reports.importTourBtn}
              title={dict.reports.importTourBtn}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg bg-[var(--thl-card-high)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-xs font-medium text-[var(--thl-text)] transition-colors cursor-pointer shrink-0 whitespace-nowrap"
            >
              <Compass
                className="w-3.5 h-3.5 text-[var(--thl-accent)] shrink-0"
                aria-hidden="true"
              />
              <span className="hidden sm:inline">{dict.reports.importTourBtn}</span>
            </button>
            <div data-tour-id="import-help">
              <ImportExportHelpButton
                open={isHelpOpen}
                onOpenChange={setIsHelpOpen}
              />
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={dict.common.close}
              className="w-9 h-9 rounded-lg border border-[var(--thl-border)] flex items-center justify-center text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] hover:border-[var(--thl-accent)]/60 cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Compact Shared Character Strip */}
        {targetCharacter && (
          <div className="px-5 py-2.5 bg-[var(--thl-bg)] border-b border-[var(--thl-border)] flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
            <div className="min-w-0 truncate">
              <span className="text-[var(--thl-text-muted)]">
                {dict.reports.charPickerTargetLabel}:{' '}
              </span>
              <span className="font-semibold text-[var(--thl-text)]">
                {targetCharacter.name}
              </span>
              <span className="font-mono tabular-nums text-[var(--thl-text-muted)]">
                {' '}
                · <span className="text-[var(--thl-accent)]">{VOCATION_META[targetCharacter.vocation].short}</span> · Lv{' '}
                {formatNumber(targetCharacter.level, 0, locale)}
              </span>
            </div>
            {canSwitchCharacter && (
              <button
                type="button"
                onClick={onRequestSwitchCharacter}
                className="text-xs font-medium text-[var(--thl-accent)] hover:underline transition-colors cursor-pointer whitespace-nowrap"
              >
                {dict.reports.charPickerSwitchBtn}
              </button>
            )}
          </div>
        )}

        {/* 2-Step Stepper Bar (Create Mode Only) */}
        {mode === 'create' && (
          <nav
            aria-label={dict.reports.modalNewTitle}
            className="px-5 py-2.5 border-b border-[var(--thl-border)] bg-[var(--thl-card)] flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0"
          >
            <button
              type="button"
              aria-current={activeStep === 1 ? 'step' : undefined}
              onClick={() => setActiveStep(1)}
              className={`flex-1 min-w-0 min-h-[40px] px-3.5 rounded-lg text-xs font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                activeStep === 1
                  ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] font-semibold'
                  : 'bg-[var(--thl-bg)] border border-[var(--thl-border)] text-[var(--thl-text)] hover:border-[var(--thl-accent)]'
              }`}
            >
              <span className="flex items-center gap-1.5 min-w-0 truncate">
                {parsedBaseReport && activeStep !== 1 ? (
                  <CheckCircle2
                    className="w-3.5 h-3.5 text-emerald-400 shrink-0"
                    aria-hidden="true"
                  />
                ) : (
                  <span className="font-mono tabular-nums shrink-0">1.</span>
                )}
                <span className="truncate">
                  {parsedBaseReport && activeStep !== 1
                    ? dict.reports.stepperBaseShortLabel
                    : dict.reports.stepperBaseLabel}
                </span>
              </span>
              {parsedBaseReport ? (
                <span
                  className={`font-mono text-[11px] tabular-nums shrink-0 ${
                    activeStep === 1 ? 'opacity-85' : 'text-emerald-400'
                  }`}
                >
                  {formatDurationExact(parsedBaseReport.durationSeconds)}
                </span>
              ) : (
                <span
                  className={`font-mono text-[11px] shrink-0 ${
                    activeStep === 1 ? 'opacity-80' : 'text-[var(--thl-text-muted)]'
                  }`}
                >
                  {dict.reports.stepperBaseRequired}
                </span>
              )}
            </button>

            <button
              type="button"
              aria-current={activeStep === 2 ? 'step' : undefined}
              onClick={() => setActiveStep(2)}
              className={`flex-1 min-w-0 min-h-[40px] px-3.5 rounded-lg text-xs font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                activeStep === 2
                  ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] font-semibold'
                  : 'bg-[var(--thl-bg)] border border-[var(--thl-border)] text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] hover:border-[var(--thl-accent)]/70'
              }`}
            >
              <span className="flex items-center gap-1.5 min-w-0 truncate">
                <span className="font-mono tabular-nums shrink-0">2.</span>
                <span className="truncate">{dict.reports.stepperExtraLabel}</span>
              </span>
              <span
                className={`font-mono text-[11px] shrink-0 ${
                  activeStep === 2 ? 'opacity-80' : ''
                }`}
              >
                {dict.reports.stepperExtraOptional}
              </span>
            </button>
          </nav>
        )}

        {/* Single-Step Scrollable Modal Body */}
        <div
          ref={modalBodyRef}
          className="flex-1 min-h-0 overflow-y-auto p-5 flex flex-col gap-4"
        >
          {mode === 'create' && overflowKind && (
            <div className="rounded-lg bg-amber-500/10 border border-amber-500/35 px-3.5 py-2 flex items-start gap-2 text-xs text-amber-200">
              <Clock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                {formatMsg(
                  overflowKind === 'replace-oldest'
                    ? dict.reports.overflowModalNoticePaid
                    : dict.reports.tempModalNotice,
                  {
                    used: savedReportsCount,
                    max: maxReportsAllowed,
                    minutes: TEMP_REPORT_TTL_MINUTES,
                  },
                )}
              </span>
            </div>
          )}

          {/* Step 1: Base Hunt Analyser Input (stays mounted, hidden when Step 2 is active) */}
          {mode === 'create' && (
            <section
              hidden={activeStep !== 1}
              className="flex flex-col gap-4"
              onDragOver={handleHuntDragOver}
              onDragLeave={handleHuntDragLeave}
              onDrop={(e) => void handleHuntDrop(e)}
            >
              <div>
                <h3 className="font-display text-base font-semibold text-[var(--thl-text)]">
                  {dict.reports.step1Title}
                </h3>
                <p className="text-xs text-[var(--thl-text-muted)] mt-0.5">
                  {dict.reports.step1Hint}
                </p>
              </div>

              <div
                data-tour-id="import-meta"
                className="grid grid-cols-1 sm:grid-cols-3 gap-3"
              >
                <label className="sm:col-span-2 flex flex-col gap-1 text-xs">
                  <span className="text-[var(--thl-text-muted)] font-medium">
                    {dict.reports.reportTitleLabel}
                  </span>
                  <input
                    type="text"
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    placeholder={dict.reports.reportTitlePlaceholder}
                    className="min-h-[40px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
                  />
                </label>

                <label className="flex flex-col gap-1 text-xs">
                  <span className="text-[var(--thl-text-muted)] font-medium">
                    {dict.reports.reportVocLabel}
                  </span>
                  <select
                    value={vocation}
                    onChange={(e) => setVocation(e.target.value as VocationId)}
                    className="min-h-[40px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs text-[var(--thl-text)] cursor-pointer focus:outline-none focus:border-[var(--thl-accent)]"
                  >
                    {VOCATION_LIST.map((voc) => (
                      <option key={voc} value={voc}>
                        {VOCATION_META[voc].label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div
                data-tour-id="import-hunt-source"
                className="flex flex-col gap-3"
              >
                <input
                  ref={huntFileInputRef}
                  type="file"
                  accept=".json,.txt,application/json,text/plain"
                  onChange={(e) => void handleHuntFileChange(e)}
                  className="sr-only"
                  tabIndex={-1}
                />

                {/* Compact File Toolbar (empty) OR Emerald Loaded Strip with discreet Replace */}
                {parsedBaseReport && parsedMetrics ? (
                  <div
                    className={`rounded-lg border px-3 py-2 flex flex-wrap items-center justify-between gap-2 transition-colors ${
                      isHuntDragging
                        ? 'border-dashed border-[var(--thl-accent)] bg-[var(--thl-bg)]'
                        : 'bg-emerald-500/10 border-emerald-500/30'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-xs text-emerald-300 min-w-0">
                      <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span className="font-mono tabular-nums truncate">
                        {formatMsg(dict.reports.parseSuccessBanner, {
                          duration: formatDurationExact(parsedBaseReport.durationSeconds),
                          xp: formatGpCompact(parsedMetrics.xpPerHourReal, locale),
                          dps: formatNumber(Math.round(parsedMetrics.dpsAvgReal), 0, locale),
                        })}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => huntFileInputRef.current?.click()}
                        className="inline-flex items-center min-h-[32px] px-2.5 rounded-lg bg-[var(--thl-card)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-xs font-medium text-[var(--thl-text)] transition-colors cursor-pointer whitespace-nowrap"
                      >
                        {dict.reports.replaceFileBtn}
                      </button>
                      <ImportFolderBar
                        kind="huntSession"
                        variant="toolbar"
                        onSelectFile={(file) => {
                          void file.text().then((text) => tryParseHuntText(text));
                        }}
                      />
                      <button
                        type="button"
                        onClick={handleClearHuntReport}
                        aria-label={dict.reports.removeFileAriaLabel}
                        title={dict.reports.removeFileAriaLabel}
                        className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--thl-text-muted)] hover:text-rose-400 cursor-pointer transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    className={`rounded-lg border px-3 py-2 bg-[var(--thl-bg)] flex flex-wrap items-center justify-between gap-2 transition-colors ${
                      isHuntDragging
                        ? 'border-dashed border-[var(--thl-accent)]'
                        : 'border-[var(--thl-border)] hover:border-[var(--thl-accent)]/60'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => huntFileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg bg-[var(--thl-card-high)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-xs font-medium text-[var(--thl-text)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <FileJson className="w-3.5 h-3.5 text-[var(--thl-accent)] shrink-0" aria-hidden="true" />
                        <span>{dict.reports.chooseHuntFileBtn}</span>
                      </button>

                      <ImportFolderBar
                        kind="huntSession"
                        variant="toolbar"
                        onSelectFile={(file) => {
                          void file.text().then((text) => tryParseHuntText(text));
                        }}
                      />
                    </div>

                    <span className="text-xs text-[var(--thl-text-muted)]">
                      {dict.reports.dropOrPasteShortHint}
                    </span>
                  </div>
                )}

                {/* Paste Hunt Analyser textarea */}
                <label className="flex flex-col gap-1 text-xs">
                  <span className="text-[var(--thl-text-muted)] font-medium">
                    {dict.reports.pasteHuntLabel}
                  </span>
                  <textarea
                    rows={4}
                    readOnly
                    value={rawHuntInput}
                    onPaste={(e) => {
                      e.preventDefault();
                      const pasted = e.clipboardData.getData('text');
                      tryParseHuntText(pasted);
                    }}
                    placeholder={dict.reports.pasteHuntPlaceholder}
                    className="w-full p-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-xs tabular-nums text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)] resize-none cursor-default"
                  />
                </label>
              </div>

              {huntError && (
                <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-300">
                  {huntError}
                </div>
              )}

              {/* Mandatory Composition Link (Bloco A + RTC Caster) — Admin-only until refined */}
              {isAdmin && (
                <div
                  data-tour-id="import-build-link"
                  className="rounded-lg bg-[var(--thl-card-high)] border border-[var(--thl-border)] p-3.5 flex flex-col gap-2"
                >
                  <div className="flex items-center gap-1.5">
                    <Swords className="w-3.5 h-3.5 text-[var(--thl-accent)] shrink-0" aria-hidden="true" />
                    <h4 className="text-xs font-semibold text-[var(--thl-text)]">
                      {dict.reports.importCompSectionTitle}
                    </h4>
                  </div>

                  <label className="flex flex-col gap-1 text-xs">
                    <span className="sr-only">
                      {dict.reports.importCompSelectLabel}
                    </span>
                    <select
                      value={selectedCompSource}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setSelectedCompSource(nextId);
                        if (nextId === 'active') {
                          setVocation(combatStats.vocation);
                        } else {
                          const found = combatSims.find((s) => s.simId === nextId);
                          if (found?.payload.characterSnapshot?.vocation) {
                            setVocation(found.payload.characterSnapshot.vocation);
                          }
                        }
                      }}
                      className="min-h-[40px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs text-[var(--thl-text)] cursor-pointer focus:outline-none focus:border-[var(--thl-accent)]"
                    >
                      <option value="active">{dict.reports.importCompActiveOption}</option>
                      {combatSims.map((sim) => (
                        <option key={sim.simId} value={sim.simId}>
                          {sim.title} ({sim.summaryMetric})
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-[var(--thl-text-muted)] pt-1">
                    <span>
                      {formatMsg(dict.reports.importCompPreviewSpec, {
                        voc: VOCATION_META[selectedCompEval.vocation].short,
                        level: selectedCompEval.resolvedStats.level,
                        dps: formatNumber(Math.round(selectedCompEval.dpsAoe), 0, locale),
                        cost: formatGpCompact(selectedCompEval.totalGpPerHour, locale),
                        mode: `${selectedCompPayload.rotationMode.toUpperCase()} · ${selectedCompPayload.aoeTargets} ${
                          selectedCompPayload.aoeTargets === 1
                            ? dict.common.targetSingular
                            : dict.common.targetPlural
                        }`,
                      })}
                    </span>
                    <span>{formatBuildSkillSpec(selectedCompEval)}</span>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Step 2: Optional Supply & Impact Analyser Extra (stays mounted, hidden when Step 1 is active) */}
          <section
            hidden={mode === 'create' && activeStep !== 2}
            data-tour-id="import-extra"
            className="flex flex-col gap-3.5"
          >
            <div>
              <h3 className="font-display text-base font-semibold text-[var(--thl-text)]">
                {dict.reports.step2Title}
              </h3>
              <p className="text-xs text-[var(--thl-text-muted)] mt-0.5">
                {dict.reports.step2OptionalHint}
              </p>
            </div>

            {/* Compact 2-Tab Segmented Control */}
            <div className="inline-flex self-start gap-1 p-1 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)]">
              {(
                [
                  {
                    id: 'image',
                    label: dict.reports.modeOcrPhoto,
                    Icon: Upload,
                  },
                  {
                    id: 'manual',
                    label: dict.reports.modeManualFields,
                    Icon: Pencil,
                  },
                ] as Array<{ id: ExtraInputMode; label: string; Icon: typeof Pencil }>
              ).map(({ id, label, Icon }) => {
                const active = extraMode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setExtraMode(id)}
                    className={`min-h-[34px] px-3 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] font-semibold'
                        : 'text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            {/* Mode A: Read a native game screenshot (ADR-11) */}
            {extraMode === 'image' && (
              <AnalyserImageImport
                onApply={handleApplyPrintExtra}
                onPrintActivity={handlePrintActivity}
                knownItemNames={knownSupplyNames}
                isPriced={isSupplyPriced}
                onSkillsRead={handleSkillsRead}
                skillsEvaluation={skillsEvaluation}
                applySkillsChecked={applySkillsChecked}
                onToggleApplySkills={setApplySkillsChecked}
                canSwitchCharacter={canSwitchCharacter}
                onSwitchCharacter={onRequestSwitchCharacter}
                baseReport={
                  parsedBaseReport
                    ? {
                        supplies: parsedBaseReport.supplies,
                        loot: parsedBaseReport.loot,
                        damage: parsedBaseReport.damage,
                        healing: parsedBaseReport.healing,
                      }
                    : undefined
                }
              />
            )}

            {/* Mode B: Manual Fields */}
            {extraMode === 'manual' && (
              <div className="flex flex-col gap-4">
                {printApplied && (
                  <p
                    role="status"
                    className="flex items-start gap-1.5 text-xs text-emerald-400"
                  >
                    <CheckCircle2
                      className="w-3.5 h-3.5 mt-0.5 shrink-0"
                      aria-hidden="true"
                    />
                    <span>{dict.reports.ocrSuccessNotice}</span>
                  </p>
                )}
                {pendingSkills.capture?.ok && skillsEvaluation?.hasChanges && (
                  <div
                    className={`rounded-lg border px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
                      skillsEvaluation.severity === 'critical'
                        ? 'border-rose-500/50 bg-rose-500/10'
                        : skillsEvaluation.severity === 'warn'
                          ? 'border-amber-500/45 bg-amber-500/10'
                          : 'border-[var(--thl-border)] bg-[var(--thl-bg)]'
                    }`}
                  >
                    <label className="flex items-center gap-2 min-h-[34px] cursor-pointer text-[var(--thl-text)]">
                      <input
                        type="checkbox"
                        checked={applySkillsChecked}
                        onChange={(e) => setApplySkillsChecked(e.target.checked)}
                        className="h-4 w-4 shrink-0 accent-[var(--thl-accent)]"
                      />
                      <span>
                        {dict.reports.printSkillsApplyToggle} (
                        <span className="font-mono tabular-nums">
                          {skillsEvaluation.diffs
                            .map(
                              (d) =>
                                `${dict.reports.printSkillsFieldLabels[d.field]} ${d.from}→${d.to}`,
                            )
                            .join(' · ')}
                        </span>
                        )
                      </span>
                    </label>
                    {skillsEvaluation.severity === 'critical' &&
                      canSwitchCharacter && (
                        <button
                          type="button"
                          onClick={onRequestSwitchCharacter}
                          className="min-h-[34px] px-3 rounded-lg border border-rose-400/60 bg-rose-500/15 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          {dict.reports.charPickerSwitchBtn}
                        </button>
                      )}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <label className="flex flex-col gap-1">
                    <span className="text-[var(--thl-text-muted)]">
                      {dict.reports.extraGoldValueLabel}
                    </span>
                    <input
                      type="number"
                      min={0}
                      value={extraDraft.goldValue ?? ''}
                      onChange={(e) =>
                        setExtraDraft((prev) => ({
                          ...prev,
                          goldValue: e.target.value ? Number(e.target.value) : undefined,
                        }))
                      }
                      className="min-h-[38px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-[var(--thl-text)]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[var(--thl-text-muted)]">
                      {dict.reports.extraPerHourLabel}
                    </span>
                    <input
                      type="number"
                      min={0}
                      value={extraDraft.perHour ?? ''}
                      onChange={(e) =>
                        setExtraDraft((prev) => ({
                          ...prev,
                          perHour: e.target.value ? Number(e.target.value) : undefined,
                        }))
                      }
                      className="min-h-[38px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-[var(--thl-text)]"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  {(
                    [
                      ['lootGoldValue', dict.reports.extraLootGoldValueLabel],
                      ['lootPerHour', dict.reports.extraLootPerHourLabel],
                      ['damageReceivedTotal', dict.reports.extraDamageReceivedLabel],
                      ['maxDamageReceivedDps', dict.reports.extraMaxDamageReceivedDpsLabel],
                    ] as const
                  ).map(([field, label]) => (
                    <label key={field} className="flex flex-col gap-1">
                      <span className="text-[var(--thl-text-muted)]">{label}</span>
                      <input
                        type="number"
                        min={0}
                        value={extraDraft[field] ?? ''}
                        onChange={(e) =>
                          setExtraDraft((prev) => ({
                            ...prev,
                            [field]: e.target.value ? Number(e.target.value) : undefined,
                          }))
                        }
                        className="min-h-[38px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-[var(--thl-text)]"
                      />
                    </label>
                  ))}
                </div>

                {/* Supplies List Editor */}
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[var(--thl-text-muted)]">
                      {dict.reports.extraSuppliesListTitle}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setExtraDraft((prev) => ({
                          ...prev,
                          suppliesUsed: [...prev.suppliesUsed, { name: '', count: 0 }],
                        }))
                      }
                      className="text-xs font-medium text-[var(--thl-accent)] hover:underline cursor-pointer"
                    >
                      {dict.reports.addSupplyRowBtn}
                    </button>
                  </div>

                  {extraDraft.suppliesUsed.map((item, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                      <SupplyItemCombobox
                        value={item.name}
                        onChange={(nextValue) =>
                          setExtraDraft((prev) => ({
                            ...prev,
                            suppliesUsed: prev.suppliesUsed.map((row, rIdx) =>
                              rIdx === idx ? { ...row, name: nextValue } : row,
                            ),
                          }))
                        }
                        options={knownSupplyNames}
                        placeholder={dict.reports.supplyNamePlaceholder}
                        className="col-span-7"
                        inputClassName="min-h-[36px]"
                      />
                      <input
                        type="number"
                        min={0}
                        value={item.count || ''}
                        onChange={(e) =>
                          setExtraDraft((prev) => ({
                            ...prev,
                            suppliesUsed: prev.suppliesUsed.map((row, rIdx) =>
                              rIdx === idx
                                ? { ...row, count: Math.max(0, Number(e.target.value) || 0) }
                                : row,
                            ),
                          }))
                        }
                        className="col-span-4 min-h-[36px] px-2.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-xs text-right text-[var(--thl-text)]"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setExtraDraft((prev) => ({
                            ...prev,
                            suppliesUsed: prev.suppliesUsed.filter((_, rIdx) => rIdx !== idx),
                          }))
                        }
                        className="col-span-1 flex items-center justify-center text-[var(--thl-text-muted)] hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>

                {/* Damage & Healing Extra Numbers */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                  <label className="flex flex-col gap-1">
                    <span className="text-[var(--thl-text-muted)]">
                      {dict.reports.extraDamageTotalLabel}
                    </span>
                    <input
                      type="number"
                      min={0}
                      value={extraDraft.damageTotal ?? ''}
                      onChange={(e) =>
                        setExtraDraft((prev) => ({
                          ...prev,
                          damageTotal: e.target.value ? Number(e.target.value) : undefined,
                        }))
                      }
                      className="min-h-[36px] px-2.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-[var(--thl-text)]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[var(--thl-text-muted)]">
                      {dict.reports.extraMaxDpsLabel}
                    </span>
                    <input
                      type="number"
                      min={0}
                      value={extraDraft.maxDps ?? ''}
                      onChange={(e) =>
                        setExtraDraft((prev) => ({
                          ...prev,
                          maxDps: e.target.value ? Number(e.target.value) : undefined,
                        }))
                      }
                      className="min-h-[36px] px-2.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-[var(--thl-text)]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[var(--thl-text-muted)]">
                      {dict.reports.extraAthDmgLabel}
                    </span>
                    <input
                      type="number"
                      min={0}
                      value={extraDraft.allTimeHighDamage ?? ''}
                      onChange={(e) =>
                        setExtraDraft((prev) => ({
                          ...prev,
                          allTimeHighDamage: e.target.value
                            ? Number(e.target.value)
                            : undefined,
                        }))
                      }
                      className="min-h-[36px] px-2.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-[var(--thl-text)]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[var(--thl-text-muted)]">
                      {dict.reports.extraHealingTotalLabel}
                    </span>
                    <input
                      type="number"
                      min={0}
                      value={extraDraft.healingTotal ?? ''}
                      onChange={(e) =>
                        setExtraDraft((prev) => ({
                          ...prev,
                          healingTotal: e.target.value ? Number(e.target.value) : undefined,
                        }))
                      }
                      className="min-h-[36px] px-2.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-[var(--thl-text)]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[var(--thl-text-muted)]">
                      {dict.reports.extraMaxHpsLabel}
                    </span>
                    <input
                      type="number"
                      min={0}
                      value={extraDraft.maxHps ?? ''}
                      onChange={(e) =>
                        setExtraDraft((prev) => ({
                          ...prev,
                          maxHps: e.target.value ? Number(e.target.value) : undefined,
                        }))
                      }
                      className="min-h-[36px] px-2.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-[var(--thl-text)]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[var(--thl-text-muted)]">
                      {dict.reports.extraAthHealLabel}
                    </span>
                    <input
                      type="number"
                      min={0}
                      value={extraDraft.allTimeHighHealing ?? ''}
                      onChange={(e) =>
                        setExtraDraft((prev) => ({
                          ...prev,
                          allTimeHighHealing: e.target.value
                            ? Number(e.target.value)
                            : undefined,
                        }))
                      }
                      className="min-h-[36px] px-2.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-[var(--thl-text)]"
                    />
                  </label>
                </div>

                {/* 7 Elements Inputs + Sum Validation */}
                <div className="flex flex-col gap-2">
                  <span className="text-xs font-medium text-[var(--thl-text-muted)]">
                    {dict.reports.extraElementsTitle}
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    {ANALYSER_ELEMENTS.map((el) => (
                      <label key={el} className="flex flex-col gap-1">
                        <span className={ELEMENT_TEXT_CLASS[el]}>{el}</span>
                        <input
                          type="number"
                          min={0}
                          value={extraDraft.damageByElement[el] ?? ''}
                          onChange={(e) =>
                            setExtraDraft((prev) => ({
                              ...prev,
                              damageByElement: {
                                ...prev.damageByElement,
                                [el]: e.target.value ? Number(e.target.value) : 0,
                              },
                            }))
                          }
                          className="min-h-[36px] px-2.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-[var(--thl-text)]"
                        />
                      </label>
                    ))}
                  </div>

                  {elementsSum > 0 && expectedDmgTotal > 0 && (
                    <p
                      className={`text-[11px] font-mono ${
                        elementsSum === expectedDmgTotal
                          ? 'text-emerald-400'
                          : 'text-amber-300'
                      }`}
                    >
                      {elementsSum === expectedDmgTotal
                        ? formatMsg(dict.reports.elementsSumMatchLabel, {
                            total: formatNumber(expectedDmgTotal, 0, locale),
                          })
                        : formatMsg(dict.reports.elementsSumDiffLabel, {
                            sum: formatNumber(elementsSum, 0, locale),
                            total: formatNumber(expectedDmgTotal, 0, locale),
                          })}
                    </p>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Modal Footer (Fixed Bottom) */}
        <div className="px-5 py-3.5 border-t border-[var(--thl-border)] bg-[var(--thl-card)] flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-4 rounded-lg bg-[var(--thl-card-high)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)]/60 text-xs font-medium text-[var(--thl-text)] cursor-pointer transition-colors whitespace-nowrap"
            >
              {dict.common.cancel}
            </button>
            {mode === 'create' && activeStep === 2 && (
              <button
                type="button"
                onClick={() => setActiveStep(1)}
                className="min-h-[40px] px-3.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)]/60 text-xs font-medium text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] cursor-pointer transition-colors whitespace-nowrap"
              >
                {dict.reports.backBaseBtn}
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {mode === 'create' && activeStep === 1 && (
              <button
                type="button"
                onClick={() => setActiveStep(2)}
                className="min-h-[40px] px-4 rounded-lg bg-[var(--thl-card-high)] border border-[var(--thl-border)] hover:border-[var(--thl-accent)] text-xs font-medium text-[var(--thl-text)] cursor-pointer transition-colors whitespace-nowrap"
              >
                {dict.reports.nextExtraBtn}
              </button>
            )}
            <button
              type="button"
              disabled={!parsedBaseReport}
              onClick={handleSubmit}
              className="min-h-[40px] px-5 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-xs font-semibold hover:opacity-90 disabled:opacity-40 transition-opacity cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
            >
              {mode === 'edit-extra'
                ? dict.reports.saveExtraBtn
                : dict.reports.saveReportBtn}
            </button>
          </div>
        </div>
      </div>

      <ImportReportTour
        isOpen={isTourOpen}
        steps={tourSteps}
        scrollContainerRef={modalBodyRef}
        paused={isHelpOpen}
        onComplete={closeTourAndRemember}
        onSkip={closeTourAndRemember}
      />
    </div>
  );
}
