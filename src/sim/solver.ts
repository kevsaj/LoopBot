// LV-3: breadth-first search for the shortest action sequence that clears a floor.
// Used by the level checks to confirm the step par is the true minimum.

import { ACTIONS, BY_TALLY, FREE_ACTIONS, MAX_CALL_DEPTH } from './types';
import type { Action, LevelFile, World } from './types';
import { applyAction, applyBoth, asTwin, cloneWorld, createWorld, createSolverWorld, goalsMet, outcomesOf, parked, worldKey } from './world';
import { STEP_LIMIT, TICK_LIMIT } from './interpreter';

export function shortestActionPath(level: LevelFile, maxStates = 200_000, from?: World): Action[] | null {
  // Counting never moves LoopBot or costs a step, so it is never part of a shortest path.
  const allowed = ACTIONS.filter((a) => level.commands.includes(a) && !FREE_ACTIONS.has(a));
  // `from`: search on from a world part way through (the first floors' "show me the next step").
  const start = from ? cloneWorld(from) : createSolverWorld(level);
  if (goalsMet(start)) return [];
  const seen = new Set([worldKey(start)]);
  let frontier = [{ world: start, path: [] as Action[] }];
  while (frontier.length && seen.size < maxStates) {
    const next: typeof frontier = [];
    for (const { world, path } of frontier) {
      for (const a of allowed) {
        const w = cloneWorld(world);
        // Twin Spires: both bots take the same action (see shortestTwinPath for the lower bound with if and while)
        if (!applyBoth(w, a).ok) continue; // a crash ends the run, so it's never on a solution path
        const p = [...path, a];
        if (goalsMet(w)) return p;
        const k = worldKey(w);
        if (seen.has(k)) continue;
        seen.add(k);
        next.push({ world: w, path: p });
      }
    }
    frontier = next;
  }
  return null;
}

/**
 * The Wonky Keep (CR-SURPRISE): the fewest steps to clear each outcome on its own. A program with
 * if and while can react to the way a surprise went, so the most of these is a lower bound for it.
 */
export function shortestEachOutcome(level: LevelFile, maxStates = 200_000): Array<number | null> {
  return outcomesOf(level).map((_, i) => shortestActionPath(level, maxStates, createWorld(level, i))?.length ?? null);
}

/**
 * Twin Spires with if and while (CR-TWIN): each bot runs its own copy of the program, so the two
 * can take different actions in the same step. The fewest steps where each bot picks its own
 * action (or stands still) is a lower bound for every program. Floors with sensors use it to check
 * that their step par is fair; it isn't always reachable, because one program drives both bots.
 */
export function shortestTwinSteps(level: LevelFile, maxStates = 400_000): number | null {
  const allowed: Array<Action | null> = [null, ...ACTIONS.filter((a) => level.commands.includes(a) && !FREE_ACTIONS.has(a))];
  const start = createWorld(level);
  if (!start.twin) return shortestActionPath(level, maxStates)?.length ?? null;
  if (goalsMet(start)) return 0;
  const seen = new Set([worldKey(start)]);
  let frontier = [start];
  for (let depth = 1; frontier.length && seen.size < maxStates; depth++) {
    const next: World[] = [];
    for (const world of frontier) {
      for (const a of allowed) {
        for (const b of allowed) {
          if (a === null && b === null) continue;
          const w = cloneWorld(world);
          if (a && (parked(w, w.bot) || !applyAction(w, a).ok)) continue;
          if (b && (parked(w, w.twin!) || !asTwin(w, () => applyAction(w, b)).ok)) continue;
          if (goalsMet(w)) return depth;
          const k = worldKey(w);
          if (seen.has(k)) continue;
          seen.add(k);
          next.push(w);
        }
      }
    }
    frontier = next;
  }
  return null;
}

// --- LV-4: the fewest commands (blocks) that clear a floor, with repeat loops and functions ---

