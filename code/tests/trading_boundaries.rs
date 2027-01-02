//! 验证交易引擎的离线故障边界。

use quant_engine::domain::{ClientOrderId, ExecutionKey, PriceTicks, QtyLots, Side};
use quant_engine::oms::{Order, OrderEvent, OrderStatus, ReduceError, reduce};
use quant_engine::order_book::{BookError, Delta, OrderBook, Snapshot};
use quant_engine::risk::{OrderIntent, RiskDecision, RiskRejectReason, RiskSnapshot, check};

fn price(value: i64) -> PriceTicks {
    PriceTicks::new(value).unwrap()
}

fn qty(value: i64) -> QtyLots {
    QtyLots::new(value).unwrap()
}

fn client_order_id(value: &str) -> ClientOrderId {
    ClientOrderId::new(value).unwrap()
}

fn order() -> Order {
    Order::pending(client_order_id("test-order-1"), qty(10))
}

fn execution(id: &str) -> ExecutionKey {
    ExecutionKey::try_new("SIM", "paper", "BTC-USD", id).unwrap()
}

#[test]
fn stale_and_overlapping_deltas_preserve_a_continuous_book() {
    let mut book = OrderBook::default();
    book.apply_snapshot(Snapshot {
        sequence: 100,
        bids: vec![(price(99), 2)],
        asks: vec![(price(101), 3)],
    })
    .unwrap();
    for (first_sequence, last_sequence) in [(98, 98), (99, 100), (100, 100)] {
        book.apply_delta(Delta {
            first_sequence,
            last_sequence,
            bids: vec![(price(102), 10)],
            asks: vec![],
        })
        .unwrap();
        assert!(book.is_tradable());
        assert_eq!(book.last_sequence(), Some(100));
        assert_eq!(book.best_bid(), Some((price(99), 2)));
    }
    book.apply_delta(Delta {
        first_sequence: 100,
        last_sequence: 102,
        bids: vec![(price(100), 4)],
        asks: vec![],
    })
    .unwrap();
    assert!(book.is_tradable());
    assert_eq!(book.last_sequence(), Some(102));
    assert_eq!(book.best_bid(), Some((price(100), 4)));
}

#[test]
fn invalid_old_range_still_revokes_book_and_old_packets_cannot_restore_it() {
    let mut book = OrderBook::default();
    book.apply_snapshot(Snapshot {
        sequence: 100,
        bids: vec![(price(99), 2)],
        asks: vec![(price(101), 3)],
    })
    .unwrap();
    assert_eq!(
        book.apply_delta(Delta {
            first_sequence: 99,
            last_sequence: 98,
            bids: vec![],
            asks: vec![],
        }),
        Err(BookError::InvalidSequenceRange {
            first: 99,
            last: 98
        })
    );
    assert!(!book.is_tradable());
    assert_eq!(
        book.apply_delta(Delta {
            first_sequence: 98,
            last_sequence: 98,
            bids: vec![],
            asks: vec![],
        }),
        Err(BookError::NeedsSnapshot)
    );
}

#[test]
fn sequence_gap_invalidates_book_until_snapshot() {
    let mut book = OrderBook::default();
    book.apply_snapshot(Snapshot {
        sequence: 10,
        bids: vec![(price(99), 2)],
        asks: vec![(price(101), 3)],
    })
    .unwrap();

    let error = book
        .apply_delta(Delta {
            first_sequence: 12,
            last_sequence: 12,
            bids: vec![(price(100), 1)],
            asks: vec![],
        })
        .unwrap_err();
    assert_eq!(
        error,
        BookError::SequenceGap {
            expected: 11,
            received: 12
        }
    );
    assert!(!book.is_valid());
    assert_eq!(book.best_bid(), None);
    assert_eq!(
        book.apply_delta(Delta {
            first_sequence: 11,
            last_sequence: 11,
            bids: vec![],
            asks: vec![],
        }),
        Err(BookError::NeedsSnapshot)
    );
}

#[test]
fn invalid_snapshot_revokes_an_existing_books_validity() {
    let mut book = OrderBook::default();
    book.apply_snapshot(Snapshot {
        sequence: 10,
        bids: vec![(price(99), 2)],
        asks: vec![(price(101), 3)],
    })
    .unwrap();

    let error = book
        .apply_snapshot(Snapshot {
            sequence: 20,
            bids: vec![(price(102), 2)],
            asks: vec![(price(101), 3)],
        })
        .unwrap_err();
    assert_eq!(
        error,
        BookError::CrossedBook {
            best_bid: 102,
            best_ask: 101
        }
    );
    assert!(!book.is_valid());
    assert_eq!(book.best_bid(), None);
}

