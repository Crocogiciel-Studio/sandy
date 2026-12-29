export interface AppUpdater {
  // The newer published version, `undefined` when this one is the latest.
  check(): Promise<string | undefined>;
  // Resolves with the version now verified and ready to install.
  download(onProgress: (percent: number) => void): Promise<string>;
  // Resolves once sandy is quitting to be replaced. When it rejects, this version goes on running.
  install(version: string): Promise<void>;
  // The version the last install aimed for, told once. Taking it also tells the installer that sandy has started.
  takeInstallTarget(): string | undefined;
}
