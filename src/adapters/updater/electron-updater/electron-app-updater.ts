import { accessSync, appendFile, constants, copyFileSync, existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { CancellationToken } from 'builder-util-runtime';
import { app } from 'electron';
// CommonJS, with `autoUpdater` behind a getter: a named import would crash the app at launch.
import electronUpdater, { type AppUpdater as LibraryUpdater, type ProgressInfo, type UpdateDownloadedEvent } from 'electron-updater';
import type { AppUpdater } from '../../../core/ports/app-updater';
import { bundleOf, prepareSwap, stageUpdate, startSwap } from './mac-app-swap';

const NOT_INSTALLED = 'Updates only work in an installed Sandy.';

// Its messages go on with HTTP headers or a stack: the first line is the reason, the log has the rest.
function readable(error: unknown): Error {
  const { message, code } = error as Error & { code?: string };
  if (code === 'ERR_CHECKSUM_MISMATCH') return new Error('The downloaded file is damaged.');
  return new Error(String(message ?? error).split('\n')[0]);
}

// Electron's requests have no timeout of their own: without this, a silent server would hold the update for ever.
const SILENCE_MS = 60_000;

async function answerInTime<T>(request: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const silence = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('The update server does not answer.')), SILENCE_MS);
  });
  return Promise.race([request, silence]).finally(() => clearTimeout(timer));
}

// Checked before anything is downloaded, and so before any session is stopped.
function assertReplaceable(appImage: string): void {
  try {
    accessSync(dirname(appImage), constants.W_OK);
  } catch {
    throw new Error('Sandy cannot replace itself where it is. Move it to a folder you can change, or download the new version.');
  }
}

const logFile = (): string => join(app.getPath('userData'), 'update.log');

// Holds the version being installed, from just before the install until sandy next loads its window.
const signalFile = (): string => join(app.getPath('userData'), 'installing-update');

function log(message: unknown): void {
  appendFile(logFile(), `${new Date().toISOString()} ${String(message)}\n`, () => undefined);
}

// How the app steps aside for its installer, and comes back when the install fails before it has quit.
export interface Handover {
  begin(): void;
  abort(): void;
}

export class ElectronAppUpdater implements AppUpdater {
  private library?: LibraryUpdater;
  // The library downloads what its last check found.
  private found = false;
  private downloadedFile = '';

  constructor(private readonly handover: Handover) {}

  async check(): Promise<string | undefined> {
    const result = await answerInTime(this.updater().checkForUpdates()).catch((error: unknown) => {
      // The library hands its pending check to every later one: after a silent server, they would all fail too.
      Object.assign(this.updater(), { checkForUpdatesPromise: null });
      throw readable(error);
    });
    // Null when this kind of install cannot be updated, e.g. a Linux folder that is neither AppImage nor deb.
    if (!result) throw new Error(NOT_INSTALLED);
    this.found = result.isUpdateAvailable;
    return result.isUpdateAvailable ? result.updateInfo.version : undefined;
  }

  async download(onProgress: (percent: number) => void): Promise<string> {
    const updater = this.updater();
    const bundle = process.platform === 'darwin' ? bundleOf(process.execPath) : undefined;
    if (bundle) await prepareSwap(bundle);
    if (process.env['APPIMAGE']) assertReplaceable(process.env['APPIMAGE']);
    // Trying again an install that failed in an earlier launch: nothing was checked in this one.
    if (!this.found && (await this.check()) === undefined) throw new Error('No newer version was found.');
    let downloaded: UpdateDownloadedEvent | undefined;
    const onDownloaded = (event: UpdateDownloadedEvent): void => void (downloaded = event);
    const cancellation = new CancellationToken();
    const silence = setTimeout(() => cancellation.cancel(), SILENCE_MS);
    const onPercent = ({ percent }: ProgressInfo): void => {
      silence.refresh();
      onProgress(percent);
    };
    updater.on('update-downloaded', onDownloaded).on('download-progress', onPercent);
    try {
      // Verifies the sha512 published with the release.
      await updater.downloadUpdate(cancellation);
      clearTimeout(silence);
      if (!downloaded) throw new Error('The download did not complete.');
      this.downloadedFile = downloaded.downloadedFile;
      if (bundle) await stageUpdate(downloaded.downloadedFile, bundle, downloaded.version);
      return downloaded.version;
    } catch (error) {
      log(error);
      throw cancellation.cancelled ? new Error('The download stopped. Check your connection.') : readable(error);
    } finally {
      clearTimeout(silence);
      updater.off('update-downloaded', onDownloaded).off('download-progress', onPercent);
    }
  }

  async install(version: string): Promise<void> {
    writeFileSync(signalFile(), version);
    this.handover.begin();
    try {
      if (process.platform === 'darwin') {
        const script = join(process.resourcesPath, 'swap-mac-app.sh');
        await startSwap({ script, bundle: bundleOf(process.execPath), signalFile: signalFile(), logFile: logFile() });
        app.quit();
      } else this.runInstaller();
    } catch (error) {
      log(error);
      rmSync(signalFile(), { force: true });
      this.handover.abort();
      throw readable(error);
    }
  }

  takeInstallTarget(): string | undefined {
    try {
      const version = readFileSync(signalFile(), 'utf8');
      rmSync(signalFile());
      return version;
    } catch {
      return undefined;
    }
  }

  // The library installs synchronously and tells a failure only through its `error` event.
  private runInstaller(): void {
    const updater = this.updater();
    // It deletes the running AppImage before moving the new one in: keep a copy until that worked.
    const appImage = process.env['APPIMAGE'];
    const backup = `${appImage}.previous`;
    try {
      if (appImage) copyFileSync(appImage, backup);
    } catch (error) {
      rmSync(backup, { force: true });
      throw error;
    }
    // Where the library puts the new file when the name of the current one has a version.
    const renamed = appImage && join(dirname(appImage), basename(this.downloadedFile));
    const halfWritten = renamed && !existsSync(renamed) ? renamed : undefined;
    let failure: Error | undefined;
    const onError = (error: Error): void => void (failure = error);
    updater.on('error', onError);
    updater.quitAndInstall(true, true);
    updater.off('error', onError);
    // Whatever is there after a failure: a full disk leaves half of the new file in its place.
    if (appImage && failure) {
      if (halfWritten) rmSync(halfWritten, { force: true });
      renameSync(backup, appImage);
    } else rmSync(backup, { force: true });
    if (failure) throw failure;
  }

  // Reading `autoUpdater` builds it: only in a packaged app, never in development.
  private updater(): LibraryUpdater {
    if (!app.isPackaged) throw new Error(NOT_INSTALLED);
    if (!this.library) {
      this.library = electronUpdater.autoUpdater;
      this.library.autoDownload = false;
      this.library.autoInstallOnAppQuit = false;
      // Partial downloads cannot be cancelled: a silent server would hold them for ever.
      this.library.disableDifferentialDownload = true;
      // It also logs its `error` events there, so they never go unhandled.
      this.library.logger = { info: log, warn: log, error: log };
    }
    return this.library;
  }
}
