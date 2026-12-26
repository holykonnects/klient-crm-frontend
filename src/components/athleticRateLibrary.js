import { autoQuotationImage } from '../utils/quotationImageMatch.js';
import { quotationCatalogOptions } from '../utils/quotationCatalogPicker.js';
import { footballCatalogueKey } from '../utils/footballRateCatalogue.js';
const clean = value => String(value ?? '').trim();

const numberValue = value => {
  const parsed = Number(clean(value).replace(/[₹,%\s,]/g, ''));
  return Number.isFinite(parsed) ? parsed : 0;
};

const enabled = value => ['yes', 'true', '1', 'enabled', 'include'].includes(clean(value).toLowerCase());

const normalized = value => clean(value).toLowerCase().replace(/[^a-z0-9]/g, '');

const pick = (row, names) => {
  for (const name of names) if (clean(row?.[name])) return row[name];
  const keys = Object.keys(row || {});
  for (const name of names) {
    const key = keys.find(candidate => normalized(candidate) === normalized(name));
    if (key && clean(row[key])) return row[key];
  }
  return '';
};

export function athleticQuantity(driver, factor, context = {}) {
  const mode = clean(driver).toUpperCase();
  const multiplier = numberValue(factor);
  const area = numberValue(context.area);
  const perimeter = numberValue(context.perimeter);
  if (mode === 'AREA') return area;
  if (mode === 'AREA_X_FACTOR') return area * multiplier;
  if (mode === 'PERIMETER') return perimeter;
  if (mode === 'PERIMETER_X_FACTOR') return perimeter * multiplier;
  return clean(factor) === '' ? 1 : multiplier;
}

export function updateAthleticCalculation(row, driver, factor, context) {
  const qty = athleticQuantity(driver, factor, context);
  return { ...row, qtyDriver: driver, factor, calculationEdited: true, qtyEdited: driver === 'MANUAL', qty, suggestedQty: qty };
}

export function athleticVolume(area, depth, depthUnit = 'mm') {
  const divisor = { mm: 1000, cm: 100, m: 1 }[depthUnit];
  const sqm = Number(String(area ?? '').trim().replace(/,/g, ''));
  const thickness = Number(String(depth ?? '').trim());
  if (!divisor || !String(area ?? '').trim() || !String(depth ?? '').trim()
    || !Number.isFinite(sqm) || !Number.isFinite(thickness) || sqm <= 0 || thickness <= 0) return null;
  const depthMetres = thickness / divisor;
  const volume = sqm * depthMetres;
  return Number.isFinite(volume) && volume > 0 ? { depthMetres, volume } : null;
}

export function applyAthleticVolume(row, { area, depth, depthUnit, linkedArea }) {
  const result = athleticVolume(area, depth, depthUnit);
  if (!result) throw new Error('Enter a positive area and thickness.');
  return {
    ...updateAthleticCalculation(row, linkedArea ? 'AREA_X_FACTOR' : 'MANUAL',
      linkedArea ? result.depthMetres : result.volume, { area }),
    unit: 'CUM', unitEdited: true, volumeDepthMetres: result.depthMetres,
  };
}

const volumeUnit = value => {
  const unit = clean(value).toUpperCase().replace(/\s/g, '');
  if (['SQM', 'M2', 'M²'].includes(unit)) return 'SQM';
  if (['CUM', 'M3', 'M³'].includes(unit)) return 'CUM';
  return unit;
};

export function isFootballLayerRow(row = {}) {
  return isFootballFieldScope(row.scope || row.Scope) && volumeUnit(row.unit || row.Unit) === 'CUM'
    && (row.qtyDriver === 'AREA_X_FACTOR' || row.libraryQtyDriver === 'AREA_X_FACTOR' || row['Qty Driver'] === 'AREA_X_FACTOR');
}

export function footballLayerDepthInput(row = {}) {
  return row.qtyEdited || row.qtyDriver !== 'AREA_X_FACTOR' || !(Number(row.factor) > 0) ? '' : Number((Number(row.factor) * 1000).toFixed(6));
}

export function updateFootballLayerDepth(row, millimetres, context) {
  const depth = Number(millimetres);
  return updateAthleticCalculation(row, 'AREA_X_FACTOR', clean(millimetres) !== '' && Number.isFinite(depth) && depth > 0 ? depth / 1000 : '', athleticRowContext(row, context));
}

