// LoopBot's looks: paint, eye colour and antenna tip, unlocked with tower stars and achievements.
// Pure cosmetics, no gameplay effect. The chosen look is drawn everywhere LoopBot appears:
// the board (BoardScene reads boardColors()), the title screen and the tower map marker
// (both read CSS variables set by applyLookCss()).

import type { Stats } from './achievements';
import { totalStars } from './achievements';
import { PLUS_VISIBLE, plusUnlocked } from '../store/purchases';
import { msg, t } from '../i18n';

/**
 * How a look part unlocks: tower stars, an achievement, clearing an early Tower 1 floor (the first
 * gift, see gift.ts), or LoopBot Plus.
 */
export type Unlock = { stars: number } | { achievement: string; label: string } | { floor: number } | { plus: true };

export interface Paint {
  id: string;
  name: string;
  /** Top face, the lit side and the shaded side. */
  top: string;
  left: string;
  right: string;
  unlock: Unlock | null;
}

export interface EyeColor {
  id: string;
  name: string;
  color: string;
  unlock: Unlock | null;
  /**
   * Plus eyes glow: the colour sways to `to` and back. 'pulse' breathes like a warning lamp,
   * 'shimmer' glints quickly like light on ice. Off with reduced motion.
   */
  glow?: { to: string; style: 'pulse' | 'shimmer' };
}

export type TipShape = 'ball' | 'gear' | 'star' | 'heart' | 'bolt' | 'crown' | 'ring' | 'snowflake' | 'gem';

export interface Tip {
  id: TipShape;
  name: string;
  unlock: Unlock | null;
}

export const PAINTS: Paint[] = [
  { id: 'classic', name: msg('Classic'), top: '#f7f3ea', left: '#d9d2c4', right: '#bdb5a6', unlock: null },
  // PATCH's gift for clearing Floor 3: a soft free pastel, nowhere near the deep Plus paints
  { id: 'lilac', name: msg('Lilac'), top: '#ebe2ff', left: '#cbbdf0', right: '#ad9fd6', unlock: { floor: 3 } },
  { id: 'sky', name: msg('Sky'), top: '#cfe6ff', left: '#a3c6ec', right: '#82a7d1', unlock: { stars: 15 } },
  { id: 'mint', name: msg('Mint'), top: '#d3f5e6', left: '#a6dcc4', right: '#86bfa6', unlock: { stars: 30 } },
  { id: 'sunset', name: msg('Sunset'), top: '#ffd9b3', left: '#f0b07a', right: '#d0905c', unlock: { stars: 50 } },
  { id: 'rose', name: msg('Rose'), top: '#ffd6e2', left: '#eba9be', right: '#cc8ba0', unlock: { stars: 75 } },
  { id: 'graphite', name: msg('Graphite'), top: '#7d7a8c', left: '#5c5a6b', right: '#474555', unlock: { stars: 100 } },
  { id: 'gold', name: msg('Gold'), top: '#ffe28a', left: '#e5ba4f', right: '#c49a37', unlock: { achievement: 'perfectionist', label: msg('Perfectionist') } },
  // LoopBot Plus looks, from Frostline. Deep, saturated or multi-tone, so none of them reads as
  // a shade of a free pastel (ids stay put: saved looks keep working).
  { id: 'frost', name: msg('Frost'), top: '#7fe6f2', left: '#35b4d8', right: '#2877bd', unlock: { plus: true } },
  { id: 'aurora', name: msg('Aurora'), top: '#6ff2b8', left: '#4d9ff0', right: '#8f58e0', unlock: { plus: true } },
  { id: 'northstar', name: msg('Northstar'), top: '#2f418a', left: '#223068', right: '#18224c', unlock: { plus: true } },
  { id: 'ember', name: msg('Ember'), top: '#ff6650', left: '#d8343a', right: '#9e2232', unlock: { plus: true } },
];

export const EYES: EyeColor[] = [
  { id: 'teal', name: msg('Teal'), color: '#7ff2e0', unlock: null },
  { id: 'amber', name: msg('Amber'), color: '#ffc861', unlock: { stars: 20 } },
  { id: 'pink', name: msg('Pink'), color: '#ff8fc7', unlock: { stars: 40 } },
  { id: 'lime', name: msg('Lime'), color: '#b8f56a', unlock: { stars: 60 } },
  { id: 'violet', name: msg('Violet'), color: '#b9a2ff', unlock: { stars: 90 } },
  { id: 'white', name: msg('Snow'), color: '#f2fbff', unlock: { stars: 120 } },
  // LoopBot Plus eyes: hues no free eye has (true blue, signal red), and they glow
  { id: 'ice', name: msg('Glacier'), color: '#3f7bff', unlock: { plus: true }, glow: { to: '#a8ecff', style: 'shimmer' } },
  { id: 'beacon', name: msg('Beacon'), color: '#ff2e4a', unlock: { plus: true }, glow: { to: '#ff6f6f', style: 'pulse' } },
];

