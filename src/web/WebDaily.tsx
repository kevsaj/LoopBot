// The web daily: kisstudios.net/loopbot/daily. One page, no install. It opens on the day's puzzle
// (or the one a shared link names, `?p=21`), and after the clear it offers a Wordle-style result to
// share and the way to the app. Built by `npm run build:web` (the demo build plus VITE_WEB_DAILY).
//
// New players get an easier "starter" puzzle on days harder than Easy (src/daily starterDue): for
// many people this is their first LoopBot puzzle ever, with loops from the first move.

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { LevelFile } from '../sim/types';
import type { Progress } from '../progress';
import { loadProgress, saveProgress } from '../progress';
import {
  DIFFICULTY_LABEL,
  currentStreak,
  dailyLevel,
  dateKey,
  difficultyOn,
  loadDaily,
  puzzleFromUrl,
  puzzleNumber,
  recordArchiveClear,
  recordDailyClear,
  saveDaily,
  shortDate,
  starterDue,
  starterLevel,
  yesterday,
} from '../daily';
import type { DailyState } from '../daily';
import { FloorScreen } from '../editor/FloorScreen';
import { localFloor } from '../levels/localFloor';
import { BigBot } from '../TitleScreen';
import { fx } from '../audio/feedback';
import { setMusicTheme } from '../audio/music';
import { lang, t, tn, useLang } from '../i18n';
import { startTelemetry, track } from '../telemetry';
import { GetTheApp } from './GetTheApp';
import { PRIVACY_URL, SITE_URL } from './links';

const SEEN_KEY = 'loopbot.web.seen';

function seenBefore(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return false;
  }
}
function markSeen() {
  try {
    localStorage.setItem(SEEN_KEY, '1');
  } catch {
    /* ignore */
  }
}

/** "5 h 12 min" until the player's midnight, when the next puzzle arrives. */
function untilMidnight(now = new Date()): string {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const mins = Math.max(1, Math.ceil((next.getTime() - now.getTime()) / 60000));
  const h = Math.floor(mins / 60);
  return h ? t('{h} h {m} min', { h, m: mins % 60 }) : t('{m} min', { m: mins });
}

export default function WebDaily() {
  const language = useLang();
  const today = dateKey();
  // The date is read once: a link names one puzzle, and the page keeps it until reloaded.
  const [{ date, linked }] = useState(() => puzzleFromUrl(location.search, location.hash, today));
  const isToday = date === today;
  const n = puzzleNumber(date);
  const [progress, setProgressState] = useState<Progress>(loadProgress);
  const setProgress = useCallback((update: (p: Progress) => Progress) => {
    setProgressState((p) => {
      const next = update(p);
      saveProgress(next);
      return next;
    });
  }, []);
  const [daily, setDaily] = useState<DailyState>(loadDaily);
  // A new player plays the starter first, unless they asked for the day's own puzzle.
  const [wantReal, setWantReal] = useState(false);
  const starter = isToday && !wantReal && starterDue(daily, date);
  const [level, setLevel] = useState<LevelFile | null>(null);
  const solved = (daily.best[date] ?? 0) > 0;
  // A link or a returning player goes straight to the puzzle; the first visit and a solved day show the home card.
  const [screen, setScreen] = useState<'home' | 'floor'>(() => ((linked || seenBefore()) && !solved ? 'floor' : 'home'));

  useEffect(() => {
    startTelemetry();
    if (linked) track({ type: 'link_opened', floor: `daily-${date}` });
    // The address keeps the puzzle number, so a copied address opens the same puzzle.
    try {
      history.replaceState(null, '', `${location.pathname}?p=${n}`);
    } catch {
      /* ignore */
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let live = true;
    void (starter ? starterLevel(date) : dailyLevel(date)).then((l) => live && setLevel(l));
    return () => {
      live = false;
    };
  }, [date, starter]);

  useEffect(() => {
    setMusicTheme(screen === 'floor' ? 'daily' : 'title');
    document.documentElement.lang = lang();
  }, [screen, language]);

  const onClear = useCallback(
    (stars: number) => {
      setDaily((before) => {
        const next = isToday ? recordDailyClear(before, date, stars) : recordArchiveClear(before, date, stars);
        saveDaily(next);
        return next;
      });
    },
    [date, isToday],
  );

  const play = (real = false) => {
    fx.voice('ready');
    markSeen();
    if (real) setWantReal(true);
    setScreen('floor');
  };

  const floor = useMemo(() => level && localFloor(level), [level, language]); // eslint-disable-line react-hooks/exhaustive-deps

  if (screen === 'floor' && floor) {
    return (
      <>
        <FloorScreen
          key={floor.id}
          level={floor}
          floorNumber={0}
          floorCount={0}
          progress={progress}
          setProgress={setProgress}
          onGo={() => setScreen('home')}
          onTower={() => setScreen('home')}
          daily={{
            date,
            starter,
            best: daily.best[date] ?? 0,
            streak: currentStreak(daily, date),
            froze: daily.last === date && (daily.frozen ?? []).includes(yesterday(date)),
            onClear,
          }}
        />
      </>
    );
  }

  const streak = currentStreak(daily, today);
  const diff = starter ? t('Starter') : t(DIFFICULTY_LABEL[difficultyOn(date)]);
  return (
    <div role="main" className="title-screen settled web-home">
      <div className="title-sky" aria-hidden="true">
        <span className="title-sun" />
        <span className="title-skyline" />
      </div>
      <div className="title-hero web-hero">
        <BigBot poked={false} />
        <h1 className="title-name">
          Loop<span>Bot</span>
        </h1>
        <p className="title-sub">
          {t('Daily puzzle #{n}', { n })} · {shortDate(date)} · {diff}
        </p>
      </div>
      <div className="web-card">
        {solved ? (
          <>
            <p className="web-solved">
              <span className="web-stars" aria-label={t('{n} of 3 stars', { n: daily.best[date] })}>
                {'★'.repeat(daily.best[date])}
                {'☆'.repeat(3 - daily.best[date])}
              </span>
              {isToday ? t('Solved! A new puzzle arrives in {time}.', { time: untilMidnight() }) : t('Solved!')}
            </p>
            {streak > 1 && <p className="web-streak">🔥 {tn(streak, '{n}-day streak', '{n}-day streak')}</p>}
          </>
        ) : (
          <ol className="web-how">
            <li>{t('Drag blocks into the program to tell LoopBot where to go.')}</li>
            <li>{t('Press Run and watch it follow your program, one block at a time.')}</li>
            <li>{t('Reach the exit using as few blocks as you can. A repeat block loops the blocks inside it.')}</li>
          </ol>
        )}
        <button type="button" className="pill primary web-play" onClick={() => play()} disabled={!floor}>
          ▶ {solved ? t('Play again') : starter ? t('Play the starter puzzle') : t('Play puzzle #{n}', { n })}
        </button>
        {starter && (
          <button type="button" className="link-btn" onClick={() => play(true)}>
            {solved ? t("Now try today's own puzzle") : t("Skip to today's puzzle")} ›
          </button>
        )}
        {!isToday && (
          <a className="link-btn" href={`${location.pathname}?p=${puzzleNumber(today)}`}>
            {t("Play today's puzzle (#{n})", { n: puzzleNumber(today) })} ›
          </a>
        )}
        <p className="web-note">{t('Same puzzle for everyone today. Free, in your browser, no sign-up.')}</p>
      </div>
      <GetTheApp />
      <p className="web-foot">
        <a href={SITE_URL}>{t('About LoopBot')}</a> · <a href={PRIVACY_URL}>{t('Privacy')}</a>
      </p>
    </div>
  );
}
