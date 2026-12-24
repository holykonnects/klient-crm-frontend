import { sortQuotationOptions } from './quotationOptionSort.js';

export const quotationCatalogKey = (category, subCategory, code) => JSON.stringify([category || '', subCategory || '', code || '']);
const clean = value => String(value ?? '').trim();

export function quotationCatalogOptions(catalog = {}) {
  const options = new Map();
  for (const [group, items] of Object.entries(catalog?.items || {})) {
    const [category, subCategory] = group.split('|||');
    if (!category || !subCategory) continue;
    for (const item of items || []) {
      if (!clean(item.code)) continue;
      const id = quotationCatalogKey(category, subCategory, item.code);
      if (options.has(id)) continue; // Same identity as the original category/subcategory/code picker.
      const title = clean(item.name) && clean(item.name) !== clean(item.code) ? clean(item.name) : clean(item.code);
      options.set(id, { id, category, subCategory, code: item.code, title, item,
        label: title === clean(item.code) ? title : title + ' (' + item.code + ')',
        search: [title, item.code, category, subCategory, item.desc].join(' ').toLowerCase() });
    }
  }
  return sortQuotationOptions([...options.values()], option => option.label + ' ' + option.category + ' ' + option.subCategory);
}

export function filterQuotationCatalogOptions(options = [], query = '', limit = 80) {
  const tokens = clean(query).toLowerCase().split(/\s+/).filter(Boolean);
  return options.filter(option => tokens.every(token => String(option.search || option.label || "").toLowerCase().includes(token))).slice(0, limit);
}

export function applyQuotationCatalogItem(row, option) {
  if (!option || row.source === 'rate-library') return row;
  const { item, category, subCategory, code } = option;
  const rate = Number(String(item.rate ?? '').replace(/[,₹\s]/g, ''));
  return { ...row, category, subCategory, itemCode: code, unit: item.unit || '',
    rate: Number.isFinite(rate) ? rate : 0, rateOverride: '', itemType: item.itemType || row.itemType || 'Equipment',
    desc: clean(item.desc) ? item.desc : [category, subCategory, code].join(' : '),
    descHtml: '', imageUrl: item.imageUrl || '', imagePreviewUrl: item.imagePreviewUrl || '', imageCategory: category, imageSubCategory: subCategory, imageItemCode: code, imageName: '', imageRemoved: false };
}

export function isBlankQuotationLine(row) {
  return !row.source && !['category', 'subCategory', 'itemCode', 'unit', 'rate', 'rateOverride', 'desc', 'descHtml', 'imageUrl', 'freight', 'installation'].some(key => clean(row[key]))
    && Number(row.qty) === 1 && !row.qtyEdited && !row.calculationEdited;
}
