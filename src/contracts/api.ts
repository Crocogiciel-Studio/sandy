// The API the preload exposes to the renderer as `window.sandy`.
export interface SandyApi {
  terminal: TerminalApi;
  session: SessionApi;
  sbx: SbxApi;
  files: FilesApi;
  notification: NotificationApi;
  preferences: PreferencesApi;
  feed: FeedApi;
  update: UpdateApi;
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
  // The kits a new sandbox of the agent can have; empty for an agent without any.
  listKits(agent: string): Promise<KitInfo[]>;
  start(request: StartSessionRequest): Promise<StartSessionResult>;
  listSandboxes(): Promise<ListSandboxesResult>;
  // Closes the sandbox's open sessions first, then stops or deletes it.
  stopSandbox(name: string): Promise<ActionResult>;
  removeSandbox(name: string): Promise<ActionResult>;
  // Re-attaches the agent of an existing sandbox.
  attach(request: AttachSessionRequest): Promise<StartSessionResult>;
  // What sbx prints while it prepares the sandbox of a launch, line by line.
  onLaunchOutput(listener: (launchId: string, line: string) => void): () => void;
  // Gives up on a launch still preparing its sandbox: its start or attach then resolves with a failure.
  cancelLaunch(launchId: string): void;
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
  // Agents that can open in the formatted view; any other opens in a terminal.
  formattedAgents(): Promise<string[]>;
}

// A formatted session: the agent's structured feed instead of a screen.
export interface FeedApi {
  // Everything the session exchanged so far. Live events for it arrive only after this resolves.
  attach(id: string): Promise<AttachFeedResult>;
  // Refused when malformed, or when it answers no open request.
  send(id: string, reply: Reply): Promise<ActionResult>;
  onEvents(listener: (id: string, events: FeedEvent[]) => void): () => void;
  onExit(listener: (id: string, exitCode: number) => void): () => void;
}

// `truncated`: the oldest lines were dropped, so the feed misses its start.
export type AttachFeedResult = { ok: true; events: FeedEvent[]; truncated: boolean } | { ok: false; message: string };

// Mirrors of src/core/domain/feed.ts: the renderer imports only contracts.
export type SessionView = 'terminal' | 'formatted';

// Mirror of src/core/domain/workspace-mode.ts.
export type WorkspaceMode = 'mounted' | 'cloned';

// Mirror of src/core/ports/sandbox-provider.ts: something preinstalled in a new sandbox.
export interface KitInfo {
  id: string;
  label: string;
  // What it brings, in one line.
  hint: string;
  // Ids of the kits it cannot work without: always installed with it.
  requires: readonly string[];
}

export interface QuestionOption {
  label: string;
  description: string;
}

export interface Question {
  // Also the key of its answer.
  question: string;
  header: string;
  options: readonly QuestionOption[];
  multiSelect: boolean;
}

// `oldText` is empty when the whole file is written.
export interface TextEdit {
  oldText: string;
  newText: string;
}

export type RequestOutcome = 'allowed' | 'denied' | 'answered' | 'cancelled';

// Work that goes on after the agent's turn ends.
export interface BackgroundTask {
  id: string;
  kind: 'command' | 'agent' | 'other';
  title: string;
  // Epoch milliseconds.
  startedAt?: number;
}

export type TaskOutcome = 'completed' | 'failed' | 'stopped';

// Something the user can ask by name at the start of a message: a slash command, a skill.
export interface AgentCommand {
  // As it is typed, sign included: "/clear", "$review".
  name: string;
  description: string;
  argumentHint?: string;
  aliases?: readonly string[];
}

export type FeedEvent =
  | { type: 'user-message'; text: string }
  // Raw markdown.
  | { type: 'agent-text'; text: string }
  // `command`: the whole shell command, when the call runs one; `summary` may cut it.
  | { type: 'tool-call'; id: string; name: string; summary: string; command?: string }
  // `callId` links it to its tool-call or file-edit. `truncated`: `text` was cut for display.
  // `subagent`: a subagent did it, maybe after the turn ended.
  | { type: 'tool-result'; callId: string; isError: boolean; text: string; truncated: boolean; subagent?: true }
  | { type: 'file-edit'; id: string; tool: string; path: string; edits: readonly TextEdit[]; subagent?: true }
  | { type: 'permission-request'; requestId: string; tool: string; summary: string; reason?: string }
  | { type: 'question'; requestId: string; questions: readonly Question[] }
  | { type: 'request-resolved'; requestId: string; outcome: RequestOutcome }
  | { type: 'turn-ended'; isError: boolean }
  // Every command the agent offers: replaces the previous list.
  | { type: 'commands-changed'; commands: readonly AgentCommand[] }
  // Every background task still running: replaces the previous list.
  | { type: 'tasks-changed'; tasks: readonly BackgroundTask[] }
  | { type: 'task-progress'; id: string; text: string }
  | { type: 'task-ended'; kind: BackgroundTask['kind']; title: string; outcome: TaskOutcome; durationMs?: number }
  | { type: 'notice'; text: string };

