// Rooftop pro mode (ED-11): typed code in exactly the syntax the code view shows, turned back
// into the same blocks. Errors name the line, so the terminal can say what to fix.
//
//   def main():
//       repeat 3:
//           forward()
//       while not wall_ahead():
//           F1()
//   def F1():
//       tally += 1            (Dockyard: the tally is LoopBot's one number)
//       repeat tally:
//           forward()
//       if tile_is("r"):
//           turn_left()
//       else:
//           pass

import { ACTIONS, BY_TALLY, FUNCTION_NAMES, MAX_CALL_DEPTH, MIN_CALL_DEPTH, PARTNER_ROUTINE, SENSORS } from './types';
import type { Action, Block, Colour, Condition, FunctionName, LevelFile, Program, Routine, Sensor } from './types';
import { countBlocks, emptyProgram, loopHeight, MAX_DEPTH, MAX_TIMES, MIN_TIMES, newId } from './program';
import { t } from '../i18n';

export type ParseResult = { ok: true; program: Program } | { ok: false; line: number; error: string };

class CodeError extends Error {
  constructor(
    public line: number,
    message: string,
  ) {
    super(message);
  }
}

interface Line {
  no: number;
  indent: number;
  text: string;
}

const COLOURS: Record<string, Colour> = { r: 'r', g: 'g', b: 'b', y: 'y', red: 'r', green: 'g', blue: 'b', yellow: 'y' };

/** Reads typed code. With a level, it also checks the floor's commands, sensors and slots. */
export function parseCode(text: string, level?: LevelFile): ParseResult {
  try {
    return { ok: true, program: parse(text, level) };
  } catch (e) {
    if (e instanceof CodeError) return { ok: false, line: e.line, error: e.message };
    throw e;
  }
}

