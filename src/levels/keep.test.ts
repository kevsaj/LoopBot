// Tower 9, the Wonky Keep. The same floor checks as levels.test.ts (LV-1 to LV-4), with every
// surprise outcome counted (CR-SURPRISE): the reference must clear all of them, and the step par is
// judged on the slowest one.

import { describe, expect, it } from 'vitest';
import { CHOICE_AFTER, DEFAULT_PATH, KEEP, KEEP_FLOORS, choiceDue, choose, keepFloors, newSeason } from './keep';
import type { KeepPath } from './keep';
import { validateLevel } from './validate';
import { runAllOutcomes } from '../sim/interpreter';
import { countBlocks, countCommands, parseReference } from '../sim/program';
import { shortestActionPath, shortestEachOutcome, smallestProgram } from '../sim/solver';
import { outcomesOf } from '../sim/world';

const FLOORS = Object.values(KEEP_FLOORS).sort((a, b) => a.id.localeCompare(b.id));

describe.each(FLOORS.map((l) => [l.id, l] as const))('keep floor %s', (_id, level) => {
  const sensors = level.commands.includes('if') || level.commands.includes('while');
  const fns = level.commands.includes('F1');
  const ref = parseReference(level.reference);

  it('LV-1: matches the floor format, with 2 to 4 outcomes', () => {
    expect(validateLevel(level)).toEqual([]);
    expect(outcomesOf(level).length).toBeGreaterThanOrEqual(2);
    expect(outcomesOf(level).length).toBeLessThanOrEqual(4);
  });

  it('LV-2: the reference clears every outcome within both pars', () => {
    const all = runAllOutcomes(ref, level);
    expect(all.map((o) => o.status)).toEqual(all.map(() => 'cleared'));
    expect(countCommands(ref)).toBeLessThanOrEqual(level.par.commands);
    expect(Math.max(...all.map((o) => o.steps))).toBeLessThanOrEqual(level.par.steps);
    for (const r of ['main', 'F1', 'F2', 'F3'] as const) expect(countBlocks(ref[r])).toBeLessThanOrEqual(level.slots[r] ?? 0);
  });

  it('LV-3: the step par is the true minimum (or, with functions or sensors, the reference)', () => {
    const refSteps = Math.max(...runAllOutcomes(ref, level).map((o) => o.steps));
    if (sensors) {
      // Each outcome on its own can't be done faster than the par, and the reference sets it.
      expect(refSteps).toBe(level.par.steps);
      for (const n of shortestEachOutcome(level)) expect(n).toBeLessThanOrEqual(level.par.steps);
      return;
    }
    // One path of actions has to clear every outcome at once.
    const path = shortestActionPath(level);
    expect(path).not.toBeNull();
    if (fns) {
      // Like Fractal's recursion floors: functions walk the floor the way it teaches.
      expect(refSteps).toBe(level.par.steps);
      expect(path!.length).toBeLessThanOrEqual(level.par.steps);
      return;
    }
    expect(path!.length).toBe(level.par.steps);
  });

  it(
    sensors ? 'LV-4: no shorter sensor-free program (up to 8 blocks)' : 'LV-4: no shorter program with loops and F1 (small bodies)',
    () => {
      const searched = { ...level, commands: level.commands.filter((c) => c !== 'F2') };
      if (sensors) {
        expect(smallestProgram(searched, Math.min(8, level.par.commands - 1), 2, { loopBody: 3, fnBody: 3 })).toBeNull();
        return;
      }
      expect(smallestProgram(fns ? searched : level, level.par.commands - 1, 2, fns ? { loopBody: 2, fnBody: 3 } : { loopBody: 3 })).toBeNull();
    },
    120_000,
  );

  it('a bug hunt starter program fails in at least one outcome', () => {
    if (level.starter === undefined) return;
    expect(runAllOutcomes(parseReference(level.starter), level).some((o) => o.status !== 'cleared')).toBe(true);
  });

  it('the solution hint clears every outcome', () => {
    const all = runAllOutcomes(parseReference(level.hints[2]), level);
    expect(all.every((o) => o.status === 'cleared')).toBe(true);
  });

  it('only uses its partner block on that partner floor', () => {
    if (level.commands.includes('bonk')) expect(level.buddy).toBe('TAVI');
    if (level.commands.includes('stretch')) expect(level.buddy).toBe('NOODLE');
    if (level.id.endsWith('-tavi')) expect(level.buddy).toBe('TAVI');
    if (level.id.endsWith('-noodle')) expect(level.buddy).toBe('NOODLE');
  });
});

describe('the way through the keep', () => {
  const paths: KeepPath[] = [];
  for (const buddy of ['TAVI', 'NOODLE'] as const)
    for (let m = 0; m < 16; m++) paths.push({ buddy, choices: [0, 1, 2, 3].map((i) => ((m >> i) & 1 ? 'b' : 'a')), season: 1 });

  it('every path is 50 different floors, one band per episode', () => {
    const bands = ['crypt', 'train', 'mountain', 'maze', 'finale'];
    for (const p of paths) {
      const floors = keepFloors(p);
      expect(floors.every(Boolean)).toBe(true);
      expect(new Set(floors.map((l) => l.id)).size).toBe(50);
      floors.forEach((l, i) => expect(l.band, l.id).toBe(bands[Math.floor(i / 10)]));
    }
  });

  it('uses every floor file on some path: 31 shared, 15 per partner, 4 cliffhanger pairs', () => {
    const used = new Set(paths.flatMap((p) => keepFloors(p).map((l) => l.id)));
    expect(used.size).toBe(FLOORS.length);
    expect(FLOORS.length).toBe(31 + 15 * 2 + 4 * 2);
    expect(FLOORS.filter((l) => l.id.endsWith('-tavi'))).toHaveLength(15);
    expect(FLOORS.filter((l) => l.id.endsWith('-noodle'))).toHaveLength(15);
  });

  it('asks each cliffhanger once, in order, and a new season swaps the partner', () => {
    let p = DEFAULT_PATH;
    for (const [i, n] of CHOICE_AFTER.entries()) {
      expect(choiceDue(n, p)).toBe(i);
      p = choose(p, 'b');
      expect(choiceDue(n, p)).toBe(-1);
    }
    expect(keepFloors(p)[10].id).toBe('t9-f11-b');
    const s2 = newSeason(p);
    expect(s2).toEqual({ buddy: 'NOODLE', choices: [], season: 2 });
  });

  it("Floor 50 starts from Floor 1's program, which fails there", () => {
    const f50 = KEEP[49];
    expect(f50.starter).toBe(KEEP[0].reference);
    expect(runAllOutcomes(parseReference(f50.starter!), f50).some((o) => o.status !== 'cleared')).toBe(true);
  });
});
