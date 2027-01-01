import sample from '../../code/fixtures/trend.csv?raw';

export function parseCloses(csv: string): number[] {
  const [header, ...lines] = csv.replace(/\r?\n$/, '').split(/\r?\n/);
  if (header !== 'day,close' || lines.length === 0) throw Error('Invalid price header or empty series');
  return lines.map((line, i) => {
    const fields = line.split(',');
    const price = Number(fields[1]);
    if (
      fields.length !== 2 ||
      fields[0] !== String(i + 1) ||
      !/^[1-9]\d*$/.test(fields[1]) ||
      !Number.isSafeInteger(price) ||
      price <= 0
    )
      throw Error(`Invalid price row ${i + 1}`);
    return price;
  });
}

export const closes = parseCloses(sample);

export const paths = {
  'trend.csv v1（24 日）': closes,
  '上行后反转（60 日）': Array.from(
    { length: 60 },
    (_, i) => 90 + Math.min(i, 72 - i) + [0, 1, -2, 2][i % 4],
  ),
  '区间震荡（60 日）': Array.from({ length: 60 }, (_, i) => 100 + [0, 2, 4, 6, 3, 0, -3, -5, -2, 1][i % 10]),
};
export type PathName = keyof typeof paths;

// Money in 1/10000 units. Lag 1 executes the previous close's signal.
export function study(fast = 2, slow = 5, bps = 10, lag = 1, path: PathName = 'trend.csv v1（24 日）', developmentOnly = false) {
  const series = paths[path];
  if (!Array.isArray(series) || ![1, 2, 3].includes(lag)) throw Error('Invalid study scenario');
  if (
    ![fast, slow, bps].every(Number.isInteger) ||
    fast < 1 ||
    fast >= slow ||
    slow > 12 ||
    bps < 0 ||
    bps > 100
  ) {
    throw Error('Invalid study settings');
  }
  const splitDay = Math.floor(series.length / 2);
  const prices = developmentOnly ? series.slice(0, splitDay) : series;
  let held = 0;
  let cash = 1000 * 10000;
  let peak = cash;
  let maxDrawdown = 0;
  let fees = 0;
  const log = prices.map((close, i) => {
    const cutoff = i + 1 - lag;
    const sum = (n: number) => prices.slice(cutoff - n, cutoff).reduce((s, p) => s + p, 0);
    const target = Number(cutoff >= slow && sum(fast) * slow > sum(slow) * fast);
    const change = target - held;
    const fee = Math.abs(change) * close * bps;
    cash -= change * close * 10000 + fee;
    if (cash < 0) throw Error('Insufficient cash');
    fees += fee;
    held = target;
    const equity = cash + held * close * 10000;
    peak = Math.max(peak, equity);
    maxDrawdown = Math.max(maxDrawdown, 1 - equity / peak);
    return {
      day: i + 1,
      close,
      change,
      held,
      cash: cash / 10000,
      fee: fee / 10000,
      equity: equity / 10000,
      drawdown: 1 - equity / peak,
    };
  });
  const end = log[log.length - 1].equity;
  const split = log[splitDay - 1].equity;
  return { log, fees: fees / 10000, fills: log.filter((row) => row.change), maxDrawdown, end, split };
}
