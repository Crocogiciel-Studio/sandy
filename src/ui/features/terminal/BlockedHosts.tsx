import { useState } from 'react';
import { displayHost } from './pending-hosts';
import { useBlockedHosts } from './use-blocked-hosts';

// Non-modal: the agent keeps running while the user decides. Allowing is always for this sandbox only.
// `onAllowed` runs for an allowed host whose "tell the agent" box stayed ticked.
export function BlockedHosts({ sessionId, active, onAllowed }: { sessionId: string; active: boolean; onAllowed: (host: string) => void }) {
  const { hosts, keepBlocked, allowed } = useBlockedHosts(sessionId, active);
  const [failure, setFailure] = useState<{ host: string; message: string }>();
  const [pending, setPending] = useState<string>();
  // Hosts whose "don't warn me again" box is ticked.
  const [silenced, setSilenced] = useState<ReadonlySet<string>>(new Set());
  // Hosts whose "tell the agent to retry" box is unticked (ticked by default).
  const [untold, setUntold] = useState<ReadonlySet<string>>(new Set());
  if (hosts.length === 0) return null;

  async function allow(host: string): Promise<void> {
    setFailure(undefined);
    setPending(host);
    const result = await window.sandy.session.allowHost(sessionId, host).catch((cause: unknown) => ({
      ok: false as const,
      message: cause instanceof Error ? cause.message : String(cause),
    }));
    setPending(undefined);
    if (!result.ok) return setFailure({ host, message: result.message });
    allowed(host);
    if (!untold.has(host)) onAllowed(host);
  }

  // Keeping blocked is for now; with the box ticked it is for this sandbox from now on. The host stays blocked either way.
  async function keep(host: string): Promise<void> {
    setFailure(undefined);
    if (silenced.has(host)) {
      const result = await window.sandy.session.ignoreHost(sessionId, host).catch((cause: unknown) => ({
        ok: false as const,
        message: cause instanceof Error ? cause.message : String(cause),
      }));
      if (!result.ok) return setFailure({ host, message: result.message });
    }
    keepBlocked(host);
  }

  const toggle = (on: boolean, host: string) => (all: ReadonlySet<string>): ReadonlySet<string> => {
    const next = new Set(all);
    if (on) next.add(host);
    else next.delete(host);
    return next;
  };

  return (
    <div className="blocked-hosts" role="region" aria-label="Blocked domains">
      {hosts.map((host) => (
        <div key={host} className="blocked-host">
          <p>
            <strong>{displayHost(host)}</strong> is blocked for this sandbox. The agent tried to connect to it.
          </p>
          <div className="blocked-actions">
            <button type="button" className="keep" onClick={() => void keep(host)}>
              Keep blocked
            </button>
            <button type="button" className="allow" disabled={pending === host} onClick={() => void allow(host)}>
              Allow {displayHost(host)} permanently
            </button>
          </div>
          <label className="blocked-silence">
            <input type="checkbox" checked={silenced.has(host)} onChange={(event) => setSilenced(toggle(event.target.checked, host))} />
            Don't warn me again for this sandbox
          </label>
          <label className="blocked-silence">
            <input type="checkbox" checked={!untold.has(host)} onChange={(event) => setUntold(toggle(!event.target.checked, host))} />
            Once allowed, tell the agent to retry
          </label>
          <p className="quiet">The agent will be able to send and receive data to this domain, with no time limit.</p>
          {failure?.host === host && (
            <p role="alert" className="error">
              {failure.message}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}
