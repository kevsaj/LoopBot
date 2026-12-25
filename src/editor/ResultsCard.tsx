// The floor-cleared card. Stars land one at a time; the celebration scales with them:
// 3 stars fire confetti and a fanfare, 2 stars get a small sparkle, 1 star stays calm.

import { Icon } from '../ui/Icon';
import { useEffect, useRef, useState } from 'react';
import { shareText, type ShareResult } from '../share';
import { track } from '../telemetry';
import { DEFAULT_HOUR, declineReminder, hourLabel, loadReminder, remindersAvailable, setReminder } from '../reminder';
import { fx } from '../audio/feedback';
import { burst, reducedMotion, stop } from '../fx/confetti';
import { DEMO, WEB_DAILY } from '../demo';
import { GetTheApp } from '../web/GetTheApp';
import { puzzleNumber, shortDate } from '../daily';
import { msg, t, tn } from '../i18n';
import { earlyGoal } from '../rewards/gift';
import { beatsPar } from '../progress';

interface Props {
  floorNumber: number;
  /** The floor's id, for the anonymous 'share' stat. */
  floorId?: string;
  /** Which tower the floor is in, for the end-of-tower message. */
  tower?: number;
  floorCount: number;
  earned: number;
  /** Best stars on this floor before this run (0 if never cleared). */
  prevBest: number;
  commands: number;
  steps: number;
  par: { commands: number; steps: number };
  outro?: string | null;
  onClose(): void;
  onRetry(): void;
  onNext(): void;
  onTower(): void;
  /** The daily challenge: shows the streak and a share button instead of "Next floor". */
  daily?: { date: string; boss?: boolean; onBoss?(): void; streak: number; froze?: boolean; share: string };
  /** A player-made floor: no tower or streak, just a note and Done. */
  custom?: { note: string | null; noPar?: boolean; title?: string };
  /** After the first Floor 1 clear on a phone: offer one reminder tomorrow (src/comeback.ts). */
  nudge?: { answer(yes: boolean): Promise<boolean> };
  /** An Overflow climb: the record and brick badges, and "Next floor" climbs on. */
  overflow?: { floor: number; record: boolean; brick: boolean; streak: number };
  /** Share a picture: the solved board and program on tower floors, a spoiler-free card on the daily. */
  onShareImage?(): Promise<ShareResult>;
  /** From Floor 5 on, until answered: a link to the three-tap player survey (src/survey). */
  onSurvey?(): void;
}

const STAR_MS = 420;
const HEADLINE = ['', msg('Floor cleared'), msg('Nice work!'), msg('Perfect run!')];

