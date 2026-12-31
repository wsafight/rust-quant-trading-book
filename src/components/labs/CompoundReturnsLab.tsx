import { useState } from 'react';
import { markLabComplete } from '../../lib/progress';

export default function CompoundReturnsLab() {
  const [a, setA] = useState(10);
  const [b, setB] = useState(-10);
  const [changedA, setChangedA] = useState(false);
  const [changedB, setChangedB] = useState(false);

  const checkDone = (na: boolean, nb: boolean) => {
    if (na && nb) markLabComplete('06b-compound-returns');
  };

  const applyPreset = (pa: number, pb: number) => {
    setA(pa);
    setB(pb);
    setChangedA(true);
    setChangedB(true);
    markLabComplete('06b-compound-returns');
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
          <button type="button" onClick={() => applyPreset(20, -16.67)} className="rounded-md border border-teal-500/35 bg-teal-500/10 px-2 py-1 cursor-pointer">
            +20% / −16.67%（回原点）
          </button>
          <button type="button" onClick={() => applyPreset(-50, 50)} className="rounded-md border border-teal-500/35 bg-teal-500/10 px-2 py-1 cursor-pointer">
            −50% / +50%
          </button>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label>
          <span className="flex justify-between gap-2">
            首日收益 (%) {changedA && '✓'}<output className="font-mono">{a}</output>
          </span>
          <input
            type="range"
            className="mt-2 w-full accent-teal-600"
            min={-50}
            max={50}
            step={1}
            value={a}
            onChange={(e) => {
              setA(e.currentTarget.valueAsNumber);
              setChangedA(true);
              checkDone(true, changedB);
            }}
          />
        </label>
        <label>
          <span className="flex justify-between gap-2">
            次日收益 (%) {changedB && '✓'}<output className="font-mono">{b}</output>
          </span>
          <input
            type="range"
            className="mt-2 w-full accent-teal-600"
            min={-50}
            max={50}
            step={0.5}
            value={b}
            onChange={(e) => {
              setB(e.currentTarget.valueAsNumber);
              setChangedB(true);
              checkDone(changedA, true);
            }}
          />
        </label>
      </div>
      <div aria-live="polite" className="rounded-lg bg-teal-500/10 p-4 tabular-nums leading-7">
        算术和 {arith >= 0 ? '+' : ''}{arith.toFixed(2)}% · 期末 {(100 * x).toFixed(3)} 元 · 累计收益 {((x - 1) * 100).toFixed(3)}%
        <br />
        对数和 {log.toFixed(5)} · 几何日均 {((Math.sqrt(x) - 1) * 100).toFixed(3)}%
      </div>
      <div className="flex items-center justify-between gap-3 text-xs">
        <span>{changedA && changedB ? '已比较全部变量' : `分别调整两日收益或点击上方快捷场景（${Number(changedA) + Number(changedB)}/2）`}</span>
        <button type="button" className="cursor-pointer underline" onClick={() => { setA(10); setB(-10); }}>
          恢复参数
        </button>
      </div>
    </section>
  );
}
