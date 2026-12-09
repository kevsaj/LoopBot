import { describe, expect, it } from 'vitest';
import type { LevelFile } from './types';
import { Runner, runAllOutcomes } from './interpreter';
import { parseReference } from './program';
import { shortestActionPath, shortestEachOutcome, smallestProgram } from './solver';
import { createWorld, outcomesOf } from './world';
import { validateLevel } from '../levels/validate';

/**
 * A Wonky Keep floor for the tests (CR-SURPRISE): LoopBot walks east along the middle row past a
 * coffin. Its lid falls onto the middle row (blocking it) or onto the row above.
 */
const base = (over: Partial<LevelFile> = {}): LevelFile => ({
  id: 't9-f99',
  title: 'Test',
  band: 'crypt',
  size: { w: 5, h: 3 },
  tiles: ['..q..', '.....', '....e'],
  heights: null,
  boxes: [],
  targets: [],
  bot: { x: 0, y: 1, facing: 'east' },
  goals: ['bot_on_exit'],
  commands: ['forward', 'turn_left', 'turn_right'],
  slots: { main: 12 },
  par: { commands: 7, steps: 7 },
  reference: 'turn_right forward turn_left forward forward forward forward',
  hints: [],
  story: { intro: null, outro: null },
  surprises: [{ x: 2, y: 0, kind: 'coffin', sides: [{ name: 'left', set: [{ x: 2, y: 1, t: 'o' }] }, { name: 'right', set: [{ x: 3, y: 0, t: 'o' }] }] }],
  ...over,
});

describe('The Wonky Keep surprises (CR-SURPRISE)', () => {
  it('lists every combination of sides as an outcome', () => {
    expect(outcomesOf(base())).toEqual([[0], [1]]);
    expect(outcomesOf({ ...base(), surprises: [...base().surprises!, { ...base().surprises![0], x: 0, y: 0 }] })).toHaveLength(4);
    expect(outcomesOf({ ...base(), surprises: undefined })).toEqual([[]]);
  });

  it('a surprise stands in the way until it goes off, then changes tiles in its own outcome only', () => {
    const p = parseReference('forward forward forward');
    // LoopBot comes next to the coffin at (2,1): left drops the lid right there, right drops it out of the way
    const left = new Runner(p, base(), 0).runToEnd();
    expect(left.status).toBe('crashed');
    const right = new Runner(p, base(), 1).runToEnd();
    expect(right.status).toBe('ended');
  });

  it('crashes LoopBot when a surprise lands where it stands', () => {
    const level = base({ surprises: [{ x: 2, y: 0, kind: 'coffin', sides: [{ name: 'left', set: [{ x: 2, y: 1, t: 'o' }] }, { name: 'right' }] }] });
    const r = new Runner(parseReference('forward forward'), level, 0).runToEnd();
    expect(r.status).toBe('crashed');
    if (r.status === 'crashed') expect(r.error).toMatch(/coffin lid/);
  });

  it('the solver finds the path that is safe in every outcome', () => {
    const level = base();
    const path = shortestActionPath(level)!;
    for (let i = 0; i < 2; i++) {
      const prog = parseReference(path.join(' '));
      expect(new Runner(prog, level, i).runToEnd().status).toBe('cleared');
    }
    // the reference (down a row and along) is the safe way
    expect(runAllOutcomes(parseReference(level.reference), level).every((o) => o.status === 'cleared')).toBe(true);
    expect(path.length).toBe(level.par.steps);
    expect(shortestEachOutcome(level).every((n) => n !== null && n <= path.length)).toBe(true);
  });

  it('LV-4 search only counts programs that clear every outcome', () => {
    const found = smallestProgram({ ...base(), commands: ['forward', 'turn_left', 'turn_right', 'repeat'] }, 7, 2);
    expect(found).not.toBeNull();
    const prog = parseReference(found!);
    expect(runAllOutcomes(prog, base()).every((o) => o.status === 'cleared')).toBe(true);
  });

  it('a trapdoor on "on" opens under LoopBot', () => {
    const level = base({ tiles: ['.....', '.....', '....e'], surprises: [{ x: 2, y: 1, kind: 'trapdoor', on: true, sides: [{ name: 'solid' }, { name: 'pit', set: [{ x: 2, y: 1, t: '_' }] }] }] });
    const p = parseReference('forward forward forward');
    expect(new Runner(p, level, 0).runToEnd().status).toBe('ended');
    const fell = new Runner(p, level, 1).runToEnd();
    expect(fell.status === 'crashed' && fell.error).toMatch(/trapdoor/);
  });

  it('a boulder lands on its step whatever LoopBot does', () => {
    const level = base({ tiles: ['.....', '.....', '....e'], commands: ['forward', 'wait'], surprises: [{ x: 3, y: 1, kind: 'boulder', at: 2, sides: [{ name: 'near', set: [{ x: 2, y: 1, t: 'o' }] }, { name: 'far', set: [{ x: 3, y: 1, t: 'o' }] }] }] });
    const w = createWorld(level, 1);
    expect(w.tiles[1][3].type).toBe('floor');
    const r = new Runner(parseReference('wait wait'), level, 1);
    r.runToEnd();
    expect(r.world.tiles[1][3].type).toBe('prop');
    expect(r.world.revealed).toEqual([true]);
  });

  it('surprise_is reads the way the last surprise went', () => {
    const level = base({
      commands: ['forward', 'turn_left', 'turn_right', 'if'],
      sensors: ['surprise_is'],
      tiles: ['.....', '.....', '....e'],
      surprises: [{ x: 2, y: 1, kind: 'hedge', sides: [{ name: 'open' }, { name: 'shut', set: [{ x: 2, y: 1, t: 'o' }] }] }],
      reference: 'forward if surprise_is open { forward forward forward turn_right forward } else { turn_right forward turn_left forward forward forward }',
    });
    expect(validateLevel(level)).toEqual([]);
    const outs = runAllOutcomes(parseReference(level.reference), level);
    expect(outs.map((o) => o.status)).toEqual(['cleared', 'cleared']);
  });
});

describe('The Wonky Keep partner blocks', () => {
  it('bonk knocks a cutout flat so LoopBot can roll over it (CR-BONK)', () => {
    const level = base({ id: 't9-f99-tavi', buddy: 'TAVI', tiles: ['.....', '.k..e', '.....'], surprises: undefined, commands: ['forward', 'bonk'], reference: 'bonk forward forward forward' });
    expect(validateLevel(level)).toEqual([]);
    expect(new Runner(parseReference('forward forward'), level).runToEnd().status).toBe('crashed');
    expect(new Runner(parseReference('bonk forward forward forward forward'), level).runToEnd().status).toBe('cleared');
    expect(new Runner(parseReference('bonk bonk'), level).runToEnd().status).toBe('crashed');
  });

  it('stretch rolls LoopBot over a one-tile gap in one step (CR-STRETCH)', () => {
    const level = base({ id: 't9-f99-noodle', buddy: 'NOODLE', tiles: ['.....', '._..e', '.....'], surprises: undefined, commands: ['forward', 'stretch'], reference: 'stretch forward forward' });
    expect(validateLevel(level)).toEqual([]);
    const r = new Runner(parseReference('stretch forward forward'), level);
    expect(r.runToEnd()).toEqual({ status: 'cleared', steps: 3 });
    expect(new Runner(parseReference('forward stretch'), level).runToEnd().status).toBe('crashed');
  });
});
