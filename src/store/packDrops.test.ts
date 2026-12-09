import { describe, expect, it } from 'vitest';
import { FAST_DAYS, SLOW_DAYS, dropVisible, freshDrops, nextInLine, noteVisit, planDropAlert } from './packDrops';
import type { DropState } from './packDrops';
import type { PackId } from './packs';

const ALL: PackId[] = ['heatwave', 'twist', 'dockyard', 'twinspires', 'fractal', 'precinct404', 'misadventure', 'overflow'];
const day0 = new Date(2026, 11, 1, 15, 30);
const at = (days: number, hour = 15) => new Date(2026, 11, 1 + days, hour, 30);

/** Opens the game on each of the given days (counted from day0). */
function play(days: number[], s: DropState = freshDrops(), owned: PackId[] = []) {
  const arrived: { day: number; pack: PackId }[] = [];
  for (const d of days) {
    const r = noteVisit(s, ALL, owned, at(d));
    s = r.state;
    if (r.arrived) arrived.push({ day: d, pack: r.arrived });
  }
  return { s, arrived };
}

describe('tower pack schedule', () => {
  it('shows the first pack from the first launch, and nothing new that day', () => {
    const r = noteVisit(freshDrops(), ALL, [], day0);
    expect(r.state.shown).toEqual(['heatwave']);
    expect(r.arrived).toBeNull();
    expect(r.state.fresh).toBeNull();
  });

  it('brings the next pack after 2 weeks for a player who plays on 4+ days', () => {
    const { arrived } = play([0, 1, 3, 6, 13, 14]);
    expect(arrived).toEqual([{ day: 14, pack: 'twist' }]);
  });

  it('waits 2 months for a player who plays less', () => {
    const { arrived, s } = play([0, 5, 20, 40, 59, 60]);
    expect(arrived).toEqual([{ day: SLOW_DAYS, pack: 'twist' }]);
    expect(s.fresh).toBe('twist');
  });

  it('switches to the 2-week pace as soon as the player starts playing more', () => {
    // a quiet first month, then four days in one week: it arrives on the fourth
    const { arrived } = play([0, 30, 32, 33, 35]);
    expect(arrived).toEqual([{ day: 35, pack: 'twist' }]);
  });

  it('does not count four days spread over two months as playing often', () => {
    const { s } = play([0, 5, 20, 40]);
    expect(planDropAlert(s, ALL, [], at(40))!.at).toEqual(new Date(2026, 11, 1 + SLOW_DAYS, 15, 0));
  });

  it('keeps a promised pack: frequent stays frequent until the next pack', () => {
    // four days early on, then away; the 2-week alert went off, and they open on day 20
    const { arrived } = play([0, 1, 2, 3, 20]);
    expect(arrived).toEqual([{ day: 20, pack: 'twist' }]);
  });

  it('brings one pack per visit, even after a long time away', () => {
    const { arrived, s } = play([0, 400]);
    expect(arrived).toEqual([{ day: 400, pack: 'twist' }]);
    // the clock starts again from that day, and that day counts as played
    expect(s.last).not.toBeNull();
    expect(s.days).toHaveLength(1);
  });

  it('keeps a steady 2-week rhythm for a daily player, in store order, ending with Overflow', () => {
    const days = Array.from({ length: FAST_DAYS * 8 + 1 }, (_, i) => i);
    const { arrived } = play(days);
    expect(arrived.map((a) => a.pack)).toEqual(['twist', 'dockyard', 'twinspires', 'fractal', 'precinct404', 'misadventure', 'overflow']);
    expect(arrived.map((a) => a.day)).toEqual([14, 28, 42, 56, 70, 84, 98]);
  });

  it('skips packs the player owns, and stops once there is nothing left', () => {
    const owned: PackId[] = ['heatwave', 'twist'];
    const first = noteVisit(freshDrops(), ALL, owned, day0).state;
    expect(first.shown).toEqual(['dockyard']);
    expect(nextInLine(first, ALL, owned)).toBe('twinspires');
    expect(nextInLine(first, ALL, ALL)).toBeNull();
    // a Skyline Pass owner has everything: nothing to schedule, nothing to alert
    const pass = noteVisit(freshDrops(), ALL, ALL, day0).state;
    expect(pass.shown).toEqual([]);
    expect(planDropAlert(pass, ALL, ALL, day0)).toBeNull();
  });

  it('shows owned packs and arrived packs, and hides the rest', () => {
    const s = noteVisit(freshDrops(), ALL, [], day0).state;
    expect(dropVisible(s, 'heatwave', [])).toBe(true);
    expect(dropVisible(s, 'fractal', [])).toBe(false);
    expect(dropVisible(s, 'fractal', ['fractal'])).toBe(true);
  });
});

describe('the "new tower" alert', () => {
  it('waits for the day the next pack is due, at about the hour they play', () => {
    const s = play([0]).s;
    const plan = planDropAlert(s, ALL, [], day0)!;
    expect(plan.pack).toBe('twist');
    expect(plan.at).toEqual(new Date(2026, 11, 1 + SLOW_DAYS, 15, 0));
    const often = play([0, 1, 2, 3]).s;
    expect(planDropAlert(often, ALL, [], at(3))!.at).toEqual(new Date(2026, 11, 1 + FAST_DAYS, 15, 0));
  });

  it('keeps to friendly hours', () => {
    const late = noteVisit(freshDrops(), ALL, [], new Date(2026, 11, 1, 23, 50)).state;
    expect(planDropAlert(late, ALL, [], day0)!.at.getHours()).toBe(20);
    const early = noteVisit(freshDrops(), ALL, [], new Date(2026, 11, 1, 6, 0)).state;
    expect(planDropAlert(early, ALL, [], day0)!.at.getHours()).toBe(10);
  });

  it('is never for today, and steps aside on the day of the come-back nudge', () => {
    const s = play([0, 1, 2, 3]).s;
    // overdue but not visited yet (the visit would bring it): the alert is tomorrow at the earliest
    expect(planDropAlert(s, ALL, [], at(30))!.at).toEqual(new Date(2026, 11, 32, 15, 0));
    const nudge = new Date(2026, 11, 1 + FAST_DAYS, 18, 0).getTime();
    expect(planDropAlert(s, ALL, [], at(3), nudge)!.at).toEqual(new Date(2026, 11, 2 + FAST_DAYS, 15, 0));
  });

  it('is off when the player turned it off', () => {
    const s = { ...play([0]).s, alerts: false };
    expect(planDropAlert(s, ALL, [], day0)).toBeNull();
  });

  it('names the tower, or says Overflow', () => {
    const s = play([0]).s;
    const names = () => ({ city: 'Twist', tower: 'The Helix' });
    expect(planDropAlert(s, ALL, [], day0, null, names)!.body).toContain('The Helix');
    const last = { ...s, shown: ALL.slice(0, 6) };
    expect(planDropAlert(last, ALL, [], day0)!.body).toContain('Overflow');
  });
});
