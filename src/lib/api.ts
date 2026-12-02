import type {
  ChatLanguage,
  CompanionGender,
  ConversationInsights,
  MemoryCategory,
  PersonalityFlavor,
  RelationshipMode,
} from '../types';
import type { ClientTimeContext } from './timeContext';

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message =
      typeof data?.error === 'string' && data.error.trim().length > 0
        ? data.error
        : `Request failed (${response.status})`;
    throw new Error(message);
  }
  return data as T;
}

export interface ChatTurnResponse {
  bubbles: string[];
  replyIdeas: string[];
  newMemories?: Array<{ content: string; category: MemoryCategory }>;
}

export function fetchOpeningMessages(params: {
  userName: string;
  companionName: string;
  companionGender?: CompanionGender;
  relationshipMode: RelationshipMode;
  personalityFlavor: PersonalityFlavor;
  chatLanguage: ChatLanguage;
  memories: Array<{ content: string; category: string }>;
  clientTime?: ClientTimeContext;
}): Promise<ChatTurnResponse> {
  return postJson<ChatTurnResponse>('/api/chat/opening', params);
}

export function fetchCompanionReply(params: {
  userName: string;
  companionName: string;
  companionGender?: CompanionGender;
  relationshipMode: RelationshipMode;
  personalityFlavor: PersonalityFlavor;
  chatLanguage: ChatLanguage;
  memories: Array<{ content: string; category: string }>;
  history: Array<{ sender: 'user' | 'companion'; text: string }>;
  userMessage: string;
  conversationTurns: number;
  clientTime?: ClientTimeContext;
}): Promise<ChatTurnResponse> {
  return postJson<ChatTurnResponse>('/api/chat/reply', params);
}

export function extractMemoriesFromTurn(params: {
  userName: string;
  userMessage: string;
  existingMemories: string[];
  recentContext: string[];
}): Promise<{ memories: Array<{ content: string; category: MemoryCategory }> }> {
  return postJson<{ memories: Array<{ content: string; category: MemoryCategory }> }>(
    '/api/memories/extract',
    params,
  );
}

export function fetchConversationInsights(params: {
  userName: string;
  companionName: string;
  relationshipMode: RelationshipMode;
  chatLanguage: ChatLanguage;
  history: Array<{ sender: 'user' | 'companion'; text: string }>;
}): Promise<ConversationInsights> {
  return postJson<ConversationInsights>('/api/insights', params);
}
