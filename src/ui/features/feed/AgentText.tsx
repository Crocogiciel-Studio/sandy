import { isValidElement, type ReactNode } from 'react';
import Markdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { CopyButton } from '../clipboard/CopyButton';
import { useCopy } from '../clipboard/use-copy';

const textIn = (node: ReactNode): string =>
  typeof node === 'string' ? node : Array.isArray(node) ? node.map(textIn).join('') : isValidElement<{ children?: ReactNode }>(node) ? textIn(node.props.children) : '';

// A code block with its language and a copy button that never scrolls away.
function CodeFence({ children }: { children?: ReactNode }) {
  const code = textIn(children).replace(/\n$/, '');
  const language = isValidElement<{ className?: string }>(children) ? /language-(\S+)/.exec(children.props.className ?? '')?.[1] : undefined;
  return (
    <div className="feed-code">
      <div className="feed-code-bar">
        <span>{language}</span>
        <CopyButton text={code} label="Copy the code" />
      </div>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  );
}

// A command or a path in a sentence: a click copies it, a selection stays a selection.
function InlineCode({ children }: { children?: ReactNode }) {
  const [state, copy] = useCopy();
  return (
    <code data-copy={state} title={state === 'copied' ? 'Copied' : 'Click to copy'} onClick={() => window.getSelection()?.isCollapsed !== false && copy(textIn(children))}>
      {children}
    </code>
  );
}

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
  table: ({ children }) => (
    <div className="feed-table">
      <table>{children}</table>
    </div>
  ),
  pre: ({ children }) => <CodeFence>{children}</CodeFence>,
  code: ({ children }) => <InlineCode>{children}</InlineCode>,
};

const REMARK = [remarkGfm];

export function AgentText({ text }: { text: string }) {
  return (
    <div className="feed-markdown">
      <Markdown remarkPlugins={REMARK} components={COMPONENTS}>
        {text}
      </Markdown>
    </div>
  );
}
