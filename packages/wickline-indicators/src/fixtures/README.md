# Worked examples the tests check against

| File | What it is | From |
| --- | --- | --- |
| `cs-atr.csv` | StockCharts ChartSchool's ATR (14) worked example: high, low, close, true range, ATR | StockCharts ChartSchool, as kept in the `ta` library's tests (github.com/bukosabino/ta, `test/data`, MIT) |
| `cs-bbands.csv` | StockCharts ChartSchool's Bollinger Bands (20, 2) worked example | same |
| `cs-rsi.csv`, `cs-macd.csv` | StockCharts' input prices, with values the `ta` library computed itself (averages started from the first price, not seeded with a simple average), so the tests use them only for agreement once the seed has washed out | same |
| `ibm_1999.csv` | IBM's daily prices for 1999 (252 days), the series TA-Lib's regression tests publish expected EMA, RSI and MACD values for | TA-Lib (github.com/TA-Lib/ta-lib, `src/tools/ta_refdata/corpus`, BSD-3-Clause) |
