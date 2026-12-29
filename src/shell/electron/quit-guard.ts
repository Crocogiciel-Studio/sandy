export type QuitChoice = 'keep' | 'stop' | 'cancel';

export interface QuitPrompt {
  message: string;
  detail: string;
  // In dialog order: `quitChoice` maps the clicked index back.
  buttons: string[];
  defaultId: number;
  cancelId: number;
}

const sessionCount = (running: number): string => (running === 1 ? '1 session' : `${running} sessions`);

// Sessions survive a quit by default; stopping their agents is the explicit choice.
export function quitPrompt(running: number): QuitPrompt | undefined {
  if (running <= 0) return undefined;
  return {
    message: `Quit Sandy with ${sessionCount(running)} running?`,
    detail:
      'Keep running leaves the agents working in the background, using memory and tokens, and Sandy shows them again when it reopens. Stop sessions ends them.',
    buttons: ['Keep running', 'Stop sessions', 'Cancel'],
    defaultId: 0,
    cancelId: 2,
  };
}

// An update replaces the program the sessions run in: they cannot survive it. Only the first button accepts.
export function updatePrompt(running: number): QuitPrompt | undefined {
  if (running <= 0) return undefined;
  return {
    message: `Update Sandy with ${sessionCount(running)} running?`,
    detail: 'Updating restarts Sandy and ends its sessions. Cancel leaves them running, and the update stays ready.',
    buttons: ['Stop sessions and update', 'Cancel'],
    defaultId: 1,
    cancelId: 1,
  };
}

export function quitChoice(buttonIndex: number): QuitChoice {
  return buttonIndex === 0 ? 'keep' : buttonIndex === 1 ? 'stop' : 'cancel';
}
