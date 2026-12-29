import { describe, expect, it } from 'vitest';
import { isWebLink } from './web-link';

describe('isWebLink', () => {
  it.each(['https://github.com/a/b/pull/1', 'http://localhost:3000'])('accepts %s', (url) => {
    expect(isWebLink(url)).toBe(true);
  });

  it.each(['', 'about:blank', 'file:///etc/passwd', 'javascript:alert(1)', 'vscode://file/x', 'github.com'])('refuses "%s"', (url) => {
    expect(isWebLink(url)).toBe(false);
  });
});
