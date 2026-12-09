// LV-1: a floor file matches the format, and its reference only uses allowed commands.

import type { LevelFile } from '../sim/types';
import { SENSORS } from '../sim/types';
import { MAX_DEPTH, MAX_TIMES, MIN_TIMES, countBlocks, loopHeight, parseReference } from '../sim/program';
import { BUDDIES, FUNCTION_NAMES, PARTNER_NAMES, SURPRISE_KINDS } from '../sim/types';
import { SURPRISE_SET_CHARS, outcomesOf } from '../sim/world';

const TILE_CHARS = new Set(['.', '#', '_', 's', 'd', 'e', 'r', 'g', 'b', 'y', 'i', 't', 'v', 'w', 'x', 'z', 'c', 'a', 'm', 'q', 'o', 'k']);
/** Heatwave vent tiles and the phase each one blasts on (CR-VENT). */
const VENT_PHASE: Record<string, number> = { v: 0, w: 1, x: 2, z: 3 };
const FACINGS = ['north', 'east', 'south', 'west'];
const GOALS = ['all_targets_filled', 'bot_on_exit', 'all_switches_on', 'all_lit'];

/** custom: a player-made floor (from the floor maker or a share code). It has no tower id, no reference and no hints. */
export function validateLevel(l: LevelFile, opts: { custom?: boolean } = {}): string[] {
  const errs: string[] = [];
  const e = (m: string) => errs.push(`${l.id ?? '?'}: ${m}`);
  // The Wonky Keep: a partner's floor ends -tavi or -noodle, a cliffhanger's version -a or -b
  if (!opts.custom && !/^t\d+-f\d{2}(-(tavi|noodle|a|b))?$/.test(l.id)) e('id should look like t1-f03');
  const { w, h } = l.size ?? { w: 0, h: 0 };
  if (w < 1 || h < 1 || w > 8 || h > 8) e('size must be 1 to 8 in each direction (GD-1)');
  if (l.tiles.length !== h) e(`tiles has ${l.tiles.length} rows, size.h is ${h}`);
  l.tiles.forEach((row, y) => {
    if (row.length !== w) e(`tiles row ${y} has ${row.length} columns, size.w is ${w}`);
    for (const ch of row) if (!TILE_CHARS.has(ch)) e(`unknown tile '${ch}' in row ${y}`);
  });
  if (l.heights) {
    if (l.heights.length !== h) e('heights must have the same shape as tiles');
    l.heights.forEach((row, y) => {
      if (row.length !== w || !/^[0-3]*$/.test(row)) e(`heights row ${y} must be ${w} digits 0 to 3`);
    });
  }
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h;
  const walkable = (x: number, y: number) => inside(x, y) && !'#_qok'.includes(l.tiles[y][x]);
  if (!FACINGS.includes(l.bot.facing)) e('bot.facing must be north, east, south or west');
  if (!walkable(l.bot.x, l.bot.y)) e('bot must start on a walkable tile');
  if (l.twin) {
    // Twin Spires (CR-TWIN): Echo needs its own tile and, to park, its own exit
    if (!FACINGS.includes(l.twin.facing)) e('twin.facing must be north, east, south or west');
    if (!walkable(l.twin.x, l.twin.y)) e('twin must start on a walkable tile');
    if (l.twin.x === l.bot.x && l.twin.y === l.bot.y) e('twin and bot must start on different tiles');
    if (l.goals.includes('bot_on_exit') && l.tiles.join('').split('e').length - 1 < 2) e('bot_on_exit with a twin needs two exit tiles');
    if (l.tiles.some((r) => /[vwxz]/.test(r))) e('vents run on one clock per bot, so a floor with a twin has none');
    if (l.tiles[l.bot.y]?.[l.bot.x] === 'e' || l.tiles[l.twin.y]?.[l.twin.x] === 'e') e('neither bot may start parked on an exit');
  }
  if (l.partner) {
    // Precinct 404 (CR-PARTNER): the partner needs its own tile, its own exit and its own program
    const p = l.partner;
    if (l.twin) e('a floor has a twin or a partner, not both');
    if (!FACINGS.includes(p.facing)) e('partner.facing must be north, east, south or west');
    if (p.who !== undefined && !PARTNER_NAMES.includes(p.who)) e(`partner.who must be one of ${PARTNER_NAMES.join(', ')}`);
    if (!walkable(p.x, p.y)) e('partner must start on a walkable tile');
    if (p.x === l.bot.x && p.y === l.bot.y) e('partner and bot must start on different tiles');
    if (l.goals.includes('bot_on_exit') && l.tiles.join('').split('e').length - 1 < 2) e('bot_on_exit with a partner needs two exit tiles');
    if (l.tiles.some((r) => /[vwxz]/.test(r))) e('a floor with a partner has no vents');
    if (l.tiles[l.bot.y]?.[l.bot.x] === 'e' || l.tiles[p.y]?.[p.x] === 'e') e('neither bot may start parked on an exit');
    if (!l.slots.F3) e("slots.F3 holds the partner's program and is required");
    if (l.commands.includes('F3')) e("F3 is the partner's program on a partner floor, not a command");
    if (l.recursion) e('a partner floor has no recursion');
  } else if (l.commands.includes('radio') || l.commands.includes('listen')) e('radio and wait for radio need a partner');
  checkSurprises(l, e);
  const cycle = l.ventCycle ?? 2;
  if (l.ventCycle !== undefined && (!Number.isInteger(cycle) || cycle < 2 || cycle > 4)) e('ventCycle must be 2, 3 or 4');
  l.tiles.forEach((row, y) => {
    for (const ch of row) if (ch in VENT_PHASE && VENT_PHASE[ch] >= cycle) e(`vent '${ch}' in row ${y} never blasts in a ${cycle}-step cycle`);
  });
  if (l.tiles[l.bot.y]?.[l.bot.x] === 'v') e('bot must not start on a vent that blasts at step 0');
  for (const b of l.boxes) {
    if (!walkable(b.x, b.y)) e(`box at ${b.x},${b.y} is not on a walkable tile`);
    if (b.count < 1 || b.count > 3) e(`box stack at ${b.x},${b.y} must be 1 to 3`);
  }
  for (const t of l.targets) if (!walkable(t.x, t.y)) e(`target at ${t.x},${t.y} is not on a walkable tile`);
  if (!l.goals.length) e('at least one goal is needed');
  for (const g of l.goals) if (!GOALS.includes(g)) e(`unknown goal ${g}`);
  if (l.goals.includes('all_targets_filled') && !l.targets.length) e('all_targets_filled needs targets');
  // (The Wonky Keep: a track switch may be what puts the exit down, CR-SURPRISE)
  const exitLater = !!l.surprises?.some((s) => s.sides.every((d) => d.set?.some((c) => c.t === 'e')));
  if (l.goals.includes('bot_on_exit') && !l.tiles.some((r) => r.includes('e')) && !exitLater) e('bot_on_exit needs an exit tile');
  if (l.goals.includes('all_lit') && !l.tiles.some((r) => r.includes('m'))) e('all_lit needs mosaic tiles');
  if (l.tiles.some((r) => r.includes('m')) && !l.goals.includes('all_lit')) e('mosaic tiles only mean something with the all_lit goal');
  if (!l.slots.main || l.slots.main < 1) e('slots.main is required');
  if (!opts.custom || l.reference) checkProgram(l, 'reference', l.reference, e);
  if (l.starter !== undefined) {
    checkProgram(l, 'starter', l.starter, e);
    try {
      const p = parseReference(l.starter);
      for (const r of ['main', ...FUNCTION_NAMES] as const) if (countBlocks(p[r]) > (l.slots[r] ?? 0)) e(`starter's ${r} does not fit its slots`);
    } catch {
      /* reported above */
    }
  }
  for (const link of l.links ?? []) {
    if (l.tiles[link.switch.y]?.[link.switch.x] !== 's') e(`link switch ${link.switch.x},${link.switch.y} is not a switch tile`);
    for (const d of link.doors) if (l.tiles[d.y]?.[d.x] !== 'd') e(`link door ${d.x},${d.y} is not a door tile`);
  }
  if (l.hints.length && l.hints.length !== 3) e('hints should be Nudge, Structure, Solution (3 entries)');
  if (l.par.commands < 1 || l.par.steps < 1) e('par values must be positive');
  return errs;
}

