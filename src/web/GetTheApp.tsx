// "Get the app" on the web daily: the App Store and the Android beta, the player's own first.

import { fx } from '../audio/feedback';
import { t } from '../i18n';
import { track } from '../telemetry';
import { ANDROID_BETA_URL, APP_STORE_URL, deviceOs } from './links';

export function GetTheApp({ compact = false }: { compact?: boolean }) {
  const os = deviceOs();
  const ios = (
    <a key="ios" className="pill web-store" href={APP_STORE_URL} target="_blank" rel="noopener" onClick={() => (fx.tap(), track({ type: 'web_store', result: 'ios' }))}>
      {t('Get it on the App Store')}
    </a>
  );
  const android = (
    <a key="android" className="pill web-store" href={ANDROID_BETA_URL} target="_blank" rel="noopener" onClick={() => (fx.tap(), track({ type: 'web_store', result: 'android' }))}>
      {t('Join the Android beta')}
    </a>
  );
  return (
    <div className={`web-get${compact ? ' compact' : ''}`}>
      {!compact && <p className="web-get-pitch">{t('Liked it? The app has 50 floors in the first tower, a new puzzle every day and no ads.')}</p>}
      <div className="web-get-links">{os === 'android' ? [android, ios] : [ios, android]}</div>
    </div>
  );
}
