import { PLAN_TIER_ORDER, type PlanTier } from '@/lib/plans';

export const CHART_PREVIEW_LIMIT = 2;

export type ChartSection = 'economy' | 'supplies' | 'efficiency';

export type ChartModelId =
  | 'economy_bars'
  | 'economy_columns'
  | 'economy_line'
  | 'supplies_stacked_bars'
  | 'supplies_stacked_columns'
  | 'supplies_donut'
  | 'efficiency_bars'
  | 'efficiency_scatter'
  | 'efficiency_radar';

export type GatedChartModelId = Exclude<
  ChartModelId,
  'economy_bars' | 'supplies_stacked_bars' | 'efficiency_bars'
>;

export const GATED_CHART_MODEL_IDS: readonly GatedChartModelId[] = [
  'economy_columns',
  'economy_line',
  'supplies_stacked_columns',
  'supplies_donut',
  'efficiency_scatter',
  'efficiency_radar',
] as const;

export interface ChartModelDef {
  id: ChartModelId;
  section: ChartSection;
  requiredTier: Exclude<PlanTier, 'visitor'>;
  isDefault?: boolean;
}

export const CHART_MODELS_BY_SECTION: Record<ChartSection, readonly ChartModelDef[]> = {
  economy: [
    { id: 'economy_bars', section: 'economy', requiredTier: 'free', isDefault: true },
    { id: 'economy_columns', section: 'economy', requiredTier: 'pro' },
    { id: 'economy_line', section: 'economy', requiredTier: 'pro' },
  ],
  supplies: [
    { id: 'supplies_stacked_bars', section: 'supplies', requiredTier: 'free', isDefault: true },
    { id: 'supplies_stacked_columns', section: 'supplies', requiredTier: 'pro' },
    { id: 'supplies_donut', section: 'supplies', requiredTier: 'pro' },
  ],
  efficiency: [
    { id: 'efficiency_bars', section: 'efficiency', requiredTier: 'free', isDefault: true },
    { id: 'efficiency_scatter', section: 'efficiency', requiredTier: 'elite' },
    { id: 'efficiency_radar', section: 'efficiency', requiredTier: 'elite' },
  ],
};

export const REPORT_KEY_REGEX = /^[a-z0-9_]{1,40}$/;

export function getChartModelDef(modelId: ChartModelId): ChartModelDef {
  for (const list of Object.values(CHART_MODELS_BY_SECTION)) {
    const found = list.find((item) => item.id === modelId);
    if (found) return found;
  }
  return CHART_MODELS_BY_SECTION.economy[0];
}

export function isGatedChartModel(modelId: ChartModelId): modelId is GatedChartModelId {
  return (GATED_CHART_MODEL_IDS as readonly string[]).includes(modelId);
}

export function hasPlanAccessForTier(
  userTier: PlanTier,
  requiredTier: Exclude<PlanTier, 'visitor'>,
  isAdmin = false,
): boolean {
  if (isAdmin) return true;
  return PLAN_TIER_ORDER.indexOf(userTier) >= PLAN_TIER_ORDER.indexOf(requiredTier);
}

/**
 * Generates a compact, deterministic Firestore-safe key representing the set
 * of reports currently being compared (order-independent).
 */
export function buildChartReportKey(reportIds: string[]): string {
  const normalized = [...new Set(reportIds.map((id) => id.trim()).filter(Boolean))]
    .sort()
    .join('|');
  // FNV-1a 32-bit hash for short, deterministic doc IDs
  let hash = 0x811c9dc5;
  for (let i = 0; i < normalized.length; i += 1) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  const hex = (hash >>> 0).toString(16).padStart(8, '0');
  return `cmp_${hex}`;
}

export function buildChartPreviewDocId(
  modelId: GatedChartModelId,
  reportKey: string,
): string {
  return `${modelId}__${reportKey}`;
}

export type ChartAccessStatus =
  | 'unlocked'
  | 'preview_active'
  | 'preview_available'
  | 'preview_exhausted'
  | 'signin_required';

export interface ChartAccessDecision {
  status: ChartAccessStatus;
  canRender: boolean;
  requiredTier: Exclude<PlanTier, 'visitor'>;
  usedCount: number;
  remainingPreviews: number;
  limit: number;
}

export function evaluateChartAccess(params: {
  modelId: ChartModelId;
  tier: PlanTier;
  isSignedIn: boolean;
  isAdmin?: boolean;
  usedCount: number;
  activeInSession?: boolean;
}): ChartAccessDecision {
  const {
    modelId,
    tier,
    isSignedIn,
    isAdmin = false,
    usedCount,
    activeInSession = false,
  } = params;
  const def = getChartModelDef(modelId);
  const clampedUsed = Math.max(0, Math.min(CHART_PREVIEW_LIMIT, Math.floor(usedCount)));
  const remainingPreviews = Math.max(0, CHART_PREVIEW_LIMIT - clampedUsed);

  if (def.requiredTier === 'free' || hasPlanAccessForTier(tier, def.requiredTier, isAdmin)) {
    return {
      status: 'unlocked',
      canRender: true,
      requiredTier: def.requiredTier,
      usedCount: clampedUsed,
      remainingPreviews: CHART_PREVIEW_LIMIT,
      limit: CHART_PREVIEW_LIMIT,
    };
  }

  if (activeInSession) {
    return {
      status: 'preview_active',
      canRender: true,
      requiredTier: def.requiredTier,
      usedCount: clampedUsed,
      remainingPreviews,
      limit: CHART_PREVIEW_LIMIT,
    };
  }

  if (!isSignedIn) {
    return {
      status: 'signin_required',
      canRender: false,
      requiredTier: def.requiredTier,
      usedCount: 0,
      remainingPreviews: 0,
      limit: CHART_PREVIEW_LIMIT,
    };
  }

  if (remainingPreviews > 0) {
    return {
      status: 'preview_available',
      canRender: false,
      requiredTier: def.requiredTier,
      usedCount: clampedUsed,
      remainingPreviews,
      limit: CHART_PREVIEW_LIMIT,
    };
  }

  return {
    status: 'preview_exhausted',
    canRender: false,
    requiredTier: def.requiredTier,
    usedCount: clampedUsed,
    remainingPreviews: 0,
    limit: CHART_PREVIEW_LIMIT,
  };
}
