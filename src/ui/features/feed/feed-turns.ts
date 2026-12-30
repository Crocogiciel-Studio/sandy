import type { TextEdit } from '../../../contracts/api';
import type { FeedItem, ToolResult } from './feed-state';

type Of<T extends FeedItem['type']> = Extract<FeedItem, { type: T }>;

// One request of the user and everything the agent did about it. The first turn may have no request.
export interface Turn {
  // Index of its first item: stable, items are only appended.
  start: number;
  items: readonly FeedItem[];
}

export type Step = Of<'tool-call' | 'permission-request' | 'agent-text'>;

// What a turn shows, by weight: requests and texts are read, work is folded to one line and its edited files.
export type Block =
  | { type: 'request'; text: string }
  | { type: 'text'; text: string }
  | { type: 'line'; item: Of<'notice' | 'question' | 'task-ended'> }
  | { type: 'work'; steps: readonly Step[]; edits: readonly Of<'file-edit'>[] };

export function turnsOf(items: readonly FeedItem[]): Turn[] {
  const starts = items.flatMap((item, index) => (index === 0 || item.type === 'user-message' ? [index] : []));
  return starts.map((start, index) => ({ start, items: items.slice(start, starts[index + 1]) }));
}

const isWork = (item: FeedItem | undefined): boolean => item?.type === 'tool-call' || item?.type === 'file-edit' || item?.type === 'permission-request';

const MAX_ASIDE_CHARS = 240;

// "Let me check the tests." right before a tool: progress, not an answer. Anything longer or structured stays in the thread.
const isAside = (item: Of<'agent-text'>, next: FeedItem | undefined): boolean => isWork(next) && item.text.length <= MAX_ASIDE_CHARS && !item.text.trim().includes('\n');

export function blocksOf(items: readonly FeedItem[]): Block[] {
  const blocks: Block[] = [];
  let work: { type: 'work'; steps: Step[]; edits: Of<'file-edit'>[] } | undefined;
  const openWork = () => {
    if (!work) blocks.push((work = { type: 'work', steps: [], edits: [] }));
    return work;
  };
  items.forEach((item, index) => {
    if (item.type === 'file-edit') openWork().edits.push(item);
    else if (item.type === 'tool-call' || item.type === 'permission-request' || (item.type === 'agent-text' && isAside(item, items[index + 1]))) openWork().steps.push(item);
    else {
      work = undefined;
      if (item.type === 'user-message') blocks.push({ type: 'request', text: item.text });
      else if (item.type === 'agent-text') blocks.push({ type: 'text', text: item.text });
      else blocks.push({ type: 'line', item });
    }
  });
  return blocks;
}

export type Status = 'running' | 'stopped' | 'ok' | 'error';
export const statusOf = ({ result, stopped }: { result?: ToolResult; stopped?: true }): Status => (result ? (result.isError ? 'error' : 'ok') : stopped ? 'stopped' : 'running');

const plural = (count: number, one: string, many = `${one}s`): string => `${count} ${count === 1 ? one : many}`;

type Kind = 'command' | 'read' | 'search' | 'web' | 'agent' | 'other';
// Tool names of Claude Code, and `Command` for Codex.
const KINDS = new Map<string, Kind>([
  ['Bash', 'command'],
  ['Command', 'command'],
  ['Read', 'read'],
  ['Grep', 'search'],
  ['Glob', 'search'],
  ['WebFetch', 'web'],
  ['WebSearch', 'web'],
  ['Task', 'agent'],
  ['Agent', 'agent'],
]);
const kindOf = (name: string): Kind => KINDS.get(name) ?? 'other';
const COUNTED: Record<Kind, (count: number) => string> = {
  command: (count) => plural(count, 'command'),
  read: (count) => plural(count, 'read'),
  search: (count) => plural(count, 'search', 'searches'),
  web: (count) => plural(count, 'web lookup'),
  agent: (count) => plural(count, 'subagent'),
  other: (count) => plural(count, 'other step'),
};
const DOING: Record<Kind, string> = {
  command: 'Running a command',
  read: 'Reading a file',
  search: 'Searching the code',
  web: 'Looking on the web',
  agent: 'Waiting for a subagent',
  other: 'Working',
};

export interface WorkSummary {
  // What the agent is doing (`live`), or what it did.
  headline: string;
  // Kept in sight while the work is folded.
  problems: string;
  // One per tool call, in order.
  marks: readonly Status[];
}

export function summarizeWork(steps: readonly Step[], live: boolean): WorkSummary {
  const calls = steps.filter((step) => step.type === 'tool-call');
  const counts = new Map<Kind, number>();
  for (const call of calls) counts.set(kindOf(call.name), (counts.get(kindOf(call.name)) ?? 0) + 1);
  const did = (Object.keys(COUNTED) as Kind[]).flatMap((kind) => (counts.has(kind) ? [COUNTED[kind](counts.get(kind)!)] : [])).join(', ');
  const aside = steps.findLast((step) => step.type === 'agent-text')?.text.replace(/[`*]/g, '').trim();
  const running = calls.findLast((call) => statusOf(call) === 'running');
  const marks = calls.map(statusOf);
  const count = (status: Status): number => marks.filter((mark) => mark === status).length;
  const denied = steps.filter((step) => step.type === 'permission-request' && step.outcome === 'denied').length;
  return {
    headline: live ? aside || (running ? DOING[kindOf(running.name)] : 'Working') : did || aside || 'Permission',
    problems: [count('error') && `${count('error')} failed`, count('stopped') && `${count('stopped')} stopped`, denied && `${denied} denied`].filter(Boolean).join(', '),
    marks,
  };
}

export interface ChangedFile {
  path: string;
  status: Status;
  edits: readonly TextEdit[];
  // Why its edits failed.
  errors: readonly ToolResult[];
}

// One entry per file. Failed edits changed nothing: they are kept apart from the ones that did.
export function changedFiles(items: readonly Of<'file-edit'>[]): ChangedFile[] {
  const files = new Map<string, ChangedFile>();
  for (const item of items) {
    const status = statusOf(item);
    const key = `${status === 'error'}:${item.path}`;
    const known = files.get(key);
    files.set(key, {
      path: item.path,
      status: known && status === 'ok' ? known.status : status,
      edits: [...(known?.edits ?? []), ...item.edits],
      errors: [...(known?.errors ?? []), ...(item.result?.isError ? [item.result] : [])],
    });
  }
  return [...files.values()];
}

// The path as the user knows it: from the project folder when the file is in it.
export function shortPath(path: string, projectPath: string): string {
  const root = projectPath.replace(/[\\/]+$/, '');
  return root && path.startsWith(root) && /^[\\/]./.test(path.slice(root.length)) ? path.slice(root.length + 1) : path;
}
