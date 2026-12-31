#[test]
fn drawdown_and_simple_returns_reject_nan_and_track_time_order() {
    assert!((drawdown(&[100.0, 75.0, 120.0, 96.0]).unwrap() - 0.25).abs() < 1e-12);
    assert_eq!(drawdown(&[100.0, f64::NAN, 95.0]), None);

    let report = summarize_performance(100.0, &[95.0, 110.0], 2.0).unwrap();
    assert!((report.net_pnl - 10.0).abs() < 1e-12);
    assert!((report.gross_pnl - 12.0).abs() < 1e-12);
    assert!((report.max_drawdown - 0.05).abs() < 1e-12);

    let rets = simple_returns(100.0, &[110.0, 99.0]).unwrap();
    assert!((rets[0] - 0.10).abs() < 1e-12);
    assert!((rets[1] + 0.10).abs() < 1e-12);
    assert_eq!(simple_returns(100.0, &[0.0, 10.0]), None);
}
