use std::hint::black_box;

use criterion::{Criterion, criterion_group, criterion_main};
use quant_engine::venue_fixture::parse_decimal;

fn bench_parse(c: &mut Criterion) {
    c.bench_function("venue_fixture/parse_level", |b| {
        b.iter(|| {
            let price = parse_decimal(black_box("60000.00"), 2).unwrap();
            let qty = parse_decimal(black_box("0.4200"), 2).unwrap();
            (price, qty)
        })
    });
}

criterion_group!(benches, bench_parse);
criterion_main!(benches);
