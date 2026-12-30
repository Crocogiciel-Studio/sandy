import { describe, expect, it } from 'vitest';
import type { FeedEvent } from '../../../contracts/api';
import { EMPTY_FEED, openRequestsOf, reduceFeed } from './feed-state';

const run = (...events: FeedEvent[]) => reduceFeed(EMPTY_FEED, events);
const ask: FeedEvent = { type: 'permission-request', requestId: 'r1', tool: 'Bash', summary: 'rm -rf dist' };

describe('reduceFeed', () => {
  it('keeps the latest list of commands, which is not activity', () => {
    const list = (name: string): FeedEvent => ({ type: 'commands-changed', commands: [{ name, description: '' }] });
    expect(run(list('/a'), list('/b'))).toEqual({ ...EMPTY_FEED, commands: [{ name: '/b', description: '' }] });
  });

  it('waits for the first message', () => {
    expect(EMPTY_FEED.activity).toBe('waiting');
  });

  it('works after a message is sent or the agent speaks, and waits after the turn ends', () => {
    expect(run({ type: 'user-message', text: 'hi' }).activity).toBe('working');
    expect(run({ type: 'turn-ended', isError: false }, { type: 'agent-text', text: 'on it' }).activity).toBe('working');
    expect(run({ type: 'user-message', text: 'hi' }, { type: 'turn-ended', isError: false }).activity).toBe('waiting');
  });

  it('needs attention while a request is open, whatever else arrives', () => {
    const state = run(ask, { type: 'agent-text', text: 'meanwhile' }, { type: 'tool-result', callId: 'x', isError: false, text: '', truncated: false });
    expect(state.activity).toBe('attention');
    expect(state.openRequests).toEqual(['r1']);
  });

  it('works again once the request is resolved, and shows its outcome', () => {
    const state = run(ask, { type: 'request-resolved', requestId: 'r1', outcome: 'denied' });
    expect(state.activity).toBe('working');
    expect(state.openRequests).toEqual([]);
    expect(state.items).toEqual([{ ...ask, outcome: 'denied' }]);
  });

  it('stays on attention until every request is resolved', () => {
    const question: FeedEvent = { type: 'question', requestId: 'r2', questions: [] };
    expect(run(ask, question, { type: 'request-resolved', requestId: 'r1', outcome: 'allowed' }).activity).toBe('attention');
  });

  it('ignores the resolution of an unknown request', () => {
    const state = run({ type: 'user-message', text: 'hi' }, { type: 'turn-ended', isError: false });
    expect(reduceFeed(state, [{ type: 'request-resolved', requestId: 'nope', outcome: 'allowed' }])).toEqual(state);
  });

  it('cancels requests still open when the turn ends', () => {
    const state = run(ask, { type: 'turn-ended', isError: true });
    expect(state.activity).toBe('waiting');
    expect(state.openRequests).toEqual([]);
    expect(state.items).toEqual([{ ...ask, outcome: 'cancelled' }]);
  });

  it('marks calls still without a result as stopped when the turn ends', () => {
    const call: FeedEvent = { type: 'tool-call', id: 't1', name: 'Bash', summary: 'sleep 99' };
    const state = run(call, { type: 'turn-ended', isError: true });
    expect(state.items).toEqual([{ ...call, stopped: true }]);
    expect(state.pending).toEqual([]);
  });

  it('attaches a result to its call, file edits included', () => {
    const state = run(
      { type: 'tool-call', id: 't1', name: 'Bash', summary: 'ls' },
      { type: 'file-edit', id: 't2', tool: 'Edit', path: '/p/a', edits: [{ oldText: 'a', newText: 'b' }] },
      { type: 'tool-result', callId: 't1', isError: false, text: 'a\nb', truncated: false },
      { type: 'tool-result', callId: 't2', isError: true, text: 'no such file', truncated: false },
    );
    expect(state.items).toEqual([
      { type: 'tool-call', id: 't1', name: 'Bash', summary: 'ls', result: { isError: false, text: 'a\nb', truncated: false } },
      { type: 'file-edit', id: 't2', tool: 'Edit', path: '/p/a', edits: [{ oldText: 'a', newText: 'b' }], result: { isError: true, text: 'no such file', truncated: false } },
    ]);
  });

  it('attaches one result to every file edit of a patch', () => {
    const edit = (path: string): FeedEvent => ({ type: 'file-edit', id: 'p1', tool: 'Edit', path, edits: [] });
    const result = { isError: false, text: '', truncated: false };
    const state = run(edit('/a'), edit('/b'), { type: 'tool-result', callId: 'p1', ...result });
    expect(state.items).toEqual([{ ...edit('/a'), result }, { ...edit('/b'), result }]);
  });

  it('drops a result without a shown call', () => {
    expect(run({ type: 'tool-result', callId: 'ghost', isError: false, text: '', truncated: false }).items).toEqual([]);
  });

  it('shows notices without changing the activity', () => {
    const state = run({ type: 'notice', text: 'History truncated' });
    expect(state.items).toEqual([{ type: 'notice', text: 'History truncated' }]);
    expect(state.activity).toBe('waiting');
  });

  it('gives the same state in one batch or event by event, without touching the previous state', () => {
    const events: FeedEvent[] = [
      { type: 'user-message', text: 'go' },
      { type: 'tool-call', id: 't1', name: 'Bash', summary: 'ls' },
      ask,
      { type: 'request-resolved', requestId: 'r1', outcome: 'allowed' },
      { type: 'tool-result', callId: 't1', isError: false, text: 'a', truncated: false },
      { type: 'turn-ended', isError: false },
    ];
    const before = run(events[0]!);
    const frozen = structuredClone(before);
    const stepped = events.slice(1).reduce((state, event) => reduceFeed(state, [event]), before);
    expect(reduceFeed(before, events.slice(1))).toEqual(stepped);
    expect(before).toEqual(frozen);
  });

  it('replays a long history in linear time', () => {
    const events: FeedEvent[] = Array.from({ length: 50_000 }, (_, index): FeedEvent[] => [
      { type: 'tool-call', id: `t${index}`, name: 'Bash', summary: 'ls' },
      { type: 'tool-result', callId: `t${index}`, isError: false, text: '', truncated: false },
    ]).flat();
    const started = performance.now();
    expect(reduceFeed(EMPTY_FEED, events).items).toHaveLength(50_000);
    expect(performance.now() - started).toBeLessThan(1_000);
  });
});

