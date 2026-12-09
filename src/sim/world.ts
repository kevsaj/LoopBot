import { FREE_ACTIONS, MAX_TALLY } from './types';
import type { Action, Bot, Colour, Condition, Facing, LevelFile, PartnerName, Pos, SurpriseKind, Tile, TileType, World } from './types';
import { msg } from '../i18n';

const TILE_CHARS: Record<string, { type: TileType; colour?: Colour; phase?: number; spin?: 1 | -1; prop?: 'cutout' }> = {
  '.': { type: 'floor' },
  '#': { type: 'wall' },
  _: { type: 'gap' },
  s: { type: 'switch' },
  d: { type: 'door' },
  e: { type: 'exit' },
  r: { type: 'floor', colour: 'r' },
  g: { type: 'floor', colour: 'g' },
  b: { type: 'floor', colour: 'b' },
  y: { type: 'floor', colour: 'y' },
  i: { type: 'ice' },
  t: { type: 'thin' },
  v: { type: 'vent', phase: 0 },
  w: { type: 'vent', phase: 1 },
  x: { type: 'vent', phase: 2 },
  z: { type: 'vent', phase: 3 },
  c: { type: 'spinner', spin: 1 },
  a: { type: 'spinner', spin: -1 },
  m: { type: 'mosaic' },
  // The Wonky Keep: q is a surprise that stands in the way until it goes off, o is what one leaves
  // behind (a fallen lid, a boulder, a hedge grown shut), and k is a cutout TAVI can bonk flat.
  q: { type: 'prop' },
  o: { type: 'prop' },
  k: { type: 'prop', prop: 'cutout' },
};

/** Tile characters a surprise side may set. */
export const SURPRISE_SET_CHARS = new Set(['.', '#', '_', 'e', 't', 'o']);

/**
 * The Wonky Keep (CR-SURPRISE): every way a floor can play out, as one side index per surprise.
 * A floor lists them in `outcomes`, or plays every combination. A floor with no surprises has one.
 */
export function outcomesOf(level: LevelFile): number[][] {
  const n = level.surprises?.length ?? 0;
  if (!n) return [[]];
  if (level.outcomes?.length) return level.outcomes;
  let out: number[][] = [[]];
  for (let i = 0; i < n; i++) out = out.flatMap((o) => [
    [...o, 0],
    [...o, 1],
  ]);
  return out;
}

/** The line shown on a surprise outcome chip: each surprise's side, "left · open". */
export function outcomeNames(level: LevelFile, outcome: number): string[] {
  const combo = outcomesOf(level)[outcome] ?? [];
  return (level.surprises ?? []).map((s, i) => s.sides[combo[i] ?? 0].name);
}

/** The crash a surprise causes when it goes off right where LoopBot is. */
const SURPRISE_CRASH: Record<SurpriseKind, string> = {
  coffin: msg('ERR: squashed flat by a coffin lid'),
  trapdoor: msg('ERR: fell through a trapdoor into the gift shop'),
  track: msg('ERR: run over by a runaway carriage'),
  crate: msg('ERR: buried in cows'),
  boulder: msg('ERR: flattened by a boulder'),
  ledge: msg('ERR: fell off a crumbling ledge'),
  hedge: msg('ERR: tangled up in a hedge'),
  topiary: msg('ERR: hugged by a topiary monster'),
};

/** Vent cycle when a floor doesn't set one: blast, rest, blast, rest. */
export const DEFAULT_VENT_CYCLE = 2;

export const MAX_STACK = 3;

const key = (x: number, y: number) => `${x},${y}`;

/**
 * A fresh world for a floor. On a Wonky Keep floor, `outcome` picks which way its surprises go
 * (an index into outcomesOf; 0 when not given).
 */
