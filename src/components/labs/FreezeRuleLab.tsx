import { useState } from 'react';
import { markLabComplete } from '../../lib/progress';

interface RuleItem {
  id: string;
  label: string;
  detail: string;
  loophole: string;
}

const RULES: RuleItem[] = [
  {
    id: 'signal-lag',
    label: '冻结 2 / 5 日均线，下一日收盘执行（Lag = 1）',
    detail: '第 t 日收盘价出炉后计算 MA2 与 MA5，仅在 MA2 > MA5 时令第 t+1 日收盘目标仓位为 1 手，相等或预热不足一律空仓。',
    loophole: '若不事前锁定延迟，事后改按“当日收盘成交”可能引入前视偏差，美化结果。',
  },
  {
    id: 'cost-bench',
    label: '每次换仓付 10 bps，对比基准锁死为零利率现金',
    detail: '初始资金 1,000 元，最多持 1 手（约占 10% 资金、90% 闲置现金池），不做空不借钱，费用按成交额万分之十实扣。',
    loophole: '若不事前登记基准与费率，策略亏损时极易事后改口“跑赢了某只更惨的标的”或把成本调零。',
  },
  {
    id: 'split-once',
    label: '第 13–24 日只做一次保留验证，绝不回选参数',
    detail: '第 1–12 日为开发探索段；第 13–24 日直接延续第 12 日末的真实持仓与现金（不重注资），若净收益不为正则记录“未支持假设”。',
    loophole: '若看完保留验证段表现再回去调窗口（如改成 3/6），保留验证段即被污染失效，沦为隐性过拟合。',
  },
];

export default function FreezeRuleLab() {
  const [checked, setChecked] = useState<string[]>([]);
  const [showLoopholes, setShowLoopholes] = useState(false);

  const toggle = (id: string, isChecked: boolean) => {
    const next = isChecked ? [...checked, id] : checked.filter((item) => item !== id);
    setChecked(next);
    if (next.length === RULES.length) markLabComplete('project-22');
  };

  const allFrozen = checked.length === RULES.length;

  return (
    <section className="my-7 rounded-2xl border border-teal-500/35 bg-white dark:bg-[#0e1520] shadow-sm overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-100/90 dark:bg-slate-900/90 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className={`inline-flex h-2.5 w-2.5 rounded-full ${allFrozen ? 'bg-emerald-500' : 'bg-amber-500'}`} />
          <span className="font-bold text-sm text-slate-900 dark:text-white">
            研究方案登记表 · 协议冻结进度 {checked.length}/{RULES.length}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setShowLoopholes((v) => !v)}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-teal-500/60 cursor-pointer"
        >
          {showLoopholes ? '隐藏事后改口风险' : '查看不冻结的 3 类漏洞'}
        </button>
      </div>

      <div className="p-5 space-y-4 text-sm">
        {/* Frozen Budget & Dilution Context */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs font-mono">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3">
            <div className="font-sans text-[11px] text-slate-500">初始本金 / 仓位上限</div>
            <div className="mt-1 font-bold text-slate-900 dark:text-white">1,000 元 / 1 手</div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3">
            <div className="font-sans text-[11px] text-slate-500">资金利用 / 现金稀释</div>
            <div className="mt-1 font-bold text-amber-600 dark:text-amber-400">~10% 仓位（10× 稀释）</div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3">
            <div className="font-sans text-[11px] text-slate-500">样本切分（开发 / 验证）</div>
            <div className="mt-1 font-bold text-slate-900 dark:text-white">D1–12 / D13–24</div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3">
            <div className="font-sans text-[11px] text-slate-500">单边总成本 / 否决线</div>
            <div className="mt-1 font-bold text-teal-600 dark:text-teal-400">10 bps / 跑赢 0%</div>
          </div>
        </div>

        <fieldset className="space-y-2.5 border-0 p-0 m-0">
          <legend className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">
            逐项勾选以事前锁死可证伪协议（避免查看样本外数据后临时改口）：
          </legend>
          {RULES.map((rule) => {
            const isChecked = checked.includes(rule.id);
            return (
              <label
                key={rule.id}
                className={`block rounded-xl border p-3.5 transition-colors cursor-pointer ${
                  isChecked
                    ? 'border-emerald-500/45 bg-emerald-500/8'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 hover:border-teal-500/40'
                }`}
              >
                <div className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={(e) => toggle(rule.id, e.target.checked)}
                    className="mt-1 h-4 w-4 accent-teal-600 cursor-pointer"
                  />
                  <div className="space-y-1">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">{rule.label}</div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 m-0! leading-relaxed">{rule.detail}</p>
                    {showLoopholes && (
                      <p className="text-xs text-rose-600 dark:text-rose-400 m-0! pt-1">
                        漏洞警示：{rule.loophole}
                      </p>
                    )}
                  </div>
                </div>
              </label>
            );
          })}
        </fieldset>

        {allFrozen ? (
          <output className="block rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-900 dark:text-emerald-200 leading-relaxed">
            <strong>协议 v1 已核对并冻结</strong>：输入 `trend.csv v1` · 规则 `MA(2) &gt; MA(5), Lag=1` · 成本 `10 bps` · 保留验证段 `D13–D24` 相对现金净收益须严格大于 0。下一步：进入数据审计核验 24 行输入契约。
          </output>
        ) : (
          <div className="text-xs text-slate-500 dark:text-slate-400">
            请完成全部 {RULES.length} 项事前契约确认，模拟冻结基准协议 v1（只记录实验完成，不是不可修改的登记）。
          </div>
        )}
      </div>
    </section>
  );
}
