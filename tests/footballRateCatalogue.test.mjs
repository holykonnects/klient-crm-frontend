import test from 'node:test';
import assert from 'node:assert/strict';
import { footballCatalogueRates, footballCatalogueKey, mergeFootballCatalogueRates, footballRateIssues } from '../src/utils/footballRateCatalogue.js';
import { athleticRateKey, athleticOptionalRates, buildAthleticDefaultRows, reconcileAthleticRows } from '../src/components/athleticRateLibrary.js';

const catalog = { items: {
  'Football|||Goal Post': [{ code: 'GP', name: 'GP', rate: 167300, desc: 'Goal post specification', unit: 'Each', itemType: 'Equipment', imageUrl: 'https://example.com/post.png' }],
  'Football|||Movable Goal Post': [{ code: 'MGP', name: 'MGP', rate: 81500, desc: 'Movable goal post', unit: 'Each' }],
  'Football|||Turf': [{ code: '50mm', rate: 0, rateMissing: true, desc: 'Turf dimensions' }],
  'Hockey|||Pop Up Sprinkler System': [{ code: 'H:PSS', desc: 'Football Ground', rate: 2200000 }],
  'Floor|||Condor Grass': [{ code: 'CR5010', desc: 'Football', rate: 330 }],
}};
const cfg = { footballField: 'Yes', surfaceSystem: 'Full PUR System' };

test('Football BD rows appear without mass-writing defaults, unrelated sports stay out', () => {
  const rows = mergeFootballCatalogueRates([], catalog);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.map(row => row.Item), ['Goal Post', 'Movable Goal Post', 'Turf']);
  assert.ok(rows.every(row => row['Include Default'] === 'No' && row['Qty Driver'] === 'MANUAL'));
  assert.equal(rows[2].Rate, '');
  assert.deepEqual(buildAthleticDefaultRows(rows, cfg, { area: 9999 }, catalog), []);
  assert.equal(athleticOptionalRates(rows, cfg).length, 3);
  assert.equal(athleticOptionalRates(rows, { footballField: 'No' }).length, 0);
});

test('ticked football item uses its Equipment BD price and description and manual quantity; no duplicates after persistence', () => {
  const original = footballCatalogueRates(catalog)[0];
  const initialKey = athleticRateKey(original);
  const saved = { ...original, __rowNumber: 33, 'Include Default': 'Yes', Rate: 99, Description: 'Stale copy', 'Thickness/Factor': 2 };
  const rows = mergeFootballCatalogueRates([saved], catalog);
  assert.equal(rows.length, 3);
  assert.equal(footballCatalogueKey(rows[0]), initialKey);
  const generated = buildAthleticDefaultRows(rows, cfg, { area: 9999 }, catalog);
  assert.equal(generated.length, 1);
  assert.equal(generated[0].rate, 167300);
  assert.equal(generated[0].qty, 2);
  assert.equal(generated[0].desc, 'Goal post specification');
  assert.equal(generated[0].imageUrl, 'https://example.com/post.png');
  assert.equal(generated[0].libraryKey, initialKey);
  assert.equal(buildAthleticDefaultRows(rows, { footballField: 'No' }, {}, catalog).length, 0);
  const quoteLocal = [{ ...generated[0], qty: 3, qtyEdited: true, rateOverride: 160000 }];
  const refreshed = mergeFootballCatalogueRates([saved], { items: { ...catalog.items, 'Football|||Goal Post': [{ ...catalog.items['Football|||Goal Post'][0], rate: 170000 }] } });
  const result = reconcileAthleticRows(quoteLocal, buildAthleticDefaultRows(refreshed, cfg, {}, catalog));
  assert.equal(result[0].rate, 170000);
  assert.equal(result[0].rateOverride, 160000);
  assert.equal(result[0].qty, 3);
});

test('optional catalogue rows can be selected, unknown rate and unit must be provided', () => {
  const rows = mergeFootballCatalogueRates([], catalog);
  const turf = rows.find(row => row.Item === 'Turf');
  const selected = buildAthleticDefaultRows(rows, { ...cfg, optionalRateKeys: [athleticRateKey(turf)] }, {}, catalog);
  assert.equal(selected.length, 1);
  assert.deepEqual(footballRateIssues(selected), ['Turf: enter the unit price.', 'Turf: select the unit.']);
  assert.deepEqual(footballRateIssues([{ ...selected[0], unit: 'SQM', rateOverride: 300 }]), []);
});