export function ResultsCard({ floorNumber, floorId = '', tower = 1, floorCount, earned, prevBest, commands, steps, par, outro, onClose, onRetry, onNext, onTower, daily, custom, overflow, nudge, onShareImage, onSurvey }: Props) {
  const calm = reducedMotion();
  const [shown, setShown] = useState(calm ? 3 : 0);
  const starsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (calm) {
      if (earned === 3) fx.cheer();
      return;
    }
    const timers: number[] = [];
    for (let i = 1; i <= 3; i++) {
      timers.push(
        window.setTimeout(() => {
          setShown(i);
          if (i <= earned) fx.star(i);
          else fx.starMiss();
          if (i === 3) celebrate();
        }, 250 + i * STAR_MS),
      );
    }
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      stop();
    };
  }, []);

  function celebrate() {
    const r = starsRef.current?.getBoundingClientRect();
    const sx = r ? (r.left + r.width / 2) / window.innerWidth : 0.5;
    const sy = r ? (r.top + r.height / 2) / window.innerHeight : 0.35;
    if (earned === 3) {
      fx.cheer();
      burst({ count: 70, x: sx, y: sy, power: 11, spread: 70 });
      // two cannons from the bottom corners, a beat later
      window.setTimeout(() => {
        burst({ count: 60, x: 0.02, y: 1, power: 19, spread: 18 });
        burst({ count: 60, x: 0.98, y: 1, power: 19, spread: 18 });
      }, 180);
    } else if (earned === 2) {
      burst({ count: 16, x: sx, y: sy, power: 5, spread: 80, sparkle: true });
    }
  }

  const best = earned > prevBest && prevBest > 0;
  // Under par: a tighter solution than the floor's own (player-made floors set par from the maker's run).
  const under = !custom && beatsPar(par, commands, steps);
  const fewer = par.commands - commands;
  const headline = under ? msg('Under par!') : HEADLINE[earned];
  const [shared, setShared] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const share = async () => {
    if (sharing) return;
    fx.tap();
    setSharing(true);
    // The web daily shares its text first: it carries the link, so a friend can play the same puzzle
    // (a picture would download as a file on a computer).
    let r: ShareResult = WEB_DAILY && daily ? await shareText(daily.share) : onShareImage ? await onShareImage() : 'failed';
    // The daily always has its text line to fall back on if the picture can't be made.
    if (daily && (r === 'failed' || !onShareImage)) r = await shareText(daily.share);
    setSharing(false);
    if (r === 'shared' || r === 'copied' || r === 'saved') track({ type: 'share', floor: floorId, result: daily ? (daily.boss ? 'boss' : 'daily') : custom ? 'custom' : 'floor' });
    if (r === 'copied') setShared(t('Copied! Paste it anywhere.'));
    else if (r === 'saved') setShared(t('Picture saved. Post it anywhere.'));
    else if (r === 'failed') setShared(t("Couldn't share from here."));
  };
  // After the first daily clear, offer the reminder once (phones only).
  const [askReminder, setAskReminder] = useState(() => !!daily && remindersAvailable() && !loadReminder().asked);
  const [reminderNote, setReminderNote] = useState<string | null>(null);
  const answerReminder = async (yes: boolean) => {
    fx.tap();
    setAskReminder(false);
    if (!yes) return declineReminder();
    const on = await setReminder(true);
    setReminderNote(on ? t('Reminder set for {time}. Change it in Settings.', { time: hourLabel(DEFAULT_HOUR) }) : t('Notifications are off for LoopBot. You can allow them in your phone settings.'));
  };
  // The come-back question: asked once, in the game first, so the phone's permission prompt only follows a yes.
  const [askNudge, setAskNudge] = useState(() => !!nudge);
  const [nudgeNote, setNudgeNote] = useState<string | null>(null);
  const answerNudge = async (yes: boolean) => {
    fx.tap();
    setAskNudge(false);
    const on = await nudge!.answer(yes);
    if (yes) setNudgeNote(on ? t("Deal. If you don't drop by tomorrow, I'll send one reminder. Just one.") : t('Notifications are off for LoopBot. You can allow them in your phone settings.'));
  };
  const title = custom ? (custom.title ?? t('Your floor')) : overflow ? t('Overflow · Floor {n}', { n: overflow.floor }) : daily ? (daily.boss ? t('Sunday boss · {date}', { date: shortDate(daily.date) }) : t('Daily #{n} · {date}', { n: puzzleNumber(daily.date), date: shortDate(daily.date) })) : t('Floor {n}', { n: floorNumber });
  // Tower 1's first floors point at the next thing to aim for: a gift, PATCH's call, loops.
  const goal = !daily && !custom && !overflow ? earlyGoal(tower, floorNumber, prevBest === 0, DEMO) : null;
  const tip =
    earned === 3
      ? null
      : commands > par.commands
        ? tn(par.commands, 'Solve it in {n} command or fewer for 2 stars.', 'Solve it in {n} commands or fewer for 2 stars.')
        : t('Same length, fewer steps ({n}) earns the 3rd star.', { n: par.steps });

  return (
    <div className="results-backdrop" onClick={onClose}>
      <div className={`results${overflow ? ' ovf-results' : ''}${shown >= 3 ? ` tier-${earned}` : ''}${shown >= 3 && under ? ' under-par' : ''}`} role="dialog" aria-label={t('{title} cleared, {n} of 3 stars', { title, n: earned })} onClick={(e) => e.stopPropagation()}>
        {earned === 3 && shown >= 3 && <div className="results-rays" aria-hidden="true" />}
        <p className="results-floor">{title}</p>
        <h2 className={shown >= 3 ? 'in' : ''}>{t(shown >= 3 ? headline : HEADLINE[1])}</h2>
        <div className="stars" ref={starsRef} aria-hidden="true">
          {[1, 2, 3].map((i) => (
            <span key={i} className={`star${i <= shown ? (i <= earned ? ' on land' : ' miss') : ''}`}>
              ★
            </span>
          ))}
        </div>
        <div className={`badges${shown >= 3 ? ' in' : ''}`}>
          {under && (
            <span className="badge under">
              💎 {fewer > 0 ? tn(fewer, '{n} command under par', '{n} commands under par') : tn(par.steps - steps, '{n} step under par', '{n} steps under par')}
            </span>
          )}
          {best && <span className="badge best">{t('New best!')}</span>}
          {prevBest === 0 && !custom && !overflow && <span className="badge first">{daily ? (daily.boss ? t('Boss beaten') : t('Cleared today')) : t('First clear')}</span>}
          {daily && daily.streak > 0 && (
            <span className="badge streak">
              🔥 {tn(daily.streak, '{n}-day streak', '{n}-day streak')}
            </span>
          )}
          {daily?.froze && <span className="badge freeze">🧊 {t('A streak freeze saved your streak')}</span>}
          {overflow?.record && <span className="badge best">🏆 {t('New record!')}</span>}
          {overflow?.brick && <span className="badge streak">🧱 {t('Brick won back')}</span>}
        </div>
        {overflow && (
          <p className="ovf-streak">
            <span className="ovf-pips" aria-hidden="true">
              {[0, 1, 2].map((i) => (
                <span key={i} className={`ovf-pip${i < overflow.streak ? ' on' : ''}`} />
              ))}
            </span>
            {overflow.brick ? t('Three perfect in a row!') : tn(3 - overflow.streak, '{n} more perfect clear wins a brick', '{n} more perfect clears win a brick')}
          </p>
        )}
        <div className="score" role="list">
          {(
            [
              [t('Commands'), commands, par.commands],
              [t('Steps'), steps, par.steps],
            ] as [string, number, number][]
          ).map(([label, n, parN]) => {
            const met = n <= parN && !custom?.noPar;
            const below = under && n < parN;
            return (
              <span key={label} role="listitem" className={`score-chip${met ? ' met' : ''}${below ? ' under' : ''}`}>
                <span className="score-label">{label}</span>
                <span className="score-n">{n}</span>
                {!custom?.noPar && <span className="score-par">{t('par {n}', { n: parN })}</span>}
                {met && <Icon name="check" size={16} className="score-tick" />}
                {!custom?.noPar && <span className="sr-only">{n <= parN ? t('par met') : t('over par')}</span>}
              </span>
            );
          })}
        </div>
        {tip && !custom?.note && <p className="tip">{tip}</p>}
        {under && fewer > 0 && <p className="tip under-note">{t('PATCH: "{n} commands? My best was {par}. Nice find!"', { n: commands, par: par.commands })}</p>}
        {outro && <p className="story">{outro}</p>}
        {goal && (
          <p className={`results-goal goal-${goal.icon}${shown >= 3 ? ' in' : ''}`}>
            <Icon name={goal.icon} size={20} />
            <span>{t(goal.text, goal.vars)}</span>
          </p>
        )}
        {!daily && shared && <p className="tip">{shared}</p>}
        {custom?.note && <p className="tip">{custom.note}</p>}
        {daily && <p className="tip">{shared ?? reminderNote ?? (daily.boss ? t('Same boss for everyone this Sunday. A new one arrives next week.') : t('Same puzzle for everyone today. A new one arrives at midnight.'))}</p>}
        {daily?.onBoss && (
          <button type="button" className="pill boss-cta" onClick={() => (fx.tap(), daily.onBoss!())}>
            👑 {t("Try today's Sunday boss")} ›
          </button>
        )}
        {nudgeNote && <p className="tip">{nudgeNote}</p>}
        {askNudge && shown >= 3 && (
          <div className="reminder-ask">
            <p>{t('Nice start! Want one reminder tomorrow, in case you forget to come back?')}</p>
            <div className="reminder-ask-actions">
              <button type="button" className="pill" onClick={() => void answerNudge(false)}>
                {t('No thanks')}
              </button>
              <button type="button" className="pill primary" onClick={() => void answerNudge(true)}>
                {t('Yes, just one')}
              </button>
            </div>
          </div>
        )}
        {askReminder && shown >= 3 && (
          <div className="reminder-ask">
            <p>{t("Want a reminder when tomorrow's puzzle is ready?")}</p>
            <div className="reminder-ask-actions">
              <button type="button" className="pill" onClick={() => void answerReminder(false)}>
                {t('No thanks')}
              </button>
              <button type="button" className="pill primary" onClick={() => void answerReminder(true)}>
                {t('Remind me at {time}', { time: hourLabel(DEFAULT_HOUR) })}
              </button>
            </div>
          </div>
        )}
        {!daily && !custom && !overflow && DEMO && floorNumber === floorCount && (
          <p className="demo-end">
            <strong>{t('You cleared the Lobby!')}</strong>{' '}
            {t("That's the end of the free demo. LoopBot's climb continues in the full game: loops in the Maintenance floors, functions in the Workshop, and all the way to the Rooftop.")}
          </p>
        )}
        {!daily && !custom && !overflow && !DEMO && floorNumber === floorCount && tower === 9 && (
          <p className="demo-end">
            <strong>{t('Tower 9 cleared!')}</strong>{' '}
            {t('Totally Doomed! is cancelled, the Wonky Keep is standing (mostly), and season two is waiting with the other partner. VANTA is heading for the oldest tower of all.')}
          </p>
        )}
        {!daily && !custom && !overflow && !DEMO && floorNumber === floorCount && tower === 8 && (
          <p className="demo-end">
            <strong>{t('Tower 8 cleared!')}</strong>{' '}
            {t('Heist Night is over, the case files are safe, and LoopBot and DASH won the Golden Badge together. VANTA is heading for a TV studio in a very wonky castle.')}
          </p>
        )}
        {!daily && !custom && !overflow && !DEMO && floorNumber === floorCount && tower === 7 && (
          <p className="demo-end">
            <strong>{t('Tower 7 cleared!')}</strong>{' '}
            {t('Every mosaic in the Fernwork is lit, from the smallest tile to the tallest spire. VANTA is heading for the precinct.')}
          </p>
        )}
        {!daily && !custom && !overflow && !DEMO && floorNumber === floorCount && tower === 6 && (
          <p className="demo-end">
            <strong>{t('Tower 6 cleared!')}</strong>{' '}
            {t('Both spires are dark and the skybridge is lit. Echo is coming along, and VANTA is heading for a tower made of smaller towers.')}
          </p>
        )}
        {!daily && !custom && !overflow && !DEMO && floorNumber === floorCount && tower === 5 && (
          <p className="demo-end">
            <strong>{t('Tower 5 cleared!')}</strong>{' '}
            {t("The cranes are counting crates again and the Wavehouse's roof is lit. VANTA's signal is splitting in two, and PATCH is tracking both halves.")}
          </p>
        )}
        {!daily && !custom && !overflow && !DEMO && floorNumber === floorCount && tower === 4 && (
          <p className="demo-end">
            <strong>{t('Tower 4 cleared!')}</strong>{' '}
            {t("The turntables are still and the Helix's mast points at the sky again. VANTA's signal is heading for the docks, and PATCH is right on it.")}
          </p>
        )}
        {!daily && !custom && !overflow && !DEMO && floorNumber === floorCount && tower === 3 && (
          <p className="demo-end">
            <strong>{t('Tower 3 cleared!')}</strong>{' '}
            {t("The sun mirrors point at the sky again and the Sandglass is cooling. VANTA's signal is twisting away east, and PATCH is tuning in.")}
          </p>
        )}
        {!daily && !custom && !overflow && !DEMO && floorNumber === floorCount && tower === 2 && (
          <p className="demo-end">
            <strong>{t('Tower 2 cleared!')}</strong>{' '}
            {t("The Northstar beacon is dark and Frostline is thawing out. VANTA's signal is fading south, and PATCH is already listening for it.")}
          </p>
        )}
        {!daily && !custom && !overflow && !DEMO && floorNumber === floorCount && tower === 1 && (
          <p className="demo-end">
            <strong>{t('Tower 1 cleared!')}</strong>{' '}
            {t("Meridian Spire is back online and VANTA's drones are grounded. LoopBot rides the elevator down to meet PATCH at last. More towers are on the way.")}
          </p>
        )}
        {WEB_DAILY && daily && shown >= 3 && <GetTheApp />}
        <div className="results-actions">
          {WEB_DAILY && daily ? (
            <button type="button" className={`pill primary results-main${shown >= 3 ? ' nudge' : ''}`} onClick={share} disabled={sharing} aria-busy={sharing}>
              <Icon name="share" size={20} /> {t('Share your result')}
            </button>
          ) : custom || daily ? (
            <button type="button" className={`pill primary results-main${shown >= 3 ? ' nudge' : ''}`} onClick={() => (fx.tap(), onTower())}>
              {t('Done')}
            </button>
          ) : floorNumber === floorCount && !overflow ? (
            <button type="button" className="pill primary results-main" onClick={() => (fx.tap(), onTower())}>
              {t('Tower')}
            </button>
          ) : (
            <button type="button" className={`pill primary results-main${shown >= 3 ? ' nudge' : ''}`} onClick={() => (fx.tap(), onNext())}>
              {t('Next floor')} <Icon name="next" size={20} />
            </button>
          )}
          <div className="results-more">
            <button type="button" className="pill" onClick={() => (fx.tap(), onRetry())}>
              <Icon name="reset" size={18} /> {t('Try again')}
            </button>
            {WEB_DAILY && daily ? (
              <button type="button" className="pill" onClick={() => (fx.tap(), onTower())}>
                {t('Done')}
              </button>
            ) : (
              !custom && (daily || onShareImage) && <ShareButton busy={sharing} onClick={share} />
            )}
          </div>
          {onSurvey && shown >= 3 && (
            <button type="button" className="link-btn survey-link" onClick={() => (fx.tap(), onSurvey())}>
              {t('Help shape LoopBot?')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function ShareButton({ busy, onClick }: { busy: boolean; onClick(): void }) {
  return (
    <button type="button" className="pill" onClick={onClick} disabled={busy} aria-busy={busy}>
      <Icon name="share" size={18} /> {t('Share')}
    </button>
  );
}
