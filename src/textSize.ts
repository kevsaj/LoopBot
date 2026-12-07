// "Text size" (Settings > Look & reading): Normal, Larger or Largest. Bumps the reading text in the
// floor screen, the tower map, the results card, the story and the sheets. Saved on the device and
// kept in backup codes ("loopbot.bigText": "0", "1" = Larger, "2" = Largest).
// Until the player picks, it follows the device: a large Android Font size, or a large iOS Text Size
// (Dynamic Type). (The Android WebView would otherwise scale every font itself, buttons and palette
// too; see DisplayPlugin.java.)

import { Capacitor, registerPlugin } from '@capacitor/core';
import { applyDisplay } from './display';

const KEY = 'loopbot.bigText';

/** 0 = Normal, 1 = Larger (about 15 to 20 percent), 2 = Largest (about 35 to 50 percent). */
export type TextSize = 0 | 1 | 2;

/** Android's Font size at or above this counts as "large" (Samsung's steps run about 0.9 to 1.3, then 1.5 and up). */
export const LARGE_FONT_SCALE = 1.15;
/** ...and at or above this, "largest". */
export const LARGEST_FONT_SCALE = 1.4;

/** Device font scale to a text size step. */
export function sizeForScale(scale: number): TextSize {
  return scale >= LARGEST_FONT_SCALE ? 2 : scale >= LARGE_FONT_SCALE ? 1 : 0;
}

let deviceSize: TextSize = 0;

function stored(): TextSize | null {
  try {
    const v = localStorage.getItem(KEY);
    return v === '2' ? 2 : v === '1' ? 1 : v === '0' ? 0 : null;
  } catch {
    return null;
  }
}

export function textSize(): TextSize {
  return stored() ?? deviceSize;
}

/** Larger or Largest. */
export function bigTextOn(): boolean {
  return textSize() > 0;
}

export function applyTextSize(size: TextSize = textSize()) {
  if (typeof document === 'undefined') return;
  const c = document.documentElement.classList;
  c.toggle('big-text', size >= 1);
  c.toggle('huge-text', size >= 2);
}

export function setTextSize(size: TextSize) {
  try {
    localStorage.setItem(KEY, String(size));
  } catch {
    /* ignore */
  }
  applyTextSize(size);
}

/**
 * iOS: WKWebView sizes the "-apple-system-body" font from the device's Text Size (Dynamic Type),
 * 17px at the default setting. Measure it once to read the player's choice without a plugin.
 */
export function readIosTextScale(): number {
  if (typeof document === 'undefined' || !document.body) return 1;
  const probe = document.createElement('span');
  probe.style.cssText = 'position:absolute;visibility:hidden;font:-apple-system-body';
  document.body.appendChild(probe);
  const px = parseFloat(getComputedStyle(probe).fontSize);
  probe.remove();
  return Number.isFinite(px) && px > 0 ? px / 17 : 1;
}

interface DisplayPlugin {
  /** pc: Google Play Games on PC (app builds from Nov 19 2026 on). */
  getFontScale(): Promise<{ fontScale: number; pc?: boolean }>;
}

/** Ask the device for its text size (and, on Android, whether it's a PC) once at start-up, then apply. */
export async function readDeviceTextSize(): Promise<void> {
  const platform = Capacitor.getPlatform();
  if (platform === 'ios') {
    deviceSize = sizeForScale(readIosTextScale());
    applyTextSize();
    return;
  }
  if (platform !== 'android') return;
  try {
    const { fontScale, pc } = await registerPlugin<DisplayPlugin>('LoopBotDisplay').getFontScale();
    deviceSize = sizeForScale(fontScale);
    if (pc) applyDisplay(true);
  } catch {
    /* an older app build without the plugin: keep the default */
  }
  applyTextSize();
}
