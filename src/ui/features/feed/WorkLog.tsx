import { useMemo } from 'react';
import { CopyButton } from '../clipboard/CopyButton';
import type { ToolResult } from './feed-state';
import { changedFiles, shortPath, statusOf, summarizeWork, type Block, type ChangedFile, type Status, type Step } from './feed-turns';
import { FileDiff } from './FileDiff';
import { lineDiff } from './line-diff';

const STATUS_TEXT: Record<Status, string> = { running: 'running', stopped: 'stopped', ok: '', error: 'failed' };
// Past this, only the latest calls keep a mark.
const MAX_MARKS = 40;

function Output({ result }: { result: ToolResult }) {
  if (!result.text) return null;
  return (
    <>
      <div className="feed-copyable">
        <pre className="feed-output">{result.text}</pre>
        <CopyButton text={result.text} label={result.truncated ? 'Copy the output shown' : 'Copy the output'} />
      </div>
      {result.truncated && <p className="quiet">Output cut for display.</p>}
    </>
  );
}

function StepLine({ step }: { step: Step }) {
  if (step.type === 'agent-text') return <p className="feed-aside">{step.text}</p>;
  if (step.type === 'permission-request') {
    if (!step.outcome) return null;
    return (
      <p className="feed-resolved">
        Permission for {step.tool} <span className="feed-tool-summary">{step.summary}</span> {step.outcome}
      </p>
    );
  }
  const status = statusOf(step);
  return (
    <details className="feed-tool" data-status={status}>
      <summary>
        <span className="chevron" aria-hidden="true" />
        <span className="feed-tool-name">{step.name}</span>
        <span className="feed-tool-summary" title={step.summary}>
          {step.summary}
        </span>
        <span className="feed-tool-status">{STATUS_TEXT[status]}</span>
      </summary>
      <div className="feed-detail">
        {step.command && (
          <div className="feed-copyable">
            <pre className="feed-output">{step.command}</pre>
            <CopyButton text={step.command} label="Copy the command" />
          </div>
        )}
        {step.result ? <Output result={step.result} /> : <p className="quiet">{step.stopped ? 'No output.' : 'No output yet.'}</p>}
      </div>
    </details>
  );
}

function FileLine({ file, projectPath }: { file: ChangedFile; projectPath: string }) {
  const { added, removed } = useMemo(() => {
    const lines = file.edits.flatMap((edit) => lineDiff(edit.oldText, edit.newText));
    return { added: lines.filter((line) => line.kind === 'added').length, removed: lines.filter((line) => line.kind === 'removed').length };
  }, [file]);
  const path = shortPath(file.path, projectPath);
  const name = path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1);
  return (
    <details className="feed-file" data-status={file.status}>
      <summary title={file.path}>
        <span className="chevron" aria-hidden="true" />
        <span className="feed-file-name">{name}</span>
        <span className="feed-file-folder">{path.slice(0, -name.length)}</span>
        <span className="feed-tool-status">{STATUS_TEXT[file.status]}</span>
        {file.status !== 'error' && (
          <span className="feed-file-counts">
            <span data-kind="added" aria-label={`${added} lines added`}>
              +{added}
            </span>
            <span data-kind="removed" aria-label={`${removed} lines removed`}>
              −{removed}
            </span>
          </span>
        )}
      </summary>
      <FileDiff edits={file.edits} />
      {file.errors.map((result, index) => (
        <Output key={index} result={result} />
      ))}
    </details>
  );
}

// What the agent did between two texts: one line that unfolds, then the files it changed.
export function WorkLog({ work, live, projectPath }: { work: Extract<Block, { type: 'work' }>; live: boolean; projectPath: string }) {
  const { headline, problems, marks } = summarizeWork(work.steps, live);
  // A permission still open is drawn above the composer: alone, it leaves nothing to show here.
  const hasSteps = work.steps.some((step) => step.type !== 'permission-request' || step.outcome);
  const files = changedFiles(work.edits);
  if (!hasSteps && files.length === 0) return null;
  return (
    <div className="feed-work">
      {hasSteps && (
        <details className="feed-steps" data-live={live || undefined}>
          <summary>
            <span className="chevron" aria-hidden="true" />
            <span className="feed-steps-headline">{headline}</span>
            {problems && <span className="feed-steps-problems">{problems}</span>}
            <span className="feed-marks" aria-hidden="true">
              {marks.slice(-MAX_MARKS).map((mark, index) => (
                <span key={index} data-status={mark} />
              ))}
            </span>
          </summary>
          <div className="feed-steps-list">
            {work.steps.map((step, index) => (
              <StepLine key={index} step={step} />
            ))}
          </div>
        </details>
      )}
      {files.map((file) => (
        <FileLine key={`${file.status === 'error'}:${file.path}`} file={file} projectPath={projectPath} />
      ))}
    </div>
  );
}
