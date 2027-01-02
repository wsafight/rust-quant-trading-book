use std::collections::BTreeMap;
use std::fmt;

use crate::domain::{ExecutionKey, PriceTicks, QtyLots, Side};

/// 约分后的有理数，分母恒正，运算受 i128 范围限制。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Rational {
    numerator: i128,
    denominator: i128,
}

impl Rational {
    /// 分母为一的规范零值。
    pub const ZERO: Self = Self {
        numerator: 0,
        denominator: 1,
    };

    /// 规范化符号并约分。
    ///
    /// # Errors
    /// 分母为零或符号转换超出整数范围。
    pub fn new(numerator: i128, denominator: i128) -> Result<Self, LedgerError> {
        if denominator == 0 {
            return Err(LedgerError::DivisionByZero);
        }
        let (numerator, denominator) = if denominator < 0 {
            (
                numerator
                    .checked_neg()
                    .ok_or(LedgerError::ArithmeticOverflow)?,
                denominator
                    .checked_neg()
                    .ok_or(LedgerError::ArithmeticOverflow)?,
            )
        } else {
            (numerator, denominator)
        };
        if numerator == 0 {
            return Ok(Self::ZERO);
        }
        let divisor = gcd(numerator.unsigned_abs(), denominator as u128) as i128;
        Ok(Self {
            numerator: numerator / divisor,
            denominator: denominator / divisor,
        })
    }

    /// 将整数表示为分母为一的有理数。
    #[must_use]
    pub const fn from_integer(value: i128) -> Self {
        Self {
            numerator: value,
            denominator: 1,
        }
    }

    /// 返回约分后的带符号分子。
    #[must_use]
    pub const fn numerator(self) -> i128 {
        self.numerator
    }

    /// 返回约分后的正分母。
    #[must_use]
    pub const fn denominator(self) -> i128 {
        self.denominator
    }

    /// 先约去分母公因子再相加。
    ///
    /// # Errors
    /// 中间运算或结果超出整数范围。
    pub fn checked_add(self, rhs: Self) -> Result<Self, LedgerError> {
        // Reduce by gcd before multiplying denominators so equal or overlapping denominators
        // use their least common multiple instead of squaring denominator bit-width.
        let divisor = gcd(self.denominator as u128, rhs.denominator as u128) as i128;
        let rhs_scale = rhs.denominator / divisor;
        let lhs_scale = self.denominator / divisor;
        let left = self
            .numerator
            .checked_mul(rhs_scale)
            .ok_or(LedgerError::ArithmeticOverflow)?;
        let right = rhs
            .numerator
            .checked_mul(lhs_scale)
            .ok_or(LedgerError::ArithmeticOverflow)?;
        let numerator = left
            .checked_add(right)
            .ok_or(LedgerError::ArithmeticOverflow)?;
        let denominator = self
            .denominator
            .checked_mul(rhs_scale)
            .ok_or(LedgerError::ArithmeticOverflow)?;
        Self::new(numerator, denominator)
    }

    /// 加上相反数后约分。
    ///
    /// # Errors
    /// 中间运算或结果超出整数范围。
    pub fn checked_sub(self, rhs: Self) -> Result<Self, LedgerError> {
        self.checked_add(Self::new(
            rhs.numerator
                .checked_neg()
                .ok_or(LedgerError::ArithmeticOverflow)?,
            rhs.denominator,
        )?)
    }

    /// 先与分母约分再乘整数。
    ///
    /// # Errors
    /// 中间运算或结果超出整数范围。
    pub fn checked_mul_integer(self, value: i128) -> Result<Self, LedgerError> {
        if value == 0 || self.numerator == 0 {
            return Ok(Self::ZERO);
        }
        let divisor = gcd(value.unsigned_abs(), self.denominator as u128) as i128;
        let reduced_value = value / divisor;
        let reduced_denominator = self.denominator / divisor;
        Self::new(
            self.numerator
                .checked_mul(reduced_value)
                .ok_or(LedgerError::ArithmeticOverflow)?,
            reduced_denominator,
        )
    }

