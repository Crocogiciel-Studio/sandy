// Where sandy stands on its own update. `version` is always the newer one, never the running one.
export type UpdateState =
  | { status: 'idle' }
  | { status: 'checking' }
  | { status: 'up-to-date' }
  | { status: 'available'; version: string }
  | { status: 'downloading'; version: string; percent: number }
  | { status: 'ready'; version: string }
  | { status: 'installing'; version: string }
  // Without a version, it is the check itself that failed.
  | { status: 'failed'; message: string; version?: string };