export function createWorld(level: LevelFile, outcome = 0): World {
  const { w, h } = level.size;
  const bonked: Record<string, boolean> = {};
  const tiles: Tile[][] = [];
  const switches: Record<string, boolean> = {};
  const doors: Record<string, boolean> = {};
  const cracked: Record<string, boolean> = {};
  const lit: Record<string, boolean> = {};
  let vents = false;
  for (let y = 0; y < h; y++) {
    const row: Tile[] = [];
    for (let x = 0; x < w; x++) {
      const ch = level.tiles[y]?.[x] ?? '#';
      const def = TILE_CHARS[ch];
      if (!def) throw new Error(`${level.id}: unknown tile '${ch}' at ${x},${y}`);
      const hch = level.heights?.[y]?.[x] ?? '0';
      const height = Number(hch);
      row.push({ type: def.type, height, ...(def.colour ? { colour: def.colour } : {}), ...(def.phase !== undefined ? { phase: def.phase } : {}), ...(def.spin ? { spin: def.spin } : {}), ...(def.prop ? { prop: def.prop } : {}) });
      if (def.prop === 'cutout') bonked[key(x, y)] = false;
      if (def.type === 'vent') vents = true;
      if (def.type === 'switch') switches[key(x, y)] = false;
      if (def.type === 'door') doors[key(x, y)] = false;
      if (def.type === 'thin') cracked[key(x, y)] = false;
      if (def.type === 'mosaic') lit[key(x, y)] = false;
    }
    tiles.push(row);
  }
  const boxes = Array.from({ length: h }, () => Array<number>(w).fill(0));
  for (const b of level.boxes) boxes[b.y][b.x] += b.count;

  const allDoors: Pos[] = Object.keys(doors).map((k) => {
    const [x, y] = k.split(',').map(Number);
    return { x, y };
  });
  const links =
    level.links ??
    Object.keys(switches).map((k) => {
      const [x, y] = k.split(',').map(Number);
      return { switch: { x, y }, doors: allDoors };
    });

  // The Wonky Keep (CR-SURPRISE): each surprise tile shows its kind, and this outcome fixes its side
  const combo = outcomesOf(level)[outcome] ?? outcomesOf(level)[0];
  const surprises = level.surprises?.map((s, i) => {
    const t = tiles[s.y]?.[s.x];
    if (t) t.prop = s.kind;
    return { ...s, side: combo[i] ?? 0 };
  });

  const world: World = {
    w,
    h,
    tiles,
    boxes,
    targets: level.targets.map((t) => ({ ...t })),
    switches,
    doors,
    links,
    cracked,
    clock: 0,
    ventCycle: vents ? (level.ventCycle ?? DEFAULT_VENT_CYCLE) : 0,
    tally: 0,
    bot: { x: level.bot.x, y: level.bot.y, facing: level.bot.facing, carrying: false, ...(level.partner ? { radio: 0 } : {}) },
    twin: level.twin
      ? { x: level.twin.x, y: level.twin.y, facing: level.twin.facing, carrying: false }
      : level.partner
        ? { x: level.partner.x, y: level.partner.y, facing: level.partner.facing, carrying: false, radio: 0 }
        : null,
    partner: level.partner ? (level.partner.who ?? 'DASH') : null,
    // A mosaic under LoopBot's start is lit from the beginning (CR-MOSAIC)
    lit: key(level.bot.x, level.bot.y) in lit ? { ...lit, [key(level.bot.x, level.bot.y)]: true } : lit,
    goals: [...level.goals],
    ...(surprises ? { surprises, revealed: surprises.map(() => false), lastSurprise: -1, outcome } : {}),
    ...(Object.keys(bonked).length ? { bonked } : {}),
  };
  // a surprise right next to the start goes off before the first step
  if (surprises) reveal(world);
  return world;
}

/**
 * The Wonky Keep, for the solver (CR-SURPRISE): one world per outcome that all take the same
 * actions, so a search finds what clears the floor whichever way it goes. On any other floor it is
 * just createWorld.
 */
export function createSolverWorld(level: LevelFile): World {
  const all = outcomesOf(level);
  const w = createWorld(level, 0);
  if (all.length > 1) w.alts = all.slice(1).map((_, i) => createWorld(level, i + 1));
  return w;
}

/**
 * The Wonky Keep (CR-SURPRISE): sets off every surprise whose moment has come. The tiles it
 * changes are copied first, never changed in place, so the copies of a world the solver keeps (and
 * the board's last drawing) keep theirs. Returns the crash if one went off where LoopBot stands.
 */
