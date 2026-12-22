import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { LEVELS } from './levels';
import { TOWERS, towerOf } from './levels/towers';
import { FloorScreen } from './editor/FloorScreen';
import { BAND_NAMES, BAND_NEW, MiniBot, TowerMap } from './TowerMap';
import { TitleScreen } from './TitleScreen';
import { SettingsSheet } from './SettingsSheet';
import { isUnlocked, loadProgress, saveProgress } from './progress';
import type { Progress } from './progress';
import { fx } from './audio/feedback';
import { initMusic, noteHz, setMusicTheme, stepNote, themeForFloor, themeForOverflow } from './audio/music';
import { useRewards } from './rewards/useRewards';
import { Locker } from './rewards/Locker';
import { Toasts } from './rewards/Toasts';
import { GiftCard } from './rewards/GiftCard';
import { giftDue, markGiftOpened } from './rewards/gift';
import { applyLookCss, loadLook, saveLook } from './rewards/looks';
import type { Look } from './rewards/looks';
import { refreshReminders } from './reminder';
import { reducedMotion } from './fx/confetti';
import { preloadBoard } from './board/Board';
import { listenForBack } from './native';
import { startTelemetry, track } from './telemetry';
import { isFirstLaunch } from './firstLaunch';
import { Interlude } from './story/Interlude';
import { interludeAfter, markInterludeSeen } from './story/interludes';
import type { Interlude as Beat } from './story/interludes';
import type { LevelFile } from './sim/types';
import { bossHintReward, bossLevel, bossOn, currentStreak, yesterday, dailyLevel, dateKey, loadDaily, pruneOldDailies, recordArchiveClear, recordBossClear, recordDailyClear, saveDaily } from './daily';
import { DailyArchive } from './daily/DailyArchive';
import type { DailyState } from './daily';
import { MAX_FREEZES, PLUS_MAX_FREEZES, dailyHintReward } from './daily';
import { MakerScreen, useMakerDraft } from './maker/MakerScreen';
import { MAKER } from './maker/draft';
import { hasPlus, initPurchases, onHintsGranted, towerUnlocked } from './store/purchases';
import { t, useLang } from './i18n';
import { localFloor } from './levels/localFloor';
import { CHOICE_AFTER, DEFAULT_PATH, choiceDue, choose, keepFloors, loadKeepPath, newSeason, saveKeepPath } from './levels/keep';
import type { KeepPath } from './levels/keep';
import { ChoiceCard, KeepPathLine, PartnerPick } from './keep/KeepCards';
import { OVERFLOW_ON } from './levels/towers';
import { OverflowScreen, TerraceBanner } from './overflow/OverflowScreen';
import { climbOn, earnsBrick, endClimb, loadOverflow, markCleared, overflowLevel, pruneOverflow, saveOverflow, skipFloor, startClimb } from './overflow';
import type { OverflowState } from './overflow';
import { packUnlocked } from './store/purchases';
import { markDropSeen, packShown, visitDrops } from './store/towerDrops';
import { loadDrops, onDropTapped } from './store/packDrops';
import type { DropState } from './store/packDrops';
import { loadComeback, noteFirstDay, onNudgeTapped, recordWarmupClear, refreshNudge, saveComeback, warmupOpen, warmupTierFor } from './comeback';
import type { ComebackState } from './comeback';
import { warmupLevel } from './daily/warmup';
import { exitAskDue, markExitAsked } from './survey';
import { ExitCard } from './survey/SurveyCards';

/** How deep each screen sits, for the direction of the slide between them. */
const SCREEN_DEPTH = { title: 0, map: 1, maker: 1, overflow: 2, floor: 2, daily: 2, warmup: 2, custom: 2, climb: 3 } as const;

/** The first-launch skip is logged once per app start. */
let firstSkipSent = false;

/** Each tower remembers its own floor: Tower 1 keeps the original key so old saves carry over. */
const floorKey = (tower: number) => (tower === 1 ? 'loopbot.floor' : `loopbot.floor.t${tower}`);

function loadIndex(tower: number) {
  try {
    const n = Number(localStorage.getItem(floorKey(tower)) ?? 0);
    return Number.isInteger(n) && n >= 0 && n < towerOf(tower).levels.length ? n : 0;
  } catch {
    return 0;
  }
}

