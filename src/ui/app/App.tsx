import './app.css';
import { useEffect, useId, useRef, useState } from 'react';
import type { SandboxSummary } from '../../contracts/api';
import { LaunchSession, type LaunchPreset, type LaunchRequest } from '../features/sessions/LaunchSession';
import { LaunchProgress, type PendingLaunch } from '../features/sessions/LaunchProgress';
import { ProjectPage } from '../features/sessions/ProjectPage';
import { buildProjects, projectViewId } from '../features/sessions/projects';
import { parseTitle } from '../features/terminal/session-title';
import { STATE_TEXT, displayName, isProvisional, sessionState, type OpenSession, type SessionHandle } from '../features/sessions/session-state';
import { Sidebar } from '../features/sessions/Sidebar';
import { useSandboxes } from '../features/sessions/use-sandboxes';
import { SettingsPage } from '../features/settings/SettingsPage';
import { SbxSetup } from '../features/onboarding/SbxSetup';
import { SignInSetup } from '../features/onboarding/SignInSetup';
import { useSbxStatus } from '../features/onboarding/use-sbx-status';
import { useSignIn } from '../features/onboarding/use-sign-in';
import { noticeFor } from '../features/terminal/notify-transition';
import { openTerminal, Terminal, type StartedTerminal } from '../features/terminal/Terminal';
import type { Activity } from '../features/terminal/session-activity';
import type { CommandInsertion } from '../features/feed/Composer';
import { FeedView } from '../features/feed/FeedView';
import { GuidePanel } from '../features/guide/GuidePanel';
import { openFeed, type StartedFeed } from '../features/feed/open-feed';

const NEW = 'new';
const SETTINGS = 'settings';
// A formatted session has no screen; the host still takes a size.
const FEED_COLS = 80;
const FEED_ROWS = 24;
// The launch panel shows the end of sbx's output; launch.log has all of it.
const MAX_LAUNCH_LINES = 500;

interface SessionEvents {
  onExit: (id: string, exitCode: number) => void;
  onActivity: (id: string, activity: Activity) => void;
  onTitle: (id: string, title: string) => void;
}

const connectTerminal =
  (start: (cols: number, rows: number) => Promise<StartedTerminal>) =>
  async ({ onExit, onActivity, onTitle }: SessionEvents) => {
    const result = await openTerminal(start, onExit, onActivity, onTitle);
    return result.ok ? { ok: true as const, handle: { view: 'terminal' as const, session: result.session } } : result;
  };

// The feed's activity drives the same state as a terminal's hooks: dot, sidebar and notifications.
const connectFeed =
  (start: () => Promise<StartedFeed>) =>
  async ({ onExit, onActivity }: SessionEvents) => {
    const result = await openFeed(start, onExit, onActivity);
    if (!result.ok) return result;
    const { feed, exitCode } = result.session.snapshot();
    return { ok: true as const, handle: { view: 'formatted' as const, session: result.session }, activity: feed.activity, exitCode };
  };

// Nothing else works without a usable, signed-in sbx: a setup screen stands in until it is.
export function App() {
  const sbx = useSbxStatus();
  const signIn = useSignIn(sbx.status?.status === 'ok');
  if (!sbx.status) return null;
  if (sbx.status.status !== 'ok') return <SbxSetup status={sbx.status} checking={sbx.checking} onRecheck={sbx.recheck} />;
  if (!signIn.state) return null;
  if (signIn.state === 'signed-out') return <SignInSetup checking={signIn.checking} onRecheck={signIn.recheck} />;
  return <Sessions signedIn={signIn.state === 'signed-in'} />;
}

