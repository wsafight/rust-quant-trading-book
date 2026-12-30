import StudyLab from '../ui/StudyLab';
import { markLabComplete } from '../../lib/progress';

export default function MeanIntervalLab() {
  return (
    <StudyLab title="超额收益区间估算" onComplete={() => markLabComplete('09c-benchmark-uncertainty')}
      controls={[
        ['月均超额 (百分点)', -2, 2, 0.3, 0.05],
        ['月跟踪误差 (百分点)', 0.5, 5, 1.5, 0.1],
        ['月数', 24, 240, 36, 12],
      ]}>
      {([a, b, c]) => {
        const band = 1.96 * b / Math.sqrt(c);
        return <>均值区间 [{(a - band).toFixed(2)}, {(a + band).toFixed(2)}] 个百分点 · {Math.abs(a) <= band ? '包含零' : '不包含零'}（独立样本正态近似）</>;
      }}
    </StudyLab>
  );
}
