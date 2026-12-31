import { useState } from 'react';
import { markLabComplete } from '../../lib/progress';

interface FixtureCase {
  id: string;
  label: string;
  rawJson: string;
  ok: boolean;
  plainResult: string;
  normalized: string;
  note: string;
}

const FIXTURES: FixtureCase[] = [
  {
    id: 'ok',
    label: '正常深度增量 (Binance 风格)',
    rawJson: `{
  "E": 1710000000123,
  "s": "BTCUSDT",
  "U": 101,
  "u": 102,
  "b": [["60000.50", "1.250"]],
  "a": [["60001.00", "0.750"]]
}`,
    ok: true,
    plainResult: '放行通过 · 标的 BTCUSDT · 序号区间 101→102 · 买一 60000.50 (1.250) / 卖一 60001.00 (0.750) 已无损转为整数刻度',
    normalized: `Ok(NormalizedDepthDelta {
  symbol: "BTCUSDT",
  event_time_ms: 1710000000123,
  delta: Delta {
    first_sequence: 101,
    last_sequence: 102,
    bids: [(PriceTicks(6000050), 1250)],
    asks: [(PriceTicks(6000100), 750)],
  }
})`,
    note: '字符串小数按既定步长（价格 2 位小数、数量 3 位小数）严格无损解析为整数刻度，全程零浮点舍入误差。',
  },
  {
    id: 'too-precise',
    label: '精度超标漂移 (TooPrecise)',
    rawJson: `{
  "E": 1710000000456,
  "s": "BTCUSDT",
  "U": 103,
  "u": 103,
  "b": [["60000.505", "1.000"]],
  "a": []
}`,
    ok: false,
    plainResult: '入口拒收 · 价格 "60000.505" 超过 2 位最小价格步长，拒绝静默四舍五入并触发告警',
    normalized: `Err(FixtureError::TooPrecise {
  value: "60000.505",
  decimals: 2
})`,
    note: '超精度可能来自规则变化或坏数据，应先核对场所元数据。绝不静默四舍五入，直接拒绝并触发告警。',
  },
  {
    id: 'zero-price',
    label: '零价格脏包 (ZeroPrice)',
    rawJson: `{
  "E": 1710000000789,
  "s": "BTCUSDT",
  "U": 104,
  "u": 104,
  "b": [["0.00", "5.000"]],
  "a": []
}`,
    ok: false,
    plainResult: '入口拒收 · 现货/正价合约报价出现 0.00，禁止进入本地订单簿',
    normalized: `Err(FixtureError::ZeroPrice)`,
    note: '在现货及仅限正价合约中，零价格在入口边界直接拦死，永远进不了订单簿。',
  },
  {
    id: 'missing-field',
    label: '协议字段改名/缺失 (InvalidJson)',
    rawJson: `{
  "E": 1710000000999,
  "symbol": "BTCUSDT",
  "U": 105,
  "u": 105,
  "b": [],
  "a": []
}`,
    ok: false,
    plainResult: '入口拒收 · 缺少必填字段 "s"（上游改成了 "symbol"），拒绝静默读出空值',
    normalized: `Err(FixtureError::InvalidJson(
  "missing field \`s\` at line 8 column 1"
))`,
    note: '交易所把字段 "s" 改名成 "symbol"：入口强契约解析立刻报错拦下，不会像弱类型脚本那样读出空值继续下单。',
  },
];

export default function VenueFixtureLab() {
  const [checked, setChecked] = useState<string[]>([]);
  const [active, setActive] = useState(FIXTURES[0]);

  return (
    <div className="my-8 rounded-2xl border border-amber-500/35 bg-white dark:bg-[#0e1520] shadow-lg overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-100/90 dark:bg-slate-900/90 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className={`inline-flex h-2.5 w-2.5 rounded-full ${active.ok ? 'bg-emerald-500' : 'bg-rose-500'}`} />
          <span className="font-bold text-sm text-slate-900 dark:text-white">
            交互实验室 · 交易所原始 JSON → 标准化事件映射器
          </span>
        </div>
        <span className="font-mono text-[11px] text-slate-500">DecimalScale(price=2, qty=3)</span>
      </div>

      <div className="p-5 space-y-4">
        <div className="flex flex-wrap gap-2">
          {FIXTURES.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setActive(f);
                if (!f.ok && !checked.includes(f.id)) {
                  const next = [...checked, f.id];
                  setChecked(next);
                  if (next.length === FIXTURES.filter(item => !item.ok).length) markLabComplete('lab-venue-fixture');
                }
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer border ${
                active.id === f.id
                  ? f.ok
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-rose-600 text-white border-rose-600'
                  : 'bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-amber-500/50'
              }`}
            >
              {checked.includes(f.id) && '✓ '}{f.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="rounded-xl bg-[#0d1117] border border-slate-800 overflow-hidden">
            <div className="px-3.5 py-2 text-[11px] font-mono text-slate-400 border-b border-slate-800">
              输入：交易所原始 WS JSON
            </div>
            <pre className="m-0! p-3.5 text-xs text-sky-200 overflow-x-auto bg-transparent! border-0!">
              <code>{active.rawJson}</code>
            </pre>
          </div>

          <div className={`rounded-xl border overflow-hidden p-4 space-y-3 ${active.ok ? 'border-emerald-500/40 bg-emerald-500/5' : 'border-rose-500/40 bg-rose-500/5'}`}>
            <div className={`text-xs font-bold ${active.ok ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'}`}>
              海关翻译官裁决（白话摘要）
            </div>
            <p className="m-0! text-xs leading-relaxed text-slate-800 dark:text-slate-200 font-medium">
              {active.plainResult}
            </p>
            <details className="rounded-lg bg-[#0d1117] border border-slate-800 overflow-hidden">
              <summary className="cursor-pointer px-3 py-1.5 text-[11px] font-mono text-slate-400 hover:text-slate-200">
                查看配套 Rust 工程结构化输出（可选）
              </summary>
              <pre className={`m-0! p-3 text-xs overflow-x-auto bg-transparent! border-0! ${active.ok ? 'text-emerald-200' : 'text-rose-300'}`}>
                <code>{active.normalized}</code>
              </pre>
            </details>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 px-4 py-3 text-xs text-slate-700 dark:text-slate-300">
          <strong>边界说明：</strong> {active.note}
        </div>
      </div>
    </div>
  );
}
