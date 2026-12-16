// Which phone a feedback note or error report came from: system and version, phone model, the
// web view version and the screen size. Nothing that names or tracks the person: the phone's own
// name (on older iOS that can be "Kevin's iPhone") and any device id are never read.
//
// On the phone apps the details come from @capacitor/device; in a browser, from the user agent.
// Read once, then kept for the session.

import { Capacitor } from '@capacitor/core';
import { Device } from '@capacitor/device';

export interface DeviceSummary {
  /** For example "ios 17.2" or "android 13". */
  os: string;
  /** For example "iPhone14,5" or "samsung SM-G991B". */
  device: string;
  /** The web view (Chrome on Android, WebKit on iOS) version, the usual cause of phone-only bugs. */
  webview: string;
  /** CSS pixels and pixel ratio, for example "390x844@3". */
  screen: string;
}

const clip = (s: unknown, max = 40) => (typeof s === 'string' ? s.trim().slice(0, max) : '');

/** Builds the summary from the plugin's answer (only the fields that are safe to send). */
export function summarize(
  info: { operatingSystem?: string; osVersion?: string; model?: string; manufacturer?: string; webViewVersion?: string },
  screen: { width: number; height: number; dpr: number },
): DeviceSummary {
  const model = clip(info.model);
  const maker = clip(info.manufacturer);
  // Android models are often bare codes (SM-G991B), so the maker helps; Apple's are clear alone.
  const device = maker && !/^apple$/i.test(maker) && model && !model.toLowerCase().startsWith(maker.toLowerCase()) ? `${maker} ${model}` : model;
  return {
    os: [clip(info.operatingSystem), clip(info.osVersion)].filter(Boolean).join(' '),
    device: device.slice(0, 40),
    webview: clip(info.webViewVersion),
    screen: screen.width > 0 && screen.height > 0 ? `${Math.round(screen.width)}x${Math.round(screen.height)}@${Math.round(screen.dpr * 100) / 100}` : '',
  };
}

function screenNow() {
  try {
    return { width: window.screen.width, height: window.screen.height, dpr: window.devicePixelRatio || 1 };
  } catch {
    return { width: 0, height: 0, dpr: 1 };
  }
}

let cached: Promise<DeviceSummary> | undefined;

/** The summary for this phone. Never throws; fields it can't learn are empty. */
export function deviceSummary(): Promise<DeviceSummary> {
  cached ??= (async () => {
    try {
      const info = Capacitor.isNativePlatform() ? await Device.getInfo() : { operatingSystem: 'web' };
      return summarize(info, screenNow());
    } catch {
      return summarize({}, screenNow());
    }
  })();
  return cached;
}
