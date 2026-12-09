// Tower packs arrive one at a time (Kevin, Dec 9 2026): every city pack already ships in store
// builds, but each player sees them appear in turn, about every 2 weeks if they play often and
// every 2 months if they don't, with one local notification when a new one arrives. All on the
// device: no server and no live update (those wait until after launch).
//
// The rule:
// - The first pack (Heatwave) is there from the first launch, so there is always one to look at.
// - Each later pack arrives FAST_DAYS (14) days after the last one if the player is "frequent":
//   since the last pack they opened the game on at least FREQUENT_DAYS (4) different days within
//   some 14-day stretch (about twice a week). Otherwise it arrives SLOW_DAYS (60) days after it.
//   Once a player counts as frequent they stay so until the next pack, so an alert that promised a
//   tower always finds it there.
//   Days count by the player's own calendar. One pack per launch at most, so a player back after
//   half a year gets one new tower, not five.
// - Order is the store order (packs.ts): Heatwave, Twist, Dockyard, Twin Spires, Fractal,
//   Precinct 404, Misadventure, then Overflow.
// - A pack the player owns (bought, or through the Skyline Pass) is always shown and is skipped in
//   the line, so its turn goes to the next one. Preview builds (dev, the CI debug APK) show everything.
// - One notification at a time (id 1201), set for the morning-to-evening hour they usually play on
//   the day the next pack is due, moved on every launch like the come-back nudge. If it goes off
//   and they never come back, nothing else follows. Only when the phone already allows LoopBot's
//   notifications; the game asks once, on the "new tower" card, never on its own at launch.

import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { dateKey, dayNumber } from '../daily/calendar';
import { markSavesDirty } from '../storage/persist';
import { t } from '../i18n';
import type { PackId } from './packs';

const KEY = 'loopbot.drops';
export const DROP_ID = 1201;
/** Packs shown from the first launch. */
export const START_SHOWN = 1;
/** Different days played since the last pack that make a player "frequent". */
export const FREQUENT_DAYS = 4;
export const FAST_DAYS = 14;
export const SLOW_DAYS = 60;

export interface DropState {
  /** Packs that have arrived for this player, in the order they came. */
  shown: PackId[];
  /** Day number of the last arrival (or the first launch). Null before the first launch. */
  last: number | null;
  /** Day numbers the game was opened since the last arrival. */
  days: number[];
  /** The newest arrival, until the player has looked at it (the card and the "New" chip). */
  fresh: PackId | null;
  /** About when they play, kept to friendly hours: the alert's hour. */
  hour: number;
  /** The player's "New tower alerts" switch. */
  alerts: boolean;
  /** The one in-game question about alerts was answered. */
  asked: boolean;
}

export function freshDrops(): DropState {
  return { shown: [], last: null, days: [], fresh: null, hour: 18, alerts: true, asked: false };
}

export function loadDrops(): DropState {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<DropState> | null;
    if (!o || typeof o !== 'object') return freshDrops();
    const nums = (a: unknown) => (Array.isArray(a) ? a.filter((n): n is number => Number.isInteger(n)) : []);
    return {
      shown: Array.isArray(o.shown) ? (o.shown.filter((x) => typeof x === 'string') as PackId[]) : [],
      last: Number.isInteger(o.last) ? o.last! : null,
      days: nums(o.days),
      fresh: typeof o.fresh === 'string' ? (o.fresh as PackId) : null,
      hour: Number.isInteger(o.hour) ? Math.max(10, Math.min(20, o.hour!)) : 18,
      alerts: o.alerts !== false,
      asked: !!o.asked,
    };
  } catch {
    return freshDrops();
  }
}

export function saveDrops(s: DropState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
    markSavesDirty();
  } catch {
    /* storage blocked */
  }
}

/** Whether the player has played on FREQUENT_DAYS different days within some 14-day stretch since the last pack. */
export function isFrequent(s: DropState): boolean {
  const d = [...s.days].sort((a, b) => a - b);
  for (let i = 0; i + FREQUENT_DAYS - 1 < d.length; i++) if (d[i + FREQUENT_DAYS - 1] - d[i] < FAST_DAYS) return true;
  return false;
}

/** The next pack in line: the first one in the build that hasn't arrived and isn't owned. */
export function nextInLine(s: DropState, inBuild: readonly PackId[], owned: readonly PackId[]): PackId | null {
  return inBuild.find((id) => !s.shown.includes(id) && !owned.includes(id)) ?? null;
}

/** The day the next pack arrives, if the player keeps playing as they have been. */
export function dueDay(s: DropState): number | null {
  return s.last === null ? null : s.last + (isFrequent(s) ? FAST_DAYS : SLOW_DAYS);
}

