// The title screen, with LoopBot booting up as its intro (about 1.5 s): the sky fades in, LoopBot
// drops onto the skyline, its eye and antenna light up, the name and the Play button arrive.
// A tap anywhere skips straight to the end, and reduced motion shows it settled.

import { Icon } from './ui/Icon';
import { useEffect, useState } from 'react';
import { AntennaTip } from './rewards/AntennaTip';
import type { LevelFile } from './sim/types';
import type { Progress } from './progress';
import { isUnlocked } from './progress';
import { fx } from './audio/feedback';
import { reducedMotion } from './fx/confetti';
import { DEMO } from './demo';
import { DailyButton } from './daily/DailyButton';
import type { DailyState } from './daily';
import { t } from './i18n';
import { useColourful } from './colourful';
import { markWhatsNewSeen, whatsNewNote } from './whatsNew';

interface Props {
  levels: LevelFile[];
  /** The tower being climbed, shown under the logo. */
  towerLabel?: string;
  progress: Progress;
  /** Played the intro already this session: open settled. */
  booted: boolean;
  onBooted(): void;
  onPlay(index: number): void;
  onTower(): void;
  onSettings(): void;
  daily: DailyState;
  onDaily(boss?: boolean): void;
  /** Today's warm-up, for players who haven't reached the daily yet. */
  warmup?: { best: number; onOpen(): void };
  onLocker(): void;
  /** The floor maker, when it's switched on. */
  onMaker?(): void;
  /** Something new to see in the locker (a look or achievement not yet looked at). */
  lockerNew: boolean;
}

const INTRO_MS = 1500;

/** LoopBot, large, drawn like the app icon. The eye and antenna light are separate so they can boot. */
export function BigBot({ poked }: { poked: boolean }) {
  // Paint and eye colours come from the player's look (CSS variables set by applyLookCss).
  const top = { fill: 'var(--bot-top, #f6f1e6)' };
  const side = { fill: 'var(--bot-left, #d9d0bd)' };
  return (
    <svg className={`title-bot${poked ? ' poked' : ''}`} viewBox="-200 -300 400 560" aria-hidden="true">
      <ellipse cx="0" cy="262" rx="150" ry="16" fill="#140f24" opacity=".45" />
      <g className="tb-antenna">
        <rect x="-7" y="-250" width="14" height="80" rx="7" style={{ fill: 'var(--bot-right, #cfc3a8)' }} />
        <AntennaTip className="tb-light" cx={0} cy={-262} r={30} />
      </g>
      <rect x="-150" y="30" width="300" height="220" rx="34" style={side} />
      <rect x="-150" y="30" width="300" height="190" rx="34" style={top} opacity=".94" />
      <circle className="tb-led" cx="-70" cy="140" r="16" />
      <rect x="-185" y="-180" width="370" height="230" rx="44" style={side} />
      <rect x="-185" y="-180" width="370" height="205" rx="44" style={top} />
      <rect x="-130" y="-130" width="260" height="110" rx="55" fill="#221f38" />
      <g className="tb-eye">
        <ellipse cx="18" cy="-75" rx="58" ry="34" style={{ fill: 'var(--bot-eye, #7ff2e0)' }} />
        <ellipse cx="2" cy="-86" rx="16" ry="9" fill="#ffffff" opacity=".7" />
      </g>
    </svg>
  );
}

