import { describe, expect, it } from 'vitest';
import atrCsv from './fixtures/cs-atr.csv?raw';
import bbCsv from './fixtures/cs-bbands.csv?raw';
import macdCsv from './fixtures/cs-macd.csv?raw';
import ibmCsv from './fixtures/ibm_1999.csv?raw';
import {
  atr, atrStream, bollinger, bollingerStream, ema, emaStream, macd, macdStream, openingRanges, openingRangeStream, previousDay, previousDayStream,
  rsi, rsiStream, sma, smaStream, supertrend, supertrendStream, type Ohlc, type Ohlcv, type Stream, vwap, vwapStream,
} from './index.ts';

const rows = (t: string) => t.trim().split('\n').filter((l) => !l.startsWith('#')).slice(1).map((l) => l.split(','));
const ibm: Ohlc[] = rows(ibmCsv).map(([d, o, h, l, c]) => ({ t: Date.parse(`${d}T09:15:00+05:30`) / 1000, open: +o, high: +h, low: +l, close: +c }));
const closes = ibm.map((b) => b.close);
const first = (v: readonly number[]) => v.findIndex((x) => !Number.isNaN(x));
/** TA-Lib publishes its expected values cut to 2 or 4 decimals (49.1473 is written 49.14), so they agree within one unit of the last. */
const near = (got: number, want: number, decimals: number) => expect(Math.abs(got - want)).toBeLessThan(10 ** -decimals);

describe("each indicator matches its published worked example", () => {
  it("SMA and EMA: TA-Lib's expected values on IBM 1999 (EMA seeded with the SMA of its first n)", () => {
    const s2 = sma(closes, 2), s30 = sma(closes, 30), e10 = ema(closes, 10), e2 = ema(closes, 2);
    expect([first(s2), first(s30), first(e10), first(e2)]).toEqual([1, 29, 9, 1]);
    near(s2[1], 93.15, 2); near(s2[2], 94.59, 2); near(s2[3], 94.73, 2);
    near(s30[29], 90.42, 2); near(s30[30], 90.21, 2); near(s30[31], 89.96, 2);
    near(e10[9], 93.22, 2); near(e10[10], 93.75, 2); near(e10[29], 86.46, 2); near(e10[251], 108.97, 2);
    near(e2[1], 93.15, 2); near(e2[2], 93.96, 2);
  });

  it("RSI: TA-Lib's expected values on IBM 1999, Wilder's smoothing", () => {
    const r = rsi(closes, 14);
    expect(first(r)).toBe(14);
    near(r[14], 49.14, 2); near(r[15], 52.32, 2); near(r[16], 46.07, 2); near(r[251], 49.63, 2);
  });

  it("ATR: StockCharts ChartSchool's worked example (14), the first ATR the mean of 14 true ranges", () => {
    const x = rows(atrCsv), a = atr(x.map(([, h, l, c], i) => ({ t: i, open: 0, high: +h, low: +l, close: +c })), 14);
    expect(first(a)).toBe(13);
    for (let i = 13; i < x.length; i++) expect(Math.abs(a[i] - +x[i][5])).toBeLessThan(1e-8);
  });

  it("Bollinger Bands: StockCharts ChartSchool's worked example (20, 2), population standard deviation", () => {
    const x = rows(bbCsv), b = bollinger(x.map((r) => +r[1]), 20, 2);
    expect(first(b.middle)).toBe(19);
    for (let i = 19; i < x.length; i++) {
      expect(Math.abs(b.middle[i] - +x[i][2])).toBeLessThan(1e-5);
      expect(Math.abs(b.upper[i] - +x[i][4])).toBeLessThan(1e-5);
      expect(Math.abs(b.lower[i] - +x[i][5])).toBeLessThan(1e-5);
    }
  });

  it("MACD: EMA 12 − EMA 26 and its EMA 9; TA-Lib's −1.9738 is the same rule with its 12 started at the 26's first bar", () => {
    const m = macd(closes), e12 = ema(closes, 12), e26 = ema(closes, 26);
    expect(first(m.macd)).toBe(25);
    expect(first(m.signal)).toBe(33);
    expect(m.macd[40]).toBe(e12[40] - e26[40]);
    expect(m.histogram[40]).toBe(m.macd[40] - m.signal[40]);
    // TA-Lib seeds its fast EMA over bars 14 to 25, so both EMAs start together; the same EMAs, started there, give its published numbers.
    const f = ema(closes.slice(14), 12), line = closes.map((_, i) => (i >= 25 ? f[i - 14] - e26[i] : NaN)), sig = ema(line, 9);
    near(line[33], -1.9738, 4); near(sig[33], -2.7071, 4);
  });

  it("MACD agrees with the ta library's series on StockCharts' prices once the different seeds have washed out", () => {
    const x = rows(macdCsv), m = macd(x.map((r) => +r[1]));
    for (const r of x.slice(-5).map((_, k) => x.length - 5 + k)) {
      expect(Math.abs(m.macd[r] - +x[r][4])).toBeLessThan(2e-3);
      expect(Math.abs(m.signal[r] - +x[r][5])).toBeLessThan(2e-3);
    }
  });
});

