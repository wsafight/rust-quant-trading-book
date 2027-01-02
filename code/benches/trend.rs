//! 分离日频序列解析与信号回放的性能基准。

use criterion::{BenchmarkId, Criterion, criterion_group, criterion_main};
use quant_engine::domain::PriceTicks;
use quant_engine::trend::{
    Crossover, Mark, SAMPLE, SCALE, prices, replay, replay_into, replay_with_initial_into,
};
use std::hint::black_box;

fn trend(c: &mut Criterion) {
    let series = prices(SAMPLE).unwrap();
    let signal = Crossover::new(2, 5).unwrap();
    let mut reused: Vec<Mark> = Vec::with_capacity(series.len());
    c.bench_function("trend/parse", |b| {
        b.iter(|| prices(black_box(SAMPLE)).unwrap())
    });
    c.bench_function("trend/replay_alloc", |b| {
        b.iter(|| replay(black_box(&series), black_box(&signal), black_box(10)).unwrap())
    });
    c.bench_function("trend/replay_reuse", |b| {
        b.iter(|| {
            replay_into(
                black_box(&series),
                black_box(&signal),
                black_box(10),
                &mut reused,
            )
            .unwrap();
            black_box(reused.as_slice());
        })
    });

    // Compare allocation vs buffer reuse across a larger synthetic series (1,000 days).
    let long_series: Vec<PriceTicks> = (0..1_000_i64)
        .map(|i| PriceTicks::new(100 + ((i * 7) % 15) - 7).unwrap())
        .collect();
    let mut long_reused: Vec<Mark> = Vec::with_capacity(long_series.len());
    let mut group = c.benchmark_group("trend/scale");
    group.bench_with_input(BenchmarkId::new("alloc", 1_000), &long_series, |b, data| {
        b.iter(|| {
            let mut out = Vec::with_capacity(data.len());
            replay_with_initial_into(
                black_box(data),
                black_box(&signal),
                black_box(10),
                100_000 * SCALE,
                &mut out,
            )
            .unwrap();
            black_box(out)
        })
    });
    group.bench_with_input(BenchmarkId::new("reuse", 1_000), &long_series, |b, data| {
        b.iter(|| {
            replay_with_initial_into(
                black_box(data),
                black_box(&signal),
                black_box(10),
                100_000 * SCALE,
                &mut long_reused,
            )
            .unwrap();
            black_box(long_reused.as_slice());
        })
    });
    let wide = Crossover::new(100, 500).unwrap();
    group.bench_function("wide_100_500", |b| {
        b.iter(|| {
            replay_with_initial_into(
                black_box(&long_series),
                black_box(&wide),
                10,
                100_000 * SCALE,
                &mut long_reused,
            )
            .unwrap();
            black_box(long_reused.as_slice());
        })
    });
    group.finish();
}
// criterion_group! generates an undocumented public function. Keep it private here.
mod suite {
    use super::*;
    criterion_group!(benches, trend);
}
use suite::benches;
criterion_main!(benches);
