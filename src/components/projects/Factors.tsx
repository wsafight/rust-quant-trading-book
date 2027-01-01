import { useState } from 'react';
import { enhance } from '../../lib/factors';
import { Choice, Delivery, Table, type Sheet } from './Workbook';
export default function Factors() {
  const [value, setValue] = useState(60),
    [tilt, setTilt] = useState(3),
    [bps, setBps] = useState(10);
  const { periods, nav, index } = enhance(value, tilt, bps);
  const settings = `每期用当时可知的盈利收益率、过去三个月涨幅分别从低到高排 1–10 名。综合分 = ${value}% × 盈利收益率名次 + ${100 - value}% × 动量名次。同分按代码升序，每两只一组。每期相对等权指数，Q5 每只超配 ${tilt} 个百分点，Q1 每只低配同样幅度。`;
  const costRule = `从等权出发，按上期漂移权重算买卖绝对权重差之和，乘单边 ${bps} bps。费用按期初本金计算，期末按比例扣除。基准每期等权重置、忽略费用。`;
  const detail: Sheet = {
    title: '每期选股',
    columns: [
      '期',
      '股票',
      '盈利收益率 %',
      '动量 %',
      '分数',
      '组',
      '权重 %',
      '下期 %',
      '超额 bps',
      '买卖量 %',
    ],
    rows: periods.flatMap((p) =>
      p.rows.map((r) => [
        r.period,
        r.name,
        r.yieldPct,
        r.momentum,
        r.score,
        `Q${r.group}`,
        (100 * r.weight).toFixed(1),
        r.next,
        r.contribution,
        (100 * r.trade).toFixed(6),
      ]),
    ),
  };
  const groups: Sheet = {
    title: '各组下期等权毛收益（%）',
    columns: ['期', 'Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q5 − Q1'],
    rows: periods.map((p, i) => [i + 1, ...p.groups, p.groups[4] - p.groups[0]]),
  };
  // Spearman Rank IC with average-rank tie handling per period (aligns with lesson 17B)
  const averageRanks = (vals: number[]) => {
    const order = vals.map((v, idx) => ({ v, idx })).sort((a, b) => a.v - b.v);
    const ranks = Array(vals.length).fill(0);
    for (let i = 0; i < order.length; ) {
      let j = i;
      while (j + 1 < order.length && order[j + 1].v === order[i].v) j++;
      const avg = (i + j) / 2 + 1;
      for (let k = i; k <= j; k++) ranks[order[k].idx] = avg;
      i = j + 1;
    }
    return ranks;
  };
  const rankIc = (rows: typeof periods[number]['rows']) => {
    const rx = averageRanks(rows.map((r) => r.score));
    const ry = averageRanks(rows.map((r) => r.next));
    const mx = rx.reduce((a, b) => a + b, 0) / rx.length;
    const my = ry.reduce((a, b) => a + b, 0) / ry.length;
    let num = 0, vx = 0, vy = 0;
    for (let i = 0; i < rx.length; i++) {
      num += (rx[i] - mx) * (ry[i] - my);
      vx += (rx[i] - mx) ** 2;
      vy += (ry[i] - my) ** 2;
    }
    return vx > 0 && vy > 0 ? num / Math.sqrt(vx * vy) : null;
  };
  const performance: Sheet = {
    title: '超额归因、Rank IC 与净值',
    columns: [
      '期',
      'Rank IC',
      '指数 %',
      '组合毛 %',
      '高组 bps',
      '低组 bps',
      '费用 bps',
      '净超额 bps',
      '组合净值',
      '指数净值',
    ],
    rows: periods.map((p, i) => [
      i + 1,
      (() => {
        const ic = rankIc(p.rows);
        return ic === null ? '—（未定义）' : ic.toFixed(3);
      })(),
      p.benchmark,
      p.gross.toFixed(4),
      p.top,
      p.bottom,
      p.cost.toFixed(4),
      p.active.toFixed(4),
      p.nav.toFixed(6),
      p.index.toFixed(6),
    ]),
  };
  return (
    <>
      <h2>一、从两列原始数据构建分数</h2>
      <div className="controls">
        <Choice label="盈利收益率占比 %" value={value} change={setValue} options={[0, 30, 50, 60, 80, 100]} />
        <Choice label="每股偏离（百分点）" value={tilt} change={setTilt} options={[1, 3, 5, 10]} />
        <Choice label="单边 bps" value={bps} change={setBps} options={[0, 10, 30, 50]} />
      </div>
      <p>{settings} 股价为正，盈利收益率为每股盈利除以股价。下期收益只用于检验。注：上方 96 组参数组合（6 组因子配比决定排序与 Rank IC，4 档偏离与 4 档费率决定仓位与成本）仅用于敏感性探索，切勿据此反推最优权重——真实投研须配合 09/R11 多重检验与样本外保留。</p>
      <Table {...detail} />
      <h2>二、检查五组排序是否稳定</h2>
      <p>各组下期等权毛收益（%）。对比第二期和第一期：高分组有没有反而落后？</p>
      <Table {...groups} />
      <h2>三、拆开超额收益</h2>
      <p>
        {costRule} 表中各股贡献按简化口径「主动偏离 × 个股收益」拆算（因 Q5 超配与 Q1 低配之和为零，各股相加严格等于总毛超额；若要单独衡量单组相对基准的选股贡献，实务常用 Brinson-Fachler 口径 <code>主动偏离 × (个股收益 − 指数收益)</code>）。
      </p>
      <Table {...performance} />
      <Delivery
        project="factors"
        settings={`${settings}\n\n${costRule}`}
        sheets={[detail, groups, performance]}
        checks={[
          ['首期 Q5 合计权重（填百分数）', 20 + 2 * tilt, '两只股票分别在 10% 上加偏离。'],
          [
            '第二期高低组毛收益差（百分点）',
            periods[1].groups[4] - periods[1].groups[0],
            '用 Q5 减 Q1，注意正负号。',
          ],
          [
            '首期扣费后净超额（bps）',
            Number(periods[0].active.toFixed(4)),
            '高组贡献 + 低组贡献 − 双边费用。',
          ],
        ]}
        conclusion={`三期复利后组合与指数累计收益之差为 ${((nav - index) * 100).toFixed(4)} 个百分点。不能直接相加各期超额。样本只有十只合成股票，未控制行业和规模，无法识别独立因子收益。`}
      />
    </>
  );
}
