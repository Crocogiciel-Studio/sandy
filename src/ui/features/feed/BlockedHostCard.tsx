import { displayHost } from '../terminal/pending-hosts';
import type { BlockedHost } from '../terminal/use-blocked-hosts';

// A blocked domain, shown among the agent's open requests. Never takes the focus: the user may be typing.
export function BlockedHostCard({ blocked }: { blocked: BlockedHost }) {
  const name = displayHost(blocked.host);
  return (
    <section className="feed-request" aria-label="Blocked domain">
      <p>
        <strong>{name}</strong> is blocked for this sandbox. The agent tried to connect to it.
      </p>
      <div className="feed-request-actions">
        <button type="button" className="keep" onClick={() => void blocked.keep()}>
          Keep blocked
        </button>
        <button type="button" className="allow" disabled={blocked.pending} onClick={() => void blocked.allow()}>
          Allow {name} permanently
        </button>
      </div>
      <label className="blocked-silence">
        <input type="checkbox" checked={blocked.silenced} onChange={(event) => blocked.setSilenced(event.target.checked)} />
        Don't warn me again for this sandbox
      </label>
      <label className="blocked-silence">
        <input type="checkbox" checked={blocked.tellAgent} onChange={(event) => blocked.setTellAgent(event.target.checked)} />
        Once allowed, tell the agent to retry
      </label>
      <p className="quiet">The agent will be able to send and receive data to this domain, with no time limit.</p>
      {blocked.failure && (
        <p role="alert" className="error">
          {blocked.failure}
        </p>
      )}
    </section>
  );
}