export function athleticUnitDepth(row) {
  const depth = volumeUnit(row.unit) === 'CUM' && row.qtyDriver === 'AREA_X_FACTOR'
    ? Number(row.factor) : Number(row.volumeDepthMetres)
      || (volumeUnit(row.libraryUnit) === 'CUM' && row.libraryQtyDriver === 'AREA_X_FACTOR' ? Number(row.libraryFactor) : 0);
  return Number.isFinite(depth) && depth > 0 ? depth : null;
}

export function athleticCalculationLabel(row) {
  if (row.qtyEdited || row.qtyDriver === 'MANUAL') return 'Manual quantity';
  const factor = numberValue(row.factor);
  if (row.qtyDriver === 'AREA') return 'Quoted surface area';
  if (row.qtyDriver === 'AREA_X_FACTOR') return volumeUnit(row.unit) === 'CUM'
    ? `Area x ${Number((factor * 1000).toFixed(6))} mm depth` : `Area x ${factor}`;
  if (row.qtyDriver === 'PERIMETER') return 'Drain / edge perimeter';
  if (row.qtyDriver === 'PERIMETER_X_FACTOR') return `Perimeter x ${factor} section / factor`;
  return 'Manual quantity';
}

export function convertAthleticUnit(row, unit, depthMetres = athleticUnitDepth(row)) {
  const from = volumeUnit(row.unit);
  const to = volumeUnit(unit);
  if (from === to || !['SQM', 'CUM'].includes(from) || !['SQM', 'CUM'].includes(to)) {
    return { ...row, unit, unitEdited: true };
  }
  if (!Number.isFinite(depthMetres) || depthMetres <= 0) return null;
  const quantity = numberValue(row.qty);
  const qty = to === 'CUM' ? quantity * depthMetres : quantity / depthMetres;
  if (!Number.isFinite(qty)) return null;
  const linked = !row.qtyEdited && (from === 'SQM' ? row.qtyDriver === 'AREA' : row.qtyDriver === 'AREA_X_FACTOR');
  return {
    ...row, unit, unitEdited: true, volumeDepthMetres: depthMetres,
    qty, suggestedQty: qty, calculationEdited: true, qtyEdited: !linked,
    qtyDriver: linked ? (to === 'CUM' ? 'AREA_X_FACTOR' : 'AREA') : 'MANUAL',
    factor: linked ? (to === 'CUM' ? depthMetres : 1) : qty,
  };
}

export function athleticDrainPerimeter(config = {}, presets = []) {
  const override = clean(config.drainPerimeter);
  if (override !== '') return numberValue(override);
  const preset = (presets || []).find(row => clean(row?.Preset) === clean(config.preset));
  return numberValue(pick(preset, ['Drain Perimeter'])) || numberValue(config.lengthPerimeter);
}

export const isFootballFieldScope = scope => normalized(scope) === 'footballfield';

// Football geometry is independent of the track surface and drain perimeter.
export function footballGeometry(config = {}) {
  const length = numberValue(config.footballLength), breadth = numberValue(config.footballBreadth);
  const rectangular = length > 0 && breadth > 0;
  return {
    area: clean(config.footballArea) !== '' ? numberValue(config.footballArea) : rectangular ? length * breadth : 0,
    perimeter: clean(config.footballPerimeter) !== '' ? numberValue(config.footballPerimeter) : rectangular ? 2 * (length + breadth) : 0,
  };
}

// Editing field dimensions recalculates only geometry-linked saved football
// quantities. Do not consult the catalogue or refresh rates, drivers, descriptions,
// units, images, or default membership. Manual quantities remain fixed.
export function recalculateSavedFootballGeometry(rows = [], context = {}) {
  return rows.map(row => {
    if (!isFootballFieldScope(row.scope) || row.qtyEdited || !['AREA', 'AREA_X_FACTOR', 'PERIMETER', 'PERIMETER_X_FACTOR'].includes(clean(row.qtyDriver).toUpperCase())) return row;
    const qty = athleticQuantity(row.qtyDriver, row.factor, athleticRowContext(row, context));
    return { ...row, qty, suggestedQty: qty };
  });
}

