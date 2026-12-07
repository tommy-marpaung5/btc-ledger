# Strategy

## Goal

Keep the most BTC: the score is the final BTC times one minus the worst
drawdown, so a strategy must both gain and avoid giving gains back. Every
trade pays 0.3%, and every order fills at the next candle's open — one candle
after the decision — so reacting to a single candle is already too late.

## What the data said

On the practice window (1–4 Dec 2026) all three assets rose 7–10% against
BTC over three days, while single 15-minute candles moved only about 0.35%
and their returns were slightly negatively autocorrelated at one lag. The
house momentum baseline, which buys after an up candle and sells after a down
candle, made 440 trades, paid about 0.23 BTC in fees, finished at 0.788 BTC
and drew down 21.2% — it bought each move after it happened. A trend that
lasts days is worth riding; a single candle is worth ignoring.

## The rule

Per asset, on the log close:

- **Enter:** buy 30% of total holdings when the fast EMA pair crosses up —
  the 6-candle EMA (about 1.5 hours) rises above the 24-candle EMA (about
  6 hours) — and the bot holds none of that asset. Entering on the fast
  pair catches a new trend early.
- **Exit:** sell 100% when the slow EMA pair crosses down — the 12-candle
  EMA falls below the 48-candle EMA (about 12 hours) — and the bot holds
  the asset. Exiting on the slow pair rides out 15-minute noise and only
  leaves once the trend itself has turned.
- **Otherwise hold.** In a flat market the bot stays out and keeps its BTC.

## Ledger and determinism

The bot keeps its own exact ledger in BigInt pBTC: the BTC balance, each
position's quantity, each position's latest close, and the order waiting to
fill. A buy reserves its spend when decided; the fill is applied when the
asset's next line arrives, at that candle's open, with the 0.3% fee. An order
whose asset has no candle at the next step is dropped and a reserved buy
spend is refunded. Total holdings are the tracked balance plus every
position at its latest close. The only floating point is the EMAs, on log
closes. There is no clock, no randomness, no network and no environment
read, so the same lines always produce the same decisions.

## Practice results

Practice window: score 0.9859 BTC, final BTC 1.035, worst drawdown 4.7%,
29 trades — against the momentum baseline's 0.6209. The same rule scored
0.9046 on the time-reversed window (a falling market) and 1.0237 on a
shuffled-returns window, so it is not fitted to one direction of the
practice window. A pure buy-and-hold scored higher on practice (1.05) but
fell to 0.84 on the reversed window; this rule trades a little of the
uptrend gain for protection in a downtrend.
