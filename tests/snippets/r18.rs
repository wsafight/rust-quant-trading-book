#[test]
fn todays_close_cannot_change_todays_target() {
    for today in [105, 95] {
        let targets = decisions(&[100, 100, today], |past| past.last().is_some_and(|&p| p > 100));
        assert_eq!(targets, [false, false, false]);
    }
}