export function TitleScreen({ levels, towerLabel, progress, booted, onBooted, onPlay, onTower, onSettings, daily, onDaily, warmup, onLocker, lockerNew, onMaker }: Props) {
  const [settled, setSettled] = useState(() => booted || reducedMotion());
  const [poked, setPoked] = useState(false);
  const [candy, setCandy] = useColourful();
  useEffect(() => {
    if (settled) return onBooted();
    const t = window.setTimeout(() => setSettled(true), INTRO_MS);
    return () => window.clearTimeout(t);
  }, [settled, onBooted]);

  const ids = levels.map((l) => l.id);
  const cleared = ids.filter((id) => (progress.stars[id] ?? 0) > 0).length;
  const stars = ids.reduce((n, id) => n + (progress.stars[id] ?? 0), 0);
  // Play goes to the furthest open floor you haven't cleared, or the top one when all are.
  const open = ids.findIndex((id, i) => isUnlocked(progress, ids, i) && !(progress.stars[id] ?? 0));
  const next = open === -1 ? ids.length - 1 : open;
  const fresh = cleared === 0;
  // Once per update, for players who had the game already (src/whatsNew.ts).
  const [news, setNews] = useState(() => (DEMO ? null : whatsNewNote(!fresh)));

  const poke = () => {
    fx.voice('poke');
    setPoked(true);
    window.setTimeout(() => setPoked(false), 450);
  };

  return (
    <div
      role="main"
      className={`title-screen${settled ? ' settled' : ''}`}
      onPointerDown={() => {
        if (!settled) setSettled(true);
      }}
    >
      <div className="title-sky" aria-hidden="true">
        <span className="title-sun" />
        <span className="title-skyline" />
      </div>
      <button type="button" className="icon-btn title-locker" aria-label={lockerNew ? t('Locker: looks and achievements, something new') : t('Locker: looks and achievements')} onClick={() => (fx.tap(), onLocker())}>
        <Icon name="trophy" />
        {lockerNew && <span className="new-dot" aria-hidden="true" />}
      </button>
      {/* Colourful mode, one tap from home (the same switch as Settings > Look & reading). */}
      <button
        type="button"
        className={`icon-btn title-candy${candy ? ' on' : ''}`}
        aria-label={t('Colourful mode')}
        aria-pressed={candy}
        title={t('Colourful mode')}
        onClick={() => (fx.tap(), setCandy(!candy))}
      >
        <Icon name="candy" />
      </button>
      <button type="button" className="icon-btn title-settings" aria-label={t('Settings')} onClick={() => (fx.tap(), onSettings())}>
        <Icon name="settings" />
      </button>

      <div className="title-hero">
        <button type="button" className="title-bot-btn" aria-label="LoopBot" onClick={() => settled && poke()}>
          <BigBot poked={poked} />
        </button>
        <h1 className="title-name">
          Loop<span>Bot</span>
        </h1>
        <p className="title-sub">
          {towerLabel ?? t('Tower {n} · {name}', { n: 1, name: t('Meridian Spire') })}
          {DEMO ? ` · ${t('Demo')}` : ''}
        </p>
      </div>

      <div className="title-actions">
        {news && (
          <div className="title-news" role="status">
            <span className="title-news-tag">{t("What's new")}</span>
            <span className="title-news-text">{t(news)}</span>
            <button
              type="button"
              className="title-news-ok"
              onClick={() => {
                fx.tap();
                markWhatsNewSeen();
                setNews(null);
              }}
            >
              {t('Got it')}
            </button>
          </div>
        )}
        <button
          type="button"
          className="pill primary title-play"
          onClick={() => {
            fx.voice('ready');
            onPlay(next);
          }}
        >
          <span className="title-play-label">▶ {fresh ? t('Play') : t('Continue')}</span>
          <span className="title-play-floor">
            {t('Floor {n} · {title}', { n: next + 1, title: levels[next].title })}
          </span>
        </button>
        {!fresh && (
          <button type="button" className="pill title-map" onClick={() => (fx.tap(), onTower())}>
            {t('Tower map')} <span className="title-stats">★ {stars} · {t('{n} / {total} floors', { n: cleared, total: ids.length })}</span>
          </button>
        )}
        {!fresh && !DEMO && <DailyButton className="title-daily" progress={progress} daily={daily} onOpen={onDaily} warmup={warmup} />}
        {!fresh && !DEMO && onMaker && (
          <button type="button" className="pill title-maker" onClick={() => (fx.tap(), onMaker())}>
            <Icon name="maker" size={18} /> {t('Floor maker')}
          </button>
        )}
      </div>
    </div>
  );
}
