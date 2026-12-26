import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAthleticImageMapping, applyAthleticVolume, athleticCalculationLabel, athleticVolume, athleticUnitDepth, convertAthleticUnit, updateAthleticCalculation, athleticDrainPerimeter, athleticQuantity, athleticRateApplies, buildAthleticDefaultRows, isExportableQuotationRow, reconcileAthleticRows } from '../src/components/athleticRateLibrary.js';

test('library thickness remains available after switching units and refreshing defaults', () => {
  const config = { civilWorks: 'Yes' };
  const library = [{ __rowNumber: 2, Item: 'GSB', Scope: 'Civil', Unit: 'CUM', 'Include Default': 'Yes', 'Qty Driver': 'AREA_X_FACTOR', 'Thickness/Factor': 0.075 }];
  const [row] = buildAthleticDefaultRows(library, config, { area: 6600 });
  assert.equal(athleticUnitDepth(row), 0.075);
  assert.equal(athleticCalculationLabel(row), 'Area x 75 mm depth');
  const area = convertAthleticUnit(row, 'SQM');
  delete area.volumeDepthMetres;
  assert.equal(convertAthleticUnit(area, 'CUM').qty, 495);
  const refreshed = reconcileAthleticRows([area], buildAthleticDefaultRows([{ ...library[0], 'Thickness/Factor': 0.1 }], config, { area: 6600 }), [], { area: 6600 });
  assert.equal(athleticUnitDepth(refreshed[0]), 0.1);
  assert.equal(convertAthleticUnit(refreshed[0], 'CUM').qty, 660);
  assert.equal(athleticCalculationLabel({ qtyDriver: 'AREA' }), 'Quoted surface area');
  assert.equal(athleticCalculationLabel({ qtyDriver: 'AREA', qtyEdited: true }), 'Manual quantity');
  assert.equal(athleticCalculationLabel({ qtyDriver: 'PERIMETER_X_FACTOR', factor: 1.125, unit: 'CUM' }), 'Perimeter x 1.125 section / factor');
});

test('unit changes convert quantities both ways and retain area linkage', () => {
  const original = { unit: 'SQM', qty: 6600, qtyDriver: 'AREA', rate: 100, desc: 'GSB', imageUrl: '/gsb.png' };
  assert.equal(convertAthleticUnit(original, 'CUM'), null);
  const volume = convertAthleticUnit(original, 'CUM', 0.075);
  assert.equal(volume.qty, 495);
  assert.equal(volume.qtyDriver, 'AREA_X_FACTOR');
  assert.equal(volume.qtyEdited, false);
  const area = convertAthleticUnit(volume, 'SQM');
  assert.equal(area.qty, 6600);
  assert.equal(area.qtyDriver, 'AREA');
  assert.equal(area.rate, 100);
  assert.equal(area.desc, original.desc);
  assert.equal(area.imageUrl, original.imageUrl);
  assert.equal(convertAthleticUnit(area, 'CUM').qty, 495);
  assert.equal(athleticUnitDepth({ ...volume, factor: 0.1 }), 0.1);
});

test('library volume factors are reused but drainage section factors are not treated as depth', () => {
  assert.equal(convertAthleticUnit({ unit: 'CUM', qty: 495, qtyDriver: 'AREA_X_FACTOR', factor: 0.075 }, 'SQM').qty, 6600);
  assert.equal(convertAthleticUnit({ unit: 'CUM', qty: 450, qtyDriver: 'PERIMETER_X_FACTOR', factor: 1.125 }, 'SQM'), null);
  assert.equal(convertAthleticUnit({ unit: 'SQM', qty: 100 }, 'CUM', -1), null);
});

