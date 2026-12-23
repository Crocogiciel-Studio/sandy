import type { FeedEvent, StartSessionResult } from '../../../contracts/api';
import { EMPTY_FEED, reduceFeed, type FeedActivity, type FeedState } from './feed-state';

export interface FeedSnapshot {
  feed: FeedState;
  // The history lost its oldest lines: the feed misses its start.
  truncated: boolean;
  // Set once the agent process ended, possibly before the caller got the session.
  exitCode?: number;
}

// A formatted session's feed, kept outside React like a terminal's xterm.
export interface FeedSession {
  id: string;
  snapshot(): FeedSnapshot;
  subscribe(listener: () => void): () => void;
  // Stops listening to the session; the session itself is closed separately.
  dispose(): void;
}

// A started session, with its history when it was already running.
export type StartedFeed = StartSessionResult | { ok: true; id: string; history: { events: FeedEvent[]; truncated: boolean } };

// Listens before starting, so no event is missed: live events that arrive before `start` resolves
// are held and applied after the history.
export async function openFeed(
  start: () => Promise<StartedFeed>,
  onExit: (id: string, exitCode: number) => void,
  onActivity: (id: string, activity: FeedActivity) => void,
): Promise<{ ok: true; session: FeedSession } | { ok: false; message: string }> {
  const { feed } = window.sandy;
  let snapshot: FeedSnapshot = { feed: EMPTY_FEED, truncated: false };
  const listeners = new Set<() => void>();
  // Activity changes are reported once the caller has the session; before, it reads the snapshot.
  let reporting = false;
  const apply = (id: string, events: readonly FeedEvent[]): void => {
    const before = snapshot.feed.activity;
    snapshot = { ...snapshot, feed: events.reduce(reduceFeed, snapshot.feed) };
    listeners.forEach((listener) => listener());
    if (reporting && snapshot.feed.activity !== before) onActivity(id, snapshot.feed.activity);
  };

  const started: { id?: string } = {};
  const early: Array<() => void> = [];
  const route = (eventId: string, deliver: () => void): void => {
    if (started.id === undefined) early.push(() => eventId === started.id && deliver());
    else if (eventId === started.id) deliver();
  };
  const offEvents = feed.onEvents((eventId, events) => route(eventId, () => apply(eventId, events)));
  const offExit = feed.onExit((eventId, exitCode) =>
    route(eventId, () => {
      offEvents();
      offExit();
      snapshot = { ...snapshot, exitCode };
      listeners.forEach((listener) => listener());
      onExit(eventId, exitCode);
    }),
  );

  const result = await start();
  if (!result.ok) {
    offEvents();
    offExit();
    return result;
  }
  started.id = result.id;
  if ('history' in result) {
    snapshot = { ...snapshot, truncated: result.history.truncated };
    apply(result.id, result.history.events);
  }
  early.splice(0).forEach((deliver) => deliver());
  reporting = true;
  return {
    ok: true,
    session: {
      id: result.id,
      snapshot: () => snapshot,
      subscribe: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      dispose: () => {
        offEvents();
        offExit();
        listeners.clear();
      },
    },
  };
}
