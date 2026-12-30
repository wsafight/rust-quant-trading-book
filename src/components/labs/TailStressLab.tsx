import StudyLab from '../ui/StudyLab';
import { markLabComplete } from '../../lib/progress';

export default function TailStressLab() {
  return (
    <StudyLab title="股债共跌压力测试" onComplete={() => markLabComplete('19c-tail-stress')}
      controls={[
        ['股票跌幅 (%)', 0, 60, 25],
        ['债券跌幅 (%)', 0, 30, 8],
        ['退出摩擦 (%)', 0, 5, 1, 0.1],
      ]}>
      {([a, b, c]) => {
        const drop = (0.6 * a + 0.4 * b) / 100;
        const loss = drop + (1 - drop) * c / 100;
        const cap = loss === 0 ? 1 : Math.min(1, 0.1 / loss);
        return <>损失 {(100000 * loss).toFixed(2)} 元 · 损失率 {(100 * loss).toFixed(3)}% · 预算内风险资产上限 {(cap * 100).toFixed(2)}%</>;
      }}
    </StudyLab>
  );
}
