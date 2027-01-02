//! Reference checks for browser exercises, using only the crate's public API.
use quant_engine::domain::{ExecutionKey, PriceTicks, QtyLots, Side};
use quant_engine::ledger::{ApplyOutcome, Fill, Ledger, LedgerError, Rational};
use quant_engine::portfolio::portfolio_vol_uniform_corr;
use quant_engine::trend::{Crossover, INITIAL, SAMPLE, Signal, performance, prices, replay};

#[test]
fn audit_matches_the_six_receipts() {
    let mut book = Ledger::new(100_000);
    let mark = PriceTicks::new(100).unwrap();
    #[derive(serde::Deserialize)]
    #[serde(deny_unknown_fields, rename_all = "camelCase")]
    struct Receipt<'a> {
        id: &'a str,
        lots: i64,
        price: i64,
        fee: i128,
        equity_at100: i128,
    }
    let receipts: [Receipt; 6] =
        serde_json::from_str(include_str!("../fixtures/ledger.json")).unwrap();
    for Receipt {
        id,
        lots,
        price,
        fee,
        equity_at100: equity,
    } in receipts
    {
        let before = book.snapshot();
        let result = book.apply_fill(Fill {
            key: ExecutionKey::try_new("SIM", "paper", "ABC", id).unwrap(),
            side: if lots > 0 { Side::Buy } else { Side::Sell },
            qty: QtyLots::new(lots.abs()).unwrap(),
            price: PriceTicks::new(price).unwrap(),
            fee_quote: fee,
        });
        match (id, before.execution_count) {
            ("A", 3) => assert_eq!(result, Ok(ApplyOutcome::Duplicate)),
            ("B", 3) => assert!(matches!(result, Err(LedgerError::ConflictingExecution(_)))),
            _ => assert_eq!(result, Ok(ApplyOutcome::Applied)),
        }
        if result != Ok(ApplyOutcome::Applied) {
            assert_eq!(book.snapshot(), before);
        }
        assert_eq!(book.equity_quote(mark), Ok(equity));
        assert_eq!(book.verify_equity_identity(mark), Ok(true));
    }
    let end = book.snapshot();
    assert_eq!((end.position_lots, end.fees_quote), (-3, 9));
    assert_eq!(end.realized_price_pnl_quote, Rational::from_integer(50));
    assert_eq!(
        book.equity_quote(PriceTicks::new(106).unwrap()),
        Ok(100_029)
    );
}

struct Cash;
impl Signal for Cash {
    fn long(&self, _: &[PriceTicks]) -> bool {
        false
    }
}

// replay already withholds today's close. Withhold one *more* for the stress run.
struct ExtraDay(Crossover);
impl Signal for ExtraDay {
    fn long(&self, history: &[PriceTicks]) -> bool {
        history
            .split_last()
            .is_some_and(|(_, past)| self.0.long(past))
    }
}

#[test]
fn compare_with_cash_and_delayed_entry() {
    let series = prices(SAMPLE).unwrap();
    let cash = replay(&series, &Cash, 10).unwrap();
    assert!(
        cash.iter()
            .all(|r| r.equity == INITIAL && !r.long && r.fee == 0)
    );
    let signal = Crossover::new(2, 5).unwrap();
    let original = replay(&series, &signal, 10).unwrap();
    let delayed = replay(&series, &ExtraDay(signal), 10).unwrap();
    assert_eq!(delayed.iter().find(|r| r.long).unwrap().day, 7);
    assert!(
        original
            .iter()
            .zip(&delayed[1..])
            .all(|(a, b)| a.long == b.long)
    );
    assert_eq!(delayed[6].fee, 1100);
    assert_eq!(performance(&cash).unwrap().net_pnl, 0);
}

#[test]
fn etf_grid_minimizes_volatility_under_cap() {
    let mut best = (f64::INFINITY, [0; 3]);
    for stock in (0..=60).step_by(5) {
        for bond in (0..=60).step_by(5) {
            let weights = [stock, bond, 100 - stock - bond];
            if !(0..=60).contains(&weights[2]) {
                continue;
            }
            let risk = portfolio_vol_uniform_corr(
                weights.map(|x| f64::from(x) / 100.),
                [0.2, 0.06, 0.15],
                0.15,
            )
            .unwrap();
            if risk < best.0 {
                best = (risk, weights);
            }
        }
    }
    assert_eq!(best.1, [15, 60, 25]);
}
