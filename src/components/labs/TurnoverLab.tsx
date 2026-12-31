import StudyLab from '../ui/StudyLab';
import { markLabComplete } from '../../lib/progress';

export default function TurnoverLab() {
  return (
    <StudyLab title="换手与成本预算" onComplete={() => markLabComplete('08d-execution-costs')}
      controls={[
        ['毛优势 (bps)', -5, 30, 8],
        ['绝对换手 (%)', 0, 300, 40, 5],
        ['单边成本 (bps)', 0, 50, 10],
      ]}>
      {([a, b, c]) => {
        const cost = b * c / 100;
        const threshold = b === 0
          ? (a >= 0 ? '零换手（无交易成本拖累）' : '毛优势为负，无可用阈值')
          : a >= 0
            ? `${(100 * a / b).toFixed(2)} bps`
            : '毛优势为负，无可用阈值';
        return <>10 万元账户成本 {(cost * 10).toFixed(2)} 元 · 净收益 {(a - cost).toFixed(2)} bps<br />盈亏平衡单边成本：{threshold}</>;
      }}
    </StudyLab>
  );
}
