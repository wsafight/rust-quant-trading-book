import StudyLab from '../ui/StudyLab';
import { markLabComplete } from '../../lib/progress';

export default function MovingAverageLab() {
  return (
    <StudyLab title="快慢线决策台（前 4 日收盘固定：100、99、98、101）" onComplete={() => markLabComplete('08c-moving-average-signal')}
      controls={[
        ['第五日收盘', 90, 115, 104],
        ['现有持仓 (手)', 0, 1, 0],
      ]}>
      {([a, b]) => {
        const fast = (101 + a) / 2;
        const slow = (398 + a) / 5;
        const target = Number(fast > slow);
        const delta = target - b;
        return <>快线 {fast.toFixed(2)} · 慢线 {slow.toFixed(2)} · 目标仓位 {target} 手 · 次日{delta === 0 ? '不交易' : delta > 0 ? '买入一手' : '卖出一手'}</>;
      }}
    </StudyLab>
  );
}