type Call = 'F1' | 'F2';
/** Fractal (CR-RECUR): a call from main with its depth, like 'F1@3'. */
type DeepCall = `${Call}@${number}`;
/** A block in the search, kept tiny: an action, a function call, or a repeat of a body. */
type Atom = Action | Call | DeepCall;
type SBlock = Atom | { times: number; body: SBlock[] };
type Bodies = Partial<Record<Call, SBlock[]>>;

type Exec = 'ok' | 'crash' | 'clear';

/**
 * steps counts steps (for STEP_LIMIT) and blocks run (for TICK_LIMIT, which stops a recursion that
 * never acts). n is the running function's depth on a recursion floor (CR-RECUR), else null.
 */
type Counters = { n: number; ticks?: number };

/**
 * The search stops a recursive block after this many blocks run. The interpreter allows
 * TICK_LIMIT, but a floor's par is far below STEP_LIMIT steps, and a recursion that runs this
 * many blocks for one block of main is spinning (turns and calls, a few steps at most), so this
 * keeps the search from spending its time there without changing what it can find in practice.
 */
const SEARCH_TICKS = Math.min(TICK_LIMIT, 3 * STEP_LIMIT);

function execList(w: World, list: SBlock[], steps: Counters, fns: Bodies, n: number | null = null): Exec {
  for (const b of list) {
    const r = execBlock(w, b, steps, fns, n);
    if (r !== 'ok') return r;
  }
  return 'ok';
}

function execBlock(w: World, b: SBlock, steps: Counters, fns: Bodies, n: number | null = null): Exec {
  if (n !== null && (steps.ticks = (steps.ticks ?? 0) + 1) > SEARCH_TICKS) return 'crash';
  if (b === 'F1' || b === 'F2') {
    // inside a function on a recursion floor, a call goes one level down and stops at 0
    if (n !== null) return n - 1 <= 0 ? 'ok' : execList(w, fns[b] ?? [], steps, fns, n - 1);
    return execList(w, fns[b] ?? [], steps, fns);
  }
  if (typeof b === 'string' && b.includes('@')) return execList(w, fns[b.slice(0, 2) as Call] ?? [], steps, fns, Number(b.slice(3)));
  if (typeof b === 'string') {
    if (!FREE_ACTIONS.has(b as Action) && ++steps.n > STEP_LIMIT) return 'crash';
    // Twin Spires: with no if or while both bots run the same actions, so they move together
    if (!applyBoth(w, b as Action).ok) return 'crash';
    return goalsMet(w) ? 'clear' : 'ok';
  }
  const times = b.times === BY_TALLY ? w.tally : b.times;
  for (let i = 0; i < times; i++) {
    const r = execList(w, b.body, steps, fns, n);
    if (r !== 'ok') return r;
  }
  return 'ok';
}

const TURNS = new Set<Atom>(['turn_left', 'turn_right']);
const onlyTurns = (list: SBlock[]): boolean => list.every((b) => typeof b === 'string' && TURNS.has(b));
/** Fractal: a body of only turns and calls never moves LoopBot, however deep it goes; like a loop of turns, skip it. */
const spins = (list: SBlock[]): boolean => list.every((b) => (typeof b === 'string' ? TURNS.has(b) || b === 'F1' || b === 'F2' : spins(b.body)));

type Memo = Map<string, SBlock[][]>;

/** Thrown when a search runs past its time budget (only the daily generator sets one). */
export class SearchBudgetExceeded extends Error {}
let deadline = Infinity;
/** Whether repeat blocks may take the tally as their count (Dockyard), set per search. */
let tallyLoops = false;
/** Whether repeat blocks with a fixed count are allowed (a floor may offer only "repeat tally"). */
let numberLoops = true;
let ticks = 0;
function tick() {
  if (deadline !== Infinity && (++ticks & 1023) === 0 && Date.now() > deadline) throw new SearchBudgetExceeded('search budget exceeded');
}

/**
 * All block lists of exactly `size` blocks, loops nested at most `depth` deep.
 * Skips lists that a shorter list always matches (a loop of only turns, left right pairs, a count up then down),
 * which never changes the minimum.
 */