    /// 先与分子约分再除以非零整数。
    ///
    /// # Errors
    /// 除数为零或中间结果超出整数范围。
    pub fn checked_div_integer(self, value: i128) -> Result<Self, LedgerError> {
        if value == 0 {
            return Err(LedgerError::DivisionByZero);
        }
        if self.numerator == 0 {
            return Ok(Self::ZERO);
        }
        let divisor = gcd(self.numerator.unsigned_abs(), value.unsigned_abs()) as i128;
        let reduced_numerator = self.numerator / divisor;
        let reduced_value = value / divisor;
        Self::new(
            reduced_numerator,
            self.denominator
                .checked_mul(reduced_value)
                .ok_or(LedgerError::ArithmeticOverflow)?,
        )
    }
}

impl fmt::Display for Rational {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        if self.denominator == 1 {
            write!(f, "{}", self.numerator)
        } else {
            write!(f, "{}/{}", self.numerator, self.denominator)
        }
    }
}

fn gcd(mut left: u128, mut right: u128) -> u128 {
    while right != 0 {
        let remainder = left % right;
        left = right;
        right = remainder;
    }
    left.max(1)
}

/// 不含订单路由信息的一笔成交事实。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Fill {
    /// 用于成交去重的作用域键。
    pub key: ExecutionKey,
    /// 委托的买卖方向。
    pub side: Side,
    /// 以交易场所最小变动单位表示的价格。
    pub price: PriceTicks,
    /// 本次交易手数。
    pub qty: QtyLots,
    /// A non-negative cost in the same quote unit as `price_ticks * qty_lots`.
    pub fee_quote: i128,
}

/// 成交写入结果，不含冲突回报。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ApplyOutcome {
    /// 新成交已记入账本。
    Applied,
    /// 成交事实完全相同，余额不变。
    Duplicate,
}

/// 记账或估值无法安全完成的原因。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum LedgerError {
    /// 场所、账户或品种与首笔成交不一致。
    ScopeMismatch,
    /// 本模型不接受负费用。
    NegativeFee,
    /// 分母或除数为零。
    DivisionByZero,
    /// 中间值或结果超出整数范围。
    ArithmeticOverflow,
    /// 已见成交键对应的业务事实不同。
    ConflictingExecution(ExecutionKey),
}

impl fmt::Display for LedgerError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::ScopeMismatch => f.write_str("ledger venue, account or instrument mismatch"),
            Self::NegativeFee => f.write_str("fill fee cannot be negative"),
            Self::DivisionByZero => f.write_str("zero rational divisor"),
            Self::ArithmeticOverflow => f.write_str("ledger arithmetic overflow"),
            Self::ConflictingExecution(key) => write!(
                f,
                "execution key was reused with different facts: {}/{}/{}/{}",
                key.venue(),
                key.account(),
                key.instrument(),
                key.execution_id()
            ),
        }
    }
}

impl std::error::Error for LedgerError {}

/// 最近一次成功入账后的余额与去重计数。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LedgerSnapshot {
    /// 净持仓手数，负数表示空头。
    pub position_lots: i64,
    /// 扣除费用后的现金余额。
    pub cash_quote: i128,
    /// 未平仓部分的总成本。
    pub open_cost_quote: Rational,
    /// 已实现价差损益，不含手续费。
    pub realized_price_pnl_quote: Rational,
    /// 累计记账费用。
    pub fees_quote: i128,
    /// 已入账的唯一成交笔数。
    pub execution_count: usize,
}

/// Single-instrument cash and position ledger with exact average-cost PnL.
/// Not a double-entry journal. Repeated partial closes may exhaust the reduced
/// i128 numerator or denominator. Failed fills do not commit; stop and reconcile.
///
/// ```
/// use quant_engine::domain::{ExecutionKey, PriceTicks, QtyLots, Side};
/// use quant_engine::ledger::{ApplyOutcome, Fill, Ledger};
///
/// let mut ledger = Ledger::new(100_000);
/// let fill = Fill {
///     key: ExecutionKey::try_new("SIM", "paper", "BTC-USD", "exec-1").unwrap(),
///     side: Side::Buy,
///     price: PriceTicks::new(10_000).unwrap(),
///     qty: QtyLots::new(2).unwrap(),
///     fee_quote: 4,
/// };
/// assert_eq!(ledger.apply_fill(fill.clone()).unwrap(), ApplyOutcome::Applied);
/// assert_eq!(ledger.apply_fill(fill).unwrap(), ApplyOutcome::Duplicate);
/// assert!(ledger.verify_equity_identity(PriceTicks::new(10_050).unwrap()).unwrap());
/// ```
#[derive(Debug, Clone)]
pub struct Ledger {
    starting_cash_quote: i128,
    position_lots: i64,
    cash_quote: i128,
    open_cost_quote: Rational,
    realized_price_pnl_quote: Rational,
    fees_quote: i128,
    executions: BTreeMap<ExecutionKey, Fill>,
}

