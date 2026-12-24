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
