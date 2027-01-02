use std::collections::BTreeMap;
use std::fmt;

use crate::domain::{ClientOrderId, QtyLots, Side};

/// Upper bound for TWAP slices so hostile/untrusted slice counts cannot trigger a huge allocation.
pub const MAX_TWAP_SLICES: usize = 10_000;

/// 按时间或成交量权重分配父单手数。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SplitStrategy<'a> {
    /// 等时间片分配，余数优先分给较早的切片。
    Twap {
        /// 时间片数，不能超过总手数或安全上限。
        slices: usize,
    },
    /// 按相对权重分配，允许空时间片。
    Vwap {
        /// 按时间顺序给出的非负相对成交量。
        volume_weights: &'a [u64],
    },
}

/// Builds an exact integer parent-to-child slice schedule whose elements sum strictly to `total.get()`,
/// distributing remainders fairly without truncating tail lots or overflowing intermediate products.
/// Rejects TWAP schedules with more slices than lots. VWAP zero-weight slots are time buckets, not orders.
#[must_use]
pub fn build_schedule(total: QtyLots, strategy: SplitStrategy<'_>) -> Option<Vec<i64>> {
    let total_lots = u128::try_from(total.get()).ok()?;
    match strategy {
        SplitStrategy::Twap { slices } => {
            if slices == 0 || slices > MAX_TWAP_SLICES || slices as u128 > total_lots {
                return None;
            }
            let base = total_lots / (slices as u128);
            let rem = (total_lots % (slices as u128)) as usize;
            let mut plan = Vec::with_capacity(slices);
            for i in 0..slices {
                let qty = base + u128::from(i < rem);
                plan.push(i64::try_from(qty).ok()?);
            }
            Some(plan)
        }
        SplitStrategy::Vwap { volume_weights } => {
            if volume_weights.is_empty() {
                return None;
            }
            let weight_sum: u128 = volume_weights
                .iter()
                .try_fold(0_u128, |acc, &w| acc.checked_add(u128::from(w)))?;
            if weight_sum == 0 {
                return None;
            }
            let mut plan = Vec::with_capacity(volume_weights.len());
            let mut remainders = Vec::with_capacity(volume_weights.len());
            let mut allocated = 0_u128;
            for (idx, &w) in volume_weights.iter().enumerate() {
                let num = total_lots.checked_mul(u128::from(w))?;
                let base = num / weight_sum;
                let rem = num % weight_sum;
                plan.push(i64::try_from(base).ok()?);
                remainders.push((rem, idx));
                allocated = allocated.checked_add(base)?;
            }
            let leftover = (total_lots - allocated) as usize;
            remainders.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.cmp(&b.1)));
            for &(_, idx) in remainders.iter().take(leftover) {
                plan[idx] = plan[idx].checked_add(1)?;
            }
            Some(plan)
        }
    }
}

/// 子单在执行器中的状态。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ChildState {
    /// 已受理，剩余量仍可能成交。
    Working,
    /// 已申请撤单，在途风险尚未释放。
    PendingCancel,
    /// 委托已全部成交。
    Filled,
    /// 剩余量已撤销，仍可能收到在途成交回报。
    Cancelled,
    /// 新单已被拒绝。
    Rejected,
}

/// 执行器跟踪的一笔子单。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ChildOrder {
    /// 客户端指定的唯一委托号。
    pub client_order_id: ClientOrderId,
    /// 委托初始手数。
    pub original_lots: i64,
    /// 已成交手数。
    pub filled_lots: i64,
    /// 子单当前状态。
    pub state: ChildState,
}

impl ChildOrder {
    /// 返回子单原始量减已成交量。
    #[must_use]
    pub fn remaining_lots(&self) -> i64 {
        self.original_lots.saturating_sub(self.filled_lots)
    }

    fn potential_fill_lots(&self) -> i64 {
        match self.state {
            ChildState::Working | ChildState::PendingCancel => self.remaining_lots(),
            ChildState::Filled | ChildState::Cancelled | ChildState::Rejected => 0,
        }
    }
}

/// 子单登记、状态迁移或成交数量不合法。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ExecutionError {
    /// 客户订单号已登记。
    DuplicateChild(ClientOrderId),
    /// 找不到对应子单。
    UnknownChild(ClientOrderId),
    /// 当前子单状态不允许此操作。
    ChildNotActive(ClientOrderId),
    /// 请求手数超过可释放额度。
    ChildExceedsRemaining {
        /// 申请释放的手数。
        requested: i64,
        /// 扣除已成和在途后的可用手数。
        available: i64,
    },
    /// 累计成交将超过子单原始量。
    ChildOverfill {
        /// 原始委托手数。
        original: i64,
        /// 计入本次回报后的拟累计成交手数。
        attempted: i128,
    },
    /// 累计成交将超过父单目标。
    ParentOverfill {
        /// 父单目标手数。
        target: i64,
        /// 计入本次回报后的拟累计成交手数。
        attempted: i128,
    },
}

