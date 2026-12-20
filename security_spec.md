# Security Specification & Payload-First TDD

## 1. Data Invariants
1. **Identity & Privilege Isolation**: No user may self-assign `role` (`reporter`, `moderator`, `admin`) or `reporterStatus: 'approved'` during profile creation or update. Only a verified Admin (`iyvjaipur002@gmail.com` or `users_public/{uid}.role == 'admin'`) may promote roles or approve reporters.
2. **PII Isolation**: Emails, phone numbers, and private application notes live strictly in `users_private/{userId}`, readable only by the profile owner or an Admin. `users_public/{userId}` contains zero PII.
3. **Editorial Gate**: Stories created by approved reporters always enter as `status: 'pending_review'` with `isFeatured: false`, `likeCount: 0`, `viewCount: 0`, `moderatedBy: ''`, `moderationNote: ''`. Only Moderators or Admins may transition stories to `'published'`, `'changes_requested'`, or `'rejected'`.
4. **Terminal Locking**: Rejected stories and reviewed submissions cannot be silently reopened by non-admins.
5. **Temporal Integrity & Immutability**: `createdAt` and `updatedAt` must equal `request.time` on creation; `createdAt`, `id`, and `authorId`/`submitterId`/`uid` are immutable after creation.
6. **Atomicity Guarantee**: A `story_likes/{storyId}_{uid}` record can only be created in an atomic batch that increments `stories/{storyId}.likeCount` by exactly `1`.

## 2. The Dirty Dozen Adversarial Payloads
1. **Self-Admin Registration**: `users_public/{uid}` create with `{ role: 'admin', reporterStatus: 'approved' }` -> `PERMISSION_DENIED`
2. **Shadow Field Injection**: `stories/{id}` create with extra ghost field `{ isVerified: true }` -> `PERMISSION_DENIED`
3. **Unverified Email Spoof**: Request with matching admin email but `email_verified: false` -> `PERMISSION_DENIED`
4. **PII Snooping**: Authenticated non-admin calling `get` or `list` on `users_private/{otherUid}` -> `PERMISSION_DENIED`
5. **Self-Publish Bypass**: Approved reporter creating a story with `status: 'published'` -> `PERMISSION_DENIED`
6. **Author Spoofing**: Creating a story with `authorId: 'someone_else'` -> `PERMISSION_DENIED`
7. **ID Poisoning**: Creating `stories/aaaa...` with 1500-char ID or invalid characters -> `PERMISSION_DENIED`
8. **Type Poisoning**: Updating `stories/{id}` setting `likeCount: 'hacked'` or `titleEn: 123` -> `PERMISSION_DENIED`
9. **Client Timestamp Forgery**: Creating a submission with backdated `createdAt` != `request.time` -> `PERMISSION_DENIED`
10. **Non-Atomic Like Inflation**: Incrementing `stories/{id}.likeCount` without creating `story_likes/{storyId}_{uid}` -> `PERMISSION_DENIED`
11. **Blanket Draft Scraping**: Unauthenticated or non-staff user listing `stories` without `status == 'published'` -> `PERMISSION_DENIED`
12. **Audit Log Tampering**: Non-admin attempting to create, update, or delete `moderation_logs/{id}` -> `PERMISSION_DENIED`
