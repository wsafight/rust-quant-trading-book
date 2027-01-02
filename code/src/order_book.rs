use std::collections::BTreeMap;
use std::fmt;

use crate::domain::{PriceTicks, QtyLots};

/// 价格与绝对手数；增量中零手表示删除该档。
pub type Level = (PriceTicks, i64);

/// 按可见深度立即成交的估算，不含费用。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SweepEstimate {
    /// 已成交手数。
    pub filled_lots: i64,
    /// 可见深度不足以成交的手数。
    pub unfilled_lots: i64,
    /// 成交价格刻度乘手数的合计。
    pub total_notional_ticks: i128,
    /// 实际消耗的档位数。
    pub levels_swept: usize,
}

/// 可替换本地订单簿的全量深度。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Snapshot {
    /// 快照水位。
    pub sequence: u64,
    /// 买侧价格档与绝对数量。
    pub bids: Vec<Level>,
    /// 卖侧价格档与绝对数量。
    pub asks: Vec<Level>,
}

/// 以绝对数量更新档位的连续序号区间。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Delta {
    /// 增量覆盖的最小序号。
    pub first_sequence: u64,
    /// 增量覆盖的最大序号。
    pub last_sequence: u64,
    /// 买侧价格档与绝对数量。
    pub bids: Vec<Level>,
    /// 卖侧价格档与绝对数量。
    pub asks: Vec<Level>,
}

/// 拒绝行情更新的原因。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum BookError {
    /// 档位数量为负。
    InvalidLevelQty(i64),
    /// 增量序号区间倒置。
    InvalidSequenceRange {
        /// 收到的起始序号。
        first: u64,
        /// 收到的结束序号。
        last: u64,
    },
    /// 无法按本地衔接规则续接增量。
    SequenceGap {
        /// 本地期待的下一序号。
        expected: u64,
        /// 本次收到的值。
        received: u64,
    },
    /// 快照早于当前水位。
    StaleSnapshot {
        /// 当前快照或增量水位。
        current: u64,
        /// 本次收到的值。
        received: u64,
    },
    /// 买一价不低于卖一价。
    CrossedBook {
        /// 买一价格刻度。
        best_bid: i64,
        /// 卖一价格刻度。
        best_ask: i64,
    },
    /// 必须先载入有效快照。
    NeedsSnapshot,
}

impl fmt::Display for BookError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::InvalidLevelQty(qty) => write!(f, "level quantity cannot be negative: {qty}"),
            Self::InvalidSequenceRange { first, last } => {
                write!(f, "invalid sequence range: {first}..={last}")
            }
            Self::SequenceGap { expected, received } => {
                write!(f, "sequence gap: expected {expected}, received {received}")
            }
            Self::StaleSnapshot { current, received } => {
                write!(
                    f,
                    "stale snapshot: received sequence {received} behind current {current}"
                )
            }
            Self::CrossedBook { best_bid, best_ask } => {
                write!(f, "crossed book: best bid {best_bid}, best ask {best_ask}")
            }
            Self::NeedsSnapshot => f.write_str("book needs a fresh snapshot"),
        }
    }
}

impl std::error::Error for BookError {}

/// L2 price-level order book that enforces sequence continuity and non-crossed spread invariants.
///
/// ```
/// use quant_engine::domain::PriceTicks;
/// use quant_engine::order_book::{Delta, OrderBook, Snapshot};
///
/// let mut book = OrderBook::default();
/// book.apply_snapshot(Snapshot {
///     sequence: 10,
///     bids: vec![(PriceTicks::new(100).unwrap(), 5)],
///     asks: vec![(PriceTicks::new(102).unwrap(), 4)],
/// }).unwrap();
/// book.apply_delta(Delta {
///     first_sequence: 11,
///     last_sequence: 11,
///     bids: vec![(PriceTicks::new(101).unwrap(), 3)],
///     asks: vec![],
/// }).unwrap();
/// assert_eq!(book.best_bid(), Some((PriceTicks::new(101).unwrap(), 3)));
/// assert!(book.is_tradable());
/// ```
#[derive(Debug, Clone, Default)]
pub struct OrderBook {
    bids: BTreeMap<PriceTicks, QtyLots>,
    asks: BTreeMap<PriceTicks, QtyLots>,
    last_sequence: Option<u64>,
    synced_first_delta: bool,
    valid: bool,
}

impl OrderBook {
    /// 创建等待首份快照的订单簿。
    #[must_use]
    pub fn new() -> Self {
        Self::default()
    }

