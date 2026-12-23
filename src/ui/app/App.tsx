import './app.css';
import { useEffect, useRef, useState } from 'react';
import type { SandboxSummary } from '../../contracts/api';
import { LaunchSession, type LaunchRequest } from '../features/sessions/LaunchSession';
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
import { FeedView } from '../features/feed/FeedView';
import { openFeed, type StartedFeed } from '../features/feed/open-feed';

const NEW = 'new';
const SETTINGS = 'settings';
// A formatted session has no screen; the host still takes a size.
const FEED_COLS = 80;
const FEED_ROWS = 24;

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
  // Folder the new-session form starts with, when it was opened from a project's page.
  const [launchPath, setLaunchPath] = useState<string>();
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
      return [...all, { label: same ? `${base} (${same + 1})` : base, projectPath, activity, exitCode, ...handle }];
    });
    setLaunchPath(undefined);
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

  const launch = async ({ agent, projectPath, view }: LaunchRequest): Promise<void> => {
    const { session } = window.sandy;
    await open(
      agent,
      projectPath,
      view === 'formatted'
        ? connectFeed(() => session.start({ agent, projectPath, cols: FEED_COLS, rows: FEED_ROWS, view }))
        : connectTerminal((cols, rows) => session.start({ agent, projectPath, cols, rows })),
    );
  };

  // Re-attaching follows the default view, when the agent has a formatted one.
  const attach = async ({ name, agent, workspaces }: SandboxSummary): Promise<void> => {
    const { session, preferences } = window.sandy;
    const [saved, formatted] = await Promise.all([preferences.get(), session.formattedAgents()]).catch(() => [undefined, [] as string[]] as const);
    const projectPath = workspaces[0] ?? name;
    if (saved?.defaultView === 'formatted' && formatted.includes(agent)) {
      await open(agent, projectPath, connectFeed(() => session.attach({ name, cols: FEED_COLS, rows: FEED_ROWS, view: 'formatted' })));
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
    setLaunchPath(undefined);
    setActive(id);
  }

  function newSandboxOn(projectPath: string): void {
    setError(undefined);
    setLaunchPath(projectPath);
    setActive(NEW);
  }

  const projects = buildProjects(sandboxes.sandboxes, running);
  const page = projects.find((project) => projectViewId(project.path) === active);
  // A project page whose project is gone (last sandbox removed) falls back to the new-session form.
  const orphanPage = active.startsWith('project:') && !page;
  useEffect(() => {
    if (orphanPage) setActive(NEW);
  }, [orphanPage]);

  return (
    <div className="app">
      <Sidebar signedIn={signedIn} projects={projects} error={sandboxes.error} active={active} newSessionId={NEW} settingsId={SETTINGS} onSelect={select} onClose={close} onNewSandbox={newSandboxOn} onAttach={(sandbox) => void sandboxes.whileBusy(sandbox, () => attach(sandbox))} busy={sandboxes.busy} />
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
          return one.view === 'terminal' ? <Terminal key={one.session.id} session={one.session} {...props} /> : <FeedView key={one.session.id} session={one.session} {...props} />;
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
        {active === NEW && <LaunchSession onLaunch={launch} error={error} initialProjectPath={launchPath} />}
      </main>
    </div>
  );
}
