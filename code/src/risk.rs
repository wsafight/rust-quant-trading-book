use crate::domain::{PriceTicks, QtyLots, Side};
use std::fmt;

/// 尚未获准发送的下单意图。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct OrderIntent {
    /// 委托的买卖方向。
    pub side: Side,
    /// 以交易场所最小变动单位表示的价格。
    pub price: PriceTicks,
    /// 本次交易手数。
    pub qty: QtyLots,
}

/// 同一时点的交易开关、行情状态与双向敞口。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct RiskSnapshot {
    /// 为假时急停，拒绝所有新单。
    pub enabled: bool,
    /// 行情是否仍在时效窗口内。
    pub book_fresh: bool,
    /// 盘口是否满足交易条件。
    pub book_tradable: bool,
    /// 净持仓手数，负数表示空头。
    pub position_lots: i64,
    /// 活跃买单剩余手数。
    pub active_buy_lots: i64,
    /// 状态未知的买单风险手数。
    pub uncertain_buy_lots: i64,
    /// 活跃卖单剩余手数。
    pub active_sell_lots: i64,
    /// 状态未知的卖单风险手数。
    pub uncertain_sell_lots: i64,
    /// 多空共用的绝对持仓上限。
    pub max_abs_position_lots: i64,
    /// 单笔最大委托手数。
    pub max_order_lots: i64,
}

/// 风控输入快照不满足前置条件。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RiskSnapshotError {
    /// 挂单量或状态未知量为负。
    NegativeOpenExposure,
    /// 仓位上限为负或单笔上限不为正。
    InvalidLimits,
}

impl fmt::Display for RiskSnapshotError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::NegativeOpenExposure => {
                f.write_str("active and uncertain exposure cannot be negative")
            }
            Self::InvalidLimits => {
                f.write_str("position limit must be non-negative and order limit positive")
            }
        }
    }
}

impl std::error::Error for RiskSnapshotError {}

impl RiskSnapshot {
    /// 检查输入范围与数值有效性。
    ///
    /// # Errors
    /// 在途量为负或上限设置不合法。
    pub fn validate(self) -> Result<(), RiskSnapshotError> {
        if self.active_buy_lots < 0
            || self.uncertain_buy_lots < 0
            || self.active_sell_lots < 0
            || self.uncertain_sell_lots < 0
        {
            return Err(RiskSnapshotError::NegativeOpenExposure);
        }
        if self.max_abs_position_lots < 0 || self.max_order_lots <= 0 {
            return Err(RiskSnapshotError::InvalidLimits);
        }
        Ok(())
    }
}

/// 订单未通过硬风控的原因。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RiskRejectReason {
    /// 风险占用数据不合法。
    InvalidExposure,
    /// 仓位上限为负或单笔上限不为正。
    InvalidLimits,
    /// 急停生效，拒绝所有新单。
    TradingDisabled,
    /// 行情超过时效限制。
    StaleMarketData,
    /// 盘口不满足交易条件。
    UntradableBook,
    /// 已有敞口超限且订单不能严格减仓。
    ExistingExposure,
    /// 没有可用的仓位额度。
    PositionLimit,
}

impl RiskRejectReason {
    /// 返回不分配内存的字符串表示。
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::InvalidExposure => "invalid_exposure",
            Self::InvalidLimits => "invalid_limits",
            Self::TradingDisabled => "trading_disabled",
            Self::StaleMarketData => "stale_market_data",
            Self::UntradableBook => "untradable_book",
            Self::ExistingExposure => "existing_exposure",
            Self::PositionLimit => "position_limit",
        }
    }
}

