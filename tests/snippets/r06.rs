#[test]
fn oms_handles_cancel_before_ack_and_rejects_overfill() {
    assert_eq!(
        OrderState::PendingNew { orig_qty: 100 }.apply(OrderEvent::Canceled),
        Ok(OrderState::Canceled { filled_qty: 0 })
    );
    assert!(
        OrderState::PendingNew { orig_qty: 100 }
            .apply(OrderEvent::Fill { qty: 101 })
            .is_err()
    );
    assert!(
        OrderState::PendingNew { orig_qty: 100 }
            .apply(OrderEvent::Fill { qty: 0 })
            .is_err()
    );

    let s = OrderState::PendingNew { orig_qty: 100 }
        .apply(OrderEvent::Timeout)
        .unwrap();
    assert_eq!(s, OrderState::Uncertain { orig_qty: 100, filled_qty: 0, from_pending_new: true });
    // Partial fill while Uncertain records filled_qty without prematurely unlocking Uncertain
    let s = s.apply(OrderEvent::Fill { qty: 40 }).unwrap();
    assert_eq!(s, OrderState::Uncertain { orig_qty: 100, filled_qty: 40, from_pending_new: true });
    assert!(s.clone().apply(OrderEvent::Fill { qty: 61 }).is_err());

    // Timeout after Live must NOT unlock on retransmitted Ack
    let live_uncertain = OrderState::Live { orig_qty: 100, filled_qty: 0 }
        .apply(OrderEvent::Timeout)
        .unwrap();
    assert_eq!(
        live_uncertain.clone().apply(OrderEvent::Ack),
        Ok(OrderState::Uncertain { orig_qty: 100, filled_qty: 0, from_pending_new: false })
    );

    let filled = s.apply(OrderEvent::Fill { qty: 60 }).unwrap();
    assert_eq!(filled, OrderState::Filled { orig_qty: 100 });
    assert_eq!(
        filled.clone().apply(OrderEvent::Ack),
        Ok(OrderState::Filled { orig_qty: 100 })
    );
    assert!(filled.clone().apply(OrderEvent::Fill { qty: 1 }).is_err());
    assert!(filled.apply(OrderEvent::Fill { qty: 0 }).is_err());

    // Late fill after Canceled must not be silently swallowed
    assert!(
        OrderState::Canceled { filled_qty: 0 }
            .apply(OrderEvent::Fill { qty: 10 })
            .is_err()
    );
}
