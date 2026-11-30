# Moonlit Security Specification (Payload-First Security TDD)

## 1. Data Invariants

1. **Strict Owner Isolation:** No user can read, list, create, update, or delete another user's `/users/{userId}` document or any subcollection document under `/users/{userId}/messages/{messageId}` or `/users/{userId}/memories/{memoryId}`.
2. **Master Gate Parent Existence:** A message or memory cannot be created, read individually, updated, or deleted unless the parent `/users/{userId}` profile document exists.
3. **Verified Identity Requirement:** All write operations require an authenticated Google user with `request.auth.token.email_verified == true`.
4. **Immutable Ownership & Timestamps:** `userId` and `createdAt` are immutable after creation; `createdAt == request.time` on create, and `updatedAt == request.time` on create and update.
5. **Volumetric & Enum Strictness:** Every string field enforces explicit `.size()` bounds (`userName` <= 40, `companionName` <= 40, `text` <= 2000, `content` <= 280), every enum field restricts values to an exact allowlist, and all path IDs must satisfy `^[a-zA-Z0-9_\-]+$` (<= 128 chars).
6. **Zero Shadow Fields:** Create operations verify exact required and allowed key sets (`hasAll` + `hasOnly`), and updates partition into explicit action branches with `affectedKeys().hasOnly(...)`.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Cross-User Profile Read:** Authenticated user `user_b` attempts `get` on `/users/user_a`. -> `PERMISSION_DENIED`.
2. **Blanket User Listing:** Authenticated user `user_a` attempts `list` on `/users`. -> `PERMISSION_DENIED`.
3. **Identity Spoofing on Profile Create:** `user_a` creates `/users/user_a` with `{ "userId": "user_b", ... }`. -> `PERMISSION_DENIED`.
4. **Shadow Field Injection on Profile Create:** `user_a` creates `/users/user_a` with extra field `"isAdmin": true`. -> `PERMISSION_DENIED`.
5. **Unverified Email Spoofing:** User with `email_verified: false` attempts to write `/users/user_a`. -> `PERMISSION_DENIED`.
6. **Forged Client Timestamp on Create:** `user_a` creates a message with `createdAt` set to a backdated client timestamp instead of `request.time`. -> `PERMISSION_DENIED`.
7. **Orphaned Message Write (Master Gate Bypass):** `user_a` creates `/users/user_a/messages/msg_1` when `/users/user_a` does not exist. -> `PERMISSION_DENIED`.
8. **ID Poisoning Attack:** `user_a` writes to `/users/user_a/memories/bad$id;drop` or a 200-char document ID. -> `PERMISSION_DENIED`.
9. **Resource Exhaustion (Value Poisoning):** `user_a` creates a memory with `content` of 5,000 characters (exceeding 280 limit) or a message `text` of 5,000 characters (exceeding 2,000 limit). -> `PERMISSION_DENIED`.
10. **Invalid Enum Injection:** `user_a` updates `relationshipMode` to `"admin_override"` or memory `category` to `"system"`. -> `PERMISSION_DENIED`.
11. **Immutable Field Tampering on Message Update:** `user_a` updates a message attempting to alter `text` or `sender` instead of only `read` and `updatedAt`. -> `PERMISSION_DENIED`.
12. **Cross-User Subcollection List Query:** `user_b` attempts `list` on `/users/user_a/memories` without matching `request.auth.uid`. -> `PERMISSION_DENIED`.
