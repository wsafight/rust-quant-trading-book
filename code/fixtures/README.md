# Frozen venue contract fixtures

The Binance Spot files are synthetic values shaped like the public depth snapshot and `depthUpdate` schemas. They are deterministic contract-test inputs, not captured market data and not evidence of current exchange rules.

Schema reference: <https://developers.binance.com/docs/binance-spot-api-docs/web-socket-streams#diff-depth-stream>

- Fixture version: `1`
- Created: `2026-09-02`
- Instrument scale used by the example: price `2`, quantity `2`
- Credentials: none

## trend.csv (v1)

A hand-written series of 24 synthetic sessions, not a security's return history.
`day` is a consecutive, one-based session index, not a calendar date. `close` is a
strictly positive integer in cash units. No splits, distributions or missing sessions.
The close of session t can first affect a fill at the close of t+1. The browser
and Rust walkthroughs use this same file. Never interpret these results as forecasts.

The header is exactly `day,close`. Expect 24 unquoted rows, `1,100` through
`24,99`. Use ASCII decimal digits without signs, spaces or leading zeros.
The Rust parser accepts variable lengths; `trend_report --baseline` checks the
entire v1 sequence. Do not silently replace v1. A new version needs a new label,
expected rows, split, first/last prices, replay assertions, report examples and
reveal key. Run `pnpm check:study`, both test suites and the browser smoke test.

## ledger.json (v1)

Six synthetic executions for a single simulated venue/account/instrument.
`id` is scoped to that tuple, `lots` is signed (positive buys), `price` and
nonnegative `fee` use whole quote units. `equityAt100` is the expected balance
at mark 100, starting from 100000 cash and zero position. A repeats verbatim;
the second B changes price and must be quarantined. Neither changes balances.
Both the browser project and `code/tests/project_workbook.rs` read this file.
