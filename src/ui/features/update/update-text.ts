import type { UpdateState } from '../../../contracts/api';

// The sidebar line: only there when a newer version is known.
export function noticeText(state: UpdateState): string | undefined {
  return 'version' in state && state.version !== undefined ? `Update to ${state.version}` : undefined;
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
    case 'failed':
      return `Could not check for updates: ${state.message}`;
    default:
      return `Sandy ${state.version} is available.`;
  }
}
