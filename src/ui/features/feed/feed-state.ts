import type { FeedEvent, RequestOutcome } from '../../../contracts/api';

// Mirror of the reducer in src/core/domain/feed.ts (tested there): the renderer imports only contracts.
// Change both together.

export type ToolResult = Omit<Extract<FeedEvent, { type: 'tool-result' }>, 'type' | 'callId'>;

export type FeedItem =
  | Extract<FeedEvent, { type: 'user-message' | 'agent-text' | 'notice' }>
  | (Extract<FeedEvent, { type: 'tool-call' | 'file-edit' }> & { result?: ToolResult })
  | (Extract<FeedEvent, { type: 'permission-request' | 'question' }> & { outcome?: RequestOutcome });

export type FeedActivity = 'working' | 'waiting' | 'attention';

export interface FeedState {
  items: readonly FeedItem[];
  // Requests the agent is blocked on, oldest first.
  openRequests: readonly string[];
  activity: FeedActivity;
}

export const EMPTY_FEED: FeedState = { items: [], openRequests: [], activity: 'waiting' };

const activityOf = (openRequests: readonly string[], otherwise: FeedActivity): FeedActivity =>
  openRequests.length > 0 ? 'attention' : otherwise;

function updateLast(state: FeedState, match: (item: FeedItem) => boolean, update: (item: FeedItem) => FeedItem): FeedState {
  for (let index = state.items.length - 1; index >= 0; index--) {
    const item = state.items[index]!;
    if (!match(item)) continue;
    const items = [...state.items];
    items[index] = update(item);
    return { ...state, items };
  }
  return state;
}

export function reduceFeed(state: FeedState, event: FeedEvent): FeedState {
  switch (event.type) {
    case 'user-message':
    case 'agent-text':
    case 'tool-call':
    case 'file-edit':
      return { ...state, items: [...state.items, event], activity: activityOf(state.openRequests, 'working') };
    case 'notice':
      return { ...state, items: [...state.items, event] };
    case 'tool-result': {
      const { callId, isError, text, truncated } = event;
      const attached = updateLast(
        state,
        (item) => (item.type === 'tool-call' || item.type === 'file-edit') && item.id === callId,
        (item) => ({ ...item, result: { isError, text, truncated } }),
      );
      return { ...attached, activity: activityOf(state.openRequests, 'working') };
    }
    case 'permission-request':
    case 'question': {
      const openRequests = [...state.openRequests, event.requestId];
      return { items: [...state.items, event], openRequests, activity: 'attention' };
    }
    case 'request-resolved': {
      if (!state.openRequests.includes(event.requestId)) return state;
      const resolved = updateLast(
        state,
        (item) => (item.type === 'permission-request' || item.type === 'question') && item.requestId === event.requestId,
        (item) => ({ ...item, outcome: event.outcome }),
      );
      const openRequests = state.openRequests.filter((id) => id !== event.requestId);
      return { ...resolved, openRequests, activity: activityOf(openRequests, 'working') };
    }
    case 'turn-ended': {
      const moot = (item: FeedItem): boolean =>
        (item.type === 'permission-request' || item.type === 'question') && state.openRequests.includes(item.requestId);
      const items = state.openRequests.length === 0 ? state.items : state.items.map((item) => (moot(item) ? { ...item, outcome: 'cancelled' as const } : item));
      return { items, openRequests: [], activity: 'waiting' };
    }
  }
}

export type OpenRequest = Extract<FeedItem, { type: 'permission-request' | 'question' }>;

// The requests still waiting for the user, oldest first.
export function openRequestsOf(state: FeedState): OpenRequest[] {
  return state.openRequests.flatMap((id) => {
    const item = state.items.findLast((one): one is OpenRequest => (one.type === 'permission-request' || one.type === 'question') && one.requestId === id);
    return item ? [item] : [];
  });
}
