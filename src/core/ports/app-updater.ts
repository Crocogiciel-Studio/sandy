export interface AppUpdater {
  // The newer published version, `undefined` when this one is the latest.
  check(): Promise<string | undefined>;
}
