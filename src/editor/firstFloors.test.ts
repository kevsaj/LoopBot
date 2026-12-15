import { describe, expect, it } from 'vitest';
import { LEVELS } from '../levels';
import { parseReference } from '../sim/program';
import { introPalette, isIntroFloor, newCommands, nextStep, pathPreview } from './firstFloors';
import { PALETTE_ORDER } from './commands';
import type { LevelFile } from '../sim/types';
import { warmupLevel } from '../daily/warmup';

const level = (id: string) => LEVELS.find((l) => l.id === id) as LevelFile;
const commandsOf = (id: string) => LEVELS.find((l) => l.id === id)?.commands;
const prog = (_id: string, ref: string) => parseReference(ref);

describe('first floors', () => {
  it('covers Floors 1 to 5 of Tower 1 only', () => {
    expect(isIntroFloor('t1-f01')).toBe(true);
    expect(isIntroFloor('t1-f05')).toBe(true);
    expect(isIntroFloor('t1-f06')).toBe(false);
  });

  it('shows only the commands an intro floor has, and every command elsewhere', () => {
    expect(introPalette(level('t1-f01'), PALETTE_ORDER)).toEqual(['forward']);
    expect(introPalette(level('t1-f02'), PALETTE_ORDER)).toEqual(['forward', 'turn_left', 'turn_right']);
    expect(introPalette(level('t1-f06'), PALETTE_ORDER)).toEqual(PALETTE_ORDER);
  });

  it('gives the day-2 warm-up the same short palette (its players are on the intro floors)', () => {
    expect(introPalette(warmupLevel('2026-11-25', 'turn'), PALETTE_ORDER)).toEqual(['forward', 'turn_left', 'turn_right']);
    expect(introPalette(warmupLevel('2026-11-25', 'jumps'), PALETTE_ORDER)).toEqual(['forward', 'turn_left', 'turn_right', 'jump']);
  });

  it('marks the commands each intro floor brings in as new', () => {
    expect([...newCommands('t1-f01', commandsOf)]).toEqual([]);
    expect([...newCommands('t1-f02', commandsOf)].sort()).toEqual(['turn_left', 'turn_right']);
    expect([...newCommands('t1-f03', commandsOf)].sort()).toEqual(['drop', 'pick_up']);
    expect([...newCommands('t1-f04', commandsOf)]).toEqual(['jump']);
    expect([...newCommands('t1-f06', commandsOf)]).toEqual([]);
  });

  it('previews the path the program will take, matching a real run', () => {
    const p = pathPreview(level('t1-f01'), prog('t1-f01', 'forward forward forward'));
    expect(p?.tiles.map((t) => t.x)).toEqual([1, 2, 3, 4]);
    expect(p?.clears).toBe(true);
    expect(p?.crashAt).toBeNull();
  });

  it('marks where a turn-less program bumps into the wall on Floor 2', () => {
    const p = pathPreview(level('t1-f02'), prog('t1-f02', 'forward forward forward'));
    expect(p?.clears).toBe(false);
    expect(p?.crashAt).toEqual({ x: 3, y: 1, facing: 'east' });
  });

  it('shows nothing for an empty program on Floor 3, or after Floor 3', () => {
    expect(pathPreview(level('t1-f03'), { main: [] } as never)).toBeNull();
    expect(pathPreview(level('t1-f04'), prog('t1-f04', 'forward'))).toBeNull();
  });

  it("shows Floor 1's starter as a first step, with the way on to the exit as a ghost route", () => {
    const p = pathPreview(level('t1-f01'), prog('t1-f01', 'forward'));
    expect(p?.tiles.map((t) => t.x)).toEqual([1, 2]);
    expect(p?.ghost.map((t) => t.x)).toEqual([2, 3, 4]);
    expect(p?.left).toBe(2);
  });

  it('shows the whole way round the corner on an empty Floor 2, before the first Run', () => {
    const p = pathPreview(level('t1-f02'), { main: [] } as never);
    expect(p?.tiles).toEqual([{ x: 1, y: 1 }]);
    expect(p?.ghost).toEqual([
      { x: 1, y: 1 },
      { x: 2, y: 1 },
      { x: 3, y: 1 },
      { x: 3, y: 2 },
      { x: 3, y: 3 },
    ]);
    expect(p?.left).toBe(5);
  });

  it('keeps the ghost route going from where a short program stops, and drops it on a clear or a crash', () => {
    expect(pathPreview(level('t1-f02'), prog('t1-f02', 'forward forward turn_right'))?.ghost).toEqual([
      { x: 3, y: 1 },
      { x: 3, y: 2 },
      { x: 3, y: 3 },
    ]);
    expect(pathPreview(level('t1-f01'), prog('t1-f01', 'forward forward forward'))?.ghost).toEqual([]);
    expect(pathPreview(level('t1-f02'), prog('t1-f02', 'forward forward forward'))?.ghost).toEqual([]);
    // Floor 3 keeps its plain preview: the crate makes a ghost route more confusing than helpful.
    expect(pathPreview(level('t1-f03'), prog('t1-f03', 'pick_up'))?.ghost).toEqual([]);
  });

  const acts = (p: { main: { kind: string; action?: string }[] }) => p.main.map((b) => b.action).join(' ');

  it('adds the next right command after a working start', () => {
    const n = nextStep(level('t1-f02'), prog('t1-f02', 'forward forward'));
    expect(n?.kept).toBe(2);
    expect(acts(n!.program)).toBe('forward forward turn_right');
  });

  it("drops the commands after the player's last good one", () => {
    // the third forward walks into the wall: keep the two good moves, then the turn
    const n = nextStep(level('t1-f02'), prog('t1-f02', 'forward forward forward forward'));
    expect(acts(n!.program)).toBe('forward forward turn_right');
  });

  it('has nothing to add when the program already clears', () => {
    expect(nextStep(level('t1-f01'), prog('t1-f01', 'forward forward forward'))).toBeNull();
    expect(nextStep(level('t1-f01'), prog('t1-f01', 'forward forward forward forward forward'))).toBeNull();
  });

  it('keeps nothing when the first command is already wrong', () => {
    const n = nextStep(level('t1-f02'), prog('t1-f02', 'turn_left forward'));
    expect(n?.kept).toBe(0);
    expect(acts(n!.program)).toBe('forward');
  });

  it('works on the empty program and on the crate floors', () => {
    expect(acts(nextStep(level('t1-f01'), { main: [] } as never)!.program)).toBe('forward');
    expect(acts(nextStep(level('t1-f03'), prog('t1-f03', 'forward'))!.program)).toBe('pick_up');
  });

  it('is only offered on the first floors', () => {
    expect(nextStep(level('t1-f06'), prog('t1-f06', 'forward'))).toBeNull();
  });
});