function reveal(w: World): ActionResult {
  if (!w.surprises || !w.revealed) return { ok: true };
  let crash: string | null = null;
  w.surprises.forEach((s, i) => {
    if (w.revealed![i]) return;
    const near = Math.abs(w.bot.x - s.x) + Math.abs(w.bot.y - s.y);
    const due = s.at !== undefined ? w.clock >= s.at : s.on ? near === 0 : near <= 1;
    if (!due) return;
    w.revealed = w.revealed!.map((r, j) => r || j === i);
    w.lastSurprise = i;
    const side = s.sides[s.side];
    if (!side.set?.length) return;
    w.tiles = w.tiles.map((row) => [...row]);
    for (const c of side.set) {
      const def = TILE_CHARS[c.t];
      if (!def || !w.tiles[c.y]?.[c.x]) continue;
      w.tiles[c.y][c.x] = { type: def.type, height: w.tiles[c.y][c.x].height, prop: s.kind, left: true };
      if (def.type === 'thin') w.cracked = { ...w.cracked, [key(c.x, c.y)]: false };
      if (c.box !== undefined) {
        w.boxes = w.boxes.map((r) => [...r]);
        w.boxes[c.y][c.x] = c.box;
      }
      if (c.x === w.bot.x && c.y === w.bot.y && (def.type === 'wall' || def.type === 'gap' || def.type === 'prop')) crash = msg(SURPRISE_CRASH[s.kind]);
    }
  });
  return crash ? { ok: false, error: crash } : { ok: true };
}

export function cloneWorld(w: World): World {
  return {
    ...w,
    tiles: w.tiles, // tiles never change during a run
    boxes: w.boxes.map((r) => [...r]),
    targets: w.targets,
    switches: { ...w.switches },
    doors: { ...w.doors },
    links: w.links,
    cracked: { ...w.cracked },
    lit: { ...w.lit },
    bot: { ...w.bot },
    twin: w.twin ? { ...w.twin } : null,
    goals: w.goals,
    ...(w.bonked ? { bonked: { ...w.bonked } } : {}),
    ...(w.alts ? { alts: w.alts.map(cloneWorld) } : {}),
  };
}

/**
 * Twin Spires (CR-TWIN): runs fn with Echo in LoopBot's place, so every rule and sensor reads
 * Echo's tile and facing, and LoopBot becomes the other bot that Echo can't walk into. The swap
 * is undone before returning, even when fn throws.
 */
export function asTwin<T>(w: World, fn: () => T): T {
  if (!w.twin) return fn();
  [w.bot, w.twin] = [w.twin, w.bot];
  try {
    return fn();
  } finally {
    [w.bot, w.twin] = [w.twin!, w.bot];
  }
}

/** A bot on an exit has parked there for good (CR-TWIN). */
export function parked(w: World, b: Bot): boolean {
  return w.tiles[b.y][b.x].type === 'exit';
}

/**
 * One step on a Twin Spires floor when both bots do the same thing (a program with no if or
 * while): LoopBot acts, then Echo, and a parked bot sits it out. On any other floor it is just
 * applyAction. The solver uses it; the interpreter runs each bot's own copy of the program.
 */
export function applyBoth(w: World, action: Action): ActionResult {
  if (w.alts) {
    // The Wonky Keep (CR-SURPRISE): every outcome takes the step, and one that has cleared stays cleared
    for (const x of [w, ...w.alts]) {
      if (x.done) continue;
      const r = applyAction(x, action);
      if (!r.ok) return r;
      if (goalsMetOne(x)) x.done = true;
    }
    return { ok: true };
  }
  if (!w.twin) return applyAction(w, action);
  if (!parked(w, w.bot)) {
    const r = applyAction(w, action);
    if (!r.ok) return r;
  }
  if (!parked(w, w.twin)) {
    const r = asTwin(w, () => applyAction(w, action));
    if (!r.ok) return { ok: false, error: twinError(r.error, w.partner) };
  }
  return { ok: true };
}

/** An error that happened to Echo, or to a Precinct 404 partner, says so (the floor screen translates both parts). */
export function twinError(error: string, partner: PartnerName | null = null): string {
  return `${partner ? `${partner}:` : msg('Echo:')} ${error}`;
}

const DELTA: Record<Facing, Pos> = {
  north: { x: 0, y: -1 },
  east: { x: 1, y: 0 },
  south: { x: 0, y: 1 },
  west: { x: -1, y: 0 },
};
const LEFT: Record<Facing, Facing> = { north: 'west', west: 'south', south: 'east', east: 'north' };
const RIGHT: Record<Facing, Facing> = { north: 'east', east: 'south', south: 'west', west: 'north' };

export function ahead(w: World): Pos {
  const d = DELTA[w.bot.facing];
  return { x: w.bot.x + d.x, y: w.bot.y + d.y };
}

function inBounds(w: World, p: Pos) {
  return p.x >= 0 && p.y >= 0 && p.x < w.w && p.y < w.h;
}

