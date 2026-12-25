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

// Natural football BOQ sequence, from the supplied IIT Tirupati quotation (03 Oct 2026).
// This is presentation order only. A code match here does NOT certify a specification,
// change unit prices, or enable a default. Unlisted variants follow the reference items.
const referenceCodeOrder = {
  'F:RD': 1, 'F:SG': 2, 'F:EXC': 3, 'F:PCC:1:3:6': 4,
  'F:PVC': 5, 'F:NWG': 6, 'F:AGG': 7, 'F:SGE': 8, 'F:MRE': 9,
  'F:RS': 10, 'F:CCPT': 11, 'F:NG': 12, 'F:DC:1000X450X75': 18,
  GP: 19, MGP: 19, 'F:PSS': 20,
};
const referenceNames = [
  ['Surface Preparation', 'Surface Prepration', 'Rubbish Disposal'],
  ['Subgrade Preparation', 'Subgrade Prepration', 'Sub-grade Preparation'],
  ['Trenching for Subsoil Drainage System'],
  ['PCC (1:3:6) (50 mm thick)'],
  ['PVC Perforated Pipe (6kg/cm2) Dia-100mm (ID)'],
  ['Non Woven Geotextile (150 GSM)'],
  ['Filling of aggregate'], ['Good Earth'], ['Manure'], ['River Sand'], ['Cocopeat'],
  ['Natural Grass (1 mtr X 1 mtr)'], ['Excavation for Drain'], ['PCC for Drain'],
  ['Brick work for Drain'], ['PCC Coping (50mm thick)'], ['Plaster work for Drain'],
  ['RCC Drain Cover'], ['Football Goal Post'], ['Automatic Sprinkler System'],
  ['High Mast Pole'], ['Climbing Mechanism'], ['LED Sports Luminaire'],
  ['Feeder Pillar Box'], ['High Mast Lighting Distribution Board'],
  ['2 Core 1.5 Sq mm Cable'], ['GI Plate Earthing'], ['4 Core 70 Sq mm Cable'],
  ['4 Core 25 Sq mm Cable'], ['Pole Foundation and Erection'],
];
const referenceNameOrder = new Map(referenceNames.flatMap((labels, index) => labels.map(label => [normalized(label), index + 1])));
export function naturalFootballReferenceOrder(row) {
  const code = clean(row['Item Code']).toUpperCase();
  // Prefer exact line-item names for separately configured drain variants.
  return referenceNameOrder.get(normalized(row.Item)) || referenceCodeOrder[code] || Number.MAX_SAFE_INTEGER;
}
export function orderFootballRateRows(rows = []) {
  const football = rows.filter(row => isFootballRateScope(row.Scope))
    .sort((a, b) => naturalFootballReferenceOrder(a) - naturalFootballReferenceOrder(b));
  let index = 0;
  return rows.map(row => isFootballRateScope(row.Scope) ? football[index++] : row);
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
      // Do not replace a conflicting row's description or silently drop it.
      // Both rows need a visible, independent identity and an explicit mapping fix.
      if (rows.length > 1) { merged.push({ ...row, __catalogKey: key, __catalogMissing: true, __savedRate: row.Rate, Rate: '' }); continue; }
      merged.push({ ...live, ...row, __catalogKey: key, __catalogItemType: live.__catalogItemType,
        __catalogMissing: rows.length > 1, 'Source/Comment': FOOTBALL_RATE_SOURCE,
        Rate: live.Rate, Description: live.Description,
        Item: clean(row.Item) || live.Item, Unit: clean(row.Unit) || live.Unit });
    }
    linked.delete(key);
  }
  for (const [key, rows] of linked) for (const row of rows) merged.push({ ...row, __catalogKey: key, __catalogMissing: true, __savedRate: row.Rate, Rate: '' });
  return orderFootballRateRows(merged);
}

export function footballRateIssues(rows = []) {
  return rows.filter(row => row.footballCatalogueItem || String(row.libraryKey || '').startsWith('football-bd:')).flatMap(row => {
    const label = row.libraryItem || row.displayItem || row.itemCode;
    const issues = [];
    if (row.footballCatalogueMissing) issues.push(label + ': linked Equipment BD entry is missing or duplicated.');
    const override = row.rateOverride !== undefined && row.rateOverride !== null && clean(row.rateOverride) !== '' && Number.isFinite(Number(row.rateOverride)) && Number(row.rateOverride) >= 0;
    if (!override && (row.footballRateMissing || row.rate == null || clean(row.rate) === '')) issues.push(label + ': enter the unit price.');
    if (!clean(row.unit)) issues.push(label + ': select the unit.');
    if (!(Number(row.qty) > 0)) issues.push(label + ': enter a positive quantity' + (row.qtyDriver === 'AREA_X_FACTOR' && ['CUM', 'M3', 'M³'].includes(clean(row.unit).toUpperCase()) ? ' or layer thickness in mm.' : '.'));
    if (!row.qtyEdited && !row.calculationEdited && row.itemCode === 'F:PVC' && row.qtyDriver === 'PERIMETER') issues.push(label + ': confirm actual subsoil pipe run length; it is not necessarily the perimeter.');
    if (!row.qtyEdited && !row.calculationEdited && ['CUM', 'M3', 'M³'].includes(clean(row.unit).toUpperCase()) && row.qtyDriver === 'AREA_X_FACTOR' && Number(row.factor) === 1)
      issues.push(label + ': confirm the 1 metre equivalent depth or enter the measured volume.');
    if (!row.qtyEdited && !row.calculationEdited && ['JOB', 'LS', 'SET', 'EACH', 'NOS'].includes(clean(row.unit).toUpperCase()) && row.qtyDriver && row.qtyDriver !== 'MANUAL')
      issues.push(label + ': use a fixed quantity for this unit or confirm the calculation.');
    return issues;
  });
}
