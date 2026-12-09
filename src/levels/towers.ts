import type { LevelFile } from '../sim/types';
import { LEVELS } from './index';
import { FROSTLINE } from './frostline';
import { HEATWAVE } from './heatwave';
import { TWIST } from './twist';
import { DOCKYARD } from './dockyard';
import { TWINSPIRES } from './twinspires';
import { FRACTAL } from './fractal';
import { PRECINCT } from './precinct';
import { KEEP } from './keep';
import { DEMO } from '../demo';
import { msg } from '../i18n';
import type { PackId } from '../store/packs';

export interface Tower {
  /** 1-based tower number, shown as "Tower 2". */
  n: number;
  name: string;
  city: string;
  levels: LevelFile[];
  /** Part of LoopBot Plus. */
  plus: boolean;
  /** Sold on its own as a city pack (store/packs.ts), not part of Plus. */
  pack?: PackId;
}

/**
 * Same switches as PLUS_PREVIEW and PLUS_VISIBLE in store/purchases.ts, read here so the level list
 * stays free of the store. Written out in full so Vite replaces them at build time: a release build
 * made without the "Plus store" box leaves the city pack floors out entirely.
 */
const PREVIEW = import.meta.env.DEV || import.meta.env.VITE_PLUS_PREVIEW === '1';
const STORE_ON = import.meta.env.VITE_PLUS === '1';

/**
 * Overflow, the endless climb (src/overflow), rides on the same switches as the city packs: it is
 * in dev and preview builds, and in store builds, where it is sold as `loopbot_overflow`.
 */
export const OVERFLOW_ON = !DEMO && (PREVIEW || STORE_ON);

/** Every tower in play order. The web demo only has the Lobby of Tower 1. */
export const TOWERS: Tower[] = [
  { n: 1, name: msg('Meridian Spire'), city: 'Meridian', levels: LEVELS, plus: false },
  ...(DEMO ? [] : [{ n: 2, name: msg('Northstar Needle'), city: 'Frostline', levels: FROSTLINE, plus: true }]),
  ...(DEMO || !(PREVIEW || STORE_ON) ? [] : [{ n: 3, name: msg('The Sandglass'), city: 'Heatwave', levels: HEATWAVE, plus: false, pack: 'heatwave' as const }]),
  ...(DEMO || !(PREVIEW || STORE_ON) ? [] : [{ n: 4, name: msg('The Helix'), city: 'Twist', levels: TWIST, plus: false, pack: 'twist' as const }]),
  ...(DEMO || !(PREVIEW || STORE_ON) ? [] : [{ n: 5, name: msg('The Wavehouse'), city: 'Dockyard', levels: DOCKYARD, plus: false, pack: 'dockyard' as const }]),
  ...(DEMO || !(PREVIEW || STORE_ON) ? [] : [{ n: 6, name: msg('The Skybridge'), city: 'Twin Spires', levels: TWINSPIRES, plus: false, pack: 'twinspires' as const }]),
  ...(DEMO || !(PREVIEW || STORE_ON) ? [] : [{ n: 7, name: msg('The Fernwork'), city: 'Fractal', levels: FRACTAL, plus: false, pack: 'fractal' as const }]),
  ...(DEMO || !(PREVIEW || STORE_ON) ? [] : [{ n: 8, name: msg('The Watchhouse'), city: 'Precinct 404', levels: PRECINCT, plus: false, pack: 'precinct404' as const }]),
  // The Wonky Keep: KEEP is the default path; App plays the player's own path (levels/keep.ts)
  ...(DEMO || !(PREVIEW || STORE_ON) ? [] : [{ n: 9, name: msg('The Wonky Keep'), city: 'Misadventure', levels: KEEP, plus: false, pack: 'misadventure' as const }]),
];

export function towerOf(n: number): Tower {
  return TOWERS.find((t) => t.n === n) ?? TOWERS[0];
}
