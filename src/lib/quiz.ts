/** Stable permutation: the server and hydrating client must agree on option positions. */
export function optionOrder(question: string, count: number): number[] {
  let seed = 17;
  for (const ch of question) seed = (Math.imul(seed, 31) + ch.charCodeAt(0)) >>> 0;
  const indices = Array.from({ length: count }, (_, i) => i);
  for (let i = count - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = Math.floor(((i + 1) * seed) / 2 ** 32);
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  return indices;
}
