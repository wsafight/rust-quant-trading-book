# QuantLab · Rust 量化引擎配套工程

这里是《Rust 量化代码实战书》（QuantLab 双书平台伴生工程）的离线可运行教学引擎。它聚焦核心状态机、零浮点账本、确定性撮合与风控边界验证，默认不连接真实交易所、不读取任何账户凭据。

## 快速命令

以下命令均在**仓库根目录**执行。首次运行需下载工具链和依赖。核对 `rustc --version`；固定工具链为 1.101.0，最低支持 1.85.0。

```bash
# 运行全部单元、边界、异步与离线闭环测试
cargo test --locked --manifest-path code/Cargo.toml --all-features

# 运行端到端离线交易演练 Demo
cargo run --locked --manifest-path code/Cargo.toml --bin demo

# 运行 Criterion 性能基准测试（trend 为真实引擎基准，parse_level 测量 `venue_fixture::parse_decimal`）
cargo bench --locked --manifest-path code/Cargo.toml --bench trend
cargo bench --locked --manifest-path code/Cargo.toml --bench parse_level
cargo bench --locked --manifest-path code/Cargo.toml --bench active_orders
```

## 数据流与失败边界

```text
快照 / 增量 → 协议解码 → 订单簿 → 风控快照 + 下单意图 → 模拟场所
                                                        ↓
回放队列 → TimedVenueReport::apply_to → OMS 预校验 → 账本成功 → 提交 OMS

独立日频路径：day,close → 延迟信号 → 现金、持仓、费用 → JSONL + 运行清单
```

- `apply_to` 拒绝错单、超量、两边去重记录不同步及同键冲突。返回错误时两边均不变；调用者保留原始回报并暂停交易，不把错误当作未成交。它不提供磁盘事务或掉电恢复。
- `Ledger` 是现金与持仓子账，不是完整的复式分录系统。成本分子、分母和中间运算必须装入有符号 `i128`（正上限 `2^127 − 1`）。即使每次只加一手再平一手，成本尾数也可能缩小为 `1/2^n`，并无固定安全笔数；压力测试见 `fractional_cost_growth_fails_atomically`。超限返回 `ArithmeticOverflow`，本笔不提交；暂停交易并用更高精度账本重放核对，不得跳过成交。
- 每个 `Ledger` 从首笔成功成交绑定场所、账户和品种，路由器另须固定报价币种和 tick/lot 单位。父单补记迟到成交后要处理 `ParentRisk::ExcessOutstanding`：保留已成事实，冻结补单，处理仍在途的子单并对账。
- 风控先检查已有双侧敞口，超限时仅考虑同向挂单全部成交也不会反手的严格减仓。教学实验另演示急停减仓通道；Rust 引擎急停时拒绝所有新单。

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

| 项目 | 共享输入或对照范围 | 不等同的部分 |
| --- | --- | --- |
| 账本 | [六条回报](fixtures/ledger.json) 与逐行权益，`audit_matches_the_six_receipts` | `ledger_round_trip` 是另一组示例 |
| 双均线 | [24 日 v1](fixtures/trend.csv)，`pnpm run check:study`；`compare_with_cash_and_delayed_entry` 测额外延迟 | 两条 60 日压力路径仅网页提供 |
| ETF | `etf_grid_minimizes_volatility_under_cap` 对照 5 个百分点步长、60% 上限的默认配置 | Rust 用比例，网页用百分数；费用和压力情景另测 |
| 故障恢复 | `demo` 同样涉及断档、超时和核账 | 并非网页逐步时间线 |
| 多因子 | 仅浏览器实验 | 无 Rust 等价实现 |

可加 `测试名 -- --exact` 单独运行某个项目测试。

## 边界说明

- 章节保留自包含教学示例，不导入引擎源码；简化的范围在章节正文说明。引擎的 `TradeThrough` / `L2Queue` 按价格、到达时间和接收序号共享逐笔成交量，`Touch` 刻意保留不受逐笔成交量约束的乐观假设。
- `SimulatorConfig` 必须显式设置挂单和吃单费率（bps）。模拟器每笔成交费用向上取整到一个 `tick × lot` 报价单位，零费率不收费。日频 `trend` 则以万分之一元为单位精确计费，不经过模拟器。TWAP 的切片数不得超过总手数，VWAP 空时间片不发单。
- 模拟器只按外部报价和逐笔撮合，自有买卖单不会互相成交，不模拟交易所自成交防护。调用方确认回报已持久化并完成核对后可调用 `archive_terminal_orders`，释放已无待发回报的终态订单明细；仍保留客户订单号防重，不再支持查询已归档明细。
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
# POSIX shell：使用新目录，不覆盖已有研究记录
run=$(mktemp -d)
input=code/fixtures/trend.csv
cargo run --locked --manifest-path code/Cargo.toml --example trend_report -- \
  --file "$input" --baseline --manifest "$run/run.json" > "$run/marks.jsonl"
cargo run --locked --manifest-path code/Cargo.toml --example trend_report -- \
  --file "$input" --baseline --verify < "$run/marks.jsonl"
# 反例：预期报 incomplete replay log 且退出码非零
head -n 23 "$run/marks.jsonl" | cargo run --locked --manifest-path code/Cargo.toml --example trend_report -- --verify
```

`--file` 可读取自有的变长数据。生成和验证必须指向同一输入；两次都读同一个截短文件只能证明日志与它一致。`--baseline` 另要求 24 行价格与编译时内置的 v1 完全相同。`--verify` 按字段、逐行且等长检查，拒绝未知字段，不要求键顺序或空白完全相同。复用向量的回放 API 失败时清空输出，不返回前缀。

`--manifest` 只新建清单，已存在则报错。清单含数据标识、来源、行数、切分日、金额刻度、参数和运行时检出提交号（无 Git 时为 `null`）。它不证明二进制来自该提交或工作区干净。请用干净检出重新编译，归档原始 CSV、清单和日志，检查退出状态再交付。自定义数据未登记切分日，须另行记录。

标准输出只写 JSONL；摘要发往标准错误。`day` 从 1 开始，`close` 以元计，`fee` 和 `equity` 要除以 10,000。基准运行在第 6、10、14、17、21、23 日换仓，费用 0.617 元，期末权益 976.383 元。核对的是固定数据和固定参数下的研究状态，不是持久化实盘系统或自动恢复服务。

其余七个示例可把 `trend_report` 换成 `ledger_round_trip`、`parent_execution`、`simulator_fill_before_ack`、`oms_out_of_order`、`hard_risk`、`venue_fixture` 或 `multiple_testing`。部分示例只做断言，成功时没有标准输出。

## 自有历史数据练习（离线）

1. 只使用有权处理的数据，另存来源、下载日期、标的、交易日历、时区、复权与除息处理、原始日期到 `day` 的映射。先核对缺失交易日、重复记录和停牌，不要靠重新编号掩盖问题。
2. 选取可用正整数报价单位表达的单品种序列；不得把小数价格直接截尾。示例本金固定为 1,000 个相同单位，改用分报价会改变实际本金。若价格超出本金或数据需要多币种、拆股、负价格等支持，先扩展模型再运行。
3. 把上面的 `input` 改为独立文件路径，生成和验证都移除 `--baseline`。事前独立登记预计行数、截止日和保留区间。保留原文件，另建目录做缺行、改价、截尾对照。不要把这样的自定义运行称为 v1 基准或实盘收益。
