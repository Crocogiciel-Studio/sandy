import { appendFile } from 'node:fs';
import { join } from 'node:path';
import { app } from 'electron';
// CommonJS, with `autoUpdater` behind a getter: a named import would crash the app at launch.
import electronUpdater, { type AppUpdater as LibraryUpdater } from 'electron-updater';
import type { AppUpdater } from '../../../core/ports/app-updater';

const NOT_INSTALLED = 'Updates only work in an installed Sandy.';

// Its messages go on with HTTP headers or a stack: the first line is the reason, the log has the rest.
function readable(error: unknown): Error {
  const { message, code } = error as Error & { code?: string };
  if (code === 'ERR_CHECKSUM_MISMATCH') return new Error('The downloaded file is damaged.');
  return new Error(String(message ?? error).split('\n')[0]);
}

function log(message: unknown): void {
  appendFile(join(app.getPath('userData'), 'update.log'), `${new Date().toISOString()} ${String(message)}\n`, () => undefined);
}

export class ElectronAppUpdater implements AppUpdater {
  private library?: LibraryUpdater;

  async check(): Promise<string | undefined> {
    const result = await this.updater()
      .checkForUpdates()
      .catch((error: unknown) => Promise.reject(readable(error)));
    // Null when this kind of install cannot be updated, e.g. a Linux folder that is neither AppImage nor deb.
    if (!result) throw new Error(NOT_INSTALLED);
    return result.isUpdateAvailable ? result.updateInfo.version : undefined;
  }

  // Reading `autoUpdater` builds it: only in a packaged app, never in development.
  private updater(): LibraryUpdater {
    if (!app.isPackaged) throw new Error(NOT_INSTALLED);
    if (!this.library) {
      this.library = electronUpdater.autoUpdater;
      this.library.autoDownload = false;
      this.library.autoInstallOnAppQuit = false;
      // It also logs its `error` events there, so they never go unhandled.
      this.library.logger = { info: log, warn: log, error: log };
    }
    return this.library;
  }
}
