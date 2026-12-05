import { describe, expect, it } from 'vitest';
import { crisp, snap } from './Pixels.ts';

describe('crisp', () => {
  it('centres a one-device-pixel line in its pixel', () => {
    expect(crisp(10.3, 1, 1)).toBe(10.5);
  });
  it('puts a two-device-pixel line on a pixel edge (1px at 2x)', () => {
    expect(crisp(10.3, 1, 2)).toBe(10.5);
    expect(crisp(10.1, 1, 2)).toBe(10);
  });
  it('covers whole device pixels at 1.5x', () => {
    const v = crisp(10.3, 1, 1.5) * 1.5; // a 1.5 device pixel line rounds to 2: centre on an edge
    expect(Number.isInteger(v)).toBe(true);
  });
  it('snaps fills to device pixel edges', () => {
    expect(snap(3.3, 2)).toBe(3.5);
  });
});
