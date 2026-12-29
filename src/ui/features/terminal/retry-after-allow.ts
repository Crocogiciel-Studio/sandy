import type { SessionState } from '../sessions/session-state';
import { displayHost } from './pending-hosts';

// What sandy types into the session once the user allows hosts the agent was blocked on.
// The `[sandy]` prefix is the one the network kit tells the agent to expect.
export const retryMessage = (hosts: readonly string[]): string => {
  const names = hosts.map(displayHost).join(', ');
  const verb = hosts.length === 1 ? 'is' : 'are';
  return `[sandy] ${names} ${verb} now allowed for this sandbox. Retry the steps that were waiting on ${hosts.length === 1 ? 'it' : 'them'}.`;
};

// Enter while the agent asks for a permission would answer it: the message waits until it does not.
export const canTellAgent = (state: SessionState): boolean => state !== 'attention' && state !== 'ended';

// Empties the queue into one message when the agent can be told, else leaves it waiting.
export const takeRetryMessage = (queue: string[], state: SessionState): string | undefined =>
  queue.length > 0 && canTellAgent(state) ? retryMessage(queue.splice(0)) : undefined;
