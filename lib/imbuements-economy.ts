export type GoldTokenImbuementId = 'void' | 'vampirism' | 'strike';
export type ImbuementTier = 1 | 2 | 3;
export type BundleTierChoice = 0 | 1 | 2 | 3;

export const IMBUEMENT_STORAGE_KEY = 'rubinot-imbuement-prices-v1';
export const IMBUEMENT_DURATION_HOURS = 20;
export const BLANK_SCROLL_NPC_PRICE = 25_000;
export const MARKET_FEE_RATE = 0.025;
export const MARKET_FEE_MIN = 20;
export const MARKET_FEE_MAX = 2_500_000;
export const TIGHT_MARGIN_PCT_THRESHOLD = 2;

export const GOLD_TOKEN_QTY_BY_TIER: Record<BundleTierChoice, number> = {
  0: 0,
  1: 2,
  2: 4,
  3: 6,
};

export const DEFAULT_SHRINE_FEE_BY_TIER: Record<ImbuementTier, number> = {
  1: 7_500,
  2: 60_000,
  3: 250_000,
};

export interface CreatureProductSpec {
  id: string;
  name: string;
  qty: number;
  tierIntroduced: ImbuementTier;
  defaultUnitPrice: number;
}

export interface GoldTokenImbuementSpec {
  id: GoldTokenImbuementId;
  displayName: string;
  shortName: string;
  effectLabelByLocale: {
    'pt-BR': string;
    'en-US': string;
    'es-ES': string;
  };
  slotsLabel: Record<'pt-BR' | 'en-US' | 'es-ES', string>;
  valueByTier: Record<ImbuementTier, string>;
  items: CreatureProductSpec[];
}

/**
 * Recipes match NPC Yana (Adventurers' Guild) cumulative bundles.
 * IDs align with IMBUEMENT_CATALOG in lib/equipment.ts.
 * Default unit prices are editable market reference values.
 */
export const GOLD_TOKEN_IMBUEMENTS: GoldTokenImbuementSpec[] = [
  {
    id: 'void',
    displayName: 'Void',
    shortName: 'Void',
    effectLabelByLocale: {
      'pt-BR': 'Mana Leech',
      'en-US': 'Mana Leech',
      'es-ES': 'Mana Leech',
    },
    slotsLabel: {
      'pt-BR': 'Capacete · Arma',
      'en-US': 'Helmet · Weapon',
      'es-ES': 'Casco · Arma',
    },
    valueByTier: {
      1: '3%',
      2: '5%',
      3: '8%',
    },
    items: [
      {
        id: 'rope_belt',
        name: 'Rope Belt',
        qty: 25,
        tierIntroduced: 1,
        defaultUnitPrice: 9_000,
      },
      {
        id: 'silencer_claws',
        name: 'Silencer Claws',
        qty: 25,
        tierIntroduced: 2,
        defaultUnitPrice: 12_500,
      },
      {
        id: 'some_grimeleech_wings',
        name: 'Some Grimeleech Wings',
        qty: 5,
        tierIntroduced: 3,
        defaultUnitPrice: 24_200,
      },
    ],
  },
  {
    id: 'vampirism',
    displayName: 'Vampirism',
    shortName: 'Vampirism',
    effectLabelByLocale: {
      'pt-BR': 'Life Leech',
      'en-US': 'Life Leech',
      'es-ES': 'Life Leech',
    },
    slotsLabel: {
      'pt-BR': 'Armadura · Arma',
      'en-US': 'Armor · Weapon',
      'es-ES': 'Armadura · Arma',
    },
    valueByTier: {
      1: '5%',
      2: '10%',
      3: '25%',
    },
    items: [
      {
        id: 'vampire_teeth',
        name: 'Vampire Teeth',
        qty: 25,
        tierIntroduced: 1,
        defaultUnitPrice: 4_700,
      },
      {
        id: 'bloody_pincers',
        name: 'Bloody Pincers',
        qty: 15,
        tierIntroduced: 2,
        defaultUnitPrice: 17_000,
      },
      {
        id: 'piece_of_dead_brain',
        name: 'Piece of Dead Brain',
        qty: 5,
        tierIntroduced: 3,
        defaultUnitPrice: 45_000,
      },
    ],
  },
  {
    id: 'strike',
    displayName: 'Strike (Critical)',
    shortName: 'Strike',
    effectLabelByLocale: {
      'pt-BR': 'Dano Crítico',
      'en-US': 'Critical Hit',
      'es-ES': 'Golpe Crítico',
    },
    slotsLabel: {
      'pt-BR': 'Arma',
      'en-US': 'Weapon',
      'es-ES': 'Arma',
    },
    valueByTier: {
      1: '+15% total',
      2: '+25% total',
      3: '+50% total',
    },
    items: [
      {
        id: 'protective_charm',
        name: 'Protective Charm',
        qty: 20,
        tierIntroduced: 1,
        defaultUnitPrice: 2_000,
      },
      {
        id: 'sabretooth',
        name: 'Sabretooth',
        qty: 25,
        tierIntroduced: 2,
        defaultUnitPrice: 16_500,
      },
      {
        id: 'vexclaw_talon',
        name: 'Vexclaw Talon',
        qty: 5,
        tierIntroduced: 3,
        defaultUnitPrice: 13_687,
      },
    ],
  },
];

