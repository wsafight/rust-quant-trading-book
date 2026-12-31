import StudyLab from '../ui/StudyLab';
import { markLabComplete } from '../../lib/progress';

export default function WalkForwardLab() {
  return (
    <StudyLab title="滚动时间窗切分" onComplete={() => markLabComplete('09b-walk-forward')}
      controls={[
        ['验证起点 V', 10, 40, 15],
        ['标签跨度 h', 1, 7, 3],
      ]}>
      {([a, b]) => {
        const purgeText = b === 1 ? `排除第 ${a - 1} 日` : `排除 ${a - b}–${a - 1}`;
        return <>训练决策日 1–{a - b - 1} · {purgeText} · 验证 {a}–{a + 4}<br />最后一条训练标签截止第 {a - 1} 日。</>;
      }}
    </StudyLab>
  );
}
