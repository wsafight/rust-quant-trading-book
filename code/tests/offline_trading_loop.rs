//! 测试离线订单、回报与账本的联合提交。

use quant_engine::domain::{ClientOrderId, PriceTicks, QtyLots, Side};
use quant_engine::ledger::Ledger;
use quant_engine::oms::{Order, OrderStatus, ReduceError};
use quant_engine::simulator::{
    FillModel, MarketObservation, MarketTrade, ReportError, SimOrderRequest, SimulatedVenue,
    SimulatorConfig, VenueReport,
};

fn price(value: i64) -> PriceTicks {
    PriceTicks::new(value).unwrap()
}

fn qty(value: i64) -> QtyLots {
    QtyLots::new(value).unwrap()
}

fn run_fill_before_ack() -> (OrderStatus, u64) {
    let config = SimulatorConfig {
        send_latency_ns: 5,
        new_ack_latency_ns: 20,
        cancel_latency_ns: 10,
        cancel_ack_latency_ns: 5,
        fill_report_latency_ns: 2,
        maker_fee_bps: 2,
        taker_fee_bps: 10,
        fill_model: FillModel::L2Queue,
    };
    let mut venue = SimulatedVenue::new(config, "SIM", "paper", "BTC-USD");
    let id = ClientOrderId::new("loop-order-1").unwrap();
    venue
        .submit(
            SimOrderRequest {
                client_order_id: id.clone(),
                side: Side::Buy,
                price: price(10_000),
                qty: qty(2),
                queue_ahead_lots: 0,
            },
            1_000,
        )
        .unwrap();
    venue
        .on_market(MarketObservation {
            at_ns: 1_006,
            best_bid: price(10_000),
            best_ask: price(10_001),
            trade: Some(MarketTrade {
                aggressor: Side::Sell,
                price: price(10_000),
                qty: qty(2),
            }),
        })
        .unwrap();

    let mut order = Order::pending(id, qty(2));
    let mut ledger = Ledger::new(100_000);
    let reports = venue.drain_reports(2_000);
    assert!(matches!(reports[0].report, VenueReport::Fill(_)));
    for timed in reports {
        if matches!(timed.report, VenueReport::Fill(_)) {
            let mut small = Order::pending(order.client_order_id().clone(), qty(1));
            let before = (small.clone(), ledger.snapshot());
            assert!(matches!(
                timed.apply_to(&mut small, &mut ledger),
                Err(ReportError::Oms(ReduceError::Overfill { .. }))
            ));
            assert_eq!((small.clone(), ledger.snapshot()), before);
            let mut bad = timed.clone();
            let VenueReport::Fill(fill) = &mut bad.report else {
                unreachable!()
            };
            fill.fee_quote = -1;
            let before = (order.clone(), ledger.snapshot());
            assert!(matches!(
                bad.apply_to(&mut order, &mut ledger),
                Err(ReportError::Ledger(_))
            ));
            assert_eq!((order.clone(), ledger.snapshot()), before);
            bad.client_order_id = ClientOrderId::new("other").unwrap();
            assert_eq!(
                bad.apply_to(&mut order, &mut ledger),
                Err(ReportError::WrongOrder)
            );
            assert_eq!((order.clone(), ledger.snapshot()), before);
            timed.apply_to(&mut order, &mut ledger).unwrap();
            let accepted = (order.clone(), ledger.snapshot());
            assert_eq!(
                timed.apply_to(&mut small, &mut ledger),
                Err(ReportError::InconsistentExecution)
            );
            for change_qty in [true, false] {
                let mut bad = timed.clone();
                let VenueReport::Fill(fill) = &mut bad.report else {
                    unreachable!()
                };
                if change_qty {
                    fill.qty = qty(1);
                } else {
                    fill.price = price(9999);
                }
                assert!(bad.apply_to(&mut order, &mut ledger).is_err());
                assert_eq!((order.clone(), ledger.snapshot()), accepted);
            }
            timed.apply_to(&mut order, &mut ledger).unwrap();
            assert_eq!((order.clone(), ledger.snapshot()), accepted);
            continue;
        }
        timed.apply_to(&mut order, &mut ledger).unwrap();
    }

    assert_eq!(ledger.snapshot().position_lots, 2);
    assert_eq!(ledger.snapshot().execution_count, 1);
    assert!(ledger.verify_equity_identity(price(10_000)).unwrap());
    (order.status(), ledger.state_checksum())
}

#[test]
fn simulator_oms_and_ledger_form_an_idempotent_loop() {
    let first = run_fill_before_ack();
    let second = run_fill_before_ack();
    assert_eq!(first.0, OrderStatus::Filled);
    assert_eq!(first, second);
}

