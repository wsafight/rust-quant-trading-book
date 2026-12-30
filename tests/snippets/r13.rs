#[test]
fn reference_quantiles_and_units() {
    assert!((std_norm_cdf(1.) - 0.841344746).abs() < 1e-6);
    let g = call_greeks(100., 100., 0.05, 0.2, 1.).unwrap();
    assert!((g.delta - 0.63683065).abs() < 1e-6);
    assert!((g.vega - 37.52403).abs() < 1e-5);
    assert!(call_greeks(100., 100., 0., 0.2, 0.).is_none());
}
