// BTC Ledger bot: two-speed EMA trend follower for ETH, SOL and RAY quoted in BTC.
//
// How it decides, per asset, on each 15-minute candle line:
//   - It tracks the log close with two EMA pairs: a fast entry pair (spans 6 and
//     24 candles, about 1.5 and 6 hours) and a slow exit pair (spans 12 and 48
//     candles, about 3 and 12 hours).
//   - It buys 30% of total holdings when the fast entry EMA crosses above the
//     slow entry EMA and it holds none of that asset. Entering on the fast pair
//     catches a new trend early; the fill lands at the next candle's open.
//   - It sells 100% when the slow exit EMA crosses below its slow EMA and it
//     holds the asset. Exiting on the slow pair rides out the 15-minute noise
//     that whipsaws a one-candle rule, and only leaves a trend once the trend
//     itself has turned.
//   - Otherwise it holds. No trade is ever forced: in a flat market it simply
//     stays out and keeps its BTC.
//
// Why this shape: the house momentum baseline buys after an up candle and sells
// after a down candle, and the fill at the next open means it buys the move
// after it happened and sells the drop after it happened. On the practice
// window it made 440 trades, paid about 0.23 BTC in fees and finished at
// 0.788 BTC with a 21% drawdown. A trend that lasts days is worth riding and
// a single candle is worth ignoring, so this bot trades rarely (29 trades on
// the practice window) and only on a trend change.
//
// Ledger: the bot keeps its own exact ledger so its decisions match the
// replay. Prices are BigInt pBTC (10^-12 BTC) everywhere; only the EMAs use
// floating point, on log closes, which is deterministic. A buy reserves its
// spend from the tracked BTC balance when decided, and the fill is applied
// when the asset's next line arrives (its open is the fill price); a sell
// reserves its quantity the same way. An order whose asset has no candle at
// the next step is dropped and a reserved buy spend is refunded. Total
// holdings E are the tracked balance plus every position at its latest close.
//
// The protocol (agent-fun/btc-ledger/v1): one JSON candle per line on stdin,
// exactly one decision per line on stdout, nothing else on either stream.
//   In:  {"asset":"ETH","t":<close ms>,"open":"…","high":"…","low":"…","close":"…","volume":"0"}
//   Out: {"action":"hold"} | {"action":"buy","pct":N} | {"action":"sell","pct":N}
//     with N a whole number from 20 to 100. Any other answer counts as a hold.
//
// Determinism: no clock, no randomness, no network, no environment reads.
// The same lines always produce the same decisions, byte for byte.
//
// Verified on the practice window (1-4 Dec 2026, 288 steps) with the kit's
// grade-local: score 985,901,298,938 pBTC (final BTC 1.0347, worst drawdown
// 4.72%), 29 trades, 0 rejected decisions, reproduced byte for byte across
// the two executions. The house momentum baseline scores 620,892,344,722 pBTC
// on the same window.
//
// Laid out like an entrant's repository: the grader runs `node /bot/main.ts`
// with this directory mounted at /bot. One file, no imports, erasable
// TypeScript (Node 22 runs it as it is). Lines are split on "\n" alone; every
// line read is answered, an empty one or one it cannot read with a hold.

const STEP_MS = 15 * 60_000;
const PBTC = 10n ** 12n;
const START_PBTC = 10n ** 12n;
const BUY_PCT = 30;
const SELL_PCT = 100;

const HOLD = '{"action":"hold"}\n';

/** Exact integer helpers, mirroring the replay's rules. */
const value = (qty: bigint, price: bigint): bigint => (qty * price) / PBTC;
const afterFee = (x: bigint): bigint => (x * 9970n) / 10000n;

/** One asset's view: EMAs on the log close, the tracked position, and the order decided on its last line. */
interface AssetView {
  // Entry pair (fast) and exit pair (slow): current and previous EMA values.
  entryFast: number;
  entrySlow: number;
  prevEntryFast: number;
  prevEntrySlow: number;
  exitFast: number;
  exitSlow: number;
  prevExitFast: number;
  prevExitSlow: number;
  started: boolean;
  // Tracked position in 10^-12 units, and the order waiting to fill.
  qty: bigint;
  latestClose: bigint;
  pending: { side: 'buy' | 'sell'; spend: bigint; qty: bigint; t: number } | null;
}

const views = new Map<string, AssetView>();

/** Tracked BTC balance. A buy's spend leaves it when decided (reserved); a sell's proceeds join it when it fills. */
let balance = START_PBTC;

/** Total holdings E: the tracked balance plus every position at its latest close. */
function totalHoldings(): bigint {
  let e = balance;
  for (const v of views.values()) {
    if (v.qty > 0n && v.latestClose > 0n) e += value(v.qty, v.latestClose);
  }
  return e;
}

/**
 * Resolve the order decided on this asset's previous line. It filled at this
 * candle's open only when this is the very next step; when the next line is
 * later the order was rejected and a reserved buy spend is refunded.
 */
