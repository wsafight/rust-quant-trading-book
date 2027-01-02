# 贡献指南

## 新增或修改章节

1. 在 `src/content/lessons` 或 `src/content/rust-chapters` 添加 MDX；在 `scripts/content-order.mjs` 登记阅读顺序、slug 和必要的发布/关联属性。标题、摘要、时长及关联目标等仅在 MDX frontmatter 维护。`pnpm generate` 可单独重建被忽略的 `src/data/generated/`，不要手改生成文件。`slug` 对应文件名，既有课程不要无故更改链接或进度 ID。
2. 用已有场景提出问题，标清输入、单位、费用、时点和适用范围。至少提供一个读者可手算的例子和一个反例。合成值不要标作实盘；规则写明适用品种、资料日期和官方入口。参考文献在 `ReadingNotes.astro` 维护。
3. 主书每课挂载一个同名导入的 `*Lab.tsx`，通过 `useLabCompletion('固定ID')` 获得回调，仅在完成指定任务后调用。多步骤状态机也可在终点调用 `markLabComplete('固定ID')`。初次加载、重置和默认参数不应自动完成。复用滑块练习可使用 `StudyLab`。
4. Rust 章节每个 `AnnotatedCode` 使用静态模板字符串。按章拼接所有卡片后必须能编译。说明与完整工程的区别，列出本地命令、源码和验证目标。关键不变量可在 `tests/snippets/rXX.rs` 增加同模块测试。
5. 章内 `PredictQuiz` 的 `quizId` 使用章节编号；`correctIndex` 指向原始选项。展示顺序会重新排列，解析不要写死选项字母。另给 `src/data/review.ts` 增加一道不同的阶段题。
6. 同步术语、相关章节标题和 README 统计。修改实验参数时，在 `tests/labs-*.test.mjs`（按主题和实验分组，滑块用 `setSlider` 按标签定位）、`tests/study.test.mjs` 或 `tests/projects.test.mjs` 断言正文示例结果，检查未成交、无效输入和边界情况。

## 项目、题库与进度

- 项目在 `src/data/projects.ts` 注册独立 ID、交付物与配套编号，在 `src/pages/projects/[id].astro` 挂载 `src/components/projects` 下的交互组件。不要把项目放入一课一实验的 `labs/`。用 `Delivery` 时让 `settings` 覆盖所有会改变结果的输入；时间线等动作还要使旧验收失效。测试必须覆盖拒绝路径、成果数值、参数变化及导出。
- 额外题以章节编号为键写入 `src/data/exercises.ts`，记录 ID 为 `practice-章节编号`。计算题注明单位、符号和精度；纠错题只接受有限的替换片段，提供错误代码和修复理由，不执行用户输入。更新 README、复习页数量及回归测试。
- 学习进度 ID 是备份格式的一部分。保留已有编号；若变更，请添加迁移逻辑和旧档样例。实验与 Rust 点读 ID 由 `scripts/content-ids.mjs` 静态提取，供进度页、索引生成和内容校验共用，必须保留字面量。导入需先验证全量记录，再征得覆盖确认，不要把姓名、令牌或自由文本写进记录。

## 提交前

使用 `.nvmrc` 指定的 Node 24，在根目录执行：

```bash
pnpm install --frozen-lockfile
pnpm check
pnpm check:snippets
pnpm check:study
pnpm exec playwright install --only-shell chromium  # 首次
pnpm build && pnpm check:site && pnpm check:browser
(export SITE_BASE=/rust-quant-trading-book; pnpm build && pnpm check:site && pnpm check:browser)
```

改动 Rust 工程或教学片段还要运行：

```bash
cargo fmt --manifest-path code/Cargo.toml --all -- --check
cargo clippy --locked --manifest-path code/Cargo.toml --all-targets --all-features -- -D warnings
cargo test --locked --manifest-path code/Cargo.toml --all-features
cargo bench --locked --manifest-path code/Cargo.toml --no-run
RUSTUP_TOOLCHAIN=1.85.0 pnpm check:snippets
cargo +1.85.0 check --locked --manifest-path code/Cargo.toml --all-targets --all-features
cargo +1.85.0 test --locked --manifest-path code/Cargo.toml --all-features
```

提交时说明复现路径、原始结果、期望结果和测试。只提交有权分享的代码、数据与文字；不要提交账户信息、真实交易凭据或带隐私的事件日志。不要把基准耗时当作实盘性能承诺。

## 进度迁移示例

优先保持 ID 不变。假设未来将 `old-lab` 改为 `new-lab`，先保存 v1 旧档样例，验证旧版格式与白名单，再做下列映射；这是假设示例，不是当前已发布的别名。

```ts
const completedLabs = [...new Set(old.completedLabs.map(id =>
  id === 'old-lab' ? 'new-lab' : id,
))];
```

重新校验新版完整对象，再预览、确认和写入。测试旧 ID 单独存在、与新 ID 共存、未知 ID、重复导入及配额失败。若改的是章节号或 slug，还要处理 `attempts`（章内、`stage-`、`practice-`）、阅读位置、旧 URL 和本机记录；不能靠导出时过滤掉旧键完成迁移。

## 发布验收

按 [PR 清单](.github/pull_request_template.md) 自查。键盘走通搜索、方向键调滑块、作答与重试、Esc 关闭和返回焦点；在 320 / 375 / 390 px 展开折叠区，表格与代码块可以内部滚动，不能撑宽正文。浏览器回归检查每个 JS 文件 gzip 小于 80 KiB、全站 JS 合计小于 400 KiB；这是产物预算，不代表单页首屏下载量。

在 [Actions](https://github.com/wsafight/rust-quant-trading-book/actions/workflows/book.yml) 按提交 SHA 查看 `web`、`rust`、`cross-check` 和 `msrv`。PR 不应部署；合并到 `main` 后再查看同一 SHA 的 `deploy`、Pages 环境链接、静态资源和报告版本。若 `Setup pnpm` 失败，先检查 `packageManager` 与 action 配置是否重复；本地构建不能证明线上部署成功。每周外链检查独立运行，受限站点、跳转和超时需人工核实，不因单次失败删除引用。