/** Can a bot stand on (or a box be placed on) this tile? Walls, gaps and closed doors: no. */
export function isWalkable(w: World, p: Pos): boolean {
  if (!inBounds(w, p)) return false;
  // Twin Spires: the other bot stands in the way like a wall (CR-TWIN)
  if (w.twin && w.twin.x === p.x && w.twin.y === p.y) return false;
  const t = w.tiles[p.y][p.x];
  if (t.type === 'wall' || t.type === 'gap') return false;
  if (t.type === 'door' && !w.doors[key(p.x, p.y)]) return false;
  if (t.type === 'thin' && w.cracked[key(p.x, p.y)]) return false;
  // The Wonky Keep: props stand in the way, except a cutout bonked flat (CR-BONK)
  if (t.type === 'prop') return t.prop === 'cutout' && !!w.bonked?.[key(p.x, p.y)];
  return true;
}

/** Tile height plus the boxes stacked on it (CR-2). */
export function surfaceHeight(w: World, p: Pos): number {
  return w.tiles[p.y][p.x].height + w.boxes[p.y][p.x];
}

/**
 * Ice (CR-ICE): a bot that arrives on ice keeps going the way it faces, one tile at a time, while
 * the tile ahead is walkable at the same height. It stops on the first tile that isn't ice, or on
 * the ice against whatever blocks it (a wall, a closed door, a crate, a step, or the edge of a
 * gap: LoopBot never slides off the board). The whole slide is part of the same step.
 */
function slide(w: World) {
  const bot = w.bot;
  for (let guard = 0; guard < w.w * w.h && w.tiles[bot.y][bot.x].type === 'ice'; guard++) {
    const here = { x: bot.x, y: bot.y };
    const next = ahead(w);
    if (!isWalkable(w, next) || surfaceHeight(w, next) !== surfaceHeight(w, here)) return;
    bot.x = next.x;
    bot.y = next.y;
  }
}

/**
 * Turntables (CR-SPIN): a bot that arrives on a spinner is turned a quarter turn, clockwise or
 * anticlockwise, as part of the same step. Turning or waiting on one does nothing more, and a
 * crate on a spinner jams it.
 */
function spin(w: World) {
  const bot = w.bot;
  const t = w.tiles[bot.y][bot.x];
  if (t.type !== 'spinner' || w.boxes[bot.y][bot.x] > 0) return;
  bot.facing = t.spin === -1 ? LEFT[bot.facing] : RIGHT[bot.facing];
}

/** Mosaics (CR-MOSAIC): a mosaic tile lights up when LoopBot arrives on it, and stays lit. */
function light(w: World) {
  const k = key(w.bot.x, w.bot.y);
  if (k in w.lit) w.lit[k] = true;
}

/** Thin ice (CR-THIN) cracks into a gap once LoopBot steps off it. */
function leave(w: World, p: Pos) {
  if (w.tiles[p.y][p.x].type === 'thin') w.cracked[key(p.x, p.y)] = true;
}

export type ActionResult = { ok: true } | { ok: false; error: string };

/**
 * Heat vents (CR-VENT): is the vent at p blasting at this clock? A vent with a crate on it is
 * plugged and never blasts. Anything that isn't a vent never does either.
 */
export function ventBlasting(w: World, p: Pos, clock = w.clock): boolean {
  const t = w.tiles[p.y]?.[p.x];
  if (!t || t.type !== 'vent' || !w.ventCycle || w.boxes[p.y][p.x] > 0) return false;
  return clock % w.ventCycle === t.phase;
}

/**
 * Applies one action in place (CR table). Every action costs 1 step, success or not.
 * After the step the clock ticks; if LoopBot ends it on a blasting vent, the step fails.
 */
export function applyAction(w: World, action: Action): ActionResult {
  // Counting (CR-TALLY) is free: no step, so the clock doesn't tick either.
  if (FREE_ACTIONS.has(action)) return action === 'radio' || action === 'listen' ? radio(w, action) : count(w, action);
  const res = act(w, action);
  if (!res.ok) return res;
  w.clock++;
  if (ventBlasting(w, w.bot)) return { ok: false, error: msg('ERR: scorched by a vent') };
  // The Wonky Keep: a surprise goes off once LoopBot comes near, or when its step comes (CR-SURPRISE)
  if (w.surprises) return reveal(w);
  return res;
}

/**
 * Radio calls (CR-RADIO): radio adds one call to the other bot's inbox; listen uses up one call
 * from this bot's own. The interpreter only runs listen once a call is there: until then the bot
 * waits, a step at a time. Both are instant.
 */
