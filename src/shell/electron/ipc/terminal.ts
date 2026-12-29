import { BrowserWindow, ipcMain } from 'electron';
import type { AttachTerminalResult } from '../../../contracts/api';
import type { TerminalProvider } from '../../../core/ports/terminal-provider';

// `isPipe`: sessions whose input is an agent protocol, written only through `feed:send`.
export function registerTerminalIpc(terminal: TerminalProvider, isPipe: (id: string) => boolean): void {
  const broadcast = (channel: string, ...args: unknown[]): void =>
    BrowserWindow.getAllWindows().forEach((window) => window.webContents.send(channel, ...args));

  terminal.onData((id, data) => broadcast('terminal:data', id, data));
  terminal.onExit((id, exitCode) => broadcast('terminal:exit', id, exitCode));

  ipcMain.on('terminal:write', (_event, id: unknown, data: unknown) => {
    if (typeof id === 'string' && typeof data === 'string' && !isPipe(id)) terminal.write(id, data);
  });
  ipcMain.on('terminal:resize', (_event, id: unknown, cols: unknown, rows: unknown) => {
    if (typeof id === 'string' && isSize(cols) && isSize(rows) && !isPipe(id)) terminal.resize(id, cols, rows);
  });
  ipcMain.handle('terminal:attach', async (_event, id: unknown): Promise<AttachTerminalResult> => {
    if (typeof id !== 'string') return { ok: false, message: 'Invalid request.' };
    // Attaching would also hand the feed's live lines to nobody: the feed attaches its own sessions.
    if (isPipe(id)) return { ok: false, message: 'That session has no terminal.' };
    try {
      const attached = await terminal.attach(id);
      // A pipe session has no screen to draw.
      if (attached.kind !== 'screen') return { ok: false, message: 'That session has no terminal.' };
      return { ok: true, cols: attached.cols, rows: attached.rows, data: attached.data };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) };
    }
  });
  ipcMain.on('terminal:close', (_event, id: unknown) => {
    if (typeof id === 'string') terminal.close(id);
  });
}

export function isSize(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) > 0 && (value as number) <= 1000;
}
