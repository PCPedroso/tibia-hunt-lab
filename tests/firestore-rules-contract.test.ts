import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_POTIONS } from '@/lib/potions';
import { DEFAULT_COMBAT_STATS } from '@/lib/spells';
import { characterFromCombatStats } from '@/lib/characters';
import { buildActiveCombatSimPayload, createDemoRealReport } from '@/lib/realReports';
import {
  sanitizeCharacterProfile,
  sanitizeSavedSimulation,
  sanitizeUiPrefs,
  sanitizeWorkspacePayload,
  type HuntSimPayload,
  type SuppliesSimPayload,
} from '@/lib/firebase/workspaceSync';

const RULES_PATH = path.resolve(process.cwd(), 'firestore.rules');
const SPEC_PATH = path.resolve(process.cwd(), 'security_spec.md');

const WORKSPACE_ROOT_KEYS = [
  'ownerId',
  'potions',
  'combatStats',
  'uiPrefs',
  'activeCharacterSlot',
  'createdAt',
  'updatedAt',
];

const CHARACTER_KEYS = [
  'ownerId',
  'slotIndex',
  'name',
  'serverPreset',
  'vocation',
  'level',
  'magicLevel',
  'meleeSkill',
  'distanceSkill',
  'weaponAttack',
  'knightWeaponMode',
  'knightWeaponElement',
  'critChancePct',
  'critExtraDmgPct',
  'wheelBonusPct',
  'serverMultiplierPct',
  'referenceManaPotionId',
  'createdAt',
  'updatedAt',
];

const SAVED_SIM_ROOT_KEYS = [
  'ownerId',
  'tool',
  'slotIndex',
  'title',
  'characterSlotId',
  'characterName',
  'summaryMetric',
  'payload',
  'createdAt',
  'updatedAt',
];

const SUPPLIES_PAYLOAD_KEYS = [
  'calcPotionId',
  'calcQty',
  'priceSource',
  'customUnitPrice',
  'capMode',
  'capOz',
  'huntHours',
  'targetPoints',
  'simPotionAId',
  'simPotionBId',
];

const HUNT_PAYLOAD_REQUIRED_KEYS = [
  'presetId',
  'huntName',
  'vocation',
  'grossXpPerHourKk',
  'grossLootPerHourGp',
  'extraCostPerHourGp',
  'huntMinutes',
  'availableCapOz',
  'supplyPotionId',
  'rotationCostPerHourGp',
  'dpsAoe',
  'netProfitPerHourGp',
  'costPer1kkXpGp',
];

const HUNT_PAYLOAD_ALLOWED_KEYS = [
  ...HUNT_PAYLOAD_REQUIRED_KEYS,
  'linkedCombatSimId',
];

function hasNoUndefinedValues(value: unknown): boolean {
  if (value === undefined) return false;
  if (Array.isArray(value)) return value.every(hasNoUndefinedValues);
  if (value !== null && typeof value === 'object') {
    return Object.values(value).every(hasNoUndefinedValues);
  }
  return true;
}

