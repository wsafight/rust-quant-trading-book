use std::collections::HashMap;
use std::fmt;

use crate::domain::{ClientOrderId, ExecutionKey, QtyLots};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OrderStatus {
    PendingNew,
    Open,
    PartiallyFilled,
    PendingCancel,
    Filled,
    Cancelled,
    Rejected,
    Uncertain,
}

impl OrderStatus {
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

    pub const fn cancel_pending(&self) -> bool {
        self.cancel_pending
    }

    pub fn has_execution(&self, key: &ExecutionKey) -> bool {
        self.executions.contains_key(key)
    }

    pub fn client_order_id(&self) -> &ClientOrderId {
        &self.client_order_id
    }

    pub const fn total_qty(&self) -> QtyLots {
        self.total_qty
    }

    pub const fn filled_qty(&self) -> i64 {
        self.filled_qty
    }

    pub const fn status(&self) -> OrderStatus {
        self.status
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum OrderEvent {
    NewAck,
    Reject,
    CancelRequested,
    CancelAck,
    CancelReject,
    ReconcileWorking,
    Fill { key: ExecutionKey, qty: QtyLots },
    Timeout,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ReduceError {
    IllegalTransition,
    ConflictingExecution { previous: i64, received: i64 },
    Overfill { total: i64, attempted: i128 },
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