export const GOLD_TOKEN_IMBUEMENT_MAP: Record<
  GoldTokenImbuementId,
  GoldTokenImbuementSpec
> = {
  void: GOLD_TOKEN_IMBUEMENTS[0],
  vampirism: GOLD_TOKEN_IMBUEMENTS[1],
  strike: GOLD_TOKEN_IMBUEMENTS[2],
};

export interface ImbuementEconomyState {
  goldTokenPrice: number;
  selectedTier: ImbuementTier;
  itemPrices: Record<string, number>;
  ownedQty: Record<string, number>;
  kitQty: Record<GoldTokenImbuementId, number>;
  includeMarketFee: boolean;
  shrineFees: Record<ImbuementTier, number>;
  scrollPrices: Record<GoldTokenImbuementId, number>;
  compareScrolls: boolean;
}

export function getDefaultImbuementState(): ImbuementEconomyState {
  const itemPrices: Record<string, number> = {};
  const ownedQty: Record<string, number> = {};
  for (const imb of GOLD_TOKEN_IMBUEMENTS) {
    for (const item of imb.items) {
      itemPrices[item.id] = item.defaultUnitPrice;
      ownedQty[item.id] = 0;
    }
  }

  return {
    goldTokenPrice: 69_778,
    selectedTier: 3,
    itemPrices,
    ownedQty,
    kitQty: {
      void: 1,
      vampirism: 1,
      strike: 1,
    },
    includeMarketFee: false,
    shrineFees: { ...DEFAULT_SHRINE_FEE_BY_TIER },
    scrollPrices: {
      void: 0,
      vampirism: 0,
      strike: 0,
    },
    compareScrolls: false,
  };
}

function sanitizeNonNegativeInt(val: unknown, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) {
    return fallback;
  }
  return Math.round(val);
}

export function parseStoredImbuementState(raw: unknown): ImbuementEconomyState {
  const defaults = getDefaultImbuementState();
  if (!raw || typeof raw !== 'object') return defaults;

  const data = raw as Partial<ImbuementEconomyState>;
  const itemPrices: Record<string, number> = { ...defaults.itemPrices };
  const ownedQty: Record<string, number> = { ...defaults.ownedQty };

  if (data.itemPrices && typeof data.itemPrices === 'object') {
    for (const key of Object.keys(defaults.itemPrices)) {
      itemPrices[key] = sanitizeNonNegativeInt(
        (data.itemPrices as Record<string, unknown>)[key],
        defaults.itemPrices[key],
      );
    }
  }

  if (data.ownedQty && typeof data.ownedQty === 'object') {
    for (const key of Object.keys(defaults.ownedQty)) {
      ownedQty[key] = sanitizeNonNegativeInt(
        (data.ownedQty as Record<string, unknown>)[key],
        0,
      );
    }
  }

  const tier =
    data.selectedTier === 1 || data.selectedTier === 2 || data.selectedTier === 3
      ? data.selectedTier
      : defaults.selectedTier;

  const kitQty: Record<GoldTokenImbuementId, number> = {
    void: Math.min(20, sanitizeNonNegativeInt(data.kitQty?.void, defaults.kitQty.void)),
    vampirism: Math.min(
      20,
      sanitizeNonNegativeInt(data.kitQty?.vampirism, defaults.kitQty.vampirism),
    ),
    strike: Math.min(
      20,
      sanitizeNonNegativeInt(data.kitQty?.strike, defaults.kitQty.strike),
    ),
  };

  const shrineFees: Record<ImbuementTier, number> = {
    1: sanitizeNonNegativeInt(data.shrineFees?.[1], DEFAULT_SHRINE_FEE_BY_TIER[1]),
    2: sanitizeNonNegativeInt(data.shrineFees?.[2], DEFAULT_SHRINE_FEE_BY_TIER[2]),
    3: sanitizeNonNegativeInt(data.shrineFees?.[3], DEFAULT_SHRINE_FEE_BY_TIER[3]),
  };

  const scrollPrices: Record<GoldTokenImbuementId, number> = {
    void: sanitizeNonNegativeInt(data.scrollPrices?.void, 0),
    vampirism: sanitizeNonNegativeInt(data.scrollPrices?.vampirism, 0),
    strike: sanitizeNonNegativeInt(data.scrollPrices?.strike, 0),
  };

  return {
    goldTokenPrice: sanitizeNonNegativeInt(
      data.goldTokenPrice,
      defaults.goldTokenPrice,
    ),
    selectedTier: tier,
    itemPrices,
    ownedQty,
    kitQty,
    includeMarketFee: Boolean(data.includeMarketFee),
    shrineFees,
    scrollPrices,
    compareScrolls: Boolean(data.compareScrolls),
  };
}