function radio(w: World, action: Action): ActionResult {
  if (!w.partner || !w.twin) return { ok: false, error: msg('ERR: nobody to radio on this floor') };
  if (action === 'radio') {
    w.twin.radio = (w.twin.radio ?? 0) + 1;
    return { ok: true };
  }
  if (!w.bot.radio) return { ok: false, error: msg('ERR: no radio call has come in') };
  w.bot.radio -= 1;
  return { ok: true };
}

/** The tally (CR-TALLY): one number, 0 to MAX_TALLY. Going past either end is an error. */
function count(w: World, action: Action): ActionResult {
  if (action === 'tally_up') {
    if (w.tally >= MAX_TALLY) return { ok: false, error: msg('ERR: the tally only goes up to 9') };
    w.tally++;
  } else {
    if (w.tally <= 0) return { ok: false, error: msg('ERR: the tally is already 0') };
    w.tally--;
  }
  return { ok: true };
}

function act(w: World, action: Action): ActionResult {
  const bot = w.bot;
  const here = { x: bot.x, y: bot.y };
  const next = ahead(w);
  switch (action) {
    case 'turn_left':
      bot.facing = LEFT[bot.facing];
      return { ok: true };
    case 'turn_right':
      bot.facing = RIGHT[bot.facing];
      return { ok: true };
    case 'wait':
      return { ok: true };
    case 'forward': {
      if (!isWalkable(w, next) || surfaceHeight(w, next) !== surfaceHeight(w, here)) {
        return { ok: false, error: msg('ERR: blocked ahead') };
      }
      leave(w, here);
      bot.x = next.x;
      bot.y = next.y;
      slide(w);
      spin(w);
      light(w);
      return { ok: true };
    }
    case 'jump': {
      if (!isWalkable(w, next)) return { ok: false, error: msg('ERR: blocked ahead') };
      const diff = surfaceHeight(w, next) - surfaceHeight(w, here);
      if (diff > 1) return { ok: false, error: msg('ERR: too high to jump') };
      // CR table: a jump needs a step exactly 1 up, or any drop down. Level ground is for forward.
      if (diff === 0) return { ok: false, error: msg('ERR: nothing to jump, use forward') };
      leave(w, here);
      bot.x = next.x;
      bot.y = next.y;
      slide(w);
      spin(w);
      light(w);
      return { ok: true };
    }
    case 'pick_up': {
      if (bot.carrying || !inBounds(w, next) || w.boxes[next.y][next.x] === 0) {
        return { ok: false, error: msg('ERR: nothing to pick up') };
      }
      w.boxes[next.y][next.x] -= 1;
      bot.carrying = true;
      return { ok: true };
    }
    case 'drop': {
      if (!bot.carrying || !isWalkable(w, next) || w.boxes[next.y][next.x] >= MAX_STACK) {
        return { ok: false, error: msg("ERR: can't drop here") };
      }
      w.boxes[next.y][next.x] += 1;
      bot.carrying = false;
      return { ok: true };
    }
    case 'bonk': {
      // CR-BONK: TAVI knocks the cutout ahead flat, and LoopBot can roll over it from then on
      const k = key(next.x, next.y);
      const t = w.tiles[next.y]?.[next.x];
      if (!t || t.type !== 'prop' || t.prop !== 'cutout' || w.bonked?.[k]) return { ok: false, error: msg('ERR: nothing to bonk') };
      w.bonked = { ...w.bonked, [k]: true };
      return { ok: true };
    }
    case 'stretch': {
      // CR-STRETCH: NOODLE stretches over the one-tile gap ahead, and LoopBot rolls across to the far side
      const t = inBounds(w, next) ? w.tiles[next.y][next.x] : null;
      const gap = !!t && (t.type === 'gap' || (t.type === 'thin' && w.cracked[key(next.x, next.y)]));
      if (!gap) return { ok: false, error: msg('ERR: no gap to stretch over') };
      const d = DELTA[bot.facing];
      const far = { x: next.x + d.x, y: next.y + d.y };
      if (!isWalkable(w, far) || surfaceHeight(w, far) !== surfaceHeight(w, here)) return { ok: false, error: msg('ERR: nowhere to land across the gap') };
      leave(w, here);
      bot.x = far.x;
      bot.y = far.y;
      slide(w);
      spin(w);
      light(w);
      return { ok: true };
    }
    case 'tally_up':
    case 'tally_down':
      return count(w, action);
    case 'radio':
    case 'listen':
      return radio(w, action);
    case 'activate': {
      const k = key(bot.x, bot.y);
      if (w.tiles[bot.y][bot.x].type !== 'switch') return { ok: false, error: msg('ERR: no switch here') };
      w.switches[k] = !w.switches[k];
      for (const link of w.links) {
        if (link.switch.x === bot.x && link.switch.y === bot.y) {
          for (const d of link.doors) {
            const dk = key(d.x, d.y);
            w.doors[dk] = !w.doors[dk];
          }
        }
      }
      return { ok: true };
    }
  }
}

