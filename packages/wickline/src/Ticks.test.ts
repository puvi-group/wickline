import { describe, expect, it } from 'vitest';
import { minuteOfDay, tickStep, timeTicks } from './Ticks.ts';

const IST_0915 = Date.UTC(2026, 11, 4, 3, 45) / 1000;

describe('time labels', () => {
  it('reads the minute of the day in the chart\'s time zone', () => {
    expect(minuteOfDay('Asia/Kolkata')(IST_0915)).toBe(9 * 60 + 15);
    expect(minuteOfDay('UTC')(IST_0915)).toBe(3 * 60 + 45);
  });

  it('picks the smallest round step that leaves 64 pixels between labels', () => {
    expect(tickStep(20, 5)).toBe(30);
    expect(tickStep(8, 5)).toBe(60);
    expect(tickStep(70, 1)).toBe(1);
    expect(tickStep(0.1, 1)).toBe(240);
  });

  it('labels the candles that start on a round time', () => {
    const times = Array.from({ length: 75 }, (_, i) => IST_0915 + i * 300);
    const at = timeTicks(times, 0, 74, 30, minuteOfDay('Asia/Kolkata'));
    expect(at[0]).toBe(3); // 09:30
    expect(at[1]).toBe(9); // 10:00
    expect(at.every((i) => (i - 3) % 6 === 0)).toBe(true);
  });
});
