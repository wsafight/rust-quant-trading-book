use criterion::{Criterion, criterion_group, criterion_main};
use quant_engine::trend::{Crossover, SAMPLE, prices, replay};
use std::hint::black_box;

fn trend(c: &mut Criterion) {
    let series = prices(SAMPLE).unwrap();
    let signal = Crossover::new(2, 5).unwrap();
    c.bench_function("trend/parse", |b| {
        b.iter(|| prices(black_box(SAMPLE)).unwrap())
    });
    c.bench_function("trend/replay", |b| {
        b.iter(|| replay(black_box(&series), &signal, 10).unwrap())
    });
}
criterion_group!(benches, trend);
criterion_main!(benches);