/** Sensors for if / while (CR-5). They cost no steps. */
export function sense(w: World, cond: Condition): boolean {
  const next = ahead(w);
  let v: boolean;
  switch (cond.sensor) {
    case 'wall_ahead':
      v = !isWalkable(w, next);
      break;
    case 'box_ahead':
      v = inBounds(w, next) && w.boxes[next.y][next.x] > 0;
      break;
    case 'carrying':
      v = w.bot.carrying;
      break;
    case 'on_target':
      v = w.targets.some((t) => t.x === w.bot.x && t.y === w.bot.y);
      break;
    case 'on_switch':
      v = w.tiles[w.bot.y][w.bot.x].type === 'switch';
      break;
    case 'tile_is':
      v = cond.colour !== undefined && w.tiles[w.bot.y][w.bot.x].colour === cond.colour;
      break;
    case 'heat_ahead':
      // stepping onto it now would land as it blasts
      v = inBounds(w, next) && ventBlasting(w, next, w.clock + 1);
      break;
    case 'facing_north':
      v = w.bot.facing === 'north';
      break;
    case 'surprise_is': {
      // CR-SURPRISE: the surprise on the tile ahead, once it has gone off; else the last one that went off
      const i = w.surprises?.findIndex((s, j) => s.x === next.x && s.y === next.y && w.revealed?.[j]) ?? -1;
      const s = w.surprises?.[i >= 0 ? i : (w.lastSurprise ?? -1)];
      v = !!s && s.sides[s.side].name === cond.value;
      break;
    }
  }
  return cond.not ? !v : v;
}

/**
 * CR-10: a floor is cleared the moment every goal holds. In the solver's Wonky Keep world, every
 * outcome has to have cleared.
 */
export function goalsMet(w: World): boolean {
  if (w.alts) return [w, ...w.alts].every((x) => x.done || goalsMetOne(x));
  return goalsMetOne(w);
}

function goalsMetOne(w: World): boolean {
  return w.goals.every((g) => {
    switch (g) {
      case 'all_targets_filled':
        return w.targets.every((t) => w.boxes[t.y][t.x] >= t.count);
      case 'bot_on_exit':
        return parked(w, w.bot) && (!w.twin || parked(w, w.twin));
      case 'all_switches_on':
        return Object.values(w.switches).every(Boolean);
      case 'all_lit':
        return Object.values(w.lit).every(Boolean);
    }
  });
}

/** A compact, stable string for a world state (used by the solver). */
export function worldKey(w: World): string {
  if (w.alts) return [w, ...w.alts].map((x) => (x.done ? 'D' : worldKeyOne(x))).join('‖');
  return worldKeyOne(w);
}

function worldKeyOne(w: World): string {
  const extra = `${w.revealed ? `|s${w.revealed.map((r) => (r ? 1 : 0)).join('')}${w.lastSurprise}` : ''}${w.bonked ? `|k${Object.values(w.bonked).map((b) => (b ? 1 : 0)).join('')}` : ''}`;
  return worldKeyBase(w) + extra;
}

function worldKeyBase(w: World): string {
  const b = w.bot;
  const e = w.twin;
  return `${b.x},${b.y},${b.facing},${b.carrying ? 1 : 0}${b.radio ? `r${b.radio}` : ''}${e ? `;${e.x},${e.y},${e.facing},${e.carrying ? 1 : 0}${e.radio ? `r${e.radio}` : ''}` : ''}|${w.boxes.map((r) => r.join('')).join('/')}|${Object.values(w.switches)
    .map((s) => (s ? 1 : 0))
    .join('')}|${Object.values(w.doors)
    .map((s) => (s ? 1 : 0))
    .join('')}|${Object.values(w.cracked)
    .map((s) => (s ? 1 : 0))
    .join('')}|${Object.values(w.lit)
    .map((s) => (s ? 1 : 0))
    .join('')}${w.ventCycle ? `|${w.clock % w.ventCycle}` : ''}${w.tally ? `|t${w.tally}` : ''}`;
}
