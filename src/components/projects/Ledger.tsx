import { useState } from 'react';
import { Choice, Delivery, Table, type Sheet } from './Workbook';

// Signed lots; include a retransmission and a conflicting execution ID.
const fills: [string, number, number, number][] = [
  ['A', 10, 100, 2],
  ['B', 10, 102, 2],
  ['C', -15, 104, 3],
  ['A', 10, 100, 2],
  ['B', 10, 103, 2],
  ['D', -8, 102, 2],
];
export function audit(mark: number) {
  let cash = 100000,
    qty = 0,
    avg = 0,
    fees = 0,
    realized = 0;
  const seen = new Map<string, string>();
  return fills.map(([id, lots, price, fee]) => {
    const signature = `${lots}/${price}/${fee}`;
    const status = seen.has(id) ? (seen.get(id) === signature ? '重传忽略' : '冲突隔离') : '入账';
    if (status === '入账') {
      seen.set(id, signature);
      const next = qty + lots;
      if (qty * lots >= 0) avg = (avg * qty + price * lots) / next;
      else {
        realized += Math.sign(qty) * Math.min(Math.abs(qty), Math.abs(lots)) * (price - avg);
        if (next === 0) avg = 0;
        else if (qty * next < 0) avg = price;
      }
      qty = next;
      cash -= lots * price + fee;
      fees += fee;
    }
    const floating = qty * (mark - avg);
    const equity = cash + qty * mark;
    const gap = equity - (100000 + realized + floating - fees);
    return { id, lots, price, fee, status, cash, qty, avg, realized, fees, floating, equity, gap };
  });
}
export default function Ledger() {
  const [mark, setMark] = useState(100);
  const [count, setCount] = useState(0);
  const rows = audit(mark).slice(0, count);
  const last = rows.at(-1);
  const settings = `初始现金 100000 元，空仓。买入为正，卖出为负，费用单列。统一标记价 ${mark} 元。`;
  const sheet: Sheet = {
    title: '逐笔对账（元 / 份）',
    columns: [
      '回报',
      '数量',
      '成交价',
      '本笔费用',
      '处理',
      '现金',
      '持仓',
      '均价',
      '已实现',
      '累计费',
      '浮盈',
      '权益',
      '差额',
    ],
    rows: rows.map((r) => Object.values(r)),
  };
  return (
    <>
      <h2>一、接收成交，识别不应入账的行</h2>
      <p>
        {settings} 同号同内容只记一次；同号不同内容交人工复核。本例继续回放后续独立成交，不代表可以恢复下单。
      </p>
      <div className="controls">
        {count < fills.length && (
          <button className="action" onClick={() => setCount(count + 1)}>
            接收 {fills[count][0]}：{fills[count][1]} @ {fills[count][2]}，费用 {fills[count][3]}
          </button>
        )}
        <button
          onClick={() => {
            setCount(0);
            setMark(100);
          }}
        >
          从头回放
        </button>
      </div>
      <Table {...sheet} />
      <h2>二、改变标记价，检查两条路径</h2>
      <p>差额 = 现金 + 持仓 × 标记价 −（初始现金 + 已实现 + 浮盈 − 累计费）。反手时只对旧仓结算价差。</p>
      <div className="controls">
        <Choice label="标记价（元）" value={mark} options={[100, 102, 106]} change={setMark} />
        <span role="status">
          进度 {count}/{fills.length} · 当前权益 {last?.equity ?? 100000} 元
        </span>
      </div>
      {last && count === fills.length && (
        <Delivery
          project="ledger"
          settings={settings}
          sheets={[sheet]}
          checks={[
            ['重传和冲突共拦下多少元重复或可疑费用', 4, '把未入账两行的费用相加。'],
            ['D 反手后累计已实现价差（元）', last.realized, 'C 平 15 份，D 只平 5 份，旧仓均价都是 101。'],
            ['期末净盈亏（元，带正负号）', last.equity - 100000, '用最后权益减初始现金，勿重复扣费。'],
          ]}
          conclusion={`全表最大绝对差额 ${Math.max(...rows.map((r) => Math.abs(r.gap)))} 元；期末空头 ${-last.qty} 份，价格每升 1 元，权益减少 ${-last.qty} 元。仍需向外部核实 B 的冲突。`}
        />
      )}
    </>
  );
}