impl Ledger {
    /// 用指定现金创建空仓子账。
    #[must_use]
    pub fn new(starting_cash_quote: i128) -> Self {
        Self {
            starting_cash_quote,
            position_lots: 0,
            cash_quote: starting_cash_quote,
            open_cost_quote: Rational::ZERO,
            realized_price_pnl_quote: Rational::ZERO,
            fees_quote: 0,
            executions: BTreeMap::new(),
        }
    }

    pub(crate) fn has_execution(&self, key: &ExecutionKey) -> bool {
        self.executions.contains_key(key)
    }

    /// First successful fill binds this subledger. The adapter must keep tick/lot scales fixed.
    ///
    /// # Errors
    /// 成交作用域不符、同键事实冲突、费用为负或算术超限时不提交。
    pub fn apply_fill(&mut self, fill: Fill) -> Result<ApplyOutcome, LedgerError> {
        if let Some((scope, _)) = self.executions.first_key_value() {
            if scope.venue() != fill.key.venue()
                || scope.account() != fill.key.account()
                || scope.instrument() != fill.key.instrument()
            {
                return Err(LedgerError::ScopeMismatch);
            }
        }
        if let Some(previous) = self.executions.get(&fill.key) {
            return if previous == &fill {
                Ok(ApplyOutcome::Duplicate)
            } else {
                Err(LedgerError::ConflictingExecution(fill.key))
            };
        }
        if fill.fee_quote < 0 {
            return Err(LedgerError::NegativeFee);
        }

        let notional = i128::from(fill.price.get())
            .checked_mul(i128::from(fill.qty.get()))
            .ok_or(LedgerError::ArithmeticOverflow)?;
        let signed_qty = match fill.side {
            Side::Buy => fill.qty.get(),
            Side::Sell => fill
                .qty
                .get()
                .checked_neg()
                .ok_or(LedgerError::ArithmeticOverflow)?,
        };
        let cash_change = match fill.side {
            Side::Buy => notional
                .checked_add(fill.fee_quote)
                .and_then(|value| value.checked_neg())
                .ok_or(LedgerError::ArithmeticOverflow)?,
            Side::Sell => notional
                .checked_sub(fill.fee_quote)
                .ok_or(LedgerError::ArithmeticOverflow)?,
        };

        let next_cash_quote = self
            .cash_quote
            .checked_add(cash_change)
            .ok_or(LedgerError::ArithmeticOverflow)?;
        let next_fees_quote = self
            .fees_quote
            .checked_add(fill.fee_quote)
            .ok_or(LedgerError::ArithmeticOverflow)?;
        let (next_open_cost_quote, next_realized_price_pnl_quote) =
            self.compute_next_position(fill.side, fill.price, fill.qty)?;
        let next_position_lots = self
            .position_lots
            .checked_add(signed_qty)
            .ok_or(LedgerError::ArithmeticOverflow)?;

        self.cash_quote = next_cash_quote;
        self.fees_quote = next_fees_quote;
        self.open_cost_quote = next_open_cost_quote;
        self.realized_price_pnl_quote = next_realized_price_pnl_quote;
        self.position_lots = next_position_lots;
        self.executions.insert(fill.key.clone(), fill);
        Ok(ApplyOutcome::Applied)
    }