#[test]
fn ledger_scope_is_bound_only_by_successful_fills() {
    use quant_engine::domain::ExecutionKey;
    use quant_engine::ledger::{Fill, LedgerError};
    let mut ledger = Ledger::new(1000);
    let mut fill = Fill {
        key: ExecutionKey::try_new("venue", "account", "AAA", "1").unwrap(),
        side: Side::Buy,
        price: price(100),
        qty: qty(1),
        fee_quote: -1,
    };
    assert_eq!(
        ledger.apply_fill(fill.clone()),
        Err(LedgerError::NegativeFee)
    );
    fill.key = ExecutionKey::try_new("venue", "account", "BBB", "1").unwrap();
    fill.fee_quote = 0;
    ledger.apply_fill(fill.clone()).unwrap();
    let before = ledger.snapshot();
    for (venue, account, instrument) in [
        ("other", "account", "BBB"),
        ("venue", "other", "BBB"),
        ("venue", "account", "AAA"),
    ] {
        fill.key = ExecutionKey::try_new(venue, account, instrument, "2").unwrap();
        fill.side = Side::Sell;
        assert_eq!(
            ledger.apply_fill(fill.clone()),
            Err(LedgerError::ScopeMismatch)
        );
        assert_eq!(ledger.snapshot(), before);
    }
}

#[test]
fn late_fill_flags_excess_until_replacement_cancel_is_confirmed() {
    use quant_engine::execution::{ParentExecution, ParentRisk};
    let mut parent = ParentExecution::new(Side::Buy, qty(10));
    let a = ClientOrderId::new("A").unwrap();
    let b = ClientOrderId::new("B").unwrap();
    parent.register_child(a.clone(), qty(10)).unwrap();
    parent.request_cancel(&a).unwrap();
    parent.confirm_cancel(&a).unwrap();
    parent.register_child(b.clone(), qty(10)).unwrap();
    let alert = ParentRisk::ExcessOutstanding { lots: 2 };
    assert_eq!(parent.reconcile_late_fill(&a, qty(2)).unwrap(), alert);
    assert_eq!(parent.confirmed_filled_lots(), 2);
    assert!(
        parent
            .register_child(ClientOrderId::new("C").unwrap(), qty(1))
            .is_err()
    );
    parent.request_cancel(&b).unwrap();
    assert_eq!(parent.risk(), alert);
    parent.confirm_cancel(&b).unwrap();
    assert_eq!(parent.risk(), ParentRisk::WithinTarget);
    assert_eq!(parent.new_child_capacity_lots(), 8);
}

#[test]
fn trade_through_requires_an_external_print_and_preserves_archived_ids() {
    use quant_engine::simulator::SimulatorError;
    let config = SimulatorConfig {
        send_latency_ns: 0,
        new_ack_latency_ns: 0,
        cancel_latency_ns: 0,
        cancel_ack_latency_ns: 1,
        fill_report_latency_ns: 2,
        maker_fee_bps: 2,
        taker_fee_bps: 10,
        fill_model: FillModel::TradeThrough,
    };
    let mut venue = SimulatedVenue::new(config, "SIM", "paper", "BTC-USD");
    let request = |id: &str, side| SimOrderRequest {
        client_order_id: ClientOrderId::new(id).unwrap(),
        side,
        price: price(100),
        qty: qty(1),
        queue_ahead_lots: 0,
    };
    let buy = request("bid", Side::Buy);
    let sell = request("ask", Side::Sell);
    venue.submit(buy.clone(), 0).unwrap();
    venue.submit(sell.clone(), 0).unwrap();
    let quote = |at_ns, trade| MarketObservation {
        at_ns,
        best_bid: price(99),
        best_ask: price(101),
        trade,
    };
    let print = |p| {
        Some(MarketTrade {
            aggressor: Side::Sell,
            price: price(p),
            qty: qty(1),
        })
    };
    venue.on_market(quote(1, None)).unwrap();
    venue.on_market(quote(2, print(100))).unwrap();
    assert!(
        venue
            .drain_reports(2)
            .iter()
            .all(|r| r.report == VenueReport::NewAck)
    );
    venue.on_market(quote(3, print(99))).unwrap();
    assert_eq!(venue.archive_terminal_orders(), 0);
    let mut order = Order::pending(buy.client_order_id.clone(), qty(1));
    let mut ledger = Ledger::new(1000);
    let reports = venue.drain_reports(5);
    assert_eq!(reports.len(), 1);
    reports[0].apply_to(&mut order, &mut ledger).unwrap();
    assert_eq!(ledger.snapshot().cash_quote, 899);
    assert_eq!(venue.archive_terminal_orders(), 1);
    assert!(matches!(
        venue.submit(buy, 5),
        Err(SimulatorError::DuplicateClientOrderId(_))
    ));
    assert_eq!(
        venue
            .reconcile(&sell.client_order_id, 5)
            .unwrap()
            .filled_lots,
        0
    );
    venue.cancel(&sell.client_order_id, 5).unwrap();
    assert_eq!(venue.archive_terminal_orders(), 0);
    venue.drain_reports(6);
    assert_eq!(venue.archive_terminal_orders(), 1);
    venue.on_market(quote(7, None)).unwrap();
}
