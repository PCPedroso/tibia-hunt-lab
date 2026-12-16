import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from 'firebase/auth';
import { DEFAULT_POTIONS, type PotionItem } from '@/lib/potions';
import { DEFAULT_COMBAT_STATS } from '@/lib/spells';
import { DEFAULT_FREE_PLAN, PLAN_LIMITS } from '@/lib/plans';
import { characterFromCombatStats } from '@/lib/characters';
import { createDemoRealReport } from '@/lib/realReports';

const firestoreMocks = vi.hoisted(() => ({
  collection: vi.fn((_db, ...segments: string[]) => ({ path: segments.join('/') })),
  doc: vi.fn((_db, ...segments: string[]) => ({ path: segments.join('/') })),
  query: vi.fn((ref, ...clauses: unknown[]) => ({ ref, clauses })),
  where: vi.fn((field: string, op: string, val: unknown) => ({ field, op, val })),
  limit: vi.fn((n: number) => ({ limit: n })),
  getDoc: vi.fn(),
  getDocs: vi.fn(),
  setDoc: vi.fn(),
  updateDoc: vi.fn(),
  deleteDoc: vi.fn(),
  onSnapshot: vi.fn(),
  serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP'),
}));

vi.mock('firebase/firestore', () => firestoreMocks);

vi.mock('@/lib/firebase/client', () => ({
  db: { __mockDb: true },
  auth: {
    currentUser: {
      uid: 'user-123',
      email: 'hunter@example.com',
      emailVerified: true,
      isAnonymous: false,
      tenantId: null,
      providerData: [{ providerId: 'google.com', email: 'hunter@example.com' }],
    },
  },
}));

import { OperationType, handleFirestoreError } from '@/lib/firebase/errors';
import {
  deleteCharacterSlot,
  deleteSimulationSlot,
  ensureUserProfile,
  extractCombatCharacterSnapshot,
  fetchUserPlan,
  sanitizeCharacterProfile,
  sanitizeCombatStats,
  sanitizePotions,
  sanitizeSavedSimulation,
  sanitizeUiPrefs,
  sanitizeWorkspacePayload,
  saveCharacterSlot,
  saveSimulationSlot,
  saveWorkspaceToCloud,
  serializeWorkspacePayload,
  syncWorkspaceOnLogin,
  type SavedSimulation,
  type WorkspacePayload,
} from '@/lib/firebase/workspaceSync';

function makeMockUser(overrides: Partial<User> = {}): User {
  return {
    uid: 'user-123',
    displayName: 'Test Hunter',
    email: 'hunter@example.com',
    photoURL: 'https://example.com/avatar.png',
    emailVerified: true,
    ...overrides,
  } as User;
}

