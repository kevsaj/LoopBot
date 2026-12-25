// Where the web daily sends players who want more: the store pages and the Android beta.

export const APP_STORE_URL = 'https://apps.apple.com/us/app/loopbot/id6832713890';
/** Google Play is still a closed test: the studio page has the tester sign-up. */
export const ANDROID_BETA_URL = 'https://www.kisstudios.net/loopbot#testers';
export const SITE_URL = 'https://www.kisstudios.net/loopbot';
export const PRIVACY_URL = 'https://www.kisstudios.net/loopbot/privacy';

export type Os = 'ios' | 'android' | 'other';

/** Which store to put first. iPads that ask for desktop pages say "Macintosh" but have touch. */
export function deviceOs(ua: string = navigator.userAgent, touch: number = navigator.maxTouchPoints ?? 0): Os {
  if (/android/i.test(ua)) return 'android';
  if (/iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && touch > 1)) return 'ios';
  return 'other';
}
