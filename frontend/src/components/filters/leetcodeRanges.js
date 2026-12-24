export function parseRange(min, max, { lower, upper, integer = false }) {
  const parse = value => value === '' ? null : Number(value);
  const a = parse(min), b = parse(max);
  const valid = value => value === null || (Number.isFinite(value) && value >= lower && value <= upper && (!integer || Number.isSafeInteger(value)));
  if (!valid(a) || !valid(b) || (a !== null && b !== null && a > b)) return { valid: false, value: null };
  return { valid: true, value: a === null && b === null ? null : { min: a, max: b } };
}