function parse(text: string, level?: LevelFile): Program {
  const lines: Line[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const noComment = raw.replace(/#.*$/, '');
    if (!noComment.trim()) return;
    const lead = noComment.match(/^\s*/)![0].replace(/\t/g, '    ');
    lines.push({ no: i + 1, indent: lead.length, text: noComment.trim() });
  });

  const allowed = new Set<string>(level ? level.commands : [...ACTIONS, 'repeat', 'repeat_tally', 'if', 'while', ...FUNCTION_NAMES]);
  const sensors = new Set<string>(level ? ['wall_ahead', ...(level.sensors ?? [])] : SENSORS);
  const slots = (r: Routine) => (level ? (level.slots[r] ?? 0) : Infinity);
  let i = 0;
  // Fractal (CR-RECUR): functions take a depth n; main gives it, F1(3), and functions pass F1(n - 1)
  const recursion = !!level?.recursion;
  let inMain = true;

  const condition = (src: string, no: number): Condition => {
    const m = src.match(/^(not\s+)?([a-z_]+)\s*(?:\(\s*(?:["']?([a-z]+)["']?)?\s*\))?$/);
    if (!m) throw new CodeError(no, t('can\'t read the condition "{code}"', { code: src }));
    const [, not, sensor, arg] = m;
    if (!(SENSORS as readonly string[]).includes(sensor)) throw new CodeError(no, t('"{name}" isn\'t a sensor', { name: sensor }));
    if (!sensors.has(sensor)) throw new CodeError(no, t('the {name} sensor isn\'t on this floor', { name: sensor }));
    const cond: Condition = { sensor: sensor as Sensor };
    if (sensor === 'tile_is') {
      const colour = arg ? COLOURS[arg] : undefined;
      if (!colour) throw new CodeError(no, t('tile_is needs a colour: tile_is("r")'));
      cond.colour = colour;
    } else if (sensor === 'surprise_is') {
      // The Wonky Keep: surprise_is("open") names one of the floor's surprise sides
      const names = new Set((level?.surprises ?? []).flatMap((s) => s.sides.map((d) => d.name)));
      if (!arg || (level && !names.has(arg))) throw new CodeError(no, t('surprise_is needs a way it went, like surprise_is("{name}")', { name: [...names][0] ?? 'open' }));
      cond.value = arg;
    } else if (arg) throw new CodeError(no, t('{name}() takes nothing in its brackets', { name: sensor }));
    if (not) cond.not = true;
    return cond;
  };

  const need = (cmd: string, no: number) => {
    if (!allowed.has(cmd)) throw new CodeError(no, t('{name} isn\'t unlocked on this floor', { name: cmd }));
  };

  /** The lines under a header: one level deeper than `indent`. */
  const body = (indent: number, header: Line): Block[] => {
    const next = lines[i];
    if (!next || next.indent <= indent) throw new CodeError(header.no, t('"{code}" needs an indented line under it (use pass for nothing)', { code: header.text }));
    return list(next.indent);
  };

  const list = (indent: number): Block[] => {
    const out: Block[] = [];
    while (i < lines.length && lines[i].indent >= indent) {
      const l = lines[i];
      if (l.indent > indent) throw new CodeError(l.no, t('unexpected indent'));
      if (/^def\b/.test(l.text)) {
        if (indent === 0) break;
        throw new CodeError(l.no, t('def goes at the left edge'));
      }
      i++;
      let m: RegExpMatchArray | null;
      if (l.text === 'pass') continue;
      if (recursion && !inMain && /^if\s+n\s*==\s*0\s*:\s*return$/.test(l.text)) continue; // the base case the code view shows
      if (recursion && !inMain && /^if\s+n\s*==\s*0\s*:$/.test(l.text) && lines[i]?.indent > l.indent && lines[i].text === 'return') {
        i++;
        continue;
      }
      if (/^return\b/.test(l.text) || /^if\s+n\b/.test(l.text)) {
        throw new CodeError(l.no, recursion ? t('the base case is always "if n == 0: return", at the top of a function') : t('can\'t read "{code}"', { code: l.text }));
      }
      if ((m = l.text.match(/^(F[123])\s*\(\s*(n\s*-\s*1|\d+)?\s*\)$/)) && recursion) {
        const name = m[1] as FunctionName;
        if (!allowed.has(name) || slots(name) === 0) throw new CodeError(l.no, t('{name} isn\'t unlocked on this floor', { name }));
        const arg = (m[2] ?? '').replace(/\s/g, '');
        if (inMain) {
          if (arg === 'n-1') throw new CodeError(l.no, t('main has no n: give the depth as a number, like {name}(3)', { name }));
          const depth = arg ? Number(arg) : MIN_CALL_DEPTH;
          if (depth < MIN_CALL_DEPTH || depth > MAX_CALL_DEPTH) throw new CodeError(l.no, t('depths go from {min} to {max}', { min: MIN_CALL_DEPTH, max: MAX_CALL_DEPTH }));
          out.push({ id: newId(), kind: 'call', fn: name, depth });
        } else {
          if (arg !== 'n-1') throw new CodeError(l.no, t('inside a function, a call goes one level down: {name}(n - 1)', { name }));
          out.push({ id: newId(), kind: 'call', fn: name });
        }
        continue;
      }
      if ((m = l.text.match(/^tally\s*([+-])=\s*1$/))) {
        const action: Action = m[1] === '+' ? 'tally_up' : 'tally_down';
        need(action, l.no);
        out.push({ id: newId(), kind: 'action', action });
      } else if (/^tally\b/.test(l.text)) {
        throw new CodeError(l.no, t('the tally only counts by one: tally += 1 or tally -= 1'));
      } else if (/^repeat\s*\(?\s*tally\s*\)?\s*:$/.test(l.text)) {
        need('repeat_tally', l.no);
        out.push({ id: newId(), kind: 'repeat', times: BY_TALLY, body: body(indent, l) });
      } else if ((m = l.text.match(/^repeat\s*\(?\s*(\d+)\s*\)?\s*:$/))) {
        need('repeat', l.no);
        const times = Number(m[1]);
        if (times < MIN_TIMES || times > MAX_TIMES) throw new CodeError(l.no, t('repeat counts go from {min} to {max}', { min: MIN_TIMES, max: MAX_TIMES }));
        out.push({ id: newId(), kind: 'repeat', times, body: body(indent, l) });
      } else if ((m = l.text.match(/^while\s+(.+):$/))) {
        need('while', l.no);
        const cond = condition(m[1].trim(), l.no);
        out.push({ id: newId(), kind: 'while', cond, body: body(indent, l) });
      } else if ((m = l.text.match(/^if\s+(.+):$/))) {
        need('if', l.no);
        const cond = condition(m[1].trim(), l.no);
        const then = body(indent, l);
        let other: Block[] = [];
        const e = lines[i];
        if (e && e.indent === indent && /^else\s*:$/.test(e.text)) {
          i++;
          other = body(indent, e);
        }
        out.push({ id: newId(), kind: 'if', cond, then, else: other });
      } else if (/^else\b/.test(l.text)) {
        throw new CodeError(l.no, t('else needs an if just above it'));
      } else if ((m = l.text.match(/^([A-Za-z_]\w*)\s*(\(\s*\))?$/))) {
        const name = m[1];
        if (name === 'wait_for_radio') {
          // Precinct 404 (CR-RADIO): the code view's name for the listen block
          need('listen', l.no);
          out.push({ id: newId(), kind: 'action', action: 'listen' });
        } else if ((ACTIONS as readonly string[]).includes(name) && !name.startsWith('tally_') && name !== 'listen') {
          need(name, l.no);
          out.push({ id: newId(), kind: 'action', action: name as Action });
        } else if ((FUNCTION_NAMES as readonly string[]).includes(name)) {
          if (!allowed.has(name) || slots(name as Routine) === 0) throw new CodeError(l.no, t('{name} isn\'t unlocked on this floor', { name }));
          out.push({ id: newId(), kind: 'call', fn: name as FunctionName });
        } else throw new CodeError(l.no, t('"{name}" isn\'t a command', { name }));
      } else {
        throw new CodeError(l.no, t('can\'t read "{code}"', { code: l.text }));
      }
    }
    return out;
  };

  const p = emptyProgram();
  const seen = new Set<Routine>();
  // Code with no def at the top is all main.
  if (lines.length && !/^def\b/.test(lines[0].text)) {
    p.main = list(lines[0].indent);
    seen.add('main');
  }
  while (i < lines.length) {
    const l = lines[i++];
    const m = l.text.match(/^def\s+(\w+)\s*\(\s*(n)?\s*\)\s*:$/);
    if (!m) throw new CodeError(l.no, t('can\'t read "{code}"', { code: l.text }));
    // Precinct 404 (CR-PARTNER): the partner's program is written under its own name, def dash():
    const partner = level?.partner ? (level.partner.who ?? 'DASH').toLowerCase() : null;
    if (partner && m[1] === PARTNER_ROUTINE) throw new CodeError(l.no, t('{name} is the partner\'s program here: def {partner}():', { name: m[1], partner }));
    const name = (partner && m[1] === partner ? PARTNER_ROUTINE : m[1]) as Routine;
    if (m[2] && (!recursion || name === 'main')) throw new CodeError(l.no, t('can\'t read "{code}"', { code: l.text }));
    if (name !== 'main' && !(FUNCTION_NAMES as readonly string[]).includes(name)) {
      throw new CodeError(l.no, partner ? t('routines are main, {partner}, F1 and F2, not {name}', { name, partner }) : t('routines are main, F1, F2 and F3, not {name}', { name }));
    }
    if (slots(name) === 0) throw new CodeError(l.no, t('{name} isn\'t unlocked on this floor', { name }));
    if (seen.has(name)) throw new CodeError(l.no, t('{name} is defined twice', { name }));
    seen.add(name);
    inMain = name === 'main';
    p[name] = body(0, l);
  }

  // The same limits the block editor keeps.
  for (const r of ['main', ...FUNCTION_NAMES] as Routine[]) {
    const n = countBlocks(p[r]);
    const shown = level?.partner && r === PARTNER_ROUTINE ? (level.partner.who ?? 'DASH').toLowerCase() : r;
    if (n > slots(r)) throw new CodeError(lineOf(lines, shown), t('{name} has {n} commands but only {slots} slots', { name: shown, n, slots: slots(r) }));
    if (p[r].some((b) => loopHeight(b) > MAX_DEPTH)) throw new CodeError(lineOf(lines, r), t('blocks nest at most {n} deep', { n: MAX_DEPTH }));
  }
  return p;
}

function lineOf(lines: Line[], r: string): number {
  return lines.find((l) => l.text.startsWith(`def ${r}`))?.no ?? lines[0]?.no ?? 1;
}