test('natural football items follow source BOQ sequence while optional variants and other sports remain unchanged', async () => {
  const {orderFootballRateRows} = await import('../src/utils/footballRateCatalogue.js');
  const row = (code, item, checked = 'No') => ({ Scope: 'Football Field', 'Item Code': code, Item: item, 'Include Default': checked });
  const track = { Scope: 'Civil', Item: 'Track preparation', 'Include Default': 'Yes' };
  const original = [row('GP', 'Goal Post'), track, row('F:NG', 'Natural Grass'), row('F:RD', 'Rubbish Disposal', 'Yes'), row('F:EXC', 'Excavation for Drain'), row('F:PEST', 'Pesticide'), row('F:EXC', 'Excavation')];
  const sorted = orderFootballRateRows(original);
  assert.deepEqual(sorted.map(x => x.Item), ['Rubbish Disposal', 'Track preparation', 'Excavation', 'Natural Grass', 'Excavation for Drain', 'Goal Post', 'Pesticide']);
  assert.equal(sorted[0]['Include Default'], 'Yes');
  assert.equal(sorted[1], track);
  assert.equal(original[0].Item, 'Goal Post');
});


test('conflicting linked defaults retain every row and its actual description, never price the wrong item', () => {
  const base = footballCatalogueRates(catalog).find(row => row.Item === 'Turf');
  const rows = mergeFootballCatalogueRates([
    {...base, __rowNumber:55, 'Include Default':'Yes', Unit:'SQM', 'Qty Driver':'AREA', Rate:190, Description:'Turf description'},
    {...base, __rowNumber:56, 'Include Default':'Yes', Item:'Water Tank', Unit:'Job', 'Qty Driver':'AREA', Description:'Tank description'},
  ], catalog);
  const generated = buildAthleticDefaultRows(rows, cfg, { footballArea:6500 }, catalog);
  assert.equal(generated.length, 2);
  assert.equal(new Set(generated.map(row=>row.libraryKey)).size,2);
  assert.equal(generated.find(row=>row.libraryItem==='Water Tank').desc,'Tank description');
  assert.ok(generated.every(row=>row.rate===''));
  assert.ok(footballRateIssues(generated).some(issue=>issue.includes('Water Tank: linked')));
});

test('football volume requires confirmation of suspicious 1m factor, and job area is not a valid automatic count', () => {
  const volume={footballCatalogueItem:true,libraryItem:'PCC',unit:'CUM',qtyDriver:'AREA_X_FACTOR',factor:1,qty:6500,rate:8300};
  assert.match(footballRateIssues([volume])[0],/1 metre/);
  assert.deepEqual(footballRateIssues([{...volume,factor:.15,qty:975}]),[]);
  assert.deepEqual(footballRateIssues([{...volume,qty:22,qtyEdited:true}]),[]);
  assert.match(footballRateIssues([{...volume,unit:'Job',qtyDriver:'AREA'}])[0],/fixed quantity/);
});

test('football geometry calculates independent surveyed and rectangular quantities and pricing', async () => {
  const {footballGeometry,reconcileFootballRows} = await import('../src/components/athleticRateLibrary.js');
  const {printPreviewModel} = await import('../src/utils/quotationPrintPreviewModel.js');
  const geom=footballGeometry({footballLength:100,footballBreadth:65});
  assert.deepEqual(geom,{area:6500,perimeter:330});
  assert.deepEqual(footballGeometry({footballLength:100,footballBreadth:65,footballArea:6561,footballPerimeter:345}),{area:6561,perimeter:345});
  assert.deepEqual(footballGeometry({footballLength:100}),{area:0,perimeter:0});
  const row=(item,unit,driver,factor,rate)=>({'Include Default':'Yes',Scope:'Football Field',System:'ALL',Item:item,Unit:unit,'Qty Driver':driver,'Thickness/Factor':factor,Rate:rate});
  const track={source:'rate-library',scope:'Surface',libraryKey:'historic',qty:2350,rate:3600,desc:'Saved track'};
  const generated=buildAthleticDefaultRows([row('Subgrade','SQM','AREA',1,180),row('PCC','CUM','AREA_X_FACTOR',.15,8300),row('Pipe','RMT','AREA_X_FACTOR',.2,420),row('Edge','RMT','PERIMETER',1,100)],cfg,{area:2350,perimeter:400,footballArea:geom.area,footballPerimeter:geom.perimeter});
  assert.deepEqual(generated.map(r=>r.qty),[6500,975,1300,330]);
  assert.deepEqual(reconcileFootballRows([track],generated,[],{}),[track,...generated]);
  assert.deepEqual(reconcileFootballRows([track,...generated],[],[],{}),[track]);
  const preview=printPreviewModel({quoteType:'athletic',rows:generated,pricing:{equipmentGstPct:18,nonEquipmentGstPct:18,freightInstallGstPct:18}});
  assert.deepEqual(preview.items.map(r=>r.amount),[1170000,8092500,546000,33000]);
  assert.equal(preview.grand,11612970);
});