/**
 * Calculates Tibia Global market offer creation fee (2.5%, min 20 gp, max 2.5kk gp).
 * Instant sell-offer purchases pay 0 fee; use this for Buy Offer estimates.
 */
export function calculateMarketFee(totalGp: number): number {
  if (!Number.isFinite(totalGp) || totalGp <= 0) return 0;
  const raw = Math.floor(totalGp * MARKET_FEE_RATE);
  return Math.min(MARKET_FEE_MAX, Math.max(MARKET_FEE_MIN, raw));
}

export interface RouteMarketItem {
  id: string;
  name: string;
  qty: number;
  ownedUsed: number;
  missingQty: number;
  unitPrice: number;
  economicSubtotal: number;
  economicFee: number;
  economicTotal: number;
  cashOutSubtotal: number;
  cashOutFee: number;
  cashOutTotal: number;
}

export interface ImbuementRouteOption {
  bundleTier: BundleTierChoice;
  tokenQty: number;
  tokenCost: number;
  marketItems: RouteMarketItem[];
  marketEconomicCost: number;
  marketCashOutCost: number;
  marketEconomicFee: number;
  marketCashOutFee: number;
  totalEconomicCost: number;
  totalCashOutCost: number;
  /** Difference against the best route (>= 0). */
  diffVsBestEconomic: number;
  /** Difference against the all-market route (positive = savings vs all market). */
  savingsVsAllMarket: number;
  /** True when the route covers some tiers via Yana and others via Market. */
  isHybrid: boolean;
}

export interface ScrollComparisonResult {
  scrollPrice: number;
  bestCraftTotalWithShrine: number;
  beatsCraft: boolean;
  diffGp: number; // positive = scroll saves gold vs crafting
}

export interface ImbuementEvaluation {
  spec: GoldTokenImbuementSpec;
  tier: ImbuementTier;
  routes: ImbuementRouteOption[];
  bestRoute: ImbuementRouteOption;
  bestCashOutRoute: ImbuementRouteOption;
  allMarketRoute: ImbuementRouteOption;
  allTokenRoute: ImbuementRouteOption;
  breakEvenTokenPrice: number;
  shrineFee: number;
  totalBestWithShrine: number;
  costPerHourGp: number;
  savingsVsAllMarket: number;
  savingsVsAllToken: number;
  savingsPctVsAllMarket: number;
  tightMargin: boolean;
  secondBestDiffPct: number;
  hasOwnedItemsInTier: boolean;
  scrollComparison: ScrollComparisonResult | null;
}