// A saved quote is frozen until the user explicitly requests a scope refresh.
// Reconcile only football rows, never silently reprice its track or manual lines.
export function reconcileFootballRows(existingRows, generatedRows, excludedKeys, context) {
  const isManagedFootball = row => row.source === 'rate-library' && isFootballFieldScope(row.scope);
  const generated = generatedRows.filter(isManagedFootball);
  const refreshed = reconcileAthleticRows(existingRows.filter(isManagedFootball), generated, excludedKeys, context);
  const byKey = new Map(refreshed.map(row => [row.libraryKey, row]));
  const retained = existingRows.flatMap(row => {
    if (!isManagedFootball(row)) return [row];
    const next = byKey.get(row.libraryKey);
    if (!next) return [];
    byKey.delete(row.libraryKey);
    return [next];
  });
  return [...retained, ...byKey.values()];
}


export function athleticRateKey(row, index = 0) {
  if (row.__catalogMissing && row.__rowNumber) return `football-conflict:${row.__rowNumber}`;
  if (row.__catalogKey || footballCatalogueKey(row)) return row.__catalogKey || footballCatalogueKey(row);
  return `rate-library:${numberValue(row.__rowNumber) || index + 2}:${normalized(pick(row, ['Item']))}`;
}

export function athleticRowContext(row, context = {}) {
  if (isFootballFieldScope(row?.scope || row?.Scope)) return { area: context.footballArea || 0, perimeter: context.footballPerimeter || 0 };
  if (row?.fieldEventId) return { ...context, area: row.fieldEventArea };
  return context;
}

export function athleticRateScopeApplies(row, config = {}) {
  const scope = normalized(pick(row, ['Scope']));
  if (isFootballFieldScope(scope)) return enabled(config.footballField);
  if (scope === 'civil' && normalized(config.civilWorks) !== 'yes') return false;
  if (scope === 'drainage' && normalized(config.drainageWorks) !== 'yes') return false;
  if (scope === 'equipment' && normalized(config.trackEquipment) !== 'yes') return false;
  if (scope === 'installation' && normalized(config.installation) === 'extra') return false;
  const system = normalized(pick(row, ['System']));
  return !system || system === 'all' || system === normalized(config.surfaceSystem);
}

// Explicitly adding one rate is independent of the bulk Civil, Drainage,
// Track Equipment and Installation switches. Surface systems are mutually
// exclusive; football still requires the independent football geometry.
export function athleticExplicitRateApplies(row, config = {}) {
  if (isFootballFieldScope(pick(row,['Scope']))) return enabled(config.footballField);
  const system=normalized(pick(row,['System']));
  return !system || system==='all' || system===normalized(config.surfaceSystem);
}
export function athleticRateApplies(row, config = {}, index = 0) {
  const selected=(config.optionalRateKeys || []).includes(athleticRateKey(row,index));
  return (enabled(pick(row,['Include Default']))&&athleticRateScopeApplies(row,config)) ||
    (selected&&athleticExplicitRateApplies(row,config));
}

// Keep the original optional-rate helper for the catalogue view. For the
// quote's individual picker also expose missing standard rows (e.g. one
// Equipment item while bulk Track Equipment defaults are disabled).
export function athleticRateSelectionOptions(rateLibrary=[], config={}, rows=[]) {
  const present=new Set(rows.map(row=>row.libraryKey).filter(Boolean));
  const selected=new Set(config.optionalRateKeys||[]);
  const result=new Map();
  rateLibrary.forEach((row,index)=>{
    if(!athleticExplicitRateApplies(row,config))return;
    const key=athleticRateKey(row,index), standard=enabled(pick(row,['Include Default']));
    if(standard&&present.has(key)&&!selected.has(key))return;
    if(!result.has(key))result.set(key,{key,label:clean(pick(row,['Item'])),scope:clean(pick(row,['Scope'])),standard});
  });
  return [...result.values()];
}

export function missingAthleticDefaults(existing=[], generated=[], excludedKeys=[]) {
  const existingKeys=new Set(existing.map(row=>row.libraryKey).filter(Boolean)), excluded=new Set(excludedKeys);
  const result=[];
  for(const row of generated){
    if(!row.libraryKey||existingKeys.has(row.libraryKey)||excluded.has(row.libraryKey))continue;
    existingKeys.add(row.libraryKey);result.push(row);
  }
  return result;
}

