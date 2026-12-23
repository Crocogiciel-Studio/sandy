import { useCallback, useEffect, useRef, useState } from 'react';
import type { ActionResult } from '../../../contracts/api';
import { pendingHosts } from './pending-hosts';

const POLL_MS = 5000;

const failed = (cause: unknown): ActionResult => ({ ok: false, message: cause instanceof Error ? cause.message : String(cause) });

// One blocked host and what the user can decide about it; the banner and the feed card only render it.
export interface BlockedHost {
  host: string;
  // The allow request is in flight.
  pending: boolean;
  failure?: string;
  // "Don't warn me again for this sandbox" is ticked.
  silenced: boolean;
  // "Once allowed, tell the agent to retry" is ticked (the default).
  tellAgent: boolean;
  allow(): Promise<void>;
  // Keeping blocked is for now; silenced, it is for this sandbox from now on. The host stays blocked either way.
  keep(): Promise<void>;
  setSilenced(on: boolean): void;
  setTellAgent(on: boolean): void;
}

const toggled = (all: ReadonlySet<string>, host: string, on: boolean): ReadonlySet<string> => {
  const next = new Set(all);
  if (on) next.add(host);
  else next.delete(host);
  return next;
};

// sbx has no event stream: a running session's blocked hosts are read by polling.
// Only the visible session is read: hidden ones stay mounted but nobody sees their hosts.
// `onAllowed` runs for an allowed host whose "tell the agent" box stayed ticked.
export function useBlockedHosts(sessionId: string, active: boolean, onAllowed: (host: string) => void): BlockedHost[] {
  const [blocked, setBlocked] = useState<string[]>([]);
  const [kept, setKept] = useState<ReadonlySet<string>>(new Set());
  const [failure, setFailure] = useState<{ host: string; message: string }>();
  const [pending, setPending] = useState<string>();
  const [silenced, setSilenced] = useState<ReadonlySet<string>>(new Set());
  // Unticked "tell the agent" boxes: ticked is the default.
  const [untold, setUntold] = useState<ReadonlySet<string>>(new Set());

  const inFlight = useRef(false);
  // Bumped on each allow: a read that started before it is stale and dropped.
  const epoch = useRef(0);

  const refresh = useCallback(async (): Promise<void> => {
    if (document.hidden || inFlight.current) return;
    inFlight.current = true;
    const startedAt = epoch.current;
    // A failed read keeps what is shown: the hosts must not flicker on a transient sbx error.
    const result = await window.sandy.session.blockedHosts(sessionId).catch(() => undefined);
    inFlight.current = false;
    if (result?.ok && startedAt === epoch.current) setBlocked(result.hosts);
  }, [sessionId]);

  useEffect(() => {
    if (!active) return;
    void refresh();
    const timer = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [active, refresh]);

  async function allow(host: string): Promise<void> {
    setFailure(undefined);
    setPending(host);
    const result = await window.sandy.session.allowHost(sessionId, host).catch(failed);
    setPending(undefined);
    if (!result.ok) return setFailure({ host, message: result.message });
    // The allowed host leaves now; main no longer reports it.
    epoch.current += 1;
    setBlocked((all) => all.filter((one) => one !== host));
    if (!untold.has(host)) onAllowed(host);
  }

  async function keep(host: string): Promise<void> {
    setFailure(undefined);
    if (silenced.has(host)) {
      const result = await window.sandy.session.ignoreHost(sessionId, host).catch(failed);
      if (!result.ok) return setFailure({ host, message: result.message });
    }
    setKept((all) => new Set(all).add(host));
  }

  if (!active) return [];
  return pendingHosts(blocked, kept).map((host) => ({
    host,
    pending: pending === host,
    ...(failure?.host === host ? { failure: failure.message } : {}),
    silenced: silenced.has(host),
    tellAgent: !untold.has(host),
    allow: () => allow(host),
    keep: () => keep(host),
    setSilenced: (on) => setSilenced((all) => toggled(all, host, on)),
    setTellAgent: (on) => setUntold((all) => toggled(all, host, !on)),
  }));
}
