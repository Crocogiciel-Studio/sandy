import { useEffect, useState } from 'react';
import type { Preferences } from '../../../contracts/api';
import { displayHost } from '../terminal/pending-hosts';

// A failed call leaves the shown values as they are and says so.
const messageOf = (cause: unknown): string => (cause instanceof Error ? cause.message : String(cause));

export function SettingsPage() {
  const [preferences, setPreferences] = useState<Preferences>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    window.sandy.preferences.get().then(setPreferences, (cause: unknown) => setError(messageOf(cause)));
  }, []);

  function change(save: Promise<Preferences>): void {
    setError(undefined);
    save.then(setPreferences, (cause: unknown) => setError(messageOf(cause)));
  }

  const ignored = Object.entries(preferences?.ignoredHosts ?? {}).sort(([a], [b]) => a.localeCompare(b));

  return (
    <section className="settings-page">
      <h1>Settings</h1>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {preferences && (
        <>
          <h2>Notifications</h2>
          <label className="setting">
            <input type="checkbox" checked={preferences.notifications} onChange={(event) => change(window.sandy.preferences.setNotifications(event.target.checked))} />
            <span>
              Desktop notifications
              <span className="quiet"> When a session is waiting for you, needs permission or ends, unless you are looking at it.</span>
            </span>
          </label>
          <h2>Ignored domains</h2>
          <p className="quiet">Blocked domains sandy no longer warns about, per sandbox. They stay blocked.</p>
          {ignored.length === 0 && <p className="empty">No ignored domains.</p>}
          {ignored.map(([sandbox, hosts]) => (
            <div key={sandbox} className="ignored-sandbox">
              <h3>{sandbox}</h3>
              <ul>
                {hosts.map((host) => (
                  <li key={host} className="ignored-host">
                    <span className="row-label">{displayHost(host)}</span>
                    <button type="button" onClick={() => change(window.sandy.preferences.unignoreHost(sandbox, host))}>
                      Warn again
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </>
      )}
    </section>
  );
}
