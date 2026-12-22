// Puzzle numbers ("LoopBot #21") and the web daily's address. Everyone on a date shares a number,
// so a shared result says which puzzle it was without naming a date (dates read differently
// around the world; a number doesn't).

import { dateKey, dayNumber, keyFromDay } from './calendar';

/** Puzzle #1 was the day LoopBot came out on the App Store. */
export const PUZZLE_EPOCH = '2026-12-03';

/** The puzzle number for a date (1 on PUZZLE_EPOCH). */
export function puzzleNumber(date: string): number {
  return dayNumber(date) - dayNumber(PUZZLE_EPOCH) + 1;
}

/** The date of puzzle `n`. */
export function dateOfPuzzle(n: number): string {
  return keyFromDay(dayNumber(PUZZLE_EPOCH) + n - 1);
}

/**
 * Where the web daily lives. Shared results end with this link, so a friend can play the same
 * puzzle in a browser with no install. `?p=21` opens puzzle #21.
 */
export const WEB_DAILY_HOST = 'kisstudios.net/loopbot/daily';
export const WEB_DAILY_URL = `https://www.${WEB_DAILY_HOST}`;

/** The link to one puzzle, as shared (short, no https:// so it reads cleanly in a chat). */
export function puzzleLink(n: number): string {
  return `${WEB_DAILY_HOST}?p=${n}`;
}

/**
 * The puzzle a web daily address asks for: `?p=21` or `#21`. Old puzzles stay playable from a
 * shared link; a number past today (a friend a time zone ahead) or anything unreadable gives today.
 */
export function puzzleFromUrl(search: string, hash: string, today: string = dateKey()): { date: string; linked: boolean } {
  const m = /[?&]p=(\d{1,5})\b/.exec(search) ?? /^#(\d{1,5})$/.exec(hash);
  const n = m ? Number(m[1]) : NaN;
  const latest = puzzleNumber(today);
  if (!Number.isInteger(n) || n < 1 || n >= latest) return { date: today, linked: !!m && n === latest };
  return { date: dateOfPuzzle(n), linked: true };
}
