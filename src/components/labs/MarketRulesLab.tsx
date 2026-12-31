import { useMemo, useState } from 'react';
import { markLabComplete } from '../../lib/progress';

const PRINCIPAL = 100_000;

interface MarketOutcome {
  id: string;
  name: string;
  tags: string[];
  accent: string;
  canExitSameDay: boolean;
  headline: string;
  lossOrCostYuan: number;
  detail: string;
  frictionNote: string;
}

export default function MarketRulesLab() {
  const [scenario, setScenario] = useState<'crash' | 'active'>('crash');
  const [dropPct, setDropPct] = useState<number>(12);
  const [stopLossPct, setStopLossPct] = useState<number>(5);
  const [dailyRoundTrips, setDailyRoundTrips] = useState<number>(4);

  const touch = () => markLabComplete('00e-market-rules');

  const outcomes = useMemo<MarketOutcome[]>(() => {
    if (scenario === 'crash') {
      // A 股主板涨跌停 ±10%，连续两日跌停复利极限为 1 - 0.9 * 0.9 = 19.0%（绝非简单相加 20%）
      const aStockNextDayDrop = Math.min(19, dropPct + (dropPct >= 10 ? 3.5 : 1.0));
      const aStockLoss = PRINCIPAL * (aStockNextDayDrop / 100) + PRINCIPAL * 0.00082; // comm 3bps + stamp 5bps + transfer 0.2bps
      const etfNextDayDrop = Math.min(18, dropPct + (dropPct >= 10 ? 2.5 : 0.8));
      const etfLoss = PRINCIPAL * (etfNextDayDrop / 100) + PRINCIPAL * 0.0002;
      const usSlippage = dropPct >= 15 ? 0.6 : 0.2;
      const usEffective = Math.min(dropPct, stopLossPct + usSlippage);
      const usActualSlip = Math.max(0, usEffective - stopLossPct);
      const usLoss = PRINCIPAL * (usEffective / 100) + PRINCIPAL * 0.0002;
      const cryptoSlippage = dropPct >= 15 ? 1.1 : 0.45;
      const cryptoEffective = Math.min(dropPct, stopLossPct + cryptoSlippage);
      const cryptoActualSlip = Math.max(0, cryptoEffective - stopLossPct);
      const cryptoLoss = PRINCIPAL * (cryptoEffective / 100) + PRINCIPAL * 0.0016;

      return [
        {
          id: 'a-share',
          name: 'A 股主板个股',
          tags: ['T+1 锁仓', '±10% 涨跌停', '卖出印花税 5 bps'],
          accent: 'border-rose-500/35 bg-rose-500/5',
          canExitSameDay: false,
          headline:
            dropPct >= 10
              ? `当天卖不掉 + 封死跌停！预计亏约 ¥${Math.round(aStockLoss).toLocaleString()}`
              : `当天卖不掉（T+1），被迫过夜亏约 ¥${Math.round(aStockLoss).toLocaleString()}`,
          lossOrCostYuan: aStockLoss,
          detail:
            dropPct >= 10
              ? `假设冲击达到 10% 后封住跌停板，即便你设了 -${stopLossPct}% 止损也根本卖不出去；次日集合竞价往往继续低开（模拟总跌 -${aStockNextDayDrop.toFixed(1)}%），再扣卖出印花税和佣金。`
              : dropPct < stopLossPct
                ? `假设当日冲击（-${dropPct}%）尚未触及 -${stopLossPct}% 止损线，但受 T+1 限制当天无法主动离场，仍需承担次日开盘低开风险（模拟总跌 -${aStockNextDayDrop.toFixed(1)}%）。`
                : `上午刚买完受 T+1 限制当天不能卖出，只能眼睁睁看着价格跌破 -${stopLossPct}% 止损线，次日开盘才能砍仓（模拟总跌 -${aStockNextDayDrop.toFixed(1)}%）。`,
          frictionNote: '策略启示：A 股个股绝不能假设盘中可以随时无痛日内止损。',
        },
        {
          id: 'cn-etf',
          name: 'A 股股票型 ETF',
          tags: ['股票 ETF 为 T+1', '±10% 涨跌停', '免印花税'],
          accent: 'border-amber-500/35 bg-amber-500/5',
          canExitSameDay: false,
          headline: `免印花税但仍 T+1，预计亏约 ¥${Math.round(etfLoss).toLocaleString()}`,
          lossOrCostYuan: etfLoss,
          detail: `买一篮子股票不易单只踩雷（模拟次日低开总跌 -${etfNextDayDrop.toFixed(1)}%，较单只个股的 -${aStockNextDayDrop.toFixed(1)}% 更温和，且免 5 bps 卖出印花税，叠加佣金与过户费差异总税费差约 ¥${Math.round(PRINCIPAL * 0.00062)}，其中纯印花税差 ¥50）；但境内股票类 ETF 同样实行 T+1（注：跨境/债券/黄金/货币 ETF 支持 T+0）。`,
          frictionNote: '策略启示：想在 A 股做日内回转，需分清哪些 ETF 支持 T+0。',
        },
        {
          id: 'us-stock',
          name: '美股现货',
          tags: ['T+0 当日可卖', '无涨跌停', '有隔夜跳空'],
          accent: 'border-sky-500/35 bg-sky-500/5',
          canExitSameDay: true,
          headline: `假设按模拟退出价结算，亏约 ¥${Math.round(usLoss).toLocaleString()}`,
          lossOrCostYuan: usLoss,
          detail:
            dropPct < stopLossPct
              ? '未触发止损，按期末价模拟卖出。'
              : usActualSlip <= 0
                ? `当日最大跌幅恰好触及 -${stopLossPct}% 止损线，按模拟退出价 -${usEffective.toFixed(1)}% 结算（若行情继续下穿仍需承受瞬时滑点）。`
                : `假设在交易时段内跌到 -${stopLossPct}% 时立刻触发卖出（叠加约 ${usActualSlip.toFixed(1)}% 有效滑点，实际亏 -${usEffective.toFixed(1)}%），避开后续跌幅。`,
          frictionNote: '隐藏坑点：若利空发生在盘后/休市，次日开盘可能直接跳空低开跳过你的止损价；日内权限还要查券商账户规则。',
        },
        {
          id: 'crypto',
          name: '加密现货（7×24）',
          tags: ['T+0 随时买卖', '无涨跌停', '凌晨也会暴跌'],
          accent: 'border-emerald-500/35 bg-emerald-500/5',
          canExitSameDay: true,
          headline: `模拟退出（含滑点），亏约 ¥${Math.round(cryptoLoss).toLocaleString()}`,
          lossOrCostYuan: cryptoLoss,
          detail:
            dropPct < stopLossPct
              ? '未触发止损，按期末价模拟卖出。'
              : cryptoActualSlip <= 0
                ? `当日最大跌幅恰好触及 -${stopLossPct}% 止损线，按 -${cryptoEffective.toFixed(1)}% 结算并另扣约 16 bps 来回吃单费（8 bps/边）。`
                : `假设全年无休不存在“隔夜停盘”，触发 -${stopLossPct}% 止损后立即平仓（叠加约 ${cryptoActualSlip.toFixed(2)}% 有效滑点至 -${cryptoEffective.toFixed(2)}%，另计约 16 bps 来回吃单费）。`,
          frictionNote: '隐藏坑点：极端插针常发生在凌晨 3 点，不挂自动止损单或程序风控根本来不及反应。',
        },
      ];
    }

    // Active intraday trading scenario: 20 trading days
    const days = 20;
    const totalRoundTrips = dailyRoundTrips * days;
    const totalNotional = PRINCIPAL * 2 * totalRoundTrips; // buy + sell notional

    // A-share stock: shares are T+1, while sale proceeds are available T+0 for buying again.
    // Over 20 trading days, one pool of capital can buy Day 1, sell+rebuy Day 2..19, and sell Day 20 => at most days - 1 = 19 round trips.
    const aShareMaxTrips = days - 1;
    const aShareFeasibleTrips = Math.min(totalRoundTrips, aShareMaxTrips);
    const aShareFeeRate = 0.00015 * 2 + 0.0005 + 0.00002 + 0.0008; // comm*2 + stamp duty(5bps sell) + transfer(0.2bps) + spread/slippage
    const aShareCost = PRINCIPAL * aShareFeasibleTrips * aShareFeeRate;

    // CN T+0 ETF (bond/cross-border ETF): commission ~1bp each side + spread 3bps
    const etfCost = PRINCIPAL * totalRoundTrips * (0.0001 * 2 + 0.0004);

    // US stock: low comm + spread/slippage ~3bps round trip
    const usCost = PRINCIPAL * totalRoundTrips * (0.00005 * 2 + 0.0003);

    // Crypto retail taker: ~8bps each side + spread/slippage 4bps
    const cryptoCost = PRINCIPAL * totalRoundTrips * (0.0008 * 2 + 0.0004);

    return [
      {
        id: 'a-share',
        name: 'A 股主板个股',
        tags: ['无法当日 T+0', '卖出印花税 5 bps'],
        accent: 'border-rose-500/35 bg-rose-500/5',
        canExitSameDay: false,
        headline: `策略受 T+1 阻塞（20 天最多完整倒手 ${aShareMaxTrips} 次）`,
        lossOrCostYuan: aShareCost,
        detail: `你计划 20 天做 ${totalRoundTrips} 个来回，但受股份 T+1 限制（卖出资金虽可当日再买，但新买股份须次日才能卖），同一份资金 20 天最多降频到 ${aShareFeasibleTrips} 个来回；即便如此，光印花税 + 佣金 + 滑点也需约 ¥${Math.round(aShareCost).toLocaleString()}。`,
        frictionNote: '结论：高换手日内策略在 A 股个股上几乎天然受限（除非用底仓做日内回转 T0）。',
      },
      {
        id: 'cn-etf',
        name: 'A 股 T+0 品种（跨境/债 ETF）',
        tags: ['支持 T+0', '免印花税', '低佣金'],
        accent: 'border-amber-500/35 bg-amber-500/5',
        canExitSameDay: true,
        headline: `20 天显性+滑点磨损约 ¥${Math.round(etfCost).toLocaleString()}（占本金 ${(etfCost / PRINCIPAL * 100).toFixed(1)}%）`,
        lossOrCostYuan: etfCost,
        detail: `${totalRoundTrips} 个来回总成交额 ¥${(totalNotional / 10_000).toFixed(0)} 万，免印花税优势巨大，主要成本变成盘口价差与冲击成本。`,
        frictionNote: '结论：跨境 ETF 还要额外盯紧场内溢价率，溢价太高容易买贵。',
      },
      {
        id: 'us-stock',
        name: '美股高流动性 ETF / 股票',
        tags: ['T+0 可卖', 'T+1 交收', 'PDT / GFV 限制'],
        accent: 'border-sky-500/35 bg-sky-500/5',
        canExitSameDay: true,
        headline: `20 天总摩擦约 ¥${Math.round(usCost).toLocaleString()}（占本金 ${(usCost / PRINCIPAL * 100).toFixed(1)}%，前提：满足账户门槛）`,
        lossOrCostYuan: usCost,
        detail: `头部美股 ETF（如 SPY/QQQ）流动性极深、价差常只有 1 bps 左右；但在 10 万人民币（约 $1.4 万）小资金下，融资户低于 $25,000 受 PDT 限制（5 日最多 3 次日内交易），现金户受 T+1 交收与 GFV 约束，并不能无限制反复倒手。`,
        frictionNote: '隐藏门槛：必须同时满足账户类型与资金门槛（PDT $25,000 / 现金户已交收资金），否则日内高频策略会被券商风控锁户。',
      },
      {
        id: 'crypto',
        name: '加密现货（普通散户费率）',
        tags: ['7×24 T+0', '吃单费率较高'],
        accent: 'border-emerald-500/35 bg-emerald-500/5',
        canExitSameDay: true,
        headline: `20 天总摩擦高达 ¥${Math.round(cryptoCost).toLocaleString()}（占本金 ${(cryptoCost / PRINCIPAL * 100).toFixed(1)}%）`,
        lossOrCostYuan: cryptoCost,
        detail: `虽然规则最自由，但普通用户 Taker 手续费常达 8~10 bps/边，来回就是 16~20 bps！高频吃单 20 天就能把本金磨掉一大截。`,
        frictionNote: '结论：在加密市场做高频，没有 VIP 低费率或 Maker 挂单返佣，几乎是在给交易所打工。',
      },
    ];
  }, [scenario, dropPct, stopLossPct, dailyRoundTrips]);

  return (
    <div className="my-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1621] p-5 sm:p-6 shadow-sm space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="inline-block rounded-md bg-teal-500/15 text-teal-700 dark:text-teal-300 border border-teal-500/25 px-2 py-0.5 text-[11px] font-semibold mb-1">
            交互体验台 · 三大市场规则压力对比台
          </span>
          <h3 className="text-base font-bold text-slate-900 dark:text-white m-0!">
            同一套操作放进 4 个市场：看制度摩擦如何改写最终盈亏
          </h3>
        </div>
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => {
              setScenario('crash');
              touch();
            }}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer border transition-colors ${
              scenario === 'crash'
                ? 'bg-rose-600 text-white border-rose-600'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            情景 A：买完当天突发暴跌
          </button>
          <button
            type="button"
            onClick={() => {
              setScenario('active');
              touch();
            }}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer border transition-colors ${
              scenario === 'active'
                ? 'bg-sky-600 text-white border-sky-600'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            情景 B：高频日内来回交易
          </button>
        </div>
      </div>

      {/* Controls */}
      <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 p-4">
        {scenario === 'crash' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-slate-600 dark:text-slate-300 font-medium">
                  上午 10:00 买 10 万，下午假设价格冲击幅度
                </span>
                <span className="font-mono font-bold text-rose-600 dark:text-rose-400">
                  -{dropPct}%
                </span>
              </div>
              <input
                type="range"
                min={4}
                max={18}
                step={1}
                value={dropPct}
                onChange={(e) => {
                  setDropPct(Number(e.target.value));
                  touch();
                }}
                className="w-full accent-rose-500 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-slate-400">
                <span>-4%（小回撤）</span>
                <span>-10%（触及 A 股跌停）</span>
                <span>-18%（极端暴跌）</span>
              </div>
            </label>

            <label className="block space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-slate-600 dark:text-slate-300 font-medium">
                  你提前设好的心理/自动止损线
                </span>
                <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                  -{stopLossPct}%
                </span>
              </div>
              <input
                type="range"
                min={2}
                max={9}
                step={1}
                value={stopLossPct}
                onChange={(e) => {
                  setStopLossPct(Number(e.target.value));
                  touch();
                }}
                className="w-full accent-emerald-600 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-slate-400">
                <span>-2%（紧止损）</span>
                <span>-9%（宽止损）</span>
              </div>
            </label>
          </div>
        ) : (
          <label className="block space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="text-slate-600 dark:text-slate-300 font-medium">
                每笔固定 10 万名义金额、每天来回买卖次数（连续 20 个交易日，线性累加摩擦）
              </span>
              <span className="font-mono font-bold text-sky-600 dark:text-sky-400">
                每天 {dailyRoundTrips} 个来回（共 {dailyRoundTrips * 20} 次）
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={10}
              step={1}
              value={dailyRoundTrips}
              onChange={(e) => {
                setDailyRoundTrips(Number(e.target.value));
                touch();
              }}
              className="w-full accent-sky-600 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>1 次/天（低频日内）</span>
              <span>5 次/天（活跃短线）</span>
              <span>10 次/天（高频刷单）</span>
            </div>
          </label>
        )}
      </div>

      {/* 4 Market Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {outcomes.map((m) => (
          <div key={m.id} className={`rounded-xl border p-4 space-y-2 ${m.accent}`}>
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="text-sm font-bold text-slate-900 dark:text-white">{m.name}</div>
              <div className="flex flex-wrap gap-1">
                {m.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded bg-white/80 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-700/80 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:text-slate-300"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </div>

            <div className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
              {m.headline}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed m-0!">
              {m.detail}
            </p>
            <p className="text-[11px] font-medium text-slate-700 dark:text-slate-200 pt-1.5 border-t border-slate-200/70 dark:border-slate-800/70 m-0!">
              {m.frictionNote}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
