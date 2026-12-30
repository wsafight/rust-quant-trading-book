//! Small, deterministic close-to-close study. This is not an exchange simulator.
use crate::domain::PriceTicks;

pub const SAMPLE: &str = include_str!("../fixtures/trend.csv");

/// Only the two unquoted integer columns of the teaching fixture are accepted.
pub fn prices(csv: &str) -> Result<Vec<PriceTicks>, &'static str> {
    let mut lines = csv.lines();
    if lines.next() != Some("day,close") {
        return Err("expected day,close");
    }
    let mut out = Vec::new();
    for (i, line) in lines.enumerate() {
        let (day, price) = line.split_once(',').ok_or("missing close")?;
        if day.parse::<usize>() != Ok(i + 1) {
            return Err("nonconsecutive day");
        }
        let value = price.parse().map_err(|_| "invalid close")?;
        out.push(PriceTicks::new(value).map_err(|_| "nonpositive close")?);
    }
    if out.is_empty() {
        return Err("no prices");
    }
    Ok(out)
}

#[cfg(test)]
#[test]
fn input_contract() {
    assert_eq!(prices(SAMPLE).unwrap().len(), 24);
    for bad in [
        "",
        "day,close",
        "day,close\n2,1",
        "day,close\n1,0",
        "day,close\n1,3\n1,4",
        "day,close\n1,2,3",
    ] {
        assert!(prices(bad).is_err());
    }
}