/** NaN-aware closeness, for a stream against its whole-history function. */
const same = (a: number, b: number) => (Number.isNaN(a) ? expect(b).toBeNaN() : expect(Math.abs(a - b)).toBeLessThan(1e-8 * Math.max(1, Math.abs(b))));

/**
 * Runs a stream as a live chart feeds it: each candle opens at another value, is updated twice while it
 * forms, and closes on its own value. What comes out at each close must be the whole history's value.
 */
function live<I, O>(s: Stream<I, O>, xs: readonly I[], wobble: (x: I, k: number) => I): O[] {
  return xs.map((x) => { s.push(wobble(x, 1)); s.update(wobble(x, 2)); s.update(wobble(x, 3)); return s.update(x); });
}
const wobbleN = (x: number, k: number) => x * (1 + 0.003 * k);
const wobbleB = (b: Ohlc, k: number): Ohlc => ({ ...b, high: b.high * (1 + 0.002 * k), low: b.low * (1 - 0.002 * k), close: b.close * (1 + 0.003 * k) });

describe('streaming equals whole history, pushed straight or with a forming candle updated', () => {
  const check = <I,>(name: string, xs: readonly I[], make: () => Stream<I, number>, whole: number[], wobble: (x: I, k: number) => I) => it(name, () => {
    const straight = make();
    xs.forEach((x, i) => same(straight.push(x), whole[i]));
    live(make(), xs, wobble).forEach((v, i) => same(v, whole[i]));
  });
  check('SMA', closes, () => smaStream(20), sma(closes, 20), wobbleN);
  check('EMA', closes, () => emaStream(9), ema(closes, 9), wobbleN);
  check('RSI', closes, () => rsiStream(14), rsi(closes, 14), wobbleN);
  check('ATR', ibm, () => atrStream(14), atr(ibm, 14), wobbleB);

  it('Bollinger Bands, MACD and Supertrend, every output', () => {
    const bb = bollinger(closes), md = macd(closes), st = supertrend(ibm, 10, 3);
    live(bollingerStream(), closes, wobbleN).forEach((v, i) => { same(v.middle, bb.middle[i]); same(v.upper, bb.upper[i]); same(v.lower, bb.lower[i]); });
    live(macdStream(), closes, wobbleN).forEach((v, i) => { same(v.macd, md.macd[i]); same(v.signal, md.signal[i]); same(v.histogram, md.histogram[i]); });
    live(supertrendStream(10, 3), ibm, wobbleB).forEach((v, i) => { same(v.line, st.line[i]); expect(v.dir).toBe(st.dir[i]); });
    // The trend flips both ways over the year, so both sides are exercised.
    expect(new Set(st.dir.slice(10))).toEqual(new Set([1, -1]));
  });
});

/** Two NSE sessions of five-minute candles, from 09:15. */
const day = (date: string, base: number): Ohlc[] => Array.from({ length: 75 }, (_, k) => {
  const c = base + Math.sin(k / 5) * 20 + k;
  return { t: Date.parse(`${date}T09:15:00+05:30`) / 1000 + k * 300, open: c - 1, high: c + 4, low: c - 4, close: c };
});
const twoDays = [...day('2026-12-03', 25_000), ...day('2026-12-04', 25_100)];

