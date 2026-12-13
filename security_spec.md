# Security Specification & Payload-First TDD (`security_spec.md`)

## 1. Data Invariants

1. **PII Isolation & Profile Integrity (`/users/{userId}`)**:
   - Every user profile document is strictly isolated to the verified Google account owner (`request.auth.uid == userId && request.auth.token.email_verified == true`) or verified administrators (`isAdmin()`).
   - Regular non-admin users cannot list `/users` or read another user's `/users/{otherUid}` document.
   - `email.lower()` in `/users/{userId}` must match the authenticated user's verified email (`authEmail()`) to prevent profile email spoofing.
   - `uid` and `createdAt` are immutable after document creation.

2. **Immutable Root Admins & Dynamic Admin Allowlist (`/admin_emails/{emailId}`)**:
   - Root admins `pclpedroso@gmail.com` and `pclpmarketing@gmail.com` always hold admin privileges (via verified email check `request.auth.token.email_verified == true && authEmail() in [...]`) and can **never** be removed from `/admin_emails/{emailId}` (`!isRootAdminEmail(emailId)`).
   - Non-admin users can only `get` their own email record (`/admin_emails/$(authEmail())`) to verify menu visibility, and cannot `list` or modify `/admin_emails`.
   - Only verified admins (`isAdmin()`) can list, add, or delete non-root admin email records.

3. **Subscription Tier & Root Self-Modification Lock (`/users/{userId}/subscription/plan` and `/plan_grants/{emailId}`)**:
   - Supported tiers are `visitor` (`0` characters, `0` sims/tool), `free` (`1` / `1`), `pro` (`5` / `25`), and `elite` (`15` / `100`).
   - Non-admin users cannot elevate their own tier unless a matching admin-created `/plan_grants/$(authEmail())` document exists with the exact target `tier`, and `maxCharacters` / `maxSimsPerTool` must match `PLAN_LIMITS[tier]`.
   - Root admins (`pclpedroso@gmail.com` and `pclpmarketing@gmail.com`) can **only** have their own tier (`plan_grants` and `users/{uid}/subscription/plan`) modified by themselves (`authEmail() == targetEmail` / `isOwner(userId)`). Even another root admin or added admin cannot change their tier.
   - Admins can update the tier of any non-root user (both existing `/users/{uid}` and pre-assigned emails in `/plan_grants/{emailId}`).
   - When missing, rules default to `free` tier (`slot_1` and `*_1` only).

4. **Immutable Admin Audit Log (`/admin_audit_logs/{logId}`)**:
   - Readable and creatable exclusively by `isAdmin()`, with `actorEmail == authEmail()` and `createdAt == request.time`.
   - Updates and deletes are unconditionally blocked (`allow update, delete: if false`).

5. **Master Gate & Workspace Ownership (`/users/{userId}/workspace/{workspaceId}`)**:
   - Only document ID `'state'` is permitted for single-user workspace persistence.
   - `ownerId == request.auth.uid` and lean schema validation stay strictly enforced.

6. **Indexed Character Slots (`/users/{userId}/characters/{slotId}`)**:
   - Document IDs are strictly indexed `slot_1..slot_15` and must match `'slot_' + string(data.slotIndex)`.
   - Reads are allowed to owner or `isAdmin()` (for quota inspection); writes remain strictly owner-only and gated by `planTier(userId)`.

7. **Indexed Saved Simulations (`/users/{userId}/simulations/{simId}`)**:
   - Document IDs are strictly indexed `(supplies|combat|hunt|reports)_{1..100}` and must match `data.tool + '_' + string(data.slotIndex)`.
   - Reads are allowed to owner or `isAdmin()` (for quota inspection); writes remain strictly owner-only and gated by `planTier(userId)`.

---

## 2. Adversarial Payloads ("Dirty Dozen+" Spec)

