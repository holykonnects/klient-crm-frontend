import { isQuotationChargeAmount, quotationChargeAmount } from './quotationCommercials.js';

export function quotationOutputRows(rows = [], pricing = {}) {
  const amount = Number(pricing.certificationAmount) || 0;
  return amount > 0 ? [...rows, {
    displayItem: 'Line Marking & Class II Certification', libraryItem: 'Line Marking & Class II Certification',
    desc: 'Line Marking & Class II Certification', descOverride: 'Line Marking & Class II Certification',
    qty: 1, rate: amount, rateOverride: '', unit: 'Job', itemType: 'Non Equipment', source: 'certification',
  }] : rows;
}

export function applyQuotationCommercialSettings(rows = [], settings = {}) {
  return rows.map(row => {
    const next = { ...row };
    for (const field of ['freight', 'installation']) {
      const setting = settings[field];
      if (setting?.enabled === false) next[field] = '';
      else if (setting?.mode === 'all') next[field] = Object.hasOwn(setting, 'totalValue') || isQuotationChargeAmount(setting.value) ? '' : (setting.value ?? 'Included');
    }
    return next;
  });
}

// All items is a single quotation-level charge, never a charge per row.
// Older drafts may have a separate global charge; preserve it until explicitly edited.
export function allItemsChargeValue(setting = {}, previousGlobal = '') {
  if (Object.hasOwn(setting, 'totalValue')) return setting.totalValue;
  if (isQuotationChargeAmount(setting.value)) return setting.value;
  if (String(previousGlobal ?? '').trim() && (quotationChargeAmount(previousGlobal) > 0 || !isQuotationChargeAmount(previousGlobal))) return previousGlobal;
  return setting.value ?? 'Included';
}

export function applyQuotationCommercialPricing(pricing = {}, settings = {}) {
  const next = { ...pricing };
  for (const field of ['freight', 'installation']) {
    const setting = settings[field];
    const key = field + 'Amount';
    if (setting?.enabled === false) next[key] = '';
    else if (setting?.mode === 'all') next[key] = allItemsChargeValue(setting, pricing[key]);
  }
  return next;
}
