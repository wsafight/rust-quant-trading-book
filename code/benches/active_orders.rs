//! 比较不同活跃订单规模下无成交帧的撮合开销。

use criterion::{BenchmarkId, Criterion, criterion_group, criterion_main};
use quant_engine::domain::{ClientOrderId, PriceTicks, QtyLots, Side};
use quant_engine::simulator::{
    FillModel, MarketObservation, MarketTrade, SimOrderRequest, SimulatedVenue, SimulatorConfig,
};
use std::hint::black_box;

fn active_orders(c: &mut Criterion) {
    let price = |n| PriceTicks::new(n).unwrap();
    let qty = QtyLots::new(1).unwrap();
    let mut group = c.benchmark_group("active_orders");
    for model in [FillModel::L2Queue, FillModel::Touch] {
        for size in [10, 1000, 10000] {
            let mut venue = SimulatedVenue::new(
                SimulatorConfig {
                    send_latency_ns: 0,
                    new_ack_latency_ns: 0,
                    cancel_latency_ns: 0,
                    cancel_ack_latency_ns: 0,
                    fill_report_latency_ns: 0,
                    maker_fee_bps: 0,
                    taker_fee_bps: 0,
                    fill_model: model,
                },
                "SIM",
                "paper",
                "AAA",
            );
            for i in 0..size {
                venue
                    .submit(
                        SimOrderRequest {
                            client_order_id: ClientOrderId::new(format!("order-{i}")).unwrap(),
                            side: Side::Buy,
                            price: price(100 + (i * 37) % 100),
                            qty,
                            queue_ahead_lots: 0,
                        },
                        0,
                    )
                    .unwrap();
            }
            venue.drain_reports(0);
            // Unmarketable print keeps the active set constant across iterations.
            let tick = MarketObservation {
                at_ns: 1,
                best_bid: price(200),
                best_ask: price(201),
                trade: Some(MarketTrade {
                    aggressor: Side::Sell,
                    price: price(200),
                    qty,
                }),
            };
            group.bench_function(
                BenchmarkId::new(
                    if model == FillModel::Touch {
                        "touch"
                    } else {
                        "passive"
                    },
                    size,
                ),
                |b| b.iter(|| venue.on_market(black_box(tick)).unwrap()),
            );
        }
    }
    group.finish();
}
// criterion_group! generates an undocumented public function. Keep it private here.
mod suite {
    use super::*;
    criterion_group!(benches, active_orders);
}
use suite::benches;
criterion_main!(benches);
