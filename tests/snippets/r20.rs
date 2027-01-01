#[test]
fn verify_jsonl_detects_truncation_tampering_and_trailing_lines() {
    let expected = vec![
        DailyMark { day: 1, close: 100, long: false, fee: 0, equity: 10_000_000 },
        DailyMark { day: 2, close: 102, long: true, fee: 1000, equity: 9_999_000 },
    ];
    let line1 = serde_json::to_string(&expected[0]).unwrap();
    let line2 = serde_json::to_string(&expected[1]).unwrap();
    let full = format!("{line1}\n{line2}\n");

    assert!(verify_jsonl(&expected, &full).is_ok());
    let extra = full.replacen('{', r#"{"cash":-1000000,"#, 1);
    assert_eq!(verify_jsonl(&expected, &extra), Err("corrupt json line"));
    assert_eq!(verify_jsonl(&expected, &line1), Err("incomplete replay log"));
    assert_eq!(
        verify_jsonl(&expected, &format!("{line1}\n{line2}\n{line2}\n")),
        Err("trailing log records")
    );
    let tampered = line2.replace("9999000", "9999001");
    assert_eq!(
        verify_jsonl(&expected, &format!("{line1}\n{tampered}\n")),
        Err("replay mismatch")
    );
}