test('manual unit conversions remain fixed, aliases do not double-convert, and unrelated units retain quantities', () => {
  const volume = convertAthleticUnit({ unit: 'sqm', qty: 100, qtyEdited: true }, 'm3', 0.15);
  assert.equal(volume.qty, 15);
  assert.equal(volume.qtyDriver, 'MANUAL');
  assert.equal(volume.qtyEdited, true);
  assert.equal(convertAthleticUnit(volume, 'CUM').qty, 15);
  assert.equal(convertAthleticUnit(volume, 'SQM').qty, 100);
  assert.equal(convertAthleticUnit(volume, 'NOS').qty, 15);
  const restored = JSON.parse(JSON.stringify(volume));
  assert.equal(convertAthleticUnit(restored, 'SQM').qty, 100);
});

test('SQM to CUM converts millimetres, centimetres and metres consistently', () => {
  for (const [depth, unit] of [[75, 'mm'], [7.5, 'cm'], [0.075, 'm']]) {
    assert.deepEqual(athleticVolume('6,600', depth, unit), { depthMetres: 0.075, volume: 495 });
  }
  assert.equal(athleticVolume(12.5, 200, 'mm').volume, 2.5);
  for (const [area, depth, unit] of [['', 75, 'mm'], [6600, '', 'mm'], [0, 75, 'mm'], [-1, 75, 'mm'], [10, -1, 'm'], [Infinity, 1, 'm'], [10, 'abc', 'mm'], [10, 1, 'ft'], [1e308, 1e308, 'm']]) {
    assert.equal(athleticVolume(area, depth, unit), null);
  }
});

test('linked volume follows quoted area and preserves rate, description and images', () => {
  const original = { source: 'rate-library', libraryKey: 'civil', rate: 3525, desc: 'GSB', imageUrl: '/gsb.png', unit: 'SQM' };
  const applied = applyAthleticVolume(original, { area: 6600, depth: 75, depthUnit: 'mm', linkedArea: true });
  assert.equal(applied.qty, 495);
  assert.equal(applied.unit, 'CUM');
  assert.equal(applied.qtyDriver, 'AREA_X_FACTOR');
  assert.equal(applied.factor, 0.075);
  assert.equal(applied.qtyEdited, false);
  const updated = reconcileAthleticRows([applied], [{ ...original, qty: 8000, suggestedQty: 8000 }], [], { area: 8000 });
  assert.equal(updated[0].qty, 600);
  assert.equal(updated[0].unit, 'CUM');
  assert.equal(updated[0].rate, original.rate);
  assert.equal(updated[0].desc, original.desc);
  assert.equal(updated[0].imageUrl, original.imageUrl);
  assert.equal(original.unit, 'SQM');
});

test('custom area volume stays fixed and survives draft serialization', () => {
  const applied = applyAthleticVolume({ desc: 'Manual work' }, { area: 100, depth: 15, depthUnit: 'cm', linkedArea: false });
  const saved = JSON.parse(JSON.stringify(applied));
  const updated = reconcileAthleticRows([saved], [], [], { area: 8000 });
  assert.equal(updated[0].qty, 15);
  assert.equal(updated[0].qtyDriver, 'MANUAL');
  assert.equal(updated[0].unit, 'CUM');
  assert.throws(() => applyAthleticVolume({}, { area: 10, depth: '' }), /positive/);
});

test('athletic quantity drivers calculate from area and perimeter', () => {
  assert.equal(athleticQuantity('AREA', 0, { area: 7500 }), 7500);
  assert.equal(athleticQuantity('AREA_X_FACTOR', 0.075, { area: 7500 }), 562.5);
  assert.equal(athleticQuantity('PERIMETER', 0, { perimeter: 400 }), 400);
  assert.equal(athleticQuantity('PERIMETER_X_FACTOR', 1.125, { perimeter: 400 }), 450);
  assert.equal(athleticQuantity('MANUAL', 0, {}), 0);
  assert.equal(athleticQuantity('MANUAL', '', {}), 1);
});

test('athletic drainage uses the selected preset perimeter until explicitly overridden', () => {
  const presets = [{ Preset: '400m - 8 lane benchmark', 'Drain Perimeter': 400 }];
  const config = { preset: '400m - 8 lane benchmark', drainPerimeter: '', lengthPerimeter: '' };
  assert.equal(athleticDrainPerimeter(config, presets), 400);
  assert.equal(athleticDrainPerimeter({ ...config, drainPerimeter: 520 }, presets), 520);
  assert.equal(athleticDrainPerimeter({ preset: 'Custom geometry', lengthPerimeter: 460 }, presets), 460);
});