/** The Wonky Keep (CR-SURPRISE, CR-BONK, CR-STRETCH): surprises, outcomes and the partner blocks. */
function checkSurprises(l: LevelFile, e: (m: string) => void) {
  const { w, h } = l.size;
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h;
  const surprises = l.surprises ?? [];
  if (!surprises.length) {
    if (l.outcomes) e('outcomes need surprises');
    if (l.tiles.some((r) => /[qo]/.test(r))) e("tiles q and o belong to surprises; this floor has none");
    if (l.commands.includes('if' as never) && (l.sensors ?? []).includes('surprise_is')) e('surprise_is needs surprises');
  } else {
    if (l.twin || l.partner) e('a floor with surprises has no twin or partner');
    if (l.tiles.some((r) => /[vwxz]/.test(r))) e('a floor with surprises has no vents');
    const n = outcomesOf(l).length;
    if (n < 2 || n > 4) e(`a floor plays out 2 to 4 ways, not ${n}`);
    for (const o of l.outcomes ?? []) if (o.length !== surprises.length || o.some((s) => s !== 0 && s !== 1)) e('each outcome gives a side (0 or 1) for every surprise');
    if (new Set((l.outcomes ?? []).map((o) => o.join())).size !== (l.outcomes ?? []).length) e('outcomes must all differ');
    surprises.forEach((s, i) => {
      const at = `surprise ${i} (${s.kind})`;
      if (!SURPRISE_KINDS.includes(s.kind)) e(`${at}: unknown kind`);
      if (!inside(s.x, s.y)) e(`${at}: off the board`);
      if (s.sides?.length !== 2) e(`${at}: needs exactly two sides`);
      if (s.at !== undefined && (!Number.isInteger(s.at) || s.at < 1)) e(`${at}: at must be a step from 1`);
      if (s.sides?.[0]?.name === s.sides?.[1]?.name) e(`${at}: its two sides need different names`);
      for (const side of s.sides ?? [])
        for (const c of side.set ?? []) {
          if (!inside(c.x, c.y)) e(`${at}: sets a tile off the board`);
          if (!SURPRISE_SET_CHARS.has(c.t)) e(`${at}: can't set tile '${c.t}'`);
        }
    });
  }
  if (l.buddy !== undefined && !BUDDIES.includes(l.buddy)) e(`buddy must be one of ${BUDDIES.join(', ')}`);
  if (l.commands.includes('bonk') && l.buddy !== 'TAVI') e('bonk is TAVI\'s block, for TAVI floors only');
  if (l.commands.includes('stretch') && l.buddy !== 'NOODLE') e('stretch is NOODLE\'s block, for NOODLE floors only');
  if (l.tiles.some((r) => r.includes('k')) && !l.commands.includes('bonk')) e('a cutout (k) needs bonk on the floor');
}

