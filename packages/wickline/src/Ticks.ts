/**
 * Labels on the time scale: a step in minutes from 1 up to 4 hours, the smallest that leaves 64 pixels
 * between labels, placed on candles that start on a round time in the chart's time zone (09:30, 10:00).
 */

const STEPS = [1, 5, 10, 15, 30, 60, 120, 240];

export function tickStep(spacing: number, intervalMinutes: number): number {
  return STEPS.find((m) => m % intervalMinutes === 0 && (m / intervalMinutes) * spacing >= 64) ?? STEPS[STEPS.length - 1];
}

/** The minute of the day (0 to 1439) of a time in seconds, in `timeZone`, through the browser's own time zone data. */
export function minuteOfDay(timeZone: string): (t: number) => number {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return (t) => {
    const [h, m] = f.format(new Date(t * 1000)).split(':').map(Number);
    return h * 60 + m;
  };
}

/** The candles from i0 to i1 that get a label. */
export function timeTicks(times: ArrayLike<number>, i0: number, i1: number, step: number, minute: (t: number) => number): number[] {
  const out: number[] = [];
  for (let i = Math.max(0, i0); i <= Math.min(times.length - 1, i1); i++) if (minute(times[i]) % step === 0) out.push(i);
  return out;
}
