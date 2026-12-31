#[test]
fn bad_last_tick_is_not_a_missing_feed() {
    let mut tape = vec![100, 0];
    assert_eq!(latest(&tape), Err("invalid price"));
    tape.push(101);
    assert_eq!(latest(&tape), Ok(101));
}
