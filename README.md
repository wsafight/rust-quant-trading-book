# QuantLab · 量化交易交互指南与 Rust 代码实战

[在线阅读](https://wsafight.github.io/rust-quant-trading-book/) · [Rust 实战书](https://wsafight.github.io/rust-quant-trading-book/rust/) · [阶段测验和错题回顾](https://wsafight.github.io/rust-quant-trading-book/review/) · [配套工程](code/README.md)

用浏览器观察订单如何成交、算清交易成本，最后把一份策略研究完整复算出来。交易主书不要求写代码；Rust 实战书可以独立阅读和本地运行。全站 **55 篇交易课、55 个交互实验、23 章 Rust、120 个术语、156 道测验**（章内与阶段题各 78 道）。

实验采用合成数据和简化假设，不代表历史业绩或投资建议。配套程序默认离线运行，不需要交易账户或密钥。市场规则和税费请按产品、账户和生效日期重新核对，章节末尾附参考资料。

## 从哪里开始

| 目标 | 推荐路线 | 可以独立验证的结果 |
| --- | --- | --- |
| 第一次接触交易 | [00A 交易所](src/content/lessons/00a-exchange-market-basics.mdx) → 00B–00E → [01 盘口](src/content/lessons/01-order-book-impact.mdx) | 正常盘口 60 手均价约 100.303；薄盘口只能买到 51 手 |
| 看懂策略报告 | 06–06D → 07 → 08–09C → 19–19D | 区分毛收益、交易成本、最大回撤、样本外净收益 |
| 研究策略与风险 | 17–18F → 19–20C → 21 | 设计信号验证，比较组合权重与尾部损失 |
| 学 Rust 工程 | [R00 环境](src/content/rust-chapters/r00-getting-started.mdx) → R01–R10 → R11–R14 | 对账、拒单、处理乱序、重放故障 |
| 完成毕业项目 | [22 研究方案](src/content/lessons/22-research-hypothesis.mdx) → 23–27，配合 R15–R22 | 导出 Markdown 报告，逐行核对 Rust JSONL 日志 |

`⌘K` 或 `Ctrl+K` 检索双书与术语。阅读进度、实验进度和首答/最近结果保存在本机同源浏览器；重置进度会清除两本书的记录。第 27 课的自由笔记不自动保存，刷新前请下载。

## 三个离线项目

1. **交易账本审计（07 / R03）**：用两笔不同价格的买入、一次部分平仓和重传核对权益，另测反手与冲突回报。交付一张逐笔对账表。
2. **订单事故复盘（04 / 11–16 / R05–R10、R14）**：先在实验中注入跳号和超时，再运行 `demo`，记录哪些状态会阻止新单、何时可恢复。交付一条包含拒单原因的时间线。
3. **双均线研究（22–27 / R15–R22）**：两端共用 [24 日合成收盘序列](code/fixtures/trend.csv)。冻结 2/5 日窗口、滞后一日、单边 10 bps，比较开发和验证区间。负结果也完整保留。

## 本地阅读与验证

从仓库根目录执行。前端使用 Astro、React、MDX 和 Tailwind CSS。Node.js 需满足锁定版本的 Astro 要求（当前 `>=22.23.4`，本地测试使用 Node 24），CI 使用 pnpm 10。Rust 可通过 [rustup](https://rustup.rs/) 安装，根目录工具链为 1.98.0；配套 crate 的最低版本为 1.85.0。首次安装依赖需要网络。

```bash
pnpm install --frozen-lockfile
pnpm dev                         # http://localhost:4321
```

在另一个终端：

```bash
pnpm run check                   # Astro 类型、内容校验、Web 回归
pnpm run check:snippets          # 另需 Rust；编译 MDX 代码卡并验证关键边界
pnpm run check:study             # 浏览器与 Rust 逐行交叉核对，检查截断和内容变化
pnpm build && pnpm run check:site
# 按 GitHub Pages 子路径构建、校验（POSIX shell）
(export SITE_BASE=/rust-quant-trading-book; pnpm build && pnpm run check:site)
```

```bash
cargo test --locked --manifest-path code/Cargo.toml --all-features
cargo run --locked --manifest-path code/Cargo.toml --bin demo
cargo run --locked --manifest-path code/Cargo.toml --example trend_report
cargo bench --locked --manifest-path code/Cargo.toml --no-run
```

`demo` 末行应包含 `equity_closed=true`。研究示例输出 24 行 JSON 和单独的摘要：`days=24 fills=6 fees=0.617 pnl=-23.617 max_dd=2.6434%`。见[工程复现步骤](code/README.md)。

## 目录与维护

- [交易课程](src/content/lessons) / [Rust 章节](src/content/rust-chapters)：MDX 正文、交互组件和自测。
- [交易目录](src/data/curriculum.ts) / [Rust 目录](src/data/rustCurriculum.ts)：页面排序、分组与跨书链接。
- [实验](src/components/labs) / [阶段题库](src/data/review.ts) / [术语](src/data/glossary.ts) / [参考资料](src/components/ui/ReadingNotes.astro)。
- [内容校验](scripts/verify-content.mjs)、[代码卡测试](scripts/check-snippets.mjs)、[静态站校验](scripts/check-site.mjs)、[Web 回归](tests)、[CI](.github/workflows/book.yml)。

提交新课程前请阅读[贡献指南](CONTRIBUTING.md)。本仓库暂未声明通用开源许可，公开可读不等于默认授予再分发或商用授权；代码、正文与外部资料的许可须分别确认。
