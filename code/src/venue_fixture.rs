use std::fmt;

use serde::Deserialize;

use crate::domain::PriceTicks;
use crate::order_book::{Delta, Level, Snapshot};

/// 价格与数量各自的小数位数。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct DecimalScale {
    /// 价格小数位数。
    pub price_decimals: u32,
    /// 数量小数位数。
    pub qty_decimals: u32,
}

/// 已转换为整数刻度的深度增量。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NormalizedDepthDelta {
    /// 场所的品种代码。
    pub symbol: String,
    /// 场所提供的事件时间，毫秒。
    pub event_time_ms: u64,
    /// 可供订单簿应用的整数增量。
    pub delta: Delta,
}

/// 样本解码或刻度转换失败的原因。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum FixtureError {
    /// 输入不符合深度消息结构。
    InvalidJson(String),
    /// 不是合法的十进制字符串。
    InvalidDecimal(String),
    /// 本字段不允许负数。
    NegativeValue(String),
    /// 目标刻度无法精确表示原值。
    TooPrecise {
        /// 未通过检查的原值。
        value: String,
        /// 允许保留的小数位数。
        decimals: u32,
    },
    /// 刻度或结果超出可表示范围。
    NumericOverflow(String),
    /// 转换后价格为零。
    ZeroPrice,
}

impl fmt::Display for FixtureError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::InvalidJson(message) => write!(f, "invalid fixture JSON: {message}"),
            Self::InvalidDecimal(value) => write!(f, "invalid decimal: {value}"),
            Self::NegativeValue(value) => write!(f, "fixture value cannot be negative: {value}"),
            Self::TooPrecise { value, decimals } => {
                write!(f, "decimal exceeds {decimals} places: {value}")
            }
            Self::NumericOverflow(value) => write!(f, "decimal does not fit in i64: {value}"),
            Self::ZeroPrice => f.write_str("price cannot be zero"),
        }
    }
}

impl std::error::Error for FixtureError {}

#[derive(Debug, Deserialize)]
struct RawSnapshot {
    #[serde(rename = "lastUpdateId")]
    last_update_id: u64,
    bids: Vec<[String; 2]>,
    asks: Vec<[String; 2]>,
}

#[derive(Debug, Deserialize)]
struct RawDepthDelta {
    #[serde(rename = "e", default)]
    event_type: Option<String>,
    #[serde(rename = "E")]
    event_time_ms: u64,
    #[serde(rename = "s")]
    symbol: String,
    #[serde(rename = "U")]
    first_update_id: u64,
    #[serde(rename = "u")]
    final_update_id: u64,
    #[serde(rename = "b")]
    bids: Vec<[String; 2]>,
    #[serde(rename = "a")]
    asks: Vec<[String; 2]>,
}

/// 将快照 JSON 解码为整数档位。
///
/// # Errors
/// 消息结构、价格或数量不能按指定精度解码。
pub fn decode_snapshot(json: &str, scale: DecimalScale) -> Result<Snapshot, FixtureError> {
    let raw: RawSnapshot =
        serde_json::from_str(json).map_err(|error| FixtureError::InvalidJson(error.to_string()))?;
    Ok(Snapshot {
        sequence: raw.last_update_id,
        bids: normalize_levels(raw.bids, scale)?,
        asks: normalize_levels(raw.asks, scale)?,
    })
}

/// 将单条深度消息解码为带时间和品种的增量。
///
/// # Errors
/// 消息结构、价格或数量不能按指定精度解码。
pub fn decode_delta(json: &str, scale: DecimalScale) -> Result<NormalizedDepthDelta, FixtureError> {
    let raw: RawDepthDelta =
        serde_json::from_str(json).map_err(|error| FixtureError::InvalidJson(error.to_string()))?;
    if let Some(ref event_type) = raw.event_type {
        if event_type != "depthUpdate" {
            return Err(FixtureError::InvalidJson(format!(
                "unexpected event type: {event_type}"
            )));
        }
    }
    if raw.symbol.trim().is_empty() {
        return Err(FixtureError::InvalidJson(
            "symbol cannot be empty".to_string(),
        ));
    }
    Ok(NormalizedDepthDelta {
        symbol: raw.symbol,
        event_time_ms: raw.event_time_ms,
        delta: Delta {
            first_sequence: raw.first_update_id,
            last_sequence: raw.final_update_id,
            bids: normalize_levels(raw.bids, scale)?,
            asks: normalize_levels(raw.asks, scale)?,
        },
    })
}

fn normalize_levels(
    levels: Vec<[String; 2]>,
    scale: DecimalScale,
) -> Result<Vec<Level>, FixtureError> {
    levels
        .into_iter()
        .map(|[price, qty]| {
            let price_ticks = parse_decimal(&price, scale.price_decimals)?;
            let qty_lots = parse_decimal(&qty, scale.qty_decimals)?;
            Ok((
                PriceTicks::new(price_ticks).map_err(|_| FixtureError::ZeroPrice)?,
                qty_lots,
            ))
        })
        .collect()
}

