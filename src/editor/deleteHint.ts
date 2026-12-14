// Slide-to-delete is easy to miss: nothing on a line says it can slide. So the line you are on
// (the one just before the cursor) carries a bin button, and once per player a hint shows the
// slide: the line peeks left to show the red Delete behind it, with a line of text under the program.
// It counts as seen once the player deletes a line any way, or taps Got it.

const KEY = 'loopbot.deleteHint';

export function deleteHintSeen(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return true; // No storage: better no hint than the same hint every floor.
  }
}

export function markDeleteHintSeen() {
  try {
    localStorage.setItem(KEY, '1');
  } catch {
    // Private mode or full storage: the hint just shows again next time.
  }
}

/**
 * Show the hint now? Not on Floor 1 (its own tips are busy there), not with the tutorial off,
 * and only once the program has a couple of lines, so there is something worth deleting.
 */
export function wantsDeleteHint(s: { tutorial: boolean; floorId: string; lines: number; seen: boolean }): boolean {
  return s.tutorial && !s.seen && s.floorId !== 't1-f01' && s.lines >= 2;
}
