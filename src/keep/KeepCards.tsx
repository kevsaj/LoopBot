// The Wonky Keep's own cards: picking a partner at the door, the cliffhanger choice after Floors
// 10, 20, 30 and 40, and the path line on the tower map with "New season" once Floor 50 is cleared.

import { useEffect, useRef } from 'react';
import { Portrait } from '../editor/Terminal';
import { fx } from '../audio/feedback';
import { msg, t } from '../i18n';
import type { Buddy } from '../sim/types';
import { CHOICES } from '../levels/keep';
import type { Choice, KeepPath } from '../levels/keep';

const ABOUT: Record<Buddy, { line: string; block: string }> = {
  TAVI: { line: msg('A kid knight in a saucepan helmet. Brave first, thinks second.'), block: msg('Brings bonk: knocks cardboard props flat.') },
  NOODLE: { line: msg('A stretchy axolotl who is calm about absolutely everything.'), block: msg('Brings stretch: reaches over a gap.') },
};

/** Moves focus into a card when it opens, so keyboards and screen readers land on it. */
function useFocusFirst() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>('button')?.focus();
  }, []);
  return ref;
}

/** At the door of the keep: who climbs with LoopBot this season. */
export function PartnerPick({ season, onPick, onBack }: { season: number; onPick(b: Buddy): void; onBack(): void }) {
  const ref = useFocusFirst();
  return (
    <div className="keep-card" role="dialog" aria-modal="true" aria-labelledby="keep-pick-title">
      <div className="keep-card-box" ref={ref}>
        <span className="screen-kicker">{t('Totally Doomed! · Season {n}', { n: season })}</span>
        <h2 id="keep-pick-title">{t('Pick a partner')}</h2>
        <p>{t('Your partner changes 15 of the 50 floors. You can climb again with the other one next season.')}</p>
        <div className="keep-picks">
          {(['TAVI', 'NOODLE'] as const).map((b) => (
            <button key={b} type="button" className="keep-pick" onClick={() => (fx.tap(), onPick(b))}>
              <Portrait who={b} />
              <strong>{b}</strong>
              <span>{t(ABOUT[b].line)}</span>
              <span>{t(ABOUT[b].block)}</span>
            </button>
          ))}
        </div>
        <button type="button" className="pill" style={{ marginTop: 14 }} onClick={() => (fx.tap(), onBack())}>
          {t('Not now')}
        </button>
      </div>
    </div>
  );
}

/** The cliffhanger after a band: two doors, each leading to a different next floor. */
export function ChoiceCard({ at, onChoose }: { at: number; onChoose(c: Choice): void }) {
  const ref = useFocusFirst();
  const c = CHOICES[at];
  return (
    <div className="keep-card" role="dialog" aria-modal="true" aria-labelledby="keep-choice-title">
      <div className="keep-card-box" ref={ref}>
        <span className="screen-kicker">{t('Cliffhanger!')}</span>
        <h2 id="keep-choice-title">{t(c.ask)}</h2>
        <p>{t('You choose. Each way is a different next floor.')}</p>
        <div className="keep-picks">
          {(['a', 'b'] as const).map((k) => (
            <button key={k} type="button" className="keep-pick" onClick={() => (fx.tap(), onChoose(k))}>
              <strong>{t(c[k])}</strong>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** On the tower map: who you're climbing with, and "New season" once the finale is cleared. */
export function KeepPathLine({ path, finished, onNewSeason }: { path: KeepPath; finished: boolean; onNewSeason(): void }) {
  const other = path.buddy === 'TAVI' ? 'NOODLE' : 'TAVI';
  return (
    <p className="keep-path">
      {t('Season {n} · climbing with {buddy}', { n: path.season, buddy: path.buddy })}
      {finished && (
        <button type="button" className="pill" onClick={() => (fx.tap(), onNewSeason())}>
          {t('New season with {buddy}', { buddy: other })}
        </button>
      )}
    </p>
  );
}
