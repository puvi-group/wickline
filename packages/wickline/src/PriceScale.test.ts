import { describe, expect, it } from 'vitest';
import { niceStep, padded, PriceScale, withHeadroom } from './PriceScale.ts';

describe('niceStep', () => {
  it('rounds to 1, 2 or 5 times a power of ten', () => {
    expect(niceStep(300, 10)).toBe(50);
    expect(niceStep(100, 4)).toBe(20);
    expect(niceStep(1, 10)).toBe(0.1);
    expect(niceStep(0.07, 7)).toBeCloseTo(0.01, 12);
  });
});

describe('padded', () => {
  it('adds room above and below, and gives a flat or missing range some height', () => {
    expect(padded(100, 200, 0.1)).toEqual({ min: 90, max: 210 });
    const flat = padded(26_000, 26_000, 0.1);
    expect(flat.max - flat.min).toBeGreaterThan(0);
    expect(padded(Infinity, -Infinity, 0.1)).toEqual({ min: 0, max: 1 });
  });
});

describe('PriceScale', () => {
  it('maps price to y and back, higher prices higher up', () => {
    const s = new PriceScale();
    s.top = 10; s.height = 200; s.setRange({ min: 100, max: 200 });
    expect(s.y(200)).toBe(10);
    expect(s.y(100)).toBe(210);
    expect(s.value(s.y(137.5))).toBeCloseTo(137.5, 9);
  });

  it('labels round prices about every 44 pixels', () => {
    const s = new PriceScale();
    s.height = 440; s.setRange({ min: 25_990, max: 26_310 });
    const t = s.ticks();
    expect(t[0]).toBe(26_000);
    expect(t[1] - t[0]).toBe(50);
    expect(t[t.length - 1]).toBe(26_300);
  });

  it('keeps a dragged range until it is reset', () => {
    const s = new PriceScale();
    s.zoom({ min: 100, max: 200 }, 2);
    s.setRange({ min: 0, max: 1 });
    expect([s.min, s.max]).toEqual([50, 250]);
    s.manual = null;
    s.setRange({ min: 0, max: 1 });
    expect([s.min, s.max]).toEqual([0, 1]);
  });
});

describe('withHeadroom', () => {
  it("keeps the given pixels clear above the old top, so a legend there covers no line", () => {
    const r = withHeadroom({ min: 0, max: 100 }, 25, 125);
    expect(r).toEqual({ min: 0, max: 125 });
    const s = new PriceScale(); s.top = 0; s.height = 125; s.setRange(r);
    expect(s.y(100)).toBeCloseTo(25, 6);
  });

  it('gives at most half the pane, and nothing for no room', () => {
    expect(withHeadroom({ min: 0, max: 100 }, 80, 100)).toEqual({ min: 0, max: 200 });
    expect(withHeadroom({ min: 0, max: 100 }, 0, 100)).toEqual({ min: 0, max: 100 });
  });
});