export const TIPS: Tip[] = [
  { id: 'ball', name: msg('Ball'), unlock: null },
  { id: 'gear', name: msg('Gear'), unlock: { floor: 3 } },
  { id: 'star', name: msg('Star'), unlock: { achievement: 'perfect-10', label: msg('Perfect ten') } },
  { id: 'heart', name: msg('Heart'), unlock: { achievement: 'streak-7', label: msg('On a roll') } },
  { id: 'bolt', name: msg('Bolt'), unlock: { achievement: 'decision-maker', label: msg('Decision maker') } },
  { id: 'ring', name: msg('Ring'), unlock: { achievement: 'no-hints', label: msg('Figured it out') } },
  { id: 'crown', name: msg('Crown'), unlock: { achievement: 'spire', label: msg('Spire cleared') } },
  { id: 'snowflake', name: msg('Snowflake'), unlock: { plus: true } },
  { id: 'gem', name: msg('Gem'), unlock: { plus: true } },
];

/** Whether a part comes with LoopBot Plus. */
export const isPlusPart = (unlock: Unlock | null) => !!unlock && 'plus' in unlock;

/** Plus parts only show once Plus is on sale, or to players who already have it. */
export const plusPartsShown = () => PLUS_VISIBLE || plusUnlocked();

export interface Look {
  paint: string;
  eye: string;
  tip: TipShape;
}

export const DEFAULT_LOOK: Look = { paint: 'classic', eye: 'teal', tip: 'ball' };
const KEY = 'loopbot.look';

export function isUnlocked(unlock: Unlock | null, stats: Stats, earned: Set<string>): boolean {
  if (!unlock) return true;
  if ('plus' in unlock) return plusUnlocked();
  if ('floor' in unlock) return (stats.progress.stars[stats.floors[unlock.floor - 1] ?? ''] ?? 0) > 0;
  return 'stars' in unlock ? totalStars(stats) >= unlock.stars : earned.has(unlock.achievement);
}

export function unlockLabel(unlock: Unlock | null): string {
  if (!unlock) return t('Free');
  if ('plus' in unlock) return 'Plus';
  if ('floor' in unlock) return t('Floor {n}', { n: unlock.floor });
  return 'stars' in unlock ? `${unlock.stars} ★` : `🏆 ${t(unlock.label)}`;
}

/** Every look part the player has, as "paint:sky", "eye:amber", "tip:star". */
export function unlockedParts(stats: Stats, earned: Set<string>): Set<string> {
  const out = new Set<string>();
  PAINTS.forEach((p) => isUnlocked(p.unlock, stats, earned) && out.add(`paint:${p.id}`));
  EYES.forEach((e) => isUnlocked(e.unlock, stats, earned) && out.add(`eye:${e.id}`));
  TIPS.forEach((t) => isUnlocked(t.unlock, stats, earned) && out.add(`tip:${t.id}`));
  return out;
}

export function partName(key: string): string {
  const [kind, id] = key.split(':');
  const list = kind === 'paint' ? PAINTS : kind === 'eye' ? EYES : TIPS;
  const found = list.find((x) => x.id === id)?.name;
  const name = found ? t(found) : id;
  return kind === 'paint' ? t('{name} paint', { name }) : kind === 'eye' ? t('{name} eye', { name }) : t('{name} antenna', { name });
}

export function loadLook(): Look {
  try {
    const l = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Look> | null;
    // A Plus part is worn only while Plus is owned: a backup code made by hand, or a refund,
    // puts LoopBot back in its default part instead.
    const wearable = (x: { id: string; unlock: Unlock | null }, id: unknown) => x.id === id && (!isPlusPart(x.unlock) || plusUnlocked());
    return {
      paint: PAINTS.some((p) => wearable(p, l?.paint)) ? l!.paint! : DEFAULT_LOOK.paint,
      eye: EYES.some((e) => wearable(e, l?.eye)) ? l!.eye! : DEFAULT_LOOK.eye,
      tip: TIPS.some((t) => wearable(t, l?.tip)) ? l!.tip! : DEFAULT_LOOK.tip,
    };
  } catch {
    return DEFAULT_LOOK;
  }
}

export function saveLook(l: Look) {
  try {
    localStorage.setItem(KEY, JSON.stringify(l));
  } catch {
    /* ignore */
  }
}

