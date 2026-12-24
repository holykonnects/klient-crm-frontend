import { quotationCatalogKey } from './quotationCatalogPicker.js';
const norm = v => String(v ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
// These aliases correspond to the existing Track & Field catalogue's subcategories.
// Matching still requires one identical photograph across every variant.
const trackSubcategoryAliases = {
  subgradepreparation: 'subgrade', tackcoatwmm: 'tackcoating', tackcoatbituminous: 'tackcoatingonbm',
  drainexcavation: 'trenching', rccdraincover: 'draincover', bw: 'brickwork',
};
const track = new Set(['track','trackfield','trackandfield','athletics','athletic','athletictrack']);

export function quotationImageCategoryHint(row = {}, options = [], athletic = false) {
  const preferred = norm(row.imageCategory || row.category);
  if (preferred) return options.find(o => norm(o.category) === preferred)?.category || '';
  const scope = norm(row.scope || row.Scope || row.categoryHint);
  if (scope === 'footballfield' || scope === 'football') return options.find(o => norm(o.category) === 'football')?.category || '';
  if (athletic) return options.find(o => track.has(norm(o.category)))?.category || '';
  return '';
}

// Never substitute a different product for a complete catalogue selection.
// For unlinked BOQ rows only an exact, unambiguous item name/code/subcategory is eligible.
export function matchQuotationImage(row = {}, options = [], { athletic = false } = {}) {
  if (row.imageRemoved || row.imageMappingEdited || row.imageUrl) return null;
  const category = row.imageCategory || row.category;
  const sub = row.imageSubCategory || row.subCategory;
  const code = row.imageItemCode || row.itemCode;
  if (category && sub && code) {
    const id = quotationCatalogKey(category, sub, code);
    const match = options.find(o => o.id === id);
    return match?.item.imageUrl ? match : null;
  }
  const name = norm(row.libraryItem || row.item || row.displayItem);
  if (!name) return null;
  const hint = quotationImageCategoryHint(row, options, athletic);
  if (athletic && !hint && !category) return null;
  const alias = athletic && track.has(norm(hint)) ? trackSubcategoryAliases[name] : '';
  const matching = options.filter(o => (!category || norm(o.category) === norm(category))
    && (!hint || norm(o.category) === norm(hint))
    && (!sub || norm(o.subCategory) === norm(sub))
    && ([o.title, o.code, o.subCategory].some(value => norm(value) === name) || (alias && norm(o.subCategory) === alias)));
  // Ambiguous variants, including variants with missing images, must not be guessed.
  const urls = [...new Set(matching.map(o => o.item.imageUrl || ''))];
  return matching.length && urls.length === 1 && urls[0] ? matching[0] : null;
}

export function autoQuotationImage(row, options, settings) {
  if (row.imageRemoved) return row;
  if (row.imageUrl) {
    const same = options.find(option => option.item.imageUrl === row.imageUrl && option.item.imagePreviewUrl);
    return same && same.item.imagePreviewUrl !== row.imagePreviewUrl ? { ...row, imagePreviewUrl: same.item.imagePreviewUrl } : row;
  }
  const option = matchQuotationImage(row, options, settings);
  if (!option) return row;
  return { ...row, imageUrl: option.item.imageUrl, imagePreviewUrl: option.item.imagePreviewUrl || '', imageCategory: option.category, imageSubCategory: option.subCategory, imageItemCode: option.code, imageAutoMatched: true };
}

// Equipment BD often uses the same photo for every thickness/size variant.
// Browse one thumbnail per exact photo/category/subcategory, not one per rate code.
export function distinctQuotationPhotos(options = []) {
  const grouped = new Map();
  for (const option of options) {
    if (!option.item.imageUrl) continue;
    const key = JSON.stringify([option.category, option.subCategory, String(option.item.imageUrl).trim()]);
    if (!grouped.has(key)) grouped.set(key, { ...option, codes: [option.code] });
    else grouped.get(key).codes.push(option.code);
  }
  return [...grouped.values()];
}
