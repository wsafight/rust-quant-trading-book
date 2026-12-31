import StudyLab from '../ui/StudyLab';
import { markLabComplete } from '../../lib/progress';

export default function CallSpreadLab() {
  return (
    <StudyLab title="双腿到期损益（买 K₁=100 看涨，卖 K₂=110 看涨）" onComplete={() => markLabComplete('20c-vertical-call-spread')}
      controls={[
        ['标的到期价', 80, 130, 106],
        ['净支出', 1, 9, 3, 0.5],
      ]}>
      {([a, b]) => {
        const pnl = Math.max(0, a - 100) - Math.max(0, a - 110) - b;
        return <>净损益 {pnl.toFixed(2)} · 平衡点 {100 + b} · 最大亏损 {b} · 最大收益 {10 - b}</>;
      }}
    </StudyLab>
  );
}
