import { app, BrowserWindow, ipcMain, shell } from 'electron';
import { RELEASES_URL, type UpdateInfo } from '../../../contracts/api';
import type { AppUpdater } from '../../../core/ports/app-updater';
import { UpdateApp } from '../../../core/use-cases/update-app';
import type { PreferencesHolder } from './preferences';

const DAY_MS = 24 * 60 * 60 * 1000;

export function registerUpdateIpc(deps: { updater: AppUpdater; preferences: PreferencesHolder; stopSessions: () => Promise<boolean> }): UpdateApp {
  const update = new UpdateApp(
    deps.updater,
    () => deps.preferences.get().checkForUpdates,
    (state) => BrowserWindow.getAllWindows().forEach((window) => window.webContents.send('update:changed', state)),
  );

  ipcMain.handle('update:state', (): UpdateInfo => ({ appVersion: app.getVersion(), state: update.state }));
  ipcMain.handle('update:check', () => update.check({ manual: true }));
  ipcMain.handle('update:download', () => update.download());
  ipcMain.handle('update:install', () => update.install(deps.stopSessions));
  ipcMain.handle('update:open-releases', () => shell.openExternal(RELEASES_URL));

  void update.check({ manual: false });
  setInterval(() => void update.check({ manual: false }), DAY_MS);
  return update;
}
