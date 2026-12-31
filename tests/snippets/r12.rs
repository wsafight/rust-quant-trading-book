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
        filled_leg: PairLeg::LegA,
        entered_ms: 1000,
    };
    assert_eq!(
        on_pair_tick(pending, 999, 0.5, 500, 3.0),
        (PairState::ForcedUnwind, PairAction::UnwindSingleLegTimeout)
    );
    assert_eq!(
        on_pair_tick(pending, 1200, 5.0, 500, 3.0),
        (PairState::ForcedUnwind, PairAction::StopLossCointegrationBreak)
    );
    assert_eq!(
        on_pair_tick(PairState::ForcedUnwind, 1300, 0.1, 500, 3.0),
        (PairState::ForcedUnwind, PairAction::ContinueUnwind)
    );

    let hedged = PairState::Hedged { direction: SpreadDir::LongSpread };
    assert_eq!(
        on_pair_tick(hedged, 1200, 0.5, 500, f64::NAN),
        (PairState::ForcedUnwind, PairAction::StopLossCointegrationBreak)
    );
    assert_eq!(
        on_pair_tick(hedged, 1200, 0.5, 500, 0.0),
        (PairState::ForcedUnwind, PairAction::StopLossCointegrationBreak)
    );

    // Zero top-of-book quantity and nonpositive prices are rejected
    assert_eq!(
        compute_normalized_ofi(normal, TopOfBook { bid_qty: 0, ..normal }),
        None
    );
    assert_eq!(
        compute_normalized_ofi(
            TopOfBook { bid_px: -10, ask_px: -5, ..normal },
            normal
        ),
        None
    );
}
