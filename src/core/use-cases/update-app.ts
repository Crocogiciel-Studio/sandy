import type { UpdateState } from '../domain/update-state';
import type { AppUpdater } from '../ports/app-updater';

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

// Holds the one update state the user sees, and decides what may change it.
export class UpdateApp {
  private current: UpdateState = { status: 'idle' };
  private checking?: Promise<void>;
  // The user is waiting for the running check: it must tell its result, even a failure.
  private asked = false;

  constructor(
    private readonly updater: AppUpdater,
    private readonly checksAutomatically: () => boolean,
    private readonly onChange: (state: UpdateState) => void,
  ) {}

  get state(): UpdateState {
    return this.current;
  }

  // An automatic check is silent: it shows nothing until it finds an answer.
  async check({ manual }: { manual: boolean }): Promise<void> {
    if (!manual && !this.checksAutomatically()) return;
    if (!this.mayCheck(manual)) return;
    if (manual) {
      this.asked = true;
      this.set({ status: 'checking' });
    }
    this.checking ??= this.search().finally(() => {
      this.checking = undefined;
      this.asked = false;
    });
    await this.checking;
  }

  async download(): Promise<void> {
    if (this.current.status !== 'available' && this.current.status !== 'failed') return;
    const { version } = this.current;
    if (version === undefined) return;
    const progress = (percent: number): void => this.set({ status: 'downloading', version, percent });
    progress(0);
    try {
      this.set({ status: 'ready', version: await this.updater.download(progress) });
    } catch (error) {
      this.set({ status: 'failed', message: messageOf(error), version });
    }
  }

  // `stopSessions` resolves false when the user would rather keep them: the update then stays ready.
  async install(stopSessions: () => Promise<boolean>): Promise<void> {
    if (this.current.status !== 'ready') return;
    const { version } = this.current;
    this.set({ status: 'installing', version });
    try {
      if (await stopSessions()) await this.updater.install(version);
      else this.set({ status: 'ready', version });
    } catch (error) {
      this.set({ status: 'failed', message: messageOf(error), version });
    }
  }

  // Called once sandy is up: another version than the one last installed means that install failed.
  confirmLaunch(appVersion: string): void {
    const version = this.updater.takeInstallTarget();
    if (version !== undefined && version !== appVersion) this.set({ status: 'failed', message: 'The new version could not be installed.', version });
  }

  private async search(): Promise<void> {
    let found: UpdateState;
    try {
      const version = await this.updater.check();
      found = version === undefined ? { status: 'up-to-date' } : { status: 'available', version };
    } catch (error) {
      if (!this.asked) return;
      found = { status: 'failed', message: messageOf(error) };
    }
    // The user may have moved on while an automatic check ran.
    if (this.mayCheck(this.asked)) this.set(found);
  }

  private mayCheck(manual: boolean): boolean {
    switch (this.current.status) {
      case 'downloading':
      case 'ready':
      case 'installing':
        return false;
      case 'failed':
        // A failed update keeps its message and link; a check that failed must not stop the daily ones.
        return manual || this.current.version === undefined;
      default:
        return true;
    }
  }

  private set(state: UpdateState): void {
    this.current = state;
    this.onChange(state);
  }
}
