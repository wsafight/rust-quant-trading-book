use std::collections::{BTreeMap, BTreeSet};
use std::fmt;

use crate::domain::{ClientOrderId, ExecutionKey, PriceTicks, QtyLots, Side};
use crate::ledger::{Fill, Ledger, LedgerError};
use crate::oms::{Order, OrderEvent, ReduceError};

/// 从外部行情推断成交的假设。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FillModel {
    /// 对手最优报价触及即全成，不受逐笔成交量限制。
    Touch,
    /// 对向主动成交价须严格穿过限价。
    TradeThrough,
    /// 同价先消耗外部队列，再分配剩余逐笔量。
    L2Queue,
}

/// 单次回放固定的延迟、费率与撮合规则。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SimulatorConfig {
    /// 从提交到场所受理的延迟，纳秒。
    pub send_latency_ns: u64,
    /// 受理到新单确认送达的延迟，纳秒。
    pub new_ack_latency_ns: u64,
    /// 撤单到生效的延迟，纳秒。
    pub cancel_latency_ns: u64,
    /// 撤单生效到确认送达的延迟，纳秒。
    pub cancel_ack_latency_ns: u64,
    /// 成交到回报送达的延迟，纳秒。
    pub fill_report_latency_ns: u64,
    /// Passive rate, charged per fill and rounded up to a whole quote unit.
    pub maker_fee_bps: u32,
    /// Required even when zero. Only immediately marketable Touch fills pay this rate.
    pub taker_fee_bps: u32,
    /// 本轮行情回放采用的成交假设。
    pub fill_model: FillModel,
}

/// 限价委托及初始外部排队量。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SimOrderRequest {
    /// 客户端指定的唯一委托号。
    pub client_order_id: ClientOrderId,
    /// 委托的买卖方向。
    pub side: Side,
    /// 以交易场所最小变动单位表示的价格。
    pub price: PriceTicks,
    /// 本次交易手数。
    pub qty: QtyLots,
    /// 同价位排在本单之前的外部手数，不含其他自有单。
    pub queue_ahead_lots: i64,
}

/// 外部市场的一笔主动成交。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct MarketTrade {
    /// 主动穿过盘口的一方。
    pub aggressor: Side,
    /// 以交易场所最小变动单位表示的价格。
    pub price: PriceTicks,
    /// 本次交易手数。
    pub qty: QtyLots,
}

/// 外部最优报价和可选的逐笔成交。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct MarketObservation {
    /// 事件发生或交付时间，纳秒。
    pub at_ns: u64,
    /// 买一价格刻度。
    pub best_bid: PriceTicks,
    /// 卖一价格刻度。
    pub best_ask: PriceTicks,
    /// 该帧可供模拟订单共享的外部成交。
    pub trade: Option<MarketTrade>,
}

/// 场所生成的异步回报。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum VenueReport {
    /// 场所确认受理新单。
    NewAck,
    /// 不含订单路由信息的一笔成交事实。
    Fill(Fill),
    /// 场所确认撤销剩余量。
    CancelAck,
}

/// 订单与账本联合提交失败的原因。
#[derive(Debug, PartialEq, Eq)]
pub enum ReportError {
    /// 回报的客户订单号与目标订单不一致。
    WrongOrder,
    /// OMS 与账本只有一侧已记录该成交。
    InconsistentExecution,
    /// 订单状态机预校验失败。
    Oms(ReduceError),
    /// 成交记账失败。
    Ledger(LedgerError),
}

impl fmt::Display for ReportError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::WrongOrder => f.write_str("report routed to a different order"),
            Self::InconsistentExecution => {
                f.write_str("OMS and ledger disagree on execution history")
            }
            Self::Oms(error) => write!(f, "OMS rejected report: {error}"),
            Self::Ledger(error) => write!(f, "ledger rejected fill: {error}"),
        }
    }
}

impl std::error::Error for ReportError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::Oms(error) => Some(error),
            Self::Ledger(error) => Some(error),
            Self::WrongOrder | Self::InconsistentExecution => None,
        }
    }
}

impl TimedVenueReport {
    /// In-memory commit only. On error retain this report for reconciliation.
    ///
    /// # Errors
    /// 订单路由错误、成交历史不一致或任一侧校验失败。
    pub fn apply_to(&self, order: &mut Order, ledger: &mut Ledger) -> Result<(), ReportError> {
        if order.client_order_id() != &self.client_order_id {
            return Err(ReportError::WrongOrder);
        }
        let VenueReport::Fill(fill) = &self.report else {
            return order
                .apply_event(self.report.to_order_event())
                .map_err(ReportError::Oms);
        };
        if order.has_execution(&fill.key) != ledger.has_execution(&fill.key) {
            return Err(ReportError::InconsistentExecution);
        }
        let commit = order
            .prepare_fill(fill.key.clone(), fill.qty)
            .map_err(ReportError::Oms)?;
        ledger
            .apply_fill(fill.clone())
            .map_err(ReportError::Ledger)?;
        commit();
        Ok(())
    }
}

impl VenueReport {
    /// 提取 OMS 事件，不会自动记账。
    #[must_use]
    pub fn to_order_event(&self) -> OrderEvent {
        match self {
            Self::NewAck => OrderEvent::NewAck,
            Self::Fill(fill) => OrderEvent::Fill {
                key: fill.key.clone(),
                qty: fill.qty,
            },
            Self::CancelAck => OrderEvent::CancelAck,
        }
    }
}

/// 带交付时点和订单路由的场所回报。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TimedVenueReport {
    /// 事件发生或交付时间，纳秒。
    pub at_ns: u64,
    /// 客户端指定的唯一委托号。
    pub client_order_id: ClientOrderId,
    /// 要投递给订单的事件。
    pub report: VenueReport,
    sequence: u64,
}

/// 场所真实状态，可能领先于本地 OMS。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum VenueOrderStatus {
    /// 订单尚在送往场所的途中。
    PendingArrival,
    /// 已受理，剩余量仍可能成交。
    Working,
    /// 已申请撤单，在途风险尚未释放。
    PendingCancel,
    /// 委托已全部成交。
    Filled,
    /// 剩余量已撤销，仍可能收到在途成交回报。
    Cancelled,
}

/// 查询时点场所所见的成交与剩余量。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct VenueOrderTruth {
    /// 场所当前的订单状态。
    pub status: VenueOrderStatus,
    /// 已成交手数。
    pub filled_lots: i64,
    /// 返回子单原始量减已成交量。
    pub remaining_lots: i64,
}