describe('session levels', () => {
  it("gives each candle yesterday's high, low and close, none on the first day", () => {
    const p = previousDay(twoDays), y = twoDays.slice(0, 75);
    expect(p.high[74]).toBeNaN();
    expect([p.high[75], p.low[75], p.close[75]]).toEqual([Math.max(...y.map((b) => b.high)), Math.min(...y.map((b) => b.low)), y[74].close]);
    expect(p.close[149]).toBe(y[74].close);
  });

  it('gives the opening range from the first candle after its 15 minutes, each day afresh', () => {
    const o = openingRanges(twoDays, 15), d2 = twoDays.slice(75, 78);
    expect([o.high[2], o.high[77]]).toEqual([NaN, NaN]);
    expect([o.high[78], o.low[78]]).toEqual([Math.max(...d2.map((b) => b.high)), Math.min(...d2.map((b) => b.low))]);
    expect(o.high[3]).not.toBe(o.high[78]);
  });

  it('streams the same levels', () => {
    const p = previousDay(twoDays), o = openingRanges(twoDays, 15);
    live(previousDayStream(), twoDays, wobbleB).forEach((v, i) => { same(v.high, p.high[i]); same(v.low, p.low[i]); same(v.close, p.close[i]); });
    live(openingRangeStream(15), twoDays, wobbleB).forEach((v, i) => { same(v.high, o.high[i]); same(v.low, o.low[i]); });
  });
});

describe('VWAP', () => {
  // TA-Lib has no VWAP, so a worked example by hand. Typical prices (H + L + C) / 3: 101, 103, 102.
  // VWAP: 101 after the first; (101×100 + 103×300) / 400 = 102.5; (10100 + 30900 + 102×100) / 500 = 102.4.
  // Σv·tp² / Σv − VWAP² for the second: (100×10201 + 300×10609) / 400 − 102.5² = 10507 − 10506.25 = 0.75.
  const t0 = Date.parse('2026-12-07T09:15:00+05:30') / 1000;
  const bars: Ohlcv[] = [
    { t: t0, open: 100, high: 102, low: 100, close: 101, volume: 100 },
    { t: t0 + 60, open: 101, high: 104, low: 102, close: 103, volume: 300 },
    { t: t0 + 120, open: 103, high: 103, low: 101, close: 102, volume: 100 },
  ];

  it('is the volume-weighted typical price since the open, with its weighted standard deviation', () => {
    const v = vwap(bars);
    same(v.vwap[0], 101); same(v.vwap[1], 102.5); same(v.vwap[2], 102.4);
    same(v.sd[0], 0); same(v.sd[1], Math.sqrt(0.75));
    // (100×10201 + 300×10609 + 100×10404) / 500 − 102.4² = 10486.4 − 10485.76 = 0.64
    same(v.sd[2], 0.8);
  });

  it('starts again each session, waits for the first candle with volume, and lets one without add nothing', () => {
    const next = Date.parse('2026-12-08T09:15:00+05:30') / 1000;
    const v = vwap([...bars, { t: next, open: 1, high: 1, low: 1, close: 1, volume: null }, { t: next + 60, open: 200, high: 201, low: 199, close: 200, volume: 50 }, { t: next + 120, open: 200, high: 300, low: 300, close: 300 }]);
    expect(v.vwap[3]).toBeNaN();
    same(v.vwap[4], 200); same(v.vwap[5], 200);
  });

  it('streams the same', () => {
    const two = [...twoDays.map((b, i) => ({ ...b, volume: 1_000 + (i % 7) * 250 }))];
    const whole = vwap(two);
    const wobbleV = (b: Ohlcv, k: number): Ohlcv => ({ ...wobbleB(b, k), volume: (b.volume ?? 0) * (1 + 0.1 * k) });
    live(vwapStream(), two, wobbleV).forEach((x, i) => { same(x.vwap, whole.vwap[i]); same(x.sd, whole.sd[i]); });
  });
});
