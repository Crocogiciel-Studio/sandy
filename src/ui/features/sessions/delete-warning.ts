import type { SandboxSummary } from '../../../contracts/api';

// What the user confirms before a sandbox is deleted. A clone lives only in its sandbox.
export const deleteWarning = ({ name, cloned }: Pick<SandboxSummary, 'name' | 'cloned'>): string =>
  `Permanently delete sandbox ${name}? Its open sessions will be closed.${cloned ? ' Work in its clone that was neither pushed nor fetched, including uncommitted changes, will be lost.' : ''}`;
