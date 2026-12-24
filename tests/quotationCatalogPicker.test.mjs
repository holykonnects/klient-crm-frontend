import test from 'node:test';
import assert from 'node:assert/strict';
import { quotationCatalogOptions, filterQuotationCatalogOptions, applyQuotationCatalogItem, isBlankQuotationLine } from '../src/utils/quotationCatalogPicker.js';
const catalog = {items: {
  'Basketball|||Posts': [{ code: 'P1', name: 'Goal', rate: 100, unit: 'Each', desc: 'Basketball post' }],
  'Football|||Posts': [{ code: 'P1', name: 'Goal', rate: 700, unit: 'Pair', desc: 'Football goal', imageUrl: 'https://example.com/goal.png' }],
}};
test('single picker matches sport and item and keeps duplicate codes across categories distinct', () => {
  const options = quotationCatalogOptions(catalog);
  assert.equal(options.length, 2);
  const [football] = filterQuotationCatalogOptions(options, 'football p1');
  assert.equal(football.category, 'Football');
  const old = { qty: 3, rateOverride: 99, imageRemoved: true };
  const row = applyQuotationCatalogItem(old, football);
  assert.equal(row.category, 'Football');
  assert.equal(row.subCategory, 'Posts');
  assert.equal(row.itemCode, 'P1');
  assert.equal(row.rate, 700);
  assert.equal(row.qty, 3);
  assert.equal(row.unit, 'Pair');
  assert.equal(row.desc, 'Football goal');
  assert.equal(row.rateOverride, '');
  assert.equal(row.imageRemoved, false);
  assert.equal(old.rateOverride, 99);
});
test('quick add only reuses a genuinely blank manual line and cannot replace rate-library data', () => {
  assert.equal(isBlankQuotationLine({qty: 1}), true);
  assert.equal(isBlankQuotationLine({qty: 2}), false);
  assert.equal(isBlankQuotationLine({qty: 1, desc:'Manual item'}), false);
  const library = { source:'rate-library', rate: 300, qty: 1 };
  assert.equal(applyQuotationCatalogItem(library, quotationCatalogOptions(catalog)[0]), library);
});
