// The free web demo (itch.io): `npm run build:demo` builds with VITE_DEMO=1.
// The demo plays the Lobby only and ends with a "more floors coming" card.

export const DEMO = import.meta.env.VITE_DEMO === '1';
/** Floors the demo plays. */
export const DEMO_FLOORS = 10;

/**
 * The web daily (`npm run build:web`, VITE_WEB_DAILY=1 on top of the demo): one page that opens
 * straight onto the day's puzzle, for anyone with a link and no install. See src/web/.
 */
export const WEB_DAILY = import.meta.env.VITE_WEB_DAILY === '1';