/// 场所拒绝请求、行情或查询的原因。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SimulatorError {
    /// 订单号已使用，包括已归档订单。
    DuplicateClientOrderId(ClientOrderId),
    /// 场所没有该订单的可查询明细。
    UnknownOrder(ClientOrderId),
    /// 场所、账户或品种不能构成有效成交键。
    InvalidExecutionScope,
    /// 外部排队手数为负。
    InvalidQueueAhead(i64),
    /// 时间早于场所已处理的事件。
    InvalidMarketTime {
        /// 已处理时间下界，纳秒。
        previous_ns: u64,
        /// 本次输入的时间，纳秒。
        received_ns: u64,
    },
    /// 买一价不低于卖一价。
    CrossedMarket {
        /// 买一价格刻度。
        best_bid: i64,
        /// 卖一价格刻度。
        best_ask: i64,
    },
    /// 已终结的订单不可再撤。
    OrderAlreadyTerminal(ClientOrderId),
    /// 中间值或结果超出整数范围。
    ArithmeticOverflow,
}

impl fmt::Display for SimulatorError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::DuplicateClientOrderId(id) => {
                write!(f, "duplicate client order id: {}", id.as_str())
            }
            Self::UnknownOrder(id) => write!(f, "unknown order: {}", id.as_str()),
            Self::InvalidExecutionScope => f.write_str("invalid venue, account or instrument"),
            Self::InvalidQueueAhead(qty) => write!(f, "queue ahead cannot be negative: {qty}"),
            Self::InvalidMarketTime {
                previous_ns,
                received_ns,
            } => write!(
                f,
                "market time moved backwards: previous={previous_ns}, received={received_ns}"
            ),
            Self::CrossedMarket { best_bid, best_ask } => {
                write!(
                    f,
                    "crossed market: best bid {best_bid}, best ask {best_ask}"
                )
            }
            Self::OrderAlreadyTerminal(id) => {
                write!(f, "order is already terminal: {}", id.as_str())
            }
            Self::ArithmeticOverflow => f.write_str("simulator arithmetic overflow"),
        }
    }
}

impl std::error::Error for SimulatorError {}

#[derive(Debug, Clone)]
struct WorkingOrder {
    request: SimOrderRequest,
    accepted_at_ns: u64,
    arrival_sequence: u64,
    remaining_lots: i64,
    resting: bool,
    cancel_effective_at_ns: Option<u64>,
}

/// 单一账户和品种的确定性撮合器，不撮合自有订单之间的交易。
#[derive(Debug)]
pub struct SimulatedVenue {
    config: SimulatorConfig,
    venue: String,
    account: String,
    instrument: String,
    orders: BTreeMap<ClientOrderId, WorkingOrder>,
    archived: BTreeSet<ClientOrderId>,
    /// Price levels are traversed in aggressor order, FIFO within each level.
    /// Monotone submission times and fixed latency make sequence order arrival order.
    active: BTreeMap<PriceTicks, BTreeMap<u64, ClientOrderId>>,
    cancellations: BTreeSet<(u64, ClientOrderId)>,
    reports: Vec<TimedVenueReport>,
    next_sequence: u64,
    next_execution: u64,
    last_market_ns: u64,
    last_committed_report_ns: u64,
}

impl SimulatedVenue {
    /// 创建单品种场所，成交时验证作用域。
    #[must_use]
    pub fn new(config: SimulatorConfig, venue: &str, account: &str, instrument: &str) -> Self {
        Self {
            config,
            venue: venue.into(),
            account: account.into(),
            instrument: instrument.into(),
            orders: BTreeMap::new(),
            archived: BTreeSet::new(),
            active: BTreeMap::new(),
            cancellations: BTreeSet::new(),
            reports: Vec::new(),
            next_sequence: 0,
            next_execution: 0,
            last_market_ns: 0,
            last_committed_report_ns: 0,
        }
    }

    fn monotonic_floor_ns(&self) -> u64 {
        self.last_market_ns.max(self.last_committed_report_ns)
    }

    /// 登记限价单并调度新单确认。
    ///
    /// # Errors
    /// 订单号重复、排队量为负、时间倒退或调度溢出。
    pub fn submit(&mut self, request: SimOrderRequest, now_ns: u64) -> Result<(), SimulatorError> {
        let floor_ns = self.monotonic_floor_ns();
        if now_ns < floor_ns {
            return Err(SimulatorError::InvalidMarketTime {
                previous_ns: floor_ns,
                received_ns: now_ns,
            });
        }
        if request.queue_ahead_lots < 0 {
            return Err(SimulatorError::InvalidQueueAhead(request.queue_ahead_lots));
        }
        if self.orders.contains_key(&request.client_order_id)
            || self.archived.contains(&request.client_order_id)
        {
            return Err(SimulatorError::DuplicateClientOrderId(
                request.client_order_id,
            ));
        }
        let accepted_at_ns = now_ns
            .checked_add(self.config.send_latency_ns)
            .ok_or(SimulatorError::ArithmeticOverflow)?;
        let ack_at_ns = accepted_at_ns
            .checked_add(self.config.new_ack_latency_ns)
            .ok_or(SimulatorError::ArithmeticOverflow)?;
        let sequence = self.reserve_report_sequence()?;
        let client_order_id = request.client_order_id.clone();
        self.active
            .entry(request.price)
            .or_default()
            .insert(sequence, client_order_id.clone());
        self.orders.insert(
            client_order_id.clone(),
            WorkingOrder {
                remaining_lots: request.qty.get(),
                request,
                accepted_at_ns,
                arrival_sequence: sequence,
                resting: false,
                cancel_effective_at_ns: None,
            },
        );
        self.push_report(sequence, ack_at_ns, client_order_id, VenueReport::NewAck);
        self.last_market_ns = self.last_market_ns.max(now_ns);
        Ok(())
    }

