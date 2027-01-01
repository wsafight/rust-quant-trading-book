export type OrderStatus =
  | 'PendingNew'
  | 'Open'
  | 'PartiallyFilled'
  | 'PendingCancel'
  | 'Filled'
  | 'Cancelled'
  | 'Rejected'
  | 'Uncertain';

export interface SimOrder {
  totalQty: number;
  filledQty: number;
  status: OrderStatus;
  cancelPending: boolean;
  uncertainOrigin: 'PendingNew' | 'Working' | 'PendingCancel' | null;
  executions: Record<string, number>;
}

export type SimEvent =
  | { type: 'NewAck' }
  | { type: 'Reject' }
  | { type: 'CancelRequested' }
  | { type: 'CancelAck' }
  | { type: 'CancelReject' }
  | { type: 'Timeout' }
  | { type: 'Fill'; key: string; qty: number };

export const INITIAL_ORDER: SimOrder = {
  totalQty: 10,
  filledQty: 0,
  status: 'PendingNew',
  cancelPending: false,
  uncertainOrigin: null,
  executions: {},
};

export function isTerminal(s: OrderStatus): boolean {
  return s === 'Filled' || s === 'Cancelled' || s === 'Rejected';
}

/** Teaching model based on code/src/oms.rs::reduce */
export function reduceOrder(
  order: SimOrder,
  event: SimEvent
): { ok: true; next: SimOrder; dedup?: boolean; note: string } | { ok: false; error: string } {
  const next: SimOrder = {
    ...order,
    executions: Object.assign(Object.create(null), order.executions),
  };

  switch (event.type) {
    case 'Fill': {
      if (!event.key.trim() || !Number.isSafeInteger(event.qty) || event.qty <= 0) {
        return { ok: false, error: '成交键必须非空且数量必须是正整数' };
      }
      if (Object.hasOwn(next.executions, event.key)) {
        if (next.executions[event.key] !== event.qty) {
          return { ok: false, error: `ReduceError::ConflictingExecution（同一成交键的数量从 ${next.executions[event.key]} 变成 ${event.qty}）` };
        }
        return {
          ok: true,
          next,
          dedup: true,
          note: `ExecutionKey("${event.key}") 已存在，幂等忽略，filled_qty 保持 ${next.filledQty}`,
        };
      }
      if (next.status === 'Rejected') {
        return { ok: false, error: 'ReduceError::IllegalTransition（已拒单不能再成交）' };
      }
      const previousStatus = next.status;
      const attempted = next.filledQty + event.qty;
      if (attempted > next.totalQty) {
        return {
          ok: false,
          error: `ReduceError::Overfill { total: ${next.totalQty}, attempted: ${attempted} }`,
        };
      }
      next.executions[event.key] = event.qty;
      next.filledQty = attempted;
      if (attempted === next.totalQty) {
        next.status = 'Filled';
        next.cancelPending = false;
        next.uncertainOrigin = null;
        return {
          ok: true,
          next,
          note:
            previousStatus === 'Cancelled'
              ? `撤单前已在交易所全额成交（CumQty=${next.totalQty}）：补记迟到成交并修正终态为 Filled（实盘需以 CancelAck 携带的最终 CumQty 核对后方可释放敞口）`
              : `累计成交达到总量 ${next.totalQty}，进入终态 Filled`,
        };
      } else if (previousStatus === 'Uncertain') {
        next.status = 'Uncertain';
        return {
          ok: true,
          next,
          note: `超时未知期间记录部分成交 +${event.qty}（当前 filled_qty=${attempted}），其余 ${next.totalQty - attempted} 份终态仍未知，继续保持 Uncertain 锁！`,
        };
      } else if (previousStatus === 'Cancelled') {
        next.status = 'Cancelled';
        return { ok: true, next, note: '撤单回报早于成交到达：补记缺失成交量（按交易所最终 CumQty 对账），保持终态 Cancelled' };
      } else if (previousStatus === 'PendingCancel') {
        next.status = 'PendingCancel';
        return { ok: true, next, note: '撤单在途期间收到部分成交，保持 PendingCancel 等待撤单确认' };
      } else {
        next.status = 'PartiallyFilled';
        return { ok: true, next, note: `记录部分成交 +${event.qty}，当前 filled_qty=${attempted}` };
      }
    }

    case 'NewAck': {
      if (next.status === 'PendingNew') {
        next.status = next.filledQty === 0 ? 'Open' : 'PartiallyFilled';
        return { ok: true, next, note: '交易所确认挂单成功' };
      }
      if (next.status === 'Uncertain') {
        if (next.cancelPending) {
          return {
            ok: true,
            next,
            note: '已处于撤单超时 Uncertain：迟到/重传的 NewAck 不能解除风险锁，必须等待 CancelAck 或主动查单确认！',
          };
        }
        if (next.uncertainOrigin === 'Working') {
          return {
            ok: true,
            next,
            note: '挂单期间发生链路超时进入 Uncertain：重传的历史 NewAck 不能证明订单仍存活，继续保持 Uncertain 锁等待对账！',
          };
        }
        // Mirror code/src/oms.rs: only a PendingNew-origin timeout may be unlocked by a late NewAck.
        if (next.uncertainOrigin !== 'PendingNew') {
          return {
            ok: true,
            next,
            note: '订单仍处于撤单/未知锁定 Uncertain：重传的 NewAck 不能证明当前状态，必须等待 CancelAck 或权威对账确认！',
          };
        }
        next.status = next.filledQty === 0 ? 'Open' : 'PartiallyFilled';
        next.uncertainOrigin = null;
        return {
          ok: true,
          next,
          note: '下单超时后收到迟到的 NewAck：确认订单在交易所存活，解除 Uncertain 风险锁',
        };
      }
      if (
        next.status === 'Open' ||
        next.status === 'PendingCancel' ||
        next.status === 'PartiallyFilled' ||
        next.status === 'Filled' ||
        next.status === 'Cancelled'
      ) {
        return {
          ok: true,
          next,
          note: `幂等吸收迟到/重传的 NewAck，绝不回退 ${next.status}`,
        };
      }
      return { ok: false, error: `ReduceError::IllegalTransition（${next.status} 不接受 NewAck）` };
    }

    case 'Reject': {
      if (next.status === 'Rejected') {
        return { ok: true, next, dedup: true, note: '已处于终态 Rejected，幂等忽略重复 Reject 回报（与 code/src/oms.rs 一致）' };
      }
      if (
        (next.status === 'PendingNew' ||
          (next.status === 'Uncertain' && !next.cancelPending && next.uncertainOrigin === 'PendingNew')) &&
        next.filledQty === 0
      ) {
        next.status = 'Rejected';
        next.uncertainOrigin = null;
        return { ok: true, next, note: '交易所明确拒单且 0 成交，安全解除在途敞口' };
      }
      return {
        ok: false,
        error: next.cancelPending
          ? 'ReduceError::IllegalTransition（撤单超时 Uncertain 不可接受下单 Reject 释放敞口，需等待 CancelAck 或对账）'
          : 'ReduceError::IllegalTransition（仅 0 成交的 PendingNew / 下单超时 Uncertain 可被拒单）',
      };
    }

    case 'CancelRequested': {
      if (next.status === 'Open' || next.status === 'PartiallyFilled') {
        next.status = 'PendingCancel';
        next.cancelPending = true;
        return { ok: true, next, note: '发出撤单请求，等待交易所撤单确认（期间仍可能成交）' };
      }
      if (next.status === 'Uncertain') {
        next.cancelPending = true;
        return {
          ok: true,
          next,
          note: '对未知单发起防御性撤单：仍保持 Uncertain 锁定，绝不因迟到确认自动解锁，必须等交易所明确终态或对账！',
        };
      }
      return { ok: false, error: `非法状态跳转（${next.status} 不能发起撤单）` };
    }

    case 'CancelAck': {
      if (
        next.status === 'PendingNew' ||
        next.status === 'Open' ||
        next.status === 'PartiallyFilled' ||
        next.status === 'PendingCancel' ||
        next.status === 'Uncertain'
      ) {
        next.status = 'Cancelled';
        next.cancelPending = false;
        next.uncertainOrigin = null;
        return { ok: true, next, note: '交易所确认撤单完成（核对最终 CumQty 无缺口后释放剩余额度）' };
      }
      if (next.status === 'Filled' || next.status === 'Cancelled') {
        return { ok: true, next, note: `迟到的 CancelAck 绝不回退终态 ${next.status}` };
      }
      return { ok: false, error: `ReduceError::IllegalTransition（${next.status} 不接受 CancelAck）` };
    }

    case 'CancelReject': {
      if (next.status === 'PendingCancel') {
        next.cancelPending = false;
        next.status = next.filledQty === 0 ? 'Open' : 'PartiallyFilled';
        return {
          ok: true,
          next,
          note: `交易所拒绝撤单（如订单仍在撮合或撤单竞态），合法回退至 ${next.status} 继续监管在途敞口`,
        };
      }
      if (next.status === 'Uncertain' && (next.cancelPending || next.uncertainOrigin === 'PendingCancel')) {
        next.cancelPending = false;
        return {
          ok: true,
          next,
          note: '撤单请求被拒无法证明订单已撤或安全存活：清除待撤标记，继续保持 Uncertain 锁定直至权威对账',
        };
      }
      if (isTerminal(next.status)) {
        return { ok: true, next, note: `已处于终态 ${next.status}，幂等吸收迟到的 CancelReject（绝不复活终态）` };
      }
      return { ok: false, error: `ReduceError::IllegalTransition（${next.status} 不接受 CancelReject）` };
    }

    case 'Timeout': {
      if (!isTerminal(next.status)) {
        if (next.status !== 'Uncertain') {
          next.uncertainOrigin =
            next.status === 'PendingNew'
              ? 'PendingNew'
              : next.status === 'PendingCancel'
                ? 'PendingCancel'
                : 'Working';
        } else if (next.filledQty > 0 && next.uncertainOrigin === 'PendingNew') {
          // Mirror code/src/oms.rs: once fills were observed, a later timeout is no longer a fresh PendingNew timeout.
          next.uncertainOrigin = 'Working';
        }
        next.status = 'Uncertain';
        return {
          ok: true,
          next,
          note: '超时绝不等于下单失败！切入 Uncertain，风控必须继续按最坏敞口锁定',
        };
      }
      return { ok: true, next, note: `已处于终态 ${next.status}，忽略过期超时事件` };
    }
  }
}