const paintOf = (l: Look) => PAINTS.find((p) => p.id === l.paint) ?? PAINTS[0];
export const eyeOf = (l: Look) => EYES.find((e) => e.id === l.eye) ?? EYES[0];
const hex = (c: string) => parseInt(c.slice(1), 16);

/** Colours for the Phaser board, as numbers. */
export function boardColors(l: Look = loadLook()) {
  const p = paintOf(l);
  const e = eyeOf(l);
  return {
    bot: hex(p.top),
    botL: hex(p.left),
    botR: hex(p.right),
    eye: hex(e.color),
    tip: l.tip,
    glow: e.glow ? { to: hex(e.glow.to), style: e.glow.style } : null,
  };
}

/** One step of a glow: the eye colour `t` (0..1) of the way from `a` to `b`, as numbers. */
export function mixColor(a: number, b: number, t: number): number {
  const ch = (shift: number) => Math.round(((a >> shift) & 255) + (((b >> shift) & 255) - ((a >> shift) & 255)) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

let glowReady: boolean | null = null;
function canGlow(): boolean {
  if (glowReady !== null) return glowReady;
  try {
    CSS.registerProperty({ name: '--bot-eye', syntax: '<color>', inherits: true, initialValue: '#7ff2e0' });
    glowReady = true;
  } catch (err) {
    // already registered counts as ready; no registerProperty at all does not
    glowReady = err instanceof DOMException && err.name === 'InvalidModificationError';
  }
  return glowReady;
}

/** Sets the CSS variables the SVG bots (title screen, tower map, locker) are drawn with. */
export function applyLookCss(l: Look = loadLook()) {
  if (typeof document === 'undefined') return;
  const p = paintOf(l);
  const s = document.documentElement.style;
  s.setProperty('--bot-top', p.top);
  s.setProperty('--bot-left', p.left);
  s.setProperty('--bot-right', p.right);
  const e = eyeOf(l);
  s.setProperty('--bot-eye', e.color);
  s.setProperty('--bot-eye-a', e.color);
  s.setProperty('--bot-eye-b', e.glow?.to ?? e.color);
  // styles.css animates --bot-eye between -a and -b for a glowing eye (all the SVG bots follow).
  // That needs a registered colour property; older WebViews keep the steady colour.
  if (e.glow && canGlow()) document.documentElement.dataset.eyeGlow = e.glow.style;
  else delete document.documentElement.dataset.eyeGlow;
}

/**
 * The antenna tip as polygon points around (cx, cy) with radius r, shared by the SVG bots and the
 * board. 'ball' is a circle and returns no points.
 */
export function tipPoints(shape: TipShape, cx: number, cy: number, r: number): [number, number][] {
  const pts: [number, number][] = [];
  if (shape === 'star') {
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const rr = i % 2 ? r * 0.45 : r * 1.15;
      pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
    }
  } else if (shape === 'heart') {
    for (let i = 0; i < 24; i++) {
      const t = (i / 24) * Math.PI * 2;
      const x = 16 * Math.sin(t) ** 3;
      const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
      pts.push([cx + (x / 16) * r * 1.1, cy - (y / 16) * r * 1.1]);
    }
  } else if (shape === 'bolt') {
    const b: [number, number][] = [[0.15, -1.2], [-0.6, 0.15], [-0.05, 0.15], [-0.2, 1.2], [0.6, -0.2], [0.05, -0.2]];
    b.forEach(([x, y]) => pts.push([cx + x * r, cy + y * r]));
  } else if (shape === 'crown') {
    const c: [number, number][] = [[-1, 0.7], [-1.1, -0.6], [-0.5, 0], [0, -0.9], [0.5, 0], [1.1, -0.6], [1, 0.7]];
    c.forEach(([x, y]) => pts.push([cx + x * r, cy + y * r]));
  } else if (shape === 'gear') {
    // a cog: eight square teeth round a wheel
    for (let i = 0; i < 32; i++) {
      const a = -Math.PI / 2 + ((i - 0.5) * Math.PI) / 16;
      const rr = Math.floor(i / 2) % 2 ? r * 0.78 : r * 1.15;
      pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
    }
  } else if (shape === 'snowflake') {
    // six thin arms
    for (let i = 0; i < 12; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 6;
      const rr = i % 2 ? r * 0.32 : r * 1.25;
      pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
    }
  } else if (shape === 'gem') {
    const d: [number, number][] = [[0, -1.2], [0.85, -0.35], [0.55, 0.9], [-0.55, 0.9], [-0.85, -0.35]];
    d.forEach(([x, y]) => pts.push([cx + x * r, cy + y * r]));
  } else if (shape === 'ring') {
    // a ring is drawn as a thick outline, so return the circle's points
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
  }
  return pts;
}
