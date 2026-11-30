/**
 * Moonlit Firestore Security Rules Verification Suite (Dirty Dozen Adversarial Payloads)
 *
 * Documents and verifies all 12 adversarial payloads against the Eight Pillars
 * implemented in firestore.rules.
 */

export interface SecurityTestCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
  enforcedBy: string;
}

export const DIRTY_DOZEN_TESTS: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Cross-user profile read',
    operation: 'get',
    path: '/users/user_a',
    auth: { uid: 'user_b', email_verified: true },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isOwner(userId)',
  },
  {
    id: 2,
    name: 'Blanket users collection list',
    operation: 'list',
    path: '/users',
    auth: { uid: 'user_a', email_verified: true },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'allow list: if false',
  },
  {
    id: 3,
    name: 'Identity spoofing on profile create',
    operation: 'create',
    path: '/users/user_a',
    auth: { uid: 'user_a', email_verified: true },
    payload: {
      userId: 'user_b',
      userName: 'Alex',
      companionName: 'Maya',
      relationshipMode: 'stranger',
      personalityFlavor: 'warm_listener',
      avatarId: 'cafe_warmth',
      onboardingCompleted: true,
      conversationTurns: 0,
    },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isValidUserProfile(incoming()) && incoming().userId == userId',
  },
  {
    id: 4,
    name: 'Shadow field injection on profile create',
    operation: 'create',
    path: '/users/user_a',
    auth: { uid: 'user_a', email_verified: true },
    payload: {
      userId: 'user_a',
      userName: 'Alex',
      companionName: 'Maya',
      relationshipMode: 'stranger',
      personalityFlavor: 'warm_listener',
      avatarId: 'cafe_warmth',
      onboardingCompleted: true,
      conversationTurns: 0,
      isAdmin: true,
    },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'data.keys().hasOnly([...])',
  },
  {
    id: 5,
    name: 'Unverified email write attempt',
    operation: 'create',
    path: '/users/user_a',
    auth: { uid: 'user_a', email_verified: false },
    payload: { userId: 'user_a', userName: 'Alex' },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isVerified()',
  },
  {
    id: 6,
    name: 'Forged client timestamp on create',
    operation: 'create',
    path: '/users/user_a/messages/msg_1',
    auth: { uid: 'user_a', email_verified: true },
    payload: {
      userId: 'user_a',
      sender: 'user',
      text: 'hey',
      read: false,
      modeAtTime: 'stranger',
      createdAt: '2020-01-01T00:00:00Z',
      updatedAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'incoming().createdAt == request.time',
  },
  {
    id: 7,
    name: 'Orphaned message creation without parent profile',
    operation: 'create',
    path: '/users/user_orphan/messages/msg_1',
    auth: { uid: 'user_orphan', email_verified: true },
    payload: {
      userId: 'user_orphan',
      sender: 'user',
      text: 'hello',
      read: false,
      modeAtTime: 'stranger',
    },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'exists(/databases/$(database)/documents/users/$(userId))',
  },
  {
    id: 8,
    name: 'ID poisoning with invalid characters',
    operation: 'create',
    path: '/users/user_a/memories/bad$id;drop',
    auth: { uid: 'user_a', email_verified: true },
    payload: {
      userId: 'user_a',
      content: 'Likes jazz',
      category: 'interest',
      source: 'manual',
    },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isValidId(memoryId)',
  },
  {
    id: 9,
    name: 'Value poisoning exceeding maxLength on memory',
    operation: 'create',
    path: '/users/user_a/memories/mem_1',
    auth: { uid: 'user_a', email_verified: true },
    payload: {
      userId: 'user_a',
      content: 'x'.repeat(5000),
      category: 'interest',
      source: 'manual',
    },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'data.content.size() <= 280',
  },
  {
    id: 10,
    name: 'Invalid enum value injection',
    operation: 'update',
    path: '/users/user_a',
    auth: { uid: 'user_a', email_verified: true },
    payload: { relationshipMode: 'admin_override' },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isValidRelationshipMode(data.relationshipMode)',
  },
  {
    id: 11,
    name: 'Immutable field tampering on message update',
    operation: 'update',
    path: '/users/user_a/messages/msg_1',
    auth: { uid: 'user_a', email_verified: true },
    payload: { text: 'edited history', read: true },
    expected: 'PERMISSION_DENIED',
    enforcedBy: "incoming().diff(existing()).affectedKeys().hasOnly(['read', 'updatedAt'])",
  },
  {
    id: 12,
    name: 'Cross-user subcollection list scraping',
    operation: 'list',
    path: '/users/user_a/memories',
    auth: { uid: 'user_b', email_verified: true },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isOwner(userId) && resource.data.userId == request.auth.uid',
  },
];