export function reconcileSelectedAthleticRows(current=[], generated=[], removedKeys=[], selectedKeys=[]) {
  const removed=new Set(removedKeys),selected=new Set(selectedKeys);
  const kept=current.filter(row=>!removed.has(row.libraryKey));
  return [...kept,...missingAthleticDefaults(kept,generated.filter(row=>selected.has(row.libraryKey)))];
}

export function athleticOptionalRates(rateLibrary = [], config = {}) {
  return rateLibrary.flatMap((row, index) => !enabled(pick(row, ['Include Default'])) && athleticRateScopeApplies(row, config)
    ? [{ key: athleticRateKey(row, index), label: clean(pick(row, ['Item'])), scope: clean(pick(row, ['Scope'])) }] : []);
}

export function buildAthleticDefaultRows(rateLibrary = [], config = {}, context = {}, catalog = {}) {
  const seenFootball = new Set();
  const imageOptions = quotationCatalogOptions(catalog);
  return rateLibrary.flatMap((libraryRow, index) => {
    if (!athleticRateApplies(libraryRow, config, index)) return [];
    if (libraryRow.__catalogKey && !libraryRow.__catalogMissing) {
      if (seenFootball.has(libraryRow.__catalogKey)) return [];
      seenFootball.add(libraryRow.__catalogKey);
    }
    const category = clean(pick(libraryRow, ['Category', 'Court']));
    const subCategory = clean(pick(libraryRow, ['Sub Category', 'SubCategory', 'Sub-Category']));
    const itemCode = clean(pick(libraryRow, ['Item Code', 'Equipment Item Code', 'Catalog Item']));
    const catalogItem = libraryRow.__catalogMissing ? undefined : (catalog.items?.[`${category}|||${subCategory}`] || []).find(item => item.code === itemCode);
    const libraryItem = clean(pick(libraryRow, ['Item'])) || `Athletic item ${index + 1}`;
    const driver = clean(pick(libraryRow, ['Qty Driver', 'Quantity Driver'])) || 'MANUAL';
    const factorValue = pick(libraryRow, ['Thickness/Factor', 'Factor']);
    const libraryFactor = driver.toUpperCase() === 'MANUAL' && numberValue(factorValue) === 0 ? '' : numberValue(factorValue);
    // One metre was a placeholder in the original football catalogue, not an
    // approved layer depth. Never extend its price until the quote specifies it.
    const factor = isFootballLayerRow(libraryRow) && Number(libraryFactor) === 1 ? '' : libraryFactor;
    const qty = athleticQuantity(driver, factor, athleticRowContext(libraryRow, context));
    const rowNumber = numberValue(libraryRow.__rowNumber) || index + 2;
    const row = {
      source: 'rate-library',
      libraryKey: athleticRateKey(libraryRow, index),
      libraryRowNumber: rowNumber,
      libraryItem,
      scope: clean(pick(libraryRow, ['Scope'])),
      system: clean(pick(libraryRow, ['System'])),
      qtyDriver: driver,
      factor,
      libraryQtyDriver: driver,
      libraryFactor,
      libraryUnit: clean(pick(libraryRow, ['Unit'])) || catalogItem?.unit || '',
      suggestedQty: qty,
      qty,
      qtyEdited: false,
      category,
      subCategory,
      itemCode,
      rate: libraryRow.__catalogKey && clean(libraryRow.Rate) === '' ? '' : numberValue(pick(libraryRow, ['Rate', 'Unit Price'])),
      footballCatalogueItem: isFootballFieldScope(pick(libraryRow, ['Scope'])),
      footballCatalogueMissing: Boolean(libraryRow.__catalogMissing),
      footballRateMissing: Boolean(isFootballFieldScope(pick(libraryRow, ['Scope'])) && clean(pick(libraryRow, ['Rate', 'Unit Price'])) === ''),
      rateOverride: '',
      unit: clean(pick(libraryRow, ['Unit'])) || catalogItem?.unit || '',
      desc: clean(pick(libraryRow, ['Description'])) || catalogItem?.desc || libraryItem,
      descHtml: '',
      imageUrl: catalogItem?.imageUrl || clean(pick(libraryRow, ['Images', 'Image URL', 'ImageURL'])),
      imagePreviewUrl: catalogItem?.imagePreviewUrl || '',
      itemType: normalized(pick(libraryRow, ['Scope'])) === 'equipment' || (isFootballFieldScope(pick(libraryRow, ['Scope'])) && catalogItem?.itemType === 'Equipment') ? 'Equipment' : 'Non Equipment',
      freight: clean(pick(libraryRow, ['Freight'])),
      installation: clean(pick(libraryRow, ['Installation'])),
    };
    return [libraryRow.__catalogMissing ? row : autoQuotationImage(row, imageOptions, { athletic: true })];
  });
}

