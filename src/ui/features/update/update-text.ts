import type { UpdateState } from '../../../contracts/api';

export type UpdateAction = 'download' | 'install';

// The next step only the user can take, if any.
export function nextAction(state: UpdateState): UpdateAction | undefined {
  if (state.status === 'ready') return 'install';
  if (state.status === 'available' || (state.status === 'failed' && state.version !== undefined)) return 'download';
  return undefined;
}

// The sidebar line: only there when a newer version is known.
export function noticeText(state: UpdateState): string | undefined {
  switch (state.status) {
    case 'available':
      return `Update to ${state.version}`;
    case 'downloading':
      return `Downloading ${state.version}… ${Math.round(state.percent)}%`;
    case 'ready':
      return `Restart to update to ${state.version}`;
    case 'installing':
      return `Updating to ${state.version}…`;
    case 'failed':
      return state.version === undefined ? undefined : `Update to ${state.version} failed`;
    default:
      return undefined;
  }
}

// What Settings says under the current version.
export function statusText(state: UpdateState): string | undefined {
  switch (state.status) {
    case 'idle':
      return undefined;
    case 'checking':
      return 'Checking for updates…';
    case 'up-to-date':
      return 'Sandy is up to date.';
    case 'available':
      return `Sandy ${state.version} is available.`;
    case 'downloading':
      return `Downloading Sandy ${state.version}… ${Math.round(state.percent)}%`;
    case 'ready':
      return `Sandy ${state.version} is ready to install.`;
    case 'installing':
      return `Installing Sandy ${state.version}…`;
    case 'failed':
      return state.version === undefined ? `Could not check for updates: ${state.message}` : `Could not update to ${state.version}: ${state.message}`;
  }
}