#[test]
fn structural_validity_does_not_imply_tradability() {
    let mut book = OrderBook::default();
    book.apply_snapshot(Snapshot {
        sequence: 10,
        bids: vec![(price(99), 2)],
        asks: vec![],
    })
    .unwrap();

    assert!(book.is_structurally_valid());
    assert!(!book.is_tradable());
}

#[test]
fn fill_before_ack_is_absorbed_without_state_regression() {
    let order = reduce(
        order(),
        OrderEvent::Fill {
            key: execution("fill-1"),
            qty: qty(10),
        },
    )
    .unwrap();
    assert_eq!(order.status(), OrderStatus::Filled);

    let order = reduce(order, OrderEvent::NewAck).unwrap();
    assert_eq!(order.status(), OrderStatus::Filled);
    assert_eq!(order.filled_qty(), 10);
}

#[test]
fn reused_execution_with_changed_quantity_is_rejected_even_after_terminal_state() {
    for initial_qty in [2, 10] {
        let initial = reduce(
            order(),
            OrderEvent::Fill {
                key: execution("same-id"),
                qty: qty(initial_qty),
            },
        )
        .unwrap();
        let duplicate = reduce(
            initial.clone(),
            OrderEvent::Fill {
                key: execution("same-id"),
                qty: qty(initial_qty),
            },
        )
        .unwrap();
        assert_eq!(duplicate, initial);
        assert_eq!(
            reduce(
                initial,
                OrderEvent::Fill {
                    key: execution("same-id"),
                    qty: qty(3),
                }
            ),
            Err(ReduceError::ConflictingExecution {
                previous: initial_qty,
                received: 3
            })
        );
    }
}

#[test]
fn duplicate_fill_changes_accounting_once() {
    let key = execution("fill-1");
    let order = reduce(
        order(),
        OrderEvent::Fill {
            key: key.clone(),
            qty: qty(4),
        },
    )
    .unwrap();
    let order = reduce(order, OrderEvent::Fill { key, qty: qty(4) }).unwrap();

    assert_eq!(order.filled_qty(), 4);
    assert_eq!(order.status(), OrderStatus::PartiallyFilled);
}

#[test]
fn extreme_fill_quantity_cannot_hide_an_overfill() {
    let order = Order::pending(client_order_id("large-order"), qty(i64::MAX));
    let order = reduce(
        order,
        OrderEvent::Fill {
            key: execution("large-fill-1"),
            qty: qty(i64::MAX - 1),
        },
    )
    .unwrap();

    assert_eq!(
        reduce(
            order,
            OrderEvent::Fill {
                key: execution("large-fill-2"),
                qty: qty(2),
            },
        ),
        Err(ReduceError::Overfill {
            total: i64::MAX,
            attempted: i128::from(i64::MAX) + 1,
        })
    );
}

#[test]
fn timeout_marks_nonterminal_order_uncertain() {
    let order = reduce(order(), OrderEvent::Timeout).unwrap();
    assert_eq!(order.status(), OrderStatus::Uncertain);
}

#[test]
fn late_ack_resolves_an_uncertain_order() {
    let order = reduce(order(), OrderEvent::Timeout).unwrap();
    let order = reduce(order, OrderEvent::NewAck).unwrap();
    assert_eq!(order.status(), OrderStatus::Open);
}

#[test]
fn explicit_reject_resolves_an_unfilled_uncertain_order() {
    let order = reduce(order(), OrderEvent::Timeout).unwrap();
    let order = reduce(order, OrderEvent::Reject).unwrap();
    assert_eq!(order.status(), OrderStatus::Rejected);
}

#[test]
fn late_cancel_ack_does_not_regress_a_filled_order() {
    let order = reduce(order(), OrderEvent::NewAck).unwrap();
    let order = reduce(order, OrderEvent::CancelRequested).unwrap();
    let order = reduce(
        order,
        OrderEvent::Fill {
            key: execution("fill-final"),
            qty: qty(10),
        },
    )
    .unwrap();
    let order = reduce(order, OrderEvent::CancelAck).unwrap();
    assert_eq!(order.status(), OrderStatus::Filled);
    assert_eq!(order.filled_qty(), 10);
}

