import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import WebDaily from './web/WebDaily';
import './web/web.css';
import { WEB_DAILY } from './demo';
import './styles.css';
import './colourful.css';
import { restoreSaves } from './storage/persist';
import { applyTextSize, readDeviceTextSize } from './textSize';
import { applyMotion } from './a11y/motion';
import { applyContrast } from './a11y/contrast';
import { applyColourful, settleColourfulDefault } from './colourful';
import { settleFirstLaunch } from './firstLaunch';
import { watchDialogs } from './a11y/dialogs';
import { applyDisplay, devPcPreview } from './display';

applyTextSize();
applyMotion();
applyContrast();
applyColourful();
applyDisplay(devPcPreview());
watchDialogs();

// On the phones, bring saves back from the native copy first if the WebView storage was wiped,
// and read the device's text size (it picks the Text size default).
void Promise.allSettled([restoreSaves(), readDeviceTextSize()]).finally(() => {
  applyTextSize();
  applyMotion();
  applyContrast();
  settleFirstLaunch(); // before anything else writes a save, so a new install still looks new
  settleColourfulDefault();
  applyColourful();
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      {WEB_DAILY ? <WebDaily /> : <App />}
    </StrictMode>,
  );
  hideSplash();
});

/** Fades the HTML splash (index.html) once the first screen has painted underneath it. */
function hideSplash() {
  const splash = document.getElementById('splash');
  if (!splash) return;
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      splash.classList.add('gone');
      window.setTimeout(() => splash.remove(), document.documentElement.classList.contains('reduce-motion') ? 0 : 400);
    }),
  );
}
