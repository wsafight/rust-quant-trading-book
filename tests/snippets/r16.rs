#[test]
fn rolling_sma_ema_and_sample_std_enforce_boundaries() {
    let data = [100, 99, 98, 101, 104];
    assert_eq!(sma(&data, 0), None);
    assert_eq!(sma(&data, 6), None);
    assert!((sma(&data, 5).unwrap() - 100.4).abs() < 1e-12);
    assert!((sma(&data, 2).unwrap() - 102.5).abs() < 1e-12);

    assert_eq!(ema(&[], 0.5), None);
    assert_eq!(ema(&data, 0.0), None);
    assert_eq!(ema(&data, f64::NAN), None);
    assert!((ema(&[100, 110], 0.5).unwrap() - 105.0).abs() < 1e-12);

    assert_eq!(sample_std(&data, 1), None);
    assert!((sample_std(&[100, 100, 100], 3).unwrap()).abs() < 1e-12);
    assert!((sample_std(&[10, 12, 14], 3).unwrap() - 2.0).abs() < 1e-12);
}
