//! 本书的可运行配套工程。
//!
//! 模块刻意保持小而明确，供读者逐章扩展；默认不包含真实交易所连接。

/// 价格、手数与订单标识的输入约束。
pub mod domain;
/// 父单切片与子单在途额度。
pub mod execution;
/// 单品种均价成本与现金对账。
pub mod ledger;
/// 最优档订单流不平衡。
pub mod ofi;
/// 客户订单状态机和成交去重。
pub mod oms;
/// 欧式期权定价与敏感度。
pub mod options;
/// 快照、增量与逐档扫单估算。
pub mod order_book;
/// 配对交易信号和单腿风险。
pub mod pairs;
/// 逆波动率配置及等相关压力测试。
pub mod portfolio;
/// 纳秒虚拟时钟和事件全序调度。
pub mod replay;
/// 多重检验与假发现率控制。
pub mod research;
/// 下单前硬风控。
pub mod risk;
/// 使用外部行情驱动的离线撮合场所。
pub mod simulator;
pub mod trend;
/// 深度样本解码和十进制单位转换。
pub mod venue_fixture;
