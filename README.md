# btc-ledger

[![make.fun · u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/tommy-marpaung5/btc-ledger/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/tommy-marpaung5/btc-ledger/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

A BTC Ledger trading bot for make.fun's "BTC Ledger: Trade 3 Assets, Keep the Most BTC" bounty, $50 in USDC. It starts with 1 BTC of paper money and trades ETH, SOL and RAY against BTC on 15-minute candles.

`main.ts` is a two-speed EMA trend follower: it buys 30% of total holdings when a fast EMA pair (spans 6 and 24 candles) crosses up, and sells everything when a slow EMA pair (spans 12 and 48 candles) crosses down. It keeps an exact BigInt ledger of its balance and positions, mirroring the replay's fill and fee rules, and it is fully deterministic — no clock, no randomness, no network. See [STRATEGY.md](STRATEGY.md) for the full description.

## Practice window

Practice (1–4 Dec 2026, 288 steps): score **0.9859 BTC** (final BTC 1.035, worst drawdown 4.7%), 29 trades. The house momentum baseline scores 0.6209 BTC on the same window (final BTC 0.788, drawdown 21.2%, 440 trades). The bot also held up on stress tests: 0.9046 on the time-reversed window and 1.0237 on a shuffled-returns window.
