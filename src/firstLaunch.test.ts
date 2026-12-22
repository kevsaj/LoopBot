import { beforeEach, describe, expect, it, vi } from 'vitest';
import { version } from '../package.json';

const store = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
  key: (i: number) => [...store.keys()][i] ?? null,
  get length() {
    return store.size;
  },
};

/** A fresh copy of the module, as on a new app start. */
async function start() {
  vi.resetModules();
  const m = await import('./firstLaunch');
  const first = m.settleFirstLaunch();
  return { first, again: m.isFirstLaunch() };
}

describe('first launch', () => {
  beforeEach(() => store.clear());

  it('skips the title only on a brand-new install, and only once', async () => {
    expect(await start()).toEqual({ first: true, again: true });
    expect(store.get('loopbot.launched')).toBe('1');
    // the title screen would have marked a new install's What's new note as seen
    expect(store.get('loopbot.seenVersion')).toBe(version);
    expect((await start()).first).toBe(false);
  });

  it('never skips for players who had the game before this update', async () => {
    for (const key of ['loopbot.progress', 'loopbot.floor', 'loopbot.statsId', 'loopbot.colourful', 'loopbot.stars.t1-f01']) {
      store.clear();
      store.set(key, '1');
      expect((await start()).first, key).toBe(false);
    }
  });

  it('ignores keys that are not saves', async () => {
    store.set('loopbot.statsQueue', '[]');
    store.set('something.else', 'x');
    expect((await start()).first).toBe(true);
  });
});
