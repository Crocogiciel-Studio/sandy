import { describe, expect, it } from 'vitest';
import { lineEditInputFor } from './line-edit-key';

const key = (overrides: Partial<Parameters<typeof lineEditInputFor>[0]> = {}) => ({
  type: 'keydown',
  key: 'ArrowLeft',
  metaKey: true,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  ...overrides,
});

describe('lineEditInputFor', () => {
  it('maps Cmd+Left to start of line', () => {
    expect(lineEditInputFor(key())).toBe('\x01');
  });

  it('maps Cmd+Right to end of line', () => {
    expect(lineEditInputFor(key({ key: 'ArrowRight' }))).toBe('\x05');
  });

  it('maps Cmd+Backspace to delete to start of line', () => {
    expect(lineEditInputFor(key({ key: 'Backspace' }))).toBe('\x15');
  });

  it('leaves keys without Cmd alone', () => {
    expect(lineEditInputFor(key({ metaKey: false }))).toBeUndefined();
  });

  it('leaves other modifier combinations alone', () => {
    expect(lineEditInputFor(key({ shiftKey: true }))).toBeUndefined();
    expect(lineEditInputFor(key({ altKey: true }))).toBeUndefined();
    expect(lineEditInputFor(key({ ctrlKey: true }))).toBeUndefined();
  });

  it('ignores keyup and other keys', () => {
    expect(lineEditInputFor(key({ type: 'keyup' }))).toBeUndefined();
    expect(lineEditInputFor(key({ key: 'a' }))).toBeUndefined();
  });
});