#[test]
fn pending_cancel_partial_fill_keeps_pending_cancel() {
    let order = reduce(order(), OrderEvent::NewAck).unwrap();
    let order = reduce(order, OrderEvent::CancelRequested).unwrap();
    let order = reduce(
        order,
        OrderEvent::Fill {
            key: execution("fill-partial"),
            qty: qty(4),
        },
    )
    .unwrap();
    assert_eq!(order.status(), OrderStatus::PendingCancel);
    assert_eq!(order.filled_qty(), 4);

    let order = reduce(order, OrderEvent::CancelAck).unwrap();
    assert_eq!(order.status(), OrderStatus::Cancelled);
    assert_eq!(order.filled_qty(), 4);
}

#[test]
fn fill_reported_after_cancel_ack_is_still_accounted() {
    let order = reduce(order(), OrderEvent::NewAck).unwrap();
    let order = reduce(order, OrderEvent::CancelRequested).unwrap();
    let order = reduce(order, OrderEvent::CancelAck).unwrap();
    let order = reduce(
        order,
        OrderEvent::Fill {
            key: execution("late-fill"),
            qty: qty(4),
        },
    )
    .unwrap();
    assert_eq!(order.status(), OrderStatus::Cancelled);
    assert_eq!(order.filled_qty(), 4);
}

#[test]
fn cancelled_late_fill_that_completes_order_becomes_filled() {
    let order = reduce(order(), OrderEvent::NewAck).unwrap();
    let order = reduce(order, OrderEvent::CancelRequested).unwrap();
    let order = reduce(order, OrderEvent::CancelAck).unwrap();
    let order = reduce(
        order,
        OrderEvent::Fill {
            key: execution("late-final-fill"),
            qty: qty(10),
        },
    )
    .unwrap();

    assert_eq!(order.status(), OrderStatus::Filled);
    assert_eq!(order.filled_qty(), 10);
}

#[test]
fn cancel_ack_before_new_ack_transitions_to_cancelled_and_ignores_late_new_ack() {
    let order = reduce(order(), OrderEvent::CancelAck).unwrap();
    assert_eq!(order.status(), OrderStatus::Cancelled);

    let order = reduce(order, OrderEvent::NewAck).unwrap();
    assert_eq!(order.status(), OrderStatus::Cancelled);
}

#[test]
fn risk_counts_active_and_uncertain_orders_in_worst_case() {
    let decision = check(
        OrderIntent {
            side: Side::Buy,
            price: price(100),
            qty: qty(5),
        },
        RiskSnapshot {
            enabled: true,
            book_fresh: true,
            book_tradable: true,
            position_lots: 6,
            active_buy_lots: 2,
            uncertain_buy_lots: 1,
            active_sell_lots: 0,
            uncertain_sell_lots: 0,
            max_abs_position_lots: 10,
            max_order_lots: 5,
        },
    );
    assert_eq!(decision, RiskDecision::Resize { max_qty_lots: 1 });
}

#[test]
fn stale_market_data_blocks_orders() {
    let decision = check(
        OrderIntent {
            side: Side::Sell,
            price: price(100),
            qty: qty(1),
        },
        RiskSnapshot {
            enabled: true,
            book_fresh: false,
            book_tradable: false,
            position_lots: 0,
            active_buy_lots: 0,
            uncertain_buy_lots: 0,
            active_sell_lots: 0,
            uncertain_sell_lots: 0,
            max_abs_position_lots: 10,
            max_order_lots: 5,
        },
    );
    assert_eq!(
        decision,
        RiskDecision::Reject(RiskRejectReason::StaleMarketData)
    );
    assert_eq!(
        RiskRejectReason::StaleMarketData.as_str(),
        "stale_market_data"
    );
    assert_eq!(
        RiskRejectReason::StaleMarketData.to_string(),
        "stale_market_data"
    );
}

