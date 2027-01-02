use std::collections::HashMap;
use std::fmt;

use crate::domain::{ClientOrderId, ExecutionKey, QtyLots};

/// 本地 OMS 所见的订单状态。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OrderStatus {
    /// 等待新单确认。
    PendingNew,
    /// 已确认且尚未成交。
    Open,
    /// 已成交部分数量，仍有剩余委托。
    PartiallyFilled,
    /// 已申请撤单，在途风险尚未释放。
    PendingCancel,
    /// 委托已全部成交。
    Filled,
    /// 剩余量已撤销，仍可能收到在途成交回报。
    Cancelled,
    /// 新单已被拒绝。
    Rejected,
    /// 结果未知，保留风险直至核实。
    Uncertain,
}

impl OrderStatus {
    /// 判断订单是否已成交完毕、撤销或拒绝。
    #[must_use]
    pub const fn is_terminal(self) -> bool {
        matches!(self, Self::Filled | Self::Cancelled | Self::Rejected)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum UncertainOrigin {
    PendingNew,
    Working,
    PendingCancel,
}

/// 维护去重历史和状态未知前上下文的本地订单。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Order {
    client_order_id: ClientOrderId,
    total_qty: QtyLots,
    filled_qty: i64,
    status: OrderStatus,
    cancel_pending: bool,
    uncertain_origin: Option<UncertainOrigin>,
    executions: HashMap<ExecutionKey, QtyLots>,
}

impl Order {
    /// 创建尚未确认的本地订单。
    #[must_use]
    pub fn pending(client_order_id: ClientOrderId, total_qty: QtyLots) -> Self {
        Self {
            client_order_id,
            total_qty,
            filled_qty: 0,
            status: OrderStatus::PendingNew,
            cancel_pending: false,
            uncertain_origin: None,
            executions: HashMap::new(),
        }
    }

    /// Reserve the mutable borrow until commit, without copying the order's execution history.
    /// Dropping this closure (e.g. on a ledger error) leaves the order untouched.
    pub(crate) fn prepare_fill(
        &mut self,
        key: ExecutionKey,
        qty: QtyLots,
    ) -> Result<impl FnOnce() + '_, ReduceError> {
        let duplicate = self.executions.get(&key).copied();
        if let Some(previous) = duplicate {
            if previous != qty {
                return Err(ReduceError::ConflictingExecution {
                    previous: previous.get(),
                    received: qty.get(),
                });
            }
        } else if self.status == OrderStatus::Rejected {
            return Err(ReduceError::IllegalTransition);
        }
        let previous_status = self.status;
        let attempted = i128::from(self.filled_qty) + i128::from(qty.get());
        if duplicate.is_none() && attempted > i128::from(self.total_qty.get()) {
            return Err(ReduceError::Overfill {
                total: self.total_qty.get(),
                attempted,
            });
        }
        Ok(move || {
            if duplicate.is_some() {
                return;
            }
            self.executions.insert(key, qty);
            self.filled_qty = attempted as i64;
            self.status = if attempted == i128::from(self.total_qty.get()) {
                self.cancel_pending = false;
                self.uncertain_origin = None;
                OrderStatus::Filled
            } else if previous_status == OrderStatus::Uncertain {
                // Partial fill cannot confirm the fate of the remaining quantity while uncertain.
                OrderStatus::Uncertain
            } else if previous_status == OrderStatus::Cancelled {
                // Cancel ack and execution reports can arrive out of order.
                OrderStatus::Cancelled
            } else if previous_status == OrderStatus::PendingCancel {
                OrderStatus::PendingCancel
            } else {
                OrderStatus::PartiallyFilled
            };
        })
    }

