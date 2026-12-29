import { useEffect, useState } from 'react';
import type { Preferences } from '../../../contracts/api';
import { VIEWS } from '../sessions/session-views';
import { WORKSPACE_MODES } from '../sessions/workspace-modes';
import { displayHost } from '../terminal/pending-hosts';
import { UpdateSettings } from '../update/UpdateSettings';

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
          <h2>Session view</h2>
          <p className="quiet">How a new session opens. Agents without a formatted view always open in a terminal.</p>
          <div className="choices" role="radiogroup" aria-label="Session view">
            {VIEWS.map(({ view, label, hint }) => (
              <label key={view} className="setting">
                <input type="radio" name="default-view" checked={preferences.defaultView === view} onChange={() => change(window.sandy.preferences.setDefaultView(view))} />
                <span>
                  {label}
                  <span className="quiet"> {hint}</span>
                </span>
              </label>
            ))}
          </div>
          <h2>Workspace</h2>
          <p className="quiet">What a new sandbox works on. Existing sandboxes keep theirs.</p>
          <div className="choices" role="radiogroup" aria-label="Workspace">
            {WORKSPACE_MODES.map(({ mode, label, hint }) => (
              <label key={mode} className="setting">
                <input type="radio" name="default-workspace" checked={preferences.defaultWorkspace === mode} onChange={() => change(window.sandy.preferences.setDefaultWorkspace(mode))} />
                <span>
                  {label}
                  <span className="quiet"> {hint}</span>
                </span>
              </label>
            ))}
          </div>
          <UpdateSettings automatic={preferences.checkForUpdates} onAutomaticChange={(enabled) => change(window.sandy.preferences.setCheckForUpdates(enabled))} />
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