impl fmt::Display for ExecutionError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::DuplicateChild(id) => write!(f, "duplicate child order: {}", id.as_str()),
            Self::UnknownChild(id) => write!(f, "unknown child order: {}", id.as_str()),
            Self::ChildNotActive(id) => {
                write!(f, "child order is not active: {}", id.as_str())
            }
            Self::ChildExceedsRemaining {
                requested,
                available,
            } => write!(
                f,
                "child quantity exceeds parent capacity: requested={requested}, available={available}"
            ),
            Self::ChildOverfill {
                original,
                attempted,
            } => write!(
                f,
                "child fill exceeds order quantity: original={original}, attempted={attempted}"
            ),
            Self::ParentOverfill { target, attempted } => write!(
                f,
                "confirmed fills exceed parent target: target={target}, attempted={attempted}"
            ),
        }
    }
}

impl std::error::Error for ExecutionError {}

/// 当前在途单全部成交时的父单风险。
#[must_use = "excess outstanding risk requires cancellation and reconciliation"]
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ParentRisk {
    /// 当前在途风险不超过剩余目标。
    WithinTarget,
    /// 超出父单剩余额度，须冻结补单并核对。
    ExcessOutstanding {
        /// 超出剩余目标的在途手数。
        lots: i64,
    },
}

/// 汇总同一方向子单的成交与在途占用。
#[derive(Debug, Clone)]
pub struct ParentExecution {
    /// 委托的买卖方向。
    pub side: Side,
    target_lots: i64,
    confirmed_filled_lots: i64,
    children: BTreeMap<ClientOrderId, ChildOrder>,
}

impl ParentExecution {
    /// 创建没有在途子单的父单。
    #[must_use]
    pub fn new(side: Side, target: QtyLots) -> Self {
        Self {
            side,
            target_lots: target.get(),
            confirmed_filled_lots: 0,
            children: BTreeMap::new(),
        }
    }

    /// 返回父单目标手数。
    #[must_use]
    pub const fn target_lots(&self) -> i64 {
        self.target_lots
    }

    /// 返回所有子单已确认成交手数之和。
    #[must_use]
    pub const fn confirmed_filled_lots(&self) -> i64 {
        self.confirmed_filled_lots
    }

    /// 汇总仍可能成交的手数，包含在途撤单，饱和到 i64 上限。
    #[must_use]
    pub fn open_risk_lots(&self) -> i64 {
        let total = self.children.values().fold(0_i128, |acc, child| {
            acc + i128::from(child.potential_fill_lots())
        });
        total.min(i128::from(i64::MAX)) as i64
    }

    /// 检查在途量是否超出剩余目标。
    pub fn risk(&self) -> ParentRisk {
        let remaining = self.target_lots - self.confirmed_filled_lots;
        let excess = self.open_risk_lots() - remaining;
        if excess > 0 {
            ParentRisk::ExcessOutstanding { lots: excess }
        } else {
            ParentRisk::WithinTarget
        }
    }

    /// 扣除成交与在途占用后仍可释放的手数。
    #[must_use]
    pub fn new_child_capacity_lots(&self) -> i64 {
        let available = i128::from(self.target_lots)
            - i128::from(self.confirmed_filled_lots)
            - i128::from(self.open_risk_lots());
        available.clamp(0, i128::from(i64::MAX)) as i64
    }

    /// 为新子单预占额度。
    ///
    /// # Errors
    /// 订单号重复或请求量超过剩余额度。
    pub fn register_child(
        &mut self,
        client_order_id: ClientOrderId,
        qty: QtyLots,
    ) -> Result<(), ExecutionError> {
        if self.children.contains_key(&client_order_id) {
            return Err(ExecutionError::DuplicateChild(client_order_id));
        }
        let available = self.new_child_capacity_lots();
        if qty.get() > available {
            return Err(ExecutionError::ChildExceedsRemaining {
                requested: qty.get(),
                available,
            });
        }
        self.children.insert(
            client_order_id.clone(),
            ChildOrder {
                client_order_id,
                original_lots: qty.get(),
                filled_lots: 0,
                state: ChildState::Working,
            },
        );
        Ok(())
    }

    /// Records a confirmed fill after upstream OMS deduplication by `ExecutionKey`.
    ///
    /// # Errors
    /// 子单不存在、状态不符或累计成交超量。
    pub fn apply_confirmed_fill(
        &mut self,
        client_order_id: &ClientOrderId,
        qty: QtyLots,
    ) -> Result<(), ExecutionError> {
        self.record_fill(client_order_id, qty, false)
    }

