#[test]
fn zero_qty_trade_through_does_not_wipe_queue_ahead() {
    let mut matcher = SimMatcher::new();
    let mut order = RestingBuyOrder {
        limit_price: 100,
        remaining_qty: 20,
        model: FillModel::L2Queue { queue_ahead: 50 },
    };
    assert_eq!(matcher.on_market_trade(10, 101, 99, 0, &mut order), Ok(None));
    assert!(matches!(order.model, FillModel::L2Queue { queue_ahead: 50 }));

    // 60 lots at same price consumes 50 ahead and fills 10.
    assert_eq!(
        matcher.on_market_trade(20, 101, 100, 60, &mut order),
        Ok(Some((0, 10)))
    );
    assert_eq!(order.remaining_qty, 10);
    assert!(matches!(order.model, FillModel::L2Queue { queue_ahead: 0 }));

    // Clock rollback must fail closed.
    assert!(matcher.on_market_trade(19, 101, 100, 10, &mut order).is_err());
}