test('drainage CUM defaults calculate from the benchmark drain perimeter', () => {
  const library = [{
    __rowNumber: 2, 'Include Default': 'Yes', Scope: 'Drainage', System: 'ALL', Item: 'Drain Excavation',
    Unit: 'CUM', 'Qty Driver': 'PERIMETER_X_FACTOR', 'Thickness/Factor': 1.125, Rate: 380,
  }];
  const config = { drainageWorks: 'Yes', surfaceSystem: 'Full PUR System' };
  const rows = buildAthleticDefaultRows(library, config, { area: 7500, perimeter: 400 });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].qty, 450);
  assert.equal(rows[0].unit, 'CUM');
});

test('default rules respect scope switches and selected surface system', () => {
  const config = { civilWorks: 'Yes', drainageWorks: 'No', trackEquipment: 'No', surfaceSystem: 'Full PUR System' };
  assert.equal(athleticRateApplies({ 'Include Default': 'Yes', Scope: 'Civil', System: 'ALL' }, config), true);
  assert.equal(athleticRateApplies({ 'Include Default': 'Yes', Scope: 'Drainage', System: 'ALL' }, config), false);
  assert.equal(athleticRateApplies({ 'Include Default': 'Yes', Scope: 'Surface', System: 'Sandwich System' }, config), false);
  assert.equal(athleticRateApplies({ 'Include Default': 'Yes', Scope: 'Surface', System: 'Full PUR System' }, config), true);
});

test('library defaults preserve user quantity overrides while rates refresh', () => {
  const library = [{ __rowNumber: 2, 'Include Default': 'Yes', Scope: 'Civil', System: 'ALL', Item: 'GSB', Unit: 'CUM', 'Qty Driver': 'AREA_X_FACTOR', 'Thickness/Factor': 0.075, Rate: 3525 }];
  const config = { civilWorks: 'Yes', drainageWorks: 'Yes', trackEquipment: 'No', surfaceSystem: 'Full PUR System' };
  const generated = buildAthleticDefaultRows(library, config, { area: 7500, perimeter: 400 });
  const edited = [{ ...generated[0], qty: 650, qtyEdited: true }];
  const refreshed = buildAthleticDefaultRows([{ ...library[0], Rate: 3600 }], config, { area: 8000, perimeter: 400 });
  const reconciled = reconcileAthleticRows(edited, refreshed);
  assert.equal(reconciled[0].qty, 650);
  assert.equal(reconciled[0].suggestedQty, 600);
  assert.equal(reconciled[0].rate, 3600);
});

test('library refresh preserves the quotation order and appends newly enabled defaults', () => {
  const row = key => ({ source: 'rate-library', libraryKey: key, libraryItem: key, qty: 1, rate: 100 });
  const existing = [row('third'), { source: 'manual', desc: 'Manual line' }, row('first'), row('second')];
  const refreshed = [{ ...row('first'), rate: 110 }, { ...row('second'), rate: 120 }, { ...row('third'), rate: 130 }, row('new')];
  const result = reconcileAthleticRows(existing, refreshed);
  assert.deepEqual(result.map(item => item.libraryKey || item.desc), ['third', 'Manual line', 'first', 'second', 'new']);
  assert.deepEqual(result.filter(item => item.libraryKey).map(item => item.rate), [130, 110, 120, 100]);
});

