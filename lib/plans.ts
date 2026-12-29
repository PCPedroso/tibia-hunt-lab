export type PlanTier = 'visitor' | 'free' | 'pro' | 'elite';

export type PlanSource = 'admin' | 'promo_code' | 'mercadopago_pix';

export interface SubscriptionPlan {
  tier: PlanTier;
  maxCharacters: number;
  maxSimsPerTool: number;
  expiresAtMs?: number | null;
  expired?: boolean;
  source?: PlanSource;
  promoCode?: string | null;
}

export const PLAN_TIER_ORDER: PlanTier[] = ['visitor', 'free', 'pro', 'elite'];

export const PLAN_LIMITS: Record<PlanTier, SubscriptionPlan> = {
  visitor: {
    tier: 'visitor',
    maxCharacters: 0,
    maxSimsPerTool: 0,
  },
  free: {
    tier: 'free',
    maxCharacters: 1,
    maxSimsPerTool: 1,
  },
  pro: {
    tier: 'pro',
    maxCharacters: 5,
    maxSimsPerTool: 25,
  },
  elite: {
    tier: 'elite',
    maxCharacters: 15,
    maxSimsPerTool: 100,
  },
};

export const DEFAULT_FREE_PLAN: SubscriptionPlan = PLAN_LIMITS.free;

export function isValidPlanTier(value: unknown): value is PlanTier {
  return (
    value === 'visitor' ||
    value === 'free' ||
    value === 'pro' ||
    value === 'elite'
  );
}

export function getNextAvailableCharacterSlotIndex(
  occupiedIndices: number[],
  maxCharacters: number,
): number | null {
  const taken = new Set(occupiedIndices);
  for (let i = 1; i <= maxCharacters; i++) {
    if (!taken.has(i)) return i;
  }
  return null;
}

export function getNextAvailableSimSlotIndex(
  occupiedIndices: number[],
  maxSimsPerTool: number,
): number | null {
  const taken = new Set(occupiedIndices);
  for (let i = 1; i <= maxSimsPerTool; i++) {
    if (!taken.has(i)) return i;
  }
  return null;
}

export function isCharacterSlotWritable(
  slotIndex: number,
  maxCharacters: number,
): boolean {
  return slotIndex >= 1 && slotIndex <= maxCharacters;
}

export function isSimulationSlotWritable(
  slotIndex: number,
  maxSimsPerTool: number,
): boolean {
  return slotIndex >= 1 && slotIndex <= maxSimsPerTool;
}
