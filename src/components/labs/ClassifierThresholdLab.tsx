import StudyLab from '../ui/StudyLab';
import { markLabComplete } from '../../lib/progress';

export default function ClassifierThresholdLab() {
  return (
    <StudyLab title="分类决策阈值（固定判对盈利 1 元）" onComplete={() => markLabComplete('18f-classifier-threshold')}
      controls={[
        ['校准后胜率 (%)', 0, 100, 65],
        ['错判损失 (元)', 0.5, 5, 2, 0.5],
        ['每次成本 (元)', 0, 1, 0.1, 0.05],
      ]}>
      {([a, b, c]) => {
        const p = a / 100;
        const net = p * 1 - (1 - p) * b - c;
        const threshold = ((b + c) / (1 + b)) * 100;
        return (
          <>
            平衡阈值 {threshold > 100 ? '超过 100%（不可达）' : `${threshold.toFixed(2)}%`} · 单笔期望 {net.toFixed(2)} 元 ·{' '}
            {net > 1e-10 ? '模型期望为正' : '模型期望非正'}
          </>
        );
      }}
    </StudyLab>
  );
}
