// The API the preload exposes to the renderer as `window.sandy`.
export interface SandyApi {
  terminal: TerminalApi;
  session: SessionApi;
  sbx: SbxApi;
  files: FilesApi;
  notification: NotificationApi;
  preferences: PreferencesApi;
}

export interface TerminalApi {
  write(id: string, data: string): void;
  resize(id: string, cols: number, rows: number): void;
  close(id: string): void;
  // The screen of a session that kept running without this window. Live data for it arrives only after this resolves.
  attach(id: string): Promise<AttachTerminalResult>;
  onData(listener: (id: string, data: string) => void): () => void;
  onExit(listener: (id: string, exitCode: number) => void): () => void;
}

export interface SessionApi {
  pickProject(): Promise<string | undefined>;
  listAgents(): Promise<string[]>;
  start(request: StartSessionRequest): Promise<StartSessionResult>;
  listSandboxes(): Promise<ListSandboxesResult>;
  // Closes the sandbox's open sessions first, then stops or deletes it.
  stopSandbox(name: string): Promise<ActionResult>;
  removeSandbox(name: string): Promise<ActionResult>;
  // Re-attaches the agent of an existing sandbox.
  attach(request: AttachSessionRequest): Promise<StartSessionResult>;
  // Makes dropped host files reachable by the session's agent; resolves with the paths to type.
  prepareDrop(id: string, hostPaths: string[]): Promise<PrepareDropResult>;
  // Hosts (`name[:port]`) the session's agent tried to reach and sbx still blocks for its sandbox.
  blockedHosts(id: string): Promise<BlockedHostsResult>;
  // Allows one of those hosts for the session's sandbox only; refused if it is not blocked right now.
  allowHost(id: string, host: string): Promise<ActionResult>;
  // Sessions still running in the terminal host, e.g. after sandy was quit and relaunched.
  listLive(): Promise<LiveSession[]>;
  // Stops warning about a blocked host (`name[:port]`) for the session's sandbox only. It stays blocked.
  ignoreHost(id: string, host: string): Promise<ActionResult>;
  // Same for a clipboard image (png, jpeg, gif or webp): resolves with the sandbox path to type.
  pasteImage(id: string, image: ArrayBuffer, mimeType: string): Promise<PrepareDropResult>;
}

export interface NotificationApi {
  // System notification for a session; clicking it shows the window and fires onOpenSession.
  notify(id: string, title: string, body: string): void;
  onOpenSession(listener: (id: string) => void): () => void;
}

export interface Preferences {
  notifications: boolean;
  // Hosts the blocked-domain banner stays silent about, per sandbox name.
  ignoredHosts: Readonly<Record<string, readonly string[]>>;
}

export interface PreferencesApi {
  get(): Promise<Preferences>;
  setNotifications(enabled: boolean): Promise<Preferences>;
  // Warns again about a host ignored for a sandbox.
  unignoreHost(sandbox: string, host: string): Promise<Preferences>;
}

export interface FilesApi {
  // Absolute host paths of dropped files; empty entries (files not backed by disk) are omitted.
  pathsFor(files: File[]): string[];
}

export interface StartSessionRequest {
  agent: string;
  projectPath: string;
  cols: number;
  rows: number;
}

// `data` redraws the session in a terminal of `cols` x `rows`.
export type AttachTerminalResult = { ok: true; cols: number; rows: number; data: string } | { ok: false; message: string };

export interface LiveSession {
  id: string;
  agent: string;
  projectPath: string;
}

export type StartSessionResult = { ok: true; id: string } | { ok: false; message: string };

export type BlockedHostsResult = { ok: true; hosts: string[] } | { ok: false; message: string };

export type PrepareDropResult = { ok: true; paths: string[] } | { ok: false; message: string };

export interface SandboxSummary {
  name: string;
  agent: string;
  status: string;
  workspaces: string[];
  lastUsedAt?: string;
}

export type ListSandboxesResult = { ok: true; sandboxes: SandboxSummary[] } | { ok: false; message: string };

export interface AttachSessionRequest {
  name: string;
  cols: number;
  rows: number;
}

export type ActionResult = { ok: true } | { ok: false; message: string };

// Whether the `sbx` CLI can be used, apart from sign-in. `error`: sbx is there but would not report its version.
export type SbxStatus =
  | { status: 'ok'; version: string }
  | { status: 'missing' }
  | { status: 'outdated'; version: string; minimum: string }
  | { status: 'error'; message: string };

// Docker's install instructions for sbx. The shell opens this fixed address; the renderer never supplies one.
export const SBX_INSTALL_URL = 'https://docs.docker.com/ai/sandboxes/install/';

// Whether sbx is signed in to Docker. `unknown`: sbx could not tell, so sandy does not block on it.
export type SignInState = 'signed-in' | 'signed-out' | 'unknown';

export interface SbxApi {
  check(): Promise<SbxStatus>;
  checkSignIn(): Promise<SignInState>;
  // Opens a terminal on `sbx login` (browser OAuth); resolves with its id, closed like any session terminal.
  signIn(cols: number, rows: number): Promise<StartSessionResult>;
  // Opens SBX_INSTALL_URL in the browser.
  openInstallGuide(): Promise<void>;
  // The host OS (Node's process.platform), which picks the install instructions.
  platform: string;
}
