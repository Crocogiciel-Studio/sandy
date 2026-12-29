import { describe, expect, it } from 'vitest';
import type { UpdateState } from '../domain/update-state';
import type { AppUpdater } from '../ports/app-updater';
import { UpdateApp } from './update-app';

const offline = async (): Promise<never> => {
  throw new Error('offline');
};

function setup(fake: Partial<AppUpdater> = {}, automatic = true) {
  const calls: string[] = [];
  const updater: AppUpdater = {
    check: async () => {
      calls.push('check');
      return '1.5.0';
    },
    download: async () => '1.5.0',
    install: async () => void calls.push('install'),
    takeInstallTarget: () => undefined,
    ...fake,
  };
  const seen: UpdateState[] = [];
  const app = new UpdateApp(updater, () => automatic, (state) => seen.push(state));
  return { app, updater, seen, calls };
}

describe('UpdateApp.check', () => {
  it('starts idle', () => {
    expect(setup().app.state).toEqual({ status: 'idle' });
  });

  it('announces a newer version found on its own, and nothing before', async () => {
    const { app, seen } = setup();
    await app.check({ manual: false });
    expect(seen).toEqual([{ status: 'available', version: '1.5.0' }]);
  });

  it('shows nothing when an automatic check fails', async () => {
    const { app, seen } = setup({ check: offline });
    await app.check({ manual: false });
    expect(seen).toEqual([]);
  });

  it('says that a check the user asked for failed', async () => {
    const { app, seen } = setup({ check: offline });
    await app.check({ manual: true });
    expect(seen).toEqual([{ status: 'checking' }, { status: 'failed', message: 'offline' }]);
  });

  it('says that sandy is up to date', async () => {
    const { app } = setup({ check: async () => undefined });
    await app.check({ manual: true });
    expect(app.state).toEqual({ status: 'up-to-date' });
  });

  it('keeps a failed update through automatic checks', async () => {
    const { app } = setup({ download: offline });
    await app.check({ manual: false });
    await app.download();
    await app.check({ manual: false });
    expect(app.state).toEqual({ status: 'failed', message: 'offline', version: '1.5.0' });
  });

  it('still finds a new version on its own after a check that failed', async () => {
    const { app, updater } = setup({ check: offline });
    await app.check({ manual: true });
    updater.check = async () => '1.5.0';
    await app.check({ manual: false });
    expect(app.state).toEqual({ status: 'available', version: '1.5.0' });
  });

  it('checks only on demand once automatic checks are off', async () => {
    const { app, calls } = setup({}, false);
    await app.check({ manual: false });
    expect(calls).toEqual([]);
    await app.check({ manual: true });
    expect(calls).toEqual(['check']);
  });

  it('joins the running automatic check and then tells its failure', async () => {
    let checks = 0;
    let fail = (): void => undefined;
    const { app } = setup({
      check: () => {
        checks += 1;
        return new Promise((_resolve, reject) => (fail = () => reject(new Error('offline'))));
      },
    });
    const automatic = app.check({ manual: false });
    const manual = app.check({ manual: true });
    fail();
    await Promise.all([automatic, manual]);
    expect(checks).toBe(1);
    expect(app.state).toEqual({ status: 'failed', message: 'offline' });
  });
});

describe('UpdateApp.download', () => {
  it('shows the progress, then the version ready to install', async () => {
    const { app, seen } = setup({
      download: async (onProgress) => {
        onProgress(40);
        return '1.5.0';
      },
    });
    await app.check({ manual: false });
    await app.download();
    expect(seen.slice(1)).toEqual([
      { status: 'downloading', version: '1.5.0', percent: 0 },
      { status: 'downloading', version: '1.5.0', percent: 40 },
      { status: 'ready', version: '1.5.0' },
    ]);
  });

  it('never gets ready when the download is refused, and can be tried again', async () => {
    const { app, updater } = setup({ download: () => Promise.reject(new Error('damaged')) });
    await app.check({ manual: false });
    await app.download();
    expect(app.state).toEqual({ status: 'failed', message: 'damaged', version: '1.5.0' });
    updater.download = async () => '1.6.0';
    await app.download();
    expect(app.state).toEqual({ status: 'ready', version: '1.6.0' });
  });

  it('does nothing without a known version', async () => {
    const { app, seen } = setup();
    await app.download();
    expect(seen).toEqual([]);
  });

  it('is not disturbed by a check, running or done', async () => {
    let finish = (): void => undefined;
    const { app, calls } = setup({ download: () => new Promise((resolve) => (finish = () => resolve('1.5.0'))) });
    await app.check({ manual: false });
    const download = app.download();
    await app.check({ manual: true });
    expect(app.state.status).toBe('downloading');
    finish();
    await download;
    await app.check({ manual: true });
    expect(app.state.status).toBe('ready');
    expect(calls).toEqual(['check']);
  });

  it('is not disturbed by an automatic check that ends after it started', async () => {
    const { app, updater } = setup({ download: () => new Promise(() => undefined) });
    await app.check({ manual: false });
    let answer = (): void => undefined;
    updater.check = () => new Promise((resolve) => (answer = () => resolve(undefined)));
    const late = app.check({ manual: false });
    void app.download();
    answer();
    await late;
    expect(app.state.status).toBe('downloading');
  });
});

describe('UpdateApp.install', () => {
  async function ready(fake: Partial<AppUpdater> = {}) {
    const all = setup(fake);
    await all.app.check({ manual: false });
    await all.app.download();
    all.calls.length = 0;
    return all;
  }

  it('stops the sessions before installing', async () => {
    const { app, calls } = await ready();
    await app.install(async () => {
      calls.push('stop');
      return true;
    });
    expect(calls).toEqual(['stop', 'install']);
    expect(app.state).toEqual({ status: 'installing', version: '1.5.0' });
  });

  it('stays ready when the user keeps the sessions', async () => {
    const { app, calls } = await ready();
    await app.install(async () => false);
    expect(calls).toEqual([]);
    expect(app.state).toEqual({ status: 'ready', version: '1.5.0' });
  });

  it('says that the install failed', async () => {
    const { app } = await ready({ install: () => Promise.reject(new Error('refused')) });
    await app.install(async () => true);
    expect(app.state).toEqual({ status: 'failed', message: 'refused', version: '1.5.0' });
  });

  it('installs nothing that is not ready', async () => {
    const { app, calls } = setup();
    await app.install(async () => true);
    expect(calls).toEqual([]);
  });
});

describe('UpdateApp.confirmLaunch', () => {
  it('says nothing after a normal launch or a successful update', () => {
    const { app, updater, seen } = setup();
    app.confirmLaunch('1.4.0');
    updater.takeInstallTarget = () => '1.5.0';
    app.confirmLaunch('1.5.0');
    expect(seen).toEqual([]);
  });

  it('reports an update that left the previous version in place', () => {
    const { app } = setup({ takeInstallTarget: () => '1.5.0' });
    app.confirmLaunch('1.4.0');
    expect(app.state).toMatchObject({ status: 'failed', version: '1.5.0' });
  });
});
