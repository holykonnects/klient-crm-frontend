import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fetchQuotationCatalogue } from '../src/utils/quotationRequest.js';
import { fieldEventEquipmentOptions, buildFieldEventRows } from '../src/components/fieldEventPackages.js';
import { reconcileAthleticRows } from '../src/components/athleticRateLibrary.js';

test('a subsequent fresh catalogue request includes the equipment added after initial load', async () => {
  const actual = { categories: ['Track & Field'], subcategories: { 'Track & Field': ['Javelin Base'] },
    items: { 'Track & Field|||Javelin Base': [{ code: 'JB', name: 'JB', rate: 25000, desc: 'Javelin Throw', unit: '' }] }, rateLibrary: [] };
  const controller = new AbortController();
  const seen = [];
  const request = async (url, options) => {
    seen.push({ url, options });
    return Response.json({ ok: true, data: seen.length === 1 ? { categories: [], items: {}, rateLibrary: [] } : actual });
  };
  const options = { signal: controller.signal, request };
  const previous = await fetchQuotationCatalogue('/api/quotations', 'athletic', options);
  assert.deepEqual(fieldEventEquipmentOptions(previous), []);
  const current = await fetchQuotationCatalogue('/api/quotations', 'athletic', options);
  assert.ok(seen.every(call => call.url === '/api/quotations?action=getCatalog&type=athletic' && call.options.cache === 'no-store' && call.options.signal === controller.signal));
  const [javelin] = fieldEventEquipmentOptions(current);
  const selection = { javelin: { enabled: true, scopeMode: 'equipment', equipmentIds: [javelin.id] } };
  const [row] = buildFieldEventRows(selection, [], current);
  assert.equal(row.itemCode, 'JB');
  assert.equal(row.rate, 25000);
  assert.equal(row.desc, 'Javelin Throw');
  const edited = [{ ...row, qty: 3, qtyEdited: true, rateOverride: 24500, desc: 'Reviewed', descEdited: true }];
  const [next] = reconcileAthleticRows(edited, buildFieldEventRows(selection, [], current));
  assert.equal(next.qty, 3);
  assert.equal(next.desc, 'Reviewed');
  assert.equal(next.rateOverride, 24500);
});

test('a refresh failure is surfaced rather than replacing the catalogue with an empty successful response', async () => {
  await assert.rejects(fetchQuotationCatalogue('/api/quotations', 'athletic', { request: async () => Response.json({ ok: false, error: 'Unavailable' }, { status: 500 }) }), /Unavailable/);
  await assert.rejects(fetchQuotationCatalogue('/api/quotations', 'athletic', { request: async () => Response.json({ ok: true }) }), /could not be loaded/);
});

test('builder reloads on admin return and explicit refresh, without remounting draft or applying stale requests', () => {
  const source = readFileSync(new URL('../src/components/QuotationBuilder.js', import.meta.url), 'utf8');
  assert.match(source, /if \(adminOpen\) return undefined;/);
  assert.match(source, /\[quoteType, adminOpen, catalogRevision\]/);
  assert.match(source, /setCatalogRevision\(value => value \+ 1\)/);
  assert.match(source, /if \(loadedCatalogType.current !== quoteType\) setCatalog\(null\)/);
  assert.match(source, /active = false;\s*controller.abort\(\)/);
});
