import { describe, expect, it } from 'vitest';
import { DEFAULT_PREFERENCES, ignoreHost, isHostIgnored, parsePreferences, unignoreHost } from './preferences';

describe('parsePreferences', () => {
  it('reads a valid file', () => {
    const saved = { notifications: false, ignoredHosts: { box: ['a.com'] }, defaultView: 'formatted', defaultWorkspace: 'cloned', checkForUpdates: false } as const;
    expect(parsePreferences(saved)).toEqual(saved);
  });

  it('checks for updates when the file predates that choice', () => {
    expect(parsePreferences({ notifications: false, ignoredHosts: {} }).checkForUpdates).toBe(true);
  });

  it.each([undefined, null, 'x', 3, [], {}])('falls back to the defaults for %j', (raw) => {
    expect(parsePreferences(raw)).toEqual(DEFAULT_PREFERENCES);
  });

  it('drops what is malformed and keeps the rest', () => {
    const parsed = parsePreferences({ notifications: 'no', ignoredHosts: { a: ['x.com'], b: 'x.com', c: [1], d: [] }, checkForUpdates: 'no' });
    expect(parsed).toEqual({ notifications: true, ignoredHosts: { a: ['x.com'] }, defaultView: 'terminal', defaultWorkspace: 'mounted', checkForUpdates: true });
  });

  it.each([undefined, 'chat', 1])('opens sessions in a terminal when defaultView is %j', (defaultView) => {
    expect(parsePreferences({ notifications: false, defaultView }).defaultView).toBe('terminal');
  });

  it.each([undefined, 'copied', true])('mounts the project when defaultWorkspace is %j', (defaultWorkspace) => {
    expect(parsePreferences({ notifications: false, defaultWorkspace }).defaultWorkspace).toBe('mounted');
  });
});

describe('ignored hosts', () => {
  const ignored = ignoreHost(DEFAULT_PREFERENCES, 'box', 'a.com:8080');

  it('ignores a host for one sandbox and exact host (port included)', () => {
    expect(isHostIgnored(ignored, 'box', 'a.com:8080')).toBe(true);
    expect(isHostIgnored(ignored, 'other', 'a.com:8080')).toBe(false);
    expect(isHostIgnored(ignored, 'box', 'a.com')).toBe(false);
    expect(isHostIgnored(ignored, 'box', 'a.com:443')).toBe(false);
  });

  it('ignores a host once', () => {
    expect(ignoreHost(ignored, 'box', 'a.com:8080')).toBe(ignored);
  });

  it('stops ignoring and forgets the empty sandbox', () => {
    expect(unignoreHost(ignored, 'box', 'a.com:8080').ignoredHosts).toEqual({});
    expect(unignoreHost(ignoreHost(ignored, 'box', 'b.com'), 'box', 'b.com').ignoredHosts).toEqual({ box: ['a.com:8080'] });
  });

  it('does not take a sandbox name for an object property', () => {
    expect(isHostIgnored(DEFAULT_PREFERENCES, 'constructor', 'a.com')).toBe(false);
    expect(isHostIgnored(ignoreHost(DEFAULT_PREFERENCES, '__proto__', 'a.com'), '__proto__', 'a.com')).toBe(true);
  });
});
