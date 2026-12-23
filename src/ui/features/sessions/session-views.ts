import type { SessionView } from '../../../contracts/api';

// The views a session can open in, as Settings and the launch form offer them.
export const VIEWS: readonly { view: SessionView; label: string; hint: string }[] = [
  { view: 'terminal', label: 'Terminal', hint: "The agent's own screen." },
  { view: 'formatted', label: 'Formatted', hint: 'Messages, tool calls and diffs, answered with buttons.' },
];