    /// 加载全量深度并重置首帧衔接状态。
    ///
    /// # Errors
    /// 快照过旧、数量非法或形成交叉盘口。
    pub fn apply_snapshot(&mut self, snapshot: Snapshot) -> Result<(), BookError> {
        if let Some(current) = self.last_sequence {
            if snapshot.sequence < current {
                return Err(BookError::StaleSnapshot {
                    current,
                    received: snapshot.sequence,
                });
            }
        }
        let mut bids = BTreeMap::new();
        let mut asks = BTreeMap::new();
        if let Err(error) = apply_levels(&mut bids, snapshot.bids)
            .and_then(|_| apply_levels(&mut asks, snapshot.asks))
            .and_then(|_| validate_spread(&bids, &asks))
        {
            self.valid = false;
            return Err(error);
        }

        self.bids = bids;
        self.asks = asks;
        self.last_sequence = Some(snapshot.sequence);
        self.synced_first_delta = false;
        self.valid = true;
        Ok(())
    }

    /// 应用绝对数量更新；首帧允许覆盖下一序号。
    ///
    /// # Errors
    /// 需要快照、序号不连续、数量非法或盘口交叉。
    pub fn apply_delta(&mut self, delta: Delta) -> Result<(), BookError> {
        let Some(last_sequence) = self.last_sequence else {
            return Err(BookError::NeedsSnapshot);
        };
        if !self.valid {
            return Err(BookError::NeedsSnapshot);
        }
        if delta.first_sequence > delta.last_sequence {
            self.valid = false;
            return Err(BookError::InvalidSequenceRange {
                first: delta.first_sequence,
                last: delta.last_sequence,
            });
        }

        if delta.last_sequence <= last_sequence {
            return Ok(());
        }

        let Some(expected) = last_sequence.checked_add(1) else {
            self.valid = false;
            return Err(BookError::NeedsSnapshot);
        };
        // Local conservative policy: allow overlap only when bridging a snapshot.
        // Binance Spot documents U > L + 1 as a gap, not every steady-state overlap.
        let continuous = if self.synced_first_delta {
            delta.first_sequence == expected
        } else {
            delta.first_sequence <= expected && expected <= delta.last_sequence
        };
        if !continuous {
            self.valid = false;
            return Err(BookError::SequenceGap {
                expected,
                received: delta.first_sequence,
            });
        }

        // Mutate in place to avoid O(N) full-book clones on every tick.
        // Any invariant failure invalidates the book (`self.valid = false`), hiding all levels
        // until a fresh snapshot replaces both sides.
        if let Err(error) = apply_levels(&mut self.bids, delta.bids)
            .and_then(|_| apply_levels(&mut self.asks, delta.asks))
            .and_then(|_| validate_spread(&self.bids, &self.asks))
        {
            self.valid = false;
            return Err(error);
        }

        self.last_sequence = Some(delta.last_sequence);
        self.synced_first_delta = true;
        Ok(())
    }

    /// 返回最优买档的价格与数量。
    #[must_use]
    pub fn best_bid(&self) -> Option<Level> {
        self.valid
            .then(|| {
                self.bids
                    .last_key_value()
                    .map(|(price, qty)| (*price, qty.get()))
            })
            .flatten()
    }

    /// 返回最优卖档的价格与数量。
    #[must_use]
    pub fn best_ask(&self) -> Option<Level> {
        self.valid
            .then(|| {
                self.asks
                    .first_key_value()
                    .map(|(price, qty)| (*price, qty.get()))
            })
            .flatten()
    }

    /// Returns up to `depth` L2 bid levels from highest price to lowest price as strongly typed `QtyLots`.
    #[must_use]
    pub fn top_bids(&self, depth: usize) -> Vec<(PriceTicks, QtyLots)> {
        if !self.valid || depth == 0 {
            return Vec::new();
        }
        self.bids
            .iter()
            .rev()
            .take(depth)
            .map(|(&price, &lots)| (price, lots))
            .collect()
    }

    /// Returns up to `depth` L2 ask levels from lowest price to highest price as strongly typed `QtyLots`.
    #[must_use]
    pub fn top_asks(&self, depth: usize) -> Vec<(PriceTicks, QtyLots)> {
        if !self.valid || depth == 0 {
            return Vec::new();
        }
        self.asks
            .iter()
            .take(depth)
            .map(|(&price, &lots)| (price, lots))
            .collect()
    }

