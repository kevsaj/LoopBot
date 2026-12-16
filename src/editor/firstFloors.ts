// The first few minutes (Floors 1 to 5 of Tower 1): less to read and less to look at, so the
// first "it moved because I told it to" moment comes quickly.
//
// Playtest stats (Nov 2026) showed most players who quit did so on Floor 1 without ever pressing
// Run, and Floor 2's misses were turns that "didn't work". So on these floors:
// - the palette only shows the commands the floor has (no greyed-out locked ones yet),
// - a command the floor brings in for the first time wears a "New" badge,
// - a dotted path on the board previews where the program will take LoopBot (Floors 1 to 3).
//
// Stats again (Dec 2026): newer players did press Run on Floor 1, but a third of those who left
// pressed it once (the one-forward starter stops short), heard the "no" buzz and quit. Most who
// quit on Floor 2 left before their first Run. So Floors 1 and 2 also show a faint "ghost" route
// from where the program stops to the exit, from the moment the floor opens and after a short run.

import type { Action, Facing, LevelFile, PaletteCommand, Program, World } from '../sim/types';
import { Runner } from '../sim/interpreter';
import { shortestActionPath } from '../sim/solver';
import { applyAction, cloneWorld, createWorld, goalsMet } from '../sim/world';
import { makeBlock } from '../sim/program';
import { isWarmupId } from '../daily/warmup';

/** Tower 1's opening floors, in order. */
export const INTRO_FLOORS = ['t1-f01', 't1-f02', 't1-f03', 't1-f04', 't1-f05'];

/** Floors that show the dotted path preview: walking, turning and the first crate. */
const PREVIEW_FLOORS = new Set(['t1-f01', 't1-f02', 't1-f03']);

/** Floors that also show the faint route on to the exit (walking and the first corner). */
const GUIDE_FLOORS = new Set(['t1-f01', 't1-f02']);

export function isGuideFloor(id: string): boolean {
  return GUIDE_FLOORS.has(id);
}

export function isIntroFloor(id: string): boolean {
  return INTRO_FLOORS.includes(id);
}

/**
 * On the intro floors, drop the palette commands this floor doesn't have yet. The day-2 warm-up is
 * for the same early players, so it gets the same short palette.
 */
export function introPalette(level: Pick<LevelFile, 'id' | 'commands'>, palette: PaletteCommand[]): PaletteCommand[] {
  if (!isIntroFloor(level.id) && !isWarmupId(level.id)) return palette;
  return palette.filter((c) => (level.commands as string[]).includes(c));
}

/**
 * Commands this intro floor brings in for the first time (not on the floor before it), so the
 * palette can mark them "New". Floor 1 has nothing to compare with, so nothing is new there.
 */
export function newCommands(id: string, commandsOf: (id: string) => readonly string[] | undefined): Set<string> {
  const i = INTRO_FLOORS.indexOf(id);
  if (i <= 0) return new Set();
  const before = new Set(commandsOf(INTRO_FLOORS[i - 1]) ?? []);
  return new Set((commandsOf(id) ?? []).filter((c) => !before.has(c)));
}

export interface PathPreview {
  /** Tiles LoopBot stands on after each move, starting tile first. */
  tiles: { x: number; y: number }[];
  /** Where the program would stop with an error, if it would, and which way LoopBot faces there. */
  crashAt: { x: number; y: number; facing: Facing } | null;
  /** True when the program would clear the floor. */
  clears: boolean;
  /**
   * Floors 1 and 2: the tiles of the shortest way on from where the program stops to the exit (that
   * tile first), drawn fainter. Empty when the program clears, crashes, or on other floors.
   */
  ghost: { x: number; y: number }[];
  /** How many commands that shortest way on takes (0 when there is no ghost route). */
  left: number;
}

/**
 * Where the program would take LoopBot, for the dotted path on Floors 1 to 3. Runs the real
 * interpreter on a copy, so it always matches what Run will do. Null on other floors, or for an
 * empty program.
 */
