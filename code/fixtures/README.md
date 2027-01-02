# 离线教学样本与版本契约

以下文件均为合成数据，不是行情采集记录或收益预测。无需凭据。文件的版本独立于软件版本。

## `binance-spot-btcusdt-snapshot.json` · v1

创建于 2026-09-02。按 Binance Spot 深度快照结构编写，`lastUpdateId = 100`，买卖各两档。示例的价格和数量各保留两位小数，字符串转整数时不得静默截尾。

## `binance-spot-btcusdt-deltas.jsonl` · v1

创建于 2026-09-02。每行一条 `depthUpdate`，序号 101–103；价格、数量刻度均为 2。与上面的快照配套使用，档位数量为绝对值，零表示删除。参见[协议结构](https://developers.binance.com/docs/binance-spot-api-docs/web-socket-streams#diff-depth-stream)，样本不证明交易所当前规则。

## `trend.csv` · v1

手写的 24 个合成交易日，表头严格为 `day,close`，首尾行 `1,100` 和 `24,99`。无引号、空格、正负号或前导零，只允许 ASCII 十进制数字。`day` 从 1 连续编号，不是日历日期。`close` 为正整数报价，无拆分、分红或缺失日。第 t 日收盘最早影响 t+1 日收盘成交。

浏览器和 Rust 共用文件。第 1–12 日为开发段，第 13–24 日为保留验证段。解析器支持变长输入，`trend_report --baseline` 另核对完整 v1 序列。换样本须另起版本，同步行数、切分点、首尾价格、回放断言、报告示例与揭晓键。运行 `pnpm check:study`、两端测试及浏览器回归。

## `ledger.json` · v1

同一模拟场所、账户和品种下的六条回报。`id` 仅在该作用域中唯一，`lots` 正买负卖，`price` 和非负的 `fee` 以整报价单位计。初始现金 100000、空仓，`equityAt100` 为标记价 100 时的预期权益。A 原样重传；第二条 B 改价，必须隔离。两者都不改变余额。网页项目与 [Rust 集成测试](../tests/project_workbook.rs) 共用该文件。