    /// Zero-copy in-place state transition: validates all invariants before mutating,
    /// leaving `self` completely intact on `Err` (avoiding move-on-error order destruction).
    ///
    /// # Errors
    /// 订单状态迁移非法、成交冲突或超量。
    pub fn apply_event(&mut self, event: OrderEvent) -> Result<(), ReduceError> {
        match event {
            OrderEvent::Fill { key, qty } => self.prepare_fill(key, qty)?(),
            OrderEvent::NewAck
                if self.status == OrderStatus::PendingNew
                    || (self.status == OrderStatus::Uncertain
                        && !self.cancel_pending
                        && self.uncertain_origin == Some(UncertainOrigin::PendingNew)) =>
            {
                self.uncertain_origin = None;
                self.status = if self.filled_qty == 0 {
                    OrderStatus::Open
                } else {
                    OrderStatus::PartiallyFilled
                };
            }
            OrderEvent::NewAck if self.status == OrderStatus::Uncertain => {
                // Retransmitted NewAck must never unlock cancel-timeout or post-open link-loss Uncertain orders.
            }
            OrderEvent::NewAck
                if matches!(
                    self.status,
                    OrderStatus::Open
                        | OrderStatus::PendingCancel
                        | OrderStatus::PartiallyFilled
                        | OrderStatus::Filled
                        | OrderStatus::Cancelled
                ) => {}
            OrderEvent::Reject
                if (self.status == OrderStatus::PendingNew
                    || (self.status == OrderStatus::Uncertain
                        && !self.cancel_pending
                        && self.uncertain_origin == Some(UncertainOrigin::PendingNew)))
                    && self.filled_qty == 0 =>
            {
                self.uncertain_origin = None;
                self.status = OrderStatus::Rejected;
            }
            OrderEvent::Reject if self.status == OrderStatus::Rejected => {}
            OrderEvent::CancelRequested
                if matches!(
                    self.status,
                    OrderStatus::Open | OrderStatus::PartiallyFilled
                ) =>
            {
                self.cancel_pending = true;
                self.status = OrderStatus::PendingCancel;
            }
            OrderEvent::CancelRequested if self.status == OrderStatus::Uncertain => {
                // Defensive cancel on an uncertain order keeps it locked in Uncertain until venue terminal truth arrives.
                self.cancel_pending = true;
            }
            OrderEvent::CancelReject if self.status == OrderStatus::PendingCancel => {
                self.cancel_pending = false;
                self.status = if self.filled_qty == 0 {
                    OrderStatus::Open
                } else {
                    OrderStatus::PartiallyFilled
                };
            }
            OrderEvent::CancelReject
                if self.status == OrderStatus::Uncertain
                    && (self.cancel_pending
                        || self.uncertain_origin == Some(UncertainOrigin::PendingCancel)) =>
            {
                // A cancel reject cannot prove the order was cancelled; clear cancel_pending
                // while keeping Uncertain locked until explicit query/reconcile confirms state.
                self.cancel_pending = false;
            }
            OrderEvent::CancelReject if self.status.is_terminal() => {}
            OrderEvent::ReconcileWorking if self.status == OrderStatus::Uncertain => {
                // Authoritative venue query confirming the order is still Working supersedes
                // any stale local cancel_pending flag (for example when CancelReject was lost).
                self.cancel_pending = false;
                self.uncertain_origin = None;
                self.status = if self.filled_qty == 0 {
                    OrderStatus::Open
                } else {
                    OrderStatus::PartiallyFilled
                };
            }
            OrderEvent::ReconcileWorking
                if matches!(
                    self.status,
                    OrderStatus::Open | OrderStatus::PartiallyFilled
                ) => {}
            OrderEvent::CancelAck
                if matches!(
                    self.status,
                    OrderStatus::PendingNew
                        | OrderStatus::Open
                        | OrderStatus::PartiallyFilled
                        | OrderStatus::PendingCancel
                        | OrderStatus::Uncertain
                ) =>
            {
                self.cancel_pending = false;
                self.uncertain_origin = None;
                self.status = OrderStatus::Cancelled;
            }
            OrderEvent::CancelAck
                if matches!(self.status, OrderStatus::Filled | OrderStatus::Cancelled) => {}
            OrderEvent::Timeout if !self.status.is_terminal() => {
                if self.status != OrderStatus::Uncertain {
                    self.uncertain_origin = Some(match self.status {
                        OrderStatus::PendingNew => UncertainOrigin::PendingNew,
                        OrderStatus::PendingCancel => UncertainOrigin::PendingCancel,
                        _ => UncertainOrigin::Working,
                    });
                } else if self.filled_qty > 0
                    && self.uncertain_origin == Some(UncertainOrigin::PendingNew)
                {
                    // Once fills have been observed, a subsequent timeout cannot be treated as a fresh PendingNew timeout.
                    self.uncertain_origin = Some(UncertainOrigin::Working);
                }
                self.status = OrderStatus::Uncertain;
            }
            OrderEvent::Timeout if self.status.is_terminal() => {}
            _ => return Err(ReduceError::IllegalTransition),
        }
        Ok(())
    }

    /// 当前是否仍有未确认的撤单请求。
    #[must_use]
    pub const fn cancel_pending(&self) -> bool {
        self.cancel_pending
    }

