import { useState } from 'react';
import type { ActionResult, Question, Reply } from '../../../contracts/api';
import type { OpenRequest } from './feed-state';

const failed = (cause: unknown): ActionResult => ({ ok: false, message: cause instanceof Error ? cause.message : String(cause) });

// A request the agent is blocked on, answered from the view. Never takes the focus: the user may be typing.
export function RequestCard({ sessionId, request }: { sessionId: string; request: OpenRequest }) {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string>();

  async function send(reply: Reply): Promise<void> {
    setError(undefined);
    setSending(true);
    const result = await window.sandy.feed.send(sessionId, reply).catch(failed);
    setSending(false);
    if (!result.ok) setError(result.message);
  }

  return (
    <section className="feed-request" aria-label={request.type === 'question' ? 'Question from the agent' : 'Permission request'}>
      {request.type === 'permission-request' ? (
        <>
          <p>
            Allow <strong>{request.tool}</strong>?
          </p>
          {request.summary && <pre className="feed-request-input">{request.summary}</pre>}
          {request.reason && <p className="quiet">{request.reason}</p>}
          <div className="feed-request-actions">
            <button type="button" disabled={sending} onClick={() => void send({ type: 'permission', requestId: request.requestId, allow: false })}>
              Deny
            </button>
            <button type="button" className="allow" disabled={sending} onClick={() => void send({ type: 'permission', requestId: request.requestId, allow: true })}>
              Allow
            </button>
          </div>
        </>
      ) : (
        <Questions questions={request.questions} sending={sending} onAnswer={(answers) => void send({ type: 'answers', requestId: request.requestId, answers })} />
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </section>
  );
}

// Each question takes the chosen options and the free text, comma-separated.
function Questions({ questions, sending, onAnswer }: { questions: readonly Question[]; sending: boolean; onAnswer: (answers: Record<string, string>) => void }) {
  const [chosen, setChosen] = useState<Record<string, readonly string[]>>({});
  const [other, setOther] = useState<Record<string, string>>({});
  const answerOf = (question: Question): string => [...(chosen[question.question] ?? []), ...(other[question.question]?.trim() ? [other[question.question]!.trim()] : [])].join(', ');
  const answers = (): Record<string, string> => Object.fromEntries(questions.map((question) => [question.question, answerOf(question)]));
  const complete = questions.every((question) => answerOf(question) !== '');
  // A lone single-choice question is answered by its option.
  const immediate = questions.length === 1 && !questions[0]!.multiSelect;

  function choose(question: Question, label: string): void {
    if (immediate) return onAnswer({ [question.question]: label });
    setChosen((all) => {
      const current = all[question.question] ?? [];
      const next = question.multiSelect ? (current.includes(label) ? current.filter((one) => one !== label) : [...current, label]) : [label];
      return { ...all, [question.question]: next };
    });
  }

  return (
    <form
      className="feed-questions"
      onSubmit={(event) => {
        event.preventDefault();
        if (complete) onAnswer(answers());
      }}
    >
      {questions.map((question) => (
        <fieldset key={question.question} disabled={sending}>
          <legend>
            {question.header && <span className="quiet">{question.header} · </span>}
            {question.question}
            {question.multiSelect && <span className="quiet"> (several choices)</span>}
          </legend>
          <div className="feed-options">
            {question.options.map((option) => (
              <button
                key={option.label}
                type="button"
                aria-pressed={immediate ? undefined : (chosen[question.question] ?? []).includes(option.label)}
                onClick={() => choose(question, option.label)}
              >
                <span>{option.label}</span>
                {option.description && <span className="quiet">{option.description}</span>}
              </button>
            ))}
          </div>
          <input
            aria-label={`Other answer to: ${question.question}`}
            placeholder="Other answer"
            value={other[question.question] ?? ''}
            onChange={(event) => setOther((all) => ({ ...all, [question.question]: event.target.value }))}
          />
        </fieldset>
      ))}
      <div className="feed-request-actions">
        <button type="submit" className="allow" disabled={sending || !complete}>
          Send answer
        </button>
      </div>
    </form>
  );
}