/** The tower being climbed. A Plus or city pack tower falls back to Tower 1 if it isn't unlocked here. */
function loadTower() {
  try {
    const t = towerOf(Number(localStorage.getItem('loopbot.tower') ?? 1));
    return towerUnlocked(t) ? t.n : 1;
  } catch {
    return 1;
  }
}

export default function App() {
  const [progress, setProgressState] = useState<Progress>(loadProgress);
  const [tower, setTowerState] = useState(loadTower);
  const [index, setIndex] = useState(() => loadIndex(tower));
  // Floor names, hints and story in the player's language (ids and designs never change).
  const language = useLang();
  // The Wonky Keep (Tower 9): the floors depend on the partner and the cliffhanger choices.
  const [keepPath, setKeepPathState] = useState<KeepPath | null>(loadKeepPath);
  const setKeepPath = useCallback((p: KeepPath) => {
    saveKeepPath(p);
    setKeepPathState(p);
  }, []);
  const [choice, setChoice] = useState<{ at: number; then: () => void } | null>(null);
  const levels = useMemo(() => (tower === 9 ? keepFloors(keepPath ?? DEFAULT_PATH) : towerOf(tower).levels).map(localFloor), [tower, language, keepPath]);
  /** Switch towers: each one opens on the floor you were on there. */
  const setTower = useCallback((n: number) => {
    setTowerState(n);
    setIndex(loadIndex(n));
    try {
      localStorage.setItem('loopbot.tower', String(n));
    } catch {
      /* ignore */
    }
  }, []);
  // A brand-new install's first launch opens straight onto Floor 1 (src/firstLaunch.ts). Every
  // other launch opens on the title screen, whose intro plays once per session; its Play button
  // goes to the next floor, and the tower map is one tap further.
  const [screen, setScreen] = useState<'title' | 'map' | 'floor' | 'daily' | 'warmup' | 'maker' | 'custom' | 'overflow' | 'climb'>(() =>
    isFirstLaunch() && tower === 1 && index === 0 ? 'floor' : 'title',
  );
  // Screens slide in from the side you're heading: deeper (title, map, floor) from the right,
  // back up from the left. styles.css keys the move off <html data-nav>; Reduce motion turns it off.
  const lastScreen = useRef(screen);
  useLayoutEffect(() => {
    if (lastScreen.current === screen) return;
    document.documentElement.dataset.nav = SCREEN_DEPTH[screen] >= SCREEN_DEPTH[lastScreen.current] ? 'in' : 'out';
    lastScreen.current = screen;
  }, [screen]);
  // The floor maker's draft, and the player-made floor being played (a test of the draft, or a code).
  const [draft, setDraft] = useMakerDraft();
  const [customFloor, setCustomFloor] = useState<{ level: LevelFile; from: 'test' | 'code' } | null>(null);
  const playCustom = useCallback((level: LevelFile, from: 'test' | 'code') => {
    // Test play keeps the maker's program between tries; a new code starts with an empty program.
    const id = from === 'test' ? 'maker' : 'custom';
    if (from === 'code') {
      try {
        localStorage.removeItem('loopbot.editor.custom');
      } catch {
        /* ignore */
      }
    }
    setCustomFloor({ level: { ...level, id }, from });
    setScreen('custom');
  }, []);
  // The daily challenge: today's floor once it's loaded, and the screen to go back to.
  const [daily, setDailyState] = useState<DailyState>(loadDaily);
  // Re-plan the week of daily reminders on launch and whenever the daily changes (a clear skips today's),
  // (and when the language changes, so the notifications speak it too).
  useEffect(() => void refreshReminders(daily), [daily, language]);
  // The daily archive sheet (LoopBot Plus), opened from the tower map.
  const [archive, setArchive] = useState(false);
  const [dailyFloor, setDailyFloor] = useState<{ date: string; level: LevelFile; boss: boolean } | null>(null);
  const dailyFrom = useRef<'title' | 'map'>('title');
  const [booted, setBooted] = useState(false);
  const onBooted = useCallback(() => setBooted(true), []);
  const [settings, setSettings] = useState(false);
  // The board engine loads after the first screen is up, so opening a floor never waits on it.
  useEffect(() => {
    void preloadBoard();
    startTelemetry();
    if (isFirstLaunch() && !firstSkipSent) {
      firstSkipSent = true; // once, even when StrictMode runs this effect twice in development
      track({ type: 'first_launch_skip', floor: levels[0].id });
    }
    void initPurchases();
    initMusic();
  }, []);

  const setProgress = useCallback((update: (p: Progress) => Progress) => {
    setProgressState((p) => {
      const next = update(p);
      saveProgress(next);
      return next;
    });
  }, []);
  // Elevator doors: they close, the floor changes behind them, and they open with a ding.
  const [doors, setDoors] = useState<'closing' | 'opening' | null>(null);
  // The tower pull-back: riding up after a clear, the closed doors show a slice of the tower with
  // the floor just cleared lighting up and LoopBot's car rising to the next one.
  const [climb, setClimb] = useState<Climb | null>(null);
  const doorTimer = useRef<number | undefined>(undefined);
  /** Opens the doors now: a tap during the pull-back skips the rest of it. */
  const openNow = useRef<(() => void) | null>(null);
  const ride = useCallback((arrive: () => void, up?: Climb) => {
    if (reducedMotion()) return arrive();
    window.clearTimeout(doorTimer.current);
    setDoors('closing');
    setClimb(null);
    openNow.current = null;
    const open = () => {
      window.clearTimeout(doorTimer.current);
      openNow.current = null;
      arrive();
      fx.ding();
      setClimb(null);
      setDoors('opening');
      doorTimer.current = window.setTimeout(() => setDoors(null), 520);
    };
    doorTimer.current = window.setTimeout(() => {
      if (!up) return open();
      setClimb(up);
      fx.unlock();
      // The car's timing, as in styles.css (.climb, .climb.fast, .climb.new-band): set off, then ride.
      const [setOff, rideS] = up.band ? [0.5, 0.7] : up.ms < 1000 ? [0.2, 0.45] : [0.45, 0.6];
      fx.rise(noteHz(stepNote(0)), setOff, rideS);
      openNow.current = open;
      doorTimer.current = window.setTimeout(open, up.ms);
    }, 380);
  }, []);
  const go = useCallback(
    (i: number, climbed = false) => {
      const n = Math.max(0, Math.min(levels.length - 1, i));
      ride(() => {
        setIndex(n);
        setScreen('floor');
        try {
          localStorage.setItem(floorKey(tower), String(n));
        } catch {
          /* ignore */
        }
      }, climbed && n === i && i > 0 ? climbFor(levels, progressRef.current, i) : undefined);
    },
    [ride, levels, tower],
  );
  const openDaily = useCallback(
    (from: 'title' | 'map', date: string = dateKey(), boss = false) => {
      dailyFrom.current = from;
      setArchive(false);
      setProgress((p) => pruneOldDailies(dateKey(), p, date));
      void (boss ? bossLevel(date) : dailyLevel(date)).then((level) =>
        ride(() => {
          setDailyFloor({ date, level, boss });
          setScreen('daily');
        }),
      );
    },
    [ride, setProgress],
  );
  const dailyRef = useRef(daily);
  dailyRef.current = daily;
  // Players who haven't reached the daily yet: the warm-up from day 2, and the one come-back nudge (src/comeback.ts).
  const [comeback, setComebackState] = useState<ComebackState>(() => {
    const before = loadComeback();
    const s = noteFirstDay(before, loadProgress());
    if (s !== before) saveComeback(s);
    return s;
  });
  const comebackRef = useRef(comeback);
  comebackRef.current = comeback;
  const [warmFloor, setWarmFloor] = useState<{ date: string; level: LevelFile } | null>(null);
  const warmFrom = useRef<'title' | 'map'>('title');
  const progressRef = useRef(progress);
  progressRef.current = progress;
  const openWarmup = useCallback(
    (from: 'title' | 'map') => {
      const date = dateKey();
      warmFrom.current = from;
      setProgress((p) => pruneOldDailies(date, p, date));
      const level = warmupLevel(date, warmupTierFor(progressRef.current));
      ride(() => {
        setWarmFloor({ date, level });
        setScreen('warmup');
      });
    },
    [ride, setProgress],
  );
  const clearWarmup = useCallback(
    (date: string, stars: number) => {
      const { state, hints } = recordWarmupClear(comebackRef.current, date, stars);
      saveComeback(state);
      comebackRef.current = state;
      setComebackState(state);
      if (hints) setProgress((p) => ({ ...p, hints: p.hints + hints }));
      return hints;
    },
    [setProgress],
  );
  // Tower packs arrive one at a time (store/packDrops.ts): each launch and each return to the game
  // counts the day, lets a due pack arrive, and re-plans the one "new tower" alert.
  const [drops, setDrops] = useState<DropState>(loadDrops);
  useEffect(() => setDrops(visitDrops()), [language]);
  const seeDrop = useCallback(() => setDrops(markDropSeen()), []);
  // Tapping the alert opens the tower map, where the new tower's card is waiting.
  useEffect(() => onDropTapped(() => setScreen('map')), []);
  // The come-back nudge moves to tomorrow on every launch and every new clear (or is used up).
  const clearedCount = Object.keys(progress.stars).length;
  useEffect(() => void refreshNudge(progressRef.current), [clearedCount, language]);
  // Phones keep the app suspended for days, so coming back from the background counts as a launch:
  // the nudge moves on (it must not arrive on a day they opened the game), and a new day re-renders
  // so today's warm-up and daily show without a restart.
  const [, setToday] = useState(dateKey);
  useEffect(() => {
    const back = () => {
      if (document.visibilityState !== 'visible') return;
      setToday(dateKey());
      void refreshNudge(progressRef.current);
      setDrops(visitDrops());
    };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, []);
  // Tapping the nudge opens the warm-up, when there is one today.
  useEffect(
    () =>
      onNudgeTapped(() => {
        if (warmupOpen(loadComeback(), progressRef.current)) openWarmup('title');
      }),
    [openWarmup],
  );
  const clearDaily = useCallback(
    (date: string, stars: number, boss = false) => {
      const before = dailyRef.current;
      if (boss) {
        // The Sunday boss keeps its own stars and pays 2 hints the first time it's beaten on the day.
        const next = recordBossClear(before, date, stars);
        saveDaily(next);
        dailyRef.current = next;
        setDailyState(next);
        const earned = bossHintReward(before, date);
        if (earned) setProgress((p) => ({ ...p, hints: p.hints + earned }));
        return;
      }
      // a past day from the archive keeps its stars, but only today's clear moves the streak or earns hints
      const today = date === dateKey();
      const next = today ? recordDailyClear(before, date, stars, hasPlus() ? PLUS_MAX_FREEZES : MAX_FREEZES) : recordArchiveClear(before, date, stars);
      saveDaily(next);
      dailyRef.current = next;
      setDailyState(next);
      // the first clear of the day earns a hint, and every 7-day streak 3 more
      const earned = today ? dailyHintReward(before, next, date) : 0;
      if (earned) setProgress((p) => ({ ...p, hints: p.hints + earned }));
    },
    [setProgress],
  );
  // Overflow, the endless climb: the record and the climb in progress, and the floor being played.
  const [overflow, setOverflowState] = useState<OverflowState>(loadOverflow);
  const overflowRef = useRef(overflow);
  overflowRef.current = overflow;
  const [climbFloor, setClimbFloor] = useState<LevelFile | null>(null);
  // The terrace banner shows as a climb starts and on every tenth floor after (11, 21, ...).
  const [banner, setBanner] = useState<string | null>(null);
  const setOverflow = useCallback((next: OverflowState) => {
    saveOverflow(next);
    overflowRef.current = next;
    setOverflowState(next);
  }, []);
  /** Opens the floor the climb is on, behind the elevator doors. */
  const playClimb = useCallback(
    (state: OverflowState) => {
      const run = state.run;
      if (!run) return;
      void overflowLevel(run).then((level) => {
        setProgress((p) => pruneOverflow(p, level.id));
        ride(() => {
          setClimbFloor(level);
          setBanner(run.floor % 10 === 1 ? level.id : null);
          setScreen('climb');
        });
      });
    },
    [ride, setProgress],
  );
  const startOverflow = useCallback(() => {
    const next = startClimb(overflowRef.current);
    setOverflow(next);
    playClimb(next);
  }, [setOverflow, playClimb]);
  /** Continue a climb: a floor already cleared counts, and the climb moves on past it. */
  const continueOverflow = useCallback(() => {
    const next = climbOn(overflowRef.current).state;
    setOverflow(next);
    playClimb(next);
  }, [setOverflow, playClimb]);
  const clearOverflowFloor = useCallback(
    (stars: number) => {
      const before = overflowRef.current;
      if (!before.run) return { record: false, brick: false };
      const next = markCleared(before, stars);
      setOverflow(next);
      // the record badge shows once a climb, on the floor that first beats the best from before it
      const was = before.run.startBest;
      return { record: was > 0 && before.best <= was && next.best > was, brick: earnsBrick(before.run, next.run!.done) };
    },
    [setOverflow],
  );
  const skipOverflowFloor = useCallback(() => {
    const next = skipFloor(overflowRef.current);
    setOverflow(next);
    playClimb(next);
  }, [setOverflow, playClimb]);
  const endOverflow = useCallback(() => {
    setOverflow(endClimb(overflowRef.current));
    setProgress((p) => pruneOverflow(p, null));
  }, [setOverflow, setProgress]);

  // Hints bought in the store, or the Plus bonus, go straight into the wallet.
  useEffect(() => onHintsGranted((n) => setProgress((p) => ({ ...p, hints: p.hints + n }))), [setProgress]);
  const elevator = doors && (
    <div className={`elevator ${doors}`} aria-hidden="true">
      <span className="door left" />
      <span className="door right" />
      {climb && <ClimbView climb={climb} onSkip={() => openNow.current?.()} />}
    </div>
  );

  // Android Back walks up: floor, tower map, title screen, then out of the app.
  const screenRef = useRef(screen);
  screenRef.current = screen;
  useEffect(
    () =>
      listenForBack(() => {
        if (screenRef.current === 'title') return false;
        const s = screenRef.current;
        setScreen(s === 'floor' || s === 'overflow' ? 'map' : s === 'daily' ? dailyFrom.current : s === 'warmup' ? warmFrom.current : s === 'custom' ? 'maker' : s === 'climb' ? 'overflow' : 'title');
        return true;
      }),
    [],
  );

  const ids = useMemo(() => levels.map((l) => l.id), [levels]);
  // Achievements count Tower 1's floors.
  const t1ids = useMemo(() => LEVELS.map((l) => l.id), []);
  // Never open a locked floor (e.g. a saved index from before progress existed).
  const safeIndex = isUnlocked(progress, ids, index) ? index : 0;
  const level = levels[safeIndex];
  /** Leaving a tower floor: play the band's story beat first if it's due. */
  const leaveFloor = (after: () => void) => {
    const cleared = (progress.stars[level.id] ?? 0) > 0;
    // The Wonky Keep: a cliffhanger choice follows the band's story call
    const at = tower === 9 && cleared && keepPath ? choiceDue(safeIndex + 1, keepPath) : -1;
    const next = at >= 0 ? () => setChoice({ at, then: after }) : after;
    // PATCH's first gift opens after Floor 3 (and after any story beat, though Floor 3 has none)
    const then = giftDue(tower, safeIndex + 1, cleared) ? () => setGift({ then: next }) : next;
    const due = interludeAfter(safeIndex + 1, cleared, undefined, tower);
    if (due) setBeat({ beat: due, then });
    else then();
  };
  // Leaving one of the first floors for the map without ever clearing it asks, once, what stopped
  // them (src/survey). Only right as they leave, by the button or Android Back; never on a later launch.
  const [whyStop, setWhyStop] = useState<{ floor: string; title: string } | null>(null);
  const prevScreen = useRef(screen);
  useEffect(() => {
    const from = prevScreen.current;
    prevScreen.current = screen;
    if (from === 'floor' && screen === 'map' && exitAskDue(level.id, (progress.stars[level.id] ?? 0) > 0)) {
      markExitAsked();
      setWhyStop({ floor: level.id, title: level.title });
    } else if (screen !== 'map') setWhyStop(null);
  }, [screen]); // eslint-disable-line react-hooks/exhaustive-deps
  const closeWhyStop = useCallback(() => setWhyStop(null), []);
  // Achievements, unlocked looks and the toasts for anything new.
  const rewards = useRewards(t1ids, progress, daily);
  const [look, setLook] = useState<Look>(loadLook);
  const [locker, setLocker] = useState(false);
  // A story beat waiting to play before the next screen (PATCH's radio call, or the ending).
  const [beat, setBeat] = useState<{ beat: Beat; then: () => void } | null>(null);
  // The Floor 3 gift card, waiting to show before the next screen.
  const [gift, setGift] = useState<{ then: () => void } | null>(null);
  useEffect(() => applyLookCss(look), [look]);
  const openLocker = () => {
    setLocker(true);
    rewards.markAllSeen();
  };
  const keepPending = tower === 9 && keepPath && screen === 'floor' ? CHOICE_AFTER.findIndex((c, i) => safeIndex + 1 > c && keepPath.choices.length === i) : -1;
  const overlays = (
    <>
      {!choice && keepPending >= 0 && keepPath && (
        // A cliffhanger that was skipped (the app closed before leaving the floor): asked on the way in
        <ChoiceCard at={keepPending} onChoose={(c) => setKeepPath(choose(keepPath, c))} />
      )}
      {choice && keepPath && (
        <ChoiceCard
          at={choice.at}
          onChoose={(c) => {
            setKeepPath(choose(keepPath, c));
            const then = choice.then;
            setChoice(null);
            then();
          }}
        />
      )}
      {tower === 9 && !keepPath && (screen === 'map' || screen === 'floor') && (
        <PartnerPick season={1} onPick={(buddy) => setKeepPath({ ...DEFAULT_PATH, buddy })} onBack={() => setTower(1)} />
      )}
      {archive && <DailyArchive daily={daily} onPlay={(date, boss) => openDaily('map', date, boss)} onClose={() => setArchive(false)} />}
      {beat && (
        <Interlude
          beat={beat.beat}
          onDone={() => {
            markInterludeSeen(beat.beat.id);
            setBeat(null);
            beat.then();
          }}
        />
      )}
      {gift && (
        <GiftCard
          look={look}
          onWear={(l) => {
            saveLook(l);
            setLook(l);
          }}
          onDone={() => {
            markGiftOpened();
            setGift(null);
            gift.then();
          }}
        />
      )}
      {locker && <Locker stats={rewards.stats} earned={rewards.earned} look={look} onLook={setLook} onClose={() => setLocker(false)} />}
      <Toasts toasts={rewards.toasts} onDone={rewards.dismissToast} />
    </>
  );
  // Each band of the tower has its own theme; the title and tower map share one.
  useEffect(() => {
    setMusicTheme(
      screen === 'floor'
        ? themeForFloor(safeIndex + 1, tower)
        : screen === 'climb' || screen === 'overflow'
          ? themeForOverflow(overflow.run ? overflow.run.floor : 1)
          : screen === 'daily' || screen === 'warmup' || screen === 'custom'
            ? 'daily'
            : 'title',
    );
  }, [screen, safeIndex, tower, overflow.run]);

  if (screen === 'title') {
    return (
      <>
        <TitleScreen
          levels={levels}
          towerLabel={t('Tower {n} · {name}', { n: tower, name: t(towerOf(tower).name) })}
          progress={progress}
          booted={booted}
          onBooted={onBooted}
          onPlay={go}
          onTower={() => setScreen('map')}
          onSettings={() => setSettings(true)}
          daily={daily}
          onDaily={(boss) => openDaily('title', dateKey(), boss)}
          warmup={warmupOpen(comeback, progress) ? { best: comeback.warm[dateKey()] ?? 0, onOpen: () => openWarmup('title') } : undefined}
          onLocker={openLocker}
          lockerNew={rewards.hasNew}
          onMaker={MAKER ? () => setScreen('maker') : undefined}
        />
        {settings && <SettingsSheet progress={progress} setProgress={setProgress} onClose={() => setSettings(false)} />}
        {overlays}
        {elevator}
      </>
    );
  }
  if (screen === 'maker') {
    return (
      <>
        <MakerScreen draft={draft} setDraft={setDraft} onBack={() => setScreen('title')} onPlay={playCustom} />
        {overlays}
      </>
    );
  }
  if (screen === 'custom' && customFloor) {
    const { level: custom, from } = customFloor;
    return (
      <>
        <FloorScreen
          key={`${custom.id}-${custom.title}`}
          level={custom}
          floorNumber={0}
          floorCount={levels.length}
          progress={progress}
          setProgress={setProgress}
          onGo={() => setScreen('maker')}
          onTower={() => setScreen('maker')}
          custom={{
            back: from === 'test' ? t('Floor maker · test') : t('Floor maker'),
            noPar: from === 'test' && !draft.solved,
            onClear: (commands, steps) => {
              if (from !== 'test') return;
              // The maker's best run sets par: fewest commands first, then fewest steps.
              const best = draft.solved;
              const better = !best || commands < best.commands || (commands === best.commands && steps < best.steps);
              const par = better ? { commands, steps } : best;
              if (better) setDraft((d) => ({ ...d, solved: par }));
              return t('Par is {commands} commands and {steps} steps. Your floor is ready to share.', { commands: par.commands, steps: par.steps });
            },
          }}
        />
        {overlays}
      </>
    );
  }
  if (screen === 'map') {
    return (
      <>
        <TowerMap
          key={tower}
          levels={levels}
          tower={tower}
          towers={TOWERS}
          onTowerPick={setTower}
          progress={progress}
          current={safeIndex}
          onPick={go}
          onSettings={() => setSettings(true)}
          onHome={() => setScreen('title')}
          daily={daily}
          onDaily={(boss) => openDaily('map', dateKey(), boss)}
          warmup={warmupOpen(comeback, progress) ? { best: comeback.warm[dateKey()] ?? 0, onOpen: () => openWarmup('map') } : undefined}
          onArchive={() => setArchive(true)}
          onLocker={openLocker}
          lockerNew={rewards.hasNew}
          overflow={OVERFLOW_ON && packShown('overflow', drops) ? { best: overflow.best, locked: !packUnlocked('overflow'), onOpen: () => setScreen('overflow') } : undefined}
          drops={drops}
          onDrops={setDrops}
          onDropSeen={seeDrop}
          extra={
            tower === 9 && keepPath ? (
              <KeepPathLine
                path={keepPath}
                finished={(progress.stars[levels[49]?.id] ?? 0) > 0}
                onNewSeason={() => {
                  setKeepPath(newSeason(keepPath));
                  setIndex(0);
                }}
              />
            ) : undefined
          }
        />
        {settings && <SettingsSheet progress={progress} setProgress={setProgress} onClose={() => setSettings(false)} />}
        {whyStop && !beat && <ExitCard floor={whyStop.floor} floorTitle={whyStop.title} onDone={closeWhyStop} />}
        {overlays}
        {elevator}
      </>
    );
  }
  if (screen === 'overflow') {
    return (
      <>
        <OverflowScreen
          state={overflow}
          unlocked={packUnlocked('overflow')}
          onBack={() => setScreen('map')}
          onSettings={() => setSettings(true)}
          onStart={startOverflow}
          onContinue={continueOverflow}
          onEnd={endOverflow}
        />
        {settings && <SettingsSheet progress={progress} setProgress={setProgress} onClose={() => setSettings(false)} />}
        {overlays}
        {elevator}
      </>
    );
  }
  if (screen === 'climb' && climbFloor && overflow.run) {
    const run = overflow.run;
    return (
      <>
        <FloorScreen
          key={climbFloor.id}
          level={localFloor(climbFloor)}
          floorNumber={run.floor}
          floorCount={0}
          progress={progress}
          setProgress={setProgress}
          onGo={continueOverflow}
          onTower={() => setScreen('overflow')}
          overflow={{ floor: run.floor, bricks: run.bricks, perfect: run.perfect, onClear: clearOverflowFloor, onSkip: skipOverflowFloor }}
        />
        {banner === climbFloor.id && <TerraceBanner floor={run.floor} onDone={() => setBanner(null)} />}
        {overlays}
        {elevator}
      </>
    );
  }
  if (screen === 'warmup' && warmFloor) {
    const { date, level: warm } = warmFloor;
    return (
      <>
        <FloorScreen
          key={warm.id}
          level={localFloor(warm)}
          floorNumber={0}
          floorCount={levels.length}
          progress={progress}
          setProgress={setProgress}
          onGo={go}
          onTower={() => setScreen(warmFrom.current)}
          custom={{
            back: t('Warm-up'),
            title: t('Warm-up'),
            onClear: (_c, _s, stars) =>
              clearWarmup(date, stars) ? t('+1 hint for the tower. A new warm-up arrives tomorrow.') : t('A new warm-up arrives tomorrow.'),
          }}
        />
        {overlays}
        {elevator}
      </>
    );
  }
  if (screen === 'daily' && dailyFloor) {
    const { date, level: today, boss } = dailyFloor;
    return (
      <>
        <FloorScreen
          key={today.id}
          level={localFloor(today)}
          floorNumber={0}
          floorCount={levels.length}
          progress={progress}
          setProgress={setProgress}
          onGo={go}
          onTower={() => setScreen(dailyFrom.current)}
          daily={{
            date,
            boss,
            best: (boss ? daily.boss?.[date] : daily.best[date]) ?? 0,
            streak: currentStreak(daily, date),
            froze: !boss && daily.last === date && (daily.frozen ?? []).includes(yesterday(date)),
            onClear: (stars) => clearDaily(date, stars, boss),
            // After Sunday's daily, the results card points to the boss.
            onBoss: !boss && bossOn(date) && date === dateKey() ? () => openDaily(dailyFrom.current, date, true) : undefined,
          }}
        />
        {overlays}
        {elevator}
      </>
    );
  }
  // Keyed by floor, so each floor mounts its own editor and autosave slot.
  return (
    <>
      <FloorScreen
        key={level.id}
        level={level}
        floorNumber={safeIndex + 1}
        floorCount={levels.length}
        progress={progress}
        setProgress={setProgress}
        onGo={(i, climbed) => leaveFloor(() => go(i, climbed))}
        onTower={() => leaveFloor(() => setScreen('map'))}
      />
      {overlays}
      {elevator}
    </>
  );
}

/** One floor in the tower pull-back's slice of the tower. */
interface ClimbFloor {
  n: number;
  stars: number;
  under: boolean;
}

/** What the tower pull-back shows: a slice of the tower around the floor just cleared. */
interface Climb {
  from: number;
  to: number;
  floors: ClimbFloor[];
  /** The next floor's name, shown beside its number. */
  title: string;
  /** Riding into a new band: its name and, in Tower 1, what it brings ("New: loops"). */
  band: { name: string; note?: string } | null;
  /** How long it holds before the doors open: shorter once the player has seen it a few times. */
  ms: number;
}

const CLIMB_SEEN = 'loopbot.climbSeen';

/** The pull-back for clearing floor `from` (1-based) and riding up to the next. */
function climbFor(levels: LevelFile[], progress: Progress, from: number): Climb | undefined {
  const to = from + 1;
  if (to > levels.length) return undefined;
  const top = Math.min(levels.length, to + 1);
  const bottom = Math.max(1, top - 4);
  const floors: ClimbFloor[] = [];
  for (let f = top; f >= bottom; f--) {
    const id = levels[f - 1].id;
    floors.push({ n: f, stars: progress.stars[id] ?? 0, under: progress.underPar?.[id] !== undefined });
  }
  const next = levels[to - 1];
  const band = next.band !== levels[from - 1].band ? { name: t(BAND_NAMES[next.band] ?? next.band), note: BAND_NEW[next.band] && t(BAND_NEW[next.band]) } : null;
  let seen = 0;
  try {
    seen = Number(localStorage.getItem(CLIMB_SEEN)) || 0;
    localStorage.setItem(CLIMB_SEEN, String(seen + 1));
  } catch {
    /* ignore */
  }
  // A new band always gets the full moment; otherwise it gets quicker after the first few rides.
  const ms = band ? 2100 : seen < 6 ? 1300 : 850;
  return { from, to, floors, title: next.title, band, ms };
}

/**
 * The tower pull-back after a clear: a slice of the tower between the closed elevator doors. The
 * floor just cleared lights up with the stars it earned, a little LoopBot (in the player's own look)
 * rides its car up to the next floor while the display ticks over, and riding into a new band shows
 * its name. A tap skips it.
 */
function ClimbView({ climb, onSkip }: { climb: Climb; onSkip(): void }) {
  const { from, to, floors, title, band } = climb;
  const top = floors[0].n;
  const fast = climb.ms < 1000;
  return (
    <div className={`climb${fast ? ' fast' : ''}${band ? ' new-band' : ''}`} onPointerDown={onSkip}>
      <div className="climb-display" aria-hidden="true">
        <span className="climb-digits">
          <span>{from}</span>
          <span>{to}</span>
        </span>
      </div>
      <div className="climb-shaft" style={{ ['--climb-from' as string]: top - from, ['--climb-to' as string]: top - to }}>
        {floors.map((f) => (
          <div key={f.n} className={`climb-floor${f.n < from ? ' done' : ''}${f.n === from ? ' lit' : ''}${f.n === to ? ' next' : ''}${f.under && f.n === from ? ' under' : ''}`}>
            <span className="climb-num">{f.n}</span>
            {f.n === from && f.stars > 0 && (
              <span className="climb-stars">
                {[1, 2, 3].map((k) => (
                  <i key={k} className={k <= f.stars ? 'on' : ''} style={{ animationDelay: `${0.15 + k * 0.09}s` }}>
                    ★
                  </i>
                ))}
              </span>
            )}
            {f.n === to && <span className="climb-title">{title}</span>}
          </div>
        ))}
        <span className="climb-car">
          <MiniBot />
        </span>
      </div>
      {band && (
        <div className="climb-band">
          <span className="next-chip">{t('Up next')}</span>
          <b>{band.name}</b>
          {band.note && <span className="climb-band-note">{band.note}</span>}
        </div>
      )}
    </div>
  );
}
