import StudyLab from '../ui/StudyLab';
import { markLabComplete } from '../../lib/progress';

export default function ExpectancyLab() {
  return (
    <StudyLab title="盈亏平衡胜率（固定单次盈利 G = 1 元）" onComplete={() => markLabComplete('06c-expectancy')}
      controls={[
        ['胜率 (%)', 0, 100, 90],
        ['单次平均亏损 L (元)', 1, 30, 12],
        ['每次成本 (元)', 0, 1.5, 0.1, 0.05],
      ]}>
      {([a, b, c]) => {
        const net = a / 100 - (1 - a / 100) * b - c;
        const threshold = (b + c) / (1 + b);
        const singleLossNet = -(b + c);
        return (
          <>
            单笔净期望 {net.toFixed(3)} 元 · 十笔期望 {(net * 10).toFixed(2)} 元 · 亏损笔含费净亏 {singleLossNet.toFixed(2)} 元（注：实盘极端尾部可能更大）
            <br />
            盈亏平衡胜率 {threshold > 1 ? '超过 100%，不可达' : `${(threshold * 100).toFixed(2)}%`}
          </>
        );
      }}
    </StudyLab>
  );
}