test('1 and fractional percentage points are not misread as 100% or 50%, historical fractions migrate without repricing', async () => {
  const {quotationPercent,quotationPercentFields}=await import('../src/utils/quotationPercent.js');
  const {printPreviewModel}=await import('../src/utils/quotationPrintPreviewModel.js');
  assert.equal(quotationPercent(1,'points'),.01);
  assert.equal(quotationPercent(.5,'points'),.005);
  assert.deepEqual(quotationPercentFields({gstPct:.18,discountPct:.01},['gstPct','discountPct']),{gstPct:18,discountPct:1,percentUnit:'points'});
  const rows=[{qty:100,rate:100,unit:'SQM',itemType:'Equipment'}];
  const pricing={percentUnit:'points',equipmentDiscountPct:1,equipmentGstPct:18,freightInstallGstPct:18,freightAmount:1000};
  const result=printPreviewModel({rows,pricing});
  assert.equal(result.grand,12862); // 9,900 + 1,782 GST + 1,000 freight + 180 GST
  assert.equal(result.summary.find(row=>row.label==='Equipment Discount %').value,100);
  assert.equal(result.summary.find(row=>row.label==='Equipment Discount %').pct,'1%');
});


test('placeholder football layer thickness remains unpriced until explicitly entered, then follows field area', async () => {
  const {updateFootballLayerDepth,footballLayerDepthInput}=await import('../src/components/athleticRateLibrary.js');
  const library=[{'Include Default':'Yes',Scope:'Football Field',Item:'PCC',Unit:'CUM','Qty Driver':'AREA_X_FACTOR','Thickness/Factor':1,Rate:8300}];
  const context={footballArea:6500,area:2350};
  const [blank]=buildAthleticDefaultRows(library,cfg,context);
  assert.equal(blank.qty,0);assert.equal(blank.factor,'');assert.equal(blank.libraryFactor,1);assert.equal(footballLayerDepthInput(blank),'');
  const filled=updateFootballLayerDepth(blank,150,context);
  assert.equal(filled.qty,975);assert.equal(footballLayerDepthInput(filled),150);
  const larger={footballArea:8000,area:2350};
  assert.equal(reconcileAthleticRows([filled],buildAthleticDefaultRows(library,cfg,larger),[],larger)[0].qty,1200);
  assert.equal(updateFootballLayerDepth(filled,'',context).qty,0);
});

test('saved football geometry updates only linked quantities and never applies live catalogue data', async () => {
  const {recalculateSavedFootballGeometry, reconcileFootballRows, buildAthleticDefaultRows} = await import('../src/components/athleticRateLibrary.js');
  const original={source:'rate-library',libraryKey:'pcc',scope:'Football Field',libraryItem:'PCC',unit:'CUM',desc:'Saved description',qtyDriver:'AREA_X_FACTOR',factor:.15,qty:975,rate:8300,calculationEdited:true};
  const track={source:'rate-library',scope:'Surface',libraryKey:'track',rate:500,qty:42,qtyDriver:'AREA'};
  const manual={...original,libraryKey:'manual',qty:123,qtyEdited:true,rateOverride:8000};
  const optional={...original,libraryKey:'optional',qty:330,qtyDriver:'PERIMETER',rate:400};
  const context={footballArea:8000,footballPerimeter:360,area:9999};
  const refreshed=recalculateSavedFootballGeometry([original,track,manual,optional],context);
  assert.deepEqual(refreshed[0],{...original,qty:1200,suggestedQty:1200});
  assert.equal(refreshed[0].qty*refreshed[0].rate,9960000);
  assert.equal(refreshed[1],track);
  assert.equal(refreshed[2],manual);
  assert.equal(refreshed[3].qty,360);
  assert.equal(refreshed[3].rate,400);
  const explicit=reconcileFootballRows(refreshed,[{...original,qty:1200,rate:9000,desc:'New description'}],[],context);
  assert.equal(explicit[0].rate,9000);
  assert.equal(explicit[0].qty,1200);
});
