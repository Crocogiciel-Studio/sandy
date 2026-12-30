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

// Work that goes on after the agent's turn ends.
export interface BackgroundTask {
  id: string;
  kind: 'command' | 'agent' | 'other';
  title: string;
  // Epoch milliseconds.
  startedAt?: number;
}

export type TaskOutcome = 'completed' | 'failed' | 'stopped';

// Something the user can ask by name at the start of a message: a slash command, a skill.
export interface AgentCommand {
  // As it is typed, sign included: "/clear", "$review".
  name: string;
  description: string;
  argumentHint?: string;
  aliases?: readonly string[];
}

export type FeedEvent =
  | { type: 'user-message'; text: string }
  // Raw markdown.
  | { type: 'agent-text'; text: string }
  // `command`: the whole shell command, when the call runs one; `summary` may cut it.
  | { type: 'tool-call'; id: string; name: string; summary: string; command?: string }
  // `callId` links it to its tool-call or file-edit. `truncated`: `text` was cut for display.
  // `subagent`: a subagent did it, maybe after the turn ended.
  | { type: 'tool-result'; callId: string; isError: boolean; text: string; truncated: boolean; subagent?: true }
  | { type: 'file-edit'; id: string; tool: string; path: string; edits: readonly TextEdit[]; subagent?: true }
  | { type: 'permission-request'; requestId: string; tool: string; summary: string; reason?: string }
  | { type: 'question'; requestId: string; questions: readonly Question[] }
  | { type: 'request-resolved'; requestId: string; outcome: RequestOutcome }
  | { type: 'turn-ended'; isError: boolean }
  // Every command the agent offers: replaces the previous list.
  | { type: 'commands-changed'; commands: readonly AgentCommand[] }
  // Every background task still running: replaces the previous list.
  | { type: 'tasks-changed'; tasks: readonly BackgroundTask[] }
  | { type: 'task-progress'; id: string; text: string }
  | { type: 'task-ended'; kind: BackgroundTask['kind']; title: string; outcome: TaskOutcome; durationMs?: number }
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