test('library text refreshes unless the quotation has an explicit override', () => {
  const base = {
    source: 'rate-library', libraryKey: 'rate-library:2:gsb', qty: 1, suggestedQty: 1,
    rate: 100, unit: 'SQM', desc: 'Old description', descHtml: '',
  };
  const refreshed = [{ ...base, rate: 120, unit: 'CUM', desc: 'New description' }];

  assert.equal(reconcileAthleticRows([base], refreshed)[0].desc, 'New description');
  const edited = { ...base, unit: 'RMT', unitEdited: true, desc: 'Quote-specific note', descEdited: true };
  const result = reconcileAthleticRows([edited], refreshed)[0];
  assert.equal(result.unit, 'RMT');
  assert.equal(result.desc, 'Quote-specific note');
  assert.equal(result.rate, 120);
});

test('image mapping cannot replace athletic scope or pricing details', () => {
  const row = {
    source: 'rate-library', libraryItem: 'Full PUR surface', scope: 'Surface', system: 'Full PUR System',
    desc: 'Approved surface specification', unit: 'SQM', qty: 7200, rate: 2300,
  };
  const catalog = { items: { 'Track|||Surface': [{ code: 'PUR-IMAGE', imageUrl: 'https://example.com/pur.png' }] } };
  const mapped = applyAthleticImageMapping(row, { category: 'Track', subCategory: 'Surface', itemCode: 'PUR-IMAGE' }, catalog);

  assert.equal(mapped.imageUrl, 'https://example.com/pur.png');
  assert.equal(mapped.libraryItem, row.libraryItem);
  assert.equal(mapped.scope, row.scope);
  assert.equal(mapped.system, row.system);
  assert.equal(mapped.desc, row.desc);
  assert.equal(mapped.unit, row.unit);
  assert.equal(mapped.qty, row.qty);
  assert.equal(mapped.rate, row.rate);
});

test('athletic export keeps rate-library and manually described items', () => {
  assert.equal(isExportableQuotationRow({ libraryItem: 'Full PUR surface' }, 'athletic'), true);
  assert.equal(isExportableQuotationRow({ desc: 'Manual athletic work', qty: 2, rate: 100 }, 'athletic'), true);
  assert.equal(isExportableQuotationRow({ qty: 1, itemType: 'Equipment' }, 'athletic'), false);
  assert.equal(isExportableQuotationRow({ category: 'Court', subCategory: 'Nets', itemCode: 'HEAV' }, 'standard'), true);
  assert.equal(isExportableQuotationRow({ itemCode: 'HEAV' }, 'standard'), false);
});

test('football field standard and non-standard rates use separate geometry and selection', async () => {
  const { athleticOptionalRates, athleticRateKey } = await import('../src/components/athleticRateLibrary.js');
  const library = [
    { __rowNumber: 32, 'Include Default': 'Yes', Scope: 'Football Field', System: 'ALL', Item: 'Football turf', Unit: 'SQM', 'Qty Driver': 'AREA', Rate: 100 },
    { __rowNumber: 33, 'Include Default': 'No', Scope: 'Football Field', System: 'ALL', Item: 'Optional perimeter fencing', Unit: 'RMT', 'Qty Driver': 'PERIMETER', Rate: 200 },
    { __rowNumber: 34, 'Include Default': 'Yes', Scope: 'Surface', System: 'Full PUR System', Item: 'Running track', Unit: 'SQM', 'Qty Driver': 'AREA', Rate: 300 },
  ];
  const context = { area: 2350, perimeter: 300, footballArea: 6561, footballPerimeter: 330 };
  const disabled = { footballField: 'No', surfaceSystem: 'Full PUR System' };
  assert.deepEqual(buildAthleticDefaultRows(library, disabled, context).map(row => row.libraryItem), ['Running track']);
  const config = { ...disabled, footballField: 'Yes' };
  assert.deepEqual(buildAthleticDefaultRows(library, config, context).map(row => row.qty), [6561, 2350]);
  assert.deepEqual(athleticOptionalRates(library, config).map(row => row.label), ['Optional perimeter fencing']);
  const selected = { ...config, optionalRateKeys: [athleticRateKey(library[1])] };
  const generated = buildAthleticDefaultRows(library, selected, context);
  assert.deepEqual(generated.map(row => row.qty), [6561, 330, 2350]);
  const override = updateAthleticCalculation(generated[0], 'AREA_X_FACTOR', 0.2, { area: 6561 });
  const refreshed = buildAthleticDefaultRows(library, selected, { ...context, footballArea: 6000 });
  assert.equal(reconcileAthleticRows([override, ...generated.slice(1)], refreshed, [], { ...context, footballArea: 6000 })[0].qty, 1200);
  assert.equal(buildAthleticDefaultRows(library, selected, { area: 2350 })[0].qty, 0);
  assert.equal(buildAthleticDefaultRows(library, config, context).some(row => row.libraryRowNumber === 33), false);
});