#[test]
fn invalid_open_exposure_fails_closed() {
    let decision = check(
        OrderIntent {
            side: Side::Buy,
            price: price(100),
            qty: qty(1),
        },
        RiskSnapshot {
            enabled: true,
            book_fresh: true,
            book_tradable: true,
            position_lots: 0,
            active_buy_lots: -1,
            uncertain_buy_lots: 0,
            active_sell_lots: 0,
            uncertain_sell_lots: 0,
            max_abs_position_lots: 10,
            max_order_lots: 5,
        },
    );
    assert_eq!(
        decision,
        RiskDecision::Reject(RiskRejectReason::InvalidExposure)
    );
}

#[test]
fn untradable_book_blocks_increasing_risk() {
    let decision = check(
        OrderIntent {
            side: Side::Buy,
            price: price(100),
            qty: qty(1),
        },
        RiskSnapshot {
            enabled: true,
            book_fresh: true,
            book_tradable: false,
            position_lots: 0,
            active_buy_lots: 0,
            uncertain_buy_lots: 0,
            active_sell_lots: 0,
            uncertain_sell_lots: 0,
            max_abs_position_lots: 10,
            max_order_lots: 5,
        },
    );
    assert_eq!(
        decision,
        RiskDecision::Reject(RiskRejectReason::UntradableBook)
    );
}

#[test]
fn kill_switch_blocks_all_orders_including_reducing_orders() {
    let decision = check(
        OrderIntent {
            side: Side::Sell,
            price: price(100),
            qty: qty(2),
        },
        RiskSnapshot {
            enabled: false,
            book_fresh: true,
            book_tradable: true,
            position_lots: 4,
            active_buy_lots: 0,
            uncertain_buy_lots: 0,
            active_sell_lots: 0,
            uncertain_sell_lots: 0,
            max_abs_position_lots: 10,
            max_order_lots: 5,
        },
    );
    assert_eq!(
        decision,
        RiskDecision::Reject(RiskRejectReason::TradingDisabled)
    );
}

#[test]
fn invalid_limits_fail_closed() {
    let decision = check(
        OrderIntent {
            side: Side::Buy,
            price: price(100),
            qty: qty(1),
        },
        RiskSnapshot {
            enabled: true,
            book_fresh: true,
            book_tradable: true,
            position_lots: 0,
            active_buy_lots: 0,
            uncertain_buy_lots: 0,
            active_sell_lots: 0,
            uncertain_sell_lots: 0,
            max_abs_position_lots: 10,
            max_order_lots: 0,
        },
    );
    assert_eq!(
        decision,
        RiskDecision::Reject(RiskRejectReason::InvalidLimits)
    );
}

#[test]
fn cancel_timeout_uncertain_is_not_unlocked_by_late_ack_partial_fill_or_reject() {
    let order = reduce(order(), OrderEvent::NewAck).unwrap();
    let order = reduce(order, OrderEvent::CancelRequested).unwrap();
    let order = reduce(order, OrderEvent::Timeout).unwrap();
    assert_eq!(order.status(), OrderStatus::Uncertain);
    assert!(order.cancel_pending());

    // Late/retransmitted NewAck cannot clear cancel-timeout Uncertain.
    let order = reduce(order, OrderEvent::NewAck).unwrap();
    assert_eq!(order.status(), OrderStatus::Uncertain);

    // Reject cannot release an already-acked cancel-timeout order.
    assert_eq!(
        reduce(order.clone(), OrderEvent::Reject),
        Err(ReduceError::IllegalTransition)
    );

    // Partial fill accounts quantity while keeping Uncertain lock active.
    let order = reduce(
        order,
        OrderEvent::Fill {
            key: execution("fill-during-uncertain"),
            qty: qty(4),
        },
    )
    .unwrap();
    assert_eq!(order.status(), OrderStatus::Uncertain);
    assert_eq!(order.filled_qty(), 4);

    // Authoritative CancelAck resolves Uncertain cleanly.
    let order = reduce(order, OrderEvent::CancelAck).unwrap();
    assert_eq!(order.status(), OrderStatus::Cancelled);
    assert!(!order.cancel_pending());
}

#[test]
fn duplicate_new_ack_on_open_or_pending_cancel_is_idempotent() {
    let open = reduce(order(), OrderEvent::NewAck).unwrap();
    assert_eq!(reduce(open.clone(), OrderEvent::NewAck).unwrap(), open);

    let pending_cancel = reduce(open, OrderEvent::CancelRequested).unwrap();
    assert_eq!(
        reduce(pending_cancel.clone(), OrderEvent::NewAck).unwrap(),
        pending_cancel
    );
}