export function evaluateImbuement(
  imbuementId: GoldTokenImbuementId,
  state: ImbuementEconomyState,
  tierOverride?: ImbuementTier,
): ImbuementEvaluation {
  const spec = GOLD_TOKEN_IMBUEMENT_MAP[imbuementId];
  const tier = tierOverride ?? state.selectedTier;
  const gtPrice = Math.max(0, state.goldTokenPrice);
  const shrineFee = Math.max(0, state.shrineFees[tier] ?? DEFAULT_SHRINE_FEE_BY_TIER[tier]);
  const tierItems = spec.items.filter((item) => item.tierIntroduced <= tier);

  const hasOwnedItemsInTier = tierItems.some(
    (item) => (state.ownedQty[item.id] ?? 0) > 0,
  );

  const candidateBundles: BundleTierChoice[] =
    tier === 1 ? [0, 1] : tier === 2 ? [0, 1, 2] : [0, 1, 2, 3];

  const routesDraft: Omit<
    ImbuementRouteOption,
    'diffVsBestEconomic' | 'savingsVsAllMarket'
  >[] = candidateBundles.map((bundleTier) => {
    const tokenQty = GOLD_TOKEN_QTY_BY_TIER[bundleTier];
    const tokenCost = tokenQty * gtPrice;

    const marketItems: RouteMarketItem[] = tierItems
      .filter((item) => item.tierIntroduced > bundleTier)
      .map((item) => {
        const unitPrice = Math.max(0, state.itemPrices[item.id] ?? item.defaultUnitPrice);
        const owned = Math.max(0, Math.floor(state.ownedQty[item.id] ?? 0));
        const ownedUsed = Math.min(item.qty, owned);
        const missingQty = Math.max(0, item.qty - ownedUsed);

        const economicSubtotal = item.qty * unitPrice;
        const economicFee = state.includeMarketFee
          ? calculateMarketFee(economicSubtotal)
          : 0;

        const cashOutSubtotal = missingQty * unitPrice;
        const cashOutFee = state.includeMarketFee
          ? calculateMarketFee(cashOutSubtotal)
          : 0;

        return {
          id: item.id,
          name: item.name,
          qty: item.qty,
          ownedUsed,
          missingQty,
          unitPrice,
          economicSubtotal,
          economicFee,
          economicTotal: economicSubtotal + economicFee,
          cashOutSubtotal,
          cashOutFee,
          cashOutTotal: cashOutSubtotal + cashOutFee,
        };
      });

    const marketEconomicCost = marketItems.reduce((s, it) => s + it.economicTotal, 0);
    const marketCashOutCost = marketItems.reduce((s, it) => s + it.cashOutTotal, 0);
    const marketEconomicFee = marketItems.reduce((s, it) => s + it.economicFee, 0);
    const marketCashOutFee = marketItems.reduce((s, it) => s + it.cashOutFee, 0);

    return {
      bundleTier,
      tokenQty,
      tokenCost,
      marketItems,
      marketEconomicCost,
      marketCashOutCost,
      marketEconomicFee,
      marketCashOutFee,
      totalEconomicCost: tokenCost + marketEconomicCost,
      totalCashOutCost: tokenCost + marketCashOutCost,
      isHybrid: bundleTier > 0 && bundleTier < tier,
    };
  });

  const allMarketDraft = routesDraft[0];
  const bestEconomicCost = Math.min(...routesDraft.map((r) => r.totalEconomicCost));

  const routes: ImbuementRouteOption[] = routesDraft.map((r) => ({
    ...r,
    diffVsBestEconomic: r.totalEconomicCost - bestEconomicCost,
    savingsVsAllMarket: allMarketDraft.totalEconomicCost - r.totalEconomicCost,
  }));

  // Break ties in favor of higher bundleTier (more GT = instant, less market friction).
  const sortedByEconomic = [...routes].sort((a, b) => {
    if (a.totalEconomicCost !== b.totalEconomicCost) {
      return a.totalEconomicCost - b.totalEconomicCost;
    }
    return b.bundleTier - a.bundleTier;
  });

  const sortedByCashOut = [...routes].sort((a, b) => {
    if (a.totalCashOutCost !== b.totalCashOutCost) {
      return a.totalCashOutCost - b.totalCashOutCost;
    }
    return b.bundleTier - a.bundleTier;
  });

  const bestRoute = sortedByEconomic[0];
  const secondRoute = sortedByEconomic[1] ?? bestRoute;
  const bestCashOutRoute = sortedByCashOut[0];
  const allMarketRoute = routes[0];
  const allTokenRoute = routes[routes.length - 1];

  const secondDiff = secondRoute.totalEconomicCost - bestRoute.totalEconomicCost;
  const secondBestDiffPct =
    secondRoute.totalEconomicCost > 0
      ? (secondDiff / secondRoute.totalEconomicCost) * 100
      : 0;

  const tightMargin =
    routes.length > 1 && secondBestDiffPct < TIGHT_MARGIN_PCT_THRESHOLD;

  const breakEvenTokenPrice =
    allTokenRoute.tokenQty > 0
      ? allMarketRoute.totalEconomicCost / allTokenRoute.tokenQty
      : 0;

  const totalBestWithShrine = bestRoute.totalEconomicCost + shrineFee;
  const costPerHourGp = totalBestWithShrine / IMBUEMENT_DURATION_HOURS;
  const savingsVsAllMarket = allMarketRoute.totalEconomicCost - bestRoute.totalEconomicCost;
  const savingsVsAllToken = allTokenRoute.totalEconomicCost - bestRoute.totalEconomicCost;
  const savingsPctVsAllMarket =
    allMarketRoute.totalEconomicCost > 0
      ? (savingsVsAllMarket / allMarketRoute.totalEconomicCost) * 100
      : 0;

  const rawScrollPrice = Math.max(0, state.scrollPrices[imbuementId] ?? 0);
  const scrollComparison: ScrollComparisonResult | null =
    state.compareScrolls && rawScrollPrice > 0
      ? {
          scrollPrice: rawScrollPrice,
          bestCraftTotalWithShrine: totalBestWithShrine,
          beatsCraft: rawScrollPrice < totalBestWithShrine,
          diffGp: totalBestWithShrine - rawScrollPrice,
        }
      : null;

  return {
    spec,
    tier,
    routes,
    bestRoute,
    bestCashOutRoute,
    allMarketRoute,
    allTokenRoute,
    breakEvenTokenPrice,
    shrineFee,
    totalBestWithShrine,
    costPerHourGp,
    savingsVsAllMarket,
    savingsVsAllToken,
    savingsPctVsAllMarket,
    tightMargin,
    secondBestDiffPct,
    hasOwnedItemsInTier,
    scrollComparison,
  };
}

