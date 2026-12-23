import { describe, expect, it } from 'vitest';
import { canTellAgent, retryMessage, takeRetryMessage } from './retry-after-allow';

describe('retryMessage', () => {
  it('names one host without its https port', () => {
    expect(retryMessage(['example.com:443'])).toBe(
      '[sandy] example.com is now allowed for this sandbox. Retry the steps that were waiting on it.',
    );
  });

  it('names several hosts at once', () => {
    expect(retryMessage(['a.dev:443', 'b.dev:8080'])).toBe(
      '[sandy] a.dev, b.dev:8080 are now allowed for this sandbox. Retry the steps that were waiting on them.',
    );
  });
});

describe('canTellAgent', () => {
  it('waits while the agent asks for a permission, and never types into an ended session', () => {
    expect(canTellAgent('attention')).toBe(false);
    expect(canTellAgent('ended')).toBe(false);
  });

  it('tells a working, waiting or hookless agent', () => {
    expect(canTellAgent('working')).toBe(true);
    expect(canTellAgent('waiting')).toBe(true);
    expect(canTellAgent('running')).toBe(true);
  });
});

describe('takeRetryMessage', () => {
  it('keeps the hosts queued while the agent asks for a permission', () => {
    const queue = ['a.dev:443'];
    expect(takeRetryMessage(queue, 'attention')).toBeUndefined();
    expect(queue).toEqual(['a.dev:443']);
  });

  it('tells every queued host in one message and empties the queue', () => {
    const queue = ['a.dev:443', 'b.dev:443'];
    expect(takeRetryMessage(queue, 'working')).toBe(retryMessage(['a.dev:443', 'b.dev:443']));
    expect(queue).toEqual([]);
  });

  it('sends nothing for an empty queue', () => {
    expect(takeRetryMessage([], 'waiting')).toBeUndefined();
  });
});
