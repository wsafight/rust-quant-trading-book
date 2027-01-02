#[test]
fn vwap_avoids_tail_distortion_and_u64_mul_overflow() {
    let weights = vec![1u64; 100];
    let plan = build_schedule(199, SplitStrategy::Vwap { volume_weights: &weights }).unwrap();
    assert_eq!(plan.len(), 100);
    assert_eq!(plan.iter().sum::<u64>(), 199);
    assert!(plan.iter().all(|&q| q == 1 || q == 2));

    let large = build_schedule(
        1_000_000_000_000,
        SplitStrategy::Vwap {
            volume_weights: &[300_000_000, 700_000_000],
        },
    )
    .unwrap();
    assert_eq!(large, vec![300_000_000_000, 700_000_000_000]);

    let parent = ParentOrder {
        target_qty: 1000,
        children: vec![
            ChildSlice {
                orig_qty: 400,
                filled_qty: 100,
                status: ChildStatus::PendingCancel,
            },
            ChildSlice {
                orig_qty: 300,
                filled_qty: 50,
                status: ChildStatus::Canceled,
            },
        ],
    };
    assert_eq!(parent.available_to_release(), 550);
}

#[test]
fn twap_rejects_zero_lot_children() {
    assert_eq!(build_schedule(2, SplitStrategy::Twap { slices: 3 }), None);
    assert_eq!(build_schedule(2, SplitStrategy::Twap { slices: 2 }), Some(vec![1, 1]));
}
