#[test]
fn parser_rejects_malformed_dots_and_tolerates_unknown_json_fields() {
    assert_eq!(parse_fixed_ticks(".", 2), Err(ParseTickError::EmptyOrInvalidChar));
    assert_eq!(parse_fixed_ticks(".5", 2), Err(ParseTickError::EmptyOrInvalidChar));
    assert_eq!(parse_fixed_ticks("10.", 2), Err(ParseTickError::EmptyOrInvalidChar));
    assert_eq!(parse_fixed_ticks("10.2.3", 2), Err(ParseTickError::EmptyOrInvalidChar));
    assert_eq!(parse_fixed_ticks("10.2.3", 0), Err(ParseTickError::EmptyOrInvalidChar));
    assert_eq!(parse_fixed_ticks("10.123abc", 2), Err(ParseTickError::EmptyOrInvalidChar));
    assert_eq!(parse_fixed_ticks("100", 2), Ok(10000));
    assert_eq!(parse_fixed_ticks("68420.500", 2), Ok(6842050));
    assert_eq!(
        parse_fixed_ticks("68420.505", 2),
        Err(ParseTickError::PrecisionExceeded)
    );

    let binance_like = r#"{"e":"depthUpdate","U":41,"u":42,"b":[["100.50","2.0"]],"a":[["100.60","1.5"]]}"#;
    let frame = decode_depth_frame(binance_like).unwrap();
    assert_eq!(frame.first_update_id, 41);
    assert_eq!(frame.update_id, 42);
    assert_eq!(frame.bids.len(), 1);
}
