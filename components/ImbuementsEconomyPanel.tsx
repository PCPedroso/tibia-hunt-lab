'use client';

import { useCallback, useMemo, useState, useSyncExternalStore } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Coins,
  Compass,
  Copy,
  RotateCcw,
  ShoppingBag,
  SlidersHorizontal,
  TrendingDown,
} from 'lucide-react';
import {
  DEFAULT_SHRINE_FEE_BY_TIER,
  GOLD_TOKEN_IMBUEMENTS,
  GOLD_TOKEN_QTY_BY_TIER,
  IMBUEMENT_STORAGE_KEY,
  type BundleTierChoice,
  type GoldTokenImbuementId,
  type ImbuementEconomyState,
  type ImbuementTier,
  evaluateImbuementKit,
  getDefaultImbuementState,
  parseStoredImbuementState,
} from '@/lib/imbuements-economy';
import { getImbuementsCopy } from '@/lib/imbuements-i18n';
import { formatNumber } from '@/lib/potions';
import { useI18n } from '@/lib/i18n/context';
import { useUserSettings } from '@/hooks/useUserSettings';
import { formatGoldByPreference } from '@/lib/userSettings';
import {
  ImportReportTour,
  type ImportTourStep,
} from '@/components/ImportReportTour';

const IMBUEMENT_STORAGE_EVENT = 'thl-imbuements-economy-change';

function subscribeImbuementStorage(onStoreChange: () => void) {
  window.addEventListener('storage', onStoreChange);
  window.addEventListener(IMBUEMENT_STORAGE_EVENT, onStoreChange);
  return () => {
    window.removeEventListener('storage', onStoreChange);
    window.removeEventListener(IMBUEMENT_STORAGE_EVENT, onStoreChange);
  };
}

function getImbuementStorageSnapshot(): string | null {
  try {
    return window.localStorage.getItem(IMBUEMENT_STORAGE_KEY);
  } catch {
    return null;
  }
}

function getImbuementServerSnapshot(): string | null {
  return null;
}

