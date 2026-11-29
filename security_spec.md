# RankPress Firestore Security Specification

## 1. Data Invariants

1. **Strict Ownership**: Every document in `sites`, `posts`, `clusters`, `audits`, and `indexingItems` MUST contain `ownerId == request.auth.uid`, and users may only read, list, create, update, or delete their own documents.
2. **Verified Identity**: All create, update, and delete operations MUST require an authenticated user with `request.auth.token.email_verified == true`.
3. **Referential Integrity**: Creating a `post`, `cluster`, `audit`, or `indexingItem` MUST verify via `get()` that `siteId` exists in `/sites/{siteId}` and belongs to `request.auth.uid`.
4. **Immutability**: `ownerId`, `siteId`, and `createdAt` can NEVER be changed after document creation.
5. **Temporal Integrity**: `createdAt` MUST equal `request.time` on create; `updatedAt` MUST equal `request.time` on create and update.
6. **Strict Schema & Bounds**: Every string has an explicit `.size()` cap, every array has a `.size()` upper bound and element type guard, document IDs must satisfy `^[a-zA-Z0-9_\-]+$` (max 128 chars), and unknown shadow fields are blocked via `hasAll` + `hasOnly` on create and `affectedKeys().hasOnly(...)` on update.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return PERMISSION_DENIED)

1. **Unauthenticated Read/List**: Anonymous client attempts `list /posts`.
2. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts `create /sites/site_1`.
3. **Identity Spoofing**: User A attempts `create /sites/site_spoof` with `ownerId: "user_b"`.
4. **Cross-Tenant Read**: User B attempts `get /posts/post_owned_by_a`.
5. **Cross-Tenant List Scraping**: User B attempts `list /posts` without filtering to `ownerId == "user_b"`.
6. **Orphaned Post Creation**: User A attempts `create /posts/post_orphan` referencing a non-existent `siteId` or a `siteId` owned by User B.
7. **Shadow Field Injection on Create**: User A includes `"isAdmin": true` in a `create /sites/site_shadow` payload.
8. **Shadow Field Injection on Update**: User A includes `"verified": true` during an `update /posts/post_1`.
9. **Immutable Field Tampering**: User A attempts to change `ownerId` or `createdAt` in `update /posts/post_1`.
10. **Client Timestamp Forgery**: User A passes a backdated `createdAt` or `updatedAt` instead of `serverTimestamp()`.
11. **ID Poisoning**: User A attempts `create /sites/../../bad$id` or an ID > 128 characters.
12. **Resource Exhaustion / Value Poisoning**: User A submits a 100KB `title` string, an invalid `status: "hacked"`, or an array with 50 items into `secondaryKeywords`.
