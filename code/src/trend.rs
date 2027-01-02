//! Small, deterministic close-to-close study. This is not an exchange simulator.
use crate::domain::PriceTicks;

/// Invalid study data, parameters or monetary state.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TrendError {
    /// Expected day,close.
    Header,
    /// Missing close.
    MissingClose,
    /// Nonconsecutive day.
    DaySequence,
    /// Invalid close.
    InvalidClose,
    /// Nonpositive close.
    NonpositiveClose,
    /// No prices.
    EmptySeries,
    /// Invalid windows.
    InvalidWindows,
    /// Invalid study input.
    InvalidStudy,
    /// Cash overflow.
    CashOverflow,
    /// Insufficient cash.
    InsufficientCash,
    /// Equity overflow.
    EquityOverflow,
}

impl std::fmt::Display for TrendError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(match self {
            Self::Header => "expected day,close",
            Self::MissingClose => "missing close",
            Self::DaySequence => "nonconsecutive day",
            Self::InvalidClose => "invalid close",
            Self::NonpositiveClose => "nonpositive close",
            Self::EmptySeries => "no prices",
            Self::InvalidWindows => "invalid windows",
            Self::InvalidStudy => "invalid study input",
            Self::CashOverflow => "cash overflow",
            Self::InsufficientCash => "insufficient cash",
            Self::EquityOverflow => "equity overflow",
        })
    }
}

impl std::error::Error for TrendError {}

/// 内嵌的 24 日合成基准 CSV。
pub const SAMPLE: &str = include_str!("../fixtures/trend.csv");

/// Parses a canonical positive base-10 integer without leading zeros or heap allocation.
fn parse_strict_positive_usize(raw: &str) -> Option<usize> {
    if raw.is_empty() || raw.starts_with('0') || !raw.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    raw.parse().ok()
}

/// Only the two unquoted integer columns of the teaching fixture are accepted.
///
/// # Errors
/// 表头、日序或报价不合法，或没有数据行。
pub fn prices(csv: &str) -> Result<Vec<PriceTicks>, TrendError> {
    let mut lines = csv.lines();
    if lines.next() != Some("day,close") {
        return Err(TrendError::Header);
    }
    let mut out = Vec::new();
    for (i, line) in lines.enumerate() {
        let (day, price) = line.split_once(',').ok_or(TrendError::MissingClose)?;
        if parse_strict_positive_usize(day) != Some(i + 1) {
            return Err(TrendError::DaySequence);
        }
        if price.is_empty()
            || !price.bytes().all(|b| b.is_ascii_digit())
            || (price.len() > 1 && price.starts_with('0'))
        {
            return Err(TrendError::InvalidClose);
        }
        let value = price.parse().map_err(|_| TrendError::InvalidClose)?;
        out.push(PriceTicks::new(value).map_err(|_| TrendError::NonpositiveClose)?);
    }
    if out.is_empty() {
        return Err(TrendError::EmptySeries);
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
        "day,close\n+1,100",
        "day,close\n1,+100",
        "day,close\n01,100",
        "day,close\n1,0100",
    ] {
        assert!(prices(bad).is_err(), "expected Err for {bad:?}");
    }
}

/// Simple moving average over the trailing `window` prices (requires `window >= 1` and enough history).
#[must_use]
pub fn sma(history: &[PriceTicks], window: usize) -> Option<f64> {
    if window == 0 || history.len() < window {
        return None;
    }
    let sum: i128 = history[history.len() - window..]
        .iter()
        .map(|p| i128::from(p.get()))
        .sum();
    Some(sum as f64 / window as f64)
}

/// Exponential moving average seeded with the first price, using f64 updates.
#[must_use]
pub fn ema(history: &[PriceTicks], window: usize) -> Option<f64> {
    if window == 0 || history.is_empty() {
        return None;
    }
    let alpha = 2.0 / (window as f64 + 1.0);
    let mut acc = history[0].get() as f64;
    for &p in &history[1..] {
        acc += alpha * (p.get() as f64 - acc);
    }
    acc.is_finite().then_some(acc)
}

