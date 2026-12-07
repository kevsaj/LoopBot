// Stronger contrast: brighter grey text, clearer borders and less see-through panels.
// It is on when the device asks for more contrast (iOS Increase Contrast, the browser or desktop
// setting), or when the player turns it on in Settings > Look & reading.
// The <html> element gets the class "more-contrast" whenever it is on, and the CSS keys off that.

const KEY = 'loopbot.moreContrast';

const query = () => (typeof window === 'undefined' ? null : (window.matchMedia?.('(prefers-contrast: more)') ?? null));

/** The device (or browser) asks for more contrast. */
export function deviceWantsContrast(): boolean {
  return !!query()?.matches;
}

/** The Settings switch. */
export function moreContrastPref(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export function moreContrast(): boolean {
  return moreContrastPref() || deviceWantsContrast();
}

export function setMoreContrast(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? '1' : '0');
  } catch {
    /* ignore */
  }
  applyContrast();
}

let watching = false;
/** Tags <html>. Called once at start, then on every change. */
export function applyContrast() {
  if (typeof document !== 'undefined') document.documentElement.classList.toggle('more-contrast', moreContrast());
  if (!watching) {
    watching = true;
    query()?.addEventListener?.('change', applyContrast);
  }
}
