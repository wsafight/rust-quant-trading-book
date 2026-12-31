#[test]
fn domain_newtypes_enforce_positive_invariants_and_delta_bounds() {
    assert_eq!(PriceTicks::new(0), None);
    assert_eq!(PriceTicks::new(-5), None);
    assert_eq!(QtyLots::new(0), None);

    let p = PriceTicks::new(100).unwrap();
    let q = QtyLots::new(5).unwrap();
    assert_eq!(calc_notional(p, q).unwrap().raw(), 500);

    // Price delta cannot push price to zero or negative.
    assert_eq!(p.apply_delta(TickDelta::new(-100)), None);
    assert_eq!(p.apply_delta(TickDelta::new(-1)).unwrap().raw(), 99);
    assert_eq!(QtyLots::new(i64::MAX).unwrap().checked_add(q), None);
}
