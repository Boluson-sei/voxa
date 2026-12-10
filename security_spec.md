# Voxa Firestore Security Specification

## 1. Data Invariants
1. **Owner-Only PII Isolation + Bootstrapped Admin Read**: A user's `users/{userId}` document contains their verified email address and display name. Only the authenticated, email-verified owner (`request.auth.uid == userId`) can `get`, `create`, or `update` their own document; only the verified bootstrapped admin (`ojobolu65@gmail.com` with `email_verified == true`) can `list` or `get` user profiles across the `users` collection.
2. **Identity & Immutability Integrity**: `uid`, `email`, and `createdAt` on `users/{userId}` are bound to `request.auth.uid`, `request.auth.token.email`, and `request.time` on creation and cannot be reassigned on update.
3. **Master Gate on Subcollections**: `users/{userId}/generations/{generationId}` requires the parent `users/{userId}` profile to exist and `ownerId == request.auth.uid == userId`.
4. **Strict Payload & Size Validation**: Every string field enforces strict `.size()` bounds matching `firebase-blueprint.json`; `keys().hasAll(...)` and `keys().hasOnly(...)` block shadow/ghost fields on create, and `diff(existing()).affectedKeys().hasOnly(...)` restricts update mutations.

## 2. Adversarial "Dirty Dozen" Payloads (All Must Return PERMISSION_DENIED)
1. Unauthenticated read of `/users/userA`
2. Authenticated non-admin read of `/users/userB` by `userA`
3. Authenticated non-admin `list` query on `/users` collection (or unverified email claiming admin email)
4. Create `/users/userA` with `uid: "userB"` (identity spoofing)
5. Create `/users/userA` with `email_verified: false` (unverified email spoofing)
6. Create `/users/userA` with a ghost field `{ isAdmin: true }` (shadow field injection)
7. Create `/users/userA` with `displayName` exceeding 120 chars (resource exhaustion)
8. Create `/users/userA` with client-forged `createdAt` not equal to `request.time`
9. Update `/users/userA` trying to mutate `uid` or `createdAt` (immutable field tampering)
10. Update `/users/userA` with negative `generationCount: -5`
11. Create `/users/userA/generations/gen1` when parent `/users/userA` does not exist (orphaned write)
12. Create `/users/userA/generations/bad..id!` with invalid path characters or `characters: 99999` (> 20000)