/// Sample standard deviation (`n - 1` denominator) over the trailing `window` prices.
#[must_use]
pub fn sample_std(history: &[PriceTicks], window: usize) -> Option<f64> {
    if window < 2 || history.len() < window {
        return None;
    }
    let slice = &history[history.len() - window..];
    let mean = sma(slice, window)?;
    let var = slice
        .iter()
        .map(|p| {
            let d = p.get() as f64 - mean;
            d * d
        })
        .sum::<f64>()
        / (window as f64 - 1.0);
    let std = var.sqrt();
    std.is_finite().then_some(std)
}

#[cfg(test)]
#[test]
fn rolling_indicators_match_hand_checks() {
    let p = prices(SAMPLE).unwrap();
    assert_eq!(sma(&p[..4], 5), None);
    assert!((sma(&p[..5], 5).unwrap() - 100.4).abs() < 1e-12);
    assert!((sma(&p[..5], 2).unwrap() - 102.5).abs() < 1e-12);
    // Constant series stays exact when the f64 EMA residual is zero.
    let flat = [PriceTicks::new(100).unwrap(); 8];
    assert_eq!(ema(&flat, 5), Some(100.0));
    assert_eq!(sample_std(&flat, 1), None);
    assert_eq!(sample_std(&flat, 5), Some(0.0));
    let trio = [
        PriceTicks::new(100).unwrap(),
        PriceTicks::new(102).unwrap(),
        PriceTicks::new(104).unwrap(),
    ];
    assert!((sample_std(&trio, 3).unwrap() - 2.0).abs() < 1e-12);
}

/// A signal observes only completed closes. True means hold one unit, not buy one more.
pub trait Signal {
    /// 仅根据已结束的历史判断下一期是否持仓。
    fn long(&self, history: &[PriceTicks]) -> bool;

    /// A fresh evaluator per replay. Call once per growing prefix (lengths 1, 2, ...).
    /// The evaluator never receives a future close. Stateless signals need no override.
    fn sequential(&self) -> impl FnMut(&[PriceTicks]) -> bool
    where
        Self: Sized,
    {
        |history| self.long(history)
    }
}

/// 快均线严格高于慢均线才持有一单位。
#[derive(Debug, Clone, Copy)]
pub struct Crossover {
    fast: usize,
    slow: usize,
}

impl Crossover {
    /// 创建严格短窗小于长窗的均线规则。
    ///
    /// # Errors
    /// 窗口不满足 1 ≤ fast < slow ≤ 10000。
    pub fn new(fast: usize, slow: usize) -> Result<Self, TrendError> {
        if fast == 0 || fast >= slow || slow > 10_000 {
            return Err(TrendError::InvalidWindows);
        }
        Ok(Self { fast, slow })
    }
}

