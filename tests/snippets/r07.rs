#[test]
fn invalid_exposure_fails_closed() {
    let snap = RiskSnapshot {
        kill_switch_armed: false,
        now_ms: 2,
        last_quote_ms: 1,
        net_position: 0,
        open_buy_qty: 0,
        open_sell_qty: 0,
    };
    let limits = RiskLimits {
        max_abs_position: 5,
        max_quote_age_ms: 3,
    };
    for qty in [0, i64::MIN, -6, 6] {
        assert!(matches!(
            pre_trade_check(snap, limits, qty),
            RiskDecision::Reject(_)
        ));
    }
    assert_eq!(pre_trade_check(snap, limits, -5), RiskDecision::Allow);
    assert!(matches!(
        pre_trade_check(
            RiskSnapshot {
                open_buy_qty: -10,
                ..snap
            },
            limits,
            10
        ),
        RiskDecision::Reject(_)
    ));
}
