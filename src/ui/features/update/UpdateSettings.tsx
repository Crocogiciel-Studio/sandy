import { statusText } from './update-text';
import { useUpdate } from './use-update';

export function UpdateSettings({ automatic, onAutomaticChange }: { automatic: boolean; onAutomaticChange: (enabled: boolean) => void }) {
  const update = useUpdate();
  if (!update) return null;
  const { appVersion, state } = update;
  const text = statusText(state);
  return (
    <>
      <h2>Updates</h2>
      <div className="update-row">
        <span>Sandy {appVersion}</span>
        <button type="button" disabled={state.status === 'checking'} onClick={() => void window.sandy.update.check()}>
          Check for updates
        </button>
      </div>
      <p role="status" className="quiet">
        {text}
        {(state.status === 'available' || state.status === 'failed') && (
          <button type="button" className="link" onClick={() => void window.sandy.update.openReleases()}>
            Open the download page
          </button>
        )}
      </p>
      <label className="setting">
        <input type="checkbox" checked={automatic} onChange={(event) => onAutomaticChange(event.target.checked)} />
        <span>
          Check for updates automatically
          <span className="quiet"> When Sandy starts, then once a day. Nothing is downloaded without you.</span>
        </span>
      </label>
    </>
  );
}