export interface ShoppingMarketLine {
  id: string;
  name: string;
  qty: number;
  missingQty: number;
  ownedUsed: number;
  unitPrice: number;
  subtotal: number;
  fee: number;
  total: number;
  cashOutTotal: number;
}

export interface ShoppingTokenLine {
  imbuementId: GoldTokenImbuementId;
  name: string;
  bundleTier: BundleTierChoice;
  count: number;
  tokensEach: number;
  totalTokens: number;
  totalCostGp: number;
}

export interface ImbuementKitSummary {
  evaluations: Record<GoldTokenImbuementId, ImbuementEvaluation>;
  totalCount: number;
  totalAllMarketMaterials: number;
  totalAllTokenMaterials: number;
  totalOptimalMaterials: number;
  totalOptimalCashOutMaterials: number;
  totalShrineFees: number;
  totalOptimalWithShrine: number;
  totalOptimalCashOutWithShrine: number;
  totalOptimalCostPerHour: number;
  totalTokensNeeded: number;
  totalTokensCostGp: number;
  totalMarketCostGp: number;
  totalMarketCashOutGp: number;
  savingsVsAllMarket: number;
  savingsVsAllToken: number;
  savingsPctVsAllMarket: number;
  usesHybridRoute: boolean;
  marketShoppingList: ShoppingMarketLine[];
  tokenShoppingList: ShoppingTokenLine[];
}

