'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Calculator,
  Check,
  ChevronDown,
  Crosshair,
  Flame,
  Heart,
  Leaf,
  Loader2,
  MapPin,
  Search,
  Skull,
  Snowflake,
  Sparkles,
  Sun,
  Swords,
  Undo2,
  X,
  Zap,
} from 'lucide-react';
import {
  EXAMPLE_CREATURE_SENSITIVITIES,
  type ElementSensitivities,
  NEUTRAL_ELEMENT_SENSITIVITIES,
} from '@/lib/spells';
import { HUNT_CREATURE_PRESETS, type HuntCreaturePreset } from '@/lib/hunts';
import {
  type CreatureBestiaryInfo,
  normalizeCreatureLookupKey,
} from '@/lib/creatures';
import {
  fetchCreaturesBestiary,
  getCachedCreaturesSnapshot,
} from '@/lib/creatureCache';
import {
  HUNT_LOCAL_STORE_EVENT,
  readHuntAliases,
  readReportHuntMetaMap,
} from '@/lib/huntLocalStore';
import {
  type DerivedHuntMatrixPreset,
  buildDerivedHuntMatrixPresets,
  collectUniqueReportMonsterNames,
} from '@/lib/huntMatrixPresets';
import { formatGpCompact, formatNumber } from '@/lib/potions';
import type { RealHuntReport } from '@/lib/realReports';
import { useI18n } from '@/lib/i18n/context';
import { NumericInput } from '@/components/NumericInput';

const MAX_QUICK_HUNT_BUTTONS = 3;
const MAX_BREAKDOWN_CREATURES = 5;
const MAX_QUICK_CREATURES = 5;
const FALLBACK_QUICK_CREATURES = [
  'Behemoth',
  'Demon',
  'Asura Midnight',
  'Gazer Spectre',
  'Cobra Assassin',
];
const COMBAT_ELEMENTS: Array<keyof ElementSensitivities> = [
  'Physical',
  'Earth',
  'Fire',
  'Death',
  'Energy',
  'Holy',
  'Ice',
];

const BESTIARY_ELEMENT_ORDER: Array<{
  key: keyof ElementSensitivities;
  label: string;
  Icon: typeof Swords;
  iconColor: string;
}> = [
  { key: 'Physical', label: 'Physical', Icon: Swords, iconColor: 'text-rose-500 dark:text-rose-300' },
  { key: 'Earth', label: 'Earth', Icon: Leaf, iconColor: 'text-emerald-600 dark:text-emerald-400' },
  { key: 'Fire', label: 'Fire', Icon: Flame, iconColor: 'text-orange-500 dark:text-orange-400' },
  { key: 'Death', label: 'Death', Icon: Skull, iconColor: 'text-zinc-500 dark:text-zinc-300' },
  { key: 'Energy', label: 'Energy', Icon: Zap, iconColor: 'text-violet-600 dark:text-violet-400' },
  { key: 'Holy', label: 'Holy', Icon: Sun, iconColor: 'text-amber-500 dark:text-amber-300' },
  { key: 'Ice', label: 'Ice', Icon: Snowflake, iconColor: 'text-sky-600 dark:text-sky-400' },
  { key: 'Healing', label: 'Healing', Icon: Heart, iconColor: 'text-blue-600 dark:text-blue-400' },
];

export interface RotationApplyReceipt {
  huntId: string;
  huntName: string;
  dpsBefore: number;
  dpsAfter: number;
  gpBefore: number;
  gpAfter: number;
  rotationMode: 'rtc' | 'fixed';
  orderNames: string[];
  weaponElementFrom: string | null;
  weaponElementTo: string | null;
  weaponModeChanged: boolean;
  isAlreadyOptimal: boolean;
  appliedAtMs: number;
}

interface ElementalMatrixPanelProps {
  idPrefix: string;
  compactMobile?: boolean;
  elementSensitivities: ElementSensitivities;
  selectedPresetId: string;
  reports?: RealHuntReport[];
  userId?: string | null;
  onSelectDerivedHunt: (preset: DerivedHuntMatrixPreset) => void;
  onSelectStaticPreset: (preset: HuntCreaturePreset) => void;
  onSelectCreature?: (creature: CreatureBestiaryInfo) => void;
  onSelectNeutral: () => void;
  onSelectExample: () => void;
  onChangeElement: (key: keyof ElementSensitivities, nextVal: number) => void;
  onApplyBestHuntRotation?: (preset: DerivedHuntMatrixPreset) => void;
  appliedRotationHuntId?: string | null;
  appliedReceipt?: RotationApplyReceipt | null;
  onUndoBestHuntRotation?: () => void;
  onFocusSimulator?: () => void;
}

