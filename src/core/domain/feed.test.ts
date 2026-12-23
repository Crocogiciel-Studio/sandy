import { describe, expect, it } from 'vitest';
import { MAX_REPLY_CHARS, parseReply } from './feed';

describe('parseReply', () => {
  it.each([
    { type: 'message', text: 'add a test' },
    { type: 'permission', requestId: 'r1', allow: true },
    { type: 'permission', requestId: 'r1', allow: false, message: '' },
    { type: 'answers', requestId: 'r2', answers: { 'Which file?': 'a.ts, b.ts' } },
  ])('accepts %j', (reply) => {
    expect(parseReply(reply)).toEqual(reply);
  });

  it.each([
    ['not an object', 'hello'],
    ['an array', [{ type: 'message', text: 'x' }]],
    ['an unknown type', { type: 'shell', text: 'x' }],
    ['an empty message', { type: 'message', text: '  ' }],
    ['a message too long', { type: 'message', text: 'x'.repeat(MAX_REPLY_CHARS + 1) }],
    ['an extra key', { type: 'message', text: 'x', raw: '{}' }],
    ['a permission without allow', { type: 'permission', requestId: 'r1' }],
    ['a permission with an empty id', { type: 'permission', requestId: '', allow: true }],
    ['a non-string denial message', { type: 'permission', requestId: 'r1', allow: false, message: 1 }],
    ['answers that are not strings', { type: 'answers', requestId: 'r2', answers: { q: ['a'] } }],
    ['no answers', { type: 'answers', requestId: 'r2', answers: {} }],
    ['answers in an array', { type: 'answers', requestId: 'r2', answers: ['a'] }],
  ])('refuses %s', (_case, reply) => {
    expect(parseReply(reply)).toBeUndefined();
  });

  it('refuses an object that is not plain', () => {
    expect(parseReply(Object.assign(Object.create({ polluted: true }) as object, { type: 'message', text: 'x' }))).toBeUndefined();
  });
});
