import type { WorkspaceMode } from '../../../contracts/api';

// What a new sandbox can work on, as Settings and the launch form offer it.
export const WORKSPACE_MODES: readonly { mode: WorkspaceMode; label: string; hint: string }[] = [
  { mode: 'mounted', label: 'Mounted', hint: 'The agent works directly in your folder.' },
  { mode: 'cloned', label: 'Cloned', hint: 'The agent works on a private Git clone, without your uncommitted changes. Push or fetch its commits to keep them.' },
];