| # | Attack Vector | Target Path & Operation | Adversarial Payload / Condition | Expected Result |
|---|---------------|-------------------------|---------------------------------|-----------------|
| 1 | Unauthenticated Read | `GET /users/u1` | `auth = null` | `PERMISSION_DENIED` |
| 2 | Cross-User PII Theft | `GET /users/u2` | Non-admin `auth.uid = 'u1'` | `PERMISSION_DENIED` |
| 3 | User Collection Scraping | `LIST /users` | Non-admin `auth.uid = 'u1'` | `PERMISSION_DENIED` |
| 4 | Unverified Email Spoof | `CREATE /users/u1` | `email_verified = false` | `PERMISSION_DENIED` |
| 5 | Profile Email Spoofing | `CREATE /users/u1` | `{ email: 'pclpedroso@gmail.com' }` when token email is `'attacker@gmail.com'` | `PERMISSION_DENIED` |
| 6 | Ghost Shadow Field | `CREATE /users/u1` | `{ uid: 'u1', ..., isAdmin: true }` | `PERMISSION_DENIED` |
| 7 | Path ID Poisoning | `CREATE /users/u1/workspace/bad$id!` | Invalid ID chars or `!= 'state'` | `PERMISSION_DENIED` |
| 8 | Self-Upgrade Subscription | `CREATE /users/u1/subscription/plan` | Non-admin `{ tier: 'elite', ... }` without matching `plan_grants` | `PERMISSION_DENIED` |
| 9 | Quota Map Tampering | `CREATE /users/u1/subscription/plan` | `{ tier: 'free', maxCharacters: 15, ... }` | `PERMISSION_DENIED` |
| 10 | Non-Admin Admin-List Scraping | `LIST /admin_emails` | Non-admin user | `PERMISSION_DENIED` |
| 11 | Non-Admin Adding Admin | `CREATE /admin_emails/evil@gmail.com` | Non-admin user | `PERMISSION_DENIED` |
| 12 | Deleting Root Admin | `DELETE /admin_emails/pclpedroso@gmail.com` | Even root/added admin | `PERMISSION_DENIED` |
| 13 | Cross-Admin Modifying Root Tier (Grant) | `UPDATE /plan_grants/pclpedroso@gmail.com` | `auth.email = 'pclpmarketing@gmail.com'` or added admin | `PERMISSION_DENIED` |
| 14 | Cross-Admin Modifying Root Tier (User Plan) | `UPDATE /users/{pedrosoUid}/subscription/plan` | `auth.email = 'pclpmarketing@gmail.com'` or added admin | `PERMISSION_DENIED` |
| 15 | Audit Log Tampering | `UPDATE` or `DELETE /admin_audit_logs/log1` | Any user including root admin | `PERMISSION_DENIED` |
| 16 | Free Tier Character Bypass | `CREATE /users/u1/characters/slot_2` | Plan missing or `tier == 'free'` | `PERMISSION_DENIED` |
| 17 | Pro Tier Character Overflow | `CREATE /users/u1/characters/slot_6` | Plan `tier == 'pro'` | `PERMISSION_DENIED` |
| 18 | Free Tier Simulation Bypass | `CREATE /users/u1/simulations/hunt_2` | Plan missing or `tier == 'free'` | `PERMISSION_DENIED` |
| 19 | Slot/Tool ID Mismatch | `CREATE /users/u1/simulations/hunt_1` | `{ tool: 'combat', slotIndex: 1, ... }` | `PERMISSION_DENIED` |
| 20 | Unbounded Array / DoW | `UPDATE /users/u1/workspace/state` | `potions` array with 41+ items | `PERMISSION_DENIED` |
| 21 | Client Timestamp Spoofing | `CREATE /users/u1/characters/slot_1` | `createdAt != request.time` | `PERMISSION_DENIED` |
| 22 | Immutable Field Tampering | `UPDATE /users/u1/characters/slot_1` | Attempt to mutate `ownerId`, `slotIndex`, or `createdAt` | `PERMISSION_DENIED` |