/**
 * Runs on every launch (and coming back from the background). Pure, for tests: starts the clock on
 * the first launch, notes today as a day played, and lets the next pack arrive if it's due.
 * Returns the new state and the pack that just arrived, if one did.
 */
export function noteVisit(s: DropState, inBuild: readonly PackId[], owned: readonly PackId[], now: Date): { state: DropState; arrived: PackId | null } {
  const today = dayNumber(dateKey(now));
  const hour = Math.max(10, Math.min(20, now.getHours()));
  if (s.last === null) {
    const shown: PackId[] = [];
    for (const id of inBuild) {
      if (shown.length >= START_SHOWN) break;
      if (!owned.includes(id)) shown.push(id);
    }
    return { state: { ...s, shown, last: today, days: [today], hour }, arrived: null };
  }
  const days = s.days.includes(today) ? s.days : [...s.days, today].slice(-SLOW_DAYS);
  let state: DropState = { ...s, days, hour };
  const next = nextInLine(state, inBuild, owned);
  const due = dueDay(state);
  if (!next || due === null || today < due) return { state, arrived: null };
  state = { ...state, shown: [...state.shown, next], last: today, days: [today], fresh: next };
  return { state, arrived: next };
}

/** Whether a pack shows in the tower picker and Settings for this player. */
export function dropVisible(s: DropState, id: PackId, owned: readonly PackId[]): boolean {
  return owned.includes(id) || s.shown.includes(id);
}

/**
 * The one alert to schedule now, or null. Pure, for tests. It waits for the day the next pack is
 * due at the player's usual hour, assuming they keep playing as they have; every launch re-plans it,
 * so a player who starts playing more often gets it sooner. Never on the day of the come-back nudge.
 */
export function planDropAlert(s: DropState, inBuild: readonly PackId[], owned: readonly PackId[], now: Date, nudgeAt: number | null = null, names: (id: PackId) => { city: string; tower: string | null } = (id) => ({ city: id, tower: null })) {
  if (!s.alerts) return null;
  const next = nextInLine(s, inBuild, owned);
  const due = dueDay(s);
  if (!next || due === null) return null;
  const today = dayNumber(dateKey(now));
  // Always at least tomorrow: a pack due today arrives on this very launch, not in a notification.
  let day = Math.max(due, today + 1);
  const dateOf = (n: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + (n - today), s.hour, 0, 0, 0);
  if (nudgeAt !== null && dateKey(new Date(nudgeAt)) === dateKey(dateOf(day))) day += 1;
  const { city, tower } = names(next);
  return {
    id: DROP_ID,
    at: dateOf(day),
    pack: next,
    title: t('A new tower has arrived'),
    body: tower ? t('{tower} is open for visits in {city}. Come see the new floors.', { tower, city }) : t('Overflow, the endless climb, is now in the tower list.'),
  };
}

// --- On the phone ---

const native = () => Capacitor.isNativePlatform();

/** Cancels and re-plans the one alert. Safe to call often. */
export async function refreshDropAlert(plan: ReturnType<typeof planDropAlert>) {
  if (!native()) return;
  try {
    await LocalNotifications.cancel({ notifications: [{ id: DROP_ID }] });
    if (!plan) return;
    if ((await LocalNotifications.checkPermissions()).display !== 'granted') return;
    await LocalNotifications.schedule({
      notifications: [
        {
          id: plan.id,
          title: plan.title,
          body: plan.body,
          schedule: { at: plan.at, allowWhileIdle: true },
          isExactNotification: false,
          smallIcon: 'ic_stat_loopbot',
          iconColor: '#7cc4ff',
          extra: { open: 'map' },
        },
      ],
    });
  } catch {
    /* notifications unavailable: the game carries on */
  }
}

/** Whether the phone would show the alert: native and allowed. */
export async function alertsAllowed(): Promise<boolean> {
  if (!native()) return false;
  try {
    return (await LocalNotifications.checkPermissions()).display === 'granted';
  } catch {
    return false;
  }
}

/** Asks the phone for permission (after the player said yes in the game). Returns whether it's allowed. */
export async function askForAlerts(): Promise<boolean> {
  if (!native()) return false;
  try {
    return (await LocalNotifications.requestPermissions()).display === 'granted';
  } catch {
    return false;
  }
}

export const dropAlertsAvailable = native;

/** Calls back when the player taps the alert. Returns an unsubscribe. */
export function onDropTapped(cb: () => void): () => void {
  if (!native()) return () => {};
  let remove: (() => void) | null = null;
  let gone = false;
  void LocalNotifications.addListener('localNotificationActionPerformed', (e) => {
    if (e.notification.id === DROP_ID) cb();
  })
    .then((h) => {
      if (gone) void h.remove();
      else remove = () => void h.remove();
    })
    .catch(() => {});
  return () => {
    gone = true;
    remove?.();
  };
}
