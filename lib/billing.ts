import type { PlanTier, SubscriptionPlan } from './plans';
import { PLAN_LIMITS } from './plans';

export type BillingTier = 'pro' | 'elite';
export type BillingDurationDays = 30 | 90 | 365;

export interface BillingOffer {
  tier: BillingTier;
  durationDays: BillingDurationDays;
  amountBrl: number;
  amountFormattedApi: string;
  monthlyEquivalentBrl: number;
  savingsPct: number;
}

export const BILLING_TIERS: readonly BillingTier[] = ['pro', 'elite'] as const;
export const BILLING_DURATIONS: readonly BillingDurationDays[] = [30, 90, 365] as const;

export const BILLING_PRICE_TABLE: Record<BillingTier, Record<BillingDurationDays, number>> = {
  pro: {
    30: 14.9,
    90: 36.9,
    365: 134.0,
  },
  elite: {
    30: 29.9,
    90: 74.9,
    365: 269.0,
  },
};

export function isBillingTier(value: unknown): value is BillingTier {
  return value === 'pro' || value === 'elite';
}

export function isBillingDuration(value: unknown): value is BillingDurationDays {
  return value === 30 || value === 90 || value === 365;
}

export function formatBrl(amount: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function computeSavingsPct(tier: BillingTier, durationDays: BillingDurationDays): number {
  if (durationDays === 30) return 0;
  const baseMonthly = BILLING_PRICE_TABLE[tier][30];
  const months = durationDays / 30;
  const fullPrice = baseMonthly * months;
  const actual = BILLING_PRICE_TABLE[tier][durationDays];
  return Math.max(0, Math.round(((fullPrice - actual) / fullPrice) * 100));
}

export function getBillingOffer(tier: BillingTier, durationDays: BillingDurationDays): BillingOffer {
  const amountBrl = BILLING_PRICE_TABLE[tier][durationDays];
  const months = durationDays / 30;
  return {
    tier,
    durationDays,
    amountBrl,
    amountFormattedApi: amountBrl.toFixed(2),
    monthlyEquivalentBrl: amountBrl / months,
    savingsPct: computeSavingsPct(tier, durationDays),
  };
}

export const DAY_MS = 24 * 60 * 60 * 1000;

export function computeNextExpirationMs(
  currentExpiresAtMs: number | null | undefined,
  durationDays: number,
  nowMs: number = Date.now(),
): number {
  const safeDays = Math.max(1, Math.min(3650, Math.floor(durationDays)));
  const base =
    typeof currentExpiresAtMs === 'number' &&
    Number.isFinite(currentExpiresAtMs) &&
    currentExpiresAtMs > nowMs
      ? currentExpiresAtMs
      : nowMs;
  return base + safeDays * DAY_MS;
}

export function isPlanExpired(
  expiresAtMs: number | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  if (expiresAtMs == null || !Number.isFinite(expiresAtMs)) return false;
  return expiresAtMs <= nowMs;
}

export function resolveEffectivePlan(
  rawTier: PlanTier,
  meta?: {
    expiresAtMs?: number | null;
    source?: SubscriptionPlan['source'];
    promoCode?: string | null;
  },
  nowMs: number = Date.now(),
): SubscriptionPlan {
  const expired = isPlanExpired(meta?.expiresAtMs, nowMs);
  const effectiveTier: PlanTier = expired ? 'free' : rawTier;
  const base = PLAN_LIMITS[effectiveTier];
  return {
    ...base,
    expiresAtMs: meta?.expiresAtMs ?? null,
    expired,
    source: meta?.source,
    promoCode: meta?.promoCode ?? null,
  };
}

export const PROMO_CODE_REGEX = /^[A-Z0-9_-]{4,32}$/;

export function normalizePromoCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export function isValidPromoCodeFormat(raw: string): boolean {
  return PROMO_CODE_REGEX.test(normalizePromoCode(raw));
}

export function formatExpirationDate(
  expiresAtMs: number,
  locale: string = 'pt-BR',
): string {
  const dateLocale = locale === 'en' ? 'en-US' : locale === 'es' ? 'es-ES' : 'pt-BR';
  return new Intl.DateTimeFormat(dateLocale, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(expiresAtMs));
}

/** Legal right-of-withdrawal window in Brazil (CDC Art. 49) for self-service refunds. */
export const REFUND_SELF_SERVICE_DAYS = 7;

/** Maximum technical refund window supported by Mercado Pago Orders API. */
export const REFUND_MP_MAX_DAYS = 180;

export function computeRefundDeadlineMs(
  paidOrActivatedAtMs: number | null | undefined,
  windowDays: number = REFUND_SELF_SERVICE_DAYS,
): number | null {
  if (typeof paidOrActivatedAtMs !== 'number' || !Number.isFinite(paidOrActivatedAtMs) || paidOrActivatedAtMs <= 0) {
    return null;
  }
  return paidOrActivatedAtMs + windowDays * DAY_MS;
}

export function isWithinRefundWindow(
  paidOrActivatedAtMs: number | null | undefined,
  windowDays: number = REFUND_SELF_SERVICE_DAYS,
  nowMs: number = Date.now(),
): boolean {
  const deadline = computeRefundDeadlineMs(paidOrActivatedAtMs, windowDays);
  if (deadline === null) return false;
  return nowMs <= deadline;
}

export interface RefundPlanAdjustmentInput {
  currentTier: PlanTier;
  currentExpiresAtMs: number | null | undefined;
  refundedTier: BillingTier;
  refundedDurationDays: number;
  nowMs?: number;
}

export interface RefundPlanAdjustmentResult {
  shouldUpdatePlan: boolean;
  nextTier: PlanTier;
  nextExpiresAtMs: number | null;
  remainingDaysAfter: number;
}

/**
 * Computes the new subscription state after refunding a single Pix order by
 * subtracting only the refunded order's duration days from the active expiry.
 */
export function computeRefundPlanAdjustment(
  input: RefundPlanAdjustmentInput,
): RefundPlanAdjustmentResult {
  const nowMs = input.nowMs ?? Date.now();
  const safeDays = Math.max(1, Math.min(3650, Math.floor(input.refundedDurationDays)));
  const expiresAtMs =
    typeof input.currentExpiresAtMs === 'number' && Number.isFinite(input.currentExpiresAtMs)
      ? input.currentExpiresAtMs
      : null;

  if (
    input.currentTier === 'visitor' ||
    input.currentTier === 'free' ||
    expiresAtMs === null ||
    expiresAtMs <= nowMs
  ) {
    return {
      shouldUpdatePlan: false,
      nextTier: 'free',
      nextExpiresAtMs: null,
      remainingDaysAfter: 0,
    };
  }

  // If the user already upgraded from Pro to Elite (which starts fresh on upgrade),
  // refunding an older Pro order must not downgrade their active Elite plan.
  if (input.currentTier === 'elite' && input.refundedTier === 'pro') {
    return {
      shouldUpdatePlan: false,
      nextTier: 'elite',
      nextExpiresAtMs: expiresAtMs,
      remainingDaysAfter: Math.max(0, Math.ceil((expiresAtMs - nowMs) / DAY_MS)),
    };
  }

  const subtractedMs = expiresAtMs - safeDays * DAY_MS;
  // Require at least 1 minute remaining; otherwise downgrade cleanly to free.
  if (subtractedMs > nowMs + 60_000) {
    return {
      shouldUpdatePlan: true,
      nextTier: input.currentTier,
      nextExpiresAtMs: subtractedMs,
      remainingDaysAfter: Math.max(1, Math.ceil((subtractedMs - nowMs) / DAY_MS)),
    };
  }

  return {
    shouldUpdatePlan: true,
    nextTier: 'free',
    nextExpiresAtMs: null,
    remainingDaysAfter: 0,
  };
}

