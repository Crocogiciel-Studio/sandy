import { useCallback, useEffect, useRef } from 'react';
import type { SessionState } from '../sessions/session-state';
import { takeRetryMessage } from './retry-after-allow';

// Queues allowed hosts the agent has not been told about, and tells it in one message once it can.
// `send` delivers the message the way the view talks to the agent; it must be stable across renders.
export function useAgentRetry(state: SessionState, send: (message: string) => void): (host: string) => void {
  const retries = useRef<string[]>([]);
  const flush = useCallback((): void => {
    const message = takeRetryMessage(retries.current, state);
    if (message !== undefined) send(message);
  }, [state, send]);
  useEffect(flush, [flush]);
  return useCallback(
    (host: string): void => {
      retries.current.push(host);
      flush();
    },
    [flush],
  );
}
