// Synthetic snapshots in A–J order. Only the first two arrays are known at formation.
const snapshots = [
  {
    yieldPct: [3, 5, 6, 2, 9, 4, 8, 1, 7, 10],
    momentum: [-2, 1, 3, 0, 5, 6, 4, -3, 8, 2],
    next: [-2, 1, 2, 0, 3, 1, 2, -3, 4, 0],
  },
  {
    yieldPct: [4, 5, 6, 2, 8, 3, 7, 1, 9, 10],
    momentum: [-4, 2, 5, 3, 1, 7, 8, -1, 6, 0],
    next: [3, 2, 0, 1, -3, -2, -4, 4, -5, 1],
  },
  {
    yieldPct: [3, 5, 6, 2, 9, 4, 8, 1, 7, 10],
    momentum: [4, 1, 3, 5, -2, 0, -3, 6, -4, 2],
    next: [0, 2, 1, -1, 4, 0, -2, 1, 3, 2],
  },
];
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
// Average-rank tie handling (aligned with lesson 17B Spearman Rank IC).
const rank = (xs: number[], x: number) => {
  let less = 0;
  let equal = 0;
  for (const y of xs) {
    if (y < x) less++;
    else if (y === x) equal++;
  }
  return less + (equal + 1) / 2;
};

export function enhance(valuePct: number, tiltPct: number, bps: number) {
  if (!Number.isFinite(valuePct) || valuePct < 0 || valuePct > 100) {
    throw Error('Value weight out of range [0, 100]');
  }
  if (!Number.isFinite(tiltPct) || tiltPct < 0 || tiltPct > 10) {
    throw Error('Tilt out of range [0, 10]');
  }
  if (!Number.isFinite(bps) || bps < 0 || bps > 1000) {
    throw Error('Commission out of range [0, 1000]');
  }
  let nav = 1,
    index = 1;
  const previous = Array<number>(10).fill(0.1);
  const periods = snapshots.map(({ yieldPct, momentum, next }, period) => {
    const sorted = yieldPct
      .map((y, i) => ({
        i,
        score: (valuePct * rank(yieldPct, y) + (100 - valuePct) * rank(momentum, momentum[i])) / 100,
      }))
      .sort((a, b) => a.score - b.score || a.i - b.i);
    const groups = [0, 0, 0, 0, 0];
    const rows = sorted.map(({ i, score }, j) => {
      const group = Math.floor(j / 2);
      groups[group] += next[i] / 2;
      const offset = group === 0 ? -tiltPct : group === 4 ? tiltPct : 0;
      const weight = (10 + offset) / 100;
      // Percentage points of weight × percent return = basis points of active return.
      const contribution = offset * next[i];
      const trade = Math.abs(weight - previous[i]);
      return {
        i,
        period: period + 1,
        name: 'ABCDEFGHIJ'[i],
        yieldPct: yieldPct[i],
        momentum: momentum[i],
        score,
        group: group + 1,
        weight,
        next: next[i],
        contribution,
        trade,
      };
    });
    const benchmark = sum(next) / 10;
    const gross = sum(rows.map((r) => r.weight * r.next));
    const cost = sum(rows.map((r) => r.trade)) * bps;
    const top = sum(rows.filter((r) => r.group === 5).map((r) => r.contribution));
    const bottom = sum(rows.filter((r) => r.group === 1).map((r) => r.contribution));
    for (const r of rows) previous[r.i] = (r.weight * (1 + r.next / 100)) / (1 + gross / 100);
    nav *= 1 + gross / 100 - cost / 10000;
    index *= 1 + benchmark / 100;
    return { rows, groups, benchmark, gross, cost, top, bottom, active: top + bottom - cost, nav, index };
  });
  return { periods, nav, index };
}