    /// 调度撤单生效和确认时间。
    ///
    /// # Errors
    /// 订单不存在或已终结、时间倒退或调度溢出。
    pub fn cancel(
        &mut self,
        client_order_id: &ClientOrderId,
        now_ns: u64,
    ) -> Result<(), SimulatorError> {
        let floor_ns = self.monotonic_floor_ns();
        if now_ns < floor_ns {
            return Err(SimulatorError::InvalidMarketTime {
                previous_ns: floor_ns,
                received_ns: now_ns,
            });
        }
        let accepted_at_ns = {
            let order = self
                .orders
                .get(client_order_id)
                .ok_or_else(|| SimulatorError::UnknownOrder(client_order_id.clone()))?;
            if order.remaining_lots == 0
                || order
                    .cancel_effective_at_ns
                    .is_some_and(|effective| effective <= now_ns)
            {
                return Err(SimulatorError::OrderAlreadyTerminal(
                    client_order_id.clone(),
                ));
            }
            if order.cancel_effective_at_ns.is_some() {
                return Ok(());
            }
            order.accepted_at_ns
        };
        let effective_at_ns = now_ns
            .max(accepted_at_ns)
            .checked_add(self.config.cancel_latency_ns)
            .ok_or(SimulatorError::ArithmeticOverflow)?;
        let report_at_ns = effective_at_ns
            .checked_add(self.config.cancel_ack_latency_ns)
            .ok_or(SimulatorError::ArithmeticOverflow)?;
        let sequence = self.reserve_report_sequence()?;
        self.orders
            .get_mut(client_order_id)
            .expect("order was validated above")
            .cancel_effective_at_ns = Some(effective_at_ns);
        self.cancellations
            .insert((effective_at_ns, client_order_id.clone()));
        self.push_report(
            sequence,
            report_at_ns,
            client_order_id.clone(),
            VenueReport::CancelAck,
        );
        self.last_market_ns = self.last_market_ns.max(now_ns);
        Ok(())
    }

    fn deactivate(&mut self, id: &ClientOrderId) {
        let order = &self.orders[id];
        let price = order.request.price;
        if let Some(level) = self.active.get_mut(&price) {
            level.remove(&order.arrival_sequence);
            if level.is_empty() {
                self.active.remove(&price);
            }
        }
    }

    /// 先推演整帧成交，再一次性提交场所状态与回报。
    ///
    /// # Errors
    /// 时间倒退、报价交叉、成交作用域无效或计算溢出。
    pub fn on_market(&mut self, observation: MarketObservation) -> Result<(), SimulatorError> {
        let floor_ns = self.monotonic_floor_ns();
        if observation.at_ns < floor_ns {
            return Err(SimulatorError::InvalidMarketTime {
                previous_ns: floor_ns,
                received_ns: observation.at_ns,
            });
        }
        if observation.best_bid >= observation.best_ask {
            return Err(SimulatorError::CrossedMarket {
                best_bid: observation.best_bid.get(),
                best_ask: observation.best_ask.get(),
            });
        }
        let mut updates = Vec::new();
        let mut fills = Vec::new();
        let mut newly_resting = Vec::new();
        let mut available_trade_lots = observation.trade.map_or(0, |trade| trade.qty.get());
        let descending = matches!(observation.trade, Some(t) if t.aggressor == Side::Sell);
        let mut levels = self.active.iter();
        while let Some((&price, level)) = if descending {
            levels.next_back()
        } else {
            levels.next()
        } {
            if self.config.fill_model != FillModel::Touch {
                let Some(trade) = observation.trade else {
                    break;
                };
                if available_trade_lots == 0
                    || (descending && price < trade.price)
                    || (!descending && price > trade.price)
                {
                    break;
                }
            }
            let mut external_consumed = 0;
            for client_order_id in level.values() {
                let order = &self.orders[client_order_id];
                if observation.at_ns < order.accepted_at_ns
                    || order
                        .cancel_effective_at_ns
                        .is_some_and(|time| time <= observation.at_ns)
                {
                    continue;
                }
                let preview = preview_fill(
                    self.config.fill_model,
                    order,
                    observation,
                    available_trade_lots,
                    external_consumed,
                );
                available_trade_lots -= preview.consumed_trade_lots;
                external_consumed += preview.external_consumed_lots;
                if preview.queue_ahead_lots != order.request.queue_ahead_lots
                    || preview.fill_lots != 0
                {
                    updates.push((
                        client_order_id.clone(),
                        preview.queue_ahead_lots,
                        order.remaining_lots - preview.fill_lots,
                    ));
                }
                if preview.fill_lots != 0 {
                    let (exec_price, is_taker) = match self.config.fill_model {
                        FillModel::Touch => {
                            if order.resting {
                                // Passive resting limit order touched by subsequent market move: Maker fill at limit price.
                                (order.request.price, false)
                            } else {
                                // Immediately marketable upon first observed quote: Taker fill with price improvement.
                                match order.request.side {
                                    Side::Buy => {
                                        (order.request.price.min(observation.best_ask), true)
                                    }
                                    Side::Sell => {
                                        (order.request.price.max(observation.best_bid), true)
                                    }
                                }
                            }
                        }
                        _ => (order.request.price, false),
                    };
                    fills.push((
                        client_order_id.clone(),
                        order.request.side,
                        exec_price,
                        is_taker,
                        QtyLots::new(preview.fill_lots).expect("fill quantity is positive"),
                    ));
                } else if self.config.fill_model == FillModel::Touch && !order.resting {
                    newly_resting.push(client_order_id.clone());
                }
            }
        }

        let fill_count =
            u64::try_from(fills.len()).map_err(|_| SimulatorError::ArithmeticOverflow)?;
        let next_execution = self
            .next_execution
            .checked_add(fill_count)
            .ok_or(SimulatorError::ArithmeticOverflow)?;
        let next_sequence = self
            .next_sequence
            .checked_add(fill_count)
            .ok_or(SimulatorError::ArithmeticOverflow)?;
        let report_at_ns = if fills.is_empty() {
            None
        } else {
            Some(
                observation
                    .at_ns
                    .checked_add(self.config.fill_report_latency_ns)
                    .ok_or(SimulatorError::ArithmeticOverflow)?,
            )
        };
        let mut reports = Vec::with_capacity(fills.len());
        for (offset, (client_order_id, side, price, is_taker, qty)) in fills.into_iter().enumerate()
        {
            let offset = u64::try_from(offset).map_err(|_| SimulatorError::ArithmeticOverflow)?;
            let execution = self
                .next_execution
                .checked_add(offset)
                .ok_or(SimulatorError::ArithmeticOverflow)?;
            let sequence = self
                .next_sequence
                .checked_add(offset)
                .ok_or(SimulatorError::ArithmeticOverflow)?;
            let execution_id = format!("sim-{execution}");
            let fee_bps = if is_taker {
                self.config.taker_fee_bps
            } else {
                self.config.maker_fee_bps
            };
            let fee_quote = fill_fee(price, qty, fee_bps)?;
            reports.push(TimedVenueReport {
                at_ns: report_at_ns.expect("fills have a report time"),
                client_order_id,
                report: VenueReport::Fill(Fill {
                    key: ExecutionKey::try_new(
                        &self.venue,
                        &self.account,
                        &self.instrument,
                        &execution_id,
                    )
                    .map_err(|_| SimulatorError::InvalidExecutionScope)?,
                    side,
                    price,
                    qty,
                    fee_quote,
                }),
                sequence,
            });
        }

        for (client_order_id, queue_ahead_lots, remaining_lots) in updates {
            let order = self
                .orders
                .get_mut(&client_order_id)
                .expect("order was planned from this map");
            order.request.queue_ahead_lots = queue_ahead_lots;
            order.remaining_lots = remaining_lots;
            if remaining_lots != 0 {
                continue;
            }
            if let Some(time) = order.cancel_effective_at_ns.take() {
                self.cancellations.remove(&(time, client_order_id.clone()));
                self.reports.retain(|r| {
                    !(r.client_order_id == client_order_id
                        && matches!(r.report, VenueReport::CancelAck))
                });
            }
            self.deactivate(&client_order_id);
        }
        for client_order_id in newly_resting {
            if let Some(order) = self.orders.get_mut(&client_order_id) {
                order.resting = true;
            }
        }
        // Prune only after all fallible planning. Even a frame with no eligible price
        // must retire cancellations; a failed frame must leave both indexes intact.
        while self
            .cancellations
            .first()
            .is_some_and(|(at, _)| *at <= observation.at_ns)
        {
            let (_, id) = self.cancellations.pop_first().expect("checked first");
            self.deactivate(&id);
        }
        self.next_execution = next_execution;
        self.next_sequence = next_sequence;
        self.last_market_ns = observation.at_ns;
        self.reports.extend(reports);
        Ok(())
    }

