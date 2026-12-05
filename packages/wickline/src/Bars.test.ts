import { describe, expect, it } from 'vitest';
import { Bars } from './Bars.ts';

const bar = (time: number, close = 100) => ({ time, open: close - 1, high: close + 2, low: close - 3, close });

describe('Bars', () => {
  it('keeps candles in columns and reads them back', () => {
    const b = new Bars();
    b.set([bar(60), bar(120, 105)]);
    expect(b.length).toBe(2);
    expect(b.at(1)).toEqual(bar(120, 105));
  });

  it('refuses candles out of time order', () => {
    expect(() => new Bars().set([bar(120), bar(60)])).toThrow(/time order/);
    expect(() => new Bars().set([bar(60), bar(60)])).toThrow(/time order/);
  });

  it('replaces the last candle at the same time and adds a later one, past its first capacity', () => {
    const b = new Bars();
    b.set([bar(60)]);
    expect(b.update(bar(60, 99))).toBe('replaced');
    expect(b.close[0]).toBe(99);
    for (let t = 2; t <= 200; t++) expect(b.update(bar(t * 60))).toBe('added');
    expect(b.length).toBe(200);
    expect(b.time[199]).toBe(12_000);
    expect(b.close[0]).toBe(99);
    expect(() => b.update(bar(60))).toThrow(/older/);
  });

  it('places a time between candles, and past either end in steps of the interval', () => {
    const b = new Bars();
    b.set([bar(0), bar(300), bar(900)]); // a gap between 300 and 900
    expect(b.indexOfTime(300, 300)).toBe(1);
    expect(b.indexOfTime(600, 300)).toBe(1.5);
    expect(b.indexOfTime(1500, 300)).toBe(4);
    expect(b.indexOfTime(-300, 300)).toBe(-1);
  });

  it('turns an index back into the same time, between candles and past either end', () => {
    const b = new Bars();
    b.set([bar(0), bar(300), bar(900)]);
    for (const t of [-300, 0, 150, 300, 600, 900, 1500]) expect(b.timeOfIndex(b.indexOfTime(t, 300), 300)).toBe(t);
  });

  it('gives the low and high of a stretch, clamped to the data', () => {
    const b = new Bars();
    b.set([bar(0, 100), bar(60, 110), bar(120, 90)]);
    expect(b.range(0, 1)).toEqual({ min: 97, max: 112 });
    expect(b.range(-5, 99)).toEqual({ min: 87, max: 112 });
    expect(b.range(5, 9)).toBeNull();
  });

  it('finds the candle a moment falls in, and none in a gap or past the data', () => {
    const b = new Bars();
    b.set([{ time: 0, open: 1, high: 1, low: 1, close: 1 }, { time: 60, open: 1, high: 1, low: 1, close: 1 }, { time: 300, open: 1, high: 1, low: 1, close: 1 }]);
    expect(b.holding(0, 60)).toBe(0);
    expect(b.holding(59, 60)).toBe(0);
    expect(b.holding(61, 60)).toBe(1);
    expect(b.holding(150, 60)).toBe(-1);
    expect(b.holding(330, 60)).toBe(2);
    expect(b.holding(360, 60)).toBe(-1);
    expect(b.holding(-5, 60)).toBe(-1);
  });
});
