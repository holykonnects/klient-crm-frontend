import test from 'node:test';
import assert from 'node:assert/strict';
import { sortQuotationOptions, quotationItemLabel } from '../src/utils/quotationOptionSort.js';

test('sort options by displayed label without replacing values or mutating the source list', () => {
  const labels = ['Zebra', 'apple', 'Base 10', 'Base 2'];
  assert.deepEqual(sortQuotationOptions(labels), ['apple', 'Base 2', 'Base 10', 'Zebra']);
  assert.deepEqual(labels, ['Zebra', 'apple', 'Base 10', 'Base 2']);
  const items = [{code:'Z',name:'Goal'}, {code:'B2',name:'Field'}, {code:'A',name:'Mast'}];
  assert.deepEqual(sortQuotationOptions(items, quotationItemLabel).map(x => x.code), ['A','B2','Z']);
  assert.equal(items[0].code, 'Z');
});