function lists(atoms: Atom[], size: number, depth: number, memo: Memo, cap = Infinity): SBlock[][] {
  const k = `${size}/${depth}/${cap}`;
  const hit = memo.get(k);
  if (hit) return hit;
  tick();
  const out: SBlock[][] = [];
  if (size === 0) out.push([]);
  else {
    for (let first = 1; first <= size; first++) {
      for (const b of blocks(atoms, first, depth, memo, cap)) {
        for (const rest of lists(atoms, size - first, depth, memo, cap)) {
          const nx = rest[0];
          if ((b === 'turn_left' && nx === 'turn_right') || (b === 'turn_right' && nx === 'turn_left')) continue;
          // counting up then straight back down (or the other way) changes nothing either
          if ((b === 'tally_up' && nx === 'tally_down') || (b === 'tally_down' && nx === 'tally_up')) continue;
          out.push([b, ...rest]);
        }
      }
    }
  }
  memo.set(k, out);
  return out;
}

function blocks(atoms: Atom[], size: number, depth: number, memo: Memo, cap = Infinity): SBlock[] {
  if (size === 1) return atoms;
  if (depth === 0 || size - 1 > cap) return [];
  const out: SBlock[] = [];
  for (const body of lists(atoms, size - 1, depth - 1, memo, cap)) {
    if (onlyTurns(body)) continue;
    if (numberLoops) for (let times = 2; times <= 9; times++) out.push({ times, body });
    if (tallyLoops) out.push({ times: BY_TALLY, body });
  }
  return out;
}

function toRef(list: SBlock[]): string {
  return list.map((b) => (typeof b === 'string' ? (b.includes('@') ? `${b.slice(0, 2)}(${b.slice(3)})` : b) : `repeat ${b.times === BY_TALLY ? 'tally' : b.times} { ${toRef(b.body)} }`)).join(' ');
}

function withDefs(main: SBlock[], fns: Bodies): string {
  const defs = (['F1', 'F2'] as Call[]).filter((f) => fns[f]).map((f) => ` def ${f} { ${toRef(fns[f]!)} }`);
  return toRef(main) + defs.join('');
}

/**
 * The floor's actions that can ever succeed here. A minimal program never holds a block that
 * fails or never runs, so leaving the rest out of the search cannot change the answer.
 */
function usefulActions(level: LevelFile): Action[] {
  const w = createWorld(level);
  const hasBoxes = w.boxes.some((row) => row.some((n) => n > 0));
  const hasSwitch = w.tiles.some((row) => row.some((t) => t.type === 'switch'));
  // Waiting only ever helps while a vent is counting down.
  const hasVents = w.ventCycle > 0 || !!w.surprises?.some((s) => s.at !== undefined);
  // Boxes can be stacked, so any floor with boxes may have steps to jump.
  let steps = hasBoxes;
  for (let y = 0; y < w.h; y++)
    for (let x = 0; x < w.w; x++)
      for (const [dx, dy] of [[1, 0], [0, 1]])
        if (x + dx < w.w && y + dy < w.h && w.tiles[y][x].height !== w.tiles[y + dy][x + dx].height) steps = true;
  const can: Record<Action, boolean> = {
    forward: true,
    turn_left: true,
    turn_right: true,
    jump: steps,
    pick_up: hasBoxes,
    drop: hasBoxes,
    activate: hasSwitch,
    wait: hasVents,
    tally_up: true,
    tally_down: true,
    // Radio calls only mean something between two programs (CR-RADIO), which this search never writes.
    radio: false,
    listen: false,
    // The Wonky Keep: bonk needs a cutout to knock flat, stretch a gap to reach over
    bonk: w.tiles.some((row) => row.some((t) => t.prop === 'cutout')),
    stretch: true,
  };
  return ACTIONS.filter((a) => level.commands.includes(a) && can[a]);
}

