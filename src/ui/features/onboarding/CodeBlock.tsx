import { CopyButton } from '../clipboard/CopyButton';
import { tokenizeShell } from './shell-tokens';

// A shell command to read and copy: highlighted, never executed by sandy.
export function CodeBlock({ code }: { code: string }) {
  return (
    <div className="code">
      <pre>
        <code>
          {code.split('\n').map((line, index) => (
            <span key={index} className="code-line">
              {tokenizeShell(line).map((token, position) => (
                <span key={position} className={`tok-${token.kind}`}>
                  {token.text}
                </span>
              ))}
            </span>
          ))}
        </code>
      </pre>
      <CopyButton text={code} label="Copy the command" className="code-copy" />
    </div>
  );
}
