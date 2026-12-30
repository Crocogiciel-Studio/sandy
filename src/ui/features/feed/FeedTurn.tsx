import { memo } from 'react';
import { CopyButton } from '../clipboard/CopyButton';
import { AgentText } from './AgentText';
import { blocksOf, type Turn } from './feed-turns';
import { TaskEnded } from './StatusBar';
import { WorkLog } from './WorkLog';

interface FeedTurnProps {
  turn: Turn;
  // The agent is still on it.
  live: boolean;
  projectPath: string;
}

// Turns are rebuilt on every event, but only the last one changes.
const sameTurn = (before: FeedTurnProps, after: FeedTurnProps): boolean =>
  before.live === after.live &&
  before.projectPath === after.projectPath &&
  before.turn.items.length === after.turn.items.length &&
  before.turn.items.every((item, index) => item === after.turn.items[index]);

// A request, the work it took folded away, and the answer. Open requests are drawn above the composer instead.
export const FeedTurn = memo(function FeedTurn({ turn, live, projectPath }: FeedTurnProps) {
  const blocks = blocksOf(turn.items);
  return (
    <section className="feed-turn">
      {blocks.map((block, index) => {
        const last = index === blocks.length - 1;
        switch (block.type) {
          case 'request':
            return (
              <div key={index} className="feed-user" role="group" aria-label="Your message">
                {block.text}
              </div>
            );
          case 'text':
            return (
              <div key={index} className="feed-answer">
                <AgentText text={block.text} />
                {last && !live && (
                  <CopyButton text={block.text} label="Copy answer as markdown">
                    Copy answer
                  </CopyButton>
                )}
              </div>
            );
          case 'work':
            return <WorkLog key={index} work={block} live={live && last} projectPath={projectPath} />;
          case 'line':
            if (block.item.type === 'notice')
              return (
                <p key={index} className="feed-notice">
                  {block.item.text}
                </p>
              );
            if (block.item.type === 'task-ended') return <TaskEnded key={index} task={block.item} />;
            if (!block.item.outcome) return null;
            return (
              <p key={index} className="feed-resolved">
                {block.item.questions.map((one) => one.header || one.question).join(', ') || 'Question'} {block.item.outcome}
              </p>
            );
        }
      })}
    </section>
  );
}, sameTurn);
