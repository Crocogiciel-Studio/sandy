import { describe, expect, it } from 'vitest';
import { EMPTY_FEED, reduceFeed, type FeedEvent } from './feed';

const run = (...events: FeedEvent[]) => events.reduce(reduceFeed, EMPTY_FEED);
const ask: FeedEvent = { type: 'permission-request', requestId: 'r1', tool: 'Bash', summary: 'rm -rf dist' };

describe('reduceFeed', () => {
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
    expect(reduceFeed(state, { type: 'request-resolved', requestId: 'nope', outcome: 'allowed' })).toBe(state);
  });

  it('cancels requests still open when the turn ends', () => {
    const state = run(ask, { type: 'turn-ended', isError: true });
    expect(state.activity).toBe('waiting');
    expect(state.openRequests).toEqual([]);
    expect(state.items).toEqual([{ ...ask, outcome: 'cancelled' }]);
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

  it('drops a result without a shown call', () => {
    expect(run({ type: 'tool-result', callId: 'ghost', isError: false, text: '', truncated: false }).items).toEqual([]);
  });

  it('shows notices without changing the activity', () => {
    const state = run({ type: 'notice', text: 'History truncated' });
    expect(state.items).toEqual([{ type: 'notice', text: 'History truncated' }]);
    expect(state.activity).toBe('waiting');
  });
});
