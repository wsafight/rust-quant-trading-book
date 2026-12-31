// Reject empty input, hexadecimal, exponents and accidentally pasted units.
export function decimal(value: string): number | null {
  const text = value.trim().replace(/^[−－–]/, '-');
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) return null;
  const number = Number(text);
  return Number.isFinite(number) ? number : null;
}
