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

/// Money is in 1/10000 cash units, including fees. No implicit end-of-run liquidation.
pub const SCALE: i128 = 10_000;
pub const INITIAL: i128 = 1_000 * SCALE;

#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub struct Mark {
    pub day: usize,
    pub close: i64,
    pub long: bool,
    pub fee: i128,
    pub equity: i128,
}

pub fn replay(
    series: &[PriceTicks],
    signal: &impl Signal,
    cost_bps: u16,
) -> Result<Vec<Mark>, &'static str> {
    let mut log = Vec::with_capacity(series.len());
    replay_into(series, signal, cost_bps, &mut log)?;
    Ok(log)
}

/// Replays into a caller-owned buffer so hot-path benchmarks can isolate compute from heap allocation.
pub fn replay_into(
    series: &[PriceTicks],
    signal: &impl Signal,
    cost_bps: u16,
    out: &mut Vec<Mark>,
) -> Result<(), &'static str> {
    if series.is_empty() || cost_bps > 10_000 {
        return Err("invalid study input");
    }
    out.clear();
    out.reserve(series.len());
    let mut cash = INITIAL;
    let mut long = false;
    for (i, &price) in series.iter().enumerate() {
        let target = i > 0 && signal.long(&series[..i]);
        let amount = i128::from(price.get());
        let mut fee = 0;
        if target != long {
            fee = amount * i128::from(cost_bps);
            let delta = if target { -amount } else { amount } * SCALE - fee;
            cash = cash.checked_add(delta).ok_or("cash overflow")?;
            if cash < 0 {
                return Err("insufficient cash");
            }
            long = target;
        }
        let equity = cash
            .checked_add(if long { amount * SCALE } else { 0 })
            .ok_or("equity overflow")?;
        out.push(Mark {
            day: i + 1,
            close: price.get(),
            long,
            fee,
            equity,
        });
    }
    Ok(())
}

#[cfg(test)]
#[test]
fn delayed_fills_and_prefix_invariance() {
    let p = prices(SAMPLE).unwrap();
    let signal = Crossover::new(2, 5).unwrap();
    let log = replay(&p, &signal, 10).unwrap();
    assert!(!log[4].long);
    assert_eq!(log[5].fee, 1070);
    assert_eq!(log[11].equity, 9_947_910);
    assert_eq!(log[23].equity, 9_763_830);
    assert_eq!(replay(&p[..12], &signal, 10).unwrap(), log[..12]);
    let expensive = prices("day,close\n1,3\n2,4\n3,1001").unwrap();
    assert!(replay(&expensive, &Crossover::new(1, 2).unwrap(), 0).is_err());
}

#[derive(Debug, PartialEq)]
pub struct Performance {
    pub net_pnl: i128,
    pub fees: i128,
    pub fills: usize,
    pub max_drawdown: f64,
}

/// For logs produced by replay. Includes the starting balance in the peak.
pub fn performance(log: &[Mark]) -> Option<Performance> {
    let mut peak = INITIAL;
    let mut max_drawdown = 0_f64;
    let mut fills = 0;
    let mut fees = 0_i128;
    let mut long = false;
    for row in log {
        if row.equity < 0 || row.fee < 0 {
            return None;
        }
        peak = peak.max(row.equity);
        max_drawdown = max_drawdown.max(1.0 - row.equity as f64 / peak as f64);
        fills += usize::from(long != row.long);
        long = row.long;
        fees = fees.checked_add(row.fee)?;
    }
    Some(Performance {
        net_pnl: log.last()?.equity.checked_sub(INITIAL)?,
        fees,
        fills,
        max_drawdown,
    })
}

#[cfg(test)]
#[test]
fn measured_performance() {
    let p = prices(SAMPLE).unwrap();
    let signal = Crossover::new(2, 5).unwrap();
    let stats = performance(&replay(&p, &signal, 10).unwrap()).unwrap();
    assert_eq!((stats.fills, stats.fees, stats.net_pnl), (6, 6170, -236170));
    assert!((stats.max_drawdown - 0.026434).abs() < 1e-6);
    let free = performance(&replay(&p, &signal, 0).unwrap()).unwrap();
    assert_eq!(free.net_pnl - stats.net_pnl, stats.fees);
    assert_eq!(free.fills, stats.fills);
    assert_eq!(performance(&[]), None);
    let mut bad = replay(&p, &signal, 10).unwrap();
    bad[0].equity = -1;
    assert_eq!(performance(&bad), None);
}
