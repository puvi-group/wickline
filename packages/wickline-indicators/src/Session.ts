import { nans, stepper, type Ohlc, type Stream } from './Stream.ts';

/**
 * Levels that belong to a trading session: the previous session's high, low and close, and the
 * opening range. A session is its time zone's offset from UTC and the minute of the day it opens;
 * NSE (09:15 India time, UTC+5:30 all year) is the default.
 */
export type Session = { offset: number; open: number };
export const NSE: Session = { offset: 330, open: 9 * 60 + 15 };

/** Minutes since the session opened for a moment in seconds (negative before the open). */
export const sessionMinute = (t: number, s: Session = NSE): number => (((Math.floor(t / 60) + s.offset) % 1440) + 1440) % 1440 - s.open;
/** The session's day for a moment, as a day number (days since 1 January 1970 in the session's zone). */
export const sessionDay = (t: number, s: Session = NSE): number => Math.floor((Math.floor(t / 60) + s.offset) / 1440);

/** One-minute candles grouped into `n` minutes on the session's grid (09:15, 09:20, ...). */
export function group(minutes1: readonly Ohlc[], n: number, s: Session = NSE): Ohlc[] {
  if (n === 1) return minutes1.map((b) => ({ ...b }));
  const out: Ohlc[] = [];
  for (const b of minutes1) {
    const slot = b.t - (((sessionMinute(b.t, s) % n) + n) % n) * 60, last = out[out.length - 1];
    if (last && last.t === slot) { last.high = Math.max(last.high, b.high); last.low = Math.min(last.low, b.low); last.close = b.close; }
    else out.push({ t: slot, open: b.open, high: b.high, low: b.low, close: b.close });
  }
  return out;
}

/** One session's first `count` candles of `base` minutes (15 one-minute or 3 five-minute ones); null until they have all come. `ends` is in seconds. */
export function openingRange(candles: readonly Ohlc[], count: number, base = 1): { high: number; low: number; ends: number } | null {
  if (candles.length < count) return null;
  const first = candles.slice(0, count);
  return { high: Math.max(...first.map((b) => b.high)), low: Math.min(...first.map((b) => b.low)), ends: first[first.length - 1].t + base * 60 };
}

export type Levels = { high: number; low: number; close: number };

/** For each candle, the previous session's high, low and close; NaN through the first session. */
export function previousDay(b: readonly Ohlc[], s: Session = NSE): { high: number[]; low: number[]; close: number[] } {
  const high = nans(b.length), low = nans(b.length), close = nans(b.length);
  let day = NaN, today: Levels | null = null, prev: Levels | null = null;
  for (let i = 0; i < b.length; i++) {
    const d = sessionDay(b[i].t, s);
    if (d !== day) { prev = today; today = { high: b[i].high, low: b[i].low, close: b[i].close }; day = d; }
    else today = { high: Math.max(today!.high, b[i].high), low: Math.min(today!.low, b[i].low), close: b[i].close };
    if (prev) { high[i] = prev.high; low[i] = prev.low; close[i] = prev.close; }
  }
  return { high, low, close };
}

const NONE: Levels = { high: NaN, low: NaN, close: NaN };
type DayState = { day: number; today: Levels | null; prev: Levels | null };
export const previousDayStream = (s: Session = NSE): Stream<Ohlc, Levels> => stepper<DayState, Ohlc, Levels>({ day: NaN, today: null, prev: null }, (st, b) => {
  const d = sessionDay(b.t, s);
  const next = d !== st.day
    ? { day: d, prev: st.today, today: { high: b.high, low: b.low, close: b.close } }
    : { day: d, prev: st.prev, today: { high: Math.max(st.today!.high, b.high), low: Math.min(st.today!.low, b.low), close: b.close } };
  return [next, next.prev ?? NONE];
});

/**
 * For each candle, the high and low of its session's first `minutes` minutes, from the first candle that
 * starts after them; NaN before (the range is still forming). Candles must sit on the session's grid.
 */
export function openingRanges(b: readonly Ohlc[], minutes = 15, s: Session = NSE): { high: number[]; low: number[] } {
  const high = nans(b.length), low = nans(b.length);
  let day = NaN, hi = -Infinity, lo = Infinity;
  for (let i = 0; i < b.length; i++) {
    const d = sessionDay(b[i].t, s), m = sessionMinute(b[i].t, s);
    if (d !== day) { day = d; hi = -Infinity; lo = Infinity; }
    if (m >= 0 && m < minutes) { hi = Math.max(hi, b[i].high); lo = Math.min(lo, b[i].low); }
    else if (m >= minutes && hi > -Infinity) { high[i] = hi; low[i] = lo; }
  }
  return { high, low };
}

type OrState = { day: number; hi: number; lo: number };
export const openingRangeStream = (minutes = 15, s: Session = NSE): Stream<Ohlc, { high: number; low: number }> =>
  stepper<OrState, Ohlc, { high: number; low: number }>({ day: NaN, hi: -Infinity, lo: Infinity }, (st, b) => {
    const d = sessionDay(b.t, s), m = sessionMinute(b.t, s), fresh = d !== st.day;
    const hi = fresh ? -Infinity : st.hi, lo = fresh ? Infinity : st.lo;
    if (m >= 0 && m < minutes) return [{ day: d, hi: Math.max(hi, b.high), lo: Math.min(lo, b.low) }, { high: NaN, low: NaN }];
    return [{ day: d, hi, lo }, m >= minutes && hi > -Infinity ? { high: hi, low: lo } : { high: NaN, low: NaN }];
  });
