# QuantLab · Rust 量化引擎配套工程

这里是《Rust 量化代码实战书》（QuantLab 双书平台伴生工程）的离线可运行教学引擎。它聚焦核心状态机、零浮点账本、确定性撮合与风控边界验证，默认不连接真实交易所、不读取任何账户凭据。

## 快速命令

```bash
# 运行全部单元、边界、异步与离线闭环测试
cargo test --locked --manifest-path code/Cargo.toml --all-features

# 运行端到端离线交易演练 Demo
cargo run --locked --manifest-path code/Cargo.toml --bin demo

# 运行 Criterion 性能基准测试（trend 为真实引擎基准，parse_level 为最小解析对照）
cargo bench --locked --manifest-path code/Cargo.toml --bench trend
cargo bench --locked --manifest-path code/Cargo.toml --bench parse_level
```

## 模块与 Rust 实战书章节对应关系

| 模块 | 对应章节 | 工程重点 |
| --- | --- | --- |
| `domain` | R01 | 强类型新类型（`PriceTicks`/`QtyLots`/`ClientOrderId`）、零浮点刻度与稳定 `ExecutionKey` |
| `order_book` | R02 | L2 深度不变量、增量序列号连续性检查、交叉盘口与自动作废 |
| `ledger` | R03 | `ExecutionKey` 幂等去重、有理数均价成本、反手开平与权益恒等式 |
| `execution` | R04 | 父单拆单、在途撤单容量守恒与 overfill 防护 |
| `simulator` | R05 | 发送/撤单/回报延迟、`Touch`/`TradeThrough`/`L2Queue` 撮合与乱序回报 |
| `oms` | R06 | 纯函数状态机 reducer、乱序成交吸收与 `Uncertain` 风险锁 |
| `risk` | R07 | 独立硬风控、最坏敞口（`worst_long`/`worst_short`）与 Kill Switch |
| `venue_fixture` | R08 | 交易所 JSON 解码、零浮点小数标准化与离线固定样本回归 |
| `replay` | R09 | 单调虚拟时钟、`(at_ns, priority, local_sequence)` 全序回放与重复键拒绝 |
| `tests/tokio_examples.rs` | R10 | Tokio 有界背压队列、超时边界与所有权任务汇总 |
| `research` | R11 | 多重检验输入校验与 Benjamini-Hochberg FDR 控制 |
| `ofi`, `pairs` | R12 | 微观结构 OFI 订单流不平衡、配对 Z-Score 与单腿超时强平状态机 |
| `portfolio`, `options` | R13 | Const Generics 逆波动率风险平价、相关性崩塌与 Black-Scholes 希腊字母 |
| `bin/demo.rs`, `tests/` | R14 | 端到端离线闭环与极端故障边界回归 |

## 对照实践项目中心

在仓库根目录运行 `cargo test --locked --manifest-path code/Cargo.toml --test project_workbook`。[三个集成测试](tests/project_workbook.rs)只调用公开 API：

- `audit_matches_the_six_receipts`：按浏览器项目顺序逐行核对权益、重传与冲突；和 `ledger_round_trip` 的三笔独立例子不是同一份输入。
- `compare_with_cash_and_delayed_entry`：零风险敞口对照和额外一天延迟，首笔从第 6 日变为第 7 日。默认路径的所有字段另由 `pnpm run check:study` 逐日对照。
- `etf_grid_minimizes_volatility_under_cap`：以比例值而非百分数传入波动率，网格步长 5 个百分点，单项上限 60%，复算默认股债金权重。再平衡和冲击金额由网页回归测试核对。

加 `测试名 -- --exact` 可单独运行其中一项。故障恢复网页是教学流程，Rust 的 `demo` 演练相关边界，不是同一条时间线。多因子三期模拟在浏览器中实现。

## 边界说明

