import StudyLab from '../ui/StudyLab';
import { markLabComplete } from '../../lib/progress';

export default function RebalanceLab() {
  return (
    <StudyLab title="股债再平衡台" onComplete={() => markLabComplete('19b-portfolio-rebalance')}
      controls={[
        ['股票涨跌 (%)', -50, 50, 20],
        ['容忍带 (百分点)', 0, 10, 3, 0.5],
      ]}>
      {([a, b]) => {
        const stock = 60000 * (1 + a / 100);
        const total = stock + 40000;
        const weight = stock / total * 100;
        const trade = Math.abs(weight - 60) > b + 1e-10 ? stock - total * 0.6 : 0;
        return <>股票权重 {weight.toFixed(2)}% · {trade === 0 ? '不调仓' : `${trade > 0 ? '卖出' : '买入'}股票 ${Math.abs(trade).toFixed(2)} 元`} · 双边费用 {(Math.abs(trade) * 0.002).toFixed(2)} 元</>;
      }}
    </StudyLab>
  );
}
