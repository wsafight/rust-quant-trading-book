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

/// A signal observes only completed closes. True means hold one unit, not buy one more.
pub trait Signal {
    fn long(&self, history: &[PriceTicks]) -> bool;
}

#[derive(Debug, Clone, Copy)]
pub struct Crossover {
    fast: usize,
    slow: usize,
}

impl Crossover {
    pub fn new(fast: usize, slow: usize) -> Result<Self, &'static str> {
        if fast == 0 || fast >= slow || slow > 10_000 {
            return Err("invalid windows");
        }
        Ok(Self { fast, slow })
    }
}

impl Signal for Crossover {
    fn long(&self, history: &[PriceTicks]) -> bool {
        if history.len() < self.slow {
            return false;
        }
        let sum = |n: usize| {
            history[history.len() - n..]
                .iter()
                .map(|p| i128::from(p.get()))
                .sum::<i128>()
        };
        sum(self.fast) * self.slow as i128 > sum(self.slow) * self.fast as i128
    }
}

#[cfg(test)]
#[test]
fn signal_warmup_and_ties() {
    let p = prices(SAMPLE).unwrap();
    let s = Crossover::new(2, 5).unwrap();
    assert!(!s.long(&p[..4]));
    assert!(s.long(&p[..5]));
    assert!(!s.long(&[p[0]; 5]));
    assert!(Crossover::new(0, 1).is_err());
    assert!(Crossover::new(3, 3).is_err());
}
