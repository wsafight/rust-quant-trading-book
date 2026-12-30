import sample from '../../code/fixtures/trend.csv?raw';

export function parseCloses(csv: string): number[] {
  const [header, ...lines] = csv.replace(/\r?\n$/, '').split(/\r?\n/);
  if (header !== 'day,close' || lines.length === 0) throw Error('Invalid price header or empty series');
  return lines.map((line, i) => {
    const fields = line.split(',');
    const price = Number(fields[1]);
    if (fields.length !== 2 || fields[0] !== String(i + 1) || !/^\d+$/.test(fields[1]) ||
        !Number.isSafeInteger(price) || price <= 0) throw Error(`Invalid price row ${i + 1}`);
    return price;
  });
}

export const closes = parseCloses(sample);

// Use integer 1/10000 cash units, just like code/src/trend.rs. This study is
// intentionally bounded to the 24-row fixture and the ranges of the lab controls.
export function study(fast = 2, slow = 5, bps = 10) {
  if (![fast, slow, bps].every(Number.isInteger) || fast < 1 || fast >= slow || slow > 12 || bps < 0 || bps > 100) {
    throw Error('Invalid study settings');
  }
  let held = 0;
  let cash = 1000 * 10000;
  let peak = cash;
  let maxDrawdown = 0;
  let fees = 0;
  const log = closes.map((close, i) => {
    const sum = (n: number) => closes.slice(i - n, i).reduce((s, p) => s + p, 0);
    const target = Number(i >= slow && sum(fast) * slow > sum(slow) * fast);
    const change = target - held;
    const fee = Math.abs(change) * close * bps;
    cash -= change * close * 10000 + fee;
    fees += fee;
    held = target;
    const equity = cash + held * close * 10000;
    peak = Math.max(peak, equity);
    maxDrawdown = Math.max(maxDrawdown, 1 - equity / peak);
    return { day: i + 1, close, change, fee: fee / 10000, equity: equity / 10000, drawdown: 1 - equity / peak };
  });
  const end = log[log.length - 1].equity;
  const split = log[11].equity;
  return { log, fees: fees / 10000, fills: log.filter(row => row.change), maxDrawdown, end, split };
}