function writeImbuementStorage(next: ImbuementEconomyState) {
  try {
    window.localStorage.setItem(IMBUEMENT_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event(IMBUEMENT_STORAGE_EVENT));
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

function parseIntInput(value: string): number {
  const digits = value.replace(/[^\d]/g, '');
  if (!digits) return 0;
  const parsed = Number.parseInt(digits, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

export function ImbuementsEconomyPanel() {
  const { locale } = useI18n();
  const { settings: userSettings } = useUserSettings();
  const copy = useMemo(() => getImbuementsCopy(locale), [locale]);

  const rawStored = useSyncExternalStore(
    subscribeImbuementStorage,
    getImbuementStorageSnapshot,
    getImbuementServerSnapshot,
  );

  const state = useMemo<ImbuementEconomyState>(() => {
    if (!rawStored) return getDefaultImbuementState();
    try {
      return parseStoredImbuementState(JSON.parse(rawStored) as unknown);
    } catch {
      return getDefaultImbuementState();
    }
  }, [rawStored]);

  const updateState = useCallback(
    (updater: (prev: ImbuementEconomyState) => ImbuementEconomyState) => {
      const currentRaw = getImbuementStorageSnapshot();
      let current = getDefaultImbuementState();
      if (currentRaw) {
        try {
          current = parseStoredImbuementState(JSON.parse(currentRaw) as unknown);
        } catch {
          current = getDefaultImbuementState();
        }
      }
      writeImbuementStorage(updater(current));
    },
    [],
  );

  const setState = updateState;
  const [activeImbuementId, setActiveImbuementId] =
    useState<GoldTokenImbuementId>('void');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showOwnedColOverride, setShowOwnedColOverride] = useState<boolean | null>(
    null,
  );
  const [copied, setCopied] = useState(false);
  const [copiedItemKey, setCopiedItemKey] = useState<string | null>(null);
  const [tourOpen, setTourOpen] = useState(false);

  const tourSteps = useMemo<ImportTourStep[]>(
    () => [
      {
        targetId: 'imb-tour-controls',
        title: copy.tourControlsTitle,
        body: copy.tourControlsBody,
      },
      {
        targetId: 'imb-tour-advanced',
        title: copy.tourAdvancedTitle,
        body: copy.tourAdvancedBody,
        actionLabel: showAdvanced
          ? copy.tourAdvancedCloseAction
          : copy.tourAdvancedOpenAction,
        onAction: () => setShowAdvanced((v) => !v),
      },
      {
        targetId: 'imb-tour-kpis',
        title: copy.tourKpisTitle,
        body: copy.tourKpisBody,
      },
      {
        targetId: 'imb-tour-selector',
        title: copy.tourSelectorTitle,
        body: copy.tourSelectorBody,
      },
      {
        targetId: 'imb-tour-routes',
        title: copy.tourRoutesTitle,
        body: copy.tourRoutesBody,
      },
      {
        targetId: 'imb-tour-prices',
        title: copy.tourPricesTitle,
        body: copy.tourPricesBody,
      },
      {
        targetId: 'imb-tour-footer',
        title: copy.tourFooterTitle,
        body: copy.tourFooterBody,
      },
      {
        targetId: 'imb-tour-shopping',
        title: copy.tourShoppingTitle,
        body: copy.tourShoppingBody,
      },
    ],
    [copy, showAdvanced],
  );

  const kit = useMemo(() => evaluateImbuementKit(state), [state]);

  const formatGold = (gp: number) =>
    formatGoldByPreference(gp, userSettings.goldFormat, locale);

  const formatExact = (gp: number) => `${formatNumber(gp, 0, locale)} gp`;

  const formatRouteLabel = (
    bundleTier: BundleTierChoice,
    targetTier: ImbuementTier,
  ) => {
    const tokens = GOLD_TOKEN_QTY_BY_TIER[bundleTier];
    if (bundleTier === 0) return copy.routeAllMarket;
    if (bundleTier === targetTier) return copy.routeAllToken(tokens);
    return copy.routeHybrid(tokens, copy.tierNames[bundleTier as ImbuementTier]);
  };

  const hasAnyOwnedStock = useMemo(
    () => Object.values(state.ownedQty).some((qty) => qty > 0),
    [state.ownedQty],
  );
  const showOwnedCol = showOwnedColOverride ?? hasAnyOwnedStock;
  const setShowOwnedCol = (next: boolean) => setShowOwnedColOverride(next);

  const handleResetDefaults = () => {
    setState(() => getDefaultImbuementState());
  };

  const handleToggleInKit = (id: GoldTokenImbuementId, checked: boolean) => {
    setState((prev) => ({
      ...prev,
      kitQty: {
        ...prev.kitQty,
        [id]: checked ? 1 : 0,
      },
    }));
  };

  const handleUpdateItemPrice = (itemId: string, raw: string) => {
    const val = parseIntInput(raw);
    setState((prev) => ({
      ...prev,
      itemPrices: { ...prev.itemPrices, [itemId]: val },
    }));
  };

  const handleUpdateOwnedQty = (itemId: string, raw: string) => {
    const val = Math.min(9999, parseIntInput(raw));
    setState((prev) => ({
      ...prev,
      ownedQty: { ...prev.ownedQty, [itemId]: val },
    }));
  };

  const handleUpdateShrineFee = (tier: ImbuementTier, raw: string) => {
    const val = parseIntInput(raw);
    setState((prev) => ({
      ...prev,
      shrineFees: { ...prev.shrineFees, [tier]: val },
    }));
  };

  const handleUpdateScrollPrice = (id: GoldTokenImbuementId, raw: string) => {
    const val = parseIntInput(raw);
    setState((prev) => ({
      ...prev,
      scrollPrices: { ...prev.scrollPrices, [id]: val },
    }));
  };

  const handleCopyItemName = async (key: string, name: string) => {
    try {
      await navigator.clipboard.writeText(name);
      setCopiedItemKey(key);
      window.setTimeout(() => {
        setCopiedItemKey((current) => (current === key ? null : current));
      }, 1500);
    } catch {
      // Clipboard API unavailable in restricted iframe contexts.
    }
  };

  const handleCopyShoppingList = async () => {
    const lines: string[] = [
      `Imbuements (${copy.tierNames[state.selectedTier]}) — Gold Token: ${formatExact(state.goldTokenPrice)}`,
      '',
      `1) ${copy.yanaSectionTitle}:`,
    ];
    if (kit.tokenShoppingList.length === 0) {
      lines.push(`- ${copy.yanaEmpty}`);
    } else {
      for (const row of kit.tokenShoppingList) {
        lines.push(
          `- ${row.count}x ${row.name} (${copy.tierNames[row.bundleTier as ImbuementTier]}): ${row.totalTokens} GT (${formatExact(row.totalCostGp)})`,
        );
      }
      lines.push(
        `Total Yana: ${kit.totalTokensNeeded} GT (${formatExact(kit.totalTokensCostGp)})`,
      );
    }

    lines.push('', `2) ${copy.marketSectionTitle}:`);
    if (kit.marketShoppingList.length === 0) {
      lines.push(`- ${copy.marketEmpty}`);
    } else {
      for (const item of kit.marketShoppingList) {
        const qtyToBuy =
          item.ownedUsed > 0
            ? `${item.missingQty}x (${copy.ownedUsedHint(item.ownedUsed)})`
            : `${item.qty}x`;
        lines.push(
          `- ${qtyToBuy} ${item.name} @ ${formatExact(item.unitPrice)} = ${formatExact(item.cashOutTotal)}`,
        );
      }
    }

    lines.push(
      '',
      `${copy.shrineLabel}: ${formatExact(kit.totalShrineFees)}`,
      `Total: ${formatExact(kit.totalOptimalWithShrine)} (${formatExact(Math.round(kit.totalOptimalCostPerHour))}/h)`,
    );

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API unavailable in restricted iframe contexts.
    }
  };

  const totalMarketLines = kit.marketShoppingList.length;

  return (
    <section
      role="tabpanel"
      aria-label="Imbuements (Gold vs GT)"
      className="flex flex-col gap-4 md:gap-6"
    >
      {/* Controls Bar */}
      <div className="p-4 md:p-6 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] flex flex-col gap-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
          {/* Primary Gold Token Input + Tier Selector */}
          <div
            data-tour-id="imb-tour-controls"
            className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-4 items-end"
          >
            {/* Primary Gold Token Input */}
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-[var(--thl-text-muted)]">
                {copy.goldTokenPriceLabel}
              </span>
              <input
                type="number"
                min={0}
                step={100}
                inputMode="numeric"
                value={state.goldTokenPrice}
                onChange={(e) =>
                  setState((prev) => ({
                    ...prev,
                    goldTokenPrice: parseIntInput(e.target.value),
                  }))
                }
                className="min-h-[44px] w-full rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-accent)] font-mono text-base font-semibold tabular-nums text-[var(--thl-accent)] px-3 focus:outline-none focus:ring-1 focus:ring-[var(--thl-accent)]"
              />
              <span className="text-[11px] text-[var(--thl-text-muted)]">
                {copy.goldTokenHint}
              </span>
            </label>

            {/* Tier Segmented Control */}
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-[var(--thl-text-muted)]">
                {copy.tierLabel}
              </span>
              <div
                role="group"
                aria-label={copy.tierLabel}
                className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)]"
              >
                {([1, 2, 3] as ImbuementTier[]).map((tier) => {
                  const active = state.selectedTier === tier;
                  return (
                    <button
                      key={tier}
                      type="button"
                      onClick={() =>
                        setState((prev) => ({ ...prev, selectedTier: tier }))
                      }
                      className={`min-h-[38px] px-1.5 rounded-md text-xs font-medium transition-colors duration-100 cursor-pointer whitespace-nowrap truncate ${
                        active
                          ? 'bg-[var(--thl-accent)] text-[var(--thl-on-accent)] font-semibold'
                          : 'text-[var(--thl-text-muted)] hover:text-[var(--thl-text)]'
                      }`}
                    >
                      {copy.tierNames[tier]} · {GOLD_TOKEN_QTY_BY_TIER[tier]} GT
                    </button>
                  );
                })}
              </div>
              <span className="text-[11px] text-[var(--thl-text-muted)] tabular-nums">
                {copy.shrineLabel}: {formatExact(state.shrineFees[state.selectedTier])}
              </span>
            </div>
          </div>

          {/* Utility Buttons */}
          <div className="lg:col-span-4 flex flex-wrap items-center lg:justify-end gap-1.5 lg:pb-[22px]">
            <button
              type="button"
              data-tour-id="imb-tour-advanced"
              onClick={() => setShowAdvanced((v) => !v)}
              aria-expanded={showAdvanced}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-3.5 py-2 rounded-lg bg-[var(--thl-card-high)] border border-[var(--thl-border)] text-xs font-medium text-[var(--thl-text)] hover:border-[var(--thl-accent)] transition-colors cursor-pointer whitespace-nowrap"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{copy.advancedToggle}</span>
              {showAdvanced ? (
                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={handleResetDefaults}
              title={copy.resetDefaults}
              aria-label={copy.resetDefaults}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-2.5 py-2 rounded-lg text-xs font-medium text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{copy.resetDefaults}</span>
            </button>

            <button
              type="button"
              onClick={() => setTourOpen(true)}
              title={copy.guideBtnAria}
              aria-label={copy.guideBtnAria}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-2.5 py-2 rounded-lg text-xs font-medium text-[var(--thl-text-muted)] hover:text-[var(--thl-accent)] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Compass className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{copy.guideBtn}</span>
            </button>
          </div>
        </div>

        {/* Collapsible Advanced Options */}
        {showAdvanced && (
          <div className="pt-4 border-t border-[var(--thl-border)] grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 flex flex-col gap-3">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={state.includeMarketFee}
                  onChange={(e) =>
                    setState((prev) => ({
                      ...prev,
                      includeMarketFee: e.target.checked,
                    }))
                  }
                  className="mt-0.5 h-4 w-4 accent-[var(--thl-accent)] cursor-pointer"
                />
                <span className="flex flex-col">
                  <span className="text-sm font-medium text-[var(--thl-text)]">
                    {copy.includeMarketFee}
                  </span>
                  <span className="text-xs text-[var(--thl-text-muted)]">
                    {copy.includeMarketFeeHint}
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showOwnedCol}
                  onChange={(e) => setShowOwnedCol(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[var(--thl-accent)] cursor-pointer"
                />
                <span className="flex flex-col">
                  <span className="text-sm font-medium text-[var(--thl-text)]">
                    {copy.showOwnedStock}
                  </span>
                  <span className="text-xs text-[var(--thl-text-muted)]">
                    {copy.showOwnedStockHint}
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={state.compareScrolls}
                  onChange={(e) =>
                    setState((prev) => ({
                      ...prev,
                      compareScrolls: e.target.checked,
                    }))
                  }
                  className="mt-0.5 h-4 w-4 accent-[var(--thl-accent)] cursor-pointer"
                />
                <span className="flex flex-col">
                  <span className="text-sm font-medium text-[var(--thl-text)]">
                    {copy.compareScrolls}
                  </span>
                  <span className="text-xs text-[var(--thl-text-muted)]">
                    {copy.compareScrollsHint}
                  </span>
                </span>
              </label>
            </div>

            <div className="lg:col-span-5 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--thl-text-muted)]">
                  {copy.shrineFeesLabel}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setState((prev) => ({
                      ...prev,
                      shrineFees: { ...DEFAULT_SHRINE_FEE_BY_TIER },
                    }))
                  }
                  className="text-[11px] text-[var(--thl-accent)] hover:underline cursor-pointer"
                >
                  7.5k / 60k / 250k
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {([1, 2, 3] as ImbuementTier[]).map((tier) => (
                  <label key={tier} className="flex flex-col gap-1">
                    <span className="text-[11px] text-[var(--thl-text-muted)]">
                      {copy.tierNames[tier]}
                    </span>
                    <input
                      type="number"
                      min={0}
                      step={500}
                      inputMode="numeric"
                      value={state.shrineFees[tier]}
                      onChange={(e) =>
                        handleUpdateShrineFee(tier, e.target.value)
                      }
                      className="min-h-[40px] w-full rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-xs tabular-nums text-[var(--thl-text)] px-2.5 focus:outline-none focus:border-[var(--thl-accent)]"
                    />
                  </label>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 3 Summary KPIs */}
      <div
        data-tour-id="imb-tour-kpis"
        className="grid grid-cols-1 md:grid-cols-3 gap-3 md:gap-4"
      >
        <article className="h-full flex flex-col gap-1.5 p-5 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--thl-text-muted)]">
              {copy.kpiOptimalTotal}
            </span>
            <Coins className="w-4 h-4 text-[var(--thl-accent)]" aria-hidden="true" />
          </div>
          <p className="font-mono text-[22px] leading-[28px] font-semibold tabular-nums text-[var(--thl-accent)]">
            {kit.totalCount > 0 ? formatGold(kit.totalOptimalWithShrine) : '—'}
          </p>
          <span className="text-[12px] text-[var(--thl-text-muted)] tabular-nums">
            {kit.totalCount > 0
              ? `${formatGold(Math.round(kit.totalOptimalCostPerHour))} ${copy.kpiPerHour}`
              : copy.allZeroKit}
          </span>
          {hasAnyOwnedStock &&
            kit.totalCount > 0 &&
            kit.totalOptimalCashOutWithShrine !== kit.totalOptimalWithShrine && (
              <span className="text-[12px] text-emerald-500 tabular-nums">
                {copy.kpiCashOut} {formatGold(kit.totalOptimalCashOutWithShrine)}
              </span>
            )}
        </article>

        <article className="h-full flex flex-col gap-1.5 p-5 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--thl-text-muted)]">
              {copy.kpiSavingsVsMarket}
            </span>
            <TrendingDown
              className="w-4 h-4 text-emerald-500"
              aria-hidden="true"
            />
          </div>
          <p className="font-mono text-[22px] leading-[28px] font-semibold tabular-nums text-[var(--thl-text)]">
            {kit.totalCount > 0 ? formatGold(kit.savingsVsAllMarket) : '—'}
            {kit.totalCount > 0 && kit.savingsVsAllMarket > 0 && (
              <span className="ml-2 text-xs font-medium text-emerald-500">
                {formatNumber(kit.savingsPctVsAllMarket, 1, locale)}%
              </span>
            )}
          </p>
          <span className="text-[12px] text-[var(--thl-text-muted)] tabular-nums">
            {kit.totalCount === 0
              ? '—'
              : kit.savingsVsAllToken > 0
                ? copy.kpiExtraVsAllToken.replace(
                    '{amount}',
                    formatGold(kit.savingsVsAllToken),
                  )
                : copy.kpiAllTokenEqual}
          </span>
        </article>

        <article className="h-full flex flex-col gap-1.5 p-5 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--thl-text-muted)]">
              {copy.kpiShoppingSummary}
            </span>
            <ShoppingBag
              className="w-4 h-4 text-[var(--thl-accent)]"
              aria-hidden="true"
            />
          </div>
          <p className="font-mono text-[20px] leading-[28px] font-semibold tabular-nums text-[var(--thl-text)]">
            {kit.totalCount === 0
              ? '—'
              : kit.totalTokensNeeded > 0 && totalMarketLines > 0
                ? `${kit.totalTokensNeeded} GT + ${copy.kpiMarketItemsCount(totalMarketLines)}`
                : kit.totalTokensNeeded > 0
                  ? `${kit.totalTokensNeeded} GT · ${copy.kpiOnlyTokens}`
                  : copy.kpiOnlyMarket}
          </p>
          <span className="text-[12px] text-[var(--thl-text-muted)] tabular-nums">
            {kit.totalCount > 0
              ? copy.kpiShrineTotal(formatGold(kit.totalShrineFees))
              : '—'}
          </span>
        </article>
      </div>

      {/* Single-Imbuement Selector */}
      <div className="flex flex-col gap-3">
        <div
          role="tablist"
          data-tour-id="imb-tour-selector"
          aria-label={copy.itemsTableTitle}
          className="grid grid-cols-1 sm:grid-cols-3 gap-2"
        >
          {GOLD_TOKEN_IMBUEMENTS.map((spec) => {
            const ev = kit.evaluations[spec.id];
            const selected = activeImbuementId === spec.id;
            const count = state.kitQty[spec.id] ?? 0;
            const routeShort =
              ev.bestRoute.bundleTier === 0
                ? 'Market'
                : ev.bestRoute.isHybrid
                  ? `${ev.bestRoute.tokenQty} GT + Market`
                  : `${ev.bestRoute.tokenQty} GT`;

            return (
              <button
                key={spec.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveImbuementId(spec.id)}
                className={`text-left px-4 py-3 rounded-xl border transition-colors duration-100 cursor-pointer flex items-center justify-between gap-3 ${
                  selected
                    ? 'bg-[var(--thl-accent-soft)] border-[var(--thl-accent)] text-[var(--thl-text)]'
                    : 'bg-[var(--thl-card)] border-[var(--thl-border)] text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] hover:border-[var(--thl-accent)]/50'
                }`}
              >
                <div className="min-w-0">
                  <span
                    className={`block font-display text-sm font-semibold truncate ${
                      selected
                        ? 'text-[var(--thl-text)]'
                        : 'text-[var(--thl-text)]'
                    }`}
                  >
                    {spec.displayName}
                  </span>
                  <span className="block text-[11px] text-[var(--thl-text-muted)] truncate">
                    {spec.effectLabelByLocale[locale]} ·{' '}
                    {spec.valueByTier[state.selectedTier]}
                    {count === 0 ? ` · ${copy.excludedShort}` : ''}
                  </span>
                </div>
                <span
                  className={`font-mono text-xs tabular-nums whitespace-nowrap shrink-0 ${
                    selected
                      ? 'text-[var(--thl-accent)] font-semibold'
                      : 'text-[var(--thl-text-muted)]'
                  }`}
                >
                  {routeShort}
                </span>
              </button>
            );
          })}
        </div>

        {/* Focused Single Imbuement Card */}
        {(() => {
          const spec =
            GOLD_TOKEN_IMBUEMENTS.find((s) => s.id === activeImbuementId) ??
            GOLD_TOKEN_IMBUEMENTS[0];
          const ev = kit.evaluations[spec.id];
          const count = state.kitQty[spec.id] ?? 0;
          const tierItems = spec.items.filter(
            (item) => item.tierIntroduced <= state.selectedTier,
          );
          const slotsLabel = spec.slotsLabel[locale];

          return (
            <article
              key={spec.id}
              role="tabpanel"
              aria-label={spec.displayName}
              className="p-4 md:p-6 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] flex flex-col gap-5"
            >
              {/* Spacious 2-Column Body */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Left: Verdict + Step-wise Route Comparison */}
                <div
                  data-tour-id="imb-tour-routes"
                  className="lg:col-span-5 flex flex-col gap-4"
                >
                  <div className="flex flex-col gap-1">
                    <span className="text-[11px] font-medium text-[var(--thl-text-muted)]">
                      {copy.bestRouteLabel}
                      {ev.bestRoute.isHybrid && (
                        <span className="text-[var(--thl-accent)]">
                          {' '}
                          · {copy.routeTagHybrid}
                        </span>
                      )}
                      <span aria-hidden="true"> · </span>
                      <span>{slotsLabel}</span>
                    </span>
                    <p className="text-base font-semibold text-[var(--thl-text)]">
                      {formatRouteLabel(
                        ev.bestRoute.bundleTier,
                        state.selectedTier,
                      )}
                    </p>
                    {ev.tightMargin && (
                      <p className="text-xs text-amber-500">
                        {copy.tightMarginNote(
                          formatNumber(ev.secondBestDiffPct, 1, locale),
                        )}
                      </p>
                    )}
                    {ev.scrollComparison && (
                      <p
                        className={`text-xs font-medium ${
                          ev.scrollComparison.beatsCraft
                            ? 'text-emerald-500'
                            : 'text-[var(--thl-text-muted)]'
                        }`}
                      >
                        {ev.scrollComparison.beatsCraft
                          ? copy.scrollBeatsCraft(
                              formatGold(ev.scrollComparison.diffGp),
                            )
                          : copy.scrollMoreExpensive(
                              formatGold(Math.abs(ev.scrollComparison.diffGp)),
                            )}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <h3 className="text-xs font-medium text-[var(--thl-text-muted)]">
                      {copy.routesTableTitle}
                    </h3>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-[var(--thl-border)] text-[11px] text-[var(--thl-text-muted)]">
                            <th className="py-1.5 pr-2 font-medium">
                              {copy.colRoute}
                            </th>
                            <th className="py-1.5 px-2 font-medium text-right">
                              {copy.colCost}
                            </th>
                            <th className="py-1.5 pl-2 font-medium text-right">
                              {copy.colDelta}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="text-xs">
                          {ev.routes.map((route) => {
                            const isBest =
                              route.bundleTier === ev.bestRoute.bundleTier;
                            return (
                              <tr
                                key={route.bundleTier}
                                className={`border-b border-[var(--thl-border)]/70 last:border-b-0 ${
                                  isBest
                                    ? 'bg-[var(--thl-accent-soft)] text-[var(--thl-text)] font-semibold'
                                    : 'text-[var(--thl-text-muted)]'
                                }`}
                              >
                                <td className="py-2.5 pr-2 pl-2 rounded-l">
                                  <span>
                                    {formatRouteLabel(
                                      route.bundleTier,
                                      state.selectedTier,
                                    )}
                                  </span>
                                </td>
                                <td className="py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                                  {formatGold(route.totalEconomicCost)}
                                </td>
                                <td
                                  className={`py-2.5 pl-2 pr-2 text-right font-mono tabular-nums whitespace-nowrap rounded-r ${
                                    isBest ? 'text-[var(--thl-accent)]' : ''
                                  }`}
                                >
                                  {isBest
                                    ? copy.routeTagOptimal
                                    : `+${formatGold(route.diffVsBestEconomic)}`}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>

                {/* Right: Creature Products Inline Editor */}
                <div
                  data-tour-id="imb-tour-prices"
                  className="lg:col-span-7 lg:border-l lg:border-[var(--thl-border)] lg:pl-6 flex flex-col gap-2"
                >
                  <h3 className="text-xs font-medium text-[var(--thl-text-muted)]">
                    {copy.itemsTableTitle}
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[var(--thl-border)] text-[11px] text-[var(--thl-text-muted)]">
                          <th className="py-1.5 pr-2 font-medium">
                            {copy.colItem}
                          </th>
                          <th className="py-1.5 px-2 font-medium text-right">
                            {copy.colQty}
                          </th>
                          <th className="py-1.5 px-2 font-medium text-right">
                            {copy.colUnitPrice}
                          </th>
                          {showOwnedCol && (
                            <th className="py-1.5 px-2 font-medium text-right">
                              {copy.colOwned}
                            </th>
                          )}
                          <th className="py-1.5 pl-2 font-medium text-right">
                            {copy.colSubtotal}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="text-xs">
                        {tierItems.map((item) => {
                          const unitPrice = state.itemPrices[item.id] ?? 0;
                          const owned = state.ownedQty[item.id] ?? 0;
                          const subtotal = item.qty * unitPrice;
                          const boughtViaYana =
                            item.tierIntroduced <= ev.bestRoute.bundleTier;

                          return (
                            <tr
                              key={item.id}
                              className="border-b border-[var(--thl-border)]/70 last:border-b-0"
                            >
                              <td className="py-2.5 pr-2">
                                <span className="inline-flex items-center gap-1.5 max-w-full">
                                  <span className="text-sm text-[var(--thl-text)] leading-snug">
                                    {item.name}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleCopyItemName(
                                        `price-${item.id}`,
                                        item.name,
                                      )
                                    }
                                    title={
                                      copiedItemKey === `price-${item.id}`
                                        ? copy.copiedItemTitle
                                        : copy.copyItemNameAria(item.name)
                                    }
                                    aria-label={copy.copyItemNameAria(item.name)}
                                    className="inline-flex items-center justify-center w-6 h-6 rounded text-[var(--thl-text-muted)]/70 hover:text-[var(--thl-accent)] hover:bg-[var(--thl-bg)] transition-colors cursor-pointer shrink-0"
                                  >
                                    {copiedItemKey === `price-${item.id}` ? (
                                      <Check
                                        className="w-3.5 h-3.5 text-emerald-500"
                                        aria-hidden="true"
                                      />
                                    ) : (
                                      <Copy
                                        className="w-3.5 h-3.5"
                                        aria-hidden="true"
                                      />
                                    )}
                                  </button>
                                </span>
                                <span
                                  className={`block text-[11px] ${
                                    boughtViaYana
                                      ? 'text-[var(--thl-text-muted)]'
                                      : 'text-[var(--thl-accent)] font-medium'
                                  }`}
                                >
                                  {boughtViaYana ? 'Yana (GT)' : 'Market (gp)'}
                                </span>
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[var(--thl-text-muted)] whitespace-nowrap">
                                {item.qty}×
                              </td>
                              <td className="py-2.5 px-2 text-right">
                                <input
                                  type="number"
                                  min={0}
                                  step={100}
                                  inputMode="numeric"
                                  aria-label={`${item.name} ${copy.colUnitPrice}`}
                                  value={unitPrice}
                                  onChange={(e) =>
                                    handleUpdateItemPrice(
                                      item.id,
                                      e.target.value,
                                    )
                                  }
                                  className="w-[104px] min-h-[38px] rounded-md bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-xs tabular-nums text-right text-[var(--thl-text)] px-2.5 focus:outline-none focus:border-[var(--thl-accent)]"
                                />
                              </td>
                              {showOwnedCol && (
                                <td className="py-2.5 px-2 text-right">
                                  <input
                                    type="number"
                                    min={0}
                                    inputMode="numeric"
                                    aria-label={`${item.name} ${copy.colOwned}`}
                                    value={owned}
                                    onChange={(e) =>
                                      handleUpdateOwnedQty(
                                        item.id,
                                        e.target.value,
                                      )
                                    }
                                    className="w-[64px] min-h-[38px] rounded-md bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-xs tabular-nums text-right text-[var(--thl-text)] px-2.5 focus:outline-none focus:border-[var(--thl-accent)]"
                                  />
                                </td>
                              )}
                              <td className="py-2.5 pl-2 text-right font-mono text-sm tabular-nums text-[var(--thl-text)] whitespace-nowrap">
                                {formatGold(subtotal)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {state.compareScrolls && (
                    <label className="mt-2 pt-3 border-t border-[var(--thl-border)] flex items-center justify-between gap-3">
                      <span className="text-xs text-[var(--thl-text-muted)]">
                        {copy.scrollInputLabel}
                      </span>
                      <input
                        type="number"
                        min={0}
                        step={5000}
                        inputMode="numeric"
                        value={state.scrollPrices[spec.id] ?? 0}
                        onChange={(e) =>
                          handleUpdateScrollPrice(spec.id, e.target.value)
                        }
                        className="w-[120px] min-h-[38px] rounded-md bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono text-xs tabular-nums text-right text-[var(--thl-text)] px-2.5 focus:outline-none focus:border-[var(--thl-accent)]"
                      />
                    </label>
                  )}
                </div>
              </div>

              {/* Card Footer Metrics + Include-in-kit Checkbox */}
              <div
                data-tour-id="imb-tour-footer"
                className="pt-3 border-t border-[var(--thl-border)] flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs text-[var(--thl-text-muted)] tabular-nums"
              >
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span>
                    {copy.breakEvenLabel}:{' '}
                    <strong className="font-mono font-semibold text-[var(--thl-text)]">
                      {formatGold(Math.round(ev.breakEvenTokenPrice))}
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {copy.shrineLabel}:{' '}
                    <strong className="font-mono font-semibold text-[var(--thl-text)]">
                      {formatGold(ev.shrineFee)}
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {copy.perHourLabel}:{' '}
                    <strong className="font-mono font-semibold text-[var(--thl-text)]">
                      {formatGold(Math.round(ev.costPerHourGp))}
                    </strong>
                  </span>
                </div>

                <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-medium text-[var(--thl-text)] shrink-0">
                  <input
                    type="checkbox"
                    checked={count > 0}
                    onChange={(e) =>
                      handleToggleInKit(spec.id, e.target.checked)
                    }
                    className="h-4 w-4 rounded accent-[var(--thl-accent)] cursor-pointer"
                  />
                  <span>{copy.includeInKit}</span>
                </label>
              </div>
            </article>
          );
        })()}
      </div>

      {/* Consolidated Shopping List */}
      <div
        data-tour-id="imb-tour-shopping"
        className="p-4 md:p-6 rounded-xl bg-[var(--thl-card)] border border-[var(--thl-border)] flex flex-col gap-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-[var(--thl-text)]">
              {copy.shoppingTitle}
            </h2>
            <p className="text-xs text-[var(--thl-text-muted)] mt-0.5">
              {copy.shoppingSubtitle}
            </p>
          </div>

          {kit.totalCount > 0 && (
            <button
              type="button"
              onClick={handleCopyShoppingList}
              className="inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-2 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{copied ? copy.copiedList : copy.copyList}</span>
            </button>
          )}
        </div>

        {kit.totalCount === 0 ? (
          <p className="text-sm text-[var(--thl-text-muted)]">
            {copy.allZeroKit}
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-3 border-t border-[var(--thl-border)]">
            {/* Yana / Gold Token Column */}
            <div className="flex flex-col gap-2">
              <h3 className="text-xs font-semibold text-[var(--thl-text)]">
                {copy.yanaSectionTitle}
              </h3>
              {kit.tokenShoppingList.length === 0 ? (
                <p className="text-xs text-[var(--thl-text-muted)]">
                  {copy.yanaEmpty}
                </p>
              ) : (
                <ul className="flex flex-col divide-y divide-[var(--thl-border)]/70">
                  {kit.tokenShoppingList.map((row) => (
                    <li
                      key={`${row.imbuementId}-${row.bundleTier}`}
                      className="py-2 flex items-center justify-between gap-3 text-xs"
                    >
                      <span className="text-[var(--thl-text)]">
                        {row.count}× {row.name}
                        <span className="text-[var(--thl-text-muted)]">
                          {' '}
                          · {copy.tierNames[row.bundleTier as ImbuementTier]}
                        </span>
                      </span>
                      <span className="font-mono tabular-nums text-[var(--thl-text)] whitespace-nowrap">
                        {row.totalTokens} GT
                        <span className="text-[var(--thl-text-muted)]">
                          {' '}
                          ({formatGold(row.totalCostGp)})
                        </span>
                      </span>
                    </li>
                  ))}
                  <li className="pt-2.5 flex items-center justify-between gap-3 text-xs font-semibold text-[var(--thl-accent)]">
                    <span>Total</span>
                    <span className="font-mono tabular-nums whitespace-nowrap">
                      {kit.totalTokensNeeded} GT (
                      {formatGold(kit.totalTokensCostGp)})
                    </span>
                  </li>
                </ul>
              )}
            </div>

            {/* Market Column */}
            <div className="flex flex-col gap-2 md:border-l md:border-[var(--thl-border)] md:pl-6">
              <h3 className="text-xs font-semibold text-[var(--thl-text)]">
                {copy.marketSectionTitle}
              </h3>
              {kit.marketShoppingList.length === 0 ? (
                <p className="text-xs text-[var(--thl-text-muted)]">
                  {copy.marketEmpty}
                </p>
              ) : (
                <ul className="flex flex-col divide-y divide-[var(--thl-border)]/70">
                  {kit.marketShoppingList.map((item) => (
                    <li
                      key={item.id}
                      className="py-2 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="inline-flex items-center gap-1.5 max-w-full">
                          <span className="text-[var(--thl-text)]">
                            {item.ownedUsed > 0 ? item.missingQty : item.qty}×{' '}
                            {item.name}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyItemName(`shop-${item.id}`, item.name)
                            }
                            title={
                              copiedItemKey === `shop-${item.id}`
                                ? copy.copiedItemTitle
                                : copy.copyItemNameAria(item.name)
                            }
                            aria-label={copy.copyItemNameAria(item.name)}
                            className="inline-flex items-center justify-center w-6 h-6 rounded text-[var(--thl-text-muted)]/70 hover:text-[var(--thl-accent)] hover:bg-[var(--thl-bg)] transition-colors cursor-pointer shrink-0"
                          >
                            {copiedItemKey === `shop-${item.id}` ? (
                              <Check
                                className="w-3.5 h-3.5 text-emerald-500"
                                aria-hidden="true"
                              />
                            ) : (
                              <Copy
                                className="w-3.5 h-3.5"
                                aria-hidden="true"
                              />
                            )}
                          </button>
                        </span>
                        {item.ownedUsed > 0 && (
                          <span className="block text-[11px] text-emerald-500">
                            {copy.ownedUsedHint(item.ownedUsed)}
                          </span>
                        )}
                        {state.includeMarketFee && item.fee > 0 && (
                          <span className="block text-[11px] text-[var(--thl-text-muted)]">
                            {copy.marketFeeIncluded(formatGold(item.fee))}
                          </span>
                        )}
                      </div>
                      <span className="font-mono tabular-nums text-[var(--thl-text)] whitespace-nowrap">
                        {formatGold(
                          item.ownedUsed > 0 ? item.cashOutTotal : item.total,
                        )}
                      </span>
                    </li>
                  ))}
                  <li className="pt-2.5 flex items-center justify-between gap-3 text-xs font-semibold text-[var(--thl-text)]">
                    <span>Total Market</span>
                    <span className="font-mono tabular-nums whitespace-nowrap">
                      {formatGold(
                        hasAnyOwnedStock
                          ? kit.totalMarketCashOutGp
                          : kit.totalMarketCostGp,
                      )}
                    </span>
                  </li>
                </ul>
              )}
            </div>
          </div>
        )}

        <p className="pt-2 border-t border-[var(--thl-border)] text-[11px] text-[var(--thl-text-muted)]">
          {copy.referenceNote}
        </p>
      </div>

      <ImportReportTour
        isOpen={tourOpen}
        steps={tourSteps}
        onComplete={() => setTourOpen(false)}
        onSkip={() => setTourOpen(false)}
      />
    </section>
  );
}
