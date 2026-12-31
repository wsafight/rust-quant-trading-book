import { useRef, useState } from 'react';
import { markLabComplete } from '../../lib/progress';

type Mode = 'LIVE' | 'LOCKED' | 'RECONCILING';

interface LogEntry {
  id: number;
  tag: string;
  ok: boolean;
  text: string;
}

export default function E2eFaultRecoveryLab() {
  const [mode, setMode] = useState<Mode>('LIVE');
  const [bookValid, setBookValid] = useState(true);
  const [uncertainQty, setUncertainQty] = useState(0);
  const [position, setPosition] = useState(2);
  const [ordersSynced, setOrdersSynced] = useState(true);
  const [ledgerClosed, setLedgerClosed] = useState(true);
  const [hasFaulted, setHasFaulted] = useState(false);
  const [sawReject, setSawReject] = useState(false);
  const [sawUnlockFail, setSawUnlockFail] = useState(false);
  const [recoveredProbeOk, setRecoveredProbeOk] = useState(false);
  const nextLogId = useRef(1);
  const [logs, setLogs] = useState<LogEntry[]>([
    { id: 0, tag: '初始状态', ok: true, text: '系统正常运行中：持仓 +2 手，盘口连续有效，无未知挂单。请先注入故障，观察风控拒单与恢复核对流程。' },
  ]);

  const append = (tag: string, ok: boolean, text: string) => {
    const id = nextLogId.current++;
    setLogs((prev) => [{ id, tag, ok, text }, ...prev].slice(0, 7));
  };

  const injectOutage = () => {
    setHasFaulted(true);
    setMode('LOCKED');
    setBookValid(false);
    setPosition(2);
    setUncertainQty(2);
    setOrdersSynced(false);
    setLedgerClosed(false);
    setRecoveredProbeOk(false);
    append(
      '注入网络分区 + 闪退重启',
      false,
      '回到基准持仓 +2 手并注入故障：行情序号断档（盘口作废），且 1 笔 2 手买单撤单超时转入 Uncertain；守护进程重启后默认进入 LOCKED（禁止增险）。',
    );
  };

  const trySendOrder = () => {
    if (!hasFaulted) {
      append('风控预检（+1 手）', true, '系统尚未注入故障：请先点击「⚡ 注入断网与撤单超时」，再验证锁定期间的拒单与三步恢复流程。');
      return;
    }
    if (mode !== 'LIVE' || !bookValid || uncertainQty > 0) {
      setSawReject(true);
      const reasons = [
        mode !== 'LIVE' ? `系统处于 ${mode} 锁定态` : null,
        !bookValid ? '行情盘口已作废' : null,
        uncertainQty > 0 ? `存在 ${uncertainQty} 手 Uncertain 未知单占位` : null,
      ].filter(Boolean);
      append('探测下单（+1 手预检）', false, `已拦截拒单：${reasons.join('；')}。保护账户不发生双倍开仓！`);
      return;
    }
    setRecoveredProbeOk(true);
    if (sawReject) {
      markLabComplete('lab-e2e-fault-recovery');
      append('探测下单（+1 手预检）', true, '三项核验全部通过且系统已解锁，最小探测单顺利放行（风控预检通过，不改变演练持仓）！');
    } else {
      append('探测下单（+1 手预检）', true, '最小探测单顺利放行！还差最后一项验证：请点一次「⚡ 注入断网与撤单超时」并在 LOCKED 期间点击「发送探测单」验证 Fail-Closed 拒单，即可完成全部验收。');
    }
  };

  const reconcileOrders = () => {
    if (mode === 'LIVE') {
      append('① 查单核对终态', true, '当前无异常挂单，请先点击「注入断网与撤单超时」体验完整事故演练。');
      return;
    }
    setMode('RECONCILING');
    setUncertainQty(0);
    setPosition(4);
    setOrdersSynced(true);
    append('① 查单核对终态', true, '向交易所查明：那笔 2 手未知单其实已成交，补记成交并幂等去重，持仓更新为 +4 手，未知敞口清零。');
  };

  const verifyLedger = () => {
    if (!ordersSynced) {
      append('② 账实核对', false, '核对失败：仍有未确认的 Uncertain 挂单，须先完成第 ① 步拉取交易所权威订单与成交明细！');
      return;
    }
    setLedgerClosed(true);
    append('② 账实核对', true, '现货权益守恒核验通过（现金 + 持仓×标记价 == 期初 + 已实现 + 浮盈亏 − 费用；合约账户另须核对资金费率）。');
  };

  const resyncBook = () => {
    if (!hasFaulted || mode === 'LIVE') {
      append('③ 重建盘口快照', true, '当前盘口已是健康状态，请先注入故障后再演练快照重建。');
      return;
    }
    if (!ordersSynced || !ledgerClosed) {
      append('③ 重建盘口快照', false, '顺序拦截：请先完成第 ① 步（查单补记终态）和第 ② 步（核对账户权益），确认旧敞口与账实闭合后再续接实时行情！');
      return;
    }
    setBookValid(true);
    append('③ 重建盘口快照', true, '已拉取最新全量 Snapshot 并校验买卖价差正常，行情新鲜度恢复绿灯。');
  };

  const unlockLive = () => {
    if (!hasFaulted || mode === 'LIVE') {
      append('申请解锁恢复', true, '当前系统本就处于正常 LIVE 态，请先注入故障并完成三步核对后再演练解锁。');
      return;
    }
    if (!ordersSynced || !ledgerClosed || !bookValid) {
      setSawUnlockFail(true);
      const missing = [
        !ordersSynced ? '① 订单终态未查清' : null,
        !ledgerClosed ? '② 账实未核平' : null,
        !bookValid ? '③ 行情快照未重建' : null,
      ].filter(Boolean);
      append('申请解锁恢复', false, `拒绝解锁（Fail-Closed）：尚缺 ${missing.join('、')}，绝不能带着未知敞口或坏盘口开闸！`);
      return;
    }
    setMode('LIVE');
    append('申请解锁恢复', true, '三项核验全部通过，人工复核解锁进入 LIVE，请点击「发送探测单」完成最终验收！');
  };

  const resetAll = () => {
    setHasFaulted(false);
    setMode('LIVE');
    setBookValid(true);
    setUncertainQty(0);
    setPosition(2);
    setOrdersSynced(true);
    setLedgerClosed(true);
    setSawReject(false);
    setSawUnlockFail(false);
    setRecoveredProbeOk(false);
    setLogs([{ id: nextLogId.current++, tag: '已重置', ok: true, text: '回到初始健康状态，可重新注入故障演练。' }]);
  };

  return (
    <div className="my-8 rounded-2xl border border-emerald-500/35 bg-white dark:bg-[#0e1520] shadow-lg overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-100/90 dark:bg-slate-900/90 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className={`inline-flex h-2.5 w-2.5 rounded-full ${mode === 'LIVE' ? 'bg-emerald-500' : 'bg-rose-500 animate-ping'}`} />
          <span className="font-bold text-sm text-slate-900 dark:text-white">
            交互实验室 · 故障注入、锁定拒单与三步恢复演练台
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className={`rounded-full px-2.5 py-0.5 font-mono text-xs font-bold ${mode === 'LIVE' ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'}`}>
            模式：{mode}
          </span>
          <button
            type="button"
            onClick={resetAll}
            className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
          >
            重置
          </button>
        </div>
      </div>

      <div className="p-5 space-y-4">
        {/* Live State Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono text-xs">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3">
            <div className="font-sans text-[11px] text-slate-500">当前持仓 / 未知单</div>
            <div className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
              +{position} 手 / <span className={uncertainQty > 0 ? 'text-rose-500' : 'text-emerald-600'}>{uncertainQty} 未知</span>
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3">
            <div className="font-sans text-[11px] text-slate-500">① 挂单终态核对</div>
            <div className={`mt-1 text-sm font-bold ${ordersSynced ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}`}>
              {ordersSynced ? '已同步 ✓' : '未核对 ✗'}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3">
            <div className="font-sans text-[11px] text-slate-500">② 账实权益恒等</div>
            <div className={`mt-1 text-sm font-bold ${ledgerClosed ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}`}>
              {ledgerClosed ? '已闭合 ✓' : '待核账 ✗'}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3">
            <div className="font-sans text-[11px] text-slate-500">③ 盘口快照连续</div>
            <div className={`mt-1 text-sm font-bold ${bookValid ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}`}>
              {bookValid ? '健康 ✓' : '已作废 ✗'}
            </div>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex flex-wrap gap-2 text-xs">
          <button
            type="button"
            onClick={injectOutage}
            className="rounded-lg bg-rose-600 hover:bg-rose-500 px-3 py-1.5 font-semibold text-white cursor-pointer"
          >
            ⚡ 注入断网与撤单超时
          </button>
          <button
            type="button"
            onClick={trySendOrder}
            className="rounded-lg border border-sky-500/40 bg-sky-500/10 hover:bg-sky-500/20 px-3 py-1.5 font-semibold text-sky-700 dark:text-sky-300 cursor-pointer"
          >
            发送探测单（+1 手）
          </button>
          <button
            type="button"
            onClick={reconcileOrders}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:border-emerald-500/50 px-3 py-1.5 font-medium text-slate-800 dark:text-slate-200 cursor-pointer"
          >
            ① 查单补记终态
          </button>
          <button
            type="button"
            onClick={verifyLedger}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:border-emerald-500/50 px-3 py-1.5 font-medium text-slate-800 dark:text-slate-200 cursor-pointer"
          >
            ② 核对账户权益
          </button>
          <button
            type="button"
            onClick={resyncBook}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:border-emerald-500/50 px-3 py-1.5 font-medium text-slate-800 dark:text-slate-200 cursor-pointer"
          >
            ③ 重建盘口快照
          </button>
          <button
            type="button"
            onClick={unlockLive}
            className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 font-semibold text-white cursor-pointer"
          >
            申请解锁恢复
          </button>
        </div>

        {/* Checklist indicator */}
        <div className="flex flex-wrap gap-3 text-[11px] text-slate-500">
          <span>任务进度：</span>
          <span className={sawReject ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : ''}>
            {sawReject ? '✓' : '○'} 锁定期间验证拒单
          </span>
          <span className={sawUnlockFail ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : ''}>
            {sawUnlockFail ? '✓' : '○'} （可选）试探未核对提前解锁被拒
          </span>
          <span className={recoveredProbeOk ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : ''}>
            {recoveredProbeOk ? '✓' : '○'} 完成三步恢复并放行探测单
          </span>
        </div>

        {/* Event Log */}
        <div className="space-y-1.5">
          {logs.map((item) => (
            <div
              key={item.id}
              className={`rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed ${
                item.ok
                  ? 'border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-950/20 text-slate-800 dark:text-slate-200'
                  : 'border-rose-500/35 bg-rose-50/70 dark:bg-rose-950/25 text-rose-900 dark:text-rose-200'
              }`}
            >
              <span className="font-mono font-bold mr-2">[{item.tag}]</span>
              <span>{item.text}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
