#[test]
fn replayer_accepts_non_ord_payloads_and_rejects_duplicates() {
    struct Tick(f64);
    let mut replayer = SingleWriterReplayer::new();
    let k1 = EventKey { ts_ns: 100, source_rank: 1, seq: 1 };
    let k2 = EventKey { ts_ns: 100, source_rank: 2, seq: 2 };
    replayer.push(k2, Tick(1.5)).unwrap();
    replayer.push(k1, Tick(2.5)).unwrap();
    // Duplicate key rejected atomically at push time before polluting heap
    assert_eq!(
        replayer.push(k1, Tick(9.9)).unwrap_err(),
        ReplayError::DuplicateEventKey(k1)
    );
    let (first_key, first_tick) = replayer.next_event().unwrap();
    assert_eq!(first_key, k1);
    assert_eq!(first_tick.0, 2.5);
    assert_eq!(
        replayer.push(k1, Tick(3.0)).unwrap_err(),
        ReplayError::DuplicateEventKey(k1)
    );
}
