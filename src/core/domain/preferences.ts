import { isSessionView, type SessionView } from './feed';

// What the user chose in sandy's settings.
export interface Preferences {
  // Desktop notifications when a session needs the user.
  notifications: boolean;
  // Blocked hosts (`name[:port]`) the banner stays silent about, per sandbox name. Ignoring never allows a host.
  ignoredHosts: Readonly<Record<string, readonly string[]>>;
  // How a new session opens, unless chosen otherwise at launch.
  defaultView: SessionView;
}

export const DEFAULT_PREFERENCES: Preferences = { notifications: true, ignoredHosts: {}, defaultView: 'terminal' };

const isStringArray = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === 'string');

// The file is edited by hand or written by another version: whatever is unusable falls back to its default.
export function parsePreferences(raw: unknown): Preferences {
  const data = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const hosts = typeof data['ignoredHosts'] === 'object' && data['ignoredHosts'] !== null ? Object.entries(data['ignoredHosts']) : [];
  return {
    notifications: typeof data['notifications'] === 'boolean' ? data['notifications'] : DEFAULT_PREFERENCES.notifications,
    ignoredHosts: Object.fromEntries(hosts.filter((entry): entry is [string, string[]] => isStringArray(entry[1]) && entry[1].length > 0)),
    defaultView: isSessionView(data['defaultView']) ? data['defaultView'] : DEFAULT_PREFERENCES.defaultView,
  };
}

const hostsOf = (preferences: Preferences, sandbox: string): readonly string[] =>
  Object.entries(preferences.ignoredHosts).find(([name]) => name === sandbox)?.[1] ?? [];

const withHosts = (preferences: Preferences, sandbox: string, hosts: readonly string[]): Preferences => ({
  ...preferences,
  ignoredHosts: Object.fromEntries([...Object.entries(preferences.ignoredHosts).filter(([name]) => name !== sandbox), ...(hosts.length > 0 ? [[sandbox, hosts]] : [])]),
});

export const isHostIgnored = (preferences: Preferences, sandbox: string, host: string): boolean => hostsOf(preferences, sandbox).includes(host);

export const ignoreHost = (preferences: Preferences, sandbox: string, host: string): Preferences =>
  isHostIgnored(preferences, sandbox, host) ? preferences : withHosts(preferences, sandbox, [...hostsOf(preferences, sandbox), host]);

export const unignoreHost = (preferences: Preferences, sandbox: string, host: string): Preferences =>
  withHosts(
    preferences,
    sandbox,
    hostsOf(preferences, sandbox).filter((one) => one !== host),
  );
