# QuantLab · 量化交易交互指南与 Rust 代码实战

[在线阅读](https://wsafight.github.io/rust-quant-trading-book/) · [Rust 实战书](https://wsafight.github.io/rust-quant-trading-book/rust/) · [阶段测验和错题回顾](https://wsafight.github.io/rust-quant-trading-book/review/) · [实践项目中心](https://wsafight.github.io/rust-quant-trading-book/projects/) · [学习仪表盘](https://wsafight.github.io/rust-quant-trading-book/progress/) · [配套工程](code/README.md)

用浏览器观察订单如何成交、算清交易成本，最后把一份策略研究完整复算出来。交易主书不要求写代码；Rust 实战书可以独立阅读和本地运行。全站 **55 篇交易课、55 个交互实验、23 章 Rust、152 个术语、200 道测验、5 个综合实践项目**。测验包括 78 道章内题、78 道阶段题、32 道计算填空和 12 道 Rust 纠错题。项目验收不重复计入测验或实验。

实验采用合成数据和简化假设，不代表历史业绩或投资建议。配套程序默认离线运行，不需要交易账户或密钥。市场规则和税费请按产品、账户和生效日期重新核对，章节末尾附参考资料。

## 从哪里开始

下表链接打开在线课堂。只想读源码或提交修订？请看 [交易课 MDX](src/content/lessons) 和 [Rust 章节 MDX](src/content/rust-chapters)。`00A`、`12` 等是稳定代号，不等于目录顺序号。

| 目标 | 推荐路线 | 可以独立验证的结果 |
| --- | --- | --- |
| 第一次接触交易 | [00A 交易所](https://wsafight.github.io/rust-quant-trading-book/lessons/00a-exchange-market-basics/) → 00B–00E → [01 盘口](https://wsafight.github.io/rust-quant-trading-book/lessons/01-order-book-impact/) | 正常盘口 60 手均价约 100.303；薄盘口只能买到 51 手 |
| 看懂策略报告 | 06B–06C → 06 → 06D → 07 → 08C–09C → 19–19D | 区分毛收益、交易成本、最大回撤、样本外净收益 |
| 研究策略与风险 | 10 → 17–18F → 19–20C → 21 | 设计做市、信号验证与组合权重，比较尾部损失 |
| 学 Rust（入门路线 A） | [R00 环境](https://wsafight.github.io/rust-quant-trading-book/rust/r00-getting-started/) → [R15–R22](https://wsafight.github.io/rust-quant-trading-book/rust/r15-market-data/)（日频研究闭环） | 写完 CSV 校验、回测、恢复日志与 24 日可复算报告 |
| 学 Rust（进阶路线 B） | [R01 领域建模](https://wsafight.github.io/rust-quant-trading-book/rust/r01-domain-modeling/) → R02–R14（交易引擎内核） | 对账、拒单、处理乱序、重放 25 项实盘故障边界 |
| 完成毕业项目 | [22 研究方案](https://wsafight.github.io/rust-quant-trading-book/lessons/22-research-hypothesis/) → 23–27，配合 R15–R22 | 导出 Markdown 报告，逐行核对 Rust JSONL 日志 |

## 五个综合实践项目

从[项目中心](https://wsafight.github.io/rust-quant-trading-book/projects/)任选项目。每个工作页附配套章节，完成操作后依次回答三个验收问题，下载带输入、明细、结论和模型限制的 Markdown 报告。改动输入需要重新验收本次结果，不会抹去曾经通过的记录。

<details>
<summary>展开五个项目的验收参考值（含保留验证段答案，建议先独立完成）</summary>

| 项目 | 操作 | 可核对的结果 |
| --- | --- | --- |
| [交易账本审计](https://wsafight.github.io/rust-quant-trading-book/projects/ledger/) | 回放六条回报，区分重传和同键异价，再做多空反手 | 标记 100 时持仓 −3、权益 100047；改到 106 后权益 100029 |
| [交易系统故障恢复](https://wsafight.github.io/rust-quant-trading-book/projects/recovery/) | 注入断档与撤单超时，留存拒单证据，查单、补记、核账、续接、解锁 | 交易所累计成交 6 份，现金 400；恢复前后各探测一次 |
| [双均线策略研究](https://wsafight.github.io/rust-quant-trading-book/projects/trend/) | 冻结窗口、延迟和费率，比较前后段 | [24 日基准](code/fixtures/trend.csv)保留验证段净变动 −18.408 元；两条 60 日合成路径仅供探索 |
| [多因子选股与指数增强](https://wsafight.github.io/rust-quant-trading-book/projects/factors/) | 十只合成股票、两种特征、五组排序，逐期核对漂移、换手和超额 | 默认首期高组贡献 21 bps、低组 9 bps、费用 1.2 bps |
| [ETF 多资产组合管理](https://wsafight.github.io/rust-quant-trading-book/projects/etf/) | 比较固定配置和带上限的网格最小方差，扣费再平衡后施加冲击 | 默认网格解股债金 15/60/25；选固定配比、其余默认，冲击后 97155.12 元 |

</details>

## 测验、错题与备份

- `⌘K` 或 `Ctrl+K` 检索双书、项目和术语。阶段测验按 8 个交易阶段和 6 个 Rust 篇章（含 Part 0 起步）切换。计算题按标注单位输入十进制数，百分数 `2%` 填 `2`。纠错题只比对指定代码片段，不在浏览器编译或执行输入。
- [学习仪表盘](https://wsafight.github.io/rust-quant-trading-book/progress/)按已答题分别统计首答和最近正确率，未作答不记错。首答错误或最近答错的题保留在错题回顾。项目只记录是否通过，不保留参数、操作日志和报告；第 27 课的自由笔记也需自行下载。
- 学习记录只写入当前浏览器的同源 `localStorage`。换设备或重置前先导出 JSON；导入时检查格式、版本和各类编号，预览后确认才**覆盖**两本书的记录和阅读位置，不合并。文件最大 256 KiB，不上传。主题偏好与揭晓计数不随备份迁移。
- 第 25 课和双均线项目按路径在 `quant-reveals-v1` 共用本机揭晓次数。禁用存储时只在当前页面计数；首页重置会清除计数。数据公开，勾选是模拟登记，不是保密或防篡改机制。看过答案、原始数据或报告后再调参，只能称为探索。

## 本地阅读与验证

从仓库根目录执行。前端使用 Astro、React、MDX 和 Tailwind CSS。Node.js 需满足锁定版本的 Astro 要求（当前 `>=22.23.4`，推荐与 CI 一致使用 Node 24），`package.json` 的 `packageManager` 是 pnpm 唯一版本来源。Rust 可通过 [rustup](https://rustup.rs/) 安装，根目录工具链为 1.101.0；配套 crate 的最低版本为 1.85.0。首次安装依赖需要网络。

```bash
git clone https://github.com/wsafight/rust-quant-trading-book.git
cd rust-quant-trading-book
node --version
corepack enable                  # 已有匹配版本的 pnpm 时可跳过
pnpm --version                   # 10.0.0；没有 Corepack 时可用 npm install -g pnpm@10.0.0
pnpm install --frozen-lockfile
pnpm dev                         # http://localhost:4321
```

在另一个终端：

```bash
pnpm run check                   # Astro 类型、内容校验、Web 回归
pnpm run check:snippets          # 另需 Rust；编译 MDX 代码卡并验证关键边界
pnpm run check:study             # Node 中的 TS 模型与 Rust 逐行交叉核对，检查截断和内容变化
pnpm exec playwright install --only-shell chromium   # 首次运行浏览器回归前
pnpm build && pnpm run check:site && pnpm run check:browser
# 按 GitHub Pages 子路径构建、校验（POSIX shell）
(export SITE_BASE=/rust-quant-trading-book; pnpm build && pnpm run check:site && pnpm run check:browser)
```

```bash
cargo test --locked --manifest-path code/Cargo.toml --all-features
cargo test --locked --manifest-path code/Cargo.toml --test project_workbook
cargo run --locked --manifest-path code/Cargo.toml --bin demo
cargo run --locked --manifest-path code/Cargo.toml --example trend_report
cargo bench --locked --manifest-path code/Cargo.toml --no-run
```

`demo` 末行应包含 `equity_closed=true`。见[工程复现步骤](code/README.md)和[数据契约](code/fixtures/README.md)。

<details>
<summary>核对研究示例的标准输出与摘要（含全段答案）</summary>

研究示例输出 24 行 JSON 和单独的摘要：`days=24 fills=6 fees=0.617 pnl=-23.617 max_dd=2.6434%`。

</details>

## 常见问题

- **安装报 `ERR_PNPM_UNEXPECTED_STORE`？** 核对 `pnpm --version`，在干净检出目录按锁文件重装，不要删除锁文件或在 workflow 再指定版本。
- **编辑器提示找不到 `generated`？** 先执行 `pnpm generate`。开发、构建、检查与测试都会自动生成索引，编辑源文件而非生成物。
- **预览时资源 404？** 保持构建、校验和 `pnpm preview` 的 `SITE_BASE` 一致，打开带路径前缀的地址。浏览器回归也可用 `CHROMIUM_PATH` 指向已安装的兼容 Chromium。
- **如何检查外部资料？** 构建后执行 `pnpm run check:external`。独立工作流每周复查，非 200 和超时返回非零供人工处理，不影响发布。仓库源码链接由 `check:site` 核对本地文件；DOI 优先核对 Crossref 登记与标题，不代表出版社页面可打开。HTTP 可访问不等于内容仍有效。

## 目录与维护

- [交易课程](src/content/lessons) / [Rust 章节](src/content/rust-chapters)：MDX 正文、交互组件和自测。
- [阅读顺序](scripts/content-order.mjs) + MDX 元数据 → [生成索引](scripts/generate-content.mjs)；[交易目录](src/data/curriculum.ts) / [Rust 目录](src/data/rustCurriculum.ts) 维护分组说明。
- [实验](src/components/labs) / [阶段题库](src/data/review.ts) / [术语](src/data/glossary.ts) / [参考资料](src/components/ui/ReadingNotes.astro)。
- [实践项目目录](src/data/projects.ts) / [交付组件](src/components/projects) / [计算与纠错](src/data/exercises.ts) / [进度备份格式](src/lib/backup.ts)。
- [内容校验](scripts/verify-content.mjs)、[代码卡测试](scripts/check-snippets.mjs)、[静态站校验](scripts/check-site.mjs)、[Web 回归](tests)、[CI](.github/workflows/book.yml)。

[项目与双书审查记录](docs/audit-2027-01-01.md)包含复现反例、修订提交、基准范围和未核实的外部项。

提交新课程前请阅读[贡献指南](CONTRIBUTING.md)。本仓库暂未声明通用开源许可，公开可读不等于默认授予再分发或商用授权；代码、正文与外部资料的许可须分别确认。
