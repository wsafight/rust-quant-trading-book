#[test]
fn rolling_diff_into_matches_alloc_and_preserves_capacity() {
    let prices = [100, 102, 99, 105];
    let alloc = rolling_diff_alloc(&prices);
    let mut scratch = Vec::with_capacity(8);
    let total = bench_step(&prices, &mut scratch);
    assert_eq!(alloc, vec![2, -3, 6]);
    assert_eq!(scratch, alloc);
    assert_eq!(total, 406);
    assert!(scratch.capacity() >= 8);
}
