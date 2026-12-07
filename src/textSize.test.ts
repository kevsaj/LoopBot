import { describe, expect, it } from 'vitest';
import { sizeForScale } from './textSize';

describe('Text size from the device', () => {
  it('keeps Normal for default and slightly bigger fonts', () => {
    expect(sizeForScale(1)).toBe(0);
    expect(sizeForScale(19 / 17)).toBe(0); // iOS xLarge
  });
  it('picks Larger for big fonts', () => {
    expect(sizeForScale(1.15)).toBe(1);
    expect(sizeForScale(21 / 17)).toBe(1); // iOS xxLarge
    expect(sizeForScale(1.3)).toBe(1); // Samsung's biggest regular step
  });
  it('picks Largest for very big and accessibility fonts', () => {
    expect(sizeForScale(1.5)).toBe(2);
    expect(sizeForScale(28 / 17)).toBe(2); // iOS AX1
  });
});