- 章节保留自包含教学示例，不导入引擎源码；简化的范围在章节正文说明。引擎的 `TradeThrough` / `L2Queue` 按价格、到达时间和接收序号共享逐笔成交量，`Touch` 刻意保留不受逐笔成交量约束的乐观假设。
- `queue_ahead_lots` 表示同价位外部排队量，不包含本模拟器的其他订单；同价订单共享外部队列消耗，自有订单按到达顺序分配剩余量。这是固定排队量模型，不推断撤单或隐藏流动性。
- 行情旧包幂等忽略；**快照后的首帧增量**允许区间重叠（只要覆盖 `last_sequence + 1` 即可衔接），本项目对**稳态增量**额外要求（不等同于 Binance Spot 官方缺口条件 `U > L + 1`）：必须严格从 `last_sequence + 1` 连续开始；真正的缺口、无效区间与交叉盘口必须作废盘口并重新加载快照。
- OMS 核对成交键与数量，账本进一步核对价格、方向与费用；冲突回报必须进入错误处理，不能按成功重传吞掉。
- `demo` 将 order book、hard risk、模拟 venue、OMS、ledger 和 replay 串联，依次注入 fill-before-ack、duplicate fill、sequence gap 与 cancel timeout，仅验证离线状态边界，不代表实盘盈利策略。
- 当前 crate 刻意保持最小离线核，不包含实盘连接器、生产级事件日志持久化或生产风控告警平台；任何实盘接入都应另建独立 adapter，并默认从公开数据、只读权限或测试网起步。
- 回放事件的 `local_sequence` 必须来自输入事件日志并在同一 `(at_ns, priority)` 下唯一，不可用读取器插入顺序替代。

## 从 Rust 入门到研究报告

R00 介绍环境、所有权、错误与测试。所有命令均在仓库根目录执行，不是 `code/` 子目录。以下学习路线使用一个独立于微观撮合器的日频模型：

| 章节 | 入口 | 练习 |
| --- | --- | --- |
| R15 | [trend.csv](fixtures/trend.csv)、[prices](src/trend.rs) | 两列无引号正整数，检查缺行、重号和价格 |
| R16–R17 | [Signal / Crossover](src/trend.rs) | 预热、相等时空仓、只传入已结束的窗口 |
| R18–R19 | [replay / performance](src/trend.rs) | 次日收盘成交、万分之一现金单位、峰值回撤 |
| R20、R22 | [trend_report](examples/trend_report.rs) | 输出、重算和核对每一行研究日志 |
| R21 | [trend 基准](benches/trend.rs) | 分开测解析和策略回放，不含网络 I/O |

```bash
cargo test --locked --manifest-path code/Cargo.toml --lib trend
# 以下为 POSIX shell。用新临时文件保存，避免覆盖旧报告。
report=$(mktemp)
cargo run --locked --manifest-path code/Cargo.toml --example trend_report > "$report"
cargo run --locked --manifest-path code/Cargo.toml --example trend_report -- --verify < "$report"
# 也可直接读取外部 CSV 文件并校验（例如仓库自带夹具）：
cargo run --locked --manifest-path code/Cargo.toml --example trend_report -- --file code/fixtures/trend.csv > /dev/null
# 反例：预期报 incomplete replay log 且退出码非零
head -n 23 "$report" | cargo run --locked --manifest-path code/Cargo.toml --example trend_report -- --verify
cargo bench --locked --manifest-path code/Cargo.toml --bench trend
```

标准输出只写 JSONL；摘要发往标准错误。`day` 从 1 开始，`close` 以元计，`fee` 和 `equity` 要除以 10,000。基准运行在第 6、10、14、17、21、23 日换仓，费用 0.617 元，期末权益 976.383 元。核对的是固定数据和固定参数下的研究状态，不是持久化实盘系统或自动恢复服务。

其余七个示例可把 `trend_report` 换成 `ledger_round_trip`、`parent_execution`、`simulator_fill_before_ack`、`oms_out_of_order`、`hard_risk`、`venue_fixture` 或 `multiple_testing`。部分示例只做断言，成功时没有标准输出。