impl fmt::Display for RiskRejectReason {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

/// 策略必须执行的风控结论。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[must_use = "apply the risk decision before submitting an order"]
pub enum RiskDecision {
    /// 可按原数量发送。
    Allow,
    /// 必须缩量到上限以内再核对。
    Resize {
        /// 本次允许的最大委托手数。
        max_qty_lots: i64,
    },
    /// 拒单并记录原因。
    Reject(RiskRejectReason),
}

/// 假设全部活跃和未知买单成交后的净持仓。
#[must_use]
pub fn worst_long(snapshot: RiskSnapshot) -> i128 {
    i128::from(snapshot.position_lots)
        + i128::from(snapshot.active_buy_lots)
        + i128::from(snapshot.uncertain_buy_lots)
}

/// 假设全部活跃和未知卖单成交后的净持仓。
#[must_use]
pub fn worst_short(snapshot: RiskSnapshot) -> i128 {
    i128::from(snapshot.position_lots)
        - i128::from(snapshot.active_sell_lots)
        - i128::from(snapshot.uncertain_sell_lots)
}

/// Evaluates an order intent against hard worst-case exposure and kill-switch limits.
///
/// ```
/// use quant_engine::domain::{PriceTicks, QtyLots, Side};
/// use quant_engine::risk::{OrderIntent, RiskDecision, RiskSnapshot, check};
///
/// let intent = OrderIntent {
///     side: Side::Buy,
///     price: PriceTicks::new(10_000).unwrap(),
///     qty: QtyLots::new(4).unwrap(),
/// };
/// let snapshot = RiskSnapshot {
///     enabled: true,
///     book_fresh: true,
///     book_tradable: true,
///     position_lots: 2,
///     active_buy_lots: 1,
///     uncertain_buy_lots: 0,
///     active_sell_lots: 0,
///     uncertain_sell_lots: 0,
///     max_abs_position_lots: 5,
///     max_order_lots: 10,
/// };
/// assert_eq!(check(intent, snapshot), RiskDecision::Resize { max_qty_lots: 2 });
/// ```
#[must_use = "do not bypass the risk gate"]
pub fn check(intent: OrderIntent, snapshot: RiskSnapshot) -> RiskDecision {
    if let Err(error) = snapshot.validate() {
        return RiskDecision::Reject(match error {
            RiskSnapshotError::NegativeOpenExposure => RiskRejectReason::InvalidExposure,
            RiskSnapshotError::InvalidLimits => RiskRejectReason::InvalidLimits,
        });
    }
    if !snapshot.enabled {
        return RiskDecision::Reject(RiskRejectReason::TradingDisabled);
    }
    if !snapshot.book_fresh {
        return RiskDecision::Reject(RiskRejectReason::StaleMarketData);
    }
    if !snapshot.book_tradable {
        return RiskDecision::Reject(RiskRejectReason::UntradableBook);
    }
    let limit = i128::from(snapshot.max_abs_position_lots);
    let (long, short) = (worst_long(snapshot), worst_short(snapshot));
    if long > limit || short < -limit {
        // Even if every same-side order executes, the full request must not flip the position.
        let qty = i128::from(intent.qty.get());
        let reducing = match intent.side {
            Side::Buy => long + qty <= 0,
            Side::Sell => short - qty >= 0,
        };
        if !reducing {
            return RiskDecision::Reject(RiskRejectReason::ExistingExposure);
        }
    }
    let order_cap = intent.qty.get().min(snapshot.max_order_lots);
    let position_cap = match intent.side {
        Side::Buy => limit - long,
        Side::Sell => short + limit,
    }
    .clamp(0, i128::from(i64::MAX)) as i64;
    let allowed = order_cap.min(position_cap);

    if allowed <= 0 {
        RiskDecision::Reject(RiskRejectReason::PositionLimit)
    } else if allowed < intent.qty.get() {
        RiskDecision::Resize {
            max_qty_lots: allowed,
        }
    } else {
        RiskDecision::Allow
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn base_snapshot() -> RiskSnapshot {
        RiskSnapshot {
            enabled: true,
            book_fresh: true,
            book_tradable: true,
            position_lots: 2,
            active_buy_lots: 1,
            uncertain_buy_lots: 1,
            active_sell_lots: 1,
            uncertain_sell_lots: 0,
            max_abs_position_lots: 10,
            max_order_lots: 5,
        }
    }

    fn intent(side: Side, qty: i64) -> OrderIntent {
        OrderIntent {
            side,
            price: PriceTicks::new(10_000).unwrap(),
            qty: QtyLots::new(qty).unwrap(),
        }
    }

    #[test]
    fn allows_resizes_and_rejects_worst_case_limits() {
        let snap = base_snapshot();
        // worst_long = 2 + 1 + 1 = 4, capacity = 6, order_cap = 5 -> Allow 4, Resize 8 -> 5
        assert_eq!(worst_long(snap), 4);
        assert_eq!(worst_short(snap), 1);
        assert_eq!(check(intent(Side::Buy, 4), snap), RiskDecision::Allow);
        assert_eq!(
            check(intent(Side::Buy, 8), snap),
            RiskDecision::Resize { max_qty_lots: 5 }
        );

        let tight = RiskSnapshot {
            max_abs_position_lots: 4,
            ..snap
        };
        assert_eq!(
            check(intent(Side::Buy, 1), tight),
            RiskDecision::Reject(RiskRejectReason::PositionLimit)
        );
        // Reducing sell side still has capacity: worst_short = 1, 1 + 4 = 5 -> Allow 3
        assert_eq!(check(intent(Side::Sell, 3), tight), RiskDecision::Allow);
    }

    #[test]
    fn worst_case_uses_i128_without_i64_overflow() {
        let extreme = RiskSnapshot {
            position_lots: i64::MAX,
            active_buy_lots: i64::MAX,
            uncertain_buy_lots: 1,
            active_sell_lots: 0,
            uncertain_sell_lots: 0,
            max_abs_position_lots: i64::MAX,
            ..base_snapshot()
        };
        assert_eq!(worst_long(extreme), i128::from(i64::MAX) * 2 + 1);
        assert_eq!(
            check(intent(Side::Buy, 1), extreme),
            RiskDecision::Reject(RiskRejectReason::ExistingExposure)
        );
    }

    #[test]
    fn existing_breach_requires_strict_reduction_on_either_side() {
        for (side, sign) in [(Side::Sell, 1), (Side::Buy, -1)] {
            let mut s = RiskSnapshot {
                position_lots: 0,
                active_buy_lots: if sign > 0 { 8 } else { 1 },
                uncertain_buy_lots: if sign > 0 { 7 } else { 0 },
                active_sell_lots: if sign < 0 { 8 } else { 1 },
                uncertain_sell_lots: if sign < 0 { 7 } else { 0 },
                ..base_snapshot()
            };
            let reject = RiskDecision::Reject(RiskRejectReason::ExistingExposure);
            assert_eq!(check(intent(side, 3), s), reject);
            s.position_lots = 4 * sign;
            assert_eq!(check(intent(side, 3), s), RiskDecision::Allow);
            assert_eq!(check(intent(side, 4), s), reject);
            s.max_order_lots = 2;
            assert_eq!(
                check(intent(side, 3), s),
                RiskDecision::Resize { max_qty_lots: 2 }
            );
        }
    }

    #[test]
    fn gate_precedence_fails_closed() {
        let disabled_and_stale = RiskSnapshot {
            enabled: false,
            book_fresh: false,
            book_tradable: false,
            ..base_snapshot()
        };
        assert_eq!(
            check(intent(Side::Buy, 1), disabled_and_stale),
            RiskDecision::Reject(RiskRejectReason::TradingDisabled)
        );
        let negative = RiskSnapshot {
            uncertain_sell_lots: -1,
            enabled: false,
            ..base_snapshot()
        };
        assert_eq!(
            check(intent(Side::Buy, 1), negative),
            RiskDecision::Reject(RiskRejectReason::InvalidExposure)
        );
        let bad_limit = RiskSnapshot {
            max_abs_position_lots: -1,
            ..base_snapshot()
        };
        assert_eq!(
            check(intent(Side::Buy, 1), bad_limit),
            RiskDecision::Reject(RiskRejectReason::InvalidLimits)
        );
    }
}