    fn record_fill(
        &mut self,
        client_order_id: &ClientOrderId,
        qty: QtyLots,
        late: bool,
    ) -> Result<(), ExecutionError> {
        let child = self
            .children
            .get_mut(client_order_id)
            .ok_or_else(|| ExecutionError::UnknownChild(client_order_id.clone()))?;
        let eligible = if late {
            child.state == ChildState::Cancelled
        } else {
            matches!(child.state, ChildState::Working | ChildState::PendingCancel)
        };
        if !eligible {
            return Err(ExecutionError::ChildNotActive(client_order_id.clone()));
        }
        let child_attempted = i128::from(child.filled_lots) + i128::from(qty.get());
        if child_attempted > i128::from(child.original_lots) {
            return Err(ExecutionError::ChildOverfill {
                original: child.original_lots,
                attempted: child_attempted,
            });
        }
        let parent_attempted = i128::from(self.confirmed_filled_lots) + i128::from(qty.get());
        if parent_attempted > i128::from(self.target_lots) {
            return Err(ExecutionError::ParentOverfill {
                target: self.target_lots,
                attempted: parent_attempted,
            });
        }
        child.filled_lots = child_attempted as i64;
        if child.filled_lots == child.original_lots {
            child.state = ChildState::Filled;
        }
        self.confirmed_filled_lots = parent_attempted as i64;
        Ok(())
    }

    /// 标记撤单在途，暂不释放额度。
    ///
    /// # Errors
    /// 子单不存在或状态不允许该操作。
    pub fn request_cancel(
        &mut self,
        client_order_id: &ClientOrderId,
    ) -> Result<(), ExecutionError> {
        let child = self
            .children
            .get_mut(client_order_id)
            .ok_or_else(|| ExecutionError::UnknownChild(client_order_id.clone()))?;
        if child.state != ChildState::Working {
            return Err(ExecutionError::ChildNotActive(client_order_id.clone()));
        }
        child.state = ChildState::PendingCancel;
        Ok(())
    }

    /// Applies an authoritative cancel result after the OMS has incorporated
    /// the venue's final cumulative fill quantity.
    ///
    /// # Errors
    /// 子单不存在或状态不允许该操作。
    pub fn confirm_cancel(
        &mut self,
        client_order_id: &ClientOrderId,
    ) -> Result<(), ExecutionError> {
        let child = self
            .children
            .get_mut(client_order_id)
            .ok_or_else(|| ExecutionError::UnknownChild(client_order_id.clone()))?;
        if child.state != ChildState::PendingCancel {
            return Err(ExecutionError::ChildNotActive(client_order_id.clone()));
        }
        child.state = ChildState::Cancelled;
        Ok(())
    }

    /// Restores a `PendingCancel` child back to `Working` when the venue rejects the cancel request.
    ///
    /// # Errors
    /// 子单不存在或状态不允许该操作。
    pub fn reject_cancel(&mut self, client_order_id: &ClientOrderId) -> Result<(), ExecutionError> {
        let child = self
            .children
            .get_mut(client_order_id)
            .ok_or_else(|| ExecutionError::UnknownChild(client_order_id.clone()))?;
        if child.state != ChildState::PendingCancel {
            return Err(ExecutionError::ChildNotActive(client_order_id.clone()));
        }
        child.state = ChildState::Working;
        Ok(())
    }

    /// Reconciles an out-of-order fill that arrived after `confirm_cancel` when the venue's
    /// authoritative execution feed catches up. Enforces child and parent overfill invariants.
    ///
    /// # Errors
    /// 子单未撤销、找不到子单或成交超量。
    pub fn reconcile_late_fill(
        &mut self,
        client_order_id: &ClientOrderId,
        qty: QtyLots,
    ) -> Result<ParentRisk, ExecutionError> {
        self.record_fill(client_order_id, qty, true)?;
        Ok(self.risk())
    }

