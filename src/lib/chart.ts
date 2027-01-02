/** Map a numeric interval to SVG coordinates, including inverted y axes. */
export function linearScale(min: number, max: number, start: number, end: number, minSpan = 0) {
  const span = Math.max(minSpan, max - min);
  return (value: number) => span ? start + ((value - min) / span) * (end - start) : (start + end) / 2;
}

export function linePath<T>(values: readonly T[], point: (value: T, index: number) => [number, number]) {
  return values.map((value, index) => {
    const [x, y] = point(value, index);
    return `${index ? 'L' : 'M'} ${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join(' ');
}
