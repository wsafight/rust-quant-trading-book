/// 配对交易中的一侧。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PairLeg {
    /// 组合的第一条腿。
    LegA,
    /// 组合的第二条腿。
    LegB,
}

/// 从单腿成交到对冲或紧急平仓的状态。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PairLegState {
    /// 空仓或目标为空仓。
    Flat,
    /// A 腿先成交，等待 B 腿对冲。
    LegAFilledWaitingHedge {
        /// 尚待对冲的手数。
        unhedged_lots: i64,
        /// 首腿成交时间，纳秒。
        filled_at_ns: u64,
    },
    /// B 腿先成交，等待 A 腿对冲。
    LegBFilledWaitingHedge {
        /// 尚待对冲的手数。
        unhedged_lots: i64,
        /// 首腿成交时间，纳秒。
        filled_at_ns: u64,
    },
    /// 两腿已配对。
    HedgedSpread {
        /// 已配对的组合手数。
        spread_lots: i64,
    },
    /// 对冲超时，平掉裸露的一侧。
    EmergencyFlattening {
        /// 尚未平仓的那条腿。
        leg: PairLeg,
        /// 返回子单原始量减已成交量。
        remaining_lots: i64,
    },
}

/// 由价差偏离程度决定的目标方向。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SpreadSignal {
    /// 空仓或目标为空仓。
    Flat,
    /// 做多价差。
    LongSpread,
    /// 做空价差。
    ShortSpread,
    /// 偏离达到止损阈值，不能继续按均值回归入场。
    StopLossRegimeBreak,
}

/// Computes Z-score with strict finiteness and near-zero std guards.
#[must_use]
pub fn z_score(spread: f64, mean: f64, std: f64) -> Option<f64> {
    if !spread.is_finite() || !mean.is_finite() || !std.is_finite() || std <= 1e-12 {
        return None;
    }
    let result = (spread - mean) / std;
    result.is_finite().then_some(result)
}

/// Evaluates pair trading signal with a hard regime-break stop-loss ceiling.
#[must_use]
pub fn evaluate_spread(z: f64, entry_z: f64, stop_z: f64) -> Option<SpreadSignal> {
    if !z.is_finite()
        || !entry_z.is_finite()
        || !stop_z.is_finite()
        || entry_z <= 0.0
        || stop_z <= entry_z
    {
        return None;
    }
    if z.abs() >= stop_z {
        Some(SpreadSignal::StopLossRegimeBreak)
    } else if z >= entry_z {
        Some(SpreadSignal::ShortSpread)
    } else if z <= -entry_z {
        Some(SpreadSignal::LongSpread)
    } else {
        Some(SpreadSignal::Flat)
    }
}

/// Evaluates pair trading signal with hysteresis (`exit_z < entry_z`) to avoid
/// whipsaw flipping around `entry_z`, plus a hard regime-break stop-loss ceiling.
#[must_use]
pub fn evaluate_spread_with_exit(
    z: f64,
    entry_z: f64,
    exit_z: f64,
    stop_z: f64,
    current_position: SpreadSignal,
) -> Option<SpreadSignal> {
    if !z.is_finite()
        || !entry_z.is_finite()
        || !exit_z.is_finite()
        || !stop_z.is_finite()
        || exit_z < 0.0
        || entry_z <= exit_z
        || stop_z <= entry_z
    {
        return None;
    }
    if z.abs() >= stop_z {
        return Some(SpreadSignal::StopLossRegimeBreak);
    }
    match current_position {
        SpreadSignal::ShortSpread => {
            if z <= exit_z {
                Some(SpreadSignal::Flat)
            } else {
                Some(SpreadSignal::ShortSpread)
            }
        }
        SpreadSignal::LongSpread => {
            if z >= -exit_z {
                Some(SpreadSignal::Flat)
            } else {
                Some(SpreadSignal::LongSpread)
            }
        }
        SpreadSignal::Flat => {
            if z >= entry_z {
                Some(SpreadSignal::ShortSpread)
            } else if z <= -entry_z {
                Some(SpreadSignal::LongSpread)
            } else {
                Some(SpreadSignal::Flat)
            }
        }
        SpreadSignal::StopLossRegimeBreak => {
            // Stay locked out after a regime-break stop-loss until the spread returns inside
            // the exit band, preventing immediate whipsaw re-entry near `stop_z`.
            if z.abs() <= exit_z {
                Some(SpreadSignal::Flat)
            } else {
                Some(SpreadSignal::StopLossRegimeBreak)
            }
        }
    }
}