// `answers` maps each question to its answer (several choices comma-separated).
export type Reply =
  | { type: 'message'; text: string }
  | { type: 'permission'; requestId: string; allow: boolean; message?: string }
  | { type: 'answers'; requestId: string; answers: Readonly<Record<string, string>> };

export interface NotificationApi {
  // System notification for a session; clicking it shows the window and fires onOpenSession.
  notify(id: string, title: string, body: string): void;
  onOpenSession(listener: (id: string) => void): () => void;
}

export interface Preferences {
  notifications: boolean;
  // Hosts the blocked-domain banner stays silent about, per sandbox name.
  ignoredHosts: Readonly<Record<string, readonly string[]>>;
  // How a new session opens unless chosen otherwise at launch.
  defaultView: SessionView;
  // What a new sandbox works on unless chosen otherwise at launch.
  defaultWorkspace: WorkspaceMode;
  checkForUpdates: boolean;
}

export interface PreferencesApi {
  get(): Promise<Preferences>;
  setNotifications(enabled: boolean): Promise<Preferences>;
  setCheckForUpdates(enabled: boolean): Promise<Preferences>;
  // Warns again about a host ignored for a sandbox.
  unignoreHost(sandbox: string, host: string): Promise<Preferences>;
  setDefaultView(view: SessionView): Promise<Preferences>;
  setDefaultWorkspace(mode: WorkspaceMode): Promise<Preferences>;
}

// `version` is always the newer one. A failure without a version is a check that failed.
export type UpdateState =
  | { status: 'idle' }
  | { status: 'checking' }
  | { status: 'up-to-date' }
  | { status: 'available'; version: string }
  | { status: 'downloading'; version: string; percent: number }
  | { status: 'ready'; version: string }
  | { status: 'installing'; version: string }
  | { status: 'failed'; message: string; version?: string };

export interface UpdateInfo {
  // The running version.
  appVersion: string;
  state: UpdateState;
}

// Where every version can be downloaded. The shell opens this fixed address; the renderer never supplies one.
export const RELEASES_URL = 'https://github.com/Crocogiciel-Studio/sandy/releases/latest';

export interface UpdateApi {
  state(): Promise<UpdateInfo>;
  // These three tell their progress and result through onChange.
  check(): Promise<void>;
  download(): Promise<void>;
  // Quits to install; asks first when sessions are running, since they end.
  install(): Promise<void>;
  // Opens RELEASES_URL in the browser.
  openReleases(): Promise<void>;
  onChange(listener: (state: UpdateState) => void): () => void;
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
  // Defaults to `terminal`; `formatted` opens a terminal anyway for an agent without a formatted view.
  view?: SessionView;
  // Defaults to `mounted`; `cloned` works on a private Git clone of the project.
  workspace?: WorkspaceMode;
  // Ids from `listKits`: every kit of the agent when missing, none when empty.
  kits?: string[];
  // Chosen by the caller, to follow or cancel the launch.
  launchId?: string;
}

// `data` redraws the session in a terminal of `cols` x `rows`.
export type AttachTerminalResult = { ok: true; cols: number; rows: number; data: string } | { ok: false; message: string };

export interface LiveSession {
  id: string;
  agent: string;
  projectPath: string;
  view: SessionView;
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
  // Set when it works on a private Git clone instead of the mounted folder.
  cloned?: boolean;
}

export type ListSandboxesResult = { ok: true; sandboxes: SandboxSummary[] } | { ok: false; message: string };

export interface AttachSessionRequest {
  name: string;
  cols: number;
  rows: number;
  // As for StartSessionRequest. `formatted` continues the sandbox's last conversation when sandy knows it.
  view?: SessionView;
  launchId?: string;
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
