import StudyLab from '../ui/StudyLab';
import { markLabComplete } from '../../lib/progress';

export default function ExpectancyLab() {
  return (
    <StudyLab title="盈亏平衡胜率" onComplete={() => markLabComplete('06c-expectancy')}
      controls={[
        ['胜率 (%)', 0, 100, 90],
        ['单次亏损 (元)', 1, 30, 12],
        ['每次成本 (元)', 0, 1.5, 0.1, 0.05],
      ]}>
      {([a, b, c]) => {
        const net = a / 100 - (1 - a / 100) * b - c;
        const threshold = (b + c) / (1 + b);
        const worstSingle = -(b + c);
        return (
          <>
            单笔期望 {net.toFixed(3)} 元 · 十笔期望 {(net * 10).toFixed(2)} 元 · 单次最坏损失 {worstSingle.toFixed(2)} 元
            <br />
            盈亏平衡胜率 {threshold > 1 ? '超过 100%，不可达' : `${(threshold * 100).toFixed(2)}%`}
          </>
        );
      }}
    </StudyLab>
  );
}
