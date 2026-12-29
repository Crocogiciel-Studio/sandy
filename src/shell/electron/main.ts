import { appendFile } from 'node:fs';
import { join } from 'node:path';
import { app, BrowserWindow, dialog, shell } from 'electron';
import { SbxSandboxProvider } from '../../adapters/sandbox/sbx/sbx-sandbox-provider';
import { NodePtyTerminal } from '../../adapters/terminal/node-pty/node-pty-terminal';
import { registerNotificationIpc } from './ipc/notification';
import { registerSbxIpc } from './ipc/sbx';
import { registerSessionIpc } from './ipc/session';
import { registerTerminalIpc } from './ipc/terminal';
import { hostPaths } from '../../pty-host/paths';
import { quitChoice, quitPrompt, updatePrompt, type QuitChoice } from './quit-guard';
import { adoptLoginPath } from './login-path';
import { isWebLink } from './web-link';
import { registerPreferencesIpc } from './ipc/preferences';
import { JsonFilePreferencesStore } from '../../adapters/preferences/json-file-preferences-store';
import { createTray } from './tray';
import { claudeStream } from '../../adapters/agent-protocol/claude/claude-stream';
import { codexAppServer } from '../../adapters/agent-protocol/codex/codex-app-server';
import { registerFeedIpc } from './ipc/feed';
import { registerUpdateIpc } from './ipc/update';
import { ElectronAppUpdater, type Handover } from '../../adapters/updater/electron-updater/electron-app-updater';


// Set once quitting is decided: until then closing the window only hides it.
let quitting = false;

function createWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1200,
    height: 800,
    title: app.name,
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });

  // The window is hidden, not destroyed: its terminals and session list live in the renderer,
  // so showing it again restores every session. Quitting is the way to stop them.
  window.on('close', (event) => {
    if (quitting) return;
    event.preventDefault();
    // Hiding a fullscreen window leaves an empty Space behind on macOS: leave fullscreen first.
    if (window.isFullScreen()) {
      window.once('leave-full-screen', () => window.hide());
      window.setFullScreen(false);
    } else {
      window.hide();
    }
  });
  // Links open in the system browser, never in a window of sandy.
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (isWebLink(url)) void shell.openExternal(url).catch(() => undefined);
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event) => event.preventDefault());

  const devServerUrl = process.env['ELECTRON_RENDERER_URL'];
  if (!app.isPackaged && devServerUrl) {
    void window.loadURL(devServerUrl);
  } else {
    void window.loadFile(join(import.meta.dirname, '../renderer/index.html'));
  }
  return window;
}

function showWindow(): void {
  const [window] = BrowserWindow.getAllWindows();
  if (window) window.show();
  else createWindow();
}

// A dev run is its own app: the single-instance lock, the pty-host socket and the preferences all follow userData,
// so it can run beside the installed Sandy without touching its sessions.
const appName = app.isPackaged ? 'Sandy' : 'Sandy Dev';
app.setName(appName);
if (!app.isPackaged && !app.commandLine.hasSwitch('user-data-dir')) app.setPath('userData', join(app.getPath('appData'), appName));

// A second instance would start its own pty-host, blind to the sessions of the one hidden in the tray.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', showWindow);
  void app.whenReady().then(start);
}

// Why sandy thought sbx was signed out (it sometimes is not): the raw sbx output and the PATH it ran with.
function traceSignedOut(report: string): void {
  const entry = `--- ${new Date().toISOString()}\nPATH=${process.env['PATH'] ?? ''}\n${report}\n`;
  appendFile(join(app.getPath('userData'), 'signed-out-trace.log'), entry, () => undefined);
}

// Directories of `kits/`. `node` serves `aidd` and `playwright`, which require it.
const CLAUDE_KITS = ['node', 'aidd', 'statusline', 'playwright', 'network'];

function traceLaunch(line: string): void {
  appendFile(join(app.getPath('userData'), 'launch.log'), `${new Date().toISOString()} ${line}\n`, () => undefined);
}