describe('firestore.rules structural & payload contract', () => {
  const rulesText = fs.readFileSync(RULES_PATH, 'utf8');
  const specText = fs.readFileSync(SPEC_PATH, 'utf8');

  it('enforces global default-deny, verified email gate, and admin-hardened user/subscription access', () => {
    expect(rulesText).toContain("rules_version = '2';");
    expect(rulesText).toMatch(/match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
    expect(rulesText).toContain('request.auth.token.email_verified == true');
    expect(rulesText).toContain('data.email.lower() == authEmail()');
    expect(rulesText).toMatch(/match \/users\/\{userId\}[\s\S]*?allow list: if isAdmin\(\);/);
    expect(rulesText).toMatch(
      /match \/subscription\/\{planId\}[\s\S]*?allow list: if false;[\s\S]*?allow delete: if false;/,
    );
    expect(rulesText).toContain("isRootAdminEmail(email)");
    expect(rulesText).toContain("return email in ['pclpedroso@gmail.com', 'pclpmarketing@gmail.com'];");
    expect(rulesText).toContain('targetUserExistsAndNonRoot(userId)');
    expect(rulesText).toContain("data.tier == 'visitor' && data.maxCharacters == 0 && data.maxSimsPerTool == 0");
  });

  it('defines immutable root-admin deletion locks, email plan grants, and append-only audit logs', () => {
    expect(rulesText).toMatch(/match \/admin_emails\/\{emailId\}[\s\S]*?allow delete: if isAdmin\(\) &&[\s\S]*?!isRootAdminEmail\(emailId\);/);
    expect(rulesText).toMatch(/match \/plan_grants\/\{emailId\}[\s\S]*?\(!isRootAdminEmail\(emailId\) \|\| authEmail\(\) == emailId\)/);
    expect(rulesText).toMatch(/match \/admin_audit_logs\/\{logId\}[\s\S]*?allow update, delete: if false;/);
  });

  it('enforces server-time plan expiration and atomic Discord promo code redemptions', () => {
    expect(rulesText).toContain('data.expiresAt > request.time');
    expect(rulesText).toContain('function activeTierFromPlanData(data)');
    expect(rulesText).toContain('function isValidPromoSubscriptionWrite(userId, data)');
    expect(rulesText).toMatch(/match \/promo_codes\/\{code\}[\s\S]*?allow list: if isAdmin\(\);/);
    expect(rulesText).toMatch(/match \/promo_redemptions\/\{redemptionId\}[\s\S]*?allow update, delete: if false;/);
    expect(rulesText).toContain("duration.value(incoming().durationDays, 'd')");
  });

  it('scopes the payment bot strictly to Pix fulfillment and excludes it from admin privileges', () => {
    expect(rulesText).toContain("request.auth.uid == 'nLCCfISOnQcCbxYdsFB1h4gQPAD2'");
    expect(rulesText).not.toMatch(/function isAdmin\(\)\s*\{[^}]*isPaymentBot/);
    expect(rulesText).toMatch(/match \/pix_orders\/\{orderId\}[\s\S]*?existing\(\)\.activatedAt == null/);
    expect(rulesText).toContain('existing().refundedAt == null');
    expect(rulesText).toContain("'refundedAt', 'refundedBy', 'refundReason'");
    expect(rulesText).toContain("incoming().activatedBy == 'bot:mercadopago_pix'");
    expect(rulesText).toContain("incoming().refundedBy == 'bot:mercadopago_pix'");
    expect(rulesText).toContain("incoming().updatedBy == 'bot:mercadopago_pix'");
    expect(rulesText).toContain("incoming().source == 'mercadopago_pix'");
    expect(rulesText).toContain("'refund_pix_order'");
    expect(rulesText).toContain("(!('refundedAt' in existing()) || existing().refundedAt == null)");
    expect(rulesText).toContain('incoming().refundedAt == request.time');
    expect(rulesText).toMatch(/match \/pix_orders\/\{orderId\}[\s\S]*?resource\.data\.ownerId == request\.auth\.uid/);
    expect(rulesText).toContain("incoming().tier == 'free'");
    expect(rulesText).toContain('match /support_tickets/{ticketId}');
    expect(rulesText).toContain("data.category == 'refund_failure'");
  });

  it('supports all 4 simulation tools including reports and enforces plan-gated slot IDs', () => {
    expect(rulesText).toContain('^(supplies|combat|hunt|reports)_([1-9]|[1-9][0-9]|100)$');
    expect(rulesText).toContain('^(supplies|combat|hunt|reports)_1$');
    expect(rulesText).toContain('let tier = planTier(userId);');
    expect(rulesText).toContain('incoming().createdAt == request.time');
    expect(rulesText).toContain('incoming().updatedAt == request.time');
    expect(rulesText).toContain('incoming().ownerId == existing().ownerId');
    expect(rulesText).toContain('incoming().createdAt == existing().createdAt');
  });

  it('uses lean expression-safe rules for combat and reports payloads', () => {
    expect(rulesText).toContain('function isValidCombatSimPayload(p)');
    expect(rulesText).toContain('function isValidReportSimPayload(p)');
    expect(rulesText).toContain('function isValidWorkspaceState(data)');
    // Ensure linkedCombatSnapshot inside reports stays lean to stay under ~1000 expressions
    expect(rulesText).toContain('p.linkedCombatSnapshot.size() <= 30');
  });

  it('documents the adversarial Dirty Dozen+ test vectors in security_spec.md', () => {
    expect(specText).toContain('Adversarial Payloads');
    expect(specText).toContain('PERMISSION_DENIED');
    expect(specText).toContain('Free Tier Character Bypass');
    expect(specText).toContain('Free Tier Simulation Bypass');
  });

  it('produces workspace payloads matching isValidWorkspaceState keys and bounds', () => {
    const clean = sanitizeWorkspacePayload({
      potions: DEFAULT_POTIONS,
      combatStats: DEFAULT_COMBAT_STATS,
      uiPrefs: sanitizeUiPrefs(undefined),
      activeCharacterSlot: 'slot_1',
    });

    const wireDoc = {
      ownerId: 'u1',
      potions: clean.potions,
      combatStats: clean.combatStats,
      uiPrefs: clean.uiPrefs,
      activeCharacterSlot: clean.activeCharacterSlot,
      createdAt: 'TS',
      updatedAt: 'TS',
    };

    expect(hasNoUndefinedValues(wireDoc)).toBe(true);
    expect(Object.keys(wireDoc).every((k) => WORKSPACE_ROOT_KEYS.includes(k))).toBe(true);
    expect(wireDoc.potions.length).toBeGreaterThanOrEqual(1);
    expect(wireDoc.potions.length).toBeLessThanOrEqual(40);
    expect(/^(slot_([1-9]|1[0-5])|local)$/.test(wireDoc.activeCharacterSlot!)).toBe(true);
  });

  it('produces character documents matching exact isValidCharacterProfile keys and slotId format', () => {
    const char = sanitizeCharacterProfile(
      characterFromCombatStats(DEFAULT_COMBAT_STATS, 'rubinot', 3, 'Sorcerer #3'),
    );
    const { slotId, ...rest } = char;
    const wireDoc = {
      ownerId: 'u1',
      ...rest,
      createdAt: 'TS',
      updatedAt: 'TS',
    };

    expect(hasNoUndefinedValues(wireDoc)).toBe(true);
    expect(Object.keys(wireDoc).sort()).toEqual([...CHARACTER_KEYS].sort());
    expect(slotId).toBe(`slot_${wireDoc.slotIndex}`);
    expect(/^slot_([1-9]|1[0-5])$/.test(slotId)).toBe(true);
  });

  it('produces saved simulations matching firestore.rules schemas across all 4 tools', () => {
    const suppliesPayload: SuppliesSimPayload = {
      calcPotionId: 'great-mana-potion',
      calcQty: 600,
      priceSource: 'npc',
      customUnitPrice: -1,
      capMode: 'by-cap',
      capOz: 3200,
      huntHours: 2,
      targetPoints: 100_000,
      simPotionAId: 'mana-potion',
      simPotionBId: 'great-mana-potion',
    };

    const combatPayload = buildActiveCombatSimPayload(
      DEFAULT_POTIONS,
      DEFAULT_COMBAT_STATS,
      true,
    );

    const huntPayload: HuntSimPayload = {
      presetId: 'asura-mirror',
      huntName: 'Asura Mirror',
      vocation: 'ms',
      grossXpPerHourKk: 5.4,
      grossLootPerHourGp: 980_000,
      extraCostPerHourGp: 110_000,
      huntMinutes: 120,
      availableCapOz: 3000,
      supplyPotionId: 'great-mana-potion',
      rotationCostPerHourGp: 180_000,
      dpsAoe: 4200,
      netProfitPerHourGp: 690_000,
      costPer1kkXpGp: 53_703,
      linkedCombatSimId: 'combat_1',
    };

    const reportPayload = createDemoRealReport();

    const cases = [
      { tool: 'supplies' as const, slotIndex: 1, payload: suppliesPayload },
      { tool: 'combat' as const, slotIndex: 2, payload: combatPayload },
      { tool: 'hunt' as const, slotIndex: 3, payload: huntPayload },
      { tool: 'reports' as const, slotIndex: 4, payload: reportPayload },
    ];

    for (const c of cases) {
      const clean = sanitizeSavedSimulation({
        simId: `${c.tool}_${c.slotIndex}`,
        tool: c.tool,
        slotIndex: c.slotIndex,
        title: `Test ${c.tool}`,
        characterSlotId: 'slot_1',
        characterName: 'MS Principal',
        summaryMetric: 'metric',
        payload: c.payload,
      });

      const wireDoc = {
        ownerId: 'u1',
        tool: clean.tool,
        slotIndex: clean.slotIndex,
        title: clean.title,
        characterSlotId: clean.characterSlotId,
        characterName: clean.characterName,
        summaryMetric: clean.summaryMetric,
        payload: clean.payload,
        createdAt: 'TS',
        updatedAt: 'TS',
      };

      expect(hasNoUndefinedValues(wireDoc)).toBe(true);
      expect(Object.keys(wireDoc).sort()).toEqual([...SAVED_SIM_ROOT_KEYS].sort());
      expect(/^(supplies|combat|hunt|reports)_([1-9]|[1-9][0-9]|100)$/.test(clean.simId)).toBe(true);
      expect(clean.simId).toBe(`${wireDoc.tool}_${wireDoc.slotIndex}`);

      const payloadKeys = Object.keys(wireDoc.payload);
      if (c.tool === 'supplies') {
        expect(payloadKeys.sort()).toEqual([...SUPPLIES_PAYLOAD_KEYS].sort());
      } else if (c.tool === 'hunt') {
        expect(HUNT_PAYLOAD_REQUIRED_KEYS.every((k) => payloadKeys.includes(k))).toBe(true);
        expect(payloadKeys.every((k) => HUNT_PAYLOAD_ALLOWED_KEYS.includes(k))).toBe(true);
      } else if (c.tool === 'combat') {
        expect(payloadKeys.length).toBeLessThanOrEqual(30);
        for (const req of [
          'rotationMode',
          'aoeTargets',
          'dpsAoe',
          'totalGpPerHour',
          'elementSensitivities',
          'rotationIds',
          'runePrices',
        ]) {
          expect(payloadKeys).toContain(req);
        }
      } else if (c.tool === 'reports') {
        expect(payloadKeys.length).toBeLessThanOrEqual(60);
        for (const req of [
          'id',
          'title',
          'sourceFormat',
          'durationSeconds',
          'killedMonsters',
          'lootedItems',
          'createdAtMs',
        ]) {
          expect(payloadKeys).toContain(req);
        }
      }
    }
  });
});
