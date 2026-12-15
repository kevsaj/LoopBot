import { beforeEach, describe, expect, it } from 'vitest';
import { WHATS_NEW, whatsNewNote } from './whatsNew';
import { version } from '../package.json';

const store = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
};

describe('whatsNewNote', () => {
  beforeEach(() => store.clear());

  it('has a line for the current version', () => {
    expect(WHATS_NEW[version]).toBeTruthy();
  });

  it('shows once to a returning player, then not after it is marked seen', () => {
    expect(whatsNewNote(true, '1.1.1', '1.1.0')).toBe(WHATS_NEW['1.1.1']);
    expect(whatsNewNote(true, '1.1.1', null)).toBe(WHATS_NEW['1.1.1']);
    expect(whatsNewNote(true, '1.1.1', '1.1.1')).toBeNull();
  });

  it('stays quiet for a new player and marks the version seen', () => {
    expect(whatsNewNote(false, '1.1.1', null)).toBeNull();
    expect(store.get('loopbot.seenVersion')).toBe('1.1.1');
  });

  it('shows nothing for a version without a line', () => {
    expect(whatsNewNote(true, '9.9.9', '1.1.0')).toBeNull();
  });
});
