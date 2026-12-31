export const assets = ['股票 ETF', '债券 ETF', '黄金 ETF'];
export const vol = [20, 6, 15];
export const drift = [20, -2, 5];
export const shocks = { 股债同跌: [-20, -8, 5], 流动性冲击: [-30, -10, -15], 避险反弹: [-10, 6, 12] };
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
function checkWeights(weights: number[]) {
  if (
    !Array.isArray(weights) ||
    weights.length !== vol.length ||
    !weights.every((w) => Number.isFinite(w) && w >= 0 && w <= 100)
  ) {
    throw Error('Invalid asset weights');
  }
}
// Percent inputs. For a common correlation rho, variance is
// (1-rho) * sum((w*sigma)^2) + rho * sum(w*sigma)^2.
export function volatility(weights: number[], rho: number) {
  // 3-asset equicorrelation matrix is positive semidefinite iff rho in [-1/(N-1), 1] = [-0.5, 1].
  if (!Number.isFinite(rho) || rho < -0.5 || rho > 1) {
    throw Error('Correlation out of 3-asset PSD range [-0.5, 1]');
  }
  checkWeights(weights);
  const risk = weights.map((w, i) => (w / 100) * vol[i]);
  return Math.sqrt(Math.max(0, (1 - rho) * sum(risk.map((r) => r * r)) + rho * sum(risk) ** 2));
}
export function optimize(rho: number, cap: number) {
  if (!Number.isFinite(cap) || cap < 0 || cap > 100) throw Error('Weight cap out of range [0, 100]');
  let best: number[] = [];
  let min = Infinity;
  for (let stock = 0; stock <= cap; stock += 5) {
    for (let bond = 0; bond <= cap; bond += 5) {
      const gold = 100 - stock - bond;
      if (gold < 0 || gold > cap) continue;
      const weights = [stock, bond, gold];
      const risk = volatility(weights, rho);
      if (risk < min) {
        min = risk;
        best = weights;
      }
    }
  }
  if (!best.length) throw Error('No feasible allocation');
  return best;
}
export function rebalance(weights: number[], band: number, bps: number, shock: keyof typeof shocks) {
  checkWeights(weights);
  if (sum(weights) <= 0) throw Error('Weights must sum to a positive value');
  if (!Number.isFinite(band) || band < 0 || band > 100) throw Error('Rebalance band out of range [0, 100]');
  if (!Number.isFinite(bps) || bps < 0 || bps > 10_000) throw Error('Commission out of range [0, 10000]');
  if (!Object.hasOwn(shocks, shock)) throw Error('Unknown stress scenario');
  const current = weights.map((w, i) => 1000 * w * (1 + drift[i] / 100));
  const balance = sum(current);
  const deviation = current.map((n, i) => (100 * n) / balance - weights[i]);
  const trigger = deviation.some((d) => Math.abs(d) > band + 1e-10);
  // Charge both sides; find the investable NAV after commissions, not before.
  const orders = (net: number) => current.map((n, i) => (net * weights[i]) / 100 - n);
  const cost = (net: number) => (sum(orders(net).map(Math.abs)) * bps) / 10000;
  let net = balance;
  if (trigger) {
    // Contraction factor <= bps / 10000, at most 0.005 in the worksheet.
    for (let i = 0; i < 10; i++) net = balance - cost(net);
  }
  const trades = trigger ? orders(net) : current.map(() => 0);
  const pnl = current.map((n, i) => ((n + trades[i]) * shocks[shock][i]) / 100);
  return { current, balance, deviation, trigger, net, fee: balance - net, trades, pnl, end: net + sum(pnl) };
}
