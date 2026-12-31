use criterion::{Criterion, criterion_group, criterion_main};
use quant_engine::trend::{Crossover, Mark, SAMPLE, prices, replay, replay_into};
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
            black_box(reused.len())
        })
    });
}
criterion_group!(benches, trend);
criterion_main!(benches);
