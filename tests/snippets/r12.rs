#[test]
fn ofi_guards_crossed_books_and_pairs_fails_closed_on_clock_rollback_or_nan_limit() {
    let crossed = TopOfBook {
        bid_px: 100,
        bid_qty: 10,
        ask_px: 100,
        ask_qty: 10,
    };
    let normal = TopOfBook {
        bid_px: 99,
        bid_qty: 10,
        ask_px: 101,
        ask_qty: 10,
    };
    assert_eq!(compute_normalized_ofi(normal, crossed), None);
    assert_eq!(
        compute_normalized_ofi(
            normal,
            TopOfBook {
                bid_qty: -1,
                ..normal
            }
        ),
        None
    );

    let pending = PairState::SingleLegPending {
        filled_leg: 1,
        entered_ms: 1000,
    };
    assert_eq!(
        on_pair_tick(pending, 999, 0.5, 500, 3.0),
        (PairState::ForcedUnwind, PairAction::UnwindSingleLegTimeout)
    );

    let hedged = PairState::Hedged { direction: 1 };
    assert_eq!(
        on_pair_tick(hedged, 1200, 0.5, 500, f64::NAN),
        (PairState::ForcedUnwind, PairAction::StopLossCointegrationBreak)
    );
    assert_eq!(
        on_pair_tick(hedged, 1200, 0.5, 500, 0.0),
        (PairState::ForcedUnwind, PairAction::StopLossCointegrationBreak)
    );
}
