export function isQuotationChargeAmount(value) {
  const text = String(value ?? '').trim().replace(/^Extra:\s*/i, '').replace(/^(?:₹|INR|Rs\.?)\s*/i, '').replace(/,/g, '');
  return /^\d+(?:\.\d*)?$/.test(text);
}
export function quotationChargeAmount(value) {
  const text = String(value ?? '').trim().replace(/^Extra:\s*/i, '').replace(/^(?:₹|INR|Rs\.?)\s*/i, '').replace(/,/g, '');
  return isQuotationChargeAmount(value) ? Number(text) : 0;
}
export function quotationCommercialSummary(items = [], field) {
  const entries = items.flatMap((item, index) => {
    const value = String(item[field] ?? '').trim();
    return value ? [{ serial: index + 1, item: item.displayItem || item.libraryItem || item.item || item.itemCode || `Item ${index + 1}`, value }] : [];
  });
  return { entries, amount: entries.reduce((sum, entry) => sum + quotationChargeAmount(entry.value), 0) };
}

export function quotationCommercialLabel(label) {
  return label;
}

export function quotationCommercialValue(summary, globalValue = '') {
  const values = [globalValue, ...summary.entries.map(entry => entry.value)].map(value => String(value ?? '').trim()).filter(Boolean);
  const wording = [...new Set(values.filter(value => !isQuotationChargeAmount(value)))];
  const amount = quotationChargeAmount(globalValue) + summary.amount;
  if (!wording.length) return values.length ? amount : 'Extra';
  return [...(amount ? [`₹ ${amount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`] : []), ...wording].join('; ');
}

// Printed spreadsheet formulas must receive numeric charges in amount cells.
// Keep explanatory text separate so it is never lost or accidentally taxed.
export function quotationPrintableCommercial(summary, label, globalValue = '') {
  const values = [globalValue, ...summary.entries.map(entry => entry.value)].map(value => String(value ?? '').trim()).filter(Boolean);
  const wording = [...new Set(values.filter(value => !isQuotationChargeAmount(value)))];
  const amount = quotationChargeAmount(globalValue) + summary.amount;
  if (!wording.length) return { label, value: values.length ? amount : 'Extra' };
  const phrase = wording.join('; ');
  if (amount !== 0) return { label: label + '\n' + phrase, value: amount };
  if (phrase.length > 45 || phrase.includes('\n')) return { label: label + '\n' + phrase, value: 'As stated' };
  return { label, value: phrase };
}