    /// Releases parent capacity when a working child with zero fills is rejected by the venue.
    ///
    /// # Errors
    /// 子单不存在或状态不允许该操作。
    pub fn reject_child(&mut self, client_order_id: &ClientOrderId) -> Result<(), ExecutionError> {
        let child = self
            .children
            .get_mut(client_order_id)
            .ok_or_else(|| ExecutionError::UnknownChild(client_order_id.clone()))?;
        if child.state != ChildState::Working || child.filled_lots != 0 {
            return Err(ExecutionError::ChildNotActive(client_order_id.clone()));
        }
        child.state = ChildState::Rejected;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn qty(value: i64) -> QtyLots {
        QtyLots::new(value).unwrap()
    }

    #[test]
    fn pending_cancel_still_consumes_parent_capacity() {
        let mut parent = ParentExecution::new(Side::Buy, qty(10));
        let maker = ClientOrderId::new("maker-1").unwrap();
        parent.register_child(maker.clone(), qty(4)).unwrap();
        parent.apply_confirmed_fill(&maker, qty(1)).unwrap();
        parent.request_cancel(&maker).unwrap();

        assert_eq!(parent.confirmed_filled_lots(), 1);
        assert_eq!(parent.open_risk_lots(), 3);
        assert_eq!(parent.new_child_capacity_lots(), 6);
        assert_eq!(
            parent.register_child(ClientOrderId::new("taker-too-large").unwrap(), qty(9)),
            Err(ExecutionError::ChildExceedsRemaining {
                requested: 9,
                available: 6,
            })
        );

        parent.confirm_cancel(&maker).unwrap();
        assert_eq!(parent.open_risk_lots(), 0);
        assert_eq!(parent.new_child_capacity_lots(), 9);
    }

    #[test]
    fn rejected_child_releases_parent_capacity() {
        let mut parent = ParentExecution::new(Side::Buy, qty(10));
        let child = ClientOrderId::new("child-rej").unwrap();
        parent.register_child(child.clone(), qty(4)).unwrap();
        assert_eq!(parent.new_child_capacity_lots(), 6);
        parent.reject_child(&child).unwrap();
        assert_eq!(parent.open_risk_lots(), 0);
        assert_eq!(parent.new_child_capacity_lots(), 10);
    }

    #[test]
    fn late_fill_after_cancel_reconciles_explicitly_without_overfill() {
        let mut parent = ParentExecution::new(Side::Buy, qty(10));
        let child = ClientOrderId::new("child-late").unwrap();
        parent.register_child(child.clone(), qty(4)).unwrap();
        parent.request_cancel(&child).unwrap();
        parent.confirm_cancel(&child).unwrap();

        // Standard active fill path stays strict on Cancelled children.
        assert_eq!(
            parent.apply_confirmed_fill(&child, qty(2)),
            Err(ExecutionError::ChildNotActive(child.clone()))
        );
        // Explicit reconciliation path accounts for the late fill and preserves parent capacity.
        assert_eq!(
            parent.reconcile_late_fill(&child, qty(2)).unwrap(),
            ParentRisk::WithinTarget
        );
        assert_eq!(parent.confirmed_filled_lots(), 2);
        assert_eq!(parent.new_child_capacity_lots(), 8);
    }

    #[test]
    fn cancel_reject_returns_pending_cancel_child_to_working() {
        let mut parent = ParentExecution::new(Side::Buy, qty(10));
        let child = ClientOrderId::new("child-cxl-rej").unwrap();
        parent.register_child(child.clone(), qty(4)).unwrap();
        parent.request_cancel(&child).unwrap();
        parent.reject_cancel(&child).unwrap();
        assert_eq!(parent.open_risk_lots(), 4);
        parent.request_cancel(&child).unwrap();
        parent.confirm_cancel(&child).unwrap();
        assert_eq!(parent.open_risk_lots(), 0);
    }

    #[test]
    fn build_schedule_conserves_exact_total_for_twap_and_vwap() {
        assert_eq!(
            build_schedule(qty(10), SplitStrategy::Twap { slices: 3 }),
            Some(vec![4, 3, 3])
        );
        assert_eq!(
            build_schedule(
                qty(100),
                SplitStrategy::Vwap {
                    volume_weights: &[2, 3, 5]
                }
            ),
            Some(vec![20, 30, 50])
        );
        assert_eq!(
            build_schedule(
                qty(10),
                SplitStrategy::Vwap {
                    volume_weights: &[1, 1, 1]
                }
            ),
            Some(vec![4, 3, 3])
        );
        assert_eq!(
            build_schedule(qty(2), SplitStrategy::Twap { slices: 3 }),
            None
        );
        assert_eq!(
            build_schedule(qty(2), SplitStrategy::Twap { slices: 2 }),
            Some(vec![1, 1])
        );
        assert_eq!(
            build_schedule(qty(10), SplitStrategy::Twap { slices: 0 }),
            None
        );
        assert_eq!(
            build_schedule(
                qty(10),
                SplitStrategy::Twap {
                    slices: MAX_TWAP_SLICES + 1
                }
            ),
            None
        );
        assert_eq!(
            build_schedule(
                qty(10),
                SplitStrategy::Vwap {
                    volume_weights: &[0, 0]
                }
            ),
            None
        );
    }
}
