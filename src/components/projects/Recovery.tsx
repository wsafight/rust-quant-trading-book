import { useState } from 'react';
import { Delivery, Table, type Sheet } from './Workbook';

const incidentActions = ['注入断档与撤单超时', '探测新单'] as const;
// Intentionally shuffled recovery actions so learners must determine the safe sequence themselves.
const recoveryActions = [
  '拉取快照并续接',
  '补记遗漏成交',
  '解除急停',
  '查询撤单终态',
  '模拟重启',
  '核对余额与仓位',
] as const;
const actions = [...incidentActions, ...recoveryActions] as const;
type Action = (typeof actions)[number];
const phases = ['运行', '故障锁定', '等待查单', '待补成交', '等待核账', '行情失效', '等待解锁', '已恢复'];
const settings =
  '初始现金 1000 元。买单 10 份 @ 100，本地已成交 4 份。假设无费用、无其他订单。探测仅检查准入，不实际成交。';
export function replay(actions: Action[]) {
  let phase = 0,
    qty = 4,
    rejected = 0,
    accepted = false;
  const rows = actions.map((action, i) => {
    let result = '操作无效，请检查恢复顺序';
    if (action === '注入断档与撤单超时') {
      phase = 1;
      accepted = false;
      rejected = 0;
      result = '41 → 44，冻结开仓；余量终态未知';
    } else if (action === '探测新单') {
      if (phase === 0 || phase === 7) {
        result = '允许（仅探测）';
        accepted = phase === 7;
      } else {
        result = `拒单：${phases[phase]}`;
        rejected++;
      }
    } else if (phase === 1 && action === '模拟重启') {
      phase++;
      result = '从持久化账本恢复，急停保留';
    } else if (phase === 2 && action === '查询撤单终态') {
      phase++;
      result = '场所：累计成交 6，剩余 4 已撤';
    } else if (phase === 3 && action === '补记遗漏成交') {
      result = qty === 4 ? '补入 F2：买 2 @ 100' : 'F2 已入账，不重复扣款';
      qty = 6;
      phase++;
    } else if (phase === 4 && action === '核对余额与仓位' && qty === 6) {
      phase++;
      result = '场所 400 元、6 份、无挂单：一致';
    } else if (phase === 5 && action === '拉取快照并续接') {
      phase++;
      result = '快照 48，收到连续且新鲜的 49';
    } else if (phase === 6 && action === '解除急停') {
      phase++;
      result = '人工确认通过';
    }
    return [i + 1, action, result, phases[phase], qty, 1000 - qty * 100];
  });
  return { phase, rows, rejected, accepted };
}
export default function Recovery() {
  const [log, setLog] = useState<Action[]>([]);
  const { phase, rows, rejected, accepted } = replay(log);
  const lastInjectIndex = log.lastIndexOf('注入断档与撤单超时');
  const deliveryKey = `${lastInjectIndex}-${rejected}`;
  const sheet: Sheet = {
    title: '操作时间线',
    columns: ['步', '动作', '处理结果', '状态', '本地持仓', '本地现金'],
    rows,
  };
  return (
    <>
      <h2>一、制造事故，保留一次拒单证据</h2>
      <p>{settings} 注入故障后先探测新单，再模拟重启。撤单请求没有得到确认前，按剩余数量可能全成预留额度。</p>
      <h2>二、恢复后再发探测单</h2>
      <p>
        查明撤单终态、补成交、核账、恢复行情，最后解锁。顺序错误也会写入时间线。再次注入会让本轮恢复失效。
      </p>
      <div className="space-y-3 my-4">
        <div className="controls">
          <span className="text-xs font-semibold text-slate-500">故障与探测：</span>
          {incidentActions.map((a) => (
            <button className={a === '探测新单' ? 'action' : ''} key={a} onClick={() => setLog([...log, a])}>
              {a}
            </button>
          ))}
          <button onClick={() => setLog([])}>重置演练</button>
        </div>
        <div className="controls">
          <span className="text-xs font-semibold text-slate-500">恢复动作（请按安全次序点击）：</span>
          {recoveryActions.map((a) => (
            <button key={a} onClick={() => setLog([...log, a])}>
              {a}
            </button>
          ))}
        </div>
      </div>
      <strong role="status">
        {phases[phase]} · 本轮拒单 {rejected} 次 · {rows.at(-1)?.[2] ?? '等待注入故障'}
      </strong>
      <Table {...sheet} rows={[...rows].reverse()} />
      {accepted && !rejected && <p>缺少锁定期间的拒单证据，请再次注入并在解锁前探测。</p>}
      {accepted && rejected > 0 && (
        <Delivery
          key={deliveryKey}
          project="recovery"
          settings={settings}
          sheets={[sheet]}
          checks={[
            ['第一次撤单超时，最多还可能成交多少份', 6, '用原委托量减去本地已知成交量。'],
            ['首次补记后相对初次重启前现金减少多少元', 200, '查单累计成交量减首次本地数量，再乘价格。'],
            ['最近一次故障以来实际拒绝了几次探测', rejected, '只数最后一次注入之后的拒单，不计无效操作。'],
          ]}
          conclusion="最后一次故障期间有拒单，账实与行情检查通过后探测获准。该时间线只验证给定的模拟状态，不验证真实网络或场所可用性。"
        />
      )}
    </>
  );
}
