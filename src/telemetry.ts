// Anonymous play statistics and in-game feedback, for the Google Play closed test.
//
// What is sent: which floor, how many runs and hints, crash or clear, stars, seconds on the floor,
// the app version and platform, and a random install id made on this device (no name, email,
// account, advertising id or device id). Feedback notes and error reports also carry the phone's
// system version, model, web view version and screen size (src/deviceInfo.ts), so a "phone
// trouble" report says which phone. Players can turn it off in Settings; turning it off
// also forgets the random id and drops anything not yet sent.
//
// Where it goes: a Google Apps Script web app that appends rows to Kevin's Google Sheet
// (scripts/telemetry/Code.gs). The URL comes from VITE_TELEMETRY_URL at build time; when it is
// missing (CI, the itch.io demo, a fresh clone) nothing is ever sent and feedback falls back to email.

import { Capacitor } from '@capacitor/core';
import { version } from '../package.json';
import { DEMO, WEB_DAILY } from './demo';
import { deviceSummary } from './deviceInfo';

const URL_ = (import.meta.env.VITE_TELEMETRY_URL as string | undefined)?.trim() || '';
/** True when this build has somewhere to send stats and feedback. */
export const TELEMETRY_AVAILABLE = (!DEMO || WEB_DAILY) && /^https:\/\//.test(URL_);
export const FEEDBACK_EMAIL = 'kisstudios98@gmail.com';

const ON_KEY = 'loopbot.stats';
const ID_KEY = 'loopbot.statsId';
const QUEUE_KEY = 'loopbot.statsQueue';
const MAX_QUEUE = 400;
const FLUSH_MS = 20_000;

export type StatEvent =
  | { type: 'session' }
  | { type: 'floor_start'; floor: string }
  | { type: 'run'; floor: string; result: 'cleared' | 'crashed' | 'ended'; commands: number; steps: number; run: number }
  | { type: 'hint'; floor: string; tier: number; free: boolean }
  /** A clear under par: the par may be too loose, so the floor is worth a look. */
  | { type: 'under_par'; floor: string; commands: number; steps: number }
  | { type: 'floor_clear'; floor: string; stars: number; runs: number; hints: number; seconds: number }
  | { type: 'floor_leave'; floor: string; cleared: boolean; runs: number; hints: number; seconds: number }
  /** The player shared something and the share went through (not cancelled). `result` says what. */
  | { type: 'share'; floor: string; result: ShareKind }
  /** A brand-new install's first launch skipped the title screen and opened on this floor (src/firstLaunch.ts). */
  | { type: 'first_launch_skip'; floor: string }
  /** The web daily was opened from a shared link (`floor` is the daily's id). */
  | { type: 'link_opened'; floor: string }
  /** The web daily's App Store or Android beta button was tapped. */
  | { type: 'web_store'; result: 'ios' | 'android' };
// Reserved for features that don't exist yet; Code.gs already accepts them, so turning one on
// later needs no redeploy: 'replay_saved' (replay GIF) and 'cozy_on' (cozy mode switched on).

/** What was shared: the daily or boss card, a tower floor's picture, or a player-made floor's code. */
export type ShareKind = 'daily' | 'boss' | 'floor' | 'custom' | 'maker';

type Row = StatEvent & { t: number };

function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* storage full or blocked: stats are best effort */
  }
}

/** Whether the player allows anonymous stats (on by default, a switch in Settings). */
export function statsOn() {
  return TELEMETRY_AVAILABLE && read(ON_KEY) !== '0';
}

export function setStatsOn(on: boolean) {
  write(ON_KEY, on ? '1' : '0');
  if (!on) {
    queue = [];
    write(QUEUE_KEY, null);
    write(ID_KEY, null); // a fresh, unlinked id if they turn it back on
  }
}

function installId() {
  let id = read(ID_KEY);
  if (!id) {
    id =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : Math.random().toString(36).slice(2) + Date.now().toString(36);
    write(ID_KEY, id);
  }
  return id;
}

function platform() {
  if (WEB_DAILY) return 'web-daily'; // its own column in the Funnel tab
  try {
    return Capacitor.getPlatform(); // 'android' | 'ios' | 'web'
  } catch {
    return 'web';
  }
}

let queue: Row[] = (() => {
  try {
    const q = JSON.parse(read(QUEUE_KEY) ?? '[]');
    return Array.isArray(q) ? (q as Row[]).slice(-MAX_QUEUE) : [];
  } catch {
    return [];
  }
})();
let timer: number | undefined;
let sending = false;