export function reconcileAthleticRows(existingRows = [], generatedRows = [], excludedKeys = [], context = {}) {
  const excluded = new Set(excludedKeys);
  const existingLibrary = new Map(existingRows.filter(row => row.source === 'rate-library').map(row => [row.libraryKey, row]));
  const defaults = generatedRows.filter(row => !excluded.has(row.libraryKey)).map(row => {
    const existing = existingLibrary.get(row.libraryKey);
    if (!existing) return row;
    return {
      ...row,
      ...existing,
      rate: row.rate,
      scope: row.scope,
      system: row.system,
      libraryQtyDriver: row.libraryQtyDriver,
      libraryFactor: row.libraryFactor,
      libraryUnit: row.libraryUnit,
      fieldEventArea: row.fieldEventArea,
      fieldEventRateMissing: row.fieldEventRateMissing,
      footballCatalogueItem: row.footballCatalogueItem,
      footballCatalogueMissing: row.footballCatalogueMissing,
      footballRateMissing: row.footballRateMissing,
      qtyDriver: existing.calculationEdited ? existing.qtyDriver : row.qtyDriver,
      factor: existing.calculationEdited ? existing.factor : row.factor,
      imageUrl: existing.imageMappingEdited || existing.imageRemoved ? existing.imageUrl : (row.imageUrl || existing.imageUrl),
      imagePreviewUrl: existing.imageMappingEdited || existing.imageRemoved ? existing.imagePreviewUrl :
        row.imageUrl ? (row.imagePreviewUrl || (row.imageUrl === existing.imageUrl ? existing.imagePreviewUrl : '')) : existing.imagePreviewUrl,
      unit: existing.unitEdited ? existing.unit : row.unit,
      desc: existing.descEdited ? existing.desc : row.desc,
      descHtml: existing.descEdited ? existing.descHtml : row.descHtml,
      suggestedQty: row.suggestedQty,
      qty: existing.qtyEdited ? existing.qty : existing.calculationEdited
        ? athleticQuantity(existing.qtyDriver, existing.factor, athleticRowContext(row, context)) : row.qty,
    };
  });
  const defaultsByKey = new Map(defaults.map(row => [row.libraryKey, row]));
  const preserved = existingRows.flatMap(row => {
    if (row.source === 'rate-library') {
      const updated = defaultsByKey.get(row.libraryKey);
      if (!updated) return [];
      defaultsByKey.delete(row.libraryKey);
      return [updated];
    }
    return [row.calculationEdited && !row.qtyEdited
      ? { ...row, qty: athleticQuantity(row.qtyDriver, row.factor, athleticRowContext(row, context)) }
      : row];
  });
  return [...preserved, ...defaults.filter(row => defaultsByKey.has(row.libraryKey))];
}

export function applyAthleticImageMapping(row = {}, mapping = {}, catalog = {}) {
  const category = clean(mapping.category);
  const subCategory = clean(mapping.subCategory);
  const itemCode = clean(mapping.itemCode);
  const selectedItem = (catalog.items?.[`${category}|||${subCategory}`] || []).find(item => item.code === itemCode);
  return {
    ...row,
    category,
    subCategory,
    itemCode,
    imageUrl: selectedItem?.imageUrl || '',
    imageMappingEdited: true,
  };
}

export function isExportableQuotationRow(row = {}, quoteType = 'standard') {
  if (quoteType === 'athletic') {
    return Boolean(
      clean(row.libraryItem)
      || clean(row.itemCode)
      || clean(row.desc)
      || clean(row.descHtml)
    );
  }
  return Boolean(clean(row.category) && clean(row.subCategory) && clean(row.itemCode));
}