/// Transitions an unhedged single-leg position (either leg A or leg B) into emergency flatten
/// if hedge timeout elapsed, or fail-closed if the clock moved backwards (`now_ns < filled_at_ns`).
#[must_use]
pub fn check_legging_timeout(
    state: PairLegState,
    now_ns: u64,
    max_hedge_delay_ns: u64,
) -> PairLegState {
    match state {
        PairLegState::LegAFilledWaitingHedge {
            unhedged_lots,
            filled_at_ns,
        } if now_ns < filled_at_ns || now_ns - filled_at_ns > max_hedge_delay_ns => {
            PairLegState::EmergencyFlattening {
                leg: PairLeg::LegA,
                remaining_lots: unhedged_lots,
            }
        }
        PairLegState::LegBFilledWaitingHedge {
            unhedged_lots,
            filled_at_ns,
        } if now_ns < filled_at_ns || now_ns - filled_at_ns > max_hedge_delay_ns => {
            PairLegState::EmergencyFlattening {
                leg: PairLeg::LegB,
                remaining_lots: unhedged_lots,
            }
        }
        other => other,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn z_score_rejects_zero_or_non_finite_std() {
        assert_eq!(z_score(10.0, 10.0, 0.0), None);
        assert_eq!(z_score(10.0, 10.0, f64::NAN), None);
        assert_eq!(z_score(f64::MAX, -f64::MAX, 1.0), None);
        assert_eq!(z_score(f64::MAX, 0.0, 0.5), None);
        let z = z_score(12.0, 10.0, 1.0).expect("valid z-score");
        assert!((z - 2.0).abs() < 1e-12);
    }

    #[test]
    fn extreme_z_triggers_regime_break_stop_loss() {
        assert_eq!(
            evaluate_spread(2.5, 2.0, 4.5),
            Some(SpreadSignal::ShortSpread)
        );
        assert_eq!(
            evaluate_spread(5.0, 2.0, 4.5),
            Some(SpreadSignal::StopLossRegimeBreak)
        );
    }

    #[test]
    fn legging_timeout_triggers_emergency_flatten() {
        let waiting = PairLegState::LegAFilledWaitingHedge {
            unhedged_lots: 10,
            filled_at_ns: 1_000,
        };
        assert_eq!(check_legging_timeout(waiting, 1_400, 500), waiting);
        assert_eq!(
            check_legging_timeout(waiting, 1_600, 500),
            PairLegState::EmergencyFlattening {
                leg: PairLeg::LegA,
                remaining_lots: 10
            }
        );
        // Clock rollback must fail-closed instead of saturating to zero elapsed time.
        assert_eq!(
            check_legging_timeout(waiting, 900, 500),
            PairLegState::EmergencyFlattening {
                leg: PairLeg::LegA,
                remaining_lots: 10
            }
        );
        // Symmetric Leg B single-leg timeout preserves LegB identity for market unwind.
        let waiting_b = PairLegState::LegBFilledWaitingHedge {
            unhedged_lots: 10,
            filled_at_ns: 1_000,
        };
        assert_eq!(
            check_legging_timeout(waiting_b, 1_600, 500),
            PairLegState::EmergencyFlattening {
                leg: PairLeg::LegB,
                remaining_lots: 10
            }
        );
    }

    #[test]
    fn hysteresis_holds_position_until_exit_band() {
        assert_eq!(
            evaluate_spread_with_exit(1.5, 2.0, 0.5, 4.5, SpreadSignal::ShortSpread),
            Some(SpreadSignal::ShortSpread)
        );
        assert_eq!(
            evaluate_spread_with_exit(0.4, 2.0, 0.5, 4.5, SpreadSignal::ShortSpread),
            Some(SpreadSignal::Flat)
        );
        assert_eq!(
            evaluate_spread_with_exit(1.5, 2.0, 2.0, 4.5, SpreadSignal::Flat),
            None
        );
    }

    #[test]
    fn stop_loss_does_not_immediately_reenter_before_mean_reversion() {
        // After hitting StopLossRegimeBreak at z = 5.0, a tiny pullback to z = 4.4 must NOT
        // immediately re-open ShortSpread; it stays locked until |z| <= exit_z.
        assert_eq!(
            evaluate_spread_with_exit(4.4, 2.0, 0.5, 4.5, SpreadSignal::StopLossRegimeBreak),
            Some(SpreadSignal::StopLossRegimeBreak)
        );
        assert_eq!(
            evaluate_spread_with_exit(-3.0, 2.0, 0.5, 4.5, SpreadSignal::StopLossRegimeBreak),
            Some(SpreadSignal::StopLossRegimeBreak)
        );
        assert_eq!(
            evaluate_spread_with_exit(0.4, 2.0, 0.5, 4.5, SpreadSignal::StopLossRegimeBreak),
            Some(SpreadSignal::Flat)
        );
    }
}