test('individual standard and optional rates can be selected without enabling the whole equipment scope',async()=>{
 const {athleticRateSelectionOptions,missingAthleticDefaults,reconcileSelectedAthleticRows,buildAthleticDefaultRows,athleticRateKey}=await import('../src/components/athleticRateLibrary.js');
 const records=[
  {__rowNumber:57,'Include Default':'Yes',Scope:'Drainage',System:'ALL',Item:'HDPE Drain Pipe',Unit:'RMT','Qty Driver':'MANUAL',Rate:780},
  {__rowNumber:58,'Include Default':'Yes',Scope:'Equipment',System:'ALL',Item:'Chair Restoration',Unit:'Each','Qty Driver':'MANUAL',Rate:200},
  {__rowNumber:59,'Include Default':'No',Scope:'Civil',System:'ALL',Item:'Optional civil line',Unit:'SQM','Qty Driver':'AREA',Rate:50},
  {__rowNumber:60,'Include Default':'Yes',Scope:'Equipment',System:'ALL',Item:'Other equipment',Unit:'Each','Qty Driver':'MANUAL',Rate:120},
  {__rowNumber:61,'Include Default':'No',Scope:'Surface',System:'Alternative System',Item:'Wrong system',Unit:'SQM','Qty Driver':'AREA',Rate:50},
  {__rowNumber:62,'Include Default':'No',Scope:'Football Field',System:'ALL',Item:'Football optional',Unit:'SQM','Qty Driver':'AREA',Rate:200},
 ];
 const config={civilWorks:'Yes',drainageWorks:'Yes',trackEquipment:'No',footballField:'No',surfaceSystem:'Full PUR System'};
 const context={area:6600,perimeter:400,footballArea:6500};const previous=[{libraryKey:'historic',source:'rate-library',libraryItem:'Historic track',rate:123,qty:42,qtyEdited:true}];
 const defaults=buildAthleticDefaultRows(records,config,context);assert.deepEqual(defaults.map(r=>r.libraryItem),['HDPE Drain Pipe']);
 const appended=[...previous,...missingAthleticDefaults(previous,defaults)];assert.strictEqual(appended[0],previous[0]);assert.equal(appended[1].qty,1);assert.equal(appended[1].rate,780);
 const options=athleticRateSelectionOptions(records,config,appended);assert(options.some(r=>r.label==='Chair Restoration'));assert(options.some(r=>r.label==='Optional civil line'));assert(!options.some(r=>r.label==='Wrong system'||r.label==='Football optional'));
 const selected=[athleticRateKey(records[1]),athleticRateKey(records[2])];const generated=buildAthleticDefaultRows(records,{...config,optionalRateKeys:selected},context);
 const lines=reconcileSelectedAthleticRows(appended,generated,[],selected);
 assert.deepEqual(lines.map(r=>[r.libraryItem,r.qty,r.rate]),[['Historic track',42,123],['HDPE Drain Pipe',1,780],['Chair Restoration',1,200],['Optional civil line',6600,50]]);
 assert.strictEqual(lines[0],previous[0]);assert(!lines.some(r=>r.libraryItem==='Other equipment'));
 assert.deepEqual(reconcileSelectedAthleticRows(lines,generated,[selected[1]],[selected[0]]).map(r=>r.libraryItem),['Historic track','HDPE Drain Pipe','Chair Restoration']);
 assert.equal(missingAthleticDefaults(lines,defaults).length,0);
});
