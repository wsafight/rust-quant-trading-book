# 贡献指南

## 新增或修改章节

1. 在 `src/content/lessons` 或 `src/content/rust-chapters` 添加 MDX；在对应的 `src/data/*Curriculum.ts` 或 `src/data/curriculum.ts` 同步共享字段。`slug` 对应文件名，既有课程不要无故更改链接或进度 ID。
2. 用已有场景提出问题，标清输入、单位、费用、时点和适用范围。至少提供一个读者可手算的例子和一个反例。合成值不要标作实盘；规则写明适用品种、资料日期和官方入口。参考文献在 `ReadingNotes.astro` 维护。
3. 主书每课挂载一个同名导入的 `*Lab.tsx`，仅在完成指定任务后调用唯一的 `markLabComplete('固定ID')`。初次加载、重置和默认参数不应自动完成。复用滑块练习可使用 `StudyLab`。
4. Rust 章节每个 `AnnotatedCode` 使用静态模板字符串。按章拼接所有卡片后必须能编译。说明与完整工程的区别，列出本地命令、源码和验证目标。关键不变量可在 `tests/snippets/rXX.rs` 增加同模块测试。
5. 章内 `PredictQuiz` 的 `quizId` 使用章节编号；`correctIndex` 指向原始选项。展示顺序会重新排列，解析不要写死选项字母。另给 `src/data/review.ts` 增加一道不同的阶段题。
6. 同步术语、相关章节标题和 README 统计。修改实验参数时，在 `tests/labs.test.mjs` 断言正文示例结果，检查未成交、无效输入和边界情况。

## 项目、题库与进度

- 项目在 `src/data/projects.ts` 注册独立 ID、交付物与配套编号，在 `src/pages/projects/[id].astro` 挂载 `src/components/projects` 下的交互组件。不要把项目放入一课一实验的 `labs/`。用 `Delivery` 时让 `settings` 覆盖所有会改变结果的输入；时间线等动作还要使旧验收失效。测试必须覆盖拒绝路径、成果数值、参数变化及导出。
- 额外题以章节编号为键写入 `src/data/exercises.ts`，记录 ID 为 `practice-章节编号`。计算题注明单位、符号和精度；纠错题只接受有限的替换片段，提供错误代码和修复理由，不执行用户输入。更新 README、复习页数量及回归测试。
- 学习进度 ID 是备份格式的一部分。保留已有编号；若变更，请添加迁移逻辑和旧档样例。实验与 Rust 点读 ID 在 `progress.astro` 构建时从源码收集，必须保留字面量。导入需先验证全量记录，再征得覆盖确认，不要把姓名、令牌或自由文本写进记录。

## 提交前

在根目录运行 README 的检查命令。改动 Rust 工程还要运行：

```bash
cargo fmt --manifest-path code/Cargo.toml --all -- --check
cargo clippy --locked --manifest-path code/Cargo.toml --all-targets --all-features -- -D warnings
cargo +1.85.0 test --locked --manifest-path code/Cargo.toml --all-features
```

提交时说明复现路径、原始结果、期望结果和测试。只提交有权分享的代码、数据与文字；不要提交账户信息、真实交易凭据或带隐私的事件日志。不要把基准耗时当作实盘性能承诺。
