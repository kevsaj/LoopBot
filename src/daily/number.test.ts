import { describe, expect, it } from 'vitest';
import { dateOfPuzzle, puzzleFromUrl, puzzleLink, puzzleNumber } from './number';
import { runSquares, starterDate, starterDue, difficultyOn } from './index';
import type { DailyState } from './index';

describe('puzzle numbers', () => {
  it('counts from the App Store launch day', () => {
    expect(puzzleNumber('2026-12-03')).toBe(1);
    expect(puzzleNumber('2026-12-22')).toBe(20);
    expect(dateOfPuzzle(20)).toBe('2026-12-22');
    expect(puzzleNumber('2027-03-01')).toBe(89);
    expect(dateOfPuzzle(puzzleNumber('2027-03-01'))).toBe('2027-03-01');
  });

  it('reads the puzzle from a shared address', () => {
    const today = '2026-12-22';
    expect(puzzleFromUrl('?p=5', '', today)).toEqual({ date: '2026-12-07', linked: true });
    expect(puzzleFromUrl('', '#5', today)).toEqual({ date: '2026-12-07', linked: true });
    expect(puzzleFromUrl('?p=20', '', today)).toEqual({ date: today, linked: true });
    // a friend a time zone ahead shares tomorrow's number: today's puzzle instead
    expect(puzzleFromUrl('?p=21', '', today)).toEqual({ date: today, linked: false });
    expect(puzzleFromUrl('', '', today)).toEqual({ date: today, linked: false });
    expect(puzzleFromUrl('?p=0', '', today).date).toBe(today);
    expect(puzzleFromUrl('?p=abc', '', today).date).toBe(today);
    expect(puzzleLink(20)).toBe('kisstudios.net/loopbot/daily?p=20');
  });
});

describe('share squares', () => {
  it('shows one square per run', () => {
    expect(runSquares(['crashed', 'ended', 'cleared'])).toBe('🟥🟨🟩');
    expect(runSquares([])).toBe('');
  });
  it('folds long tries into a count, always ending on the clear', () => {
    const runs = [...Array(11).fill('crashed'), 'cleared'] as const;
    expect(runSquares([...runs])).toBe('🟥🟥🟥🟥🟥🟥🟥+4 🟩');
  });
});

describe('the web starter puzzle', () => {
  const fresh: DailyState = { best: {}, streak: 0, longest: 0, last: null };
  it('is that week’s Monday, an easy classic day', () => {
    expect(starterDate('2026-12-26')).toBe('2026-12-21'); // Saturday -> Monday
    expect(starterDate('2026-12-27')).toBe('2026-12-21'); // Sunday ends the week
    expect(starterDate('2026-12-21')).toBe('2026-12-21');
    expect(difficultyOn(starterDate('2026-12-26'))).toBe('easy');
  });
  it('is only for new players on days harder than Easy', () => {
    expect(starterDue(fresh, '2026-12-26')).toBe(true);
    expect(starterDue(fresh, '2026-12-22')).toBe(false); // Tuesday is easy
    const regular = { ...fresh, best: { '2026-12-20': 3, '2026-12-21': 2, '2026-12-22': 1 } };
    expect(starterDue(regular, '2026-12-26')).toBe(false);
  });
});
