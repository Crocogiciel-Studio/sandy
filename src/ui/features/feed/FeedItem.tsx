import { memo, type ReactNode } from 'react';
import Markdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { FeedItem as Item, ToolResult } from './feed-state';
import { FileDiff } from './FileDiff';

// Links and images never navigate or load: the address is shown on hover.
const COMPONENTS: Components = {
  a: ({ href, children }) => (
    <span className="feed-link" title={href}>
      {children}
    </span>
  ),
  img: ({ src, alt }) => (
    <span className="feed-link" title={typeof src === 'string' ? src : undefined}>
      {alt || 'image'}
    </span>
  ),
};

const REMARK = [remarkGfm];

type Status = 'running' | 'stopped' | 'ok' | 'error';
const STATUS_TEXT: Record<Status, string> = { running: 'running', stopped: 'stopped', ok: 'done', error: 'failed' };
const statusOf = ({ result, stopped }: { result?: ToolResult; stopped?: true }): Status =>
  result ? (result.isError ? 'error' : 'ok') : stopped ? 'stopped' : 'running';

function ToolOutput({ result }: { result: ToolResult }) {
  if (!result.text) return null;
  return (
    <>
      <pre className="feed-output">{result.text}</pre>
      {result.truncated && <p className="quiet feed-indent">Output cut for display.</p>}
    </>
  );
}

function ToolLine({ name, summary, status, open, children }: { name: string; summary: string; status: Status; open?: boolean; children: ReactNode }) {
  return (
    <details className="feed-tool" data-status={status} open={open}>
      <summary>
        <span className="chevron" aria-hidden="true" />
        <span className="feed-tool-name">{name}</span>
        <span className="feed-tool-summary" title={summary}>
          {summary}
        </span>
        <span className="feed-tool-status">{STATUS_TEXT[status]}</span>
      </summary>
      {children}
    </details>
  );
}

// One entry of the thread. Open requests are drawn above the composer instead.
export const FeedItem = memo(function FeedItem({ item }: { item: Item }) {
  switch (item.type) {
    case 'user-message':
      return <div className="feed-user">{item.text}</div>;
    case 'agent-text':
      return (
        <div className="feed-markdown">
          <Markdown remarkPlugins={REMARK} components={COMPONENTS}>
            {item.text}
          </Markdown>
        </div>
      );
    case 'notice':
      return <p className="feed-notice">{item.text}</p>;
    case 'tool-call':
      return (
        <ToolLine name={item.name} summary={item.summary} status={statusOf(item)}>
          {item.result ? <ToolOutput result={item.result} /> : <p className="quiet feed-indent">{item.stopped ? 'No output.' : 'No output yet.'}</p>}
        </ToolLine>
      );
    case 'file-edit':
      return (
        <ToolLine name={item.tool} summary={item.path} status={statusOf(item)} open>
          <FileDiff edits={item.edits} />
          {item.result?.isError && <ToolOutput result={item.result} />}
        </ToolLine>
      );
    case 'permission-request':
      if (!item.outcome) return null;
      return (
        <p className="feed-resolved">
          Permission for {item.tool} <span className="feed-tool-summary">{item.summary}</span> {item.outcome}
        </p>
      );
    case 'question':
      if (!item.outcome) return null;
      return (
        <p className="feed-resolved">
          {item.questions.map((one) => one.header || one.question).join(', ') || 'Question'} {item.outcome}
        </p>
      );
  }
});
