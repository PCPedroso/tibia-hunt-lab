import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from 'firebase/auth';
import { DEFAULT_FREE_PLAN, PLAN_LIMITS } from '@/lib/plans';

const firestoreMocks = vi.hoisted(() => ({
  collection: vi.fn((_db, ...segments: string[]) => ({ path: segments.join('/') })),
  doc: vi.fn((_db, ...segments: string[]) => ({ path: segments.join('/') })),
  query: vi.fn((ref, ...clauses: unknown[]) => ({ ref, clauses })),
  orderBy: vi.fn((field: string, dir: string) => ({ field, dir })),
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
      uid: 'root-1',
      email: 'pclpedroso@gmail.com',
      emailVerified: true,
      isAnonymous: false,
      tenantId: null,
      providerData: [{ providerId: 'google.com', email: 'pclpedroso@gmail.com' }],
    },
  },
}));

import {
  ROOT_ADMIN_EMAILS,
  addAdminEmail,
  canModifyUserPlan,
  isRootAdminEmail,
  isValidEmailAddress,
  normalizeEmail,
  removeAdminEmail,
  resolveAdminAccess,
  revokePlanGrantByEmail,
  setUserPlanByEmail,
  syncUserSubscriptionFromGrants,
} from '@/lib/firebase/adminService';

function makeUser(overrides: Partial<User> = {}): User {
  return {
    uid: 'root-1',
    email: 'pclpedroso@gmail.com',
    emailVerified: true,
    displayName: 'Pedro',
    ...overrides,
  } as User;
}

