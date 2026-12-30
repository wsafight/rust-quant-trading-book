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
