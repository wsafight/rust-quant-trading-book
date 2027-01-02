import StudyLab from '../ui/StudyLab';
import { useLabCompletion } from '../../lib/useLabCompletion';

export default function MinimumVarianceLab() {
  const complete = useLabCompletion('19d-minimum-variance');
  return (
    <StudyLab title="两资产最小方差（固定资产 A 年化波动 = 10%）" onComplete={complete}
      controls={[
        ['B 年化波动 (%)', 10, 40, 20],
        ['相关系数', -1, 1, 0, 0.05],
      ]}>
      {([a, b]) => {
        const cov = 10 * a * b;
        const denom = 100 + a * a - 2 * cov;
        if (denom <= 1e-10) return <>收益差没有波动，权重不唯一。</>;
        const w = (a * a - cov) / denom;
        const wLong = Math.max(0, Math.min(1, w));
        const wInv = a / (10 + a);
        const portVol = (wa: number) => Math.sqrt(Math.max(0, wa * wa * 100 + (1 - wa) * (1 - wa) * a * a + 2 * wa * (1 - wa) * cov));
        const pts = Array.from({ length: 21 }, (_, idx) => {
          const wa = idx / 20;
          return { wa, vol: portVol(wa) };
        });
        const minV = Math.min(...pts.map(p => p.vol));
        const maxV = Math.max(...pts.map(p => p.vol), minV + 1);
        const toX = (wa: number) => 30 + wa * 310;
        const toY = (vol: number) => 76 - ((vol - minV) / Math.max(0.5, maxV - minV)) * 60;
        const path = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(p.wa).toFixed(1)} ${toY(p.vol).toFixed(1)}`).join(' ');
        return (
          <>
            A 无约束 {(w * 100).toFixed(2)}% · 只做多 {(wLong * 100).toFixed(2)}%（组合波动 {portVol(wLong).toFixed(2)}%） · 逆波动率 {(wInv * 100).toFixed(2)}%（组合波动 {portVol(wInv).toFixed(2)}%）
            <svg viewBox="0 0 366 94" className="mt-3 w-full max-w-md h-24 rounded-lg bg-slate-50/70 dark:bg-[#0b1017] border border-slate-200 dark:border-slate-800 select-none" aria-label="两资产权重与组合波动率曲线">
              <path d={path} fill="none" stroke="#0d9488" strokeWidth="2.2" />
              <circle cx={toX(wLong)} cy={toY(portVol(wLong))} r="4.5" fill="#10b981" stroke="#fff" strokeWidth="1.5" />
              <circle cx={toX(wInv)} cy={toY(portVol(wInv))} r="4" fill="#f59e0b" stroke="#fff" strokeWidth="1.5" />
              <text x="30" y="90" className="fill-slate-400 text-[8px] font-mono">A=0%</text>
              <text x="185" y="90" textAnchor="middle" className="fill-slate-400 text-[8px] font-mono">绿点=最小方差 · 黄点=逆波动率</text>
              <text x="340" y="90" textAnchor="end" className="fill-slate-400 text-[8px] font-mono">A=100%</text>
            </svg>
          </>
        );
      }}
    </StudyLab>
  );
}
