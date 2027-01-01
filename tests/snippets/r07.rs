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

#[test]
fn risk_reducing_order_is_allowed_when_opposite_side_already_breached() {
    let breached_short = RiskSnapshot {
        kill_switch_armed: false,
        now_ms: 10,
        last_quote_ms: 9,
        net_position: -120,
        open_buy_qty: 0,
        open_sell_qty: 0,
    };
    let limits = RiskLimits {
        max_abs_position: 100,
        max_quote_age_ms: 5,
    };
    assert_eq!(pre_trade_check(breached_short, limits, 30), RiskDecision::Allow);
    assert_eq!(
        pre_trade_check(breached_short, limits, 250),
        RiskDecision::Reject(RejectReason::PositionLimitExceeded)
    );
    assert_eq!(
        pre_trade_check(breached_short, limits, -10),
        RiskDecision::Reject(RejectReason::PositionLimitExceeded)
    );

    let extreme_long_open = RiskSnapshot {
        kill_switch_armed: false,
        now_ms: 10,
        last_quote_ms: 9,
        net_position: i64::MAX - 10,
        open_buy_qty: 100,
        open_sell_qty: 0,
    };
    let wide_limits = RiskLimits {
        max_abs_position: i64::MAX,
        max_quote_age_ms: 5,
    };
    assert_eq!(
        pre_trade_check(extreme_long_open, wide_limits, -30),
        RiskDecision::Allow
    );
}

#[test]
fn an_opposite_order_is_not_necessarily_reduce_only() {
    let s = RiskSnapshot { kill_switch_armed: false, now_ms: 1, last_quote_ms: 1,
        net_position: 0, open_buy_qty: 15, open_sell_qty: 1 };
    let l = RiskLimits { max_abs_position: 10, max_quote_age_ms: 1 };
    assert_eq!(pre_trade_check(s, l, -3), RiskDecision::Reject(RejectReason::PositionLimitExceeded));
    assert_eq!(pre_trade_check(RiskSnapshot { net_position: 4, ..s }, l, -3), RiskDecision::Allow);
}
