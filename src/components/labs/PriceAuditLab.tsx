import { useState } from 'react';
import { markLabComplete } from '../../lib/progress';
import { closes, parseCloses } from '../../lib/trend';

export default function PriceAuditLab() {
  const [mode, setMode] = useState('原始');
  const [seen, setSeen] = useState<string[]>([]);
  const rows = closes.map((p, i) => `${i + 1},${p}`);
  if (mode === '缺行') rows.splice(3, 1);
  if (mode === '重号') rows[3] = rows[2];
  if (mode === '零价') rows[3] = '4,0';
  let status: string;
  try {
    const data = parseCloses(['day,close', ...rows].join('\n'));
    status = data.length === 24 ? '通过：24 个连续交易日' : `拒绝：样本仅 ${data.length} 行（预期 24 行）`;
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    const m = msg.match(/row (\d+)/);
    status = m ? `拒绝：第 ${m[1]} 条记录不满足契约（${msg}）` : `拒绝：输入不满足数据契约（${msg}）`;
  }
  return <section className="my-6 rounded-xl border border-teal-500/40 p-4">
    {['原始', '缺行', '重号', '零价'].map(label => <button type="button" key={label}
      className="m-1 cursor-pointer rounded border px-3 py-1 aria-pressed:bg-teal-500/20"
      aria-pressed={label === mode} onClick={() => {
        setMode(label);
        if (label !== '原始' && !seen.includes(label)) setSeen([...seen, label]);
        if (label === '原始' && seen.length === 3) markLabComplete('project-23');
      }}>{label}</button>)}
    <pre>{rows.slice(0, 5).join('\n')}</pre>
    <output>{status} · 已检查 {seen.length}/3 种异常；最后切回原始。</output>
  </section>;
}
