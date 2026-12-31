import StudyLab from '../ui/StudyLab';
import { markLabComplete } from '../../lib/progress';

export default function GridInventoryLab() {
  return (
    <StudyLab title="网格库存压力表" onComplete={() => markLabComplete('18d-grid-inventory')}
      controls={[
        ['终价', 60, 100, 90],
        ['最多持有 (份)', 1, 10, 3],
      ]}>
      {([a, b]) => {
        const n = Math.min(b, Math.floor((100 - a) / 2));
        const cost = n * (99 - n);
        const unrealized = a * n - cost;
        const realized = 2;
        return <>前期网格已实现 +{realized} 元 · 当前库存 {n} 份（成本 {cost} 元） · 浮动盈亏 {unrealized} 元 · 账户合计 {realized + unrealized} 元</>;
      }}
    </StudyLab>
  );
}
