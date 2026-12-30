import type { FeedEvent } from '../../../contracts/api';
import { formatDuration, useTick } from '../sessions/elapsed';
import type { FeedState, RunningTask } from './feed-state';

const KIND: Record<RunningTask['kind'], string> = { command: 'Command', agent: 'Agent', other: 'Task' };

export function headlineOf({ activity, failed, items }: FeedState, ended: boolean): string {
  if (ended) return 'Session ended';
  if (activity === 'working') return 'Working…';
  if (activity === 'attention') return 'Your answer is needed';
  if (failed) return 'Stopped on an error. Your turn';
  return items.some((item) => item.type !== 'notice') ? 'Done. Your turn' : 'Ready. Your turn';
}

// Who has the next move, and what still runs in the background, even once the agent's turn is over.
export function StatusBar({ feed, ended }: { feed: FeedState; ended: boolean }) {
  const tasks = ended ? [] : feed.tasks;
  const state = ended ? 'ended' : feed.activity;
  useTick(tasks.length > 0);
  return (
    <section className="feed-status" data-state={state} aria-label="Session status">
      <div className="feed-status-line">
        <span className="dot" data-state={state} aria-hidden="true" />
        <strong role="status">{headlineOf(feed, ended)}</strong>
        {tasks.length > 0 && <span className="quiet">{tasks.length} running in background</span>}
      </div>
      {tasks.map((task) => (
        <div key={task.id} className="feed-task">
          <span className="dot" data-state="working" aria-hidden="true" />
          <span className="feed-task-title" title={task.title}>
            {KIND[task.kind]}: {task.title}
            {task.progress && <span className="quiet"> · {task.progress}</span>}
          </span>
          {task.startedAt !== undefined && <span className="feed-time">{formatDuration(Date.now() - task.startedAt)}</span>}
        </div>
      ))}
    </section>
  );
}

const OUTCOME = { completed: 'finished', failed: 'failed', stopped: 'stopped' } as const;

// Kept in the thread: it is also why the agent speaks again without being asked.
export function TaskEnded({ task }: { task: Extract<FeedEvent, { type: 'task-ended' }> }) {
  return (
    <p className="feed-task-ended" data-outcome={task.outcome}>
      <strong>
        {KIND[task.kind]} {OUTCOME[task.outcome]}
      </strong>
      : {task.title}
      {task.durationMs !== undefined && <span className="quiet"> · {formatDuration(task.durationMs)}</span>}
    </p>
  );
}