/** A program in reference format only uses the floor's commands and sensors, and nests no deeper than the editor. */
function checkProgram(l: LevelFile, name: string, text: string, e: (m: string) => void) {
  const words = text.replace(/[{}]/g, ' ').trim().split(/\s+/);
  const sensors = new Set<string>(['wall_ahead', ...(l.sensors ?? [])]);
  for (const s of l.sensors ?? []) if (!(SENSORS as readonly string[]).includes(s)) e(`unknown sensor ${s}`);
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    if (word === 'repeat' && words[i + 1] === 'tally') {
      if (!l.commands.includes('repeat_tally')) e(`${name} uses 'repeat tally', which this floor does not allow`);
      i++;
      continue;
    }
    if (word === 'repeat') {
      const n = Number(words[i + 1]);
      // The editor's repeat block only goes this far, so a par that needs more can't be reached.
      if (n < MIN_TIMES || n > MAX_TIMES) e(`${name} repeats ${n} times; the block goes from ${MIN_TIMES} to ${MAX_TIMES}`);
    }
    const deep = word.match(/^(F[123])\((\d)\)$/);
    if (deep) {
      // Fractal (CR-RECUR): only recursion floors give calls a depth, and only main's calls
      if (!l.recursion) e(`${name} gives ${deep[1]} a depth, but this floor has no recursion`);
      if (!l.commands.includes(deep[1] as never)) e(`${name} uses '${deep[1]}', which this floor does not allow`);
      continue;
    }
    if (word === 'def') {
      // Precinct 404 (CR-PARTNER): "def DASH { ... }" is the partner's program
      const fn = words[++i];
      if ((PARTNER_NAMES as readonly string[]).includes(fn)) {
        if (!l.partner || (l.partner.who ?? 'DASH') !== fn) e(`${name} defines ${fn}, who is not this floor's partner`);
      } else if (!l.commands.includes(fn as never)) e(`${name} defines '${fn}', which this floor does not allow`);
      continue;
    }
    if (/^\d+$/.test(word) || word === 'not' || word === 'else') continue; // a count, or part of a condition
    if (word === 'if' || word === 'while') {
      if (!l.commands.includes(word)) e(`${name} uses '${word}', which this floor does not allow`);
      const sensor = words[i + 1] === 'not' ? words[(i += 2)] : words[(i += 1)];
      if (!sensors.has(sensor)) e(`${name} asks '${sensor}', which this floor's sensors do not include`);
      if (sensor === 'tile_is') i++; // the colour
      if (sensor === 'surprise_is') {
        const v = words[++i];
        if (!(l.surprises ?? []).some((s) => s.sides.some((d) => d.name === v))) e(`${name} asks surprise_is ${v}, which no surprise here can be`);
      }
      continue;
    }
    if (!l.commands.includes(word as never)) e(`${name} uses '${word}', which this floor does not allow`);
  }
  // The editor nests blocks at most MAX_DEPTH deep, so the reference must too.
  try {
    const p = parseReference(text);
    for (const r of ['main', ...FUNCTION_NAMES] as const) if (p[r].some((b) => loopHeight(b) > MAX_DEPTH)) e(`${name} nests deeper than ${MAX_DEPTH} in ${r}`);
  } catch (err) {
    e(String(err));
  }
}