describe('background tasks', () => {
  const task = { id: 'b1', kind: 'agent', title: 'Explore', startedAt: 1 } as const;
  const started: FeedEvent = { type: 'tasks-changed', tasks: [task] };

  it('keeps them running after the turn ends, with their latest progress', () => {
    const state = run(started, { type: 'task-progress', id: 'b1', text: 'Reading' }, { type: 'turn-ended', isError: false }, started);
    expect(state.activity).toBe('waiting');
    expect(state.tasks).toEqual([{ ...task, progress: 'Reading' }]);
    expect(reduceFeed(state, [{ type: 'tasks-changed', tasks: [] }]).tasks).toEqual([]);
  });

  it('shows their end in the thread without making the agent work', () => {
    const ended: FeedEvent = { type: 'task-ended', kind: 'agent', title: 'Explore', outcome: 'completed' };
    const state = run({ type: 'turn-ended', isError: false }, ended);
    expect(state.items).toEqual([ended]);
    expect(state.activity).toBe('waiting');
  });

  it('attaches what a subagent edits after the turn, which is still over', () => {
    const edit: FeedEvent = { type: 'file-edit', id: 'e', tool: 'Edit', path: '/a', edits: [], subagent: true };
    const state = run(edit, { type: 'turn-ended', isError: false }, { type: 'tool-result', callId: 'e', isError: false, text: '', truncated: false, subagent: true });
    expect(state.activity).toBe('waiting');
    expect(state.items).toEqual([{ ...edit, result: { isError: false, text: '', truncated: false } }]);
  });

  it('remembers a turn that ended on an error until the next one', () => {
    const state = run({ type: 'turn-ended', isError: true });
    expect(state.failed).toBe(true);
    expect(reduceFeed(state, [{ type: 'user-message', text: 'retry' }]).failed).toBe(false);
  });
});

describe('openRequestsOf', () => {
  it('lists the requests still open, oldest first', () => {
    const state = run(
      { type: 'permission-request', requestId: 'a', tool: 'Bash', summary: 'ls' },
      { type: 'question', requestId: 'b', questions: [] },
      { type: 'permission-request', requestId: 'c', tool: 'Bash', summary: 'rm' },
      { type: 'request-resolved', requestId: 'b', outcome: 'answered' },
    );
    expect(openRequestsOf(state).map((one) => one.requestId)).toEqual(['a', 'c']);
    expect(state.activity).toBe('attention');
  });

  it('is empty once the turn ends', () => {
    const state = run({ type: 'permission-request', requestId: 'a', tool: 'Bash', summary: 'ls' }, { type: 'turn-ended', isError: false });
    expect(openRequestsOf(state)).toEqual([]);
    expect(state.activity).toBe('waiting');
  });
});
