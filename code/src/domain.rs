use std::fmt;

/// 原始值违反交易单位或标识约束。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DomainError {
    /// 价格刻度必须大于零。
    NonPositivePrice,
    /// 交易手数必须大于零。
    NonPositiveQuantity,
    /// 客户订单号为空或两端有空白。
    EmptyClientOrderId,
    /// 成交键含空字段或两端有空白。
    EmptyExecutionKeyField,
}

impl fmt::Display for DomainError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::NonPositivePrice => f.write_str("price ticks must be positive"),
            Self::NonPositiveQuantity => f.write_str("quantity lots must be positive"),
            Self::EmptyClientOrderId => {
                f.write_str("client order id cannot be empty or whitespace-only")
            }
            Self::EmptyExecutionKeyField => {
                f.write_str("execution key fields cannot be empty or whitespace-only")
            }
        }
    }
}

impl std::error::Error for DomainError {}

/// Strictly positive integer price in venue ticks (zero-float domain unit).
///
/// ```
/// use quant_engine::domain::{DomainError, PriceTicks};
///
/// assert_eq!(PriceTicks::new(10_005).unwrap().get(), 10_005);
/// assert_eq!(PriceTicks::new(0), Err(DomainError::NonPositivePrice));
/// ```
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct PriceTicks(i64);

impl PriceTicks {
    /// 从整数刻度构造价格。
    ///
    /// # Errors
    /// 价格不为正。
    pub fn new(value: i64) -> Result<Self, DomainError> {
        (value > 0)
            .then_some(Self(value))
            .ok_or(DomainError::NonPositivePrice)
    }

    /// 返回底层正整数。
    #[must_use]
    pub const fn get(self) -> i64 {
        self.0
    }
}

/// 正整数手数，不表示带方向的持仓。
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct QtyLots(i64);

impl QtyLots {
    /// 从整数构造交易手数。
    ///
    /// # Errors
    /// 手数不为正。
    pub fn new(value: i64) -> Result<Self, DomainError> {
        (value > 0)
            .then_some(Self(value))
            .ok_or(DomainError::NonPositiveQuantity)
    }

    /// 返回底层正整数。
    #[must_use]
    pub const fn get(self) -> i64 {
        self.0
    }
}

/// 订单或主动成交方向。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Side {
    /// 买入方向。
    Buy,
    /// 卖出方向。
    Sell,
}

/// 无首尾空白的客户订单标识。
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct ClientOrderId(String);

impl ClientOrderId {
    /// 验证并保存客户订单号。
    ///
    /// # Errors
    /// 标识为空或含首尾空白。
    pub fn new(value: impl Into<String>) -> Result<Self, DomainError> {
        let value = value.into();
        (!value.trim().is_empty() && value.trim() == value)
            .then_some(Self(value))
            .ok_or(DomainError::EmptyClientOrderId)
    }

    /// 返回不分配内存的字符串表示。
    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// 以场所、账户和品种限定作用域的成交幂等键。
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct ExecutionKey {
    venue: String,
    account: String,
    instrument: String,
    execution_id: String,
}

impl ExecutionKey {
    /// 返回成交场所标识。
    #[must_use]
    pub fn venue(&self) -> &str {
        &self.venue
    }

    /// 返回账户标识。
    #[must_use]
    pub fn account(&self) -> &str {
        &self.account
    }

    /// 返回品种标识。
    #[must_use]
    pub fn instrument(&self) -> &str {
        &self.instrument
    }

    /// 返回作用域内的成交编号。
    #[must_use]
    pub fn execution_id(&self) -> &str {
        &self.execution_id
    }

    /// Validated constructor for external adapters: rejects empty, whitespace-only, or untrimmed key components.
    ///
    /// # Errors
    /// 任一字段为空或含首尾空白。
    pub fn try_new(
        venue: &str,
        account: &str,
        instrument: &str,
        execution_id: &str,
    ) -> Result<Self, DomainError> {
        if [venue, account, instrument, execution_id]
            .iter()
            .any(|part| part.trim().is_empty() || part.trim() != *part)
        {
            return Err(DomainError::EmptyExecutionKeyField);
        }
        Ok(Self {
            venue: venue.into(),
            account: account.into(),
            instrument: instrument.into(),
            execution_id: execution_id.into(),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_invalid_units() {
        assert_eq!(PriceTicks::new(0), Err(DomainError::NonPositivePrice));
        assert_eq!(QtyLots::new(-1), Err(DomainError::NonPositiveQuantity));
    }

    #[test]
    fn rejects_empty_client_order_ids() {
        assert_eq!(
            ClientOrderId::new("  \t"),
            Err(DomainError::EmptyClientOrderId)
        );
        assert_eq!(
            ClientOrderId::new(" ord-1 "),
            Err(DomainError::EmptyClientOrderId)
        );
        assert_eq!(
            ExecutionKey::try_new("SIM", "paper", "BTC-USD", "  "),
            Err(DomainError::EmptyExecutionKeyField)
        );
        assert_eq!(
            ExecutionKey::try_new("SIM", "paper", "BTC-USD", " exec-1"),
            Err(DomainError::EmptyExecutionKeyField)
        );
        assert!(ExecutionKey::try_new("SIM", "paper", "BTC-USD", "exec-1").is_ok());
    }
}
