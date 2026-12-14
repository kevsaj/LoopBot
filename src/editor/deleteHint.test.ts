import { describe, expect, it } from 'vitest';
import { wantsDeleteHint } from './deleteHint';

describe('slide-to-delete hint', () => {
  const base = { tutorial: true, floorId: 't1-f02', lines: 2, seen: false };
  it('shows once there are two lines to delete from', () => {
    expect(wantsDeleteHint(base)).toBe(true);
    expect(wantsDeleteHint({ ...base, lines: 1 })).toBe(false);
  });
  it('stays away on Floor 1, with the tutorial off, and once seen', () => {
    expect(wantsDeleteHint({ ...base, floorId: 't1-f01' })).toBe(false);
    expect(wantsDeleteHint({ ...base, tutorial: false })).toBe(false);
    expect(wantsDeleteHint({ ...base, seen: true })).toBe(false);
  });
});
