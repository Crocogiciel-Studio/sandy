import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron';
import type { SandyApi } from '../../../contracts/api';

function subscribe<T extends unknown[]>(channel: string, listener: (...args: T) => void): () => void {
  const handler = (_event: IpcRendererEvent, ...args: unknown[]): void => listener(...(args as T));
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.off(channel, handler);
}

const api: SandyApi = {
  terminal: {
    write: (id, data) => ipcRenderer.send('terminal:write', id, data),
    resize: (id, cols, rows) => ipcRenderer.send('terminal:resize', id, cols, rows),
    close: (id) => ipcRenderer.send('terminal:close', id),
    attach: (id) => ipcRenderer.invoke('terminal:attach', id),
    onData: (listener) => subscribe('terminal:data', listener),
    onExit: (listener) => subscribe('terminal:exit', listener),
  },
  session: {
    pickProject: () => ipcRenderer.invoke('session:pick-project'),
    listAgents: () => ipcRenderer.invoke('session:list-agents'),
    listKits: (agent) => ipcRenderer.invoke('session:list-kits', agent),
    start: (request) => ipcRenderer.invoke('session:start', request),
    listSandboxes: () => ipcRenderer.invoke('session:list-sandboxes'),
    stopSandbox: (name) => ipcRenderer.invoke('session:stop-sandbox', name),
    removeSandbox: (name) => ipcRenderer.invoke('session:remove-sandbox', name),
    attach: (request) => ipcRenderer.invoke('session:attach', request),
    onLaunchOutput: (listener) => subscribe('session:launch-output', listener),
    cancelLaunch: (launchId) => ipcRenderer.send('session:cancel-launch', launchId),
    blockedHosts: (id) => ipcRenderer.invoke('session:blocked-hosts', id),
    allowHost: (id, host) => ipcRenderer.invoke('session:allow-host', id, host),
    ignoreHost: (id, host) => ipcRenderer.invoke('session:ignore-host', id, host),
    listLive: () => ipcRenderer.invoke('session:list-live'),
    prepareDrop: (id, hostPaths) => ipcRenderer.invoke('session:prepare-drop', id, hostPaths),
    pasteImage: (id, image, mimeType) => ipcRenderer.invoke('session:paste-image', id, image, mimeType),
    formattedAgents: () => ipcRenderer.invoke('session:formatted-agents'),
  },
  feed: {
    attach: (id) => ipcRenderer.invoke('feed:attach', id),
    send: (id, reply) => ipcRenderer.invoke('feed:send', id, reply),
    onEvents: (listener) => subscribe('feed:events', listener),
    onExit: (listener) => subscribe('feed:exit', listener),
  },
  sbx: {
    check: () => ipcRenderer.invoke('sbx:check'),
    checkSignIn: () => ipcRenderer.invoke('sbx:check-sign-in'),
    signIn: (cols, rows) => ipcRenderer.invoke('sbx:sign-in', cols, rows),
    openInstallGuide: () => ipcRenderer.invoke('sbx:open-install-guide'),
    platform: process.platform,
  },
  notification: {
    notify: (id, title, body) => ipcRenderer.send('notification:notify', id, title, body),
    onOpenSession: (listener) => subscribe('notification:open-session', listener),
  },
  preferences: {
    get: () => ipcRenderer.invoke('preferences:get'),
    setNotifications: (enabled) => ipcRenderer.invoke('preferences:set-notifications', enabled),
    setCheckForUpdates: (enabled) => ipcRenderer.invoke('preferences:set-check-for-updates', enabled),
    unignoreHost: (sandbox, host) => ipcRenderer.invoke('preferences:unignore-host', sandbox, host),
    setDefaultView: (view) => ipcRenderer.invoke('preferences:set-default-view', view),
    setDefaultWorkspace: (mode) => ipcRenderer.invoke('preferences:set-default-workspace', mode),
  },
  update: {
    state: () => ipcRenderer.invoke('update:state'),
    check: () => ipcRenderer.invoke('update:check'),
    download: () => ipcRenderer.invoke('update:download'),
    install: () => ipcRenderer.invoke('update:install'),
    openReleases: () => ipcRenderer.invoke('update:open-releases'),
    onChange: (listener) => subscribe('update:changed', listener),
  },
  files: {
    pathsFor: (files) => files.map((file) => webUtils.getPathForFile(file)).filter((path) => path !== ''),
  },
};

contextBridge.exposeInMainWorld('sandy', api);
