import { describe, expect, it } from 'vitest';
import { TimeScale } from './TimeScale.ts';

const scale = (count: number, width = 800) => { const s = new TimeScale(); s.count = count; s.width = width; s.fit(); return s; };

describe('TimeScale', () => {
  it('fits every candle with room on the right, and maps x and index both ways', () => {
    const s = scale(75);
    const [i0, i1] = s.visible();
    expect(i0).toBe(0);
    expect(i1).toBe(74);
    expect(s.x(74)).toBeLessThan(s.width);
    expect(s.x(0)).toBeGreaterThan(0);
    for (const i of [0, 10.5, 74]) expect(s.index(s.x(i))).toBeCloseTo(i, 9);
  });

  it('keeps the candle under the pointer in place while zooming', () => {
    const s = scale(375);
    const x = 300, before = s.index(x);
    s.zoomAt(x, 2.5);
    expect(s.index(x)).toBeCloseTo(before, 6);
    expect(s.moved).toBe(true);
  });

  it('never zooms past its limits', () => {
    const s = scale(375);
    s.zoomAt(400, 1000);
    expect(s.spacing).toBe(TimeScale.MAX_SPACING);
    s.zoomAt(400, 1e-6);
    expect(s.spacing).toBe(TimeScale.MIN_SPACING);
  });

  it('pans right to show earlier candles, and stops with three still in view', () => {
    const s = scale(375);
    s.zoomAt(400, 4);
    const first = s.visible()[0];
    s.pan(200);
    expect(s.visible()[0]).toBeLessThan(first);
    s.pan(1e7);
    expect(s.visible()[1] - Math.max(0, s.visible()[0])).toBeGreaterThanOrEqual(2);
    s.pan(-1e7);
    expect(s.index(0)).toBeLessThanOrEqual(s.count - 3 + 1);
  });

  it('puts a candle in the middle', () => {
    const s = scale(375);
    s.zoomAt(400, 6);
    s.centre(100);
    expect(s.x(100)).toBeCloseTo(s.width / 2, 6);
  });
});
