import type { UpdateState } from '../../../contracts/api';
import { nextAction, statusText } from './update-text';
import { useUpdate } from './use-update';

// A check would be ignored while these last.
const BUSY: ReadonlyArray<UpdateState['status']> = ['checking', 'downloading', 'ready', 'installing'];

export function UpdateSettings({ automatic, onAutomaticChange }: { automatic: boolean; onAutomaticChange: (enabled: boolean) => void }) {
  const update = useUpdate();
  if (!update) return null;
  const { appVersion, state } = update;
  const action = nextAction(state);
  return (
    <>
      <h2>Updates</h2>
      <div className="update-row">
        <span>Sandy {appVersion}</span>
        <button type="button" disabled={BUSY.includes(state.status)} onClick={() => void window.sandy.update.check()}>
          Check for updates
        </button>
      </div>
      <p role="status" className="quiet">
        {statusText(state)}
      </p>
      {(action || state.status === 'failed') && (
        <p className="update-actions">
          {action && (
            <button type="button" onClick={() => void window.sandy.update[action]()}>
              {action === 'install' ? 'Restart and update' : state.status === 'failed' ? 'Try again' : 'Download'}
            </button>
          )}
          {state.status === 'failed' && (
            <button type="button" onClick={() => void window.sandy.update.openReleases()}>
              Open the download page
            </button>
          )}
        </p>
      )}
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
