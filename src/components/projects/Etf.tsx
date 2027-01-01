import { useState } from 'react';
import { assets, vol, drift, shocks, volatility, riskContributions, optimize, rebalance } from '../../lib/etf';
import { Choice, Delivery, Table, type Sheet } from './Workbook';
export default function Etf() {
  const [rho, setRho] = useState(0.15),
    [cap, setCap] = useState(60),
    [band, setBand] = useState(3),
    [bps, setBps] = useState(10);
  const [shock, setShock] = useState<keyof typeof shocks>('股债同跌');
  const [method, setMethod] = useState('');
  // Water-filling proportional inverse-volatility risk parity under single-asset cap, then largest-remainder integer rounding.
  const invRaw = vol.map((v) => 1 / v);
  const invWater = Array(vol.length).fill(0);
  const free = vol.map((_, idx) => idx);
  let remaining = 100;
  while (free.length > 0 && remaining > 1e-12) {
    const freeSum = free.reduce((s, idx) => s + invRaw[idx], 0);
    const cappedNow: number[] = [];
    for (const idx of free) {
      const share = (invRaw[idx] / freeSum) * remaining;
      if (share > cap + 1e-12) cappedNow.push(idx);
    }
    if (cappedNow.length === 0) {
      for (const idx of free) invWater[idx] = (invRaw[idx] / freeSum) * remaining;
      remaining = 0;
      break;
    }
    for (const idx of cappedNow) {
      invWater[idx] = cap;
      remaining -= cap;
    }
    for (let i = free.length - 1; i >= 0; i--) {
      if (cappedNow.includes(free[i])) free.splice(i, 1);
    }
  }
  const invFloored = invWater.map((v) => Math.min(cap, Math.floor(v)));
  let invRem = 100 - invFloored.reduce((a, b) => a + b, 0);
  const invOrder = invWater
    .map((v, idx) => ({ idx, frac: v - invFloored[idx] }))
    .sort((a, b) => b.frac - a.frac || a.idx - b.idx);
  for (const item of invOrder) {
    if (invRem > 0 && invFloored[item.idx] < cap) {
      invFloored[item.idx] += 1;
      invRem -= 1;
    }
  }
  const uncappedInv = invRaw.map((r) => (r / invRaw.reduce((a, b) => a + b, 0)) * 100);
  const invCapped = uncappedInv.some((w) => w > cap + 1e-9);
  const plans = [
    { name: '固定配比', weights: [40, 40, 20] },
    { name: '网格最小方差', weights: optimize(rho, cap) },
    { name: '逆波动率风险平价', weights: invFloored },
  ];
  const weights = plans.find((p) => p.name === method)?.weights;
  const settings = `初始 100000 元，忽略建仓费，允许分数份额。股、债、金年化波动率依次为 ${vol.join('%、')}%。共同相关系数 ${rho}。每项上限 ${cap}%，只做多（其中「网格最小方差」按 5 个百分点枚举满仓方案，「逆波动率风险平价」按 1% 取整并水填充截断）。`;
  const rules = `采用${method}，任一偏离严格超过 ${band} 个百分点则全部回到目标。买卖各 ${bps} bps。用扣费后余额乘目标比例，反复重算费用直到收敛。压力场景：${shock}。`;
  const risk: Sheet = {
    title: '配置、风险贡献与预期年化波动（%）',
    columns: ['方案', '股票', '债券', '黄金', '给定相关性', '相关性 0.95', '股/债/金风险贡献 %'],
    rows: plans.map((p) => [
      p.name,
      ...p.weights,
      volatility(p.weights, rho).toFixed(4),
      volatility(p.weights, 0.95).toFixed(4),
      riskContributions(p.weights, rho)
        .map((rc) => rc.toFixed(1))
        .join(' / '),
    ]),
  };
  const result = weights && rebalance(weights, band, bps, shock);
  const sheet: Sheet = {
    title: '漂移、调仓和冲击（元）',
    columns: ['资产', '涨跌 %', '市值', '偏离百分点', '买入为正', '冲击 %', '压力损益'],
    rows: result
      ? assets.map((name, i) => [
          name,
          drift[i],
          result.current[i].toFixed(2),
          result.deviation[i].toFixed(4),
          result.trades[i].toFixed(4),
          shocks[shock][i],
          result.pnl[i].toFixed(4),
        ])
      : [],
  };
  return (
    <>
      <h2>一、在上限内寻找低波动配置</h2>
      <p>{settings} 下表以百分数表示权重与年化波动，倒数第二列将相关性固定到 0.95，最后一列按当前相关性计算风险贡献。最低波动不意味着最高收益。</p>
      <div className="controls">
        <Choice label="共同相关系数" options={[-0.2, 0, 0.15, 0.6, 0.95]} value={rho} change={setRho} />
        <Choice label="单项上限 %" options={[40, 50, 60, 75, 100]} value={cap} change={setCap} />
      </div>
      <Table {...risk} />
      {invCapped && (
        <p className="text-xs text-amber-700 dark:text-amber-300">
          注意：当前单项上限 {cap}% 截断了低波债券的原始逆波动率目标权重（约 {uncappedInv[1].toFixed(1)}%），因此「逆波动率风险平价」行实为受限逆波动率配置，各资产风险贡献不再严格均等（见最后一列）。
        </p>
      )}
      <div className="controls">
        {plans.map((p) => (
          <button
            key={p.name}
            aria-pressed={method === p.name}
            className={method === p.name ? 'action' : ''}
            onClick={() => setMethod(p.name)}
          >
            采用{p.name}
          </button>
        ))}
      </div>
      {result && (
        <>
          <h2>二、按偏离决定交易，再施加冲击</h2>
          <p>{rules} 金额展示时取整到指定精度，计算使用未舍入值。</p>
          <div className="controls">
            <Choice label="容忍带（百分点）" value={band} options={[0, 1, 3, 5, 10]} change={setBand} />
            <Choice label="单边 bps" value={bps} options={[0, 5, 10, 50]} change={setBps} />
            <label>
              压力路径
              <select
                className="block"
                value={shock}
                onChange={(e) => setShock(e.target.value as keyof typeof shocks)}
              >
                {Object.keys(shocks).map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
          </div>
          <Table {...sheet} />
          <p>
            {result.trigger ? '触发再平衡' : '未触发，维持原仓'}。费用 {result.fee.toFixed(4)} 元，冲击前余额{' '}
            {result.net.toFixed(4)} 元。
          </p>
          <Delivery
            project="etf"
            settings={`${settings}\n\n${rules} 交易费 ${result.fee.toFixed(4)} 元，冲击前余额 ${result.net.toFixed(4)} 元。`}
            sheets={[risk, sheet]}
            checks={[
              ['网格解中债券的目标权重（填百分数）', plans[1].weights[1], '读取最小方差行，不是固定配比行。'],
              ['再平衡前的总市值（元）', Math.round(result.balance), '相加三项漂移后的市值，先不扣费。'],
              [
                '压力后资产合计（元，四舍五入 / .5 向上取整至整数）',
                Math.round(result.end),
                '用冲击前余额加上三项压力损益，按标准半数向上取整。',
              ],
            ]}
            conclusion={`压力后资产 ${result.end.toFixed(2)} 元。损益基于实际调仓后的金额；给定冲击不是概率预测，未模拟折溢价、流动性或税费。`}
          />
        </>
      )}
    </>
  );
}
