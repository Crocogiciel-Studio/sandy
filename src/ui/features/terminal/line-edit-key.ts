interface KeyLike {
  type: string;
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

// macOS line-editing shortcuts, as the readline controls every agent prompt understands.
const LINE_EDIT_INPUT: Record<string, string> = {
  ArrowLeft: '\x01', // Ctrl+A: start of line
  ArrowRight: '\x05', // Ctrl+E: end of line
  Backspace: '\x15', // Ctrl+U: delete to start of line
};

// What to type for Cmd+Left/Right/Backspace, or undefined for any other key.
// xterm has no Cmd mapping, so these would otherwise do nothing or move by a single character.
export function lineEditInputFor(event: KeyLike): string | undefined {
  if (event.type !== 'keydown' || !event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return undefined;
  return LINE_EDIT_INPUT[event.key];
}
