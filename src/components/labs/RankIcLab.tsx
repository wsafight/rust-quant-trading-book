import StudyLab from '../ui/StudyLab';
import { markLabComplete } from '../../lib/progress';

export default function RankIcLab() {
  return (
    <StudyLab title="排名相关实验" onComplete={() => markLabComplete('17b-signal-validation')}
      controls={[
        ['对调的第一名次', 1, 5, 1],
        ['对调的第二名次', 1, 5, 5],
      ]}>
      {([a, b]) => {
        const ranks = [1, 2, 3, 4, 5];
        [ranks[a - 1], ranks[b - 1]] = [b, a];
        const sum = ranks.reduce((s, rank, i) => s + (rank - i - 1) ** 2, 0);
        return <>收益排名 {ranks.join('、')} · 平方差和 {sum} · Rank IC {(1 - sum / 20).toFixed(2)}</>;
      }}
    </StudyLab>
  );
}
