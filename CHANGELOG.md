# 变更记录

## 未发布 · 2027-01-02

- 修正跳空成交、资金费率、Binance 增量、取消超时和多重检验示例。区分急停和市场熔断，新增 `market-circuit-breaker`、`held-out`，原术语 ID 不变。
- Rust API 变更：`SimulatorConfig` 必填 `taker_fee_bps`，替代 `with_taker_fee_bps`；逐笔手续费向上取整。TWAP 切片过多返回 `None`。成交键使用 `ExecutionKey::try_new` 与只读访问器；`trend` 改用 `TrendError`。账本除零与溢出分开报告。
- 术语共用弹层，进度页只用 ID 白名单。Node 统一为 24。备份和夹具不升版，已有记录无需迁移。

## 2027-01-01 审计修订 · PR #1

- [合并记录](https://github.com/wsafight/rust-quant-trading-book/pull/1) `9c171da`：风控双向敞口、订单与账本联合提交、日频复算、浏览器检查。详见[历史审计](docs/audit-2027-01-01.md)。
- [离线样本](code/fixtures/README.md)：Binance Spot 快照与增量、`trend.csv`、`ledger.json` 各为 v1。
- 学习备份 `quantlab-progress` v1：包含进度和阅读位置，不含主题、笔记及揭晓计数。详见[备份边界](docs/architecture.md#学习记录与备份)。