    /// Simulates walking the ask side of the L2 book for a market buy order without mutating the book.
    #[must_use]
    pub fn sweep_ask(&self, target: QtyLots) -> Option<SweepEstimate> {
        if !self.valid {
            return None;
        }
        let mut remaining = target.get();
        let mut filled = 0_i64;
        let mut notional = 0_i128;
        let mut levels_swept = 0_usize;
        for (&price, &qty) in &self.asks {
            if remaining == 0 {
                break;
            }
            let take = remaining.min(qty.get());
            notional =
                notional.checked_add(i128::from(price.get()).checked_mul(i128::from(take))?)?;
            filled = filled.checked_add(take)?;
            remaining -= take;
            levels_swept += 1;
        }
        Some(SweepEstimate {
            filled_lots: filled,
            unfilled_lots: remaining,
            total_notional_ticks: notional,
            levels_swept,
        })
    }

    /// Simulates walking the bid side of the L2 book (highest bid to lowest) for a market sell order.
    #[must_use]
    pub fn sweep_bid(&self, target: QtyLots) -> Option<SweepEstimate> {
        if !self.valid {
            return None;
        }
        let mut remaining = target.get();
        let mut filled = 0_i64;
        let mut notional = 0_i128;
        let mut levels_swept = 0_usize;
        for (&price, &qty) in self.bids.iter().rev() {
            if remaining == 0 {
                break;
            }
            let take = remaining.min(qty.get());
            notional =
                notional.checked_add(i128::from(price.get()).checked_mul(i128::from(take))?)?;
            filled = filled.checked_add(take)?;
            remaining -= take;
            levels_swept += 1;
        }
        Some(SweepEstimate {
            filled_lots: filled,
            unfilled_lots: remaining,
            total_notional_ticks: notional,
            levels_swept,
        })
    }

    /// Reports that the latest snapshot/delta chain passed structural checks.
    #[must_use]
    pub const fn is_structurally_valid(&self) -> bool {
        self.valid
    }

    /// Reports whether both sides have a usable top level for trading.
    /// Freshness is a separate, timestamp-based decision owned by the caller.
    #[must_use]
    pub fn is_tradable(&self) -> bool {
        self.valid && self.best_bid().is_some() && self.best_ask().is_some()
    }

    /// Backwards-compatible alias for structural validity.
    #[must_use]
    pub const fn is_valid(&self) -> bool {
        self.is_structurally_valid()
    }

    /// 返回最近接受的序号水位。
    #[must_use]
    pub const fn last_sequence(&self) -> Option<u64> {
        self.last_sequence
    }
}

fn apply_levels(
    book: &mut BTreeMap<PriceTicks, QtyLots>,
    levels: Vec<Level>,
) -> Result<(), BookError> {
    for (price, qty) in levels {
        match qty {
            ..=-1 => return Err(BookError::InvalidLevelQty(qty)),
            0 => {
                book.remove(&price);
            }
            positive => {
                let lots = QtyLots::new(positive).map_err(|_| BookError::InvalidLevelQty(qty))?;
                book.insert(price, lots);
            }
        }
    }
    Ok(())
}

fn validate_spread(
    bids: &BTreeMap<PriceTicks, QtyLots>,
    asks: &BTreeMap<PriceTicks, QtyLots>,
) -> Result<(), BookError> {
    if let (Some((bid, _)), Some((ask, _))) = (bids.last_key_value(), asks.first_key_value()) {
        if bid >= ask {
            return Err(BookError::CrossedBook {
                best_bid: bid.get(),
                best_ask: ask.get(),
            });
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn px(v: i64) -> PriceTicks {
        PriceTicks::new(v).unwrap()
    }

    #[test]
    fn l2_depth_and_sweep_walk_book_in_price_priority() {
        let mut book = OrderBook::new();
        book.apply_snapshot(Snapshot {
            sequence: 1,
            bids: vec![(px(99), 10), (px(100), 5)],
            asks: vec![(px(101), 8), (px(102), 12), (px(105), 20)],
        })
        .unwrap();

        let bids = book.top_bids(2);
        assert_eq!(bids[0], (px(100), QtyLots::new(5).unwrap()));
        assert_eq!(bids[1], (px(99), QtyLots::new(10).unwrap()));

        let asks = book.top_asks(2);
        assert_eq!(asks[0], (px(101), QtyLots::new(8).unwrap()));
        assert_eq!(asks[1], (px(102), QtyLots::new(12).unwrap()));

        let sweep = book.sweep_ask(QtyLots::new(25).unwrap()).unwrap();
        assert_eq!(
            sweep,
            SweepEstimate {
                filled_lots: 25,
                unfilled_lots: 0,
                total_notional_ticks: 8 * 101 + 12 * 102 + 5 * 105,
                levels_swept: 3,
            }
        );

        let partial = book.sweep_ask(QtyLots::new(50).unwrap()).unwrap();
        assert_eq!(partial.filled_lots, 40);
        assert_eq!(partial.unfilled_lots, 10);
    }
}