/**
 * The smallest program (by block count, CR-7) that clears the floor and fits its slots, up to `maxSize` blocks.
 * It uses the floor's actions, repeat loops and the F1 and F2 functions where the floor allows them.
 * Function bodies count toward the size, and each call is one block.
 * Returns it as a reference string, or null if none fits.
 *
 * Main is searched one top-level block at a time, remembering (world, blocks left) states that
 * already failed. With functions, every possible body (smallest first) gets its own main search.
 * F2's body may call F1 but not the other way round, which loses nothing: names can be swapped.
 */
export function smallestProgram(
  level: LevelFile,
  maxSize: number,
  maxDepth = 2,
  limits: { loopBody?: number; fnBody?: number; budgetMs?: number } = {},
): string | null {
  deadline = limits.budgetMs ? Date.now() + limits.budgetMs : Infinity;
  tallyLoops = level.commands.includes('repeat_tally');
  numberLoops = level.commands.includes('repeat');
  try {
    return smallest(level, maxSize, maxDepth, limits);
  } finally {
    deadline = Infinity;
    tallyLoops = false;
    numberLoops = true;
  }
}

function smallest(level: LevelFile, maxSize: number, maxDepth: number, limits: { loopBody?: number; fnBody?: number }): string | null {
  const actions = usefulActions(level);
  const loopCap = limits.loopBody ?? Infinity;
  // Each routine has to fit its slots on the floor (LS-1), so the search respects them too.
  const mainSlots = level.slots.main ?? Infinity;
  const f1Cap = Math.min(limits.fnBody ?? Infinity, level.slots.F1 ?? Infinity);
  const f2Cap = Math.min(limits.fnBody ?? Infinity, level.slots.F2 ?? Infinity);
  const loops = level.commands.includes('repeat') || level.commands.includes('repeat_tally') ? maxDepth : 0;
  const hasF1 = level.commands.includes('F1');
  const hasF2 = hasF1 && level.commands.includes('F2');
  const start = createSolverWorld(level);
  const memos = new Map<string, Memo>();
  const memoFor = (atoms: Atom[]) => {
    const k = atoms.join(',');
    if (!memos.has(k)) memos.set(k, new Map());
    return memos.get(k)!;
  };

  /** Main fitting in exactly `n` blocks or fewer, with these function bodies. */
  // For each set of function bodies: per world, the most blocks left with which main already failed.
  // Failing with L blocks left means failing with fewer too, and it holds across sizes n.
  const failures = new Map<string, Map<string, number>>();
  const mainFits = (total: number, fns: Bodies, atoms: Atom[]): SBlock[] | null => {
    const n = Math.min(total, mainSlots);
    if (n < 1) return null;
    const memo = memoFor(atoms);
    const fk = withDefs([], fns);
    if (!failures.has(fk)) failures.set(fk, new Map());
    const failed = failures.get(fk)!;
    const search = (w: World, left: number, steps: number, path: SBlock[]): SBlock[] | null => {
      if (left === 0) return null;
      tick();
      const key = worldKey(w);
      if ((failed.get(key) ?? 0) >= left) return null;
      for (let size = 1; size <= left; size++) {
        for (const b of blocks(atoms, size, loops, memo, loopCap)) {
          const next = cloneWorld(w);
          const s = { n: steps };
          const r = execBlock(next, b, s, fns);
          if (r === 'clear') return [...path, b];
          if (r === 'crash') continue;
          const found = search(next, left - size, s.n, [...path, b]);
          if (found) return found;
        }
      }
      failed.set(key, Math.max(left, failed.get(key) ?? 0));
      return null;
    };
    return search(cloneWorld(start), n, 0, []);
  };

  // Every state LoopBot can reach. A function body that crashes from all of them can never be
  // called in a winning program, so it is skipped.
  const reachable: World[] = [];
  if (hasF1) {
    const seen = new Set([worldKey(start)]);
    let frontier = [start];
    while (frontier.length && reachable.length < 5000) {
      const next: World[] = [];
      for (const w of frontier) {
        reachable.push(w);
        for (const a of actions) {
          const n = cloneWorld(w);
          if (!applyBoth(n, a).ok) continue;
          const k = worldKey(n);
          if (seen.has(k)) continue;
          seen.add(k);
          next.push(n);
        }
      }
      frontier = next;
    }
  }
  // A minimal program calls a function at least twice, from two different states (a call that
  // changed nothing would be wasted), so the body must run cleanly from at least two of them.
  const runsSomewhere = (body: SBlock[], fns: Bodies) => {
    let ok = 0;
    for (const w of reachable) if (execList(cloneWorld(w), body, { n: 0 }, fns) !== 'crash' && ++ok >= 2) return true;
    return false;
  };

  // A function only pays off when called at least twice, and a one-block body never beats inlining it.
  // Fractal (CR-RECUR): a function may call itself, so one call from main can be enough. Main's
  // calls carry a depth (1 to MAX_CALL_DEPTH), and the bodies may call F1 and F2.
  const rec = !!level.recursion;
  // Every depth is worth trying only for a body that recurses; a body with no call does the same at any depth.
  const calls = (list: SBlock[]): boolean => list.some((b) => b === 'F1' || b === 'F2' || (typeof b === 'object' && calls(b.body)));
  const deep = (f: Call, body: SBlock[]): Atom[] =>
    calls(body) ? Array.from({ length: MAX_CALL_DEPTH }, (_, i) => `${f}@${i + 1}` as DeepCall) : [`${f}@1` as DeepCall];
  const fits = (n: number): string | null => {
    const plain = mainFits(n, {}, actions);
    if (plain) return toRef(plain);
    if (!hasF1) return null;
    const b1Atoms: Atom[] = rec ? [...actions, 'F1'] : actions;
    for (let s1 = 2; s1 <= Math.min(n - (rec ? 1 : 2), f1Cap); s1++) {
      for (const b1 of lists(b1Atoms, s1, loops, memoFor(b1Atoms), loopCap)) {
        if (onlyTurns(b1) || spins(b1) || ((!rec || !calls(b1)) && !runsSomewhere(b1, {}))) continue;
        const f1Atoms: Atom[] = rec ? [...actions, ...deep('F1', b1)] : [...actions, 'F1'];
        const main = mainFits(n - s1, { F1: b1 }, f1Atoms);
        if (main) return withDefs(main, { F1: b1 });
      }
    }
    if (!hasF2) return null;
    const b2Atoms: Atom[] = rec ? [...actions, 'F1', 'F2'] : [...actions, 'F1'];
    const b1Both: Atom[] = rec ? b2Atoms : actions;
    for (let s1 = 2; s1 <= Math.min(n - (rec ? 3 : 4), f1Cap); s1++) {
      for (let s2 = 2; s1 + s2 <= n - (rec ? 1 : 2) && s2 <= f2Cap; s2++) {
        for (const b1 of lists(b1Both, s1, loops, memoFor(b1Both), loopCap)) {
          if (onlyTurns(b1) || (!rec && !runsSomewhere(b1, {}))) continue;
          for (const b2 of lists(b2Atoms, s2, loops, memoFor(b2Atoms), loopCap)) {
            if (onlyTurns(b2) || (!rec && !runsSomewhere(b2, { F1: b1 }))) continue;
            const any = calls(b1) || calls(b2);
            const f2Atoms: Atom[] = rec ? [...actions, ...deep('F1', any ? ['F1'] : []), ...deep('F2', any ? ['F2'] : [])] : [...actions, 'F1', 'F2'];
            const main = mainFits(n - s1 - s2, { F1: b1, F2: b2 }, f2Atoms);
            if (main) return withDefs(main, { F1: b1, F2: b2 });
          }
        }
      }
    }
    return null;
  };

  for (let n = 1; n <= maxSize; n++) {
    const found = fits(n);
    if (found) return found;
  }
  return null;
}
