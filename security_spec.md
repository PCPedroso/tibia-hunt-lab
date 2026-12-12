# Security Specification & Payload-First TDD (`security_spec.md`)

## 1. Data Invariants

1. **PII Isolation (`/users/{userId}`)**:
   - Every user profile document is strictly private to the verified Google account owner (`request.auth.uid == userId && request.auth.token.email_verified == true`).
   - Blanket `list` queries on `/users` are strictly forbidden (`allow list: if false`).
   - `uid` and `createdAt` are immutable after document creation.

2. **Server-Managed Subscription Tier (`/users/{userId}/subscription/plan`)**:
   - Readable (`get` only) exclusively by the verified owner (`isVerifiedUser() && isOwner(userId)`).
   - Client writes (`create`, `update`, `delete`) are unconditionally blocked (`allow write: if false`).
   - When missing, rules default to `free` tier (`slot_1` and `*_1` only).

3. **Master Gate & Workspace Ownership (`/users/{userId}/workspace/{workspaceId}`)**:
   - A workspace state document cannot exist unless the parent `/users/{userId}` document already exists and belongs to `request.auth.uid`.
   - Only document ID `'state'` is permitted for single-user workspace persistence.

4. **Indexed Character Slots (`/users/{userId}/characters/{slotId}`)**:
   - Document IDs are strictly indexed `slot_1..slot_15` and must match `'slot_' + string(data.slotIndex)`.
   - Reads and deletes remain allowed for the owner even after plan downgrade so existing extra slots stay visible (read-only) without data loss.
   - Creates and updates are mathematically gated by `/users/{userId}/subscription/plan`: `free` (`slot_1` only), `pro` (`slot_1..slot_5`), `elite` (`slot_1..slot_15`).

5. **Indexed Saved Simulations (`/users/{userId}/simulations/{simId}`)**:
   - Document IDs are strictly indexed `(supplies|combat|hunt)_{1..100}` and must match `data.tool + '_' + string(data.slotIndex)`.
   - Each tool payload validates strict field allowlists (`hasAll` + `hasOnly`), enums, and bounded numeric ranges.
   - Creates and updates are gated by `/users/{userId}/subscription/plan`: `free` (`*_1` only), `pro` (`*_1..25`), `elite` (`*_1..100`).

---

## 2. Adversarial Payloads ("Dirty Dozen+" Spec)

| # | Attack Vector | Target Path & Operation | Adversarial Payload / Condition | Expected Result |
|---|---------------|-------------------------|---------------------------------|-----------------|
| 1 | Unauthenticated Read | `GET /users/u1` | `auth = null` | `PERMISSION_DENIED` |
| 2 | Cross-User PII Theft | `GET /users/u2` | `auth.uid = 'u1'` | `PERMISSION_DENIED` |
| 3 | User Collection Scraping | `LIST /users` | `auth.uid = 'u1'` | `PERMISSION_DENIED` |
| 4 | Unverified Email Spoof | `CREATE /users/u1` | `email_verified = false` | `PERMISSION_DENIED` |
| 5 | Identity Spoofing | `CREATE /users/u1` | `{ uid: 'u2', ... }` with `auth.uid = 'u1'` | `PERMISSION_DENIED` |
| 6 | Ghost Shadow Field | `CREATE /users/u1` | `{ uid: 'u1', ..., isAdmin: true }` | `PERMISSION_DENIED` |
| 7 | Path ID Poisoning | `CREATE /users/u1/workspace/bad$id!` | Invalid ID chars or `!= 'state'` | `PERMISSION_DENIED` |
| 8 | Orphaned Subcollection Write | `CREATE /users/u1/characters/slot_1` | Parent `/users/u1` does not exist | `PERMISSION_DENIED` |
| 9 | Self-Upgrade Subscription | `CREATE /users/u1/subscription/plan` | `{ tier: 'elite', ... }` from client SDK | `PERMISSION_DENIED` |
| 10 | Free Tier Character Bypass | `CREATE /users/u1/characters/slot_2` | Plan missing or `tier == 'free'` | `PERMISSION_DENIED` |
| 11 | Pro Tier Character Overflow | `CREATE /users/u1/characters/slot_6` | Plan `tier == 'pro'` | `PERMISSION_DENIED` |
| 12 | Free Tier Simulation Bypass | `CREATE /users/u1/simulations/hunt_2` | Plan missing or `tier == 'free'` | `PERMISSION_DENIED` |
| 13 | Slot/Tool ID Mismatch | `CREATE /users/u1/simulations/hunt_1` | `{ tool: 'combat', slotIndex: 1, ... }` | `PERMISSION_DENIED` |
| 14 | Unbounded Array / DoW | `UPDATE /users/u1/workspace/state` | `potions` array with 41+ items | `PERMISSION_DENIED` |
| 15 | Client Timestamp Spoofing | `CREATE /users/u1/characters/slot_1` | `createdAt != request.time` | `PERMISSION_DENIED` |
| 16 | Immutable Field Tampering | `UPDATE /users/u1/characters/slot_1` | Attempt to mutate `ownerId`, `slotIndex`, or `createdAt` | `PERMISSION_DENIED` |