    /// 查询成交键是否已被该订单记录。
    #[must_use]
    pub fn has_execution(&self, key: &ExecutionKey) -> bool {
        self.executions.contains_key(key)
    }

    /// 客户端指定的唯一委托号。
    #[must_use]
    pub fn client_order_id(&self) -> &ClientOrderId {
        &self.client_order_id
    }

    /// 返回委托总量。
    #[must_use]
    pub const fn total_qty(&self) -> QtyLots {
        self.total_qty
    }

    /// 返回累计成交手数。
    #[must_use]
    pub const fn filled_qty(&self) -> i64 {
        self.filled_qty
    }

    /// 返回本地订单状态。
    #[must_use]
    pub const fn status(&self) -> OrderStatus {
        self.status
    }
}

/// OMS 接受的单笔订单事件。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum OrderEvent {
    /// 场所确认受理新单。
    NewAck,
    /// 拒绝新单。
    Reject,
    /// 客户端已请求撤单。
    CancelRequested,
    /// 场所确认撤销剩余量。
    CancelAck,
    /// 场所拒绝撤单，不能据此释放风险。
    CancelReject,
    /// 对账确认订单仍然有效。
    ReconcileWorking,
    /// 不含订单路由信息的一笔成交事实。
    Fill {
        /// 用于成交去重的作用域键。
        key: ExecutionKey,
        /// 本次交易手数。
        qty: QtyLots,
    },
    /// 等待回报超时，不代表拒单。
    Timeout,
}

/// 事件不能应用到当前订单的原因。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ReduceError {
    /// 当前状态不能接收该事件。
    IllegalTransition,
    /// 已见成交键对应的业务事实不同。
    ConflictingExecution {
        /// 此前登记的成交手数。
        previous: i64,
        /// 本次收到的值。
        received: i64,
    },
    /// 累计成交将超过委托量。
    Overfill {
        /// 委托总手数。
        total: i64,
        /// 计入本次回报后的拟累计成交手数。
        attempted: i128,
    },
}

impl fmt::Display for ReduceError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::IllegalTransition => f.write_str("illegal order state transition"),
            Self::ConflictingExecution { previous, received } => write!(
                f,
                "execution key was reused with a different quantity: previous {previous}, received {received}"
            ),
            Self::Overfill { total, attempted } => {
                write!(
                    f,
                    "fill exceeds order quantity: total {total}, attempted {attempted}"
                )
            }
        }
    }
}

impl std::error::Error for ReduceError {}