function persist() {
  write(QUEUE_KEY, queue.length ? JSON.stringify(queue) : null);
}

/** Queues one event; batches go out every 20 s and when the app goes to the background. */
export function track(e: StatEvent) {
  if (!statsOn()) return;
  queue.push({ ...e, t: Date.now() });
  if (queue.length > MAX_QUEUE) queue = queue.slice(-MAX_QUEUE);
  persist();
  if (timer === undefined) timer = window.setTimeout(() => void flush(), FLUSH_MS);
}

// Apps Script web apps answer with a redirect and no CORS headers, so requests go as
// no-cors text/plain: no preflight, an opaque reply. A network error throws, so a batch
// stays queued while offline and goes out on a later flush.
async function post(body: object) {
  await fetch(URL_, {
    method: 'POST',
    mode: 'no-cors',
    keepalive: true,
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(body),
  });
}

export async function flush() {
  window.clearTimeout(timer);
  timer = undefined;
  if (!statsOn() || sending || queue.length === 0) return;
  sending = true;
  const batch = queue.slice(0, 100);
  try {
    await post({ kind: 'events', id: installId(), version, platform: platform(), events: batch });
    queue = queue.slice(batch.length);
    persist();
  } catch {
    /* offline: try again later */
  } finally {
    sending = false;
  }
  if (queue.length && timer === undefined) timer = window.setTimeout(() => void flush(), FLUSH_MS);
}

/** Starts the session: one 'session' event, and a flush whenever the app is hidden. */
let started = false;
export function startTelemetry() {
  if (!TELEMETRY_AVAILABLE || started) return;
  started = true;
  track({ type: 'session' });
  startErrorReports();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flush();
  });
  void flush(); // anything left from last time
}

// --- error reports ---
// Uncaught script errors, so crashes on real phones show up in the sheet's "Errors" tab.
// Only while anonymous stats are on; the message and where it happened (file and line), nothing
// else. At most 5 different errors per session.

const MAX_ERRORS = 5;
const sentErrors = new Set<string>();

export function reportError(message: string, where: string) {
  if (!statsOn() || sentErrors.size >= MAX_ERRORS) return;
  const key = `${message}|${where}`;
  if (sentErrors.has(key)) return;
  sentErrors.add(key);
  void deviceSummary()
    .then((device) => post({ kind: 'error', id: installId(), version, platform: platform(), message: message.slice(0, 300), where: where.slice(0, 200), ...device }))
    .catch(() => {});
}

/** The first frame of a stack, with the long app URL trimmed to the file name. */
function firstFrame(stack: string | undefined) {
  const line = stack?.split('\n').find((l) => /\d+:\d+/.test(l)) ?? '';
  return line.trim().replace(/(https?|capacitor|file):\/\/[^\s)]*\//g, '');
}

function startErrorReports() {
  window.addEventListener('error', (e) => {
    if (!e.message) return; // a failed image or script load, not a code error
    reportError(e.message, e.error?.stack ? firstFrame(e.error.stack) : `${(e.filename ?? '').split('/').pop()}:${e.lineno}:${e.colno}`);
  });
  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason as { message?: string; stack?: string } | undefined;
    reportError(`Unhandled promise: ${r?.message ?? String(e.reason)}`, firstFrame(r?.stack));
  });
}

export interface FeedbackContext {
  floor?: string;
  floorTitle?: string;
}

/**
 * Sends a feedback message. Feedback is sent even with stats off: the player chose to send it.
 * The random install id goes along only while stats are on, so the note can be matched to that
 * player's floors in the Events tab; with stats off the note stays unlinked.
 */
export async function sendFeedback(message: string, mood: string, ctx: FeedbackContext): Promise<boolean> {
  if (!TELEMETRY_AVAILABLE) return false;
  try {
    const device = await deviceSummary();
    await post({
      kind: 'feedback',
      id: statsOn() ? installId() : '',
      ...device,
      version,
      platform: platform(),
      mood,
      floor: ctx.floor ?? '',
      floorTitle: ctx.floorTitle ?? '',
      message: message.slice(0, 2000),
    });
    return true;
  } catch {
    return false;
  }
}

/** A mailto link with the floor and version filled in, for builds without an endpoint. */
export function feedbackMailto(ctx: FeedbackContext) {
  const where = ctx.floor ? `Floor: ${ctx.floorTitle ?? ''} (${ctx.floor})\n` : '';
  const body = `\n\n---\n${where}Version: ${version} (${platform()})`;
  return `mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent('LoopBot feedback')}&body=${encodeURIComponent(body)}`;
}
