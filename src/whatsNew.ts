// "What's new": one short line per closed-test / store build, shown once on the title screen to
// players who already had the game (not on a fresh install). Play's release notes use the same
// line, so testers see their feedback land in both places. Add an entry with each version bump;
// a version with no entry shows nothing.

import { version } from '../package.json';
import { msg } from './i18n';

/** Newest first. Each line goes through t() where it's shown, so it needs a French entry. */
export const WHATS_NEW: Record<string, string> = {
  '1.1.3': msg('New: the board on Floors 1 to 5 moves up so the tips never cover it (thanks, testers!), and new players start right on Floor 1.'),
  '1.1.2': msg('New: LoopBot dances, shrugs and gets dizzy, a perfect run sings, and the elevator shows your climb. Stuck on an early floor? "Show me the next step" turns up sooner.'),
  '1.1.1': msg('New: a guide route on Floors 1 and 2, a clearer facing arrow (thanks, testers!), and a bin to delete lines.'),
};

const KEY = 'loopbot.seenVersion';

function read() {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/** Marks this version as seen, so its note doesn't show again. */
export function markWhatsNewSeen(v = version) {
  try {
    localStorage.setItem(KEY, v);
  } catch {
    /* storage blocked: the note may show again, which is harmless */
  }
}

/**
 * The note to show now, or null. `returning` is true when the player has cleared a floor before:
 * a brand-new player has nothing to compare with, so their install is marked seen silently.
 */
export function whatsNewNote(returning: boolean, v = version, seen = read()): string | null {
  if (seen === v) return null;
  if (!returning) {
    markWhatsNewSeen(v);
    return null;
  }
  return WHATS_NEW[v] ?? null;
}
