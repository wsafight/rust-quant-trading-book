#[test]
fn target_trait_separates_holding_from_repeated_orders_and_avoids_tie_trigger() {
    let ma = MaCross { fast: 2, slow: 5 };
    let rising = [100, 99, 98, 101, 104];
    let tie = [100, 99, 98, 101, 97];
    // Warmup & exact equality stay flat (0 -> 0).
    assert_eq!(change(&ma, &rising[..4], false), 0);
    assert_eq!(change(&ma, &tie, false), 0);
    // Buy once when flat, hold (change = 0) when already long.
    assert_eq!(change(&ma, &rising, false), 1);
    assert_eq!(change(&ma, &rising, true), 0);
    // Sell once on exit or CashOnly baseline.
    assert_eq!(change(&CashOnly, &rising, true), -1);
    assert_eq!(change(&CashOnly, &rising, false), 0);
}
