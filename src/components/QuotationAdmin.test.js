import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import QuotationAdmin from './QuotationAdmin';

test('Football Equipment BD entries and existing rate rows can be ticked and unticked without Edit', async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  const oldFetch = global.fetch;
  const rateHeaders = ['Include Default', 'Scope', 'System', 'Item', 'Description', 'Unit', 'Qty Driver', 'Thickness/Factor', 'Rate', 'Source/Comment', 'Category', 'Sub Category', 'Item Code'];
  const rates = [{ __rowNumber: 2, 'Include Default': 'No', Scope: 'Civil', System: 'ALL', Item: 'GSB', Rate: 3500 }];
  const key = 'football-bd:' + JSON.stringify(['Football', 'Goal Post', 'GP']);
  const post = jest.fn();
  const response = data => ({ ok: true, json: async () => data });
  global.fetch = jest.fn(async (url, options) => {
    if (options?.method === 'POST') {
      const body = JSON.parse(options.body); post(body);
      let row = rates.find(r => r.__rowNumber === body.selection.rowNumber);
      if (!row && body.selection.catalogKey === key) {
        row = { __rowNumber: 3, Scope: 'Football Field', System: 'ALL', Item: 'Goal Post', Category: 'Football', 'Sub Category': 'Goal Post', 'Item Code': 'GP', 'Qty Driver': 'MANUAL', 'Thickness/Factor': 1, Rate: 167300 };
        rates.push(row);
      }
      row['Include Default'] = body.selection.checked ? 'Yes' : 'No';
      return response({ ok: true, rowNumber: row.__rowNumber });
    }
    if (url.includes('getCatalog')) return response({ ok: true, data: { items: { 'Football|||Goal Post': [{ code: 'GP', name: 'GP', rate: 167300, desc: 'Goal specification' }] } } });
    if (url.includes('table=rates')) return response({ ok: true, headers: rateHeaders, readOnly: [], rows: rates.map(row => ({ ...row })) });
    return response({ ok: true, headers: ['Court', 'Item'], readOnly: [], rows: [] });
  });
  try {
    await act(async () => root.render(<QuotationAdmin user={{ username: 'admin' }} onClose={() => {}} />));
    const tab = [...host.querySelectorAll('button')].find(button => button.textContent === 'Athletic Rate Library');
    await act(async () => tab.click());
    const tick = label => host.querySelector(`input[aria-label="Include ${label} by default"]`);
    expect(tick('Goal Post').checked).toBe(false);
    expect(tick('GSB').checked).toBe(false);
    await act(async () => tick('Goal Post').click());
    expect(post).toHaveBeenLastCalledWith(expect.objectContaining({ action: 'setRateDefault', selection: expect.objectContaining({ catalogKey: key, checked: true }) }));
    expect(tick('Goal Post').checked).toBe(true);
    expect(host.querySelector('[role="dialog"]')).toBeNull();
    await act(async () => tick('Goal Post').click());
    expect(tick('Goal Post').checked).toBe(false);
    expect(rates).toHaveLength(2);
    await act(async () => tick('GSB').click());
    expect(post).toHaveBeenLastCalledWith(expect.objectContaining({ action: 'setRateDefault', selection: expect.objectContaining({ rowNumber: 2, checked: true }) }));
    expect(tick('GSB').checked).toBe(true);
    expect(host.querySelector('[role="dialog"]')).toBeNull();
  } finally {
    await act(async () => root.unmount());
    host.remove(); global.fetch = oldFetch; delete global.IS_REACT_ACT_ENVIRONMENT;
  }
});
