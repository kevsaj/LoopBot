// The "new tower" card on the tower map, while the newest pack hasn't been looked at
// (store/packDrops.ts). It asks, once and only on phones that don't allow LoopBot's notifications
// yet, whether to send a heads-up when the next one arrives.

import { useEffect, useState } from 'react';
import { fx } from '../audio/feedback';
import { t } from '../i18n';
import { lightVars } from '../towerLight';
import { alertsAllowed, askForAlerts, dropAlertsAvailable } from './packDrops';
import type { DropState } from './packDrops';
import { setDropAlerts } from './towerDrops';
import './drops.css';

export function NewTowerCard({
  badge,
  name,
  sub,
  light,
  drops,
  onLook,
  onDismiss,
  onDrops,
}: {
  badge: string;
  name: string;
  sub: string;
  light: string;
  drops: DropState;
  onLook(): void;
  onDismiss(): void;
  onDrops(s: DropState): void;
}) {
  // The question only shows when the answer would change something: a phone that can't show the alert yet.
  const [askable, setAskable] = useState(false);
  const [note, setNote] = useState('');
  useEffect(() => {
    if (!dropAlertsAvailable() || drops.asked) return;
    let live = true;
    void alertsAllowed().then((ok) => live && setAskable(!ok));
    return () => {
      live = false;
    };
  }, [drops.asked]);

  const answer = async (yes: boolean) => {
    fx.tap();
    setAskable(false);
    const ok = yes ? await askForAlerts() : false;
    onDrops(setDropAlerts(yes ? ok : drops.alerts));
    setNote(yes ? (ok ? t("We'll tell you when the next tower arrives.") : t('Notifications are off for LoopBot. You can allow them in your phone settings.')) : '');
  };

  return (
    <section className="new-tower" style={lightVars(light)} aria-label={t('A new tower has arrived')}>
      <div className="nt-main">
        <span className="tp-badge" aria-hidden="true">
          {badge}
        </span>
        <span className="nt-text">
          <span className="nt-kicker">{t('New tower')}</span>
          <span className="nt-name">{name}</span>
          <span className="nt-sub">{sub}</span>
        </span>
        <button type="button" className="nt-close" aria-label={t('Hide')} onClick={() => (fx.tap(), onDismiss())}>
          ×
        </button>
      </div>
      <button type="button" className="pill nt-look" onClick={() => (fx.tap(), onLook())}>
        {t('Take a look')}
      </button>
      {askable && (
        <div className="nt-ask">
          <span>{t('Want a heads-up when the next tower arrives?')}</span>
          <span className="nt-ask-btns">
            <button type="button" className="pill small" onClick={() => void answer(true)}>
              {t('Yes, tell me')}
            </button>
            <button type="button" className="link-btn" onClick={() => void answer(false)}>
              {t('No thanks')}
            </button>
          </span>
        </div>
      )}
      {note && (
        <p className="nt-note" role="status">
          {note}
        </p>
      )}
    </section>
  );
}
