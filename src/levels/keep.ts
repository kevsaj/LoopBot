import type { Buddy, LevelFile } from '../sim/types';
import { BUDDIES } from '../sim/types';
import { msg } from '../i18n';

/**
 * Tower 9, The Wonky Keep (city pack Misadventure). Sixty-nine floor files make the fifty floors a
 * player climbs: 31 are shared, 15 depend on the partner picked at the door (TAVI or NOODLE, file
 * suffix -tavi / -noodle), and 4 depend on the cliffhanger choices after Floors 10, 20, 30 and 40
 * (suffix -a / -b). "New season" climbs again with the other partner.
 */
const FILES = import.meta.glob('./t9-*.json', { eager: true, import: 'default' }) as Record<string, LevelFile>;

/** Every Wonky Keep floor file, by id. */
export const KEEP_FLOORS: Record<string, LevelFile> = Object.fromEntries(Object.values(FILES).map((l) => [l.id, l]));

export type Choice = 'a' | 'b';

/** The way through the keep: the partner, the cliffhanger choices made so far, and the season. */
export interface KeepPath {
  buddy: Buddy;
  /** Choices made after Floors 10, 20, 30 and 40, in order. Unmade ones play as 'a'. */
  choices: Choice[];
  /** 1 for the first climb; each "New season" adds one and swaps the partner. */
  season: number;
}

export const DEFAULT_PATH: KeepPath = { buddy: 'TAVI', choices: [], season: 1 };

/** The floors where a cliffhanger choice is made, after clearing them. */
export const CHOICE_AFTER = [10, 20, 30, 40] as const;

/** The two doors at each cliffhanger: the button text and the floor it leads to. */
export const CHOICES: Array<{ ask: string; a: string; b: string }> = [
  { ask: msg('The train is leaving. How do we get on?'), a: msg('Buy a ticket'), b: msg('Sneak into the luggage car') },
  { ask: msg('The train stopped at a mountain. Which way up?'), a: msg('Ride the avalanche'), b: msg('Climb the cliff') },
  { ask: msg('A giant is asleep across the path. How do we get down?'), a: msg("Slide down the giant's leg"), b: msg('Float down on a picnic blanket') },
  { ask: msg('The studio is right there. Which way in?'), a: msg('The backstage door'), b: msg('The props cupboard') },
];

/** The file id of one floor (1 to 50) on a path. */
export function keepId(n: number, path: KeepPath): string {
  const nn = String(n).padStart(2, '0');
  const shared = `t9-f${nn}`;
  if (KEEP_FLOORS[shared]) return shared;
  const buddy = `${shared}-${path.buddy.toLowerCase()}`;
  if (KEEP_FLOORS[buddy]) return buddy;
  const at = CHOICE_AFTER.findIndex((c) => c + 1 === n);
  return `${shared}-${path.choices[at] ?? 'a'}`;
}

/** The fifty floors a player climbs on a path. */
export function keepFloors(path: KeepPath): LevelFile[] {
  return Array.from({ length: 50 }, (_, i) => KEEP_FLOORS[keepId(i + 1, path)]);
}

/** The keep on the default path, for lists that only need fifty floors (counts, the Skyline sheet). */
export const KEEP = keepFloors(DEFAULT_PATH);

const KEY = 'loopbot.keep';

/** The saved path, or null before the partner has been picked. */
export function loadKeepPath(): KeepPath | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<KeepPath> | null;
    if (!v || !BUDDIES.includes(v.buddy as Buddy)) return null;
    const choices = Array.isArray(v.choices) ? v.choices.filter((c): c is Choice => c === 'a' || c === 'b').slice(0, 4) : [];
    const season = typeof v.season === 'number' && v.season >= 1 ? Math.floor(v.season) : 1;
    return { buddy: v.buddy as Buddy, choices, season };
  } catch {
    return null;
  }
}

export function saveKeepPath(p: KeepPath) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* storage blocked: the session keeps the path */
  }
}

/** The cliffhanger due after clearing floor n (1-based), or -1. */
export function choiceDue(n: number, path: KeepPath): number {
  const at = CHOICE_AFTER.indexOf(n as (typeof CHOICE_AFTER)[number]);
  return at >= 0 && path.choices.length === at ? at : -1;
}

export function choose(path: KeepPath, c: Choice): KeepPath {
  return { ...path, choices: [...path.choices, c] };
}

/** A new season: the other partner, fresh choices. */
export function newSeason(path: KeepPath): KeepPath {
  return { buddy: path.buddy === 'TAVI' ? 'NOODLE' : 'TAVI', choices: [], season: path.season + 1 };
}

/** Episodes 1 and 2 (Floors 1-20) let a lucky clear open the next floor; later floors need every outcome. */
export const LUCKY_UNLOCKS_UNTIL = 20;

/**
 * Floor 50, Reunion Special, starts with the player's own Floor 1 program (if they still have it),
 * so the first thing they see is it failing among every disaster. Only before the floor has a save.
 */
export function seedReunion(floorId: string) {
  if (floorId !== 't9-f50') return;
  try {
    if (localStorage.getItem('loopbot.editor.t9-f50')) return;
    const f1 = JSON.parse(localStorage.getItem('loopbot.editor.t9-f01') ?? 'null') as { program?: { main?: unknown[] } } | null;
    if (f1?.program?.main?.length) localStorage.setItem('loopbot.editor.t9-f50', JSON.stringify({ program: f1.program, past: [], future: [] }));
  } catch {
    /* storage blocked: the floor's own starter is Floor 1's reference */
  }
}