export function evaluateImbuementKit(
  state: ImbuementEconomyState,
): ImbuementKitSummary {
  const evaluations: Record<GoldTokenImbuementId, ImbuementEvaluation> = {
    void: evaluateImbuement('void', state),
    vampirism: evaluateImbuement('vampirism', state),
    strike: evaluateImbuement('strike', state),
  };

  let totalCount = 0;
  let totalAllMarketMaterials = 0;
  let totalAllTokenMaterials = 0;
  let totalOptimalMaterials = 0;
  let totalOptimalCashOutMaterials = 0;
  let totalShrineFees = 0;
  let totalTokensNeeded = 0;
  let totalTokensCostGp = 0;
  let totalMarketCostGp = 0;
  let totalMarketCashOutGp = 0;
  let usesHybridRoute = false;

  const marketMap = new Map<string, ShoppingMarketLine>();
  const tokenShoppingList: ShoppingTokenLine[] = [];

  for (const imb of GOLD_TOKEN_IMBUEMENTS) {
    const count = Math.max(0, Math.floor(state.kitQty[imb.id] ?? 0));
    if (count === 0) continue;

    const ev = evaluations[imb.id];
    const route = ev.bestRoute;

    totalCount += count;
    totalAllMarketMaterials += ev.allMarketRoute.totalEconomicCost * count;
    totalAllTokenMaterials += ev.allTokenRoute.totalEconomicCost * count;
    totalOptimalMaterials += route.totalEconomicCost * count;
    totalOptimalCashOutMaterials += route.totalCashOutCost * count;
    totalShrineFees += ev.shrineFee * count;
    totalTokensNeeded += route.tokenQty * count;
    totalTokensCostGp += route.tokenCost * count;
    totalMarketCostGp += route.marketEconomicCost * count;
    totalMarketCashOutGp += route.marketCashOutCost * count;
    if (route.isHybrid) usesHybridRoute = true;

    if (route.tokenQty > 0) {
      tokenShoppingList.push({
        imbuementId: imb.id,
        name: imb.shortName,
        bundleTier: route.bundleTier,
        count,
        tokensEach: route.tokenQty,
        totalTokens: route.tokenQty * count,
        totalCostGp: route.tokenCost * count,
      });
    }

    for (const mi of route.marketItems) {
      const existing = marketMap.get(mi.id);
      const addedQty = mi.qty * count;
      const ownedAvailable = Math.max(0, Math.floor(state.ownedQty[mi.id] ?? 0));

      if (existing) {
        const nextQty = existing.qty + addedQty;
        const ownedUsed = Math.min(nextQty, ownedAvailable);
        const missingQty = Math.max(0, nextQty - ownedUsed);
        const subtotal = nextQty * mi.unitPrice;
        const fee = state.includeMarketFee ? calculateMarketFee(subtotal) : 0;
        const cashOutSub = missingQty * mi.unitPrice;
        const cashOutFee = state.includeMarketFee
          ? calculateMarketFee(cashOutSub)
          : 0;
        marketMap.set(mi.id, {
          ...existing,
          qty: nextQty,
          ownedUsed,
          missingQty,
          subtotal,
          fee,
          total: subtotal + fee,
          cashOutTotal: cashOutSub + cashOutFee,
        });
      } else {
        const ownedUsed = Math.min(addedQty, ownedAvailable);
        const missingQty = Math.max(0, addedQty - ownedUsed);
        const subtotal = addedQty * mi.unitPrice;
        const fee = state.includeMarketFee ? calculateMarketFee(subtotal) : 0;
        const cashOutSub = missingQty * mi.unitPrice;
        const cashOutFee = state.includeMarketFee
          ? calculateMarketFee(cashOutSub)
          : 0;
        marketMap.set(mi.id, {
          id: mi.id,
          name: mi.name,
          qty: addedQty,
          missingQty,
          ownedUsed,
          unitPrice: mi.unitPrice,
          subtotal,
          fee,
          total: subtotal + fee,
          cashOutTotal: cashOutSub + cashOutFee,
        });
      }
    }
  }

  // Recompute totalOptimalCashOutMaterials accurately across pooled owned stock
  const pooledMarketCashOut = Array.from(marketMap.values()).reduce(
    (s, line) => s + line.cashOutTotal,
    0,
  );
  if (marketMap.size > 0) {
    totalMarketCashOutGp = pooledMarketCashOut;
    totalOptimalCashOutMaterials = totalTokensCostGp + pooledMarketCashOut;
  }

  const totalOptimalWithShrine = totalOptimalMaterials + totalShrineFees;
  const totalOptimalCashOutWithShrine =
    totalOptimalCashOutMaterials + totalShrineFees;
  const totalOptimalCostPerHour =
    totalOptimalWithShrine / IMBUEMENT_DURATION_HOURS;

  const savingsVsAllMarket = totalAllMarketMaterials - totalOptimalMaterials;
  const savingsVsAllToken = totalAllTokenMaterials - totalOptimalMaterials;
  const savingsPctVsAllMarket =
    totalAllMarketMaterials > 0
      ? (savingsVsAllMarket / totalAllMarketMaterials) * 100
      : 0;

  return {
    evaluations,
    totalCount,
    totalAllMarketMaterials,
    totalAllTokenMaterials,
    totalOptimalMaterials,
    totalOptimalCashOutMaterials,
    totalShrineFees,
    totalOptimalWithShrine,
    totalOptimalCashOutWithShrine,
    totalOptimalCostPerHour,
    totalTokensNeeded,
    totalTokensCostGp,
    totalMarketCostGp,
    totalMarketCashOutGp,
    savingsVsAllMarket,
    savingsVsAllToken,
    savingsPctVsAllMarket,
    usesHybridRoute,
    marketShoppingList: Array.from(marketMap.values()),
    tokenShoppingList,
  };
}
