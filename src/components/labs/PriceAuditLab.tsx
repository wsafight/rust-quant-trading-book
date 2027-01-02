import { useState } from 'react';
import { markLabComplete } from '../../lib/progress';
import { closes, parseCloses } from '../../lib/trend';

type FaultMode = '原始' | '缺行' | '重号' | '零价' | '前导零' | '尾部截断';

const FAULT_MODES: Array<{ id: FaultMode; desc: string }> = [
  { id: '原始', desc: '干净的 24 行基准序列' },
  { id: '缺行', desc: '删去第 4 日，造成日序断档' },
  { id: '重号', desc: '第 4 行重复写入第 3 日' },
  { id: '零价', desc: '第 4 日收盘价篡改为 0' },
  { id: '前导零', desc: '第 4 日写成非规范字符串 0101' },
  { id: '尾部截断', desc: '悄悄丢失第 24 日（仅 23 行）' },
];

export default function PriceAuditLab() {
  const [mode, setMode] = useState<FaultMode>('原始');
  const [seen, setSeen] = useState<FaultMode[]>([]);

  const rows = closes.map((p, i) => `${i + 1},${p}`);
  let highlightIndex = -1;
  if (mode === '缺行') {
    rows.splice(3, 1);
    highlightIndex = 3;
  } else if (mode === '重号') {
    rows[3] = rows[2];
    highlightIndex = 3;
  } else if (mode === '零价') {
    rows[3] = '4,0';
    highlightIndex = 3;
  } else if (mode === '前导零') {
    rows[3] = '4,0101';
    highlightIndex = 3;
  } else if (mode === '尾部截断') {
    rows.pop();
  }

  let passed = false;
  let status: string;
  let checks = {
    header: true,
    monotonic: true,
    positiveStrict: true,
    rowCount: rows.length === 24,
  };

  try {
    const data = parseCloses(['day,close', ...rows].join('\n'));
    if (data.length === 24) {
      passed = true;
      status = '通过：24 个连续交易日全部满足入口契约（Fail-Closed 放行）';
    } else {
      checks.rowCount = false;
      status = `拒绝：样本仅 ${data.length} 行（预期 24 行，尾部截断无法被单纯日序递增发现，须核对预期总行数）`;
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    const m = msg.match(/row (\d+)/);
    if (mode === '缺行' || mode === '重号') checks.monotonic = false;
    if (mode === '零价' || mode === '前导零') checks.positiveStrict = false;
    status = m
      ? `拒绝：第 ${m[1]} 条记录不满足契约（${msg}），整批数据立刻停机拒收`
      : `拒绝：输入不满足数据契约（${msg}）`;
  }

  const handleSelect = (nextMode: FaultMode) => {
    setMode(nextMode);
    let nextSeen = seen;
    if (nextMode !== '原始' && !seen.includes(nextMode)) {
      nextSeen = [...seen, nextMode];
      setSeen(nextSeen);
    }
    if (nextMode === '原始' && nextSeen.length >= 3) {
      markLabComplete('project-23');
    }
  };

  const previewRows = mode === '尾部截断' ? rows.slice(-4).map(row => `${row.split(',')[0]},—`) : rows.slice(0, 5);
  const startLine = mode === '尾部截断' ? rows.length - previewRows.length + 1 : 1;

  return (
    <section className="my-7 rounded-2xl border border-teal-500/35 bg-white dark:bg-[#0e1520] shadow-sm overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-100/90 dark:bg-slate-900/90 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className={`inline-flex h-2.5 w-2.5 rounded-full ${passed ? 'bg-emerald-500' : 'bg-rose-500'}`} />
          <span className="font-bold text-sm text-slate-900 dark:text-white">
            行情缺陷注入器与入口契约审计台
          </span>
        </div>
        <span className="font-mono text-xs text-slate-500">
          已测试异常 {Math.min(seen.length, 3)}/3+ · 原始样本 24 行
        </span>
      </div>

      <div className="p-5 space-y-4 text-sm">
        <div className="flex flex-wrap gap-1.5 text-xs">
          {FAULT_MODES.map((item) => (
            <button
              type="button"
              key={item.id}
              aria-pressed={item.id === mode}
              onClick={() => handleSelect(item.id)}
              title={item.desc}
              className={`cursor-pointer rounded-lg border px-3 py-1.5 font-medium transition-colors ${
                item.id === mode
                  ? item.id === '原始'
                    ? 'border-emerald-500 bg-emerald-600 text-white'
                    : 'border-rose-500 bg-rose-600 text-white'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-teal-500/50'
              }`}
            >
              {item.id}
              {item.id !== '原始' && seen.includes(item.id) ? ' ✓' : ''}
            </button>
          ))}
        </div>

        {/* 4 Contract Gate Indicators */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono">
          {[
            ['表头 day,close', checks.header],
            ['日序严格递增', checks.monotonic],
            ['正整数无前导零', checks.positiveStrict],
            [`总行数 = 24 (${rows.length})`, checks.rowCount],
          ].map(([label, ok]) => (
            <div
              key={String(label)}
              className={`rounded-lg border px-2.5 py-2 ${
                ok
                  ? 'border-emerald-500/30 bg-emerald-500/8 text-emerald-700 dark:text-emerald-300'
                  : 'border-rose-500/45 bg-rose-500/12 text-rose-700 dark:text-rose-300 font-bold'
              }`}
            >
              {ok ? '✓' : '✗'} {label}
            </div>
          ))}
        </div>

        {/* Inspectable CSV Rows */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0b1017] p-3.5 font-mono text-xs">
          <div className="text-[11px] font-sans text-slate-500 mb-2">
            {mode === '尾部截断' ? '末尾记录抽检（最后 4 行）：' : '前段记录抽检（表头 + 前 5 行，保留验证段 D13–24 价格已遮蔽）：'}
          </div>
          <div className="space-y-1">
            {mode !== '尾部截断' && <div className="text-slate-400">0 | day,close</div>}
            {previewRows.map((row, idx) => {
              const actualIdx = startLine - 1 + idx;
              const isBad = actualIdx === highlightIndex;
              return (
                <div
                  key={`${actualIdx}-${row}`}
                  className={`rounded px-2 py-0.5 ${
                    isBad ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300 font-bold' : 'text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {actualIdx + 1} | {row} {isBad ? ' ← 契约拦截点' : ''}
                </div>
              );
            })}
            {mode === '尾部截断' && (
              <div className="rounded px-2 py-0.5 bg-rose-500/15 text-rose-600 dark:text-rose-300 font-bold">
                24 | (缺失) ← 尾部截断拦截点
              </div>
            )}
          </div>
        </div>

        <output
          className={`block rounded-xl border px-4 py-3 text-xs leading-relaxed ${
            passed
              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200'
              : 'border-rose-500/40 bg-rose-500/10 text-rose-900 dark:text-rose-200'
          }`}
        >
          <strong>{status}</strong>
          <div className="mt-1 opacity-85">
            已检查 {seen.length} 种异常（至少检查 3 种后切回「原始」完成本实验） · 首五日手算参考：MA2(D5) = 102.5 &gt; MA5(D5) = 100.4。
          </div>
        </output>
      </div>
    </section>
  );
}