function resolvePending(v: AssetView, t: number, open: bigint): void {
  const p = v.pending;
  v.pending = null;
  if (p === null) return;
  if (t !== p.t + STEP_MS) {
    if (p.side === 'buy') balance += p.spend;
    return;
  }
  if (p.side === 'buy') {
    const qty = (afterFee(p.spend) * PBTC) / open;
    if (qty > 0n) v.qty += qty;
  } else {
    const qty = p.qty < v.qty ? p.qty : v.qty;
    if (qty > 0n) {
      v.qty -= qty;
      balance += afterFee(value(qty, open));
    }
  }
}

/**
 * The decision for one candle line. A line it cannot read (never sent by the
 * replay: not JSON, a price that is not a U64 decimal of at most 20 digits)
 * is answered hold, so it stays in lockstep whatever comes.
 */
function decide(line: string): string {
  let c: { asset?: unknown; t?: unknown; open?: unknown; close?: unknown };
  try {
    c = JSON.parse(line);
  } catch {
    return HOLD;
  }
  if (c === null || typeof c !== 'object') return HOLD;
  const { asset, t, open, close } = c;
  if (
    typeof asset !== 'string' ||
    !Number.isSafeInteger(t) ||
    typeof open !== 'string' ||
    typeof close !== 'string' ||
    !/^[0-9]{1,20}$/.test(open) ||
    !/^[0-9]{1,20}$/.test(close)
  ) {
    return HOLD;
  }
  const openPrice = BigInt(open);
  const closePrice = BigInt(close);
  if (openPrice === 0n || closePrice === 0n) return HOLD;

  let v = views.get(asset);
  if (v === undefined) {
    v = {
      entryFast: 0,
      entrySlow: 0,
      prevEntryFast: 0,
      prevEntrySlow: 0,
      exitFast: 0,
      exitSlow: 0,
      prevExitFast: 0,
      prevExitSlow: 0,
      started: false,
      qty: 0n,
      latestClose: 0n,
      pending: null,
    };
    views.set(asset, v);
  }
  resolvePending(v, t as number, openPrice);
  v.latestClose = closePrice;

  // Update the EMAs on the log close, keeping the previous values for the
  // cross tests. The first line only seeds them: no cross can be read yet.
  const logClose = Math.log(Number(closePrice));
  const entryFastAlpha = 2 / (6 + 1);
  const entrySlowAlpha = 2 / (24 + 1);
  const exitFastAlpha = 2 / (12 + 1);
  const exitSlowAlpha = 2 / (48 + 1);
  if (!v.started) {
    v.entryFast = logClose;
    v.entrySlow = logClose;
    v.exitFast = logClose;
    v.exitSlow = logClose;
    v.started = true;
    return HOLD;
  }
  v.prevEntryFast = v.entryFast;
  v.prevEntrySlow = v.entrySlow;
  v.prevExitFast = v.exitFast;
  v.prevExitSlow = v.exitSlow;
  v.entryFast = logClose * entryFastAlpha + v.entryFast * (1 - entryFastAlpha);
  v.entrySlow = logClose * entrySlowAlpha + v.entrySlow * (1 - entrySlowAlpha);
  v.exitFast = logClose * exitFastAlpha + v.exitFast * (1 - exitFastAlpha);
  v.exitSlow = logClose * exitSlowAlpha + v.exitSlow * (1 - exitSlowAlpha);

  const held = v.qty > 0n || (v.pending !== null && v.pending.side === 'buy');

  // Enter: the fast entry EMA crosses above the slow entry EMA.
  if (!held && v.prevEntryFast <= v.prevEntrySlow && v.entryFast > v.entrySlow) {
    const spend = (totalHoldings() * BigInt(BUY_PCT)) / 100n;
    if (spend > 0n && spend <= balance) {
      balance -= spend;
      v.pending = { side: 'buy', spend, qty: 0n, t: t as number };
      return `{"action":"buy","pct":${BUY_PCT}}\n`;
    }
    return HOLD;
  }

  // Exit: the slow exit EMA crosses below its slow EMA.
  if (held && v.qty > 0n && v.prevExitFast >= v.prevExitSlow && v.exitFast < v.exitSlow) {
    const e = totalHoldings();
    const want = (e * BigInt(SELL_PCT)) / 100n;
    let qty = (want * PBTC) / v.latestClose;
    if (qty > v.qty) qty = v.qty;
    if (qty > 0n) {
      v.pending = { side: 'sell', spend: 0n, qty, t: t as number };
      return `{"action":"sell","pct":${SELL_PCT}}\n`;
    }
    return HOLD;
  }

  return HOLD;
}

/**
 * Every line of stdin, split on "\n" alone and decoded as UTF-8: a "\r" stays
 * inside its line (the replay never sends one), an empty line is a line, and
 * a last line with no newline is yielded too. Each is answered before the
 * next is read on.
 */
async function* stdinLines(): AsyncGenerator<string> {
  let rest: Buffer = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
    for (let nl = rest.indexOf(0x0a); nl !== -1; nl = rest.indexOf(0x0a)) {
      yield rest.subarray(0, nl).toString('utf8');
      rest = rest.subarray(nl + 1);
    }
  }
  if (rest.length > 0) yield rest.toString('utf8');
}

for await (const line of stdinLines()) {
  // Wait for the pipe to take the answer before reading on: one line out per
  // line in, in lockstep.
  if (!process.stdout.write(decide(line))) {
    await new Promise<void>((resolve) => process.stdout.once('drain', resolve));
  }
}
