import { closes, type study } from './trend';

type Result = ReturnType<typeof study>;
const scale = 10_000;

// Independent of the replay: prefix sums for the signal, previous holding × price
// change for P&L. Return the first failing day, not just a terminal discrepancy.
export function auditStudy(result: Result, prices = closes, fast = 2, slow = 5, bps = 10, lag = 1) {
  const splitDay = Math.floor(prices.length / 2);
  const sums = [0];
  let cash = 1000 * scale,
    equity = cash,
    peak = cash,
    peakDay = 1;
  let held = 0,
    fills = 0,
    fees = 0,
    gross = 0;
  let maxDrawdown = 0,
    loss = 0,
    from = 1,
    to = 1;
  for (const [i, price] of prices.entries()) {
    const day = i + 1;
    const row = result.log[i];
    if (!row || row.day !== day || row.close !== price) return { error: `D${day} 日期或收盘价` };
    const t = day - lag;
    const total = (n: number) => sums[t] - sums[t - n];
    const target = Number(t >= slow && total(fast) * slow > total(slow) * fast);
    const delta = target - held;
    if (row.held !== target || row.change !== delta) return { error: `D${day} 信号或成交量` };
    const fee = Math.abs(delta) * price * bps;
    const gain = held * (price - (prices[i - 1] ?? price)) * scale;
    gross += gain;
    fees += fee;
    cash -= price * delta * scale + fee;
    equity += gain - fee;
    if (
      row.fee !== fee / scale ||
      row.cash !== cash / scale ||
      row.equity !== equity / scale ||
      cash + target * price * scale !== equity
    )
      return { error: `D${day} 费用、现金或权益` };
    if (equity > peak) {
      peak = equity;
      peakDay = day;
    }
    const drawdown = 1 - equity / peak;
    if (row.drawdown !== drawdown) return { error: `D${day} 回撤` };
    if (drawdown > maxDrawdown) {
      maxDrawdown = drawdown;
      from = peakDay;
      to = day;
      loss = peak - equity;
    }
    if (delta !== 0) {
      const fill = result.fills[fills++];
      if (!fill || fill.day !== day || fill.change !== delta || fill.close !== price || fill.fee !== row.fee)
        return { error: `D${day} 成交明细` };
    }
    if (day === splitDay && result.split !== equity / scale) return { error: `D${day} 分段末值` };
    sums.push(sums[i] + price);
    held = target;
  }
  if (
    result.log.length !== prices.length ||
    result.end !== equity / scale ||
    result.fees !== fees / scale ||
    result.fills.length !== fills ||
    result.maxDrawdown !== maxDrawdown
  )
    return { error: `D${prices.length} 全段汇总` };
  return { gross: gross / scale, loss: loss / scale, from, to };
}

export function verdict(netChange: number) {
  return netChange > 0 ? '本次超过现金基准，仍需独立验证' : '本次未支持假设';
}

// Indented code is literal Markdown: even raw HTML and closing fences are notes, not markup.
export function literalNote(note: string) {
  return note
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => `    ${line}`)
    .join('\n');
}
