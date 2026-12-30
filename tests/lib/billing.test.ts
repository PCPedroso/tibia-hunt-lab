import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  DAY_MS,
  REFUND_MP_MAX_DAYS,
  REFUND_SELF_SERVICE_DAYS,
  computeNextExpirationMs,
  computeRefundDeadlineMs,
  computeRefundPlanAdjustment,
  computeSavingsPct,
  getBillingOffer,
  isBillingDuration,
  isBillingTier,
  isPlanExpired,
  isValidPromoCodeFormat,
  isWithinRefundWindow,
  normalizePromoCode,
  resolveEffectivePlan,
} from '@/lib/billing';
import {
  isMercadoPagoOrderCancelable,
  isMercadoPagoOrderClosed,
  isMercadoPagoOrderPaid,
  isValidMercadoPagoOrderId,
  normalizeMercadoPagoOrder,
  parseExternalReferenceMeta,
  verifyMercadoPagoWebhookSignature,
} from '@/lib/server/mercadopago';

describe('billing catalog & expiration model', () => {
  it('returns exact approved BRL pricing and savings percentages', () => {
    expect(getBillingOffer('pro', 30).amountBrl).toBe(14.9);
    expect(getBillingOffer('pro', 90).amountBrl).toBe(36.9);
    expect(getBillingOffer('pro', 365).amountBrl).toBe(134.0);
    expect(getBillingOffer('elite', 30).amountBrl).toBe(29.9);
    expect(getBillingOffer('elite', 90).amountBrl).toBe(74.9);
    expect(getBillingOffer('elite', 365).amountBrl).toBe(269.0);

    expect(computeSavingsPct('pro', 30)).toBe(0);
    expect(computeSavingsPct('pro', 90)).toBeGreaterThanOrEqual(16);
    expect(computeSavingsPct('pro', 365)).toBeGreaterThanOrEqual(24);
    expect(computeSavingsPct('elite', 90)).toBeGreaterThanOrEqual(16);
    expect(computeSavingsPct('elite', 365)).toBeGreaterThanOrEqual(24);

    expect(isBillingTier('pro')).toBe(true);
    expect(isBillingTier('free')).toBe(false);
    expect(isBillingDuration(90)).toBe(true);
    expect(isBillingDuration(45)).toBe(false);
  });

  it('stacks renewal days onto active expiration and reverts expired plans to free', () => {
    const now = 1_700_000_000_000;
    const activeEnd = now + 10 * DAY_MS;
    expect(computeNextExpirationMs(activeEnd, 30, now)).toBe(activeEnd + 30 * DAY_MS);
    expect(computeNextExpirationMs(now - DAY_MS, 30, now)).toBe(now + 30 * DAY_MS);
    expect(computeNextExpirationMs(null, 90, now)).toBe(now + 90 * DAY_MS);

    expect(isPlanExpired(now - 1, now)).toBe(true);
    expect(isPlanExpired(now + 1000, now)).toBe(false);
    expect(isPlanExpired(null, now)).toBe(false);

    const active = resolveEffectivePlan('pro', { expiresAtMs: activeEnd, source: 'promo_code' }, now);
    expect(active.tier).toBe('pro');
    expect(active.maxCharacters).toBe(5);
    expect(active.expired).toBe(false);

    const expired = resolveEffectivePlan('elite', { expiresAtMs: now - 5000, source: 'admin' }, now);
    expect(expired.tier).toBe('free');
    expect(expired.maxCharacters).toBe(1);
    expect(expired.expired).toBe(true);
  });

  it('normalizes and validates promo code formats strictly', () => {
    expect(normalizePromoCode('  discord_pro-25 ')).toBe('DISCORD_PRO-25');
    expect(isValidPromoCodeFormat('DISCORDPRO')).toBe(true);
    expect(isValidPromoCodeFormat('ab')).toBe(false);
    expect(isValidPromoCodeFormat('BAD CODE!')).toBe(false);
  });

  it('enforces 7-day self-service and 180-day admin refund windows accurately', () => {
    const now = 1_700_000_000_000;
    expect(REFUND_SELF_SERVICE_DAYS).toBe(7);
    expect(REFUND_MP_MAX_DAYS).toBe(180);

    const paid6DaysAgo = now - 6 * DAY_MS;
    const paid10DaysAgo = now - 10 * DAY_MS;
    const paid190DaysAgo = now - 190 * DAY_MS;

    expect(computeRefundDeadlineMs(paid6DaysAgo, REFUND_SELF_SERVICE_DAYS)).toBe(
      paid6DaysAgo + 7 * DAY_MS,
    );
    expect(computeRefundDeadlineMs(null, 7)).toBeNull();
    expect(isWithinRefundWindow(paid6DaysAgo, REFUND_SELF_SERVICE_DAYS, now)).toBe(true);
    expect(isWithinRefundWindow(paid10DaysAgo, REFUND_SELF_SERVICE_DAYS, now)).toBe(false);
    expect(isWithinRefundWindow(paid10DaysAgo, REFUND_MP_MAX_DAYS, now)).toBe(true);
    expect(isWithinRefundWindow(paid190DaysAgo, REFUND_MP_MAX_DAYS, now)).toBe(false);
    expect(isWithinRefundWindow(null, REFUND_MP_MAX_DAYS, now)).toBe(false);
  });

  it('subtracts only refunded order days, downgrades at zero, and preserves elite on older pro refund', () => {
    const now = 1_700_000_000_000;

    // Stacked 60 days Pro, refunding 30 days -> 30 days Pro left
    const stacked = computeRefundPlanAdjustment({
      currentTier: 'pro',
      currentExpiresAtMs: now + 60 * DAY_MS,
      refundedTier: 'pro',
      refundedDurationDays: 30,
      nowMs: now,
    });
    expect(stacked.shouldUpdatePlan).toBe(true);
    expect(stacked.nextTier).toBe('pro');
    expect(stacked.nextExpiresAtMs).toBe(now + 30 * DAY_MS);
    expect(stacked.remainingDaysAfter).toBe(30);

    // 25 days left, refunding 30 days -> downgrades to free
    const downgraded = computeRefundPlanAdjustment({
      currentTier: 'pro',
      currentExpiresAtMs: now + 25 * DAY_MS,
      refundedTier: 'pro',
      refundedDurationDays: 30,
      nowMs: now,
    });
    expect(downgraded.shouldUpdatePlan).toBe(true);
    expect(downgraded.nextTier).toBe('free');
    expect(downgraded.nextExpiresAtMs).toBeNull();
    expect(downgraded.remainingDaysAfter).toBe(0);

    // User upgraded to elite, refunding an older pro order leaves elite untouched
    const upgraded = computeRefundPlanAdjustment({
      currentTier: 'elite',
      currentExpiresAtMs: now + 30 * DAY_MS,
      refundedTier: 'pro',
      refundedDurationDays: 30,
      nowMs: now,
    });
    expect(upgraded.shouldUpdatePlan).toBe(false);
    expect(upgraded.nextTier).toBe('elite');
    expect(upgraded.nextExpiresAtMs).toBe(now + 30 * DAY_MS);
  });
});