export function ElementalMatrixPanel({
  idPrefix,
  compactMobile = false,
  elementSensitivities,
  selectedPresetId,
  reports = [],
  userId = null,
  onSelectDerivedHunt,
  onSelectStaticPreset,
  onSelectCreature,
  onSelectNeutral,
  onSelectExample,
  onChangeElement,
  onApplyBestHuntRotation,
  appliedRotationHuntId = null,
  appliedReceipt = null,
  onUndoBestHuntRotation,
  onFocusSimulator,
}: ElementalMatrixPanelProps) {
  const { locale, dict, formatMsg } = useI18n();
  const [storeVersion, setStoreVersion] = useState(0);
  const [fetchedCreatureMap, setFetchedCreatureMap] = useState<
    Record<string, CreatureBestiaryInfo>
  >({});
  const [isHydratingBestiary, setIsHydratingBestiary] = useState(false);
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [editedManually, setEditedManually] = useState(false);
  const [mode, setMode] = useState<'hunt' | 'creature'>('hunt');
  const [creatureQuery, setCreatureQuery] = useState('');
  const [isSearchingCreature, setIsSearchingCreature] = useState(false);
  const [creatureNotFoundQuery, setCreatureNotFoundQuery] = useState<string | null>(null);
  const [selectedCreature, setSelectedCreature] = useState<CreatureBestiaryInfo | null>(null);
  const [previousHuntPreset, setPreviousHuntPreset] = useState<DerivedHuntMatrixPreset | null>(null);
  const [creatureSuggestions, setCreatureSuggestions] = useState<string[]>([]);
  const [isLoadingSuggestions, setIsLoadingSuggestions] = useState(false);
  const [isSuggestionsOpen, setIsSuggestionsOpen] = useState(false);
  const [hasSearchedSuggestions, setHasSearchedSuggestions] = useState(false);
  const [activeSuggestionIdx, setActiveSuggestionIdx] = useState(-1);
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const creatureSearchRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleStoreChange = () => setStoreVersion((v) => v + 1);
    window.addEventListener(HUNT_LOCAL_STORE_EVENT, handleStoreChange);
    return () => window.removeEventListener(HUNT_LOCAL_STORE_EVENT, handleStoreChange);
  }, []);

  const uniqueMonsterNames = useMemo(
    () => collectUniqueReportMonsterNames(reports),
    [reports],
  );
  const monsterNamesKey = useMemo(
    () => uniqueMonsterNames.map((n) => n.toLowerCase()).sort().join('|'),
    [uniqueMonsterNames],
  );

  const cachedCreatureMap = useMemo<Record<string, CreatureBestiaryInfo>>(() => {
    if (!monsterNamesKey) return {};
    return getCachedCreaturesSnapshot(monsterNamesKey.split('|'));
  }, [monsterNamesKey]);

  const resolvedCreatureMap = useMemo<Record<string, CreatureBestiaryInfo>>(
    () => ({ ...cachedCreatureMap, ...fetchedCreatureMap }),
    [cachedCreatureMap, fetchedCreatureMap],
  );

  useEffect(() => {
    if (!monsterNamesKey) return;
    const names = monsterNamesKey.split('|');
    const cached = getCachedCreaturesSnapshot(names);
    const hasMissing = names.some((n) => !cached[n] && !fetchedCreatureMap[n]);
    if (!hasMissing) return;

    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      setIsHydratingBestiary(true);
      return fetchCreaturesBestiary(names)
        .then((result) => {
          if (cancelled || Object.keys(result).length === 0) return;
          setFetchedCreatureMap((prev) => ({ ...prev, ...result }));
        })
        .finally(() => {
          if (!cancelled) setIsHydratingBestiary(false);
        });
    });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monsterNamesKey]);

  useEffect(() => {
    if (!isMoreOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsMoreOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsMoreOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isMoreOpen]);

  useEffect(() => {
    if (!isSuggestionsOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        creatureSearchRef.current &&
        !creatureSearchRef.current.contains(event.target as Node)
      ) {
        setIsSuggestionsOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [isSuggestionsOpen]);

  const trimmedCreatureQuery = creatureQuery.trim();
  const normalizedCreatureQuery = normalizeCreatureLookupKey(trimmedCreatureQuery);

  const localCreatureMatches = useMemo(() => {
    if (normalizedCreatureQuery.length < 3) return [];
    const seen = new Set<string>();
    const matches: string[] = [];
    const addCandidate = (raw: string) => {
      const clean = raw.trim();
      if (!clean) return;
      const key = normalizeCreatureLookupKey(clean);
      if (seen.has(key) || !key.includes(normalizedCreatureQuery)) return;
      seen.add(key);
      matches.push(clean);
    };
    for (const info of Object.values(resolvedCreatureMap)) {
      addCandidate(info.canonicalName);
    }
    for (const name of uniqueMonsterNames) {
      addCandidate(name);
    }
    return matches.slice(0, 12);
  }, [normalizedCreatureQuery, resolvedCreatureMap, uniqueMonsterNames]);

  useEffect(() => {
    if (mode !== 'creature' || !isSuggestionsOpen || trimmedCreatureQuery.length < 3) {
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setIsLoadingSuggestions(true);
      void fetch(`/api/creatures/search?q=${encodeURIComponent(trimmedCreatureQuery)}`, {
        method: 'GET',
        signal: controller.signal,
      })
        .then(async (res) => {
          if (!res.ok) return { suggestions: [] as string[] };
          return (await res.json()) as { suggestions?: string[] };
        })
        .then((body) => {
          if (controller.signal.aborted) return;
          const serverList = Array.isArray(body.suggestions) ? body.suggestions : [];
          setCreatureSuggestions(serverList);
          setHasSearchedSuggestions(true);
          setActiveSuggestionIdx(-1);
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          setHasSearchedSuggestions(true);
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setIsLoadingSuggestions(false);
          }
        });
    }, 220);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [mode, isSuggestionsOpen, trimmedCreatureQuery]);

  const visibleCreatureSuggestions = useMemo(() => {
    if (trimmedCreatureQuery.length < 3) return [];
    const seen = new Set<string>();
    const merged: string[] = [];
    for (const name of creatureSuggestions) {
      const k = normalizeCreatureLookupKey(name);
      if (seen.has(k) || !k.includes(normalizedCreatureQuery)) continue;
      seen.add(k);
      merged.push(name);
    }
    for (const name of localCreatureMatches) {
      const k = normalizeCreatureLookupKey(name);
      if (seen.has(k)) continue;
      seen.add(k);
      merged.push(name);
    }
    return merged.slice(0, 12);
  }, [trimmedCreatureQuery, normalizedCreatureQuery, creatureSuggestions, localCreatureMatches]);

  const derivedPresets = useMemo(() => {
    if (reports.length === 0) return [];
    const reportHuntMetaMap = readReportHuntMetaMap(userId);
    const userAliases = readHuntAliases(userId);
    void storeVersion;
    return buildDerivedHuntMatrixPresets({
      reports,
      creatureMap: resolvedCreatureMap,
      reportHuntMetaMap,
      userAliases,
    });
  }, [reports, resolvedCreatureMap, userId, storeVersion]);

  const activeDerivedPreset = useMemo(
    () => derivedPresets.find((p) => p.id === selectedPresetId) ?? null,
    [derivedPresets, selectedPresetId],
  );

  const quickUserPresets = useMemo(() => {
    if (derivedPresets.length <= MAX_QUICK_HUNT_BUTTONS) return derivedPresets;
    const top = derivedPresets.slice(0, MAX_QUICK_HUNT_BUTTONS);
    if (activeDerivedPreset && !top.some((p) => p.id === activeDerivedPreset.id)) {
      return [...top.slice(0, MAX_QUICK_HUNT_BUTTONS - 1), activeDerivedPreset];
    }
    return top;
  }, [derivedPresets, activeDerivedPreset]);

  const hasUserHunts = derivedPresets.length > 0;
  const referencePresets = HUNT_CREATURE_PRESETS.slice(0, 3);

  const filteredModalPresets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return derivedPresets;
    return derivedPresets.filter(
      (p) =>
        p.displayName.toLowerCase().includes(q) ||
        p.topCreatures.some((c) => c.name.toLowerCase().includes(q)),
    );
  }, [derivedPresets, searchQuery]);

  const getElementStatus = (val: number) => {
    if (val === 0) {
      return {
        inputColor: 'text-rose-600 dark:text-rose-400',
        surfaceClass: 'bg-rose-500/15 dark:bg-rose-500/20',
      };
    }
    if (val < 100) {
      return {
        inputColor: 'text-amber-600 dark:text-amber-400',
        surfaceClass: 'bg-amber-500/15 dark:bg-amber-500/20',
      };
    }
    if (val > 100) {
      return {
        inputColor: 'text-emerald-600 dark:text-emerald-400',
        surfaceClass: 'bg-emerald-500/15 dark:bg-emerald-500/20',
      };
    }
    return {
      inputColor: 'text-[var(--thl-text)]',
      surfaceClass: 'bg-[var(--thl-card)]',
    };
  };

  const formatHuntCount = (count: number) =>
    formatMsg(
      count === 1 ? dict.spells.matrixSummaryHuntsSingle : dict.spells.matrixSummaryHuntsPlural,
      { count },
    );

  const formatElementList = (
    items: Array<{ element: keyof ElementSensitivities; pct: number }>,
  ) => items.map((item) => `${item.element} (${item.pct}%)`).join(', ');

  const isPresetNeutral =
    selectedPresetId === '' &&
    !editedManually &&
    Object.entries(NEUTRAL_ELEMENT_SENSITIVITIES).every(
      ([k, v]) => elementSensitivities[k as keyof ElementSensitivities] === v,
    );

  const isPresetExample =
    selectedPresetId === '' &&
    !editedManually &&
    Object.entries(EXAMPLE_CREATURE_SENSITIVITIES).every(
      ([k, v]) => elementSensitivities[k as keyof ElementSensitivities] === v,
    );

  const activeHasTrueWeakness =
    activeDerivedPreset?.bestElements.some((e) => e.pct >= 105) ?? false;

  const quickCreatureSuggestions = useMemo(() => {
    const names: string[] = [];
    const seen = new Set<string>();
    const addName = (raw: string) => {
      const clean = raw.trim();
      if (!clean) return;
      const k = normalizeCreatureLookupKey(clean);
      if (seen.has(k)) return;
      seen.add(k);
      names.push(clean);
    };
    if (activeDerivedPreset) {
      for (const row of activeDerivedPreset.breakdown) {
        addName(row.name);
        if (names.length >= MAX_QUICK_CREATURES) break;
      }
    }
    if (names.length < MAX_QUICK_CREATURES) {
      for (const preset of derivedPresets) {
        for (const row of preset.breakdown) {
          addName(row.name);
          if (names.length >= MAX_QUICK_CREATURES) break;
        }
        if (names.length >= MAX_QUICK_CREATURES) break;
      }
    }
    if (names.length === 0) {
      return FALLBACK_QUICK_CREATURES;
    }
    return names;
  }, [activeDerivedPreset, derivedPresets]);

  const applyCreatureInfo = (creature: CreatureBestiaryInfo) => {
    setSelectedCreature(creature);
    setCreatureNotFoundQuery(null);
    setEditedManually(false);
    setMode('creature');
    if (onSelectCreature) {
      onSelectCreature(creature);
    } else {
      for (const { key } of BESTIARY_ELEMENT_ORDER) {
        onChangeElement(key, creature.elements[key] ?? 100);
      }
    }
  };

  const handleReturnToPreviousHunt = () => {
    if (!previousHuntPreset) return;
    const target = previousHuntPreset;
    setPreviousHuntPreset(null);
    setMode('hunt');
    setSelectedCreature(null);
    setCreatureNotFoundQuery(null);
    setEditedManually(false);
    onSelectDerivedHunt(target);
  };

  const handleLookupCreature = async (
    rawName: string,
    fromHunt?: DerivedHuntMatrixPreset | null,
  ) => {
    const trimmed = rawName.trim();
    if (!trimmed) return;
    if (fromHunt) {
      setPreviousHuntPreset(fromHunt);
    }
    setIsSuggestionsOpen(false);
    setActiveSuggestionIdx(-1);
    setCreatureNotFoundQuery(null);
    const key = normalizeCreatureLookupKey(trimmed);
    const localHit = resolvedCreatureMap[key];
    if (localHit) {
      applyCreatureInfo(localHit);
      return;
    }

    setIsSearchingCreature(true);
    try {
      const fetched = await fetchCreaturesBestiary([trimmed]);
      if (Object.keys(fetched).length > 0) {
        setFetchedCreatureMap((prev) => ({ ...prev, ...fetched }));
      }
      const match = fetched[key] ?? Object.values(fetched)[0] ?? null;
      if (match) {
        applyCreatureInfo(match);
      } else {
        setCreatureNotFoundQuery(trimmed);
      }
    } finally {
      setIsSearchingCreature(false);
    }
  };

  const activeCreatureSummary = useMemo(() => {
    if (!selectedCreature) return null;
    const sorted = COMBAT_ELEMENTS.map((el) => ({
      element: el,
      pct: selectedCreature.elements[el] ?? 100,
    })).sort((a, b) => b.pct - a.pct);
    const best = sorted.filter((e) => e.pct >= 100).slice(0, 2);
    const fallbackBest = best.length > 0 ? best : sorted.slice(0, 1);
    const hasTrueWeak = fallbackBest.some((e) => e.pct >= 105);
    const avoid = [...sorted]
      .filter((e) => e.pct < 100)
      .sort((a, b) => a.pct - b.pct)
      .slice(0, 2);
    return { best: fallbackBest, hasTrueWeak, avoid };
  }, [selectedCreature]);

  const breakdownRows = useMemo(() => {
    if (!activeDerivedPreset) return { visible: [], extraCount: 0, extraWeightPct: 0 };
    const visible = activeDerivedPreset.breakdown.slice(0, MAX_BREAKDOWN_CREATURES);
    const rest = activeDerivedPreset.breakdown.slice(MAX_BREAKDOWN_CREATURES);
    const extraWeightPct = rest.reduce((acc, r) => acc + r.weightPct, 0);
    return {
      visible,
      extraCount: rest.length,
      extraWeightPct,
    };
  }, [activeDerivedPreset]);

  return (
    <div className="flex flex-col gap-3">
      {/* Header row with Hunt / Creature mode toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 min-w-0">
          <h2 className="text-[13px] font-semibold text-[var(--thl-text)] leading-tight">
            {dict.spells.matrixTitle}
          </h2>
          <span className="hidden sm:inline text-[11px] text-[var(--thl-text-muted)]">
            {dict.spells.matrixHint}
          </span>
        </div>

        <div
          role="group"
          aria-label={dict.spells.matrixTitle}
          className="inline-flex items-center p-0.5 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] shrink-0"
        >
          <button
            type="button"
            aria-pressed={mode === 'hunt'}
            onClick={() => {
              setMode('hunt');
              setPreviousHuntPreset(null);
              setCreatureNotFoundQuery(null);
            }}
            className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
              mode === 'hunt'
                ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] font-semibold'
                : 'text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
            }`}
          >
            <MapPin className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span>{dict.spells.matrixModeHunt}</span>
          </button>
          <button
            type="button"
            aria-pressed={mode === 'creature'}
            onClick={() => setMode('creature')}
            className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
              mode === 'creature'
                ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] font-semibold'
                : 'text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
            }`}
          >
            <Crosshair className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span>{dict.spells.matrixModeCreature}</span>
          </button>
        </div>
      </div>

      {/* Mode-specific selector bar */}
      {mode === 'creature' ? (
        <div className="flex flex-col gap-2">
          <AnimatePresence initial={false}>
            {previousHuntPreset && (
              <motion.div
                key="back-to-hunt"
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: 'easeOut' }}
              >
                <button
                  type="button"
                  onClick={handleReturnToPreviousHunt}
                  className="inline-flex items-center gap-1.5 min-h-[28px] px-2.5 py-1 rounded-md border border-[var(--thl-accent)]/40 bg-[var(--thl-accent)]/10 text-[11px] font-semibold text-[var(--thl-accent)] hover:bg-[var(--thl-accent)]/20 transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    {formatMsg(dict.spells.matrixBackToHuntBtn, {
                      hunt: previousHuntPreset.displayName,
                    })}
                  </span>
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (
                isSuggestionsOpen &&
                activeSuggestionIdx >= 0 &&
                visibleCreatureSuggestions[activeSuggestionIdx]
              ) {
                const chosen = visibleCreatureSuggestions[activeSuggestionIdx]!;
                setCreatureQuery(chosen);
                void handleLookupCreature(chosen);
                return;
              }
              void handleLookupCreature(creatureQuery);
            }}
            className="flex items-center gap-1.5"
          >
            <div className="relative flex-1 min-w-0" ref={creatureSearchRef}>
              <Search
                className="w-3.5 h-3.5 text-[var(--thl-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                role="combobox"
                aria-expanded={isSuggestionsOpen && trimmedCreatureQuery.length >= 3}
                aria-autocomplete="list"
                aria-controls={`${idPrefix}-creature-listbox`}
                aria-activedescendant={
                  activeSuggestionIdx >= 0
                    ? `${idPrefix}-creature-opt-${activeSuggestionIdx}`
                    : undefined
                }
                value={creatureQuery}
                onFocus={() => {
                  if (creatureQuery.trim().length >= 3) {
                    setIsSuggestionsOpen(true);
                  }
                }}
                onChange={(e) => {
                  const next = e.target.value;
                  setCreatureQuery(next);
                  setActiveSuggestionIdx(-1);
                  setHasSearchedSuggestions(false);
                  if (creatureNotFoundQuery) setCreatureNotFoundQuery(null);
                  if (next.trim().length >= 3) {
                    setIsSuggestionsOpen(true);
                  } else {
                    setIsSuggestionsOpen(false);
                    setCreatureSuggestions([]);
                    setIsLoadingSuggestions(false);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setIsSuggestionsOpen(false);
                    setActiveSuggestionIdx(-1);
                    return;
                  }
                  if (
                    !isSuggestionsOpen ||
                    trimmedCreatureQuery.length < 3 ||
                    visibleCreatureSuggestions.length === 0
                  ) {
                    return;
                  }
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setActiveSuggestionIdx((prev) =>
                      prev + 1 < visibleCreatureSuggestions.length ? prev + 1 : 0,
                    );
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setActiveSuggestionIdx((prev) =>
                      prev - 1 >= 0 ? prev - 1 : visibleCreatureSuggestions.length - 1,
                    );
                  }
                }}
                placeholder={dict.spells.matrixCreatureSearchPlaceholder}
                aria-label={dict.spells.matrixCreatureSearchPlaceholder}
                className="w-full h-8 pl-8 pr-7 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs text-[var(--thl-text)] placeholder:text-[var(--thl-text-muted)] focus:outline-none focus:border-[var(--thl-accent)]"
              />
              {creatureQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setCreatureQuery('');
                    setCreatureNotFoundQuery(null);
                    setCreatureSuggestions([]);
                    setIsSuggestionsOpen(false);
                    setHasSearchedSuggestions(false);
                    setActiveSuggestionIdx(-1);
                  }}
                  aria-label={dict.spells.clearFilterBtn}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] cursor-pointer"
                >
                  <X className="w-3 h-3" aria-hidden="true" />
                </button>
              )}

              {isSuggestionsOpen && trimmedCreatureQuery.length >= 3 && (
                <div
                  id={`${idPrefix}-creature-listbox`}
                  role="listbox"
                  aria-label={dict.spells.matrixModeCreature}
                  className="absolute left-0 right-0 z-30 mt-1 max-h-60 overflow-y-auto rounded-lg border border-[var(--thl-border)] bg-[var(--thl-card)] shadow-xl py-1"
                >
                  {visibleCreatureSuggestions.length > 0 ? (
                    <>
                      {visibleCreatureSuggestions.map((name, idx) => {
                        const isActive = idx === activeSuggestionIdx;
                        const isSelected =
                          selectedCreature &&
                          normalizeCreatureLookupKey(selectedCreature.canonicalName) ===
                            normalizeCreatureLookupKey(name);
                        return (
                          <button
                            key={name}
                            id={`${idPrefix}-creature-opt-${idx}`}
                            type="button"
                            role="option"
                            aria-selected={isActive}
                            onMouseEnter={() => setActiveSuggestionIdx(idx)}
                            onMouseDown={(e) => {
                              // Keep focus from blurring before selection fires
                              e.preventDefault();
                            }}
                            onClick={() => {
                              setCreatureQuery(name);
                              void handleLookupCreature(name);
                            }}
                            className={`w-full text-left px-3 py-1.5 text-xs transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                              isActive
                                ? 'bg-[var(--thl-accent)]/15 text-[var(--thl-text)] font-medium'
                                : isSelected
                                  ? 'text-[var(--thl-accent)] font-medium hover:bg-[var(--thl-bg)]'
                                  : 'text-[var(--thl-text)] hover:bg-[var(--thl-bg)]'
                            }`}
                          >
                            <span className="truncate">{name}</span>
                            {isLoadingSuggestions && idx === 0 && (
                              <Loader2
                                className="w-3 h-3 animate-spin text-[var(--thl-text-muted)] shrink-0"
                                aria-hidden="true"
                              />
                            )}
                          </button>
                        );
                      })}
                    </>
                  ) : isLoadingSuggestions ? (
                    <div className="px-3 py-2.5 text-[11px] text-[var(--thl-text-muted)] flex items-center gap-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                      <span>{dict.spells.matrixCreatureSuggestionsLoading}</span>
                    </div>
                  ) : hasSearchedSuggestions ? (
                    <div className="px-3 py-2.5 text-[11px] text-[var(--thl-text-muted)]">
                      {dict.spells.matrixCreatureNoSuggestions}
                    </div>
                  ) : null}
                </div>
              )}
            </div>
            <button
              type="submit"
              disabled={isSearchingCreature || !creatureQuery.trim()}
              className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-lg bg-[var(--thl-accent)] hover:opacity-95 disabled:opacity-50 text-[var(--thl-on-accent)] text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed transition-opacity"
            >
              {isSearchingCreature ? (
                <>
                  <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                  <span>{dict.spells.matrixCreatureSearching}</span>
                </>
              ) : (
                <span>{dict.spells.matrixCreatureSearchBtn}</span>
              )}
            </button>
          </form>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:pb-0 sm:flex-wrap">
            <span className="text-[11px] text-[var(--thl-text-muted)] shrink-0 mr-0.5">
              {dict.spells.matrixCreatureQuickLabel}:
            </span>
            {quickCreatureSuggestions.map((name) => {
              const isSelected =
                selectedCreature &&
                normalizeCreatureLookupKey(selectedCreature.canonicalName) ===
                  normalizeCreatureLookupKey(name);
              return (
                <button
                  key={name}
                  type="button"
                  aria-pressed={Boolean(isSelected)}
                  onClick={() => {
                    setCreatureQuery(name);
                    void handleLookupCreature(name);
                  }}
                  className={`h-7 px-2.5 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isSelected
                      ? 'bg-[var(--thl-card-high)] border-[var(--thl-accent)] text-[var(--thl-text)] font-semibold'
                      : 'bg-[var(--thl-bg)] hover:bg-[var(--thl-card-high)] border-[var(--thl-border)] text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
                  }`}
                >
                  {name}
                </button>
              );
            })}
          </div>

          {creatureNotFoundQuery && (
            <p className="text-[11px] text-amber-600 dark:text-amber-300">
              {formatMsg(dict.spells.matrixCreatureNotFound, {
                query: creatureNotFoundQuery,
              })}
            </p>
          )}
        </div>
      ) : hasUserHunts ? (
        <div className="flex items-center gap-1.5 min-w-0 flex-wrap sm:flex-nowrap">
          <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-x-auto sm:overflow-visible pb-0.5 sm:pb-0">
            {quickUserPresets.map((preset) => {
              const isActive = selectedPresetId === preset.id;
              const titleHint = `${formatHuntCount(preset.reportCount)} · ${formatMsg(
                dict.spells.matrixSummaryKills,
                { count: formatNumber(preset.totalKills, 0, locale) },
              )}`;
              return (
                <button
                  key={preset.id}
                  type="button"
                  title={titleHint}
                  aria-pressed={isActive}
                  onClick={() => {
                    setEditedManually(false);
                    onSelectDerivedHunt(preset);
                  }}
                  className={`h-8 px-3 rounded-lg border text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer min-w-0 max-w-[165px] truncate shrink-0 ${
                    isActive
                      ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] border-[var(--thl-accent)] font-semibold'
                      : 'bg-[var(--thl-bg)] hover:bg-[var(--thl-card-high)] border-[var(--thl-border)] text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
                  }`}
                >
                  {preset.displayName}
                </button>
              );
            })}
          </div>

          <div className="relative shrink-0" ref={dropdownRef}>
            <button
              type="button"
              aria-expanded={isMoreOpen}
              onClick={() => setIsMoreOpen((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isMoreOpen
                  ? 'bg-[var(--thl-card-high)] border-[var(--thl-accent)] text-[var(--thl-text)]'
                  : 'bg-[var(--thl-bg)] hover:bg-[var(--thl-card-high)] border-[var(--thl-border)] text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
              }`}
            >
              <span>
                {formatMsg(dict.spells.matrixMoreLocationsBtn, {
                  count: derivedPresets.length,
                })}
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${
                  isMoreOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            {isMoreOpen && (
              <div className="absolute right-0 z-30 mt-1.5 w-72 sm:w-80 rounded-xl border border-[var(--thl-border)] bg-[var(--thl-card)] shadow-xl p-2.5 flex flex-col gap-2">
                <div className="relative">
                  <Search
                    className="w-3.5 h-3.5 text-[var(--thl-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={dict.spells.matrixSearchLocationsPlaceholder}
                    aria-label={dict.spells.matrixSearchLocationsPlaceholder}
                    className="w-full h-8 pl-8 pr-7 rounded-md bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs text-[var(--thl-text)] placeholder:text-[var(--thl-text-muted)] focus:outline-none focus:border-[var(--thl-accent)]"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label={dict.spells.clearFilterBtn}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] cursor-pointer"
                    >
                      <X className="w-3 h-3" aria-hidden="true" />
                    </button>
                  )}
                </div>

                <div className="max-h-56 overflow-y-auto flex flex-col gap-1 pr-0.5">
                  {filteredModalPresets.length === 0 ? (
                    <p className="text-[11px] text-[var(--thl-text-muted)] py-3 text-center">
                      {dict.spells.matrixNoLocationsFound}
                    </p>
                  ) : (
                    filteredModalPresets.map((preset) => {
                      const isActive = selectedPresetId === preset.id;
                      const topEl = preset.bestElements[0];
                      const bestStr = topEl
                        ? `${topEl.pct >= 105 ? '↑ ' : ''}${topEl.element} ${topEl.pct}%`
                        : null;
                      const avoidStr = preset.avoidElements[0]
                        ? `↓ ${preset.avoidElements[0].element} ${preset.avoidElements[0].pct}%`
                        : null;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            setEditedManually(false);
                            onSelectDerivedHunt(preset);
                            setIsMoreOpen(false);
                            setSearchQuery('');
                          }}
                          className={`w-full text-left px-2.5 py-2 rounded-lg border transition-colors cursor-pointer flex flex-col gap-0.5 ${
                            isActive
                              ? 'bg-[var(--thl-accent)]/15 border-[var(--thl-accent)] text-[var(--thl-text)]'
                              : 'bg-transparent border-transparent hover:bg-[var(--thl-bg)] hover:border-[var(--thl-border)] text-[var(--thl-text)]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium truncate">
                              {preset.displayName}
                            </span>
                            <span className="text-[11px] font-mono tabular-nums text-[var(--thl-text-muted)] shrink-0">
                              {formatHuntCount(preset.reportCount)}
                            </span>
                          </div>
                          <div className="text-[11px] text-[var(--thl-text-muted)] tabular-nums truncate">
                            {formatMsg(dict.spells.matrixSummaryKills, {
                              count: formatNumber(preset.totalKills, 0, locale),
                            })}
                            {preset.matchedCreatures > 0 && (
                              <>
                                {' · '}
                                {formatMsg(dict.spells.matrixSummaryMit, {
                                  pct: preset.weightedMitigationPct,
                                })}
                              </>
                            )}
                            {bestStr && ` · ${bestStr}`}
                            {avoidStr && ` · ${avoidStr}`}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>

                <div className="border-t border-[var(--thl-border)] pt-2 flex flex-col gap-1.5">
                  <span className="text-[11px] font-medium text-[var(--thl-text-muted)] px-1">
                    {dict.spells.matrixReferencePresetsLabel}
                  </span>
                  <div className="flex flex-wrap gap-1.5 px-0.5">
                    {referencePresets.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setEditedManually(false);
                          onSelectStaticPreset(preset);
                          setIsMoreOpen(false);
                        }}
                        className={`px-2 py-1 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          selectedPresetId === preset.id
                            ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] border-[var(--thl-accent)]'
                            : 'bg-[var(--thl-bg)] hover:bg-[var(--thl-card-high)] border-[var(--thl-border)] text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
                        }`}
                      >
                        {preset.name}
                      </button>
                    ))}
                    <button
                      type="button"
                      aria-pressed={isPresetNeutral}
                      onClick={() => {
                        setEditedManually(false);
                        onSelectNeutral();
                        setIsMoreOpen(false);
                      }}
                      className={`px-2 py-1 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        isPresetNeutral
                          ? 'bg-[var(--thl-card-high)] border-[var(--thl-accent)] text-[var(--thl-text)]'
                          : 'bg-[var(--thl-bg)] hover:bg-[var(--thl-card-high)] border-[var(--thl-border)] text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
                      }`}
                    >
                      {dict.spells.matrixNeutralBtn}
                    </button>
                    <button
                      type="button"
                      aria-pressed={isPresetExample}
                      onClick={() => {
                        setEditedManually(false);
                        onSelectExample();
                        setIsMoreOpen(false);
                      }}
                      className={`px-2 py-1 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        isPresetExample
                          ? 'bg-[var(--thl-card-high)] border-[var(--thl-accent)] text-[var(--thl-accent)]'
                          : 'bg-[var(--thl-bg)] hover:bg-[var(--thl-card-high)] border-[var(--thl-border)] text-[var(--thl-accent)]'
                      }`}
                    >
                      {dict.spells.matrixExampleBtn}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-1.5">
          {referencePresets.map((preset) => (
            <button
              key={preset.id}
              type="button"
              aria-pressed={selectedPresetId === preset.id}
              onClick={() => {
                setEditedManually(false);
                onSelectStaticPreset(preset);
              }}
              className={`h-8 px-2.5 rounded-lg border text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedPresetId === preset.id
                  ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] border-[var(--thl-accent)] font-semibold'
                  : 'bg-[var(--thl-bg)] hover:bg-[var(--thl-card-high)] border-[var(--thl-border)] text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
              }`}
            >
              {preset.name}
            </button>
          ))}
          <button
            type="button"
            aria-pressed={isPresetNeutral}
            onClick={() => {
              setEditedManually(false);
              onSelectNeutral();
            }}
            className="h-8 px-2.5 rounded-lg bg-[var(--thl-bg)] hover:bg-[var(--thl-card-high)] border border-[var(--thl-border)] text-[11px] font-medium text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {dict.spells.matrixNeutralBtn}
          </button>
          <button
            type="button"
            aria-pressed={isPresetExample}
            onClick={() => {
              setEditedManually(false);
              onSelectExample();
            }}
            className="h-8 px-2.5 rounded-lg bg-[var(--thl-bg)] hover:bg-[var(--thl-card-high)] border border-[var(--thl-border)] text-[11px] font-medium text-[var(--thl-accent)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {dict.spells.matrixExampleBtn}
          </button>
        </div>
      )}

      {/* 4×2 Elemental Cards — compact Tibia-style icon + percentage */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {BESTIARY_ELEMENT_ORDER.map(({ key, label, Icon, iconColor }) => {
          const val = elementSensitivities[key] ?? 100;
          const status = getElementStatus(val);

          return (
            <div
              key={key}
              title={`${label}: ${val}%`}
              className={`bg-[var(--thl-bg)] border border-[var(--thl-border)] rounded-lg overflow-hidden flex items-stretch ${
                compactMobile ? 'h-9' : 'h-10'
              }`}
            >
              <label
                htmlFor={`${idPrefix}-elem-${key}`}
                className="w-10 shrink-0 flex items-center justify-center bg-[var(--thl-bg)] border-r border-[var(--thl-border)]/70 cursor-pointer"
              >
                <Icon className={`w-4 h-4 shrink-0 ${iconColor}`} aria-hidden="true" />
                <span className="sr-only">{label}</span>
              </label>

              <div
                className={`flex-1 min-w-0 flex items-center justify-end gap-0.5 px-3 transition-colors focus-within:ring-1 focus-within:ring-inset focus-within:ring-[var(--thl-accent)]/60 ${status.surfaceClass}`}
              >
                <NumericInput
                  id={`${idPrefix}-elem-${key}`}
                  min={0}
                  max={300}
                  integerOnly
                  fallbackValue={0}
                  value={val}
                  onValueChange={(nextVal) => {
                    setEditedManually(true);
                    onChangeElement(key, nextVal);
                  }}
                  className={`w-10 text-right bg-transparent border-0 p-0 font-mono tabular-nums text-xs sm:text-sm font-bold focus:outline-none ${status.inputColor}`}
                />
                <span
                  aria-hidden="true"
                  className={`text-xs sm:text-sm font-mono font-bold select-none ${status.inputColor}`}
                >
                  %
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Zero-pill summary line below matrix */}
      {mode === 'creature' ? (
        <div className="text-[11px] text-[var(--thl-text-muted)] leading-relaxed flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-nums">
          {selectedCreature && activeCreatureSummary ? (
            <>
              <span className="font-semibold text-[var(--thl-text)]">
                {selectedCreature.canonicalName}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {formatMsg(dict.spells.matrixCreatureSummaryHp, {
                  hp: formatNumber(selectedCreature.hp, 0, locale),
                })}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {formatMsg(dict.spells.matrixSummaryMit, {
                  pct: selectedCreature.mitigationPct,
                })}
              </span>
              {activeCreatureSummary.best.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span
                    className={
                      activeCreatureSummary.hasTrueWeak
                        ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                        : 'text-[var(--thl-text)]'
                    }
                  >
                    {formatMsg(
                      activeCreatureSummary.hasTrueWeak
                        ? dict.spells.matrixSummaryBest
                        : dict.spells.matrixSummaryBestFallback,
                      {
                        items: formatElementList(activeCreatureSummary.best),
                      },
                    )}
                  </span>
                </>
              )}
              {activeCreatureSummary.avoid.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-600 dark:text-amber-300 font-medium">
                    {formatMsg(dict.spells.matrixSummaryAvoid, {
                      items: formatElementList(activeCreatureSummary.avoid),
                    })}
                  </span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>
                {editedManually ? dict.spells.matrixSummaryManual : dict.spells.matrixCreatureHint}
              </span>
            </>
          ) : (
            <span>
              {editedManually
                ? dict.spells.matrixSummaryManual
                : dict.spells.matrixCreatureEmptyHint}
            </span>
          )}
        </div>
      ) : (
        <>
          {(activeDerivedPreset || isHydratingBestiary || editedManually || !hasUserHunts) && (
            <div className="text-[11px] text-[var(--thl-text-muted)] leading-relaxed flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-nums">
              {activeDerivedPreset ? (
                <>
                  <span className="font-semibold text-[var(--thl-text)]">
                    {activeDerivedPreset.displayName}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{formatHuntCount(activeDerivedPreset.reportCount)}</span>
                  {activeDerivedPreset.characterCount > 1 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        {formatMsg(dict.spells.matrixSummaryCharsPlural, {
                          count: activeDerivedPreset.characterCount,
                        })}
                      </span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>
                    {formatMsg(dict.spells.matrixSummaryKills, {
                      count: formatNumber(activeDerivedPreset.totalKills, 0, locale),
                    })}
                  </span>
                  {activeDerivedPreset.matchedCreatures > 0 ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        {formatMsg(dict.spells.matrixSummaryMit, {
                          pct: activeDerivedPreset.weightedMitigationPct,
                        })}
                      </span>
                      {activeDerivedPreset.bestElements.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              activeHasTrueWeakness
                                ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                                : 'text-[var(--thl-text)]'
                            }
                          >
                            {formatMsg(
                              activeHasTrueWeakness
                                ? dict.spells.matrixSummaryBest
                                : dict.spells.matrixSummaryBestFallback,
                              {
                                items: formatElementList(activeDerivedPreset.bestElements.slice(0, 2)),
                              },
                            )}
                          </span>
                        </>
                      )}
                      {activeDerivedPreset.avoidElements.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-600 dark:text-amber-300 font-medium">
                            {formatMsg(dict.spells.matrixSummaryAvoid, {
                              items: formatElementList(activeDerivedPreset.avoidElements.slice(0, 2)),
                            })}
                          </span>
                        </>
                      )}
                      {activeDerivedPreset.matchedCreatures < activeDerivedPreset.totalCreatures && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            {formatMsg(dict.spells.matrixSummaryCoverage, {
                              matched: activeDerivedPreset.matchedCreatures,
                              total: activeDerivedPreset.totalCreatures,
                            })}
                          </span>
                        </>
                      )}
                    </>
                  ) : (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{dict.spells.matrixSummaryNoMatch}</span>
                    </>
                  )}
                </>
              ) : editedManually ? (
                <span>{dict.spells.matrixSummaryManual}</span>
              ) : !hasUserHunts ? (
                <span>{dict.spells.matrixUserHuntsHint}</span>
              ) : null}

              {isHydratingBestiary && (
                <>
                  {(activeDerivedPreset || editedManually || !hasUserHunts) && (
                    <span aria-hidden="true">·</span>
                  )}
                  <span>{dict.spells.matrixBestiaryLoading}</span>
                </>
              )}
            </div>
          )}

          {/* Hunt analysis explanation card — fills the remaining container space */}
          {activeDerivedPreset && (
            <div className="rounded-lg bg-[var(--thl-bg)]/70 border border-[var(--thl-border)] px-3 py-2.5 flex flex-col gap-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Calculator
                    className="w-3.5 h-3.5 text-[var(--thl-accent)] shrink-0"
                    aria-hidden="true"
                  />
                  <span className="text-[12px] font-semibold text-[var(--thl-text)] leading-tight">
                    {dict.spells.matrixAnalysisTitle}
                  </span>
                </div>
                {activeDerivedPreset.matchedCreatures > 0 && onApplyBestHuntRotation && (
                  <button
                    type="button"
                    onClick={() => onApplyBestHuntRotation(activeDerivedPreset)}
                    title={dict.spells.matrixApplyRotationHint}
                    className={`inline-flex items-center gap-1.5 min-h-[30px] px-2.5 py-1 rounded-md border text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      appliedRotationHuntId === activeDerivedPreset.id
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                        : 'bg-[var(--thl-accent)] border-[var(--thl-accent)] text-[var(--thl-on-accent)] hover:opacity-90'
                    }`}
                  >
                    {appliedRotationHuntId === activeDerivedPreset.id ? (
                      <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span>
                      {appliedRotationHuntId === activeDerivedPreset.id
                        ? dict.spells.matrixApplyRotationDone
                        : dict.spells.matrixApplyRotationBtn}
                    </span>
                  </button>
                )}
              </div>

              <AnimatePresence initial={false}>
                {appliedReceipt && appliedReceipt.huntId === activeDerivedPreset.id && (() => {
                  const dpsDelta = appliedReceipt.dpsAfter - appliedReceipt.dpsBefore;
                  const dpsDeltaPct =
                    appliedReceipt.dpsBefore > 0
                      ? (dpsDelta / appliedReceipt.dpsBefore) * 100
                      : 0;
                  const gpDelta = appliedReceipt.gpAfter - appliedReceipt.gpBefore;
                  const maxDps = Math.max(
                    1,
                    appliedReceipt.dpsBefore,
                    appliedReceipt.dpsAfter,
                  );
                  const beforeBarPct = Math.max(4, Math.round((appliedReceipt.dpsBefore / maxDps) * 100));
                  const afterBarPct = Math.max(4, Math.round((appliedReceipt.dpsAfter / maxDps) * 100));
                  const weaponSwitched =
                    appliedReceipt.weaponElementTo &&
                    (appliedReceipt.weaponElementFrom !== appliedReceipt.weaponElementTo ||
                      appliedReceipt.weaponModeChanged);

                  return (
                    <motion.div
                      key={`receipt-${appliedReceipt.appliedAtMs}`}
                      initial={{ opacity: 0, y: -8, scale: 0.99 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -6, scale: 0.99 }}
                      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                      className="rounded-lg border border-emerald-500/35 bg-emerald-500/[0.06] px-3 py-2.5 flex flex-col gap-2"
                      role="status"
                      aria-live="polite"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Check
                            className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0"
                            aria-hidden="true"
                          />
                          <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                            {dict.spells.matrixReceiptTitle}
                          </span>
                          <span className="text-[10px] font-mono tabular-nums text-[var(--thl-text-muted)]">
                            · {appliedReceipt.isAlreadyOptimal
                              ? dict.spells.matrixReceiptAlreadyOptimal
                              : dpsDelta > 0
                                ? `+${formatNumber(dpsDelta, 0, locale)} (${dpsDeltaPct >= 0 ? '+' : ''}${dpsDeltaPct.toFixed(1)}%)`
                                : `${formatNumber(dpsDelta, 0, locale)} (${dpsDeltaPct.toFixed(1)}%)`}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {onFocusSimulator && (
                            <button
                              type="button"
                              onClick={onFocusSimulator}
                              className="inline-flex items-center gap-1 h-6 px-2 rounded border border-[var(--thl-border)] bg-[var(--thl-card)] text-[10px] font-semibold text-[var(--thl-text)] hover:border-[var(--thl-accent)] hover:text-[var(--thl-accent)] transition-colors cursor-pointer whitespace-nowrap"
                            >
                              <span>{dict.spells.matrixReceiptFocusSimBtn}</span>
                              <ArrowRight className="w-3 h-3 shrink-0" aria-hidden="true" />
                            </button>
                          )}
                          {onUndoBestHuntRotation && (
                            <button
                              type="button"
                              onClick={onUndoBestHuntRotation}
                              className="inline-flex items-center gap-1 h-6 px-2 rounded border border-[var(--thl-border)] bg-[var(--thl-card)] text-[10px] font-medium text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] transition-colors cursor-pointer whitespace-nowrap"
                            >
                              <Undo2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                              <span>{dict.spells.matrixReceiptUndoBtn}</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] tabular-nums">
                        <div className="rounded-md bg-[var(--thl-card)]/80 border border-[var(--thl-border)]/70 px-2.5 py-1.5 flex flex-col gap-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] uppercase tracking-wider text-[var(--thl-text-muted)] font-medium">
                              {dict.spells.matrixReceiptDpsLabel}
                            </span>
                            <span className="font-mono font-semibold text-[var(--thl-text)]">
                              {formatNumber(appliedReceipt.dpsBefore, 0, locale)} → {formatNumber(appliedReceipt.dpsAfter, 0, locale)}
                            </span>
                          </div>
                          <div className="flex flex-col gap-1">
                            <div className="h-1.5 rounded-full bg-[var(--thl-bg)] overflow-hidden">
                              <motion.div
                                initial={{ width: 0 }}
                                animate={{ width: `${beforeBarPct}%` }}
                                transition={{ duration: 0.35, ease: 'easeOut' }}
                                className="h-full rounded-full bg-[var(--thl-text-muted)]/45"
                              />
                            </div>
                            <div className="h-1.5 rounded-full bg-[var(--thl-bg)] overflow-hidden">
                              <motion.div
                                initial={{ width: 0 }}
                                animate={{ width: `${afterBarPct}%` }}
                                transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1], delay: 0.05 }}
                                className={`h-full rounded-full ${
                                  dpsDelta > 0
                                    ? 'bg-emerald-500'
                                    : dpsDelta < 0
                                      ? 'bg-amber-500'
                                      : 'bg-[var(--thl-accent)]'
                                }`}
                              />
                            </div>
                          </div>
                        </div>

                        <div className="rounded-md bg-[var(--thl-card)]/80 border border-[var(--thl-border)]/70 px-2.5 py-1.5 flex flex-col justify-between gap-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] uppercase tracking-wider text-[var(--thl-text-muted)] font-medium">
                              {dict.spells.matrixReceiptCostLabel}
                            </span>
                            <span className="font-mono font-medium text-[var(--thl-text)]">
                              {formatGpCompact(appliedReceipt.gpBefore, locale)} → {formatGpCompact(appliedReceipt.gpAfter, locale)}
                              {gpDelta !== 0 && (
                                <span
                                  className={`ml-1 text-[10px] ${
                                    gpDelta < 0
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : 'text-amber-600 dark:text-amber-300'
                                  }`}
                                >
                                  ({gpDelta > 0 ? '+' : ''}{formatGpCompact(gpDelta, locale)})
                                </span>
                              )}
                            </span>
                          </div>
                          {weaponSwitched && (
                            <div className="flex items-center justify-between gap-2 text-[10px]">
                              <span className="uppercase tracking-wider text-[var(--thl-text-muted)] font-medium">
                                {dict.spells.matrixReceiptWeaponLabel}
                              </span>
                              <span className="font-mono font-semibold text-[var(--thl-accent)]">
                                {appliedReceipt.weaponElementFrom ?? '—'} → {appliedReceipt.weaponElementTo}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>

                      {appliedReceipt.orderNames.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                          <span className="uppercase tracking-wider text-[var(--thl-text-muted)] font-medium mr-0.5">
                            {dict.spells.matrixReceiptOrderLabel}:
                          </span>
                          {appliedReceipt.orderNames.slice(0, 6).map((name, idx) => (
                            <span key={`${name}-${idx}`} className="inline-flex items-center gap-1">
                              {idx > 0 && (
                                <span aria-hidden="true" className="text-[var(--thl-text-muted)]">
                                  →
                                </span>
                              )}
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-[var(--thl-border)] bg-[var(--thl-card)] font-medium text-[var(--thl-text)]">
                                <span className="font-mono text-[9px] text-[var(--thl-accent)]">
                                  {idx + 1}
                                </span>
                                <span>{name}</span>
                              </span>
                            </span>
                          ))}
                        </div>
                      )}
                    </motion.div>
                  );
                })()}
              </AnimatePresence>

              <p className="text-[11px] text-[var(--thl-text-muted)] leading-relaxed">
                {dict.spells.matrixAnalysisBody}
              </p>

              <div className="rounded-md bg-[var(--thl-card)] border border-[var(--thl-border)]/70 px-2.5 py-2 font-mono text-[10px] sm:text-[11px] text-[var(--thl-text)] flex flex-col gap-1 overflow-x-auto tabular-nums">
                <span className="text-[10px] uppercase tracking-wider font-sans font-semibold text-[var(--thl-text-muted)]">
                  {dict.spells.matrixAnalysisFormulaLabel}
                </span>
                <code className="whitespace-nowrap">{dict.spells.matrixAnalysisFormula}</code>
                <code className="whitespace-nowrap text-[var(--thl-text-muted)]">
                  {dict.spells.matrixAnalysisFormulaMit}
                </code>
              </div>

              {activeDerivedPreset.matchedCreatures === 0 ? (
                <p className="text-[11px] text-[var(--thl-text-muted)]">
                  {dict.spells.matrixAnalysisNoMatch}
                </p>
              ) : (
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-[var(--thl-text-muted)] px-1">
                    <span>{dict.spells.matrixModeCreature}</span>
                    <span>{dict.spells.matrixAnalysisWeightCol}</span>
                  </div>
                  <div className="flex flex-col gap-1">
                    {breakdownRows.visible.map((row) => {
                      const pctLabel =
                        row.weightPct >= 10
                          ? `${row.weightPct.toFixed(0)}%`
                          : `${row.weightPct.toFixed(1)}%`;
                      const barW = row.matched
                        ? Math.max(2, Math.min(100, row.weightPct))
                        : 0;
                      const detail = row.matched && row.hp != null
                        ? `${formatNumber(row.count, 0, locale)} × ${formatNumber(row.hp, 0, locale)} HP`
                        : formatMsg(dict.spells.matrixSummaryKills, {
                            count: formatNumber(row.count, 0, locale),
                          });

                      return (
                        <button
                          key={normalizeCreatureLookupKey(row.name)}
                          type="button"
                          disabled={!row.matched}
                          onClick={() => {
                            if (!row.matched) return;
                            setCreatureQuery(row.name);
                            void handleLookupCreature(row.name, activeDerivedPreset);
                          }}
                          className={`group relative w-full text-left rounded-md border px-2.5 py-1.5 overflow-hidden transition-colors flex items-center justify-between gap-2 ${
                            row.matched
                              ? 'border-[var(--thl-border)]/70 bg-[var(--thl-card)]/60 hover:border-[var(--thl-accent)]/60 cursor-pointer'
                              : 'border-dashed border-[var(--thl-border)]/60 bg-transparent opacity-60 cursor-default'
                          }`}
                        >
                          {row.matched && (
                            <span
                              aria-hidden="true"
                              className="absolute inset-y-0 left-0 bg-[var(--thl-accent)]/12 transition-[width] duration-200"
                              style={{ width: `${barW}%` }}
                            />
                          )}
                          <div className="relative z-10 flex items-baseline gap-2 min-w-0">
                            <span className="text-[11px] font-medium text-[var(--thl-text)] truncate group-hover:text-[var(--thl-accent)] transition-colors">
                              {row.name}
                            </span>
                            <span className="text-[10px] font-mono tabular-nums text-[var(--thl-text-muted)] shrink-0">
                              {detail}
                            </span>
                          </div>
                          <span className="relative z-10 text-[11px] font-mono font-semibold tabular-nums text-[var(--thl-text)] shrink-0">
                            {row.matched ? pctLabel : '—'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {breakdownRows.extraCount > 0 && (
                    <span className="text-[10px] text-[var(--thl-text-muted)] px-1 tabular-nums">
                      {formatMsg(dict.spells.matrixAnalysisOthers, {
                        count: breakdownRows.extraCount,
                        pct: breakdownRows.extraWeightPct.toFixed(1),
                      })}
                    </span>
                  )}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
