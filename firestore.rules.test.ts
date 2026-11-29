/**
 * Security Rules Verification Suite — Dirty Dozen Adversarial Payloads
 * Documents the 12 negative test cases enforced by firestore.rules.
 */

export interface AdversarialTestCase {
  id: number;
  name: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
  reason: string;
}

export const dirtyDozenCases: AdversarialTestCase[] = [
  {
    id: 1,
    name: 'Unauthenticated List',
    collection: 'posts',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    reason: 'request.auth == null fails isSignedIn() gate.',
  },
  {
    id: 2,
    name: 'Unverified Email Write',
    collection: 'sites',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'user_a', domain: 'example.com' },
    reason: 'email_verified == false fails isVerified() gate.',
  },
  {
    id: 3,
    name: 'Identity Spoofing',
    collection: 'sites',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'user_b', domain: 'spoof.com' },
    reason: 'incoming().ownerId != request.auth.uid fails isValidSiteProfile().',
  },
  {
    id: 4,
    name: 'Cross-Tenant Read',
    collection: 'posts',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    reason: 'existing().ownerId != request.auth.uid blocks non-owner get.',
  },
  {
    id: 5,
    name: 'Cross-Tenant List Scraping',
    collection: 'posts',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    reason: 'allow list explicitly enforces resource.data.ownerId == request.auth.uid.',
  },
  {
    id: 6,
    name: 'Orphaned Post Creation',
    collection: 'posts',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'user_a', siteId: 'nonexistent_site' },
    reason: 'ownsParentSite() checks exists() and parent ownerId match.',
  },
  {
    id: 7,
    name: 'Shadow Field Injection on Create',
    collection: 'sites',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'user_a', isAdmin: true },
    reason: 'data.keys().hasOnly(...) rejects unallowed fields.',
  },
  {
    id: 8,
    name: 'Shadow Field Injection on Update',
    collection: 'posts',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { verified: true },
    reason: 'affectedKeys().hasOnly(...) and isValidBlogPost() reject ghost fields.',
  },
  {
    id: 9,
    name: 'Immutable Field Tampering',
    collection: 'posts',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'user_b' },
    reason: 'incoming().ownerId == existing().ownerId blocks ownership transfer.',
  },
  {
    id: 10,
    name: 'Client Timestamp Forgery',
    collection: 'sites',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    reason: 'incoming().createdAt == request.time requires serverTimestamp().',
  },
  {
    id: 11,
    name: 'ID Poisoning',
    collection: 'sites',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'isValidId(siteId) enforces ^[a-zA-Z0-9_-]+$ and <= 128 chars.',
  },
  {
    id: 12,
    name: 'Resource Exhaustion / Value Poisoning',
    collection: 'posts',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { status: 'invalid_state', seoScore: 9999 },
    reason: 'isValidBlogPost() enforces enum allowlist and numeric bounds.',
  },
];
