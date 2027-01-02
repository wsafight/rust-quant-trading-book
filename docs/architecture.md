# QuantLab 架构与数据边界

## 从正文到静态页面

1. `scripts/content-order.mjs` 登记阅读顺序、slug 与发布属性。`src/content/` 的 MDX frontmatter 提供标题、时长和跨书关联。`scripts/generate-content.mjs` 生成 `src/data/generated/` 下的两份目录与练习 ID 索引，生成物不入库。
2. Astro 根据目录生成章节与项目路由；站内链接经 `withBase` 适配 Pages 子路径。正文和术语按钮为静态 HTML，交互实验与测验使用 React，术语解释由页面共享，按需读取词典。没有后端或真实交易连接。
3. `scripts/verify-content.mjs` 检查目录、引用、实验 ID、题目和代码标注；`check:site` 检查产物链接，`check:browser` 访问真实构建并检查键盘操作、下载与资源预算。发布任务只使用通过检查的站点产物。

## 两条独立的计算路径

- 日频研究：`code/fixtures/trend.csv` → `src/lib/trend.ts` 与 `code/src/trend.rs` → 日终记录。金额单位为万分之一元，前一日信号决定下一日收盘成交。`pnpm check:study` 逐日核对费用、持仓、权益及反推现金，检查日志篡改和截断。
- 微观撮合：协议样本 → 深度簿 → 风控 → 模拟场所 → 带时间的回报 → OMS 预校验 → 账本入账 → OMS 提交。失败时保留原回报待核对，内存原子性不等于崩溃恢复。费用按每笔成交向上取整，单位与日频序列不同。详见[配套工程](../code/README.md)。
- MDX 代码卡是可独立编译的教学片段，不链接引擎。`check:snippets` 按章拼接代码，在溢出检查开启与关闭时分别运行 `tests/snippets/` 用例。

## 学习记录与备份

浏览器只使用同源 `localStorage`。`quant-interactive-progress-v1` 存完成 ID 与首答、最近作答结果，`quant-last-visited-v1` 存阅读位置。`src/lib/backup.ts` 导出 `quantlab-progress` v1 JSON，最大 256 KiB。导入先校验完整结构、版本及 ID 白名单，再预览并确认覆盖双书数据，不合并、不上传。项目参数、时间线、自由笔记和报告须单独下载。变更 ID 前按[贡献指南](../CONTRIBUTING.md)准备迁移测试。

主题和 `quant-reveals-v1` 不随备份迁移。第 25 课和双均线项目按数据路径共用本机揭晓次数。禁用存储时仅当前页面计数，首页重置会清除计数。计数只提示研究纪律；读取公开数据、揭晓结果后再改参数属于探索。

## 发布边界

静态站挂在子路径时，爬虫只认域名根目录的 `/robots.txt`。项目无法覆盖同域其他站点的根文件；由域名维护者在根文件声明 `Sitemap: https://wsafight.github.io/rust-quant-trading-book/sitemap.xml`，或在站长平台提交。复习和进度页可访问但不应被索引。
