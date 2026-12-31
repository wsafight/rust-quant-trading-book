import StudyLab from '../ui/StudyLab';
import { markLabComplete } from '../../lib/progress';

export default function CompoundReturnsLab() {
  return (
    <StudyLab title="两日复利计算器（初始本金 100 元）" onComplete={() => markLabComplete('06b-compound-returns')}
      controls={[
        ['首日收益 (%)', -50, 50, 10, 1],
        ['次日收益 (%)', -50, 50, -10, 0.01],
      ]}>
      {([a, b]) => {
        const arith = a + b;
        const x = (1 + a / 100) * (1 + b / 100);
        const log = Math.log1p(a / 100) + Math.log1p(b / 100);
        return (
          <>
            算术和 {arith >= 0 ? '+' : ''}{arith.toFixed(2)}% · 期末 {(100 * x).toFixed(3)} 元 · 累计收益 {((x - 1) * 100).toFixed(3)}%
            <br />
            对数和 {log.toFixed(5)} · 几何日均 {((Math.sqrt(x) - 1) * 100).toFixed(3)}%
          </>
        );
      }}
    </StudyLab>
  );
}
