import { readFileSync } from 'node:fs';
import { userInfo } from 'node:os';
import { basename, join } from 'node:path';

export interface HostPaths {
  dir: string;
  socket: string;
  token: string;
}

// Unix: a socket in a private directory. Windows has no file modes for pipes: the token guards them.
// Pipes share one namespace: the directory's name keeps a dev run's host apart from the installed app's.
export function hostPaths(dir: string): HostPaths {
  const safe = (text: string): string => text.replace(/[^\w-]/g, '_');
  return {
    dir,
    socket: process.platform === 'win32' ? `\\\\.\\pipe\\sandy-pty-host-${safe(userInfo().username)}-${safe(basename(dir))}` : join(dir, 'pty-host.sock'),
    token: join(dir, 'pty-host.token'),
  };
}

export function readToken(paths: HostPaths): string | undefined {
  try {
    return readFileSync(paths.token, 'utf8');
  } catch {
    return undefined;
  }
}
