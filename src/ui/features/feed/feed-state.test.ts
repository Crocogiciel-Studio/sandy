import { describe, expect, it } from 'vitest';
import type { FeedEvent } from '../../../contracts/api';
import { EMPTY_FEED, openRequestsOf, reduceFeed } from './feed-state';

const feed = (events: FeedEvent[]) => events.reduce(reduceFeed, EMPTY_FEED);

describe('openRequestsOf', () => {
  it('lists the requests still open, oldest first', () => {
    const state = feed([
      { type: 'permission-request', requestId: 'a', tool: 'Bash', summary: 'ls' },
      { type: 'question', requestId: 'b', questions: [] },
      { type: 'permission-request', requestId: 'c', tool: 'Bash', summary: 'rm' },
      { type: 'request-resolved', requestId: 'b', outcome: 'answered' },
    ]);
    expect(openRequestsOf(state).map((one) => one.requestId)).toEqual(['a', 'c']);
    expect(state.activity).toBe('attention');
  });

  it('is empty once the turn ends', () => {
    const state = feed([
      { type: 'permission-request', requestId: 'a', tool: 'Bash', summary: 'ls' },
      { type: 'turn-ended', isError: false },
    ]);
    expect(openRequestsOf(state)).toEqual([]);
    expect(state.activity).toBe('waiting');
  });
});
