// A brand-new player's very first launch skips the title screen and opens straight onto Floor 1,
// so the first thing they see is the board and the Run button. Most new players who left in
// Dec 2026 never pressed Run; the title screen's Play button was one more step before the game.
//
// Every later launch opens on the title screen as before. Players who already had the game never
// skip, even after an update: any save at all (progress, a floor, stats id, a look) means they've
// been here. Runs once at start, after saves are restored (src/main.tsx), so a phone whose web
// storage was wiped still counts as an existing player.

import { markWhatsNewSeen } from './whatsNew';

const KEY = 'loopbot.launched';

/** Keys written before this check runs on a fresh install, so they don't count as an earlier visit. */
const IGNORE = new Set([KEY, 'loopbot.snapshot', 'loopbot.statsQueue']);

let first = false;

/** True when some save shows the game was opened on this device before. */
export function hadGameBefore(keys: string[]): boolean {
  return keys.some((k) => k.startsWith('loopbot.') && !IGNORE.has(k));
}

/** Decides, once per app start, whether this is the first launch, and marks the install as launched. */
export function settleFirstLaunch(): boolean {
  try {
    if (localStorage.getItem(KEY) === null) {
      const keys: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k) keys.push(k);
      }
      first = !hadGameBefore(keys);
      localStorage.setItem(KEY, '1');
      // The title screen marks a new install's "What's new" note as seen; it's skipped here, so do it now.
      if (first) markWhatsNewSeen();
    }
  } catch {
    first = false; // storage blocked: open on the title screen as always
  }
  return first;
}

/** Whether this app start is the install's first launch (set by settleFirstLaunch). */
export function isFirstLaunch(): boolean {
  return first;
}
