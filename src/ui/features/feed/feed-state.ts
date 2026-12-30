import type { AgentCommand, BackgroundTask, FeedEvent, RequestOutcome } from '../../../contracts/api';

export type ToolResult = Omit<Extract<FeedEvent, { type: 'tool-result' }>, 'type' | 'callId' | 'subagent'>;

// What the view shows: events, with each result attached to its call and each request's outcome.
// `stopped`: the turn ended before the call got a result.
export type FeedItem =
  | Extract<FeedEvent, { type: 'user-message' | 'agent-text' | 'notice' | 'task-ended' }>
  | (Extract<FeedEvent, { type: 'tool-call' | 'file-edit' }> & { result?: ToolResult; stopped?: true })
  | (Extract<FeedEvent, { type: 'permission-request' | 'question' }> & { outcome?: RequestOutcome });

// Same words as a terminal session's activity, so state dots and notifications need nothing new.
export type FeedActivity = 'working' | 'waiting' | 'attention';

export interface FeedState {
  items: readonly FeedItem[];
  // Indexes of the items still waiting for a result or an outcome; items are only appended, so they stay valid.
  pending: readonly number[];
  // Requests the agent is blocked on, oldest first.
  openRequests: readonly string[];
  activity: FeedActivity;
  // The last turn ended on an error.
  failed: boolean;
  // Still running, whether or not the agent's turn is over. `progress`: the latest step reported.
  tasks: readonly RunningTask[];
  // What the agent offers to complete after a "/".
  commands: readonly AgentCommand[];
}

export type RunningTask = BackgroundTask & { progress?: string };

// A new conversation waits for the user's first message.
export const EMPTY_FEED: FeedState = { items: [], pending: [], openRequests: [], activity: 'waiting', failed: false, tasks: [], commands: [] };

type ToolItem = Extract<FeedItem, { type: 'tool-call' | 'file-edit' }>;
export type OpenRequest = Extract<FeedItem, { type: 'permission-request' | 'question' }>;
const isTool = (item: FeedItem): item is ToolItem => item.type === 'tool-call' || item.type === 'file-edit';
const isRequest = (item: FeedItem): item is OpenRequest => item.type === 'permission-request' || item.type === 'question';

// Applies a batch of events with one copy of the items, so a long history replays in linear time.
// Never mutates `state` or its items: React sees a new state per batch.
export function reduceFeed(state: FeedState, events: readonly FeedEvent[]): FeedState {
  if (events.length === 0) return state;
  const items = [...state.items];
  let pending = [...state.pending];
  let openRequests = [...state.openRequests];
  let { activity, failed, tasks, commands } = state;
  const work = () => {
    failed = false;
    activity = openRequests.length > 0 ? 'attention' : 'working';
  };
  // Replaces each pending item `settle` returns a new value for, and stops waiting on it.
  const settleWhere = (settle: (item: FeedItem) => FeedItem | undefined) => {
    pending = pending.filter((index) => {
      const settled = settle(items[index]!);
      if (settled) items[index] = settled;
      return !settled;
    });
  };
  for (const event of events) {
    switch (event.type) {
      case 'user-message':
      case 'agent-text':
        items.push(event);
        work();
        break;
      case 'tool-call':
      case 'file-edit':
        pending.push(items.length);
        items.push(event);
        if (!('subagent' in event)) work();
        break;
      case 'notice':
      case 'task-ended':
        items.push(event);
        break;
      case 'tool-result': {
        // Every item of the call: a Codex patch shows one file edit per file under one id.
        // A result without a shown call (a question's answer echoed back) has nothing to attach to.
        const { callId, isError, text, truncated } = event;
        settleWhere((item) => (isTool(item) && item.id === callId ? { ...item, result: { isError, text, truncated } } : undefined));
        // A subagent may go on after the turn: that is not the agent working.
        if (!event.subagent) work();
        break;
      }
      case 'permission-request':
      case 'question':
        pending.push(items.length);
        items.push(event);
        openRequests.push(event.requestId);
        activity = 'attention';
        break;
      case 'request-resolved':
        if (!openRequests.includes(event.requestId)) break;
        settleWhere((item) => (isRequest(item) && item.requestId === event.requestId ? { ...item, outcome: event.outcome } : undefined));
        openRequests = openRequests.filter((id) => id !== event.requestId);
        work();
        break;
      case 'turn-ended':
        // The turn is over: whatever the agent still asked is moot, and calls without a result stopped.
        settleWhere((item) => (isRequest(item) ? { ...item, outcome: 'cancelled' } : isTool(item) && !('subagent' in item) ? { ...item, stopped: true } : undefined));
        openRequests = [];
        activity = 'waiting';
        failed = event.isError;
        break;
      case 'commands-changed':
        commands = event.commands;
        break;
      case 'tasks-changed': {
        const known = tasks;
        tasks = event.tasks.map((task) => {
          const progress = known.find((one) => one.id === task.id)?.progress;
          return progress ? { ...task, progress } : task;
        });
        break;
      }
      case 'task-progress':
        tasks = tasks.map((task) => (task.id === event.id ? { ...task, progress: event.text } : task));
        break;
    }
  }
  return { items, pending, openRequests, activity, failed, tasks, commands };
}

// The requests still waiting for the user, oldest first.
export function openRequestsOf(state: FeedState): OpenRequest[] {
  return state.openRequests.flatMap((id) => {
    const item = state.items.findLast((one): one is OpenRequest => isRequest(one) && one.requestId === id);
    return item ? [item] : [];
  });
}
