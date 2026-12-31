import StudyLab from '../ui/StudyLab';
import { markLabComplete } from '../../lib/progress';

export default function ClassifierThresholdLab() {
  return (
    <StudyLab title="分类决策阈值" onComplete={() => markLabComplete('18f-classifier-threshold')}
      controls={[
        ['校准后胜率 (%)', 0, 100, 65],
        ['每次成本 (元)', 0, 1, 0.1, 0.05],
      ]}>
      {([a, b]) => {
        const net = 3 * a / 100 - 2 - b;
        return <>平衡阈值 {((2 + b) * 100 / 3).toFixed(2)}% · 期望 {net.toFixed(2)} 元 · {net > 1e-10 ? '模型期望为正' : '模型期望非正'}</>;
      }}
    </StudyLab>
  );
}
