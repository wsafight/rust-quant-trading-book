import { useState } from 'react';
import { markLabComplete } from '../../lib/progress';
import { study } from '../../lib/trend';

export default function ValidationLab() {
  const [fast, setFast] = useState(2);
  const [slow, setSlow] = useState(5);
  const [revealed, setRevealed] = useState(false);
  const fixed = study();
  return <section className="my-6 grid gap-3 rounded-xl border border-teal-500/40 p-5">
    <label>快线 {fast} 日 <input type="range" min="1" max="3" value={fast} disabled={revealed} onChange={e => setFast(+e.target.value)} /></label>
    <label>慢线 {slow} 日 <input type="range" min="4" max="6" value={slow} disabled={revealed} onChange={e => setSlow(+e.target.value)} /></label>
    <output>候选开发段末值 {study(fast, slow).split.toFixed(3)} · 2/5 基准 {fixed.split.toFixed(3)}</output>
    <button type="button" disabled={revealed} className="cursor-pointer rounded bg-teal-700 p-2 text-white disabled:opacity-60"
      onClick={() => { setRevealed(true); markLabComplete('project-25'); }}>按登记的 2/5 规则揭晓验证结果</button>
    {revealed && <output>基准末值 {fixed.end.toFixed(3)} · 验证收益 {((fixed.end / fixed.split - 1) * 100).toFixed(2)}% · 现金基准 0%</output>}
  </section>;
}