/// 按指定小数位数精确解析非负十进制文本。
///
/// # Errors
/// 文本不合法、为负、无法精确表示或整数溢出。
pub fn parse_decimal(value: &str, decimals: u32) -> Result<i64, FixtureError> {
    if let Some(unsigned) = value.strip_prefix('-') {
        let valid_unsigned = match unsigned.split_once('.') {
            Some((whole, fraction)) => {
                !whole.is_empty()
                    && !fraction.is_empty()
                    && whole.bytes().all(|b| b.is_ascii_digit())
                    && fraction.bytes().all(|b| b.is_ascii_digit())
            }
            None => !unsigned.is_empty() && unsigned.bytes().all(|b| b.is_ascii_digit()),
        };
        return Err(if valid_unsigned {
            FixtureError::NegativeValue(value.into())
        } else {
            FixtureError::InvalidDecimal(value.into())
        });
    }
    let (whole, fraction) = match value.split_once('.') {
        Some((whole, fraction)) => {
            if fraction.is_empty() {
                return Err(FixtureError::InvalidDecimal(value.into()));
            }
            (whole, fraction)
        }
        None => (value, ""),
    };
    if whole.is_empty()
        || !whole.bytes().all(|byte| byte.is_ascii_digit())
        || !fraction.bytes().all(|byte| byte.is_ascii_digit())
    {
        return Err(FixtureError::InvalidDecimal(value.into()));
    }
    let decimals_usize =
        usize::try_from(decimals).map_err(|_| FixtureError::NumericOverflow(value.into()))?;
    if fraction.len() > decimals_usize
        && !fraction[decimals_usize..].bytes().all(|byte| byte == b'0')
    {
        return Err(FixtureError::TooPrecise {
            value: value.into(),
            decimals,
        });
    }
    let factor = 10_i128
        .checked_pow(decimals)
        .ok_or_else(|| FixtureError::NumericOverflow(value.into()))?;
    let whole = whole
        .parse::<i128>()
        .map_err(|_| FixtureError::NumericOverflow(value.into()))?;
    let kept_fraction = &fraction[..fraction.len().min(decimals_usize)];
    let fraction_value = if kept_fraction.is_empty() {
        0
    } else {
        kept_fraction
            .parse::<i128>()
            .map_err(|_| FixtureError::NumericOverflow(value.into()))?
    };
    let padding = decimals_usize.saturating_sub(kept_fraction.len());
    let padding =
        u32::try_from(padding).map_err(|_| FixtureError::NumericOverflow(value.into()))?;
    let fraction_value = fraction_value
        .checked_mul(
            10_i128
                .checked_pow(padding)
                .ok_or_else(|| FixtureError::NumericOverflow(value.into()))?,
        )
        .ok_or_else(|| FixtureError::NumericOverflow(value.into()))?;
    let scaled = whole
        .checked_mul(factor)
        .and_then(|scaled_whole| scaled_whole.checked_add(fraction_value))
        .ok_or_else(|| FixtureError::NumericOverflow(value.into()))?;
    i64::try_from(scaled).map_err(|_| FixtureError::NumericOverflow(value.into()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::order_book::OrderBook;

    const SCALE: DecimalScale = DecimalScale {
        price_decimals: 2,
        qty_decimals: 2,
    };

    #[test]
    fn frozen_fixture_builds_a_continuous_book() {
        let mut book = OrderBook::default();
        book.apply_snapshot(
            decode_snapshot(
                include_str!("../fixtures/binance-spot-btcusdt-snapshot.json"),
                SCALE,
            )
            .unwrap(),
        )
        .unwrap();
        for line in include_str!("../fixtures/binance-spot-btcusdt-deltas.jsonl").lines() {
            book.apply_delta(decode_delta(line, SCALE).unwrap().delta)
                .unwrap();
        }
        assert_eq!(book.last_sequence(), Some(103));
        assert_eq!(
            book.best_bid(),
            Some((PriceTicks::new(10_001).unwrap(), 50))
        );
        assert_eq!(
            book.best_ask(),
            Some((PriceTicks::new(10_003).unwrap(), 75))
        );
    }

    #[test]
    fn decimal_parser_rejects_nonzero_excess_precision() {
        assert_eq!(parse_decimal("100.0100", 2), Ok(10_001));
        assert_eq!(
            parse_decimal("100.011", 2),
            Err(FixtureError::TooPrecise {
                value: "100.011".into(),
                decimals: 2,
            })
        );
        for malformed in ["", ".", ".5", "10.", "10.1.2", "+10.23", "+-10", "-abc"] {
            assert!(
                matches!(
                    parse_decimal(malformed, 2),
                    Err(FixtureError::InvalidDecimal(_))
                ),
                "expected InvalidDecimal for {malformed:?}"
            );
        }
        assert_eq!(
            parse_decimal("-10.23", 2),
            Err(FixtureError::NegativeValue("-10.23".into()))
        );
    }
}