/// 消费订单并应用一个事件，返回更新后的订单。
///
/// # Errors
/// 订单状态迁移非法、成交冲突或超量。
pub fn reduce(mut order: Order, event: OrderEvent) -> Result<Order, ReduceError> {
    order.apply_event(event)?;
    Ok(order)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn duplicate_reject_on_rejected_order_is_idempotent() {
        let order = Order::pending(
            ClientOrderId::new("rej-1").unwrap(),
            QtyLots::new(5).unwrap(),
        );
        let rejected = reduce(order, OrderEvent::Reject).unwrap();
        assert_eq!(rejected.status(), OrderStatus::Rejected);

        let replayed = reduce(rejected.clone(), OrderEvent::Reject).unwrap();
        assert_eq!(replayed, rejected);

        let open = reduce(
            Order::pending(
                ClientOrderId::new("open-1").unwrap(),
                QtyLots::new(5).unwrap(),
            ),
            OrderEvent::NewAck,
        )
        .unwrap();
        assert_eq!(
            reduce(open, OrderEvent::Reject),
            Err(ReduceError::IllegalTransition)
        );
    }

    #[test]
    fn retransmitted_new_ack_cannot_unlock_post_open_timeout_and_apply_event_preserves_order() {
        let mut order = Order::pending(
            ClientOrderId::new("link-loss-1").unwrap(),
            QtyLots::new(5).unwrap(),
        );
        order.apply_event(OrderEvent::NewAck).unwrap();
        assert_eq!(order.status(), OrderStatus::Open);

        // Invalid transition leaves order intact without cloning or dropping it.
        assert_eq!(
            order.apply_event(OrderEvent::Reject),
            Err(ReduceError::IllegalTransition)
        );
        assert_eq!(order.status(), OrderStatus::Open);

        // Timeout after Open marks Uncertain from Working; stale NewAck must NOT unlock it.
        order.apply_event(OrderEvent::Timeout).unwrap();
        assert_eq!(order.status(), OrderStatus::Uncertain);
        order.apply_event(OrderEvent::NewAck).unwrap();
        assert_eq!(order.status(), OrderStatus::Uncertain);
        assert_eq!(
            order.apply_event(OrderEvent::Reject),
            Err(ReduceError::IllegalTransition)
        );
        assert_eq!(order.status(), OrderStatus::Uncertain);

        // Explicit terminal CancelAck resolves the lock.
        order.apply_event(OrderEvent::CancelAck).unwrap();
        assert_eq!(order.status(), OrderStatus::Cancelled);
    }

    #[test]
    fn cancel_reject_restores_working_state_and_uncertain_allows_defensive_cancel() {
        let mut order = Order::pending(
            ClientOrderId::new("cxl-rej-1").unwrap(),
            QtyLots::new(5).unwrap(),
        );
        order.apply_event(OrderEvent::NewAck).unwrap();
        order.apply_event(OrderEvent::CancelRequested).unwrap();
        assert_eq!(order.status(), OrderStatus::PendingCancel);
        assert!(order.cancel_pending());

        order.apply_event(OrderEvent::CancelReject).unwrap();
        assert_eq!(order.status(), OrderStatus::Open);
        assert!(!order.cancel_pending());

        // Defensive cancel on PendingNew timeout keeps Uncertain locked until terminal confirmation.
        let mut uncertain = Order::pending(
            ClientOrderId::new("def-cxl-1").unwrap(),
            QtyLots::new(5).unwrap(),
        );
        uncertain.apply_event(OrderEvent::Timeout).unwrap();
        uncertain.apply_event(OrderEvent::CancelRequested).unwrap();
        assert_eq!(uncertain.status(), OrderStatus::Uncertain);
        assert!(uncertain.cancel_pending());
        // After defensive cancel, stale NewAck must NOT unlock Uncertain.
        uncertain.apply_event(OrderEvent::NewAck).unwrap();
        assert_eq!(uncertain.status(), OrderStatus::Uncertain);
        // If that defensive cancel is rejected by the venue, clear cancel_pending while staying Uncertain.
        uncertain.apply_event(OrderEvent::CancelReject).unwrap();
        assert_eq!(uncertain.status(), OrderStatus::Uncertain);
        assert!(!uncertain.cancel_pending());
        // Authoritative REST reconciliation can restore working status once no cancel is pending.
        uncertain.apply_event(OrderEvent::ReconcileWorking).unwrap();
        assert_eq!(uncertain.status(), OrderStatus::Open);

        uncertain.apply_event(OrderEvent::CancelAck).unwrap();
        assert_eq!(uncertain.status(), OrderStatus::Cancelled);
    }

    #[test]
    fn second_timeout_after_partial_fill_upgrades_origin_so_stale_new_ack_cannot_unlock() {
        let mut order = Order::pending(
            ClientOrderId::new("re-timeout-1").unwrap(),
            QtyLots::new(10).unwrap(),
        );
        order.apply_event(OrderEvent::Timeout).unwrap();
        order
            .apply_event(OrderEvent::Fill {
                key: ExecutionKey::try_new("SIM", "paper", "BTC", "exec-1").unwrap(),
                qty: QtyLots::new(4).unwrap(),
            })
            .unwrap();
        order.apply_event(OrderEvent::Timeout).unwrap();
        order.apply_event(OrderEvent::NewAck).unwrap();
        assert_eq!(order.status(), OrderStatus::Uncertain);
        order.apply_event(OrderEvent::ReconcileWorking).unwrap();
        assert_eq!(order.status(), OrderStatus::PartiallyFilled);
    }

    #[test]
    fn reconcile_working_clears_stale_cancel_pending_when_cancel_reject_is_lost() {
        let mut order = Order::pending(
            ClientOrderId::new("lost-cxl-rej-1").unwrap(),
            QtyLots::new(10).unwrap(),
        );
        order.apply_event(OrderEvent::NewAck).unwrap();
        order.apply_event(OrderEvent::CancelRequested).unwrap();
        order.apply_event(OrderEvent::Timeout).unwrap();
        assert_eq!(order.status(), OrderStatus::Uncertain);
        assert!(order.cancel_pending());

        // Even if CancelReject was dropped, authoritative venue query ReconcileWorking unlocks cleanly.
        order.apply_event(OrderEvent::ReconcileWorking).unwrap();
        assert_eq!(order.status(), OrderStatus::Open);
        assert!(!order.cancel_pending());
    }
}
