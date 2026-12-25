// Builder fields labelled % are percentage points, even for 1 or 0.5.
// Earlier saved revisions mixed percentage points and decimal fractions;
// preserve the effective historic value when opening them for editing.
export function quotationPercent(value, unit) {
  const numeric = Number(String(value ?? '').trim().replace(/[,₹%\s]/g, ''));
  if (!Number.isFinite(numeric)) return 0;
  return unit === 'points' || numeric > 1 || String(value).includes('%') ? numeric / 100 : numeric;
}
export function quotationPercentFields(values = {}, fields = []) {
  if (values.percentUnit === 'points') return values;
  return { ...values, percentUnit: 'points', ...Object.fromEntries(fields.filter(field => Object.hasOwn(values, field)).map(field => [field, values[field] === '' ? '' : Number((quotationPercent(values[field], values.percentUnit) * 100).toFixed(10))])) };
}
