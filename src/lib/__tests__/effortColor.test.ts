import { describe, expect, it } from 'vitest';
import { EFFORT_HEX, effortHex } from '../effortColor';

describe('effortHex', () => {
  it('gives every point of the scale its own colour', () => {
    const all = Array.from({ length: 10 }, (_, i) => effortHex(i + 1));
    expect(all.every((c) => typeof c === 'string')).toBe(true);
    expect(new Set(all).size).toBe(10);
  });

  it('rounds an average onto the scale', () => {
    expect(effortHex(7.4)).toBe(EFFORT_HEX[7]);
    expect(effortHex(7.5)).toBe(EFFORT_HEX[8]);
  });

  it('leaves unset and out-of-scale values unset', () => {
    expect(effortHex(undefined)).toBeNull();
    expect(effortHex(0)).toBeNull();
    expect(effortHex(11)).toBeNull();
    expect(effortHex(Number.NaN)).toBeNull();
    expect(effortHex('7')).toBeNull();
  });
});
