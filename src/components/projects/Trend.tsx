import { useState } from 'react';
import { paths, study, type PathName } from '../../lib/trend';
import { Choice, Delivery, Table, type Sheet } from './Workbook';

const names = Object.keys(paths) as PathName[];
export default function Trend() {
  const [path, setPath] = useState(names[0]);
  const [fast, setFast] = useState(2),
    [slow, setSlow] = useState(5);
  const [lag, setLag] = useState(1),
    [bps, setBps] = useState(10);
  const [frozen, setFrozen] = useState(false);
  const [revealCountByPath, setRevealCountByPath] = useState<Record<string, number>>({});
  const revealCount = revealCountByPath[path] ?? 0;
  const result = study(fast, slow, bps, lag, path);
  const half = result.log.length / 2;
  const devFills = result.log.slice(0, half).filter((r) => r.change !== 0).length;
  const delta = Number((result.end - result.split).toFixed(4));
  const settings = `${path}；初始 1000 元。收盘快线 ${fast} 日严格高于慢线 ${slow} 日则目标 1 份，否则 0；延迟 ${lag} 个交易日收盘执行，单边 ${bps} bps。第 ${half} 日收盘切分，延续仓位，不强平。本路径样本外已揭晓 ${revealCount} 次${revealCount > 1 ? '（已超出一次性保留验证，存在数据窥探风险，仅作探索记录）' : ''}。`;
  const sheet: Sheet = {
    title: '逐日回放',
    columns: ['日', '收盘', '成交量（有符号）', '费用', '权益', '回撤 %'],
    rows: result.log
      .slice(0, frozen ? undefined : half)
      .map((r) => [r.day, r.close, r.change, r.fee, r.equity, (100 * r.drawdown).toFixed(4)]),
  };
  return (
    <>
      <h2>一、在前半段选定研究条件</h2>
      <p>
        先用默认基准对照
        Rust，再把执行推迟一天。额外两条合成路径仅用于浏览器压力测试。只要看过后半段，重选参数就属于探索，不再是独立验证。
      </p>
      <fieldset disabled={frozen} className="controls disabled:opacity-70">
        <label>
          价格路径
          <select className="block" value={path} onChange={(e) => setPath(e.target.value as PathName)}>
            {names.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <Choice label="快线（日）" options={[1, 2, 3]} value={fast} change={setFast} />
        <Choice label="慢线（日）" options={[4, 5, 6, 8, 12]} value={slow} change={setSlow} />
        <Choice label="延迟（日）" options={[1, 2, 3]} value={lag} change={setLag} />
        <Choice label="单边 bps" options={[0, 5, 10, 20, 50, 100]} value={bps} change={setBps} />
      </fieldset>
      <p>{settings}</p>
      <Table {...sheet} />
      <h2>二、用零收益现金作对照</h2>
      <p>
        开发段末权益 {result.split} 元（开发段成交 {devFills} 笔）。默认基准若同步使用本地代码仓，可在仓库根目录用{' '}
        <code>pnpm run check:study</code> 与 Rust 逐日核对。
      </p>
      {devFills === 0 && (
        <p className="text-xs text-amber-700 dark:text-amber-300">
          提示：当前慢线（{slow} 日）叠加执行延迟（{lag} 日）使开发段（前 {half} 日）未能触发任何成交，开发段权益恒等于初始现金 1000 元，请留意样本窗口是否过短。
        </p>
      )}
      <button
        className="action my-4"
        onClick={() => {
          if (!frozen) {
            setRevealCountByPath((prev) => ({ ...prev, [path]: (prev[path] ?? 0) + 1 }));
          }
          setFrozen(!frozen);
        }}
      >
        {frozen ? '返回探索（清除本次验收）' : '冻结并揭晓后半段'}
      </button>
      {revealCount > 1 && (
        <p className="text-amber-700 dark:text-amber-300 text-xs">
          ⚠ 科研纪律提示：当前路径后半段已累计揭晓 {revealCount} 次。看过后半段后再改参属于样本内探索，导出报告将如实记录揭晓次数。
        </p>
      )}
      {frozen && (
        <>
          <p>
            末值 {result.end} 元，全程费用 {result.fees} 元，最大回撤 {(result.maxDrawdown * 100).toFixed(4)}
            %。
          </p>
          <Delivery
            project="trend"
            settings={settings}
            sheets={[sheet]}
            checks={[
              ['全程成交次数（单边计）', result.fills.length, '逐行数有符号成交量非零的日子。'],
              [
                '全程零费末值（元）',
                study(fast, slow, 0, lag, path).end,
                '目标数量不受费用影响，加回所有费用。',
              ],
              ['后半段净变动（元，保留正负号）', delta, '用末值减开发段末权益，不是减初始现金。'],
            ]}
            conclusion={`全程成交费 ${result.fees} 元。后半段收益 ${((100 * delta) / result.split).toFixed(4)}%，${delta > 0 ? '跑赢' : delta === 0 ? '持平于' : '跑输'}现金。全程最大回撤 ${(result.maxDrawdown * 100).toFixed(4)}%。合成样本不能证明未来有效，也没有模拟冲击或无法成交。`}
          />
        </>
      )}
    </>
  );
}
