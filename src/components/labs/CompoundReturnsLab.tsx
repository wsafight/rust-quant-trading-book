import { useId, useState } from 'react';
import { useLabCompletion } from '../../lib/useLabCompletion';

export default function CompoundReturnsLab() {
  const complete = useLabCompletion('06b-compound-returns');
  const id = useId();
  const [a, setA] = useState(10);
  const [b, setB] = useState(-10);
  const [changedA, setChangedA] = useState(false);
  const [changedB, setChangedB] = useState(false);

  const checkDone = (na: boolean, nb: boolean) => {
    if (na && nb) complete();
  };

  const applyPreset = (pa: number, pb: number) => {
    setA(pa);
    setB(pb);
    setChangedA(true);
    setChangedB(true);
    complete();
  };

  const arith = a + b;
  const x = (1 + a / 100) * (1 + b / 100);
  const log = Math.log1p(a / 100) + Math.log1p(b / 100);

  return (
    <section className="my-6 rounded-xl border border-teal-500/40 p-5 text-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong>两日复利计算器（初始本金 100 元）</strong>
        <div className="flex flex-wrap gap-1.5 text-xs">
          <button type="button" onClick={() => applyPreset(20, -20)} className="rounded-md border border-teal-500/35 bg-teal-500/10 px-2 py-1 cursor-pointer">
            +20% / −20%
          </button>
          <button type="button" onClick={() => applyPreset(25, -20)} className="rounded-md border border-teal-500/35 bg-teal-500/10 px-2 py-1 cursor-pointer">
            +25% / −20%（精确回原点）
          </button>
          <button type="button" onClick={() => applyPreset(-50, 50)} className="rounded-md border border-teal-500/35 bg-teal-500/10 px-2 py-1 cursor-pointer">
            −50% / +50%
          </button>
          <button type="button" onClick={() => applyPreset(-50, 100)} className="rounded-md border border-teal-500/35 bg-teal-500/10 px-2 py-1 cursor-pointer">
            −50% / +100%（回本验证）
          </button>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <span className="flex justify-between gap-2">
            <label htmlFor={`${id}-a`}>首日收益 (%)</label> {changedA && '✓'}<output className="font-mono">{a}</output>
          </span>
          <input
            type="range"
            className="mt-2 w-full accent-teal-600"
            min={-50}
            max={50}
            step={1}
            id={`${id}-a`}
            value={a}
            onChange={(e) => {
              setA(e.currentTarget.valueAsNumber);
              setChangedA(true);
              checkDone(true, changedB);
            }}
          />
        </div>
        <div>
          <span className="flex justify-between gap-2">
            <label htmlFor={`${id}-b`}>次日收益 (%)</label> {changedB && '✓'}<output className="font-mono">{b}</output>
          </span>
          <input
            type="range"
            className="mt-2 w-full accent-teal-600"
            min={-50}
            max={100}
            step={0.5}
            id={`${id}-b`}
            value={b}
            onChange={(e) => {
              setB(e.currentTarget.valueAsNumber);
              setChangedB(true);
              checkDone(changedA, true);
            }}
          />
        </div>
      </div>
      <div aria-live="polite" className="rounded-lg bg-teal-500/10 p-4 tabular-nums leading-7">
        算术和 {arith >= 0 ? '+' : ''}{arith.toFixed(2)}% · 期末 {(100 * x).toFixed(3)} 元 · 累计收益 {((x - 1) * 100).toFixed(3)}%
        <br />
        对数和 {log.toFixed(5)} · 几何日均 {((Math.sqrt(x) - 1) * 100).toFixed(3)}%
      </div>
      {(() => {
        const day1 = 100 * (1 + a / 100);
        const day2 = 100 * x;
        const arithEnd = 100 + arith;
        const lo = Math.min(45, day1, day2, arithEnd) - 5;
        const hi = Math.max(155, day1, day2, arithEnd) + 5;
        const y = (v: number) => 12 + ((hi - v) / Math.max(1, hi - lo)) * 76;
        return (
          <svg viewBox="0 0 360 100" className="w-full h-24 rounded-lg bg-slate-50/70 dark:bg-[#0b1017] border border-slate-200 dark:border-slate-800">
            <line x1="36" x2="340" y1={y(100)} y2={y(100)} stroke="#64748b" strokeDasharray="3 3" strokeWidth="1" />
            <line x1="36" y1={y(100)} x2="320" y2={y(arithEnd)} stroke="#94a3b8" strokeDasharray="4 3" strokeWidth="1.5" />
            <polyline fill="none" stroke="#14b8a6" strokeWidth="2.5" points={`36,${y(100)} 178,${y(day1)} 320,${y(day2)}`} />
            <circle cx="36" cy={y(100)} r="3" fill="#64748b" />
            <circle cx="178" cy={y(day1)} r="3.5" fill="#14b8a6" />
            <circle cx="320" cy={y(day2)} r="4" fill={day2 >= 100 ? '#10b981' : '#f43f5e'} />
            <text x="32" y={y(100) + 3} textAnchor="end" className="fill-slate-400 font-mono text-[9px]">100</text>
            <text x="178" y={Math.max(11, y(day1) - 6)} textAnchor="middle" className="fill-teal-600 dark:fill-teal-400 font-mono text-[9px]">D1 {day1.toFixed(1)}</text>
            <text x="320" y={Math.max(11, y(day2) - 6)} textAnchor="end" className="fill-slate-700 dark:fill-slate-200 font-mono text-[9px]">实 {day2.toFixed(1)}</text>
            <text x="320" y={Math.min(96, y(arithEnd) + 10)} textAnchor="end" className="fill-slate-400 font-mono text-[9px]">算术 {arithEnd.toFixed(1)}</text>
          </svg>
        );
      })()}
      <div className="flex items-center justify-between gap-3 text-xs">
        <span>{changedA && changedB ? '已比较全部变量' : `分别调整两日收益或点击上方快捷场景（${Number(changedA) + Number(changedB)}/2）`}</span>
        <button type="button" className="cursor-pointer underline" onClick={() => { setA(10); setB(-10); setChangedA(false); setChangedB(false); }}>
          恢复参数
        </button>
      </div>
    </section>
  );
}
