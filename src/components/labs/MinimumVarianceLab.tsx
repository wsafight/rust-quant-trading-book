import StudyLab from '../ui/StudyLab';
import { markLabComplete } from '../../lib/progress';

export default function MinimumVarianceLab() {
  return (
    <StudyLab title="两资产最小方差（固定资产 A 年化波动 = 10%）" onComplete={() => markLabComplete('19d-minimum-variance')}
      controls={[
        ['B 年化波动 (%)', 10, 40, 20],
        ['相关系数', -1, 1, 0, 0.05],
      ]}>
      {([a, b]) => {
        const cov = 10 * a * b;
        const denom = 100 + a * a - 2 * cov;
        if (denom <= 1e-10) return <>收益差没有波动，权重不唯一。</>;
        const w = (a * a - cov) / denom;
        return <>A 无约束 {(w * 100).toFixed(2)}% · 只做多 {(Math.max(0, Math.min(1, w)) * 100).toFixed(2)}% · 逆波动率 {(100 * a / (10 + a)).toFixed(2)}%</>;
      }}
    </StudyLab>
  );
}