async function start(): Promise<void> {
  // Packaged builds get their icon from electron-builder; in dev the dock would show Electron's.
  if (!app.isPackaged) app.dock?.setIcon(join(app.getAppPath(), 'build/icon.png'));
  // Before anything spawns sbx or the pty-host: both inherit this PATH.
  await adoptLoginPath();
  const terminal = new NodePtyTerminal(join(import.meta.dirname, 'pty-host.js'), hostPaths(app.getPath('userData')));
  // A host from an earlier launch keeps its sessions: reconnect to it first, so the quit dialog counts them.
  const host = await terminal.inspectHost();
  if (host === 'foreign' && !(await replaceForeignHost(terminal))) return app.quit();
  const live = host === 'compatible' ? await terminal.list() : [];
  // Agents with a formatted view.
  const protocols = [claudeStream, codexAppServer(app.getVersion())];
  const feed = registerFeedIpc({ terminal, protocols, live });
  registerTerminalIpc(terminal, feed.isPipe);
  // Kits shipped with the app (electron-builder `extraResources`); sbx builds them from source on sandbox creation.
  const bundledKit = (name: string): string => join(app.isPackaged ? process.resourcesPath : app.getAppPath(), 'kits', name);
  const sandbox = new SbxSandboxProvider(undefined, CLAUDE_KITS.map(bundledKit), traceSignedOut);
  const preferences = registerPreferencesIpc(new JsonFilePreferencesStore(join(app.getPath('userData'), 'preferences.json')));
  registerSbxIpc({ sandbox, terminal });
  registerSessionIpc({ sandbox, terminal, protocols, feed, preferences, traceLaunch });
  registerNotificationIpc(showWindow, preferences);
  const update = registerUpdateIpc({ updater: new ElectronAppUpdater(handover), preferences, stopSessions: () => stopSessionsToUpdate(terminal) });
  createWindow().webContents.once('did-finish-load', () => update.confirmLaunch(app.getVersion()));
  if (process.platform !== 'darwin') createTray(showWindow);

  app.on('before-quit', (event) => {
    if (quitting) return;
    const prompt = quitPrompt(terminal.runningCount());
    let choice: QuitChoice = 'stop';
    if (prompt) {
      event.preventDefault();
      choice = quitChoice(dialog.showMessageBoxSync({ type: 'warning', ...prompt }));
      if (choice === 'cancel') return;
    }
    quitting = true;
    // Stopping also ends the host, which would otherwise outlive the app with nothing to serve.
    if (choice === 'keep') terminal.disconnect();
    else terminal.dispose();
    if (prompt) app.quit();
  });

  app.on('activate', showWindow);
}

// The new version may start before this one has quit: it needs the lock. A failed install takes everything back.
const handover: Handover = {
  begin: () => {
    quitting = true;
    app.releaseSingleInstanceLock();
  },
  abort: () => {
    quitting = false;
    app.requestSingleInstanceLock();
  },
};

// False when the user would rather keep the sessions.
async function stopSessionsToUpdate(terminal: NodePtyTerminal): Promise<boolean> {
  const prompt = updatePrompt(terminal.runningCount());
  if (prompt && (await dialog.showMessageBox({ type: 'warning', ...prompt })).response !== 0) return false;
  await terminal.stopHost();
  return true;
}

// An update can leave the previous version's host running, with sessions this version cannot drive.
async function replaceForeignHost(terminal: NodePtyTerminal): Promise<boolean> {
  const { response } = await dialog.showMessageBox({
    type: 'warning',
    message: 'Sessions from a previous version of Sandy are still running',
    detail: 'This version cannot reconnect to them. Stop them to continue, or quit and finish their work with the previous version.',
    buttons: ['Stop them and continue', 'Quit'],
    defaultId: 1,
    cancelId: 1,
  });
  if (response !== 0) return false;
  await terminal.stopForeignHost();
  return true;
}