export function pathPreview(level: LevelFile, program: Program, maxSteps = 60): PathPreview | null {
  if (!PREVIEW_FLOORS.has(level.id)) return null;
  if (program.main.length === 0) {
    // An empty program: only the guide floors show something, the whole way as a ghost route.
    if (!GUIDE_FLOORS.has(level.id)) return null;
    const w = createWorld(level);
    return { tiles: [{ x: w.bot.x, y: w.bot.y }], crashAt: null, clears: false, ...ghostFrom(level, w) };
  }
  const r = new Runner(program, level);
  const start: World = r.snapshot();
  const tiles = [{ x: start.bot.x, y: start.bot.y }];
  for (let i = 0; i < maxSteps && !r.done; i++) {
    const ev = r.step();
    const w = r.snapshot();
    const last = tiles[tiles.length - 1];
    if (w.bot.x !== last.x || w.bot.y !== last.y) tiles.push({ x: w.bot.x, y: w.bot.y });
    if (!ev) break;
  }
  const o = r.outcome;
  let crashAt: PathPreview['crashAt'] = null;
  if (o?.status === 'crashed') {
    const w = r.snapshot();
    crashAt = { x: w.bot.x, y: w.bot.y, facing: w.bot.facing };
  }
  const clears = o?.status === 'cleared';
  const ghost = !clears && !crashAt && GUIDE_FLOORS.has(level.id) ? ghostFrom(level, r.snapshot()) : { ghost: [], left: 0 };
  return { tiles, crashAt, clears, ...ghost };
}

/** The shortest way on from `w` to the clear, as the tiles LoopBot would stand on (its own tile first). */
function ghostFrom(level: LevelFile, w: World): { ghost: { x: number; y: number }[]; left: number } {
  const rest = shortestActionPath(level, 20_000, w);
  if (!rest || rest.length === 0) return { ghost: [], left: 0 };
  const g = cloneWorld(w);
  const ghost = [{ x: g.bot.x, y: g.bot.y }];
  for (const a of rest) {
    if (!applyAction(g, a).ok) break;
    const last = ghost[ghost.length - 1];
    if (g.bot.x !== last.x || g.bot.y !== last.y) ghost.push({ x: g.bot.x, y: g.bot.y });
  }
  return { ghost, left: rest.length };
}

/** Failed runs in one visit before the floor offers to show the next step. */
export const STEP_HELP_AFTER = 2;

/**
 * Floors 1 to 5 before the first Run: offer the next step after this long without one, or as soon
 * as a hint is opened. 1.1.1 stats: of six players who reached Floor 2, three left without ever
 * pressing Run, one after six minutes and three hints, so "after two misses" never came.
 */
export const IDLE_HELP_MS = 25_000;

export interface NextStep {
  /** The program with the player's working start kept, anything after it dropped, and one right command added. */
  program: Program;
  /** The command that was added. */
  added: Action;
  /** How many of the player's commands were kept. */
  kept: number;
}

/**
 * "Show me the next step" on the first floors: keep as much of the player's own program as is
 * still on a shortest way to the clear, drop the rest, and add the one command that comes
 * next on the shortest way from there. Only for the intro floors, whose programs are plain lists of
 * commands. Null when there's nothing to add (the program already clears) or no way on.
 */
export function nextStep(level: LevelFile, program: Program): NextStep | null {
  if (!isIntroFloor(level.id)) return null;
  const main = program.main;
  if (main.some((b) => b.kind !== 'action')) return null;
  const actions = main.map((b) => (b as Extract<typeof b, { kind: 'action' }>).action);
  const slots = level.slots.main ?? 0;
  // Worlds after each working prefix: prefix k = the player's first k commands, run without an error.
  const worlds: World[] = [createWorld(level)];
  for (const a of actions) {
    const w = cloneWorld(worlds[worlds.length - 1]);
    if (!applyAction(w, a).ok) break;
    // The run would clear here, so there is nothing to show.
    if (goalsMet(w)) return null;
    worlds.push(w);
  }
  // Keep the player's start only while it is still on a shortest way through. A start that could
  // still finish in the slots but only by undoing itself (turn left, then turn right) is not kept,
  // so the help never teaches a wasted move.
  const best = shortestActionPath(level, 20_000)?.length ?? Infinity;
  for (let k = worlds.length - 1; k >= 0; k--) {
    const rest = shortestActionPath(level, 20_000, worlds[k]);
    if (!rest || rest.length === 0 || k + rest.length > Math.min(slots, best)) continue;
    const added = rest[0];
    return { program: { ...program, main: [...main.slice(0, k), makeBlock(added)] }, added, kept: k };
  }
  return null;
}
