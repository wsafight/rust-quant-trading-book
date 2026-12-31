#[test]
fn fractional_cost_and_failure_atomicity() {
    let mut ledger = PositionLedger::default();
    let buy = FillEvent {
        fill_id: 1,
        signed_qty: 1,
        price_ticks: 100,
        fee_ticks: 0,
    };
    ledger.apply_fill(buy).unwrap();
    assert!(ledger.apply_fill(buy).unwrap().is_none());
    assert!(
        ledger
            .apply_fill(FillEvent {
                price_ticks: 105,
                ..buy
            })
            .is_err()
    );
    ledger
        .apply_fill(FillEvent {
            fill_id: 2,
            price_ticks: 101,
            ..buy
        })
        .unwrap();
    let sell = FillEvent {
        fill_id: 3,
        signed_qty: -1,
        price_ticks: 101,
        ..buy
    };
    ledger.apply_fill(sell).unwrap();
    assert_eq!(ledger.realized(), Some((1, 2)));
    ledger.apply_fill(FillEvent { fill_id: 4, ..sell }).unwrap();
    assert_eq!(ledger.realized(), Some((1, 1)));
    ledger.cash_ticks = i128::MIN;
    assert!(ledger.apply_fill(FillEvent { fill_id: 5, ..buy }).is_err());
    assert_eq!(
        (ledger.net_qty, ledger.open_cost, ledger.journal.len()),
        (0, None, 4)
    );
    assert_eq!(ledger.applied_fills.len(), 4);
}

#[test]
fn losing_trade_keeps_positive_denominator_and_rejects_negative_fee() {
    let mut ledger = PositionLedger::default();
    let buy = FillEvent {
        fill_id: 1,
        signed_qty: 1,
        price_ticks: 100,
        fee_ticks: 0,
    };
    assert!(
        ledger
            .apply_fill(FillEvent {
                fee_ticks: -1,
                ..buy
            })
            .is_err()
    );
    ledger.apply_fill(buy).unwrap();
    ledger
        .apply_fill(FillEvent {
            fill_id: 2,
            price_ticks: 101,
            ..buy
        })
        .unwrap();
    ledger
        .apply_fill(FillEvent {
            fill_id: 3,
            signed_qty: -1,
            price_ticks: 99,
            fee_ticks: 0,
        })
        .unwrap();
    assert_eq!(ledger.realized(), Some((-3, 2)));
    assert_eq!(reduce(i128::MIN, 2), Some((i128::MIN / 2, 1)));
    assert_eq!(reduce(10, 0), None);
}
