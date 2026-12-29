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

  it('keeps a shown failure through automatic checks', async () => {
    const { app, updater } = setup({ check: offline });
    await app.check({ manual: true });
    updater.check = async () => '1.5.0';
    await app.check({ manual: false });
    expect(app.state).toEqual({ status: 'failed', message: 'offline' });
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