describe('lib/firebase/errors & workspaceSync', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('handleFirestoreError', () => {
    it('throws serialized FirestoreErrorInfo containing auth context and path', () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      let thrown: Error | null = null;
      try {
        handleFirestoreError(
          new Error('Missing or insufficient permissions.'),
          OperationType.UPDATE,
          'users/user-123/workspace/state',
        );
      } catch (e) {
        thrown = e as Error;
      }

      expect(thrown).not.toBeNull();
      const parsed = JSON.parse(thrown!.message);
      expect(parsed.error).toBe('Missing or insufficient permissions.');
      expect(parsed.operationType).toBe('update');
      expect(parsed.path).toBe('users/user-123/workspace/state');
      expect(parsed.authInfo.userId).toBe('user-123');
      expect(parsed.authInfo.emailVerified).toBe(true);
      errSpy.mockRestore();
    });
  });

  describe('sanitizers & bounds enforcement', () => {
    it('sanitizes potions, omits undefined optional fields, and caps array length at 40', () => {
      const oversized: PotionItem[] = Array.from({ length: 45 }, (_, i) => ({
        id: `custom-${i}`,
        name: `Custom ${i}`,
        shortName: `C${i}`,
        category: i === 0 ? ('invalid' as unknown as PotionItem['category']) : 'mana',
        minLevel: i === 0 ? 99_999 : 50,
        vocations: ['Sorcerer'],
        vocationTags: ['mage'],
        priceGp: -20,
        manaMin: 100,
        manaMax: 200,
        hpMin: 0,
        hpMax: 0,
        weightOz: 3.1,
        notes: i === 0 ? '   ' : undefined,
        isCustom: true,
      }));

      const clean = sanitizePotions(oversized);
      expect(clean).toHaveLength(40);
      expect(clean[0].category).toBe('mana');
      expect(clean[0].minLevel).toBe(5000);
      expect(clean[0].priceGp).toBe(0);
      expect('notes' in clean[0]).toBe(false);
    });

    it('clamps combatStats, uiPrefs, and activeCharacterSlot cleanly', () => {
      const clean = sanitizeWorkspacePayload({
        potions: DEFAULT_POTIONS,
        combatStats: {
          ...DEFAULT_COMBAT_STATS,
          vocation: 'invalid' as unknown as WorkspacePayload['combatStats']['vocation'],
          level: 99999,
          critChancePct: 250,
          monsterMitigationPct: -5,
          serverMultiplierPct: 0,
        },
        uiPrefs: {
          theme: 'unknown' as unknown as WorkspacePayload['uiPrefs']['theme'],
          serverPreset: 'invalid' as unknown as WorkspacePayload['uiPrefs']['serverPreset'],
          animatedCover: 'yes' as unknown as boolean,
          sidebarCollapsed: true,
          locale: 'fr-FR' as unknown as WorkspacePayload['uiPrefs']['locale'],
        },
        activeCharacterSlot: 'slot_99',
      });

      expect(clean.combatStats.vocation).toBe('ms');
      expect(clean.combatStats.level).toBe(5000);
      expect(clean.combatStats.critChancePct).toBe(100);
      expect(clean.combatStats.monsterMitigationPct).toBe(0);
      expect(clean.combatStats.serverMultiplierPct).toBe(1);
      expect(clean.uiPrefs).toEqual({
        theme: 'obsidian-gold',
        serverPreset: 'global',
        animatedCover: true,
        sidebarCollapsed: true,
        locale: 'pt-BR',
      });
      expect(clean.activeCharacterSlot).toBe('slot_1');
      expect(() => JSON.parse(serializeWorkspacePayload(clean))).not.toThrow();
    });

    it('sanitizes CharacterProfile and extracts CombatCharacterSnapshot', () => {
      const rawChar = characterFromCombatStats(DEFAULT_COMBAT_STATS, 'rubinot', 20, '  Long Name '.repeat(6));
      const cleanChar = sanitizeCharacterProfile(rawChar);
      expect(cleanChar.slotIndex).toBe(15);
      expect(cleanChar.slotId).toBe('slot_15');
      expect(cleanChar.name.length).toBeLessThanOrEqual(40);

      const snapshot = extractCombatCharacterSnapshot(sanitizeCombatStats(DEFAULT_COMBAT_STATS));
      expect(Object.keys(snapshot)).toHaveLength(13);
      expect(snapshot.vocation).toBe('ms');
    });

    it('sanitizes all 4 simulation tool payloads without leaving undefined values', () => {
      const suppliesSim = sanitizeSavedSimulation({
        simId: 'supplies_999',
        tool: 'supplies',
        slotIndex: 500,
        title: '   ',
        characterSlotId: 'bad_slot',
        characterName: 'Mage',
        summaryMetric: '0.560 gp/mana',
        payload: {
          calcPotionId: 'great-mana-potion',
          calcQty: 600,
          priceSource: 'market',
          customUnitPrice: -50,
          capMode: 'by-cap',
          capOz: 0,
          huntHours: 500,
          targetPoints: 50_000,
          simPotionAId: 'mana-potion',
          simPotionBId: 'great-mana-potion',
        },
      });
      expect(suppliesSim.simId).toBe('supplies_100');
      expect(suppliesSim.slotIndex).toBe(100);
      expect(suppliesSim.characterSlotId).toBe('slot_1');
      expect(suppliesSim.title).toBe('Sim #100');

      const report = createDemoRealReport();
      report.analyserExtra!.damageByElement.Earth = 0; // should be stripped when <= 0
      const reportSim = sanitizeSavedSimulation({
        simId: 'reports_1',
        tool: 'reports',
        slotIndex: 1,
        title: report.title,
        characterSlotId: 'slot_1',
        characterName: 'RP Main',
        summaryMetric: '18kk/h',
        payload: report,
      });
      expect(reportSim.simId).toBe('reports_1');
      const serialized = JSON.stringify(reportSim);
      expect(serialized).not.toContain('"undefined"');
    });
  });

  describe('analyserExtra fields read from a screenshot (ADR-11)', () => {
    it('keeps the Loot/Input Analyser fields, rounds them and clamps invalid values', () => {
      const report = createDemoRealReport();
      report.analyserExtra = {
        ...report.analyserExtra!,
        sourceMode: 'ocr',
        lootGoldValue: 82_900.4,
        lootPerHour: 292_301,
        damageReceivedTotal: 139_709,
        maxDamageReceivedDps: 704,
      };
      const sim = sanitizeSavedSimulation({
        simId: 'reports_2',
        tool: 'reports',
        slotIndex: 2,
        title: report.title,
        characterSlotId: 'slot_1',
        characterName: 'RP Main',
        summaryMetric: '1kk/h',
        payload: report,
      });
      const extra = (sim.payload as typeof report).analyserExtra!;
      expect(extra.sourceMode).toBe('ocr');
      expect(extra.lootGoldValue).toBe(82_900);
      expect(extra.lootPerHour).toBe(292_301);
      expect(extra.damageReceivedTotal).toBe(139_709);
      expect(extra.maxDamageReceivedDps).toBe(704);

      const bad = createDemoRealReport();
      bad.analyserExtra = {
        ...bad.analyserExtra!,
        lootGoldValue: -5,
        lootPerHour: Number.NaN,
        damageReceivedTotal: 1e15,
        maxDamageReceivedDps: Number.POSITIVE_INFINITY,
      };
      const badSim = sanitizeSavedSimulation({
        simId: 'reports_3',
        tool: 'reports',
        slotIndex: 3,
        title: bad.title,
        characterSlotId: 'slot_1',
        characterName: 'RP Main',
        summaryMetric: '1kk/h',
        payload: bad,
      });
      const badExtra = (badSim.payload as typeof bad).analyserExtra!;
      expect(badExtra.lootGoldValue).toBe(0);
      expect(badExtra.lootPerHour).toBeUndefined();
      expect(badExtra.damageReceivedTotal).toBe(100_000_000_000);
      expect(badExtra.maxDamageReceivedDps).toBeUndefined();
    });
  });

  describe('Firestore async operations (mocked SDK)', () => {
    it('ensureUserProfile creates doc when missing and updates only changed profile fields', async () => {
      const user = makeMockUser();
      firestoreMocks.getDoc.mockResolvedValueOnce({ exists: () => false });
      await ensureUserProfile(user);
      expect(firestoreMocks.setDoc).toHaveBeenCalledTimes(1);

      firestoreMocks.getDoc.mockResolvedValueOnce({
        exists: () => true,
        data: () => ({
          displayName: 'Old Name',
          email: 'hunter@example.com',
          photoURL: 'https://example.com/avatar.png',
        }),
      });
      await ensureUserProfile(user);
      expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);
    });

    it('fetchUserPlan returns free when missing and maps pro/elite tiers', async () => {
      firestoreMocks.getDoc.mockResolvedValueOnce({ exists: () => false });
      expect(await fetchUserPlan('user-123')).toEqual(DEFAULT_FREE_PLAN);

      firestoreMocks.getDoc.mockResolvedValueOnce({
        exists: () => true,
        data: () => ({ tier: 'pro' }),
      });
      expect(await fetchUserPlan('user-123')).toEqual(PLAN_LIMITS.pro);

      firestoreMocks.getDoc.mockResolvedValueOnce({
        exists: () => true,
        data: () => ({ tier: 'unknown-tier' }),
      });
      expect(await fetchUserPlan('user-123')).toEqual(DEFAULT_FREE_PLAN);
    });

    it('syncWorkspaceOnLogin creates workspace state when missing and merges dirty local stats when present', async () => {
      const user = makeMockUser();
      const localSnapshot: WorkspacePayload = {
        potions: DEFAULT_POTIONS,
        combatStats: { ...DEFAULT_COMBAT_STATS, level: 420 },
        uiPrefs: sanitizeUiPrefs({ theme: 'midnight-slate' }),
        activeCharacterSlot: 'slot_1',
      };

      // Case 1: workspace doc does not exist yet
      firestoreMocks.getDoc
        .mockResolvedValueOnce({
          exists: () => true,
          data: () => ({
            displayName: user.displayName,
            email: user.email,
            photoURL: user.photoURL,
          }),
        })
        .mockResolvedValueOnce({ exists: () => false });

      const created = await syncWorkspaceOnLogin(user, {
        snapshot: localSnapshot,
        hasLocalPotions: false,
        hasLocalStats: true,
        hasLocalPrefs: true,
        lastSyncedUid: null,
        dirtyInSession: { potions: false, stats: true, prefs: true },
      });

      expect(created.source).toBe('created-from-local');
      expect(firestoreMocks.setDoc).toHaveBeenCalledWith(
        { path: 'users/user-123/workspace/state' },
        expect.objectContaining({
          ownerId: 'user-123',
          activeCharacterSlot: 'slot_1',
          createdAt: 'SERVER_TIMESTAMP',
          updatedAt: 'SERVER_TIMESTAMP',
        }),
      );

      // Case 2: workspace doc exists with defaults; dirty local level 420 overrides remote
      vi.clearAllMocks();
      firestoreMocks.getDoc
        .mockResolvedValueOnce({
          exists: () => true,
          data: () => ({
            displayName: user.displayName,
            email: user.email,
            photoURL: user.photoURL,
          }),
        })
        .mockResolvedValueOnce({
          exists: () => true,
          data: () => ({
            potions: DEFAULT_POTIONS,
            combatStats: DEFAULT_COMBAT_STATS,
            uiPrefs: sanitizeUiPrefs(undefined),
            activeCharacterSlot: 'slot_1',
          }),
        });

      const merged = await syncWorkspaceOnLogin(user, {
        snapshot: localSnapshot,
        hasLocalPotions: false,
        hasLocalStats: true,
        hasLocalPrefs: true,
        lastSyncedUid: 'user-123',
        dirtyInSession: { potions: false, stats: true, prefs: true },
      });

      expect(merged.source).toBe('merged');
      expect(merged.merged.combatStats.level).toBe(420);
      expect(merged.merged.uiPrefs.theme).toBe('midnight-slate');
      expect(firestoreMocks.updateDoc).toHaveBeenCalledTimes(1);
    });

    it('saves and deletes character slots, simulation slots, and workspace state', async () => {
      const char = characterFromCombatStats(DEFAULT_COMBAT_STATS, 'global', 1);
      await saveCharacterSlot('user-123', char, true);
      expect(firestoreMocks.setDoc).toHaveBeenCalledWith(
        { path: 'users/user-123/characters/slot_1' },
        expect.objectContaining({
          ownerId: 'user-123',
          slotIndex: 1,
          createdAt: 'SERVER_TIMESTAMP',
        }),
      );

      await saveCharacterSlot('user-123', char, false);
      expect(firestoreMocks.updateDoc).toHaveBeenCalledWith(
        { path: 'users/user-123/characters/slot_1' },
        expect.objectContaining({ updatedAt: 'SERVER_TIMESTAMP' }),
      );

      const sim: SavedSimulation = {
        simId: 'hunt_1',
        tool: 'hunt',
        slotIndex: 1,
        title: 'Asura',
        characterSlotId: 'slot_1',
        characterName: 'MS Principal',
        summaryMetric: '+700k/h',
        payload: {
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
        },
      };
      await saveSimulationSlot('user-123', sim, true);
      expect(firestoreMocks.setDoc).toHaveBeenCalledWith(
        { path: 'users/user-123/simulations/hunt_1' },
        expect.objectContaining({
          ownerId: 'user-123',
          tool: 'hunt',
          slotIndex: 1,
        }),
      );

      await saveWorkspaceToCloud('user-123', {
        potions: DEFAULT_POTIONS,
        combatStats: DEFAULT_COMBAT_STATS,
        uiPrefs: sanitizeUiPrefs(undefined),
      });
      expect(firestoreMocks.updateDoc).toHaveBeenCalledWith(
        { path: 'users/user-123/workspace/state' },
        expect.objectContaining({ activeCharacterSlot: 'slot_1' }),
      );

      await deleteCharacterSlot('user-123', 'slot_1');
      expect(firestoreMocks.deleteDoc).toHaveBeenCalledWith({
        path: 'users/user-123/characters/slot_1',
      });

      await deleteSimulationSlot('user-123', 'hunt_1');
      expect(firestoreMocks.deleteDoc).toHaveBeenCalledWith({
        path: 'users/user-123/simulations/hunt_1',
      });
    });
  });
});
