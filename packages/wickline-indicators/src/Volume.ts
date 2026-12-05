import { NSE, sessionDay, type Session } from './Session.ts';
import { nans, stepper, type Ohlc, type Stream } from './Stream.ts';

/** A candle with the volume traded in it; null or absent where it is not known. */
export type Ohlcv = Ohlc & { volume?: number | null };

/**
 * VWAP, the volume-weighted average price since the session opened: Σ(typical price × volume) / Σ volume,
 * the typical price being (high + low + close) / 3, starting again each session. `sd` is the volume-weighted
 * standard deviation of the typical price about it, √(Σ(v × tp²) / Σv − VWAP²), for bands k of them out.
 * A candle with no volume adds nothing; both are NaN until the session's first candle with some.
 */
export function vwap(b: readonly Ohlcv[], s: Session = NSE): { vwap: number[]; sd: number[] } {
  const out = { vwap: nans(b.length), sd: nans(b.length) };
  let day = NaN, sv = 0, spv = 0, sp2v = 0;
  for (let i = 0; i < b.length; i++) {
    const d = sessionDay(b[i].t, s);
    if (d !== day) { day = d; sv = spv = sp2v = 0; }
    const tp = (b[i].high + b[i].low + b[i].close) / 3, v = b[i].volume ?? 0;
    sv += v; spv += tp * v; sp2v += tp * tp * v;
    if (sv > 0) { const m = spv / sv; out.vwap[i] = m; out.sd[i] = Math.sqrt(Math.max(0, sp2v / sv - m * m)); }
  }
  return out;
}

type VwapState = { day: number; sv: number; spv: number; sp2v: number };
export const vwapStream = (s: Session = NSE): Stream<Ohlcv, { vwap: number; sd: number }> =>
  stepper<VwapState, Ohlcv, { vwap: number; sd: number }>({ day: NaN, sv: 0, spv: 0, sp2v: 0 }, (st, b) => {
    const d = sessionDay(b.t, s), fresh = d !== st.day, tp = (b.high + b.low + b.close) / 3, v = b.volume ?? 0;
    const next = { day: d, sv: (fresh ? 0 : st.sv) + v, spv: (fresh ? 0 : st.spv) + tp * v, sp2v: (fresh ? 0 : st.sp2v) + tp * tp * v };
    if (next.sv <= 0) return [next, { vwap: NaN, sd: NaN }];
    const m = next.spv / next.sv;
    return [next, { vwap: m, sd: Math.sqrt(Math.max(0, next.sp2v / next.sv - m * m)) }];
  });
