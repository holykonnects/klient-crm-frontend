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

test('new rate saved from Manage Quote Data is focused on the correct page after reload',async()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;const host=document.createElement('div');document.body.appendChild(host);const root=createRoot(host);const oldFetch=global.fetch;
 const headers=['Include Default','Scope','System','Item','Description','Unit','Qty Driver','Thickness/Factor','Rate'];
 const rates=Array.from({length:43},(_,i)=>({__rowNumber:i+2,'Include Default':'No',Scope:'Civil',System:'ALL',Item:'Rate '+i,Unit:'SQM','Qty Driver':'AREA',Rate:100}));
 const response=body=>({ok:true,json:async()=>body});
 global.fetch=jest.fn(async(url,opts)=>{
  if(opts?.method==='POST'){const body=JSON.parse(opts.body);expect(body.action).toBe('saveAdminRow');const row={...body.row,__rowNumber:45};rates.push(row);return response({ok:true,rowNumber:45,savedRow:row});}
  if(url.includes('getCatalog'))return response({ok:true,data:{items:{},lists:{'Track Systems':['Full PUR System']}}});
  if(url.includes('table=rates'))return response({ok:true,headers,readOnly:[],rows:rates.map(r=>({...r}))});
  return response({ok:true,headers:['Court','Item'],readOnly:[],rows:[]});
 });
 const btn=(el,name)=>[...el.querySelectorAll('button')].find(b=>b.textContent.trim()===name);
 const change=(input,value)=>{Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}));};
 try{
  await act(async()=>root.render(<QuotationAdmin user={{username:'admin'}} onClose={()=>{}}/>));
  await act(async()=>btn(host,'Athletic Rate Library').click());
  await act(async()=>btn(host,'Add Row').click());
  const dialog=document.querySelector('[role="dialog"]');
  const labels=[...dialog.querySelectorAll('label')];
  const field=name=>document.getElementById(labels.find(l=>l.textContent.trim()===name)?.htmlFor);
  await act(async()=>{change(field('Item'),'HDPE Drain Pipe');change(field('Rate'),'780');});
  const scope=[...dialog.querySelectorAll('[role="combobox"]')][1];expect(scope).toBeTruthy();
  await act(async()=>scope.dispatchEvent(new MouseEvent('mousedown',{bubbles:true})));
  await act(async()=>[...document.querySelectorAll('[role="option"]')].find(e=>e.textContent==='Drainage').click());
  await act(async()=>btn(dialog,'Save').click());
  expect(rates.at(-1).Item).toBe('HDPE Drain Pipe');
  expect(host.textContent).toContain('Saved row 45');
  const saved=[...host.querySelectorAll('tr')].find(tr=>tr.textContent.includes('HDPE Drain Pipe'));expect(saved).toBeTruthy();expect(saved.className).toContain('Mui-selected');
 }finally{await act(async()=>root.unmount());host.remove();global.fetch=oldFetch;}
});
