import { displayHost } from './pending-hosts';
import { useBlockedHosts } from './use-blocked-hosts';

// Non-modal: the agent keeps running while the user decides. Allowing is always for this sandbox only.
// `onAllowed` runs for an allowed host whose "tell the agent" box stayed ticked.
export function BlockedHosts({ sessionId, active, onAllowed }: { sessionId: string; active: boolean; onAllowed: (host: string) => void }) {
  const hosts = useBlockedHosts(sessionId, active, onAllowed);
  if (hosts.length === 0) return null;

  return (
    <div className="blocked-hosts" role="region" aria-label="Blocked domains">
      {hosts.map((one) => (
        <div key={one.host} className="blocked-host">
          <p>
            <strong>{displayHost(one.host)}</strong> is blocked for this sandbox. The agent tried to connect to it.
          </p>
          <div className="blocked-actions">
            <button type="button" className="keep" onClick={() => void one.keep()}>
              Keep blocked
            </button>
            <button type="button" className="allow" disabled={one.pending} onClick={() => void one.allow()}>
              Allow {displayHost(one.host)} permanently
            </button>
          </div>
          <label className="blocked-silence">
            <input type="checkbox" checked={one.silenced} onChange={(event) => one.setSilenced(event.target.checked)} />
            Don't warn me again for this sandbox
          </label>
          <label className="blocked-silence">
            <input type="checkbox" checked={one.tellAgent} onChange={(event) => one.setTellAgent(event.target.checked)} />
            Once allowed, tell the agent to retry
          </label>
          <p className="quiet">The agent will be able to send and receive data to this domain, with no time limit.</p>
          {one.failure && (
            <p role="alert" className="error">
              {one.failure}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}
