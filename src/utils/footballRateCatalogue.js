// Equipment BD remains the source of the football item identity, price and description.
// Rate Library stores only the choices and quote-specific unit / quantity defaults.
const clean = value => String(value ?? '').trim();
const normalized = value => clean(value).toLowerCase().replace(/[^a-z0-9]/g, '');
export const FOOTBALL_RATE_SOURCE = 'Equipment BD: Football';
export const isFootballCategory = value => ['football', 'footballfield'].includes(normalized(value));
export const isFootballRateScope = value => normalized(value) === 'footballfield';

export function footballCatalogueKey(row) {
  if (!isFootballRateScope(row?.Scope) || !isFootballCategory(row?.Category) || !clean(row?.['Sub Category']) || !clean(row?.['Item Code'])) return '';
  return 'football-bd:' + JSON.stringify([clean(row.Category), clean(row['Sub Category']), clean(row['Item Code'])]);
}

export function footballCatalogueRates(catalog = {}) {
  const entries = new Map(), ambiguous = new Set();
  for (const [group, items] of Object.entries(catalog.items || {})) {
    const [category, subCategory] = group.split('|||');
    if (!isFootballCategory(category)) continue;
    for (const item of items) {
      const row = { Scope: 'Football Field', System: 'ALL', Category: category, 'Sub Category': subCategory, 'Item Code': item.code };
      const key = footballCatalogueKey(row);
      if (!key) continue;
      if (entries.has(key)) { ambiguous.add(key); continue; }
      entries.set(key, {
        ...row, __catalogKey: key, __catalogItemType: item.itemType || 'Equipment',
        'Include Default': 'No', Item: item.name && item.name !== item.code ? item.name : subCategory,
        Description: item.desc || subCategory, Unit: item.unit || '', 'Qty Driver': 'MANUAL',
        'Thickness/Factor': 1, Rate: item.rateMissing || item.rate === '' || item.rate == null ? '' : item.rate,
        'Source/Comment': FOOTBALL_RATE_SOURCE,
      });
    }
  }
  return [...entries.values()].filter(row => !ambiguous.has(row.__catalogKey));
}

// Unconfigured catalogue entries are available immediately, but never included by default.
// Saved rows take precedence for settings; price and description follow the linked BD item.
export function mergeFootballCatalogueRates(saved = [], catalog = {}) {
  const actual = new Map(footballCatalogueRates(catalog).map(row => [row.__catalogKey, row]));
  const linked = new Map();
  const ordinary = [];
  for (const row of saved) {
    const key = footballCatalogueKey(row);
    if (!key) { ordinary.push(row); continue; }
    if (!linked.has(key)) linked.set(key, []);
    linked.get(key).push(row);
  }
  const merged = [...ordinary];
  for (const [key, live] of actual) {
    const rows = linked.get(key) || [];
    if (!rows.length) { merged.push(live); continue; }
    for (const row of rows) {
      merged.push({ ...live, ...row, __catalogKey: key, __catalogItemType: live.__catalogItemType,
        __catalogMissing: rows.length > 1, 'Source/Comment': FOOTBALL_RATE_SOURCE,
        Rate: live.Rate, Description: live.Description,
        Item: clean(row.Item) || live.Item, Unit: clean(row.Unit) || live.Unit });
    }
    linked.delete(key);
  }
  for (const [key, rows] of linked) for (const row of rows) merged.push({ ...row, __catalogKey: key, __catalogMissing: true, Rate: '' });
  return merged;
}

export function footballRateIssues(rows = []) {
  return rows.filter(row => row.footballCatalogueItem || String(row.libraryKey || '').startsWith('football-bd:')).flatMap(row => {
    const label = row.libraryItem || row.displayItem || row.itemCode;
    const issues = [];
    if (row.footballCatalogueMissing) issues.push(label + ': linked Equipment BD entry is missing or duplicated.');
    const override = row.rateOverride !== undefined && row.rateOverride !== null && clean(row.rateOverride) !== '' && Number.isFinite(Number(row.rateOverride)) && Number(row.rateOverride) >= 0;
    if (!override && (row.footballRateMissing || row.rate == null || clean(row.rate) === '')) issues.push(label + ': enter the unit price.');
    if (!clean(row.unit)) issues.push(label + ': select the unit.');
    if (!(Number(row.qty) > 0)) issues.push(label + ': enter a positive quantity.');
    return issues;
  });
}
