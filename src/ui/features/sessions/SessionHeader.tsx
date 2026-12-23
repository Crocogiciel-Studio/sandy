import { PROVISIONAL_HINT, type SessionState } from './session-state';

// The bar over a session, whatever its view: state dot, name, project and state.
export function SessionHeader({ title, provisional, projectPath, state, stateText }: { title: string; provisional: boolean; projectPath: string; state: SessionState; stateText: string }) {
  return (
    <header className="terminal-header">
      <span className="dot" data-state={state} aria-hidden="true" />
      <strong className="session-name" data-provisional={provisional || undefined} title={provisional ? PROVISIONAL_HINT : title}>
        {title}
      </strong>
      <span className="quiet" title={projectPath}>
        {projectPath.split(/[\\/]/).filter(Boolean).at(-1) ?? projectPath}
      </span>
      <span className="row-state" data-state={state} role="status">
        {stateText}
      </span>
    </header>
  );
}
