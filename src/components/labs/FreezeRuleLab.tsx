import { useState } from 'react';
import { markLabComplete } from '../../lib/progress';

export default function FreezeRuleLab() {
  const rules = ['冻结 2 / 5 日均线，下一日收盘执行', '每次换仓付 10 bps，基准为现金', '第 13–24 日只做一次验证，不回选参数'];
  const [checked, setChecked] = useState<string[]>([]);
  return <fieldset className="my-6 rounded-xl border border-teal-500/40 p-5">
    <legend>研究方案登记表 · {checked.length}/3</legend>
    {rules.map(rule => <label key={rule} className="block py-2">
      <input type="checkbox" checked={checked.includes(rule)} onChange={e => {
        const next = e.target.checked ? [...checked, rule] : checked.filter(x => x !== rule);
        setChecked(next);
        if (next.length === rules.length) markLabComplete('project-22');
      }} /> {rule}
    </label>)}
    {checked.length === rules.length && <output>协议 v1 已核对。下一步：检查 24 行数据。</output>}
  </fieldset>;
}
