import StudyLab from '../ui/StudyLab';
import { markLabComplete } from '../../lib/progress';

export default function MomentumRankingLab() {
  return (
    <StudyLab title="动量排名对比（基准三股：A −4%、B −8%、C −12%）" onComplete={() => markLabComplete('18e-momentum-ranking')}
      controls={[
        ['整体市场平移 (百分点)', -10, 20, 0],
        ['资产 B 额外变化 (百分点)', -8, 12, 0],
      ]}>
      {([a, b]) => {
        const r = [a - 4, a - 8 + b, a - 12];
        const positive = r.flatMap((x, i) => x > 0 ? ['ABC'[i]] : []);
        return <>A/B/C：{r.join('%、')}% · 横截面第一：{'ABC'[r.indexOf(Math.max(...r))]}<br />正动量：{positive.join('、') || '无，持现金'}</>;
      }}
    </StudyLab>
  );
}
