import { describe, expect, it } from 'vitest';
import { composeLead, noteHz, stepNote, themeForFloor, themeForOverflow } from './music';
import type { Theme } from './music';

const THEMES: Theme[] = ['title', 'lobby', 'maintenance', 'workshop', 'control', 'rooftop', 'daily', 'frostgate', 'glacier', 'signal', 'aurora', 'summit', 'dunegate', 'furnace', 'bazaar', 'mirage', 'crown', 'ferry', 'garden', 'loom', 'lantern', 'pinnacle', 'quay', 'crane', 'ropewalk', 'office', 'crest', 'atrium', 'skybridge', 'batik', 'mirror', 'twintops', 'tessera', 'fernhall', 'cloister', 'nautilus', 'canopy', 'frontdesk', 'evidence', 'briefing', 'cells', 'watchtower', 'brickyard', 'lapisgate', 'gardens', 'starstair', 'cloudtop'];

describe('music', () => {
  it('gives each band of the tower its theme', () => {
    expect([1, 10, 11, 20, 21, 30, 31, 40, 41, 50].map((n) => themeForFloor(n))).toEqual([
      'lobby', 'lobby', 'maintenance', 'maintenance', 'workshop', 'workshop', 'control', 'control', 'rooftop', 'rooftop',
    ]);
  });

  it('gives each band of Frostline its own theme', () => {
    expect([1, 10, 11, 21, 31, 41, 50].map((n) => themeForFloor(n, 2))).toEqual(['frostgate', 'frostgate', 'glacier', 'signal', 'aurora', 'summit', 'summit']);
  });

  it('gives each band of Heatwave its own theme', () => {
    expect([1, 10, 11, 21, 31, 41, 50].map((n) => themeForFloor(n, 3))).toEqual(['dunegate', 'dunegate', 'furnace', 'bazaar', 'mirage', 'crown', 'crown']);
  });

  it('gives each band of Twist its own theme', () => {
    expect([1, 10, 11, 21, 31, 41, 50].map((n) => themeForFloor(n, 4))).toEqual(['ferry', 'ferry', 'garden', 'loom', 'lantern', 'pinnacle', 'pinnacle']);
  });

  it('gives each band of Dockyard its own theme', () => {
    expect([1, 10, 11, 21, 31, 41, 50].map((n) => themeForFloor(n, 5))).toEqual(['quay', 'quay', 'crane', 'ropewalk', 'office', 'crest', 'crest']);
  });

  it('gives each band of Twin Spires its own theme', () => {
    expect([1, 10, 11, 21, 31, 41, 50].map((n) => themeForFloor(n, 6))).toEqual(['atrium', 'atrium', 'skybridge', 'batik', 'mirror', 'twintops', 'twintops']);
  });

  it('gives each band of Fractal its own theme', () => {
    expect([1, 10, 11, 21, 31, 41, 50].map((n) => themeForFloor(n, 7))).toEqual(['tessera', 'tessera', 'fernhall', 'cloister', 'nautilus', 'canopy', 'canopy']);
  });

  it('gives each terrace of Overflow its own theme, cycling above the clouds', () => {
    expect([1, 10, 11, 21, 31, 41, 50, 51, 81, 91].map(themeForOverflow)).toEqual(['brickyard', 'brickyard', 'lapisgate', 'gardens', 'starstair', 'cloudtop', 'cloudtop', 'lapisgate', 'cloudtop', 'lapisgate']);
  });

  it('gives each band of Precinct 404 its own theme', () => {
    expect([1, 10, 11, 21, 31, 41, 50].map((n) => themeForFloor(n, 8))).toEqual(['frontdesk', 'frontdesk', 'evidence', 'briefing', 'cells', 'watchtower', 'watchtower']);
  });

  it.each(THEMES)('composes the same %s melody every time, in a singable range', (t) => {
    const a = composeLead(t, 0);
    expect(composeLead(t, 0)).toEqual(a);
    expect(a.length).toBeGreaterThan(8);
    for (const n of a) {
      expect(n.step).toBeGreaterThanOrEqual(0);
      expect(n.step).toBeLessThan(128);
      expect(n.len).toBeGreaterThan(0);
    }
    const midis = a.map((n) => n.midi);
    expect(Math.max(...midis) - Math.min(...midis)).toBeLessThanOrEqual(24);
    // steps go up in order
    expect(a.map((n) => n.step)).toEqual([...a.map((n) => n.step)].sort((x, y) => x - y));
  });

  it('varies later passes but keeps the opening motif', () => {
    const first = composeLead('lobby', 0);
    const second = composeLead('lobby', 1);
    expect(second).not.toEqual(first);
    const opening = (ns: typeof first) => ns.filter((n) => n.step < 32).map((n) => n.midi);
    expect(opening(second)).toEqual(opening(first));
  });
});

describe('run melody', () => {
  it('climbs a scale in the theme key, then comes back down', () => {
    const notes = Array.from({ length: 15 }, (_, i) => stepNote(i, 'lobby'));
    for (let i = 1; i < 8; i++) expect(notes[i]).toBeGreaterThan(notes[i - 1]);
    for (let i = 8; i < 15; i++) expect(notes[i]).toBeLessThan(notes[i - 1]);
    expect(notes[14]).toBe(notes[0]);
  });

  it('stays in a pleasant range for every theme', () => {
    for (const th of THEMES) {
      for (let i = 0; i < 30; i++) {
        const hz = noteHz(stepNote(i, th));
        expect(hz).toBeGreaterThan(200);
        expect(hz).toBeLessThan(1400);
      }
    }
  });
});
