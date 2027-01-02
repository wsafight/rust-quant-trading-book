import { useEffect, useState } from 'react';
import { markLabComplete } from '../../lib/progress';
import { auditStudy, literalNote, verdict } from '../../lib/studyAudit';
import { revision } from '../../lib/revision';
import { study } from '../../lib/trend';

export default function StudyReportLab() {
  const [note, setNote] = useState('');
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);
  const result = study();
  const audit = auditStudy(result);
  if ('error' in audit) return <p role="alert">逐日核账失败：{audit.error}，暂停导出。</p>;
  const { from: drawdownPeakDay, to: troughDay, loss: absDrawdown, gross: grossPnl } = audit;
  const peakDayRow = result.log[drawdownPeakDay - 1];
  const peakDeployed = peakDayRow.held * peakDayRow.close;
  const reference = peakDeployed > 0 ? `${(100 * absDrawdown / peakDeployed).toFixed(1)}%` : '不适用';
  const oosChange = result.end - result.split;
  const oosReturnPct = (result.end / result.split - 1) * 100;

  const rowsWithPos = result.log.map((r) => {
    return `|${r.day}|${r.close}|${r.change}|${r.fee}|${r.equity}|${r.held}|${r.cash.toFixed(3)}|`;
  });

  const report = [
    '# 双均线研究记录 · trend.csv v1（24 日合成教学数据）',
    `代码版本：${revision}；记录 ${result.log.length} 行。`,
    '初始 1000 元，快 2 慢 5，严格大于时持有一手，否则空仓。次日收盘成交，单边 10 bps，期末按市值。',
    '样本切分：开发段第 1–12 日 / 保留验证段第 13–24 日（连贯延续持仓与现金，不重新注资）。',
    `资金与仓位口径：最多持 1 手约占初始本金 10%（约 90% 闲置现金），账户级回撤 ${(100 * result.maxDrawdown).toFixed(2)}%（绝对额 ${absDrawdown.toFixed(2)} 元，峰值 D${drawdownPeakDay} → 谷底 D${troughDay}）。账户损失相对峰值日持仓市值 ${peakDeployed} 元的比例为 ${reference}，并非仓位收益率。`,
    `开发末值（第 12 日）${result.split.toFixed(3)}，保留验证段 ${oosReturnPct.toFixed(2)}%（净变动 ${oosChange.toFixed(3)} 元），现金基准 0%，${verdict(oosChange)}。`,
    `成交 ${result.fills.length} 次，毛损益 ${grossPnl.toFixed(3)}，费用 ${result.fees.toFixed(3)}，期末 ${result.end.toFixed(3)}，最大回撤 ${(100 * result.maxDrawdown).toFixed(4)}%。`,
    '局限与下次实验：',
    '',
    literalNote(note),
    '',
    '|日|收盘|交易数量|费用|权益|期末持仓|期末现金|',
    '|---:|---:|---:|---:|---:|---:|---:|',
    ...rowsWithPos,
  ].join('\n');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(report);
      setCopyFailed(false);
      setCopied(true);
    } catch {
      setCopied(false);
      setCopyFailed(true);
    }
  };

  return (
    <section className="my-7 rounded-2xl border border-teal-500/35 bg-white dark:bg-[#0e1520] shadow-sm overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-100/90 dark:bg-slate-900/90 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-2.5 w-2.5 rounded-full bg-teal-500" />
          <span className="font-bold text-sm text-slate-900 dark:text-white">
            可复核研究报告审计与导出器
          </span>
        </div>
        <span className="font-mono text-xs text-emerald-600 dark:text-emerald-400">
          ✓ 逐日信号、现金、费用、权益与分段核对通过
        </span>
      </div>

      <div className="p-5 space-y-4 text-sm">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs font-mono">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3">
            <div className="font-sans text-[11px] text-slate-500">毛损益 / 累计费用</div>
            <div className="mt-1 font-bold text-slate-900 dark:text-white">
              {grossPnl.toFixed(0)} / -{result.fees.toFixed(3)}
            </div>
          </div>
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/8 p-3">
            <div className="font-sans text-[11px] text-slate-500">保留验证段净变动 (D13–24)</div>
            <div className="mt-1 font-bold text-rose-600 dark:text-rose-400">
              {oosChange.toFixed(3)} ({oosReturnPct.toFixed(2)}%)
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3">
            <div className="font-sans text-[11px] text-slate-500">账户级最大回撤</div>
            <div className="mt-1 font-bold text-amber-600 dark:text-amber-400">
              {(100 * result.maxDrawdown).toFixed(4)}% (-{absDrawdown.toFixed(2)})
            </div>
          </div>
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/8 p-3">
            <div className="font-sans text-[11px] text-slate-500">账户损失 / 峰值日持仓市值</div>
            <div className="mt-1 font-bold text-amber-700 dark:text-amber-300">
              {reference} (分母 {peakDeployed} 元)
            </div>
          </div>
        </div>

        <label className="block space-y-1.5">
          <span className="font-semibold text-slate-800 dark:text-slate-200">
            写下一个模型局限和下一步验证方式（仅保存在本页，刷新前请下载）：
          </span>
          <textarea
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900/60 p-3 text-sm"
            rows={3}
            maxLength={500}
            placeholder="例：24 日短周期震荡样本仅含 3 轮完整交易，下一步用 60 日以上真实日线数据叠加隔夜跳空与更高滑点重测……"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>

        <details className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0b1017] p-3 text-xs">
          <summary className="cursor-pointer font-semibold text-slate-700 dark:text-slate-200">
            预览完整 Markdown 研究报告与 24 日逐笔流水
          </summary>
          <pre className="mt-3 overflow-x-auto text-[11px] leading-relaxed">{report}</pre>
        </details>

        <div className="flex flex-wrap items-center gap-3">
          {note.trim() ? (
            <>
              {copyFailed && <span role="alert">复制失败，请下载或手动复制预览。</span>}
              <a
                className="inline-flex items-center rounded-xl bg-teal-600 hover:bg-teal-500 px-4 py-2 text-xs font-semibold text-white transition-colors"
                href={`data:text/markdown;charset=utf-8,${encodeURIComponent(report)}`}
                download="trend-report.md"
                onClick={() => markLabComplete('project-27')}
              >
                下载 Markdown 研究报告 →
              </a>
              <button
                type="button"
                onClick={handleCopy}
                className="rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-teal-500/60 cursor-pointer"
              >
                {copied ? '已复制报告 ✓' : '复制 Markdown'}
              </button>
            </>
          ) : (
            <span className="text-xs text-slate-500 dark:text-slate-400">
              填写“局限与下一步验证方式”后，即可解锁下载完整 Markdown 研究报告并记录本实验完成。
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