    fn compute_next_position(
        &self,
        side: Side,
        price: PriceTicks,
        qty: QtyLots,
    ) -> Result<(Rational, Rational), LedgerError> {
        let fill_sign = match side {
            Side::Buy => 1,
            Side::Sell => -1,
        };
        let position_sign = self.position_lots.signum();
        let fill_notional = Rational::from_integer(
            i128::from(price.get())
                .checked_mul(i128::from(qty.get()))
                .ok_or(LedgerError::ArithmeticOverflow)?,
        );

        if position_sign == 0 || position_sign == fill_sign {
            let open_cost = self.open_cost_quote.checked_add(fill_notional)?;
            return Ok((open_cost, self.realized_price_pnl_quote));
        }

        let position_abs = i128::from(self.position_lots).abs();
        let fill_abs = i128::from(qty.get());
        let close_qty = position_abs.min(fill_abs);
        // On a full close or reversal, the entire open cost is closed directly without
        // multiplying the denominator by `position_abs`, preventing unnecessary overflow.
        let closed_cost = if close_qty == position_abs {
            self.open_cost_quote
        } else {
            let average_cost = self.open_cost_quote.checked_div_integer(position_abs)?;
            average_cost.checked_mul_integer(close_qty)?
        };
        let exit_notional = Rational::from_integer(
            i128::from(price.get())
                .checked_mul(close_qty)
                .ok_or(LedgerError::ArithmeticOverflow)?,
        );
        let price_pnl = if position_sign > 0 {
            exit_notional.checked_sub(closed_cost)?
        } else {
            closed_cost.checked_sub(exit_notional)?
        };
        let realized = self.realized_price_pnl_quote.checked_add(price_pnl)?;
        let mut open_cost = self.open_cost_quote.checked_sub(closed_cost)?;

        let opening_qty = fill_abs - close_qty;
        if opening_qty > 0 {
            debug_assert_eq!(open_cost, Rational::ZERO);
            open_cost = Rational::from_integer(
                i128::from(price.get())
                    .checked_mul(opening_qty)
                    .ok_or(LedgerError::ArithmeticOverflow)?,
            );
        }
        Ok((open_cost, realized))
    }

    /// 读取余额快照，不复制成交历史。
    #[must_use]
    pub fn snapshot(&self) -> LedgerSnapshot {
        LedgerSnapshot {
            position_lots: self.position_lots,
            cash_quote: self.cash_quote,
            open_cost_quote: self.open_cost_quote,
            realized_price_pnl_quote: self.realized_price_pnl_quote,
            fees_quote: self.fees_quote,
            execution_count: self.executions.len(),
        }
    }

    /// 按标记价计算现金加持仓市值。
    ///
    /// # Errors
    /// 中间运算或结果超出整数范围。
    pub fn equity_quote(&self, mark: PriceTicks) -> Result<i128, LedgerError> {
        self.cash_quote
            .checked_add(
                i128::from(self.position_lots)
                    .checked_mul(i128::from(mark.get()))
                    .ok_or(LedgerError::ArithmeticOverflow)?,
            )
            .ok_or(LedgerError::ArithmeticOverflow)
    }

    /// 按标记价计算未平仓价差损益。
    ///
    /// # Errors
    /// 中间运算或结果超出整数范围。
    pub fn unrealized_price_pnl_quote(&self, mark: PriceTicks) -> Result<Rational, LedgerError> {
        let marked_notional = Rational::from_integer(
            i128::from(self.position_lots.unsigned_abs())
                .checked_mul(i128::from(mark.get()))
                .ok_or(LedgerError::ArithmeticOverflow)?,
        );
        if self.position_lots >= 0 {
            marked_notional.checked_sub(self.open_cost_quote)
        } else {
            self.open_cost_quote.checked_sub(marked_notional)
        }
    }

    /// 核对权益是否等于初始现金加已实现和浮动损益减费用。
    ///
    /// # Errors
    /// 中间运算或结果超出整数范围。
    pub fn verify_equity_identity(&self, mark: PriceTicks) -> Result<bool, LedgerError> {
        let equity_change = Rational::from_integer(
            self.equity_quote(mark)?
                .checked_sub(self.starting_cash_quote)
                .ok_or(LedgerError::ArithmeticOverflow)?,
        );
        let explained = self
            .realized_price_pnl_quote
            .checked_add(self.unrealized_price_pnl_quote(mark)?)?
            .checked_sub(Rational::from_integer(self.fees_quote))?;
        Ok(equity_change == explained)
    }

