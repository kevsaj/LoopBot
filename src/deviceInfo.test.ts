import { describe, expect, it } from 'vitest';
import { summarize } from './deviceInfo';

const screen = { width: 390, height: 844, dpr: 3 };

describe('summarize', () => {
  it('describes an iPhone without the maker', () => {
    expect(summarize({ operatingSystem: 'ios', osVersion: '17.2', model: 'iPhone14,5', manufacturer: 'Apple', webViewVersion: '17.2' }, screen)).toEqual({
      os: 'ios 17.2',
      device: 'iPhone14,5',
      webview: '17.2',
      screen: '390x844@3',
    });
  });

  it('puts the maker in front of a bare Android model code', () => {
    const s = summarize({ operatingSystem: 'android', osVersion: '13', model: 'SM-G991B', manufacturer: 'samsung', webViewVersion: '120.0.6099.230' }, { width: 360, height: 800, dpr: 2.625 });
    expect(s.device).toBe('samsung SM-G991B');
    expect(s.screen).toBe('360x800@2.63');
  });

  it('does not repeat a maker the model already names', () => {
    expect(summarize({ model: 'Pixel 7', manufacturer: 'Google' }, screen).device).toBe('Google Pixel 7');
    expect(summarize({ model: 'TCL 9132X', manufacturer: 'TCL' }, screen).device).toBe('TCL 9132X');
  });

  it('never sends the phone name, and leaves unknown fields empty', () => {
    const info = { name: "Kevin's iPhone", operatingSystem: 'ios' } as Parameters<typeof summarize>[0];
    const s = summarize(info, { width: 0, height: 0, dpr: 1 });
    expect(JSON.stringify(s)).not.toContain('Kevin');
    expect(s).toEqual({ os: 'ios', device: '', webview: '', screen: '' });
  });
});