    /// 按时间和序号取走截止时点及以前的回报。
    pub fn drain_reports(&mut self, through_ns: u64) -> Vec<TimedVenueReport> {
        let mut ready = Vec::new();
        let mut pending = Vec::new();
        for report in self.reports.drain(..) {
            if report.at_ns <= through_ns {
                self.last_committed_report_ns = self.last_committed_report_ns.max(report.at_ns);
                ready.push(report);
            } else {
                pending.push(report);
            }
        }
        self.reports = pending;
        ready.sort_by_key(|report| (report.at_ns, report.sequence));
        ready
    }

    /// Drop terminal order details after the caller has archived the delivered reports.
    /// Retain client IDs to prevent reuse. Archived orders can no longer be reconciled.
    pub fn archive_terminal_orders(&mut self) -> usize {
        let floor = self.monotonic_floor_ns();
        let pending: BTreeSet<_> = self.reports.iter().map(|r| &r.client_order_id).collect();
        let terminal: Vec<_> = self
            .orders
            .iter()
            .filter_map(|(id, order)| {
                let closed = order.remaining_lots == 0
                    || order.cancel_effective_at_ns.is_some_and(|t| t <= floor);
                (closed && !pending.contains(id)).then(|| id.clone())
            })
            .collect();
        for id in &terminal {
            self.deactivate(id);
            if let Some(time) = self
                .orders
                .remove(id)
                .and_then(|o| o.cancel_effective_at_ns)
            {
                self.cancellations.remove(&(time, id.clone()));
            }
        }
        let count = terminal.len();
        self.archived.extend(terminal);
        count
    }

    /// 查询当前委托在指定时点的场所状态，不预测未来行情。
    ///
    /// # Errors
    /// 查询时间倒退或订单未知（包括已归档）。
    pub fn reconcile(
        &self,
        client_order_id: &ClientOrderId,
        at_ns: u64,
    ) -> Result<VenueOrderTruth, SimulatorError> {
        let floor_ns = self.monotonic_floor_ns();
        if at_ns < floor_ns {
            return Err(SimulatorError::InvalidMarketTime {
                previous_ns: floor_ns,
                received_ns: at_ns,
            });
        }
        let order = self
            .orders
            .get(client_order_id)
            .ok_or_else(|| SimulatorError::UnknownOrder(client_order_id.clone()))?;
        let filled_lots = order.request.qty.get() - order.remaining_lots;
        let status = if order.remaining_lots == 0 {
            VenueOrderStatus::Filled
        } else if at_ns < order.accepted_at_ns {
            VenueOrderStatus::PendingArrival
        } else if order
            .cancel_effective_at_ns
            .is_some_and(|effective| effective <= at_ns)
        {
            VenueOrderStatus::Cancelled
        } else if order.cancel_effective_at_ns.is_some() {
            VenueOrderStatus::PendingCancel
        } else {
            VenueOrderStatus::Working
        };
        Ok(VenueOrderTruth {
            status,
            filled_lots,
            remaining_lots: order.remaining_lots,
        })
    }

    fn reserve_report_sequence(&mut self) -> Result<u64, SimulatorError> {
        let sequence = self.next_sequence;
        self.next_sequence = self
            .next_sequence
            .checked_add(1)
            .ok_or(SimulatorError::ArithmeticOverflow)?;
        Ok(sequence)
    }