describe('lib/firebase/adminService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('email normalization, root detection, and self-modification lock', () => {
    it('normalizes and validates email addresses safely', () => {
      expect(normalizeEmail('  PCLPedroso@Gmail.COM ')).toBe('pclpedroso@gmail.com');
      expect(isValidEmailAddress('user.name+1@domain.com')).toBe(true);
      expect(isValidEmailAddress('invalid-email')).toBe(false);
      expect(isValidEmailAddress('a/b@domain.com')).toBe(false);
    });

    it('identifies the two protected root admins case-insensitively', () => {
      expect(ROOT_ADMIN_EMAILS).toEqual([
        'pclpedroso@gmail.com',
        'pclpmarketing@gmail.com',
      ]);
      expect(isRootAdminEmail('PCLPEDROSO@GMAIL.COM')).toBe(true);
      expect(isRootAdminEmail('pclpmarketing@gmail.com')).toBe(true);
      expect(isRootAdminEmail('other-admin@gmail.com')).toBe(false);
      expect(isRootAdminEmail(null)).toBe(false);
    });

    it('enforces self-only level modification for root admins while allowing edits on regular users', () => {
      // Root admin #1 editing self -> allowed
      expect(
        canModifyUserPlan('pclpedroso@gmail.com', 'pclpedroso@gmail.com'),
      ).toBe(true);
      // Root admin #1 editing Root admin #2 -> blocked
      expect(
        canModifyUserPlan('pclpedroso@gmail.com', 'pclpmarketing@gmail.com'),
      ).toBe(false);
      // Root admin #2 editing Root admin #1 -> blocked
      expect(
        canModifyUserPlan('pclpmarketing@gmail.com', 'pclpedroso@gmail.com'),
      ).toBe(false);
      // Secondary admin editing Root admin -> blocked
      expect(
        canModifyUserPlan('helper@example.com', 'pclpedroso@gmail.com'),
      ).toBe(false);
      // Any admin editing regular user -> allowed
      expect(
        canModifyUserPlan('pclpedroso@gmail.com', 'player@example.com'),
      ).toBe(true);
    });
  });

  describe('resolveAdminAccess', () => {
    it('denies null or unverified users regardless of email', async () => {
      expect(await resolveAdminAccess(null)).toBe(false);
      expect(
        await resolveAdminAccess(
          makeUser({ email: 'pclpedroso@gmail.com', emailVerified: false }),
        ),
      ).toBe(false);
      expect(firestoreMocks.getDoc).not.toHaveBeenCalled();
    });

    it('authorizes verified root admins immediately and checks admin_emails for others', async () => {
      expect(
        await resolveAdminAccess(
          makeUser({ email: 'PCLPMarketing@gmail.com', emailVerified: true }),
        ),
      ).toBe(true);

      firestoreMocks.getDoc.mockResolvedValueOnce({ exists: () => true });
      expect(
        await resolveAdminAccess(
          makeUser({ email: 'staff@example.com', emailVerified: true }),
        ),
      ).toBe(true);
      expect(firestoreMocks.getDoc).toHaveBeenCalledWith({
        path: 'admin_emails/staff@example.com',
      });

      firestoreMocks.getDoc.mockResolvedValueOnce({ exists: () => false });
      expect(
        await resolveAdminAccess(
          makeUser({ email: 'normal@example.com', emailVerified: true }),
        ),
      ).toBe(false);
    });
  });

  describe('syncUserSubscriptionFromGrants', () => {
    it('syncs an email grant into users/{uid}/subscription/plan on login', async () => {
      const player = makeUser({
        uid: 'player-1',
        email: 'player@example.com',
        emailVerified: true,
      });

      firestoreMocks.getDoc
        .mockResolvedValueOnce({ exists: () => false })
        .mockResolvedValueOnce({
          exists: () => true,
          data: () => ({ tier: 'elite' }),
        });

      const plan = await syncUserSubscriptionFromGrants(player);
      expect(plan).toEqual({
        ...PLAN_LIMITS.elite,
        expired: false,
        expiresAtMs: null,
        promoCode: null,
        source: 'admin',
      });
      expect(firestoreMocks.setDoc).toHaveBeenCalledWith(
        { path: 'users/player-1/subscription/plan' },
        {
          ownerId: 'player-1',
          tier: 'elite',
          maxCharacters: 15,
          maxSimsPerTool: 100,
          source: 'admin',
          updatedAt: 'SERVER_TIMESTAMP',
        },
      );
    });

    it('falls back to existing subscription or default free when no grant exists', async () => {
      const player = makeUser({
        uid: 'player-2',
        email: 'player2@example.com',
        emailVerified: true,
      });

      firestoreMocks.getDoc
        .mockResolvedValueOnce({ exists: () => false })
        .mockResolvedValueOnce({ exists: () => false });

      expect(await syncUserSubscriptionFromGrants(player)).toEqual(DEFAULT_FREE_PLAN);
    });
  });

  describe('admin mutations & audit logging', () => {
    it('adds a non-root admin and writes an audit log', async () => {
      const actor = makeUser();
      firestoreMocks.getDoc.mockResolvedValueOnce({ exists: () => false });

      await addAdminEmail(actor, 'Mod@Example.com', 'Squad lead');

      expect(firestoreMocks.setDoc).toHaveBeenCalledWith(
        { path: 'admin_emails/mod@example.com' },
        expect.objectContaining({
          email: 'mod@example.com',
          addedBy: 'pclpedroso@gmail.com',
          note: 'Squad lead',
        }),
      );
      expect(firestoreMocks.setDoc).toHaveBeenCalledWith(
        expect.objectContaining({
          path: expect.stringMatching(/^admin_audit_logs\/log_/),
        }),
        expect.objectContaining({
          actorEmail: 'pclpedroso@gmail.com',
          action: 'add_admin',
          targetEmail: 'mod@example.com',
        }),
      );
    });

    it('never removes root admins and deletes non-root admins with audit log', async () => {
      const actor = makeUser();

      await expect(
        removeAdminEmail(actor, 'pclpmarketing@gmail.com'),
      ).rejects.toThrow('Root administrators cannot be removed.');
      expect(firestoreMocks.deleteDoc).not.toHaveBeenCalled();

      await removeAdminEmail(actor, 'mod@example.com');
      expect(firestoreMocks.deleteDoc).toHaveBeenCalledWith({
        path: 'admin_emails/mod@example.com',
      });
      expect(firestoreMocks.setDoc).toHaveBeenCalledWith(
        expect.objectContaining({
          path: expect.stringMatching(/^admin_audit_logs\/log_/),
        }),
        expect.objectContaining({
          action: 'remove_admin',
          targetEmail: 'mod@example.com',
        }),
      );
    });

    it('sets user plan tiers including visitor and blocks cross-root modification', async () => {
      const root1 = makeUser({ email: 'pclpedroso@gmail.com' });

      await expect(
        setUserPlanByEmail(root1, 'pclpmarketing@gmail.com', 'visitor'),
      ).rejects.toThrow('Root admin levels can only be self-modified.');

      firestoreMocks.getDoc.mockResolvedValueOnce({ exists: () => false });
      await setUserPlanByEmail(root1, 'guest@example.com', 'visitor', 'uid-guest', 'Trial ended');

      expect(firestoreMocks.setDoc).toHaveBeenCalledWith(
        { path: 'plan_grants/guest@example.com' },
        expect.objectContaining({
          email: 'guest@example.com',
          tier: 'visitor',
          updatedBy: 'pclpedroso@gmail.com',
        }),
      );
      expect(firestoreMocks.setDoc).toHaveBeenCalledWith(
        { path: 'users/uid-guest/subscription/plan' },
        expect.objectContaining({
          ownerId: 'uid-guest',
          tier: 'visitor',
          maxCharacters: 0,
          maxSimsPerTool: 0,
        }),
      );
    });

    it('revokes plan grants back to free while honoring root self-lock', async () => {
      const root1 = makeUser({ email: 'pclpedroso@gmail.com' });

      await expect(
        revokePlanGrantByEmail(root1, 'pclpmarketing@gmail.com'),
      ).rejects.toThrow('Root admin levels can only be self-modified.');

      await revokePlanGrantByEmail(root1, 'guest@example.com', 'uid-guest');
      expect(firestoreMocks.deleteDoc).toHaveBeenCalledWith({
        path: 'plan_grants/guest@example.com',
      });
      expect(firestoreMocks.setDoc).toHaveBeenCalledWith(
        { path: 'users/uid-guest/subscription/plan' },
        expect.objectContaining({
          ownerId: 'uid-guest',
          tier: 'free',
          maxCharacters: 1,
          maxSimsPerTool: 1,
        }),
      );
    });
  });
});