impl Signal for Crossover {
    fn sequential(&self) -> impl FnMut(&[PriceTicks]) -> bool {
        let (mut fast_sum, mut slow_sum) = (0_i128, 0_i128);
        move |history| {
            let (&latest, past) = history.split_last().expect("nonempty replay prefix");
            let update = |sum: &mut i128, n: usize| {
                *sum += i128::from(latest.get());
                if past.len() >= n {
                    *sum -= i128::from(past[past.len() - n].get());
                }
            };
            update(&mut fast_sum, self.fast);
            update(&mut slow_sum, self.slow);
            history.len() >= self.slow
                && fast_sum * self.slow as i128 > slow_sum * self.fast as i128
        }
    }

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
fn sequential_matches_reference_on_every_prefix() {
    let p: Vec<_> = (0..1300)
        .map(|i| PriceTicks::new(i64::MAX - (i * 43 % 97)).unwrap())
        .collect();
    for (fast, slow) in [(1, 2), (2, 5), (10, 100), (100, 500), (999, 1000)] {
        let s = Crossover::new(fast, slow).unwrap();
        let mut rolling = s.sequential();
        for len in 1..=p.len() {
            assert_eq!(rolling(&p[..len]), s.long(&p[..len]), "prefix {len}");
        }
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
/// 默认初始现金，按 SCALE 计。
pub const INITIAL: i128 = 1_000 * SCALE;

/// 日终研究记录，金额以万分之一报价单位表示。
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Mark {
    /// 从一开始的交易日序号。
    pub day: usize,
    /// 当日收盘报价，未乘金额刻度。
    pub close: i64,
    /// 日终是否持有一单位。
    pub long: bool,
    /// 当日成交费用，按 SCALE 计。
    pub fee: i128,
    /// 日终现金加持仓市值，按 SCALE 计。
    pub equity: i128,
}

/// 以默认本金按下一日收盘价执行信号。
///
/// # Errors
/// 输入为空、费用或本金无效、现金不足或金额溢出。
pub fn replay(
    series: &[PriceTicks],
    signal: &impl Signal,
    cost_bps: u16,
) -> Result<Vec<Mark>, TrendError> {
    let mut log = Vec::with_capacity(series.len());
    replay_into(series, signal, cost_bps, &mut log)?;
    Ok(log)
}

/// Replays into a caller-owned buffer with an explicit initial cash balance (in `SCALE` units).
/// On any error the output is empty, never a stale log or partial replay.
///
/// # Errors
/// 输入为空、费用或本金无效、现金不足或金额溢出。
pub fn replay_with_initial_into(
    series: &[PriceTicks],
    signal: &impl Signal,
    cost_bps: u16,
    initial_cash: i128,
    out: &mut Vec<Mark>,
) -> Result<(), TrendError> {
    out.clear();
    let result = append_marks(series, signal, cost_bps, initial_cash, out);
    if result.is_err() {
        out.clear();
    }
    result
}

fn append_marks(
    series: &[PriceTicks],
    signal: &impl Signal,
    cost_bps: u16,
    initial_cash: i128,
    out: &mut Vec<Mark>,
) -> Result<(), TrendError> {
    if series.is_empty() || cost_bps > 10_000 || initial_cash <= 0 {
        return Err(TrendError::InvalidStudy);
    }
    out.reserve(series.len());
    let mut decide = signal.sequential();
    let mut cash = initial_cash;
    let mut long = false;
    for (i, &price) in series.iter().enumerate() {
        let target = i > 0 && decide(&series[..i]);
        let amount = i128::from(price.get());
        let mut fee = 0;
        if target != long {
            fee = amount * i128::from(cost_bps);
            let delta = if target { -amount } else { amount } * SCALE - fee;
            cash = cash.checked_add(delta).ok_or(TrendError::CashOverflow)?;
            if cash < 0 {
                return Err(TrendError::InsufficientCash);
            }
            long = target;
        }
        let equity = cash
            .checked_add(if long { amount * SCALE } else { 0 })
            .ok_or(TrendError::EquityOverflow)?;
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

/// Replays into a caller-owned buffer using default `INITIAL` cash so hot-path benchmarks isolate compute from heap allocation.
///
/// # Errors
/// 输入为空、费用或本金无效、现金不足或金额溢出。
pub fn replay_into(
    series: &[PriceTicks],
    signal: &impl Signal,
    cost_bps: u16,
    out: &mut Vec<Mark>,
) -> Result<(), TrendError> {
    replay_with_initial_into(series, signal, cost_bps, INITIAL, out)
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
    let mut reused = log.clone();
    assert!(replay_into(&expensive, &Crossover::new(1, 2).unwrap(), 0, &mut reused).is_err());
    assert!(reused.is_empty());
    reused.extend(log);
    assert!(replay_into(&[], &signal, 0, &mut reused).is_err());
    assert!(reused.is_empty());
}

/// 从指定期初权益起算的区间统计。
#[derive(Debug, PartialEq)]
pub struct Performance {
    /// 区间末权益减期初权益，按 SCALE 计。
    pub net_pnl: i128,
    /// 区间费用合计，按 SCALE 计。
    pub fees: i128,
    /// 区间内仓位切换次数。
    pub fills: usize,
    /// 相对历史峰值的最大回撤，以非负小数表示。
    pub max_drawdown: f64,
}

/// Evaluates performance over a full log or a sub-window starting from `(starting_equity, initial_long)`.
#[must_use]
pub fn performance_from(
    log: &[Mark],
    starting_equity: i128,
    initial_long: bool,
) -> Option<Performance> {
    if starting_equity <= 0 {
        return None;
    }
    let mut peak = starting_equity;
    let mut max_drawdown = 0_f64;
    let mut fills = 0;
    let mut fees = 0_i128;
    let mut long = initial_long;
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
        net_pnl: log.last()?.equity.checked_sub(starting_equity)?,
        fees,
        fills,
        max_drawdown,
    })
}

/// For full logs produced by `replay`. Includes the starting balance in the peak.
#[must_use]
pub fn performance(log: &[Mark]) -> Option<Performance> {
    performance_from(log, INITIAL, false)
}

/// Computes period-by-period simple returns starting from `starting_equity`.
#[must_use]
pub fn simple_returns(log: &[Mark], starting_equity: i128) -> Option<Vec<f64>> {
    if log.is_empty() || starting_equity <= 0 {
        return None;
    }
    let mut out = Vec::with_capacity(log.len());
    let mut prev = starting_equity as f64;
    for row in log {
        if row.equity < 0 || prev <= 0.0 {
            return None;
        }
        let curr = row.equity as f64;
        let ret = (curr - prev) / prev;
        if !ret.is_finite() {
            return None;
        }
        out.push(ret);
        prev = curr;
    }
    Some(out)
}

/// Computes unannualized per-period Sharpe ratio (`mean / sample_std`, zero risk-free rate),
/// returning `None` for fewer than 2 periods, non-finite inputs, or zero volatility.
#[must_use]
pub fn unannualized_sharpe(returns: &[f64]) -> Option<f64> {
    if returns.len() < 2 || returns.iter().any(|r| !r.is_finite()) {
        return None;
    }
    let n = returns.len() as f64;
    let mean = returns.iter().sum::<f64>() / n;
    let var = returns.iter().map(|r| (r - mean).powi(2)).sum::<f64>() / (n - 1.0);
    let std = var.sqrt();
    if !std.is_finite() || std <= 1e-12 {
        return None;
    }
    let ratio = mean / std;
    ratio.is_finite().then_some(ratio)
}

#[cfg(test)]
#[test]
fn measured_performance() {
    let p = prices(SAMPLE).unwrap();
    let signal = Crossover::new(2, 5).unwrap();
    let log = replay(&p, &signal, 10).unwrap();
    let stats = performance(&log).unwrap();
    assert_eq!((stats.fills, stats.fees, stats.net_pnl), (6, 6170, -236170));
    assert!((stats.max_drawdown - 0.026434).abs() < 1e-6);
    // Out-of-sample segment performance starts cleanly from day 12 equity and position.
    let oos = performance_from(&log[12..], log[11].equity, log[11].long).unwrap();
    assert_eq!((oos.fills, oos.net_pnl), (4, -184_080));
    let rets = simple_returns(&log, INITIAL).unwrap();
    assert_eq!(rets.len(), 24);
    assert!(unannualized_sharpe(&rets).unwrap() < 0.0);
    assert_eq!(unannualized_sharpe(&[0.01, 0.01, 0.01]), None);
    let free = performance(&replay(&p, &signal, 0).unwrap()).unwrap();
    assert_eq!(free.net_pnl - stats.net_pnl, stats.fees);
    assert_eq!(free.fills, stats.fills);
    assert_eq!(performance(&[]), None);
    let mut bad = log;
    bad[0].equity = -1;
    assert_eq!(performance(&bad), None);
}
