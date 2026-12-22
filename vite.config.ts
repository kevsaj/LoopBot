import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';

const DEMO_FLOORS = 10;

/**
 * Shipped builds carry no answers: every floor's reference solution is removed (the game
 * never reads it; only the level checks do). In the demo, floors past the demo are also
 * reduced to their id so their designs stay out of the public bundle.
 */
function shippedLevels(demo: boolean): Plugin {
  return {
    name: 'loopbot-shipped-levels',
    apply: 'build', // dev server and tests keep the references
    enforce: 'pre',
    transform(code, id) {
      // Translated floor text follows the same rule: the demo only carries its own floors' words.
      const tr = /i18n\/[a-z]+\/t(\d)\.json$/.exec(id.split('?')[0]);
      if (tr) {
        if (!demo) return null;
        const floors = JSON.parse(code) as Record<string, unknown>;
        const kept = Object.fromEntries(Object.entries(floors).filter(([fid]) => tr[1] === '1' && Number(fid.slice(4)) <= DEMO_FLOORS));
        return { code: JSON.stringify(kept), map: null };
      }
      const m = /t1-f(\d+)\.json$/.exec(id.split('?')[0]);
      if (!m) return null;
      const level = JSON.parse(code);
      const kept = !demo || Number(m[1]) <= DEMO_FLOORS ? { ...level, reference: '' } : { id: level.id };
      return { code: JSON.stringify(kept), map: null };
    },
  };
}

/**
 * The web daily's page (mode 'web'): its own title, description and link-preview card, so a shared
 * link shows "LoopBot Daily" in chats. The preview picture sits beside the page (og.png), put there
 * with the built files on the site.
 */
const WEB_URL = 'https://www.kisstudios.net/loopbot/daily';
function webDailyPage(): Plugin {
  const title = 'LoopBot Daily: a robot puzzle a day';
  const description = 'A new coding puzzle every day. Guide LoopBot to the exit with as few blocks as you can, then share your result. Free in your browser, no sign-up.';
  const tags = [
    `<meta name="description" content="${description}" />`,
    `<link rel="canonical" href="${WEB_URL}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="KIS Studios" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta property="og:url" content="${WEB_URL}" />`,
    `<meta property="og:image" content="${WEB_URL}/og.png" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="apple-itunes-app" content="app-id=6832713890" />`,
  ].join('\n    ');
  return {
    name: 'loopbot-web-daily-page',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace('<title>LoopBot</title>', `<title>${title}</title>\n    ${tags}`);
    },
  };
}

export default defineConfig(({ mode }) => ({
  // The web daily (mode 'web') is the demo plus the daily, so it carries the same floors.
  plugins: [shippedLevels(mode === 'demo' || mode === 'web'), react(), ...(mode === 'web' ? [webDailyPage()] : [])],
  // Relative paths so the same build works on itch.io, a web server and inside Capacitor.
  // The web daily lives at kisstudios.net/loopbot/daily, which may be opened without a trailing slash.
  base: mode === 'web' ? '/loopbot/daily/' : './',
  build: {
    chunkSizeWarningLimit: 2000,
    // Older phones run an older WebView than you'd think: Android System WebView only updates
    // through the Play Store, and a 1.0.0 player hit a missing structuredClone (WebView < 98).
    // esbuild lowers newer syntax to these targets (Chrome 80 is early 2020; iOS 15.4 is the
    // oldest the app supports). It does not add missing functions, so src/compat.test.ts keeps
    // newer built-ins like structuredClone out of the game's own code.
    target: ['es2020', 'chrome80', 'edge80', 'firefox78', 'safari15'],
  },
}));