describe('Mercado Pago Orders API helpers', () => {
  it('validates order IDs, paid statuses, and normalizes Orders API payloads', () => {
    expect(isValidMercadoPagoOrderId('ORD01JABC123456')).toBe(true);
    expect(isValidMercadoPagoOrderId('../evil')).toBe(false);
    expect(isMercadoPagoOrderPaid('processed', 'accredited')).toBe(true);
    expect(isMercadoPagoOrderPaid('action_required', 'waiting_transfer')).toBe(false);

    const normalized = normalizeMercadoPagoOrder({
      id: 'ORD01TEST',
      status: 'action_required',
      total_amount: '14.90',
      currency: 'BRL',
      external_reference: 'thl_pro_30d_abc',
      transactions: {
        payments: [
          {
            status: 'action_required',
            status_detail: 'waiting_transfer',
            payment_method: {
              qr_code: '000201PIXCODE',
              qr_code_base64: 'QUJDRA==',
            },
            date_of_expiration: '2026-12-28T20:00:00.000Z',
          },
        ],
      },
    });

    expect(normalized.orderId).toBe('ORD01TEST');
    expect(normalized.amountBrl).toBe(14.9);
    expect(normalized.paid).toBe(false);
    expect(normalized.closed).toBe(false);
    expect(normalized.cancelable).toBe(true);
    expect(normalized.inferredTier).toBe('pro');
    expect(normalized.inferredDurationDays).toBe(30);
    expect(normalized.qrCode).toBe('000201PIXCODE');
    expect(normalized.qrCodeBase64).toBe('QUJDRA==');

    expect(isMercadoPagoOrderClosed('canceled')).toBe(true);
    expect(isMercadoPagoOrderClosed('expired')).toBe(true);
    expect(isMercadoPagoOrderClosed('action_required')).toBe(false);
    expect(isMercadoPagoOrderCancelable('action_required')).toBe(true);
    expect(isMercadoPagoOrderCancelable('processed')).toBe(false);

    expect(parseExternalReferenceMeta('thl_elite_365d_abc123')).toEqual({
      tier: 'elite',
      durationDays: 365,
      userId: null,
    });
    expect(
      parseExternalReferenceMeta('thl_pro_30d_AbCdEfGhIjKlMnOpQrSt1234_a1b2c3d4'),
    ).toEqual({
      tier: 'pro',
      durationDays: 30,
      userId: 'AbCdEfGhIjKlMnOpQrSt1234',
    });
    expect(parseExternalReferenceMeta('custom_ref')).toEqual({
      tier: null,
      durationDays: null,
      userId: null,
    });
  });

  it('verifies webhook HMAC signatures with constant-time equality and rejects tampering', () => {
    const secret = 'test-webhook-secret';
    const dataId = 'ORD01WEBHOOK';
    const requestId = 'req-123';
    const ts = '1700000000';
    const manifest = `id:${dataId.toLowerCase()};request-id:${requestId};ts:${ts};`;
    const v1 = createHmac('sha256', secret).update(manifest).digest('hex');

    expect(
      verifyMercadoPagoWebhookSignature({
        xSignature: `ts=${ts},v1=${v1}`,
        xRequestId: requestId,
        dataId,
        secret,
      }),
    ).toBe(true);

    expect(
      verifyMercadoPagoWebhookSignature({
        xSignature: `ts=${ts},v1=${v1.slice(0, -1)}${v1.endsWith('0') ? '1' : '0'}`,
        xRequestId: requestId,
        dataId,
        secret,
      }),
    ).toBe(false);

    expect(
      verifyMercadoPagoWebhookSignature({
        xSignature: null,
        xRequestId: requestId,
        dataId,
        secret,
      }),
    ).toBe(false);
  });
});
