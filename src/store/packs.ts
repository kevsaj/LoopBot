// City packs: one tower each, bought once, separate from LoopBot Plus (growth plan: city packs
// $2.99). Heatwave was the first, Twist the second, Dockyard the third, Twin Spires the fourth, Fractal the fifth, Precinct 404 the sixth, Misadventure the seventh ($3.99, a bigger pack: two partners and story choices). Overflow,
// the endless climb, is sold the same way (growth plan: $3.99) though it is a mode, not a tower. Each pack is a non-consumable store product that unlocks a
// RevenueCat entitlement of the same name, so a later Skyline Pass only needs attaching to every
// pack's entitlement in RevenueCat to unlock them all. (The Skyline Pass, store/skyline.ts, does
// it in code instead: its own `skyline` entitlement counts as owning every pack, future ones too.)
//
// Ownership is cached on the device (loopbot.packs) so packs work offline, and it is never in
// backup codes: the store is the only thing that can say a pack was bought.

import { skylineIn } from './skyline';

export type PackId = 'heatwave' | 'twist' | 'dockyard' | 'twinspires' | 'fractal' | 'precinct404' | 'misadventure' | 'overflow';

export interface CityPack {
  id: PackId;
  /** Store product id, the same in App Store Connect and Play Console. */
  product: string;
  /** RevenueCat entitlement the product unlocks. */
  entitlement: string;
  /** The tower number the pack unlocks; 0 for Overflow, which is a mode rather than a tower. */
  tower: number;
  city: string;
}

export const PACKS: CityPack[] = [
  { id: 'heatwave', product: 'loopbot_pack_heatwave', entitlement: 'heatwave', tower: 3, city: 'Heatwave' },
  { id: 'twist', product: 'loopbot_pack_twist', entitlement: 'twist', tower: 4, city: 'Twist' },
  { id: 'dockyard', product: 'loopbot_pack_dockyard', entitlement: 'dockyard', tower: 5, city: 'Dockyard' },
  { id: 'twinspires', product: 'loopbot_pack_twinspires', entitlement: 'twinspires', tower: 6, city: 'Twin Spires' },
  { id: 'fractal', product: 'loopbot_pack_fractal', entitlement: 'fractal', tower: 7, city: 'Fractal' },
  { id: 'precinct404', product: 'loopbot_pack_precinct404', entitlement: 'precinct404', tower: 8, city: 'Precinct 404' },
  { id: 'misadventure', product: 'loopbot_pack_misadventure', entitlement: 'misadventure', tower: 9, city: 'Misadventure' },
  { id: 'overflow', product: 'loopbot_overflow', entitlement: 'overflow', tower: 0, city: 'Overflow' },
];

export const PACK_PRODUCTS = PACKS.map((p) => p.product);

const KEY = 'loopbot.packs';

export function packById(id: PackId): CityPack | undefined {
  return PACKS.find((p) => p.id === id);
}

/** The packs this device has been told it owns. */
export function ownedPacks(): PackId[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(raw) ? PACKS.filter((p) => raw.includes(p.id)).map((p) => p.id) : [];
  } catch {
    return [];
  }
}

export function ownsPack(id: PackId): boolean {
  return ownedPacks().includes(id);
}

/** Saves what the store says is owned. Returns true when that changed anything. */
export function saveOwnedPacks(ids: PackId[]): boolean {
  const before = ownedPacks();
  const next = PACKS.filter((p) => ids.includes(p.id)).map((p) => p.id);
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  return before.join() !== next.join();
}

/** The packs a set of active RevenueCat entitlements unlocks. The Skyline Pass unlocks them all. */
export function packsFromEntitlements(active: Record<string, unknown>): PackId[] {
  return PACKS.filter((p) => skylineIn(active) || p.entitlement in active).map((p) => p.id);
}
