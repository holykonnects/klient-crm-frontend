import test from 'node:test';
import assert from 'node:assert/strict';
import { filterSalesEntityOptions, salesEntityOptions } from '../src/utils/salesEntitySearch.js';

const options = ['ACC-101 - Example School - Riya Sharma', 'ACC-102 - Sports Club - Alex Jain'];

test('finds partial ID, person and company regardless of case', () => {
  for (const q of ['101', 'RIYA', 'EXAMPLE', 'school']) {
    assert.deepEqual(filterSalesEntityOptions(options, { inputValue: q }), [options[0]]);
  }
});

test('multiword queries match in any order, not just consecutive text', () => {
  assert.deepEqual(filterSalesEntityOptions(options, { inputValue: 'Sharma 101 school' }), [options[0]]);
});

test('empty and no-result searches do not alter source labels', () => {
  assert.deepEqual(filterSalesEntityOptions(options, { inputValue: '  ' }), options);
  assert.deepEqual(filterSalesEntityOptions(options, { inputValue: 'not-found' }), []);
});

test('existing legacy selection remains available, with no duplicate for current labels', () => {
  assert.deepEqual(salesEntityOptions(options, 'Legacy Account'), ['Legacy Account', ...options]);
  assert.equal(salesEntityOptions(options, options[0]), options);
  assert.equal(salesEntityOptions(options, ''), options);
});

test('same search works on deal and order choices', () => {
  const deal = ['DEAL-12 - Football Field - Example Club', 'DEAL-13 - Tennis Court - Other Club'];
  const order = ['ORD-42 - Football Field - Example Club', 'ORD-43 - Tennis Court - Other Club'];
  assert.deepEqual(filterSalesEntityOptions(deal, { inputValue: 'club football' }), [deal[0]]);
  assert.deepEqual(filterSalesEntityOptions(order, { inputValue: 'ord-42' }), [order[0]]);
});
