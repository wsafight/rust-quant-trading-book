#[test]
fn parse_series_enforces_header_continuity_and_positive_prices() {
    let ok = parse_series("day,close\n1,100\n2,102\n3,99\n").unwrap();
    assert_eq!(ok.iter().map(|p| p.get()).collect::<Vec<_>>(), vec![100, 102, 99]);

    assert_eq!(parse_series("day,close\n1,0\n"), Err("nonpositive price"));
    assert_eq!(parse_series("day,close\n1,-5\n"), Err("nonpositive price"));
    for bad in [
        "1,100\n",
        "day,close\n",
        "day,close\n2,100\n",
        "day,close\n1,100\n1,101\n",
        "day,close\n1,100,200\n",
    ] {
        assert!(parse_series(bad).is_err(), "expected err for {bad:?}");
    }
}