    fn push_report(
        &mut self,
        sequence: u64,
        at_ns: u64,
        client_order_id: ClientOrderId,
        report: VenueReport,
    ) {
        self.reports.push(TimedVenueReport {
            at_ns,
            client_order_id,
            report,
            sequence,
        });
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct FillPreview {
    fill_lots: i64,
    queue_ahead_lots: i64,
    consumed_trade_lots: i64,
    external_consumed_lots: i64,
}

// Split before multiplying so an intermediate bps numerator cannot overflow
// when the rounded fee still fits. All operands are nonnegative.
fn fill_fee(price: PriceTicks, qty: QtyLots, bps: u32) -> Result<i128, SimulatorError> {
    let value = i128::from(price.get()) * i128::from(qty.get());
    let rate = i128::from(bps);
    let tail = (value % 10_000) * rate;
    (value / 10_000)
        .checked_mul(rate)
        .and_then(|whole| whole.checked_add((tail + 9_999) / 10_000))
        .ok_or(SimulatorError::ArithmeticOverflow)
}

fn preview_fill(
    model: FillModel,
    order: &WorkingOrder,
    observation: MarketObservation,
    available_trade_lots: i64,
    external_consumed_lots: i64,
) -> FillPreview {
    let unchanged = |fill_lots| FillPreview {
        fill_lots,
        queue_ahead_lots: order.request.queue_ahead_lots,
        consumed_trade_lots: 0,
        external_consumed_lots: 0,
    };
    match model {
        FillModel::Touch => {
            let touched = match order.request.side {
                Side::Buy => observation.best_ask <= order.request.price,
                Side::Sell => observation.best_bid >= order.request.price,
            };
            unchanged(if touched { order.remaining_lots } else { 0 })
        }
        FillModel::TradeThrough => observation.trade.map_or_else(
            || unchanged(0),
            |trade| {
                let through = match order.request.side {
                    Side::Buy => trade.aggressor == Side::Sell && trade.price < order.request.price,
                    Side::Sell => trade.aggressor == Side::Buy && trade.price > order.request.price,
                };
                let fill_lots = if through {
                    order.remaining_lots.min(available_trade_lots)
                } else {
                    0
                };
                FillPreview {
                    consumed_trade_lots: fill_lots,
                    ..unchanged(fill_lots)
                }
            },
        ),
        FillModel::L2Queue => observation.trade.map_or_else(
            || unchanged(0),
            |trade| {
                let opposing = match order.request.side {
                    Side::Buy => trade.aggressor == Side::Sell,
                    Side::Sell => trade.aggressor == Side::Buy,
                };
                if !opposing {
                    return unchanged(0);
                }
                let through = match order.request.side {
                    Side::Buy => trade.price < order.request.price,
                    Side::Sell => trade.price > order.request.price,
                };
                if through {
                    if available_trade_lots <= 0 {
                        return unchanged(0);
                    }
                    let fill_lots = order.remaining_lots.min(available_trade_lots);
                    return FillPreview {
                        fill_lots,
                        queue_ahead_lots: 0,
                        consumed_trade_lots: fill_lots,
                        external_consumed_lots: 0,
                    };
                }
                if trade.price != order.request.price {
                    return unchanged(0);
                }
                let queue_ahead = order
                    .request
                    .queue_ahead_lots
                    .saturating_sub(external_consumed_lots)
                    .max(0);
                let queue_consumed = queue_ahead.min(available_trade_lots);
                let fill_lots = (available_trade_lots - queue_consumed).min(order.remaining_lots);
                FillPreview {
                    fill_lots,
                    queue_ahead_lots: queue_ahead - queue_consumed,
                    consumed_trade_lots: queue_consumed + fill_lots,
                    external_consumed_lots: queue_consumed,
                }
            },
        ),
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

    fn config(model: FillModel) -> SimulatorConfig {
        SimulatorConfig {
            send_latency_ns: 5,
            new_ack_latency_ns: 20,
            cancel_latency_ns: 10,
            cancel_ack_latency_ns: 5,
            fill_report_latency_ns: 2,
            maker_fee_bps: 2,
            taker_fee_bps: 10,
            fill_model: model,
        }
    }

    fn request(id: &str, side: Side, price_ticks: i64, qty_lots: i64) -> SimOrderRequest {
        SimOrderRequest {
            client_order_id: ClientOrderId::new(id).unwrap(),
            side,
            price: price(price_ticks),
            qty: qty(qty_lots),
            queue_ahead_lots: 0,
        }
    }

    #[test]
    fn terminal_orders_leave_the_active_index_but_remain_reconcilable() {
        let mut venue = SimulatedVenue::new(config(FillModel::Touch), "SIM", "paper", "BTC");
        let filled_id = ClientOrderId::new("order-filled").unwrap();
        venue
            .submit(request("order-filled", Side::Buy, 100, 2), 0)
            .unwrap();
        assert_eq!(venue.active.len(), 1);
        venue
            .on_market(MarketObservation {
                at_ns: 10,
                best_bid: price(99),
                best_ask: price(100),
                trade: None,
            })
            .unwrap();
        assert!(venue.active.is_empty());
        assert_eq!(
            venue.reconcile(&filled_id, 10).unwrap().status,
            VenueOrderStatus::Filled
        );

        let cancelled_id = ClientOrderId::new("order-cancelled").unwrap();
        venue
            .submit(request("order-cancelled", Side::Buy, 100, 2), 20)
            .unwrap();
        venue.cancel(&cancelled_id, 30).unwrap();
        assert_eq!(venue.active.len(), 1);
        venue
            .on_market(MarketObservation {
                at_ns: 40,
                best_bid: price(99),
                best_ask: price(101),
                trade: None,
            })
            .unwrap();
        assert!(venue.active.is_empty());
        assert_eq!(
            venue.reconcile(&cancelled_id, 40).unwrap().status,
            VenueOrderStatus::Cancelled
        );
    }

    #[test]
    fn unmatched_frames_retire_only_due_cancels_and_preserve_fifo() {
        let mut venue = SimulatedVenue::new(config(FillModel::L2Queue), "SIM", "paper", "BTC");
        for id in ["x", "z", "a"] {
            venue.submit(request(id, Side::Buy, 100, 1), 0).unwrap();
        }
        venue.cancel(&ClientOrderId::new("x").unwrap(), 5).unwrap();
        let mut tick = MarketObservation {
            at_ns: 15,
            best_bid: price(99),
            best_ask: price(101),
            trade: None,
        };
        venue.on_market(tick).unwrap();
        assert!(venue.cancellations.is_empty());
        assert_eq!(venue.active[&price(100)].len(), 2);
        tick.trade = Some(MarketTrade {
            aggressor: Side::Sell,
            price: price(100),
            qty: qty(1),
        });
        venue.on_market(tick).unwrap();
        assert_eq!(
            venue.active[&price(100)].values().next().unwrap().as_str(),
            "a"
        );
        venue.on_market(tick).unwrap();
        assert!(venue.active.is_empty());
    }

    #[test]
    fn reconcile_respects_cancel_commit_floor() {
        let mut venue = SimulatedVenue::new(config(FillModel::L2Queue), "SIM", "paper", "BTC");
        let id = ClientOrderId::new("order-1").unwrap();
        venue
            .submit(request("order-1", Side::Buy, 100, 2), 0)
            .unwrap();
        venue.cancel(&id, 100).unwrap();
        let reports = venue.drain_reports(10_000);
        assert!(
            reports
                .iter()
                .any(|report| matches!(report.report, VenueReport::CancelAck))
        );
        assert!(matches!(
            venue.reconcile(&id, 101),
            Err(SimulatorError::InvalidMarketTime { .. })
        ));
        assert!(venue.reconcile(&id, 10_000).is_ok());
    }

    #[test]
    fn fill_report_can_arrive_before_new_ack() {
        let mut venue = SimulatedVenue::new(config(FillModel::L2Queue), "SIM", "paper", "BTC");
        venue
            .submit(request("order-1", Side::Buy, 100, 2), 1_000)
            .unwrap();
        venue
            .on_market(MarketObservation {
                at_ns: 1_006,
                best_bid: price(100),
                best_ask: price(101),
                trade: Some(MarketTrade {
                    aggressor: Side::Sell,
                    price: price(100),
                    qty: qty(2),
                }),
            })
            .unwrap();

        let reports = venue.drain_reports(2_000);
        assert!(matches!(reports[0].report, VenueReport::Fill(_)));
        assert_eq!(reports[0].at_ns, 1_008);
        assert_eq!(reports[1].report, VenueReport::NewAck);
        assert_eq!(reports[1].at_ns, 1_025);
    }

    #[test]
    fn queue_model_consumes_ahead_before_filling() {
        let mut venue = SimulatedVenue::new(config(FillModel::L2Queue), "SIM", "paper", "BTC");
        let mut order = request("order-1", Side::Buy, 100, 3);
        order.queue_ahead_lots = 4;
        venue.submit(order, 0).unwrap();

        venue
            .on_market(MarketObservation {
                at_ns: 5,
                best_bid: price(100),
                best_ask: price(101),
                trade: Some(MarketTrade {
                    aggressor: Side::Sell,
                    price: price(100),
                    qty: qty(3),
                }),
            })
            .unwrap();
        venue
            .on_market(MarketObservation {
                at_ns: 6,
                best_bid: price(100),
                best_ask: price(101),
                trade: Some(MarketTrade {
                    aggressor: Side::Sell,
                    price: price(100),
                    qty: qty(3),
                }),
            })
            .unwrap();

        let reports = venue.drain_reports(10);
        let VenueReport::Fill(fill) = &reports[0].report else {
            panic!("expected a fill report");
        };
        assert_eq!(fill.qty, qty(2));
        assert_eq!(
            venue
                .reconcile(&ClientOrderId::new("order-1").unwrap(), 10)
                .unwrap(),
            VenueOrderTruth {
                status: VenueOrderStatus::Working,
                filled_lots: 2,
                remaining_lots: 1,
            }
        );
    }

    #[test]
    fn trade_models_share_volume_in_price_time_order() {
        for model in [FillModel::L2Queue, FillModel::TradeThrough] {
            for side in [Side::Buy, Side::Sell] {
                let mut venue = SimulatedVenue::new(config(model), "SIM", "paper", "BTC");
                let (better, worse, trade_price, aggressor) = match side {
                    Side::Buy => (101, 100, 99, Side::Sell),
                    Side::Sell => (100, 101, 102, Side::Buy),
                };
                venue.submit(request("a-worse", side, worse, 2), 0).unwrap();
                venue
                    .submit(request("z-first", side, better, 2), 1)
                    .unwrap();
                venue
                    .submit(request("b-second", side, better, 2), 1)
                    .unwrap();
                venue
                    .on_market(MarketObservation {
                        at_ns: 10,
                        best_bid: price(100),
                        best_ask: price(101),
                        trade: Some(MarketTrade {
                            aggressor,
                            price: price(trade_price),
                            qty: qty(3),
                        }),
                    })
                    .unwrap();
                let fills: Vec<_> = venue
                    .drain_reports(100)
                    .into_iter()
                    .filter_map(|report| match report.report {
                        VenueReport::Fill(fill) => {
                            Some((report.client_order_id.as_str().to_owned(), fill.qty.get()))
                        }
                        _ => None,
                    })
                    .collect();
                assert_eq!(fills, vec![("z-first".into(), 2), ("b-second".into(), 1)]);
            }
        }
    }

    #[test]
    fn same_price_orders_share_external_queue_consumption() {
        let mut venue = SimulatedVenue::new(config(FillModel::L2Queue), "SIM", "paper", "BTC");
        for id in ["z-first", "a-second"] {
            let mut order = request(id, Side::Buy, 100, 2);
            order.queue_ahead_lots = 1;
            venue.submit(order, 0).unwrap();
        }
        venue
            .on_market(MarketObservation {
                at_ns: 10,
                best_bid: price(100),
                best_ask: price(101),
                trade: Some(MarketTrade {
                    aggressor: Side::Sell,
                    price: price(100),
                    qty: qty(4),
                }),
            })
            .unwrap();
        assert_eq!(
            venue
                .reconcile(&ClientOrderId::new("z-first").unwrap(), 10)
                .unwrap()
                .filled_lots,
            2
        );
        assert_eq!(
            venue
                .reconcile(&ClientOrderId::new("a-second").unwrap(), 10)
                .unwrap()
                .filled_lots,
            1
        );
    }

    #[test]
    fn touch_remains_an_optimistic_quote_based_model() {
        let mut venue = SimulatedVenue::new(config(FillModel::Touch), "SIM", "paper", "BTC");
        for id in ["first", "second"] {
            venue.submit(request(id, Side::Buy, 101, 2), 0).unwrap();
        }
        venue
            .on_market(MarketObservation {
                at_ns: 10,
                best_bid: price(100),
                best_ask: price(101),
                trade: None,
            })
            .unwrap();
        for id in ["first", "second"] {
            assert_eq!(
                venue
                    .reconcile(&ClientOrderId::new(id).unwrap(), 10)
                    .unwrap()
                    .filled_lots,
                2
            );
        }
    }

    #[test]
    fn exhausted_trade_updates_other_orders_external_queue_without_filling() {
        let mut venue = SimulatedVenue::new(config(FillModel::L2Queue), "SIM", "paper", "BTC");
        for id in ["z-first", "a-second"] {
            let mut order = request(id, Side::Buy, 100, 2);
            order.queue_ahead_lots = 4;
            venue.submit(order, 0).unwrap();
        }
        for at_ns in [10, 11] {
            venue
                .on_market(MarketObservation {
                    at_ns,
                    best_bid: price(100),
                    best_ask: price(101),
                    trade: Some(MarketTrade {
                        aggressor: Side::Sell,
                        price: price(100),
                        qty: qty(3),
                    }),
                })
                .unwrap();
        }
        assert_eq!(
            venue
                .reconcile(&ClientOrderId::new("z-first").unwrap(), 11)
                .unwrap()
                .filled_lots,
            2
        );
        let second = venue
            .orders
            .get(&ClientOrderId::new("a-second").unwrap())
            .unwrap();
        assert_eq!(second.remaining_lots, 2);
        assert_eq!(second.request.queue_ahead_lots, 0);
    }

    #[test]
    fn cancel_in_flight_allows_fills_but_effective_cancel_blocks_them() {
        let mut venue = SimulatedVenue::new(config(FillModel::L2Queue), "SIM", "paper", "BTC");
        let id = ClientOrderId::new("order-1").unwrap();
        venue
            .submit(request(id.as_str(), Side::Sell, 101, 2), 0)
            .unwrap();
        venue.cancel(&id, 10).unwrap();

        venue
            .on_market(MarketObservation {
                at_ns: 15,
                best_bid: price(100),
                best_ask: price(101),
                trade: Some(MarketTrade {
                    aggressor: Side::Buy,
                    price: price(101),
                    qty: qty(1),
                }),
            })
            .unwrap();
        venue
            .on_market(MarketObservation {
                at_ns: 20,
                best_bid: price(100),
                best_ask: price(101),
                trade: Some(MarketTrade {
                    aggressor: Side::Buy,
                    price: price(101),
                    qty: qty(1),
                }),
            })
            .unwrap();

        assert_eq!(
            venue.reconcile(&id, 30).unwrap(),
            VenueOrderTruth {
                status: VenueOrderStatus::Cancelled,
                filled_lots: 1,
                remaining_lots: 1,
            }
        );
    }

    #[test]
    fn submit_is_atomic_when_report_sequence_is_exhausted() {
        let mut venue = SimulatedVenue::new(config(FillModel::Touch), "SIM", "paper", "BTC");
        let id = ClientOrderId::new("order-1").unwrap();
        venue.next_sequence = u64::MAX;

        assert_eq!(
            venue.submit(request(id.as_str(), Side::Buy, 100, 1), 0),
            Err(SimulatorError::ArithmeticOverflow)
        );
        assert_eq!(
            venue.reconcile(&id, 0),
            Err(SimulatorError::UnknownOrder(id))
        );
        assert!(venue.reports.is_empty());
        assert_eq!(venue.next_sequence, u64::MAX);
    }

    #[test]
    fn cancel_is_atomic_when_report_sequence_is_exhausted() {
        let mut venue = SimulatedVenue::new(config(FillModel::Touch), "SIM", "paper", "BTC");
        let id = ClientOrderId::new("order-1").unwrap();
        venue
            .submit(request(id.as_str(), Side::Buy, 100, 1), 0)
            .unwrap();
        venue.drain_reports(u64::MAX);
        venue.next_sequence = u64::MAX;

        assert_eq!(
            venue.cancel(&id, 30),
            Err(SimulatorError::ArithmeticOverflow)
        );
        assert_eq!(
            venue.reconcile(&id, 100).unwrap(),
            VenueOrderTruth {
                status: VenueOrderStatus::Working,
                filled_lots: 0,
                remaining_lots: 1,
            }
        );
        assert!(venue.reports.is_empty());
        assert_eq!(venue.next_sequence, u64::MAX);
    }

    #[test]
    fn market_fill_is_atomic_when_identifiers_are_exhausted() {
        let mut venue = SimulatedVenue::new(config(FillModel::L2Queue), "SIM", "paper", "BTC");
        let id = ClientOrderId::new("order-1").unwrap();
        let mut order = request(id.as_str(), Side::Buy, 100, 2);
        order.queue_ahead_lots = 1;
        venue.submit(order, 0).unwrap();
        venue.drain_reports(u64::MAX);
        let observation = MarketObservation {
            at_ns: 30,
            best_bid: price(100),
            best_ask: price(101),
            trade: Some(MarketTrade {
                aggressor: Side::Sell,
                price: price(100),
                qty: qty(2),
            }),
        };

        venue.next_sequence = u64::MAX;
        assert_eq!(
            venue.on_market(observation),
            Err(SimulatorError::ArithmeticOverflow)
        );
        venue.next_sequence = 1;
        venue.next_execution = u64::MAX;
        assert_eq!(
            venue.on_market(observation),
            Err(SimulatorError::ArithmeticOverflow)
        );

        let order = venue.orders.get(&id).unwrap();
        assert_eq!(order.request.queue_ahead_lots, 1);
        assert_eq!(order.remaining_lots, 2);
        assert_eq!(venue.last_market_ns, 0);
        assert!(venue.reports.is_empty());
    }

    #[test]
    fn full_fill_before_cancel_effective_suppresses_cancel_ack() {
        let mut venue = SimulatedVenue::new(config(FillModel::L2Queue), "SIM", "paper", "BTC");
        let id = ClientOrderId::new("order-1").unwrap();
        venue
            .submit(request(id.as_str(), Side::Sell, 101, 2), 0)
            .unwrap();
        venue.cancel(&id, 10).unwrap();
        venue
            .on_market(MarketObservation {
                at_ns: 15,
                best_bid: price(100),
                best_ask: price(101),
                trade: Some(MarketTrade {
                    aggressor: Side::Buy,
                    price: price(101),
                    qty: qty(2),
                }),
            })
            .unwrap();

        let reports = venue.drain_reports(100);
        assert!(
            reports
                .iter()
                .all(|r| !matches!(r.report, VenueReport::CancelAck)),
            "fully filled order must not emit a bogus CancelAck"
        );
        assert_eq!(
            venue.reconcile(&id, 100).unwrap().status,
            VenueOrderStatus::Filled
        );
    }

    #[test]
    fn submit_and_cancel_reject_timestamps_before_last_market_time() {
        let mut venue = SimulatedVenue::new(config(FillModel::L2Queue), "SIM", "paper", "BTC");
        let existing = ClientOrderId::new("order-1").unwrap();
        venue
            .submit(request(existing.as_str(), Side::Buy, 100, 2), 10)
            .unwrap();
        venue
            .on_market(MarketObservation {
                at_ns: 100,
                best_bid: price(100),
                best_ask: price(101),
                trade: None,
            })
            .unwrap();

        assert_eq!(
            venue.submit(request("order-past", Side::Buy, 100, 1), 99),
            Err(SimulatorError::InvalidMarketTime {
                previous_ns: 100,
                received_ns: 99,
            })
        );
        assert_eq!(
            venue.cancel(&existing, 99),
            Err(SimulatorError::InvalidMarketTime {
                previous_ns: 100,
                received_ns: 99,
            })
        );
    }

    #[test]
    fn fees_round_up_per_fill_without_overflowing_the_intermediate_product() {
        assert_eq!(fill_fee(price(1), qty(1), 0), Ok(0));
        assert_eq!(fill_fee(price(1), qty(1), 1), Ok(1));
        assert_eq!(fill_fee(price(5000), qty(1), 2), Ok(1));
        assert_eq!(fill_fee(price(5001), qty(1), 2), Ok(2));
        let max = i64::MAX;
        assert_eq!(
            fill_fee(price(max), qty(max), 10_000),
            Ok(i128::from(max).pow(2))
        );
        assert_eq!(
            fill_fee(price(max), qty(max), u32::MAX),
            Err(SimulatorError::ArithmeticOverflow)
        );
    }

    #[test]
    fn crossing_touch_order_receives_price_improvement_and_taker_fee() {
        let mut venue = SimulatedVenue::new(config(FillModel::Touch), "SIM", "paper", "BTC");
        venue
            .submit(request("cross-buy", Side::Buy, 10_500, 2), 10)
            .unwrap();
        // Submit advances monotonic clock so older submissions are rejected.
        assert!(matches!(
            venue.submit(request("back-in-time", Side::Buy, 10_000, 1), 9),
            Err(SimulatorError::InvalidMarketTime { .. })
        ));
        venue
            .on_market(MarketObservation {
                at_ns: 20,
                best_bid: price(9_900),
                best_ask: price(10_000),
                trade: None,
            })
            .unwrap();
        let reports = venue.drain_reports(100);
        let fill = reports
            .into_iter()
            .find_map(|r| match r.report {
                VenueReport::Fill(f) => Some(f),
                _ => None,
            })
            .expect("crossing buy must fill");
        assert_eq!(fill.price, price(10_000));
        assert_eq!(fill.fee_quote, 20);
    }

    #[test]
    fn passive_resting_touch_order_fills_at_limit_price_with_maker_fee() {
        let cfg = config(FillModel::Touch);
        let mut venue = SimulatedVenue::new(cfg, "SIM", "paper", "BTC");
        venue
            .submit(request("passive-buy", Side::Buy, 10_000, 1), 10)
            .unwrap();
        // First observation does not cross -> order rests passively on the book.
        venue
            .on_market(MarketObservation {
                at_ns: 20,
                best_bid: price(10_000),
                best_ask: price(10_100),
                trade: None,
            })
            .unwrap();
        // Subsequent observation touches/moves through limit price -> Maker fill at limit price with 2 bps fee.
        venue
            .on_market(MarketObservation {
                at_ns: 30,
                best_bid: price(9_800),
                best_ask: price(9_900),
                trade: None,
            })
            .unwrap();
        let fill = venue
            .drain_reports(100)
            .into_iter()
            .find_map(|r| match r.report {
                VenueReport::Fill(f) => Some(f),
                _ => None,
            })
            .expect("resting buy must fill when market touches");
        assert_eq!(fill.price, price(10_000));
        assert_eq!(fill.fee_quote, 2);
    }

    #[test]
    fn drain_reports_prevents_time_travel_after_cancel_ack_delivery() {
        let mut venue = SimulatedVenue::new(config(FillModel::L2Queue), "SIM", "paper", "BTC");
        let id = ClientOrderId::new("order-tt").unwrap();
        venue
            .submit(request(id.as_str(), Side::Sell, 101, 2), 0)
            .unwrap();
        venue.cancel(&id, 10).unwrap();
        let drained = venue.drain_reports(100);
        assert!(
            drained
                .iter()
                .any(|r| matches!(r.report, VenueReport::CancelAck))
        );
        // After delivering CancelAck at t=25, a market tick at t=15 must be rejected as time travel.
        assert!(matches!(
            venue.on_market(MarketObservation {
                at_ns: 15,
                best_bid: price(100),
                best_ask: price(101),
                trade: Some(MarketTrade {
                    aggressor: Side::Buy,
                    price: price(101),
                    qty: qty(2),
                }),
            }),
            Err(SimulatorError::InvalidMarketTime { .. })
        ));
    }

    #[test]
    fn l2_queue_exhausted_trade_through_preserves_queue_ahead() {
        let mut venue = SimulatedVenue::new(config(FillModel::L2Queue), "SIM", "paper", "BTC");
        // Better buy order absorbs the entire 2-lot sell trade; worse buy order below it
        // should NOT have its queue_ahead_lots zeroed out when zero trade volume reaches it.
        venue
            .submit(request("better", Side::Buy, 102, 2), 0)
            .unwrap();
        let mut lower = request("lower", Side::Buy, 101, 2);
        lower.queue_ahead_lots = 5;
        venue.submit(lower, 1).unwrap();

        venue
            .on_market(MarketObservation {
                at_ns: 10,
                best_bid: price(100),
                best_ask: price(103),
                trade: Some(MarketTrade {
                    aggressor: Side::Sell,
                    price: price(100),
                    qty: qty(2),
                }),
            })
            .unwrap();
        // Next trade at 101 of 3 lots must still sit behind the preserved 5-lot queue (0 fill).
        venue
            .on_market(MarketObservation {
                at_ns: 11,
                best_bid: price(100),
                best_ask: price(102),
                trade: Some(MarketTrade {
                    aggressor: Side::Sell,
                    price: price(101),
                    qty: qty(3),
                }),
            })
            .unwrap();
        assert_eq!(
            venue
                .reconcile(&ClientOrderId::new("lower").unwrap(), 11)
                .unwrap()
                .filled_lots,
            0
        );
    }

    #[test]
    fn drain_reports_advances_floor_for_new_ack_as_well() {
        let mut venue = SimulatedVenue::new(config(FillModel::L2Queue), "SIM", "paper", "BTC");
        venue
            .submit(request("order-ack-floor", Side::Buy, 100, 2), 0)
            .unwrap();
        let drained = venue.drain_reports(100);
        assert_eq!(drained.len(), 1);
        assert_eq!(drained[0].report, VenueReport::NewAck);
        assert_eq!(drained[0].at_ns, 25);
        // Market tick at t=15 (earlier than delivered NewAck at t=25) must be rejected.
        assert!(matches!(
            venue.on_market(MarketObservation {
                at_ns: 15,
                best_bid: price(100),
                best_ask: price(101),
                trade: None,
            }),
            Err(SimulatorError::InvalidMarketTime { .. })
        ));
    }
}