function Sessions({ signedIn }: { signedIn: boolean }) {
  const [running, setRunning] = useState<OpenSession[]>([]);
  const [active, setActive] = useState<string>(NEW);
  const [error, setError] = useState<string>();
  // What the new-session form starts with: the folder of the project it was opened from,
  // or the choices of a formatted launch that failed or was cancelled.
  const [preset, setPreset] = useState<LaunchPreset>({});
  // Formatted launches still preparing their sandbox, or failed and not dismissed yet.
  const [launches, setLaunches] = useState<PendingLaunch[]>([]);
  const [guideOpen, setGuideOpen] = useState(false);
  const guideId = useId();
  const guideButton = useRef<HTMLButtonElement>(null);
  // The last command the guide put in a formatted session.
  const [insertion, setInsertion] = useState<CommandInsertion & { sessionId: string }>();
  const sandboxes = useSandboxes();
  const { refresh } = sandboxes;

  // Event callbacks outlive the render that created them: they read the latest state through these.
  const latest = useRef({ running, active });
  latest.current = { running, active };

  // Tells the user a session needs them, unless they are looking at it.
  function notifyChange(id: string, change: Pick<OpenSession, 'activity' | 'exitCode'>): void {
    const one = latest.current.running.find((other) => other.session.id === id);
    if (!one) return;
    const looking = latest.current.active === id && document.hasFocus();
    const notice = noticeFor({ previous: sessionState(one), next: sessionState({ ...one, ...change }), looking, name: displayName(one), exitCode: change.exitCode });
    if (notice) window.sandy.notification.notify(id, notice.title, notice.body);
  }

  // A click on a notification brings the session it names to the front, if it is still open.
  useEffect(
    () =>
      window.sandy.notification.onOpenSession((id) => {
        if (latest.current.running.some((one) => one.session.id === id)) setActive(id);
      }),
    [],
  );

  const updateLaunch = (id: string, change: (launch: PendingLaunch) => PendingLaunch): void =>
    setLaunches((all) => all.map((one) => (one.id === id ? change(one) : one)));
  const dropLaunch = (id: string): void => setLaunches((all) => all.filter((one) => one.id !== id));

  useEffect(
    () => window.sandy.session.onLaunchOutput((id, line) => updateLaunch(id, (one) => ({ ...one, lines: [...one.lines, line].slice(-MAX_LAUNCH_LINES) }))),
    [],
  );

  // Opens a formatted session, with a panel on the new-session screen until its sandbox is ready.
  async function openFormatted(agent: string, projectPath: string, title: string, start: (launchId: string) => Promise<StartedFeed>, choices?: LaunchPreset): Promise<void> {
    const id = crypto.randomUUID();
    setLaunches((all) => [...all, { id, title, startedAt: Date.now(), lines: [], choices }]);
    setActive(NEW);
    let failure: string | undefined;
    await open(
      agent,
      projectPath,
      connectFeed(async () => {
        const result = await start(id).catch((reason: unknown) => ({ ok: false as const, message: reason instanceof Error ? reason.message : String(reason) }));
        if (!result.ok) failure = result.message;
        return result;
      }),
    );
    if (failure === undefined) return dropLaunch(id);
    const error = failure;
    // The panel shows the failure; a cancelled launch has nothing to tell.
    setError(undefined);
    setLaunches((all) => all.flatMap((one) => (one.id !== id ? [one] : one.cancelling ? [] : [{ ...one, error }])));
    // Whatever the user looked at meanwhile, the form comes back with what they had chosen.
    if (choices) setPreset(choices);
    // sbx may have created the sandbox before it failed.
    void refresh(true);
  }

  function dismissLaunch({ id, choices }: PendingLaunch): void {
    if (choices) setPreset(choices);
    dropLaunch(id);
  }

  function cancelLaunch(id: string): void {
    updateLaunch(id, (one) => ({ ...one, cancelling: true }));
    window.sandy.session.cancelLaunch(id);
  }

  async function open(
    agent: string,
    projectPath: string,
    connect: (events: SessionEvents) => Promise<{ ok: true; handle: SessionHandle; activity?: Activity; exitCode?: number } | { ok: false; message: string }>,
    // The restored sessions leave the choice of the active one to the caller.
    activate = true,
  ): Promise<string | undefined> {
    setError(undefined);
    const result = await connect({
      onExit: (id, exitCode) => {
        notifyChange(id, { exitCode });
        setRunning((all) => all.map((one) => (one.session.id === id ? { ...one, exitCode } : one)));
        void refresh(true);
      },
      onActivity: (id, activity) => {
        notifyChange(id, { activity });
        setRunning((all) => all.map((one) => (one.session.id === id ? { ...one, activity } : one)));
      },
      onTitle: (id, raw) => {
        const title = parseTitle(raw, agent);
        if (title) setRunning((all) => all.map((one) => (one.session.id === id ? { ...one, title } : one)));
      },
    });
    if (!result.ok) {
      setError(result.message);
      return undefined;
    }
    const { handle, activity, exitCode } = result;
    // Two sessions of the same agent on the same project must stay tellable apart.
    setRunning((all) => {
      const base = agent;
      const same = all.filter((one) => one.projectPath === projectPath && (one.label === base || one.label.startsWith(`${base} (`))).length;
      return [...all, { agent, label: same ? `${base} (${same + 1})` : base, projectPath, activity, exitCode, ...handle }];
    });
    setPreset({});
    if (activate) setActive(handle.session.id);
    void refresh(true);
    return handle.session.id;
  }

  // Sessions kept running by the terminal host while sandy was closed come back with their screen or feed.
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    void (async () => {
      const ids: string[] = [];
      for (const { id, agent, projectPath, view } of await window.sandy.session.listLive()) {
        const opened =
          view === 'formatted'
            ? await open(
                agent,
                projectPath,
                connectFeed(async () => {
                  const history = await window.sandy.feed.attach(id);
                  return history.ok ? { ok: true, id, history } : history;
                }),
                false,
              )
            : await open(
                agent,
                projectPath,
                connectTerminal(async () => {
                  const screen = await window.sandy.terminal.attach(id);
                  return screen.ok ? { ok: true, id, screen } : screen;
                }),
                false,
              );
        if (opened) ids.push(opened);
      }
      const [first] = ids;
      if (first) setActive((current) => (current === NEW ? first : current));
    })();
    // Once, at startup: `open` is recreated on every render.
  }, []);

  const launch = async ({ agent, projectPath, view, workspace, kits, untickedKits }: LaunchRequest): Promise<void> => {
    const { session } = window.sandy;
    if (view === 'formatted') {
      await openFormatted(
        agent,
        projectPath,
        `New ${agent} sandbox`,
        (launchId) => session.start({ agent, projectPath, cols: FEED_COLS, rows: FEED_ROWS, view, workspace, kits, launchId }),
        { agent, projectPath, view, workspace, untickedKits },
      );
    } else {
      await open(agent, projectPath, connectTerminal((cols, rows) => session.start({ agent, projectPath, cols, rows, workspace, kits })));
    }
  };

  // Re-attaching follows the default view, when the agent has a formatted one.
  const attach = async ({ name, agent, workspaces }: SandboxSummary): Promise<void> => {
    const { session, preferences } = window.sandy;
    const [saved, formatted] = await Promise.all([preferences.get(), session.formattedAgents()]).catch(() => [undefined, [] as string[]] as const);
    const projectPath = workspaces[0] ?? name;
    if (saved?.defaultView === 'formatted' && formatted.includes(agent)) {
      await openFormatted(agent, projectPath, name, (launchId) => session.attach({ name, cols: FEED_COLS, rows: FEED_ROWS, view: 'formatted', launchId }));
    } else {
      await open(agent, projectPath, connectTerminal((cols, rows) => session.attach({ name, cols, rows })));
    }
  };

  function close(one: OpenSession): void {
    window.sandy.terminal.close(one.session.id);
    one.session.dispose();
    const remaining = running.filter((other) => other !== one);
    setRunning(remaining);
    if (active === one.session.id) setActive(remaining.at(-1)?.session.id ?? NEW);
  }

  function select(id: string): void {
    if (id === NEW) setError(undefined);
    setPreset({});
    setActive(id);
  }

  function newSandboxOn(projectPath: string): void {
    setError(undefined);
    setPreset({ projectPath });
    setActive(NEW);
  }

  function closeGuide(): void {
    setGuideOpen(false);
    guideButton.current?.focus();
  }

  // Puts a command in the session's input; the user completes and sends it.
  function insertCommand(one: OpenSession, command: string): void {
    if (one.view === 'formatted') return setInsertion({ sessionId: one.session.id, command });
    one.session.xterm.paste(`${command} `);
    one.session.xterm.focus();
  }

  const projects = buildProjects(sandboxes.sandboxes, running);
  const page = projects.find((project) => projectViewId(project.path) === active);
  // A project page whose project is gone (last sandbox removed) falls back to the new-session form.
  const orphanPage = active.startsWith('project:') && !page;
  useEffect(() => {
    if (orphanPage) setActive(NEW);
  }, [orphanPage]);

  return (
    <div className="app" data-guide={guideOpen ? 'open' : undefined}>
      <Sidebar signedIn={signedIn} projects={projects} error={sandboxes.error} active={active} newSessionId={NEW} settingsId={SETTINGS} onSelect={select} onClose={close} onNewSandbox={newSandboxOn} onAttach={(sandbox) => void sandboxes.whileBusy(sandbox, () => attach(sandbox))} busy={sandboxes.busy} guide={{ panelId: guideId, open: guideOpen, button: guideButton, onToggle: () => setGuideOpen(!guideOpen) }} />
      <main className="main">
        {running.map((one) => {
          const props = {
            visible: active === one.session.id,
            ended: one.exitCode !== undefined,
            title: displayName(one),
            provisional: isProvisional(one),
            projectPath: one.projectPath,
            state: sessionState(one),
            stateText: STATE_TEXT[sessionState(one)](one),
          };
          return one.view === 'terminal' ? (
            <Terminal key={one.session.id} session={one.session} {...props} />
          ) : (
            <FeedView key={one.session.id} session={one.session} {...props} insertion={insertion?.sessionId === one.session.id ? insertion : undefined} />
          );
        })}
        {page && (
          <ProjectPage
            project={page}
            sandboxes={sandboxes}
            active={active}
            onSelect={select}
            onClose={close}
            onAttach={attach}
            onNewSandbox={newSandboxOn}
          />
        )}
        {active === SETTINGS && <SettingsPage />}
        {active === NEW && launches.map((one) => <LaunchProgress key={one.id} launch={one} onCancel={() => cancelLaunch(one.id)} onDismiss={() => dismissLaunch(one)} />)}
        {active === NEW && launches.length === 0 && <LaunchSession onLaunch={launch} error={error} preset={preset} />}
      </main>
      <GuidePanel id={guideId} open={guideOpen} session={running.find((one) => one.session.id === active)} onClose={closeGuide} onInsert={insertCommand} />
    </div>
  );
}