    /// Stable FNV-1a checksum over canonical ledger state, execution identities and fill facts.
    #[must_use]
    pub fn state_checksum(&self) -> u64 {
        let mut hash = 0xcbf29ce484222325_u64;
        for value in [
            self.starting_cash_quote,
            i128::from(self.position_lots),
            self.cash_quote,
            self.open_cost_quote.numerator,
            self.open_cost_quote.denominator,
            self.realized_price_pnl_quote.numerator,
            self.realized_price_pnl_quote.denominator,
            self.fees_quote,
        ] {
            for byte in value.to_le_bytes() {
                hash ^= u64::from(byte);
                hash = hash.wrapping_mul(0x100000001b3);
            }
        }
        for (key, fill) in &self.executions {
            for value in [
                key.venue().as_bytes(),
                key.account().as_bytes(),
                key.instrument().as_bytes(),
                key.execution_id().as_bytes(),
            ] {
                for &byte in value {
                    hash ^= u64::from(byte);
                    hash = hash.wrapping_mul(0x100000001b3);
                }
                hash ^= 0xff;
                hash = hash.wrapping_mul(0x100000001b3);
            }
            // Fill facts are part of the canonical record: equal keys and aggregate state
            // must not collide when individual prices/quantities/sides/fees differ.
            for value in [
                match fill.side {
                    Side::Buy => 0_i128,
                    Side::Sell => 1_i128,
                },
                i128::from(fill.price.get()),
                i128::from(fill.qty.get()),
                fill.fee_quote,
            ] {
                for byte in value.to_le_bytes() {
                    hash ^= u64::from(byte);
                    hash = hash.wrapping_mul(0x100000001b3);
                }
            }
        }
        hash
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn price(value: i64) -> PriceTicks {
        PriceTicks::new(value).unwrap()
    }

    fn qty(value: i64) -> QtyLots {
        QtyLots::new(value).unwrap()
    }

    fn fill(id: &str, side: Side, price_ticks: i64, qty_lots: i64, fee: i128) -> Fill {
        Fill {
            key: ExecutionKey::try_new("SIM", "paper", "BTC-USD", id).unwrap(),
            side,
            price: price(price_ticks),
            qty: qty(qty_lots),
            fee_quote: fee,
        }
    }

    #[test]
    fn zero_divisor_is_not_an_overflow() {
        assert_eq!(Rational::new(1, 0), Err(LedgerError::DivisionByZero));
        assert_eq!(
            Rational::ZERO.checked_div_integer(0),
            Err(LedgerError::DivisionByZero)
        );
    }

    #[test]
    fn fractional_cost_growth_fails_atomically() {
        let mut ledger = Ledger::new(100_000);
        ledger
            .apply_fill(fill("start", Side::Buy, 101, 1, 0))
            .unwrap();
        // Keep one lot with a fractional premium: after n rounds it is 1 / 2^n.
        for n in 1..=128 {
            for (side, price) in [(Side::Buy, 100), (Side::Sell, 100)] {
                let before = ledger.snapshot();
                let id = format!("{side:?}-{n}");
                let next = fill(&id, side, price, 1, 0);
                if let Err(error) = ledger.apply_fill(next.clone()) {
                    assert_eq!(error, LedgerError::ArithmeticOverflow);
                    assert!(n > 100);
                    assert_eq!(ledger.snapshot(), before);
                    assert!(!ledger.has_execution(&next.key));
                    return;
                }
            }
        }
        panic!("unbounded denominator should exceed i128");
    }

    #[test]
    fn average_cost_partial_close_and_reversal_close_exactly() {
        let mut ledger = Ledger::new(10_000);
        ledger
            .apply_fill(fill("buy-1", Side::Buy, 100, 2, 1))
            .unwrap();
        ledger
            .apply_fill(fill("buy-2", Side::Buy, 110, 3, 1))
            .unwrap();
        ledger
            .apply_fill(fill("sell-1", Side::Sell, 120, 2, 1))
            .unwrap();

        let snapshot = ledger.snapshot();
        assert_eq!(snapshot.position_lots, 3);
        assert_eq!(snapshot.open_cost_quote, Rational::from_integer(318));
        assert_eq!(
            snapshot.realized_price_pnl_quote,
            Rational::from_integer(28)
        );
        assert!(ledger.verify_equity_identity(price(115)).unwrap());

        ledger
            .apply_fill(fill("sell-2", Side::Sell, 90, 5, 1))
            .unwrap();
        let snapshot = ledger.snapshot();
        assert_eq!(snapshot.position_lots, -2);
        assert_eq!(snapshot.open_cost_quote, Rational::from_integer(180));
        assert_eq!(
            snapshot.realized_price_pnl_quote,
            Rational::from_integer(-20)
        );
        assert!(ledger.verify_equity_identity(price(80)).unwrap());
    }

    #[test]
    fn duplicate_is_idempotent_but_conflicting_reuse_is_an_error() {
        let mut ledger = Ledger::new(1_000);
        let first = fill("execution-1", Side::Buy, 100, 2, 1);
        assert_eq!(
            ledger.apply_fill(first.clone()).unwrap(),
            ApplyOutcome::Applied
        );
        let checksum = ledger.state_checksum();
        assert_eq!(ledger.apply_fill(first).unwrap(), ApplyOutcome::Duplicate);
        assert_eq!(ledger.state_checksum(), checksum);

        assert!(matches!(
            ledger.apply_fill(fill("execution-1", Side::Buy, 101, 2, 1)),
            Err(LedgerError::ConflictingExecution(_))
        ));
        assert_eq!(ledger.state_checksum(), checksum);
    }

    #[test]
    fn state_checksum_covers_fill_facts() {
        let mut left = Ledger::new(1_000);
        left.apply_fill(fill("a", Side::Buy, 100, 1, 0)).unwrap();
        left.apply_fill(fill("b", Side::Buy, 200, 1, 0)).unwrap();
        let mut right = Ledger::new(1_000);
        right.apply_fill(fill("a", Side::Buy, 150, 1, 0)).unwrap();
        right.apply_fill(fill("b", Side::Buy, 150, 1, 0)).unwrap();
        assert_eq!(left.snapshot(), right.snapshot());
        assert_ne!(left.state_checksum(), right.state_checksum());
    }

    #[test]
    fn rational_add_uses_lcm_for_large_shared_denominators() {
        let denom: i128 = 10_000_000_000_000_000_003;
        let a = Rational::new(1, denom).unwrap();
        let b = Rational::new(2, denom).unwrap();
        assert_eq!(a.checked_add(b).unwrap(), Rational::new(3, denom).unwrap());
    }

    #[test]
    fn full_close_and_gcd_mul_div_avoid_premature_overflow() {
        let huge_denom = i128::MAX / 2;
        let huge = Rational::new(1, huge_denom).unwrap();
        // Reducing before multiplication avoids overflowing `denom * 3`.
        assert_eq!(
            Rational::new(6, huge_denom)
                .unwrap()
                .checked_div_integer(3)
                .unwrap(),
            Rational::new(2, huge_denom).unwrap()
        );
        assert_eq!(
            huge.checked_mul_integer(huge_denom).unwrap(),
            Rational::from_integer(1)
        );

        // Full close bypasses `div(position_abs)` + `mul(close_qty)`:
        // with numerator = i128::MAX / 5 and close_qty = 10, multiplying numerator * 10 would overflow,
        // whereas taking `open_cost_quote` directly closes cleanly.
        let denom = 7_i128;
        let big_num = (i128::MAX / 5) - ((i128::MAX / 5) % 7) + 1; // coprime to 7, > i128::MAX / 10
        let mut ledger = Ledger::new(100_000);
        ledger.position_lots = 10;
        ledger.open_cost_quote = Rational::new(big_num, denom).unwrap();
        ledger
            .apply_fill(fill("close-all", Side::Sell, 1, 10, 0))
            .unwrap();
        assert_eq!(ledger.snapshot().position_lots, 0);
        assert_eq!(ledger.snapshot().open_cost_quote, Rational::ZERO);
    }
}
