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

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Order {
    client_order_id: ClientOrderId,
    total_qty: QtyLots,
    filled_qty: i64,
    status: OrderStatus,
    cancel_pending: bool,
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
            executions: HashMap::new(),
        }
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
    match event {
        OrderEvent::Fill { key, qty } => {
            if let Some(previous) = order.executions.get(&key) {
                return if *previous == qty {
                    Ok(order)
                } else {
                    Err(ReduceError::ConflictingExecution {
                        previous: previous.get(),
                        received: qty.get(),
                    })
                };
            }
            if order.status == OrderStatus::Rejected {
                return Err(ReduceError::IllegalTransition);
            }
            let previous_status = order.status;
            let attempted = i128::from(order.filled_qty) + i128::from(qty.get());
            if attempted > i128::from(order.total_qty.get()) {
                return Err(ReduceError::Overfill {
                    total: order.total_qty.get(),
                    attempted,
                });
            }
            order.executions.insert(key, qty);
            order.filled_qty = attempted as i64;
            order.status = if attempted == i128::from(order.total_qty.get()) {
                order.cancel_pending = false;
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
        }
        OrderEvent::NewAck
            if order.status == OrderStatus::PendingNew
                || (order.status == OrderStatus::Uncertain && !order.cancel_pending) =>
        {
            order.status = if order.filled_qty == 0 {
                OrderStatus::Open
            } else {
                OrderStatus::PartiallyFilled
            };
        }
        OrderEvent::NewAck if order.status == OrderStatus::Uncertain && order.cancel_pending => {
            // A late or retransmitted NewAck must never unlock a cancel-timeout Uncertain order.
        }
        OrderEvent::NewAck
            if matches!(
                order.status,
                OrderStatus::Open
                    | OrderStatus::PendingCancel
                    | OrderStatus::PartiallyFilled
                    | OrderStatus::Filled
                    | OrderStatus::Cancelled
            ) => {}
        OrderEvent::Reject
            if (order.status == OrderStatus::PendingNew
                || (order.status == OrderStatus::Uncertain && !order.cancel_pending))
                && order.filled_qty == 0 =>
        {
            order.status = OrderStatus::Rejected;
        }
        OrderEvent::Reject if order.status == OrderStatus::Rejected => {}
        OrderEvent::CancelRequested
            if matches!(
                order.status,
                OrderStatus::Open | OrderStatus::PartiallyFilled
            ) =>
        {
            order.cancel_pending = true;
            order.status = OrderStatus::PendingCancel;
        }
        OrderEvent::CancelAck
            if matches!(
                order.status,
                OrderStatus::PendingNew
                    | OrderStatus::Open
                    | OrderStatus::PartiallyFilled
                    | OrderStatus::PendingCancel
                    | OrderStatus::Uncertain
            ) =>
        {
            order.cancel_pending = false;
            order.status = OrderStatus::Cancelled;
        }
        OrderEvent::CancelAck
            if matches!(order.status, OrderStatus::Filled | OrderStatus::Cancelled) => {}
        OrderEvent::Timeout if !order.status.is_terminal() => {
            order.status = OrderStatus::Uncertain;
        }
        OrderEvent::Timeout if order.status.is_terminal() => {}
        _ => return Err(ReduceError::IllegalTransition),
    }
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
}
