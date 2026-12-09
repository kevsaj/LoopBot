// The tower pack schedule (packDrops.ts) wired to this build: which packs it has, who owns what,
// and whether the schedule runs at all.

import { OVERFLOW_ON, TOWERS } from '../levels/towers';
import type { Tower } from '../levels/towers';
import { loadComeback } from '../comeback';
import { t } from '../i18n';
import { ownedPacks } from './packs';
import type { PackId } from './packs';
import { PLUS_PREVIEW, PLUS_VISIBLE } from './purchases';
import { dropVisible, loadDrops, noteVisit, planDropAlert, refreshDropAlert, saveDrops } from './packDrops';
import type { DropState } from './packDrops';

/** The packs in this build, in the order they arrive. */
export const DROP_PACKS: PackId[] = [...TOWERS.flatMap((tw) => (tw.pack ? [tw.pack] : [])), ...(OVERFLOW_ON ? (['overflow'] as const) : [])];

/**
 * The schedule runs in store builds ("Plus store" box). Preview builds (dev, the CI debug APK)
 * show every pack so they can all be tested, and builds without packs have nothing to schedule.
 */
export const DROPS_ON = PLUS_VISIBLE && !PLUS_PREVIEW && DROP_PACKS.length > 0;

/** Whether a pack shows for this player (in the tower picker, Settings, the roof sign). */
export function packShown(id: PackId, s: DropState = loadDrops()): boolean {
  return !DROPS_ON || dropVisible(s, id, ownedPacks());
}

/** Whether a tower shows: free and Plus towers always, a city pack tower once it has arrived. */
export function towerShown(tw: Pick<Tower, 'pack'>, s: DropState = loadDrops()): boolean {
  return !tw.pack || packShown(tw.pack, s);
}

/** "Heatwave" and "The Sandglass", in the player's language; Overflow has no tower name. */
export function dropNames(id: PackId): { city: string; tower: string | null } {
  const tw = TOWERS.find((x) => x.pack === id);
  return tw ? { city: t(tw.city), tower: t(tw.name) } : { city: 'Overflow', tower: null };
}

/** Re-plans the one "new tower" alert for this state. */
export function replanDropAlert(s: DropState, now: Date = new Date()) {
  if (!DROPS_ON) return;
  const nudge = loadComeback();
  const nudgeAt = nudge.nudge && !nudge.done ? nudge.at : null;
  void refreshDropAlert(planDropAlert(s, DROP_PACKS, ownedPacks(), now, nudgeAt, dropNames));
}

/** A launch or a return to the game: notes the day, lets a due pack arrive, re-plans the alert. */
export function visitDrops(now: Date = new Date()): DropState {
  const before = loadDrops();
  if (!DROPS_ON) return before;
  const { state } = noteVisit(before, DROP_PACKS, ownedPacks(), now);
  saveDrops(state);
  replanDropAlert(state, now);
  return state;
}

/** The player looked at the newest pack: the card and the "New" chip go away. */
export function markDropSeen(): DropState {
  const s = { ...loadDrops(), fresh: null };
  saveDrops(s);
  return s;
}

/** Settings > "New tower alerts", and the card's "tell me" answer. */
export function setDropAlerts(on: boolean, asked = true): DropState {
  const s = { ...loadDrops(), alerts: on, asked: asked || loadDrops().asked };
  saveDrops(s);
  replanDropAlert(s);
  return s;
}
