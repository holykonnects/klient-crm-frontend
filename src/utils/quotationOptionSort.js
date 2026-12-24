// Sort dropdowns by their visible labels, without mutating source lists or selected IDs.
const collator = new Intl.Collator('en-IN', { sensitivity: 'base', numeric: true });
export function sortQuotationOptions(options = [], label = value => value) {
  return [...options].sort((a, b) => collator.compare(String(label(a) ?? '').trim(), String(label(b) ?? '').trim()));
}
export function quotationItemLabel(item) {
  return item.name && item.name !== item.code ? `${item.code} — ${item.name}` : item.code;
}
