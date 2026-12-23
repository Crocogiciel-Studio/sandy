// The formatted session view: what an agent said and did, whatever agent it is.

// How a session is shown, chosen when it opens: an agent's screen, or its structured feed.
export type SessionView = 'terminal' | 'formatted';

export const isSessionView = (value: unknown): value is SessionView => value === 'terminal' || value === 'formatted';

export interface QuestionOption {
  label: string;
  description: string;
}

export interface Question {
  // Also the key of its answer.
  question: string;
  header: string;
  options: readonly QuestionOption[];
  multiSelect: boolean;
}

// `oldText` is empty when the whole file is written.
export interface TextEdit {
  oldText: string;
  newText: string;
}

export type RequestOutcome = 'allowed' | 'denied' | 'answered' | 'cancelled';

export type FeedEvent =
  | { type: 'user-message'; text: string }
  // Raw markdown.
  | { type: 'agent-text'; text: string }
  | { type: 'tool-call'; id: string; name: string; summary: string }
  // `callId` links it to its tool-call or file-edit. `truncated`: `text` was cut for display.
  | { type: 'tool-result'; callId: string; isError: boolean; text: string; truncated: boolean }
  | { type: 'file-edit'; id: string; tool: string; path: string; edits: readonly TextEdit[] }
  | { type: 'permission-request'; requestId: string; tool: string; summary: string; reason?: string }
  | { type: 'question'; requestId: string; questions: readonly Question[] }
  | { type: 'request-resolved'; requestId: string; outcome: RequestOutcome }
  | { type: 'turn-ended'; isError: boolean }
  // Something sandy or the agent process reports outside the conversation (stderr, truncated history).
  | { type: 'notice'; text: string };

// What the user sends back. `answers` maps each question to its answer (several choices comma-separated).
export type Reply =
  | { type: 'message'; text: string }
  | { type: 'permission'; requestId: string; allow: boolean; message?: string }
  | { type: 'answers'; requestId: string; answers: Readonly<Record<string, string>> };

// A message is typed by hand; anything this long did not come from the composer.
export const MAX_REPLY_CHARS = 100_000;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
const hasOnly = (value: Record<string, unknown>, keys: readonly string[]): boolean => Object.keys(value).every((key) => keys.includes(key));
const isText = (value: unknown, allowEmpty = false): value is string =>
  typeof value === 'string' && value.length <= MAX_REPLY_CHARS && (allowEmpty || value.trim() !== '');

// A reply from an untrusted sender (the renderer), or undefined unless it has exactly a Reply's shape.
export function parseReply(raw: unknown): Reply | undefined {
  if (!isRecord(raw)) return undefined;
  switch (raw['type']) {
    case 'message':
      return hasOnly(raw, ['type', 'text']) && isText(raw['text']) ? { type: 'message', text: raw['text'] } : undefined;
    case 'permission': {
      const { requestId, allow, message } = raw;
      if (!hasOnly(raw, ['type', 'requestId', 'allow', 'message']) || !isText(requestId) || typeof allow !== 'boolean') return undefined;
      if (message !== undefined && !isText(message, true)) return undefined;
      return { type: 'permission', requestId, allow, ...(message !== undefined ? { message } : {}) };
    }
    case 'answers': {
      const { requestId, answers } = raw;
      if (!hasOnly(raw, ['type', 'requestId', 'answers']) || !isText(requestId) || !isRecord(answers)) return undefined;
      const entries = Object.entries(answers);
      if (entries.length === 0 || !entries.every(([question, answer]) => isText(question) && isText(answer, true))) return undefined;
      return { type: 'answers', requestId, answers: Object.fromEntries(entries) as Record<string, string> };
    }
    default:
      return undefined;
  }
}

export type ToolResult = Omit<Extract<FeedEvent, { type: 'tool-result' }>, 'type' | 'callId'>;

// What the view shows: events, with each result attached to its call and each request's outcome.
export type FeedItem =
  | Extract<FeedEvent, { type: 'user-message' | 'agent-text' | 'notice' }>
  | (Extract<FeedEvent, { type: 'tool-call' | 'file-edit' }> & { result?: ToolResult })
  | (Extract<FeedEvent, { type: 'permission-request' | 'question' }> & { outcome?: RequestOutcome });

// Same words as a terminal session's activity, so state dots and notifications need nothing new.
export type FeedActivity = 'working' | 'waiting' | 'attention';

export interface FeedState {
  items: readonly FeedItem[];
  // Requests the agent is blocked on, oldest first.
  openRequests: readonly string[];
  activity: FeedActivity;
}

// A new conversation waits for the user's first message.
export const EMPTY_FEED: FeedState = { items: [], openRequests: [], activity: 'waiting' };

const activityOf = (openRequests: readonly string[], otherwise: FeedActivity): FeedActivity =>
  openRequests.length > 0 ? 'attention' : otherwise;

// Replaces the last item matching `match`; the state is unchanged when none does.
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
      // A result without a shown call (a question's answer echoed back) has nothing to attach to.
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
      // The turn is over: whatever the agent still asked is moot.
      const moot = (item: FeedItem): boolean =>
        (item.type === 'permission-request' || item.type === 'question') && state.openRequests.includes(item.requestId);
      const items = state.openRequests.length === 0 ? state.items : state.items.map((item) => (moot(item) ? { ...item, outcome: 'cancelled' as const } : item));
      return { items, openRequests: [], activity: 'waiting' };
    }
  }
}
