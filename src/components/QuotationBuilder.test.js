import { MemoryRouter } from 'react-router-dom';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import QuotationBuilder from './QuotationBuilder';
jest.mock('./AuthContext', () => ({useAuth: () => ({user:{ username:'quote-test', role:'Admin' }})}));
jest.mock('./QuotationRichTextEditor', () => () => null);
const catalogue = { categories:['Football','Basketball'], subcategories:{Football:['Posts'],Basketball:['Posts']}, items:{
  'Football|||Posts':[{code:'GP',name:'Goal post',unit:'Pair',rate:700,desc:'Football goal post',imageUrl:'https://example.com/goal.png'}],
  'Basketball|||Posts':[{code:'GP',name:'Goal post',unit:'Each',rate:100,desc:'Basketball post'}],
}, tcOptions:['Equipment'], tcTerms:{Equipment:[]}, lists:{}, rateLibrary:[] };
const imageUrl='https://drive.google.com/file/d/1obzLMUEVUyb2n7t1yv_PU6K4Ak4_bE_X/view';
const tick=()=>new Promise(resolve=>setTimeout(resolve,30));
test('one catalogue selection fills a line, and an uploaded picture survives draft save with rate and quantity unchanged', async () => {
  global.IS_REACT_ACT_ENVIRONMENT=true;
  const rootNode=document.createElement('div'); document.body.appendChild(rootNode);
  const root=createRoot(rootNode);
  const oldFetch=global.fetch;
  const requests=[];
  const response=data=>({ok:true,status:200,text:async()=>JSON.stringify(data),json:async()=>data});
  global.fetch=jest.fn(async (url, options) => {
    if (options?.method==='POST') {
      const body=JSON.parse(options.body); requests.push(body);
      if(body.action==='uploadImage') return response({ok:true,imageUrl,imagePreviewUrl:'/api/quotations?action=previewUploadedImage&token=test',imageName:'test.png'});
      if(body.action==='saveQuote') return response({ok:true,quote:{quoteId:body.quote.quoteId,status:'Draft'}});
    }
    if(url.includes('getCatalog')) return response({ok:true,data:catalogue});
    if(url.includes('listQuotes')) return response({ok:true,quotes:[]});
    if(url.includes('getLeadsForUser')) return response({ok:true,leads:[]});
    return response({ok:true});
  });
  const button=(el,label)=>Array.from(el.querySelectorAll('button')).find(b=>b.textContent.trim()===label);
  const inputLabel=(el,label)=>{
    const l=Array.from(el.querySelectorAll('label')).find(n=>n.textContent.trim()===label);
    return l && document.getElementById(l.htmlFor);
  };
  try {
    await act(async()=>{root.render(<MemoryRouter><QuotationBuilder/></MemoryRouter>); await tick();});
    const quick=inputLabel(rootNode,'Quick add item from Equipment BD');
    expect(quick).toBeTruthy();
    await act(async()=>quick.focus());
    const goal=Array.from(document.querySelectorAll('[role="option"]')).find(n=>n.textContent.includes('Football / Posts'));
    expect(goal).toBeTruthy();
    await act(async()=>goal.click());
    let line=rootNode.querySelector('section[aria-label="Quotation line 1"]');
    expect(line).toBeTruthy();
    expect(inputLabel(line,'Unit').value).toBe('Pair');
    expect(inputLabel(line,'Unit price (₹)').value).toBe('700');
    expect(inputLabel(line,'Quantity').value).toBe('1');
    expect(rootNode.querySelectorAll('section[aria-label^="Quotation line "]')).toHaveLength(1);
    expect(line.querySelector('img[alt="Item image"]').getAttribute('src')).toBe('https://example.com/goal.png');
    expect(inputLabel(line,'Type')).toBeFalsy();
    expect(inputLabel(line,'Position')).toBeFalsy();
    await act(async()=>line.querySelector('[aria-label="More options for item 1"]').click());
    expect(inputLabel(line,'Type')).toBeTruthy();
    await act(async()=>line.querySelector('[aria-label="More options for item 1"]').click());
    await act(async()=>line.querySelector('[aria-label="Change image"]').click());
    const input=document.querySelector('input[type=file]');
    expect(input).toBeTruthy();
    const file=new File(['mock image bytes'],'test.png',{type:'image/png'});
    Object.defineProperty(input,'files',{value:[file]});
    await act(async()=>{input.dispatchEvent(new Event('change',{bubbles:true})); await tick(); await tick();});
    expect(requests.some(body=>body.action==='uploadImage')).toBe(true);
    line=rootNode.querySelector('section[aria-label="Quotation line 1"]');
    expect(line.querySelector('[aria-label="Change image"]')).toBeTruthy();
    await act(async()=>{button(rootNode,'Save Draft').click();await tick();});
    const saved=requests.find(body=>body.action==='saveQuote').quote.payload;
    expect(saved.items).toHaveLength(1);
    expect(saved.items[0]).toEqual(expect.objectContaining({category:'Football',itemCode:'GP',unit:'Pair',qty:1,rate:700,imageUrl}));
    expect(saved.builderState.rows[0].imagePreviewUrl).toContain('previewUploadedImage');
    expect(rootNode.querySelector('.quote-print-photo img').getAttribute('src')).toBe('/api/quotations?action=previewUploadedImage&token=test');
    expect(rootNode.querySelector('.quote-print-table').textContent).toContain('Item Image / Description');
    // Explicit removal must also survive the next save.
    await act(async()=>line.querySelector('[aria-label="Change image"]').click());
    await act(async()=>button(document,'Remove image').click());
    await act(async()=>{button(rootNode,'Save Draft').click();await tick();});
    const last=requests.filter(body=>body.action==='saveQuote').at(-1).quote.payload;
    expect(last.items[0].imageRemoved).toBe(true);
    expect(last.items[0].imageUrl).toBeUndefined();
    expect(last.items[0].rate).toBe(700);
    expect(rootNode.querySelector('.quote-print-photo img')).toBeNull();
  } finally {await act(async()=>root.unmount()); rootNode.remove(); global.fetch=oldFetch; delete global.IS_REACT_ACT_ENVIRONMENT;}
});
test('assistant quote draft handoff resolves actual catalogue price and does not save a quote',async()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;
 const host=document.createElement('div');document.body.appendChild(host);const root=createRoot(host);
 const oldFetch=global.fetch;
 const response=data=>({ok:true,status:200,text:async()=>JSON.stringify(data),json:async()=>data});
 global.fetch=jest.fn(async (url)=>url.includes('getCatalog')?response({ok:true,data:catalogue}):url.includes('getLeadsForUser')?response({ok:true,leads:[]}):response({ok:true,quotes:[]}));
 try{
  await act(async()=>{root.render(<MemoryRouter initialEntries={[{pathname:'/quotation-builder',state:{assistantQuoteDraft:{clientName:'Example School',rows:[{category:'Football',subCategory:'Posts',itemCode:'GP',qty:2,rate:1}]}}}]}><QuotationBuilder/></MemoryRouter>);await tick();await tick();});
  const line=host.querySelector('section[aria-label="Quotation line 1"]');expect(line).toBeTruthy();
  const label=(text)=>[...line.querySelectorAll('label')].find(n=>n.textContent.trim()===text);
  expect(document.getElementById(label('Unit price (₹)').htmlFor).value).toBe('700');
  expect(document.getElementById(label('Quantity').htmlFor).value).toBe('2');
  expect(host.textContent).toContain('Assistant draft.');
  expect(global.fetch.mock.calls.every(call=>call[1]?.method!=='POST')).toBe(true);
 }finally{await act(async()=>root.unmount());host.remove();global.fetch=oldFetch;delete global.IS_REACT_ACT_ENVIRONMENT;}
});

test('merged quote workflow charges All Items freight once and live print totals match',async()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;
 const host=document.createElement('div');document.body.appendChild(host);const root=createRoot(host);
 const oldFetch=global.fetch,requests=[];
 const response=data=>({ok:true,status:200,text:async()=>JSON.stringify(data),json:async()=>data});
 global.fetch=jest.fn(async(url,options)=>{
   if(options?.method==='POST'){const body=JSON.parse(options.body);requests.push(body);return response({ok:true,quote:{quoteId:'QA',status:'Draft'}});}
   if(url.includes('getCatalog'))return response({ok:true,data:catalogue});
   if(url.includes('getLeadsForUser'))return response({ok:true,leads:[]});
   if(url.includes('getPrintTemplate'))return response({ok:true,data:{companyLines:['Company','Address','Area','City','GSTIN','Email'],columnWidths:[44,180,256,500,60,60,100,110],signoffTemplate:'Warm Regards'}});
   return response({ok:true,quotes:[]});
 });
 const changeInput=(input,value)=>{const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set;set.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}));};
 const button=label=>[...host.querySelectorAll('button')].find(b=>b.textContent.trim()===label);
 try{
   const rows=[{category:'Football',subCategory:'Posts',itemCode:'GP',qty:1},{category:'Football',subCategory:'Posts',itemCode:'GP',qty:1}];
   await act(async()=>{root.render(<MemoryRouter initialEntries={[{pathname:'/quotation-builder',state:{assistantQuoteDraft:{clientName:'QA School',rows}}}]}><QuotationBuilder/></MemoryRouter>);await tick();await tick();});
   expect(host.querySelectorAll('section[aria-label^="Quotation line "]')).toHaveLength(2);
   await act(async()=>button('Options').click());
   const mode=[...host.querySelectorAll('label')].find(l=>l.textContent.trim()==='Freight mode');
   const select=host.querySelector('[role="combobox"][aria-labelledby~="'+mode.id+'"]') || document.getElementById(mode.htmlFor);
   expect(select).toBeTruthy();
   await act(async()=>select.dispatchEvent(new MouseEvent('mousedown',{bubbles:true})));
   const all=[...document.querySelectorAll('[role="option"]')].find(n=>n.textContent.trim()==='All items');
   expect(all).toBeTruthy();
   await act(async()=>all.click());
   const treatment=host.querySelector('input[aria-label="Freight for all items"]');
   expect(treatment).toBeTruthy();
   await act(async()=>changeInput(treatment,'Extra'));
   const amount=host.querySelector('input[aria-label="Freight for all items amount (₹)"]');
   expect(amount).toBeTruthy();
   await act(async()=>changeInput(amount,'2500'));
   await act(async()=>{button('Save Draft').click();await tick();});
   const saved=requests.find(body=>body.action==='saveQuote').quote.payload;
   expect(saved.pricing.freightAmount).toBe('Extra: 2500');
   expect(saved.items).toHaveLength(2);
   expect(saved.items.every(item=>item.freight==='')).toBe(true);
   expect(host.querySelector('.quote-print-grand').textContent).toContain('₹ 4,602');
   expect(host.querySelector('.quote-print-table').textContent).toContain('₹ 2,500');
 }finally{await act(async()=>root.unmount());host.remove();global.fetch=oldFetch;delete global.IS_REACT_ACT_ENVIRONMENT;}
});

test('saved quotations reload on open, a missing payload leaves the current quote intact, and retry restores saved items', async () => {
  global.IS_REACT_ACT_ENVIRONMENT=true;
  const host=document.createElement('div');document.body.appendChild(host);const root=createRoot(host);
  const oldFetch=global.fetch;
  const response=data=>({ok:true,status:200,text:async()=>JSON.stringify(data),json:async()=>data});
  const row={category:'Football',subCategory:'Posts',itemCode:'GP',qty:3,rate:999,unit:'Pair',desc:'Saved historical specification'};
  let resolveOpening, attempts=0;
  global.fetch=jest.fn(async(url,options)=>{
    if(url.includes('getCatalog'))return response({ok:true,data:catalogue});
    if(url.includes('getLeadsForUser'))return response({ok:true,leads:[]});
    if(url.includes('listQuotes'))return response({ok:true,quotes:[{quoteId:'Q-1',revision:2,quoteType:'standard',title:'Saved quote'}]});
    if(url.includes('getQuote')) {
      attempts++;
      if(attempts===1) return new Promise(resolve=>{resolveOpening=resolve;});
      return response({ok:true,quote:{payload:{quoteType:'standard',meta:{clientName:'Saved client'},items:[row],builderState:{rows:[row]}}}});
    }
    return response({ok:true});
  });
  const btn=(label,scope=host)=>[...scope.querySelectorAll('button')].find(b=>b.textContent.trim()===label);
  const value=(line,name)=>document.getElementById([...line.querySelectorAll('label')].find(l=>l.textContent.trim()===name).htmlFor).value;
  try {
    await act(async()=>{root.render(<MemoryRouter initialEntries={[{pathname:'/quotation-builder',state:{assistantQuoteDraft:{clientName:'Current client',rows:[{...row,qty:2}]}}}]}><QuotationBuilder/></MemoryRouter>);await tick();await tick();});
    await act(async()=>{btn('Saved Quotes').click();await tick();});
    expect(document.body.textContent).toContain('Saved quote');
    await act(async()=>{document.querySelector('button[aria-label="Open for editing"]').click();await tick()});
    expect(document.body.textContent).toContain('Opening saved quotation');
    expect(document.querySelector('button[aria-label="Open for editing"]').disabled).toBe(true);
    await act(async()=>{resolveOpening(response({ok:true,quote:{}}));await tick();});
    expect(document.body.textContent).toContain('Your current quote has not been changed');
    expect(value(host.querySelector('section[aria-label="Quotation line 1"]'),'Quantity')).toBe('2');
    await act(async()=>{document.querySelector('button[aria-label="Open for editing"]').click();await tick();});
    expect(value(host.querySelector('section[aria-label="Quotation line 1"]'),'Quantity')).toBe('3');
    expect(value(host.querySelector('section[aria-label="Quotation line 1"]'),'Unit price (₹)')).toBe('999');
    expect(host.textContent).toContain('Saved quotation opened (v2)');
    expect(global.fetch.mock.calls.filter(c=>c[0].includes('getQuote')).every(c=>c[1].cache==='no-store')).toBe(true);
    await act(async()=>{btn('Saved Quotes').click();await tick();});
    expect(global.fetch.mock.calls.filter(c=>c[0].includes('listQuotes'))).toHaveLength(2);
  } finally {await act(async()=>root.unmount());host.remove();global.fetch=oldFetch;delete global.IS_REACT_ACT_ENVIRONMENT;}
});

test('saved athletic revision keeps historic library rows even if current defaults are empty', async () => {
  global.IS_REACT_ACT_ENVIRONMENT=true;
  const host=document.createElement('div');document.body.appendChild(host);const root=createRoot(host);
  const oldFetch=global.fetch;
  const response=data=>({ok:true,status:200,text:async()=>JSON.stringify(data),json:async()=>data});
  const row={source:'rate-library',libraryKey:'historic-key',libraryItem:'Historic surfacing',scope:'Surface',qty:42,rate:321,unit:'Sqm',desc:'Historic saved specification',itemType:'Non Equipment',qtyDriver:'MANUAL',factor:42};
  global.fetch=jest.fn(async(url)=>{
    if(url.includes('getCatalog'))return response({ok:true,data:catalogue});
    if(url.includes('getLeadsForUser'))return response({ok:true,leads:[]});
    if(url.includes('listQuotes'))return response({ok:true,quotes:[{quoteId:'Q-2',revision:1,quoteType:'athletic',title:'Saved athletic quote'}]});
    if(url.includes('getQuote'))return response({ok:true,quote:{payload:{quoteType:'athletic',meta:{clientName:'Historic client'},athletic:{},items:[row],builderState:{rows:[row]}}}});
    return response({ok:true});
  });
  try {
    await act(async()=>{root.render(<MemoryRouter><QuotationBuilder/></MemoryRouter>);await tick();});
    await act(async()=>{[...host.querySelectorAll('button')].find(b=>b.textContent.trim()==='Saved Quotes').click();await tick();});
    await act(async()=>{document.querySelector('button[aria-label="Open for editing"]').click();await tick();await tick();});
    expect(host.textContent).toContain('Historic surfacing');
    expect(host.textContent).toContain('Saved rates and quantities retained');
    expect(host.querySelector('.quote-print-table').textContent).toContain('Historic saved specification');
    expect(host.querySelector('.quote-print-table').textContent).toContain('13,482');
  }finally{await act(async()=>root.unmount());host.remove();global.fetch=oldFetch;delete global.IS_REACT_ACT_ENVIRONMENT;}
});

test('selected lead owner email is printed, even for duplicate lead displays; detaching restores sales addresses', async () => {
  global.IS_REACT_ACT_ENVIRONMENT=true;
  const host=document.createElement('div');document.body.appendChild(host);const root=createRoot(host);
  const oldFetch=global.fetch;
  const response=data=>({ok:true,status:200,text:async()=>JSON.stringify(data),json:async()=>data});
  const same={value:'School | Contact | 9999999999',display:'School | Contact | 9999999999',company:'School',contactName:'Contact',mobile:'9999999999',email:'customer@example.test'};
  const leads=[{...same,leadId:'LEAD-1',leadSourceName:'Owner One',leadSourceEmail:'one@example.test'},{...same,leadId:'LEAD-2',leadSourceName:'Owner Two',leadSourceEmail:'two@example.test'}];
  global.fetch=jest.fn(async(url)=>{
    if(url.includes('getCatalog'))return response({ok:true,data:catalogue});
    if(url.includes('getLeadsForUser'))return response({ok:true,leads});
    if(url.includes('getPrintTemplate'))return response({ok:true,data:{companyLines:['Company','Address','Area','City','GST','Email ID: old@example.test'],columnWidths:[55,118,300,398,82,81,109,132]}});
    return response({ok:true,quotes:[]});
  });
  const table=()=>host.querySelector('.quote-print-table').textContent;
  try {
    await act(async()=>{root.render(<MemoryRouter><QuotationBuilder/></MemoryRouter>);await tick();await tick();});
    expect(table()).toContain('Email ID: sales@ridosports.com / sales2@ridosports.com');
    const label=[...host.querySelectorAll('label')].find(n=>n.textContent.trim()==='Attach to Lead');
    const input=document.getElementById(label.htmlFor);
    await act(async()=>input.focus());
    const second=[...document.querySelectorAll('[role=option]')].find(n=>n.textContent.includes('LEAD-2'));
    expect(second).toBeTruthy();
    await act(async()=>{second.click();await tick();});
    expect(table()).toContain('Email ID: two@example.test');
    expect(table()).not.toContain('Email ID: customer@example.test');
    expect(table()).not.toContain('Email ID: one@example.test');
    await act(async()=>input.focus());
    const first=[...document.querySelectorAll('[role=option]')].find(n=>n.textContent.includes('LEAD-1'));
    // Re-select through the attached lead dropdown after it is opened.
    if(first) await act(async()=>{first.click();await tick();});
    else {
      const open=input.closest('.MuiAutocomplete-root').querySelector('button[aria-label=Open]');
      await act(async()=>open.click());
      await act(async()=>{[...document.querySelectorAll('[role=option]')].find(n=>n.textContent.includes('LEAD-1')).click();await tick();});
    }
    expect(table()).toContain('Email ID: one@example.test');
    const clear=input.closest('.MuiAutocomplete-root').querySelector('button[aria-label=Clear]');
    expect(clear).toBeTruthy();
    await act(async()=>{clear.click();await tick();});
    expect(table()).toContain('Email ID: sales@ridosports.com / sales2@ridosports.com');
    expect(table()).not.toContain('Email ID: one@example.test');
  } finally {await act(async()=>root.unmount());host.remove();global.fetch=oldFetch;delete global.IS_REACT_ACT_ENVIRONMENT;}
});


test('saved athletic quote can apply football defaults independently and calculate the field from length and breadth', async () => {
  global.IS_REACT_ACT_ENVIRONMENT=true;
  const host=document.createElement('div');document.body.appendChild(host);const root=createRoot(host);
  const oldFetch=global.fetch, requests=[];
  const response=data=>({ok:true,status:200,text:async()=>JSON.stringify(data),json:async()=>data});
  const historic={source:'rate-library',libraryKey:'historic-key',libraryItem:'Historic track',scope:'Surface',qty:42,rate:321,unit:'SQM',desc:'Historic track',itemType:'Non Equipment'};
  const library=[{'Include Default':'Yes',Scope:'Football Field',System:'ALL',Item:'Subgrade',Unit:'SQM','Qty Driver':'AREA',Rate:180},{'Include Default':'Yes',Scope:'Football Field',System:'ALL',Item:'PCC',Unit:'CUM','Qty Driver':'AREA_X_FACTOR','Thickness/Factor':1,Rate:8300},{'Include Default':'Yes',Scope:'Football Field',System:'ALL',Item:'Edge',Unit:'RMT','Qty Driver':'PERIMETER',Rate:100}];
  global.fetch=jest.fn(async(url,opts)=>{
    if(opts?.method==='POST'){const body=JSON.parse(opts.body);requests.push(body);return response({ok:true,quote:{quoteId:'Q-2'}});}
    if(url.includes('getCatalog'))return response({ok:true,data:{...catalogue,rateLibrary:library}});
    if(url.includes('getLeadsForUser'))return response({ok:true,leads:[]});
    if(url.includes('listQuotes'))return response({ok:true,quotes:[{quoteId:'Q-2',revision:1,quoteType:'athletic',title:'Saved athletic quote'}]});
    if(url.includes('getQuote'))return response({ok:true,quote:{payload:{quoteType:'athletic',meta:{clientName:'Historic client'},athletic:{},items:[historic],builderState:{rows:[historic]}}}});
    return response({ok:true});
  });
  const btn=label=>[...host.querySelectorAll('button')].find(b=>b.textContent.trim()===label);
  const input=label=>document.getElementById([...host.querySelectorAll('label')].find(l=>l.textContent.trim()===label)?.htmlFor);
  const change=(input,val)=>{Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(input,val);input.dispatchEvent(new Event('input',{bubbles:true}));};
  try{
    await act(async()=>{root.render(<MemoryRouter><QuotationBuilder/></MemoryRouter>);await tick();});
    await act(async()=>{btn('Saved Quotes').click();await tick();});
    await act(async()=>{document.querySelector('button[aria-label="Open for editing"]').click();await tick();await tick();});
    expect(host.textContent).toContain('3 defaults in Athletic Rate Library');
    expect(host.querySelectorAll('section[aria-label^="Quotation line "]')).toHaveLength(1);
    const toggle=[...host.querySelectorAll('label')].find(l=>l.textContent.trim()==='Include Football Field Items').querySelector('input');
    await act(async()=>{toggle.click();await tick();});
    expect(host.querySelectorAll('section[aria-label^="Quotation line "]')).toHaveLength(4);
    await act(async()=>{change(input('Football length (m)'),'100');change(input('Football breadth (m)'),'65');await tick();});
    expect(host.textContent).toContain('Effective: 6500');expect(host.textContent).toContain('Effective: 330');
    const depth=host.querySelector('input[aria-label="Layer thickness for PCC (mm)"]');expect(depth.value).toBe('');
    await act(async()=>{change(depth,'150');await tick();});
    await act(async()=>{btn('Save Draft').click();await tick();});
    const items=requests.find(body=>body.action==='saveQuote').quote.payload.items;
    expect(items.map(r=>[r.displayItem,r.qty,r.rate])).toEqual([['Historic track',42,321],['Subgrade',6500,180],['PCC',975,8300],['Edge',330,100]]);
    await act(async()=>{toggle.click();await tick();});
    expect(host.querySelectorAll('section[aria-label^="Quotation line "]')).toHaveLength(1);
  }finally{await act(async()=>root.unmount());host.remove();global.fetch=oldFetch;delete global.IS_REACT_ACT_ENVIRONMENT;}
});

test('resizing a saved football quote preserves its rate, rows and manual quantities until explicitly applying defaults', async () => {
  global.IS_REACT_ACT_ENVIRONMENT=true;
  const host=document.createElement('div');document.body.appendChild(host);const root=createRoot(host);
  const oldFetch=global.fetch,requests=[];
  const response=data=>({ok:true,status:200,text:async()=>JSON.stringify(data),json:async()=>data});
  const saved={source:'rate-library',libraryKey:'rate-library:2:pcc',libraryItem:'PCC',scope:'Football Field',qty:975,rate:8300,unit:'CUM',qtyDriver:'AREA_X_FACTOR',factor:.15,calculationEdited:true,desc:'Saved PCC'};
  const historic={source:'rate-library',libraryKey:'historic-key',libraryItem:'Historic track',scope:'Surface',qty:42,rate:321,unit:'SQM',desc:'Historic track',itemType:'Non Equipment'};
  const manual={...saved,libraryKey:'rate-library:3:manual',libraryItem:'Measured quantity',qty:15,rate:111,qtyEdited:true,rateOverride:100};
  const library=[{__rowNumber:2,'Include Default':'Yes',Scope:'Football Field',System:'ALL',Item:'PCC',Unit:'CUM','Qty Driver':'AREA_X_FACTOR','Thickness/Factor':1,Rate:9000},{__rowNumber:4,'Include Default':'Yes',Scope:'Football Field',System:'ALL',Item:'New default',Unit:'SQM','Qty Driver':'AREA',Rate:200}];
  global.fetch=jest.fn(async(url,opts)=>{
    if(opts?.method==='POST'){const body=JSON.parse(opts.body);requests.push(body);return response({ok:true,quote:{quoteId:'Q-3'}});}
    if(url.includes('getCatalog'))return response({ok:true,data:{...catalogue,rateLibrary:library}});
    if(url.includes('getLeadsForUser'))return response({ok:true,leads:[]});
    if(url.includes('listQuotes'))return response({ok:true,quotes:[{quoteId:'Q-3',revision:1,quoteType:'athletic',title:'Saved football quote'}]});
    if(url.includes('getQuote'))return response({ok:true,quote:{payload:{quoteType:'athletic',meta:{clientName:'Historic client'},athletic:{footballField:'Yes',footballLength:'100',footballBreadth:'65'},items:[historic,saved,manual],builderState:{rows:[historic,saved,manual]}}}});
    return response({ok:true});
  });
  const btn=label=>[...host.querySelectorAll('button')].find(b=>b.textContent.trim()===label);
  const input=label=>document.getElementById([...host.querySelectorAll('label')].find(l=>l.textContent.trim()===label)?.htmlFor);
  const change=(input,val)=>{Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(input,val);input.dispatchEvent(new Event('input',{bubbles:true}));};
  const save=async()=>{await act(async()=>{btn('Save Draft').click();await tick();});return requests.filter(body=>body.action==='saveQuote').at(-1).quote.payload.items;};
  try{
    await act(async()=>{root.render(<MemoryRouter><QuotationBuilder/></MemoryRouter>);await tick();});
    await act(async()=>{btn('Saved Quotes').click();await tick();});
    await act(async()=>{document.querySelector('button[aria-label="Open for editing"]').click();await tick();await tick();});
    let items=await save();expect(items.map(r=>[r.displayItem,r.qty,r.rate])).toEqual([['Historic track',42,321],['PCC',975,8300],['Measured quantity',15,111]]);
    await act(async()=>{change(input('Football breadth (m)'),'80');await tick();});
    items=await save();expect(items.map(r=>[r.displayItem,r.qty,r.rate])).toEqual([['Historic track',42,321],['PCC',1200,8300],['Measured quantity',15,111]]);expect(items[2].rateOverride).toBe(100);
    expect(items[1].qty*items[1].rate).toBe(9960000);
    await act(async()=>{btn('Apply football defaults').click();await tick();});
    items=await save();expect(items.map(r=>[r.displayItem,r.qty,r.rate])).toEqual([['Historic track',42,321],['PCC',1200,9000],['New default',8000,200]]);
    // Subsequent catalogue refresh alone does not reset the explicit snapshot.
    library[0].Rate=9100;
    await act(async()=>{host.querySelector('button[aria-label="Refresh quotation catalogue"]').click();await tick();await tick();});
    await act(async()=>{change(input('Football breadth (m)'),'85');await tick();});
    items=await save();expect(items[1].qty).toBe(1275);expect(items[1].rate).toBe(9000);
  }finally{await act(async()=>root.unmount());host.remove();global.fetch=oldFetch;delete global.IS_REACT_ACT_ENVIRONMENT;}
});

test('quantity and price type normally through blanks and decimals, and selected standard drawing saves with unchanged totals',async()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;const host=document.createElement('div');document.body.appendChild(host);const root=createRoot(host);const oldFetch=global.fetch;
 const drawing={imageUrl,imagePreviewUrl:'/api/quotations?action=previewUploadedImage&token=sample',imageName:'Standard court plan.png',drawingToken:'sample-drawing-token'};
 const requests=[];const response=data=>({ok:true,status:200,text:async()=>JSON.stringify(data),json:async()=>data});
 global.fetch=jest.fn(async(url,options)=>{
  if(options?.method==='POST'){const body=JSON.parse(options.body);requests.push(body);if(body.action==='saveQuote')return response({ok:true,quote:{quoteId:body.quote.quoteId,status:'Draft'}});}
  if(url.includes('getCatalog'))return response({ok:true,data:catalogue});
  if(url.includes('listQuotationDrawings'))return response({ok:true,drawings:[drawing]});
  if(url.includes('getLeadsForUser'))return response({ok:true,leads:[]});
  return response({ok:true,data:{}});
 });
 const label=(el,name)=>{const l=[...el.querySelectorAll('label')].find(e=>e.textContent.trim()===name);return l&&document.getElementById(l.htmlFor);};
 const button=(el,name)=>[...el.querySelectorAll('button')].find(e=>e.textContent.trim()===name);
 const change=(input,value)=>{Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}));};
 try{
  await act(async()=>{root.render(<MemoryRouter><QuotationBuilder/></MemoryRouter>);await tick();});
  await act(async()=>label(host,'Quick add item from Equipment BD').focus());
  await act(async()=>[...document.querySelectorAll('[role="option"]')].find(n=>n.textContent.includes('Football / Posts')).click());
  const line=host.querySelector('section[aria-label="Quotation line 1"]'),price=label(line,'Unit price (₹)'),qty=label(line,'Quantity');
  expect(price.type).toBe('text');expect(price.getAttribute('inputmode')).toBe('decimal');
  await act(async()=>price.focus());
  await act(async()=>change(price,''));expect(price.value).toBe('');
  await act(async()=>change(price,'1'));await act(async()=>change(price,'1.'));expect(price.value).toBe('1.');
  await act(async()=>change(price,'1,250.50'));expect(price.value).toBe('1250.50');
  await act(async()=>qty.focus());expect(price.value).toBe('1250.5');
  await act(async()=>change(qty,''));expect(qty.value).toBe('');
  await act(async()=>change(qty,'2.'));expect(qty.value).toBe('2.');
  await act(async()=>change(qty,'2.75'));await act(async()=>qty.blur());expect(qty.value).toBe('2.75');
  expect(line.textContent).toContain('₹3,439');
  await act(async()=>{button(host,'Add quotation drawing').click();await tick();});
  await act(async()=>document.querySelector('[aria-label="Select drawing: Standard court plan.png"]').click());
  expect(host.querySelector('.quote-print-drawing img').getAttribute('alt')).toBe(drawing.imageName);
  await act(async()=>{button(host,'Save Draft').click();await tick();});
  const saved=requests.find(r=>r.action==='saveQuote').quote.payload;expect(saved.meta.drawing).toEqual(drawing);expect(saved.items[0].qty).toBe(2.75);expect(saved.items[0].rateOverride).toBe(1250.5);
  await act(async()=>button(host,'Remove drawing').click());expect(host.querySelector('.quote-print-drawing')).toBeNull();expect(price.value).toBe('1250.5');expect(qty.value).toBe('2.75');
 }finally{await act(async()=>root.unmount());host.remove();global.fetch=oldFetch;}
});

test('saved athletic quote adds new defaults and any individually selected library item without repricing historic rows',async()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;const host=document.createElement('div');document.body.appendChild(host);const root=createRoot(host);const oldFetch=global.fetch;
 const historical={source:'rate-library',libraryKey:'rate-library:2:historictrack',libraryItem:'Historic track',scope:'Civil',unit:'SQM',qty:42,qtyEdited:true,rate:321,desc:'Historic track'};
 const rates=[
 {__rowNumber:2,'Include Default':'Yes',Scope:'Civil',System:'ALL',Item:'Historic track',Unit:'SQM','Qty Driver':'AREA',Rate:999},
 {__rowNumber:57,'Include Default':'Yes',Scope:'Drainage',System:'ALL',Item:'HDPE Drain Pipe',Description:'Drain pipe',Unit:'RMT','Qty Driver':'MANUAL',Rate:780},
 {__rowNumber:58,'Include Default':'Yes',Scope:'Equipment',System:'ALL',Item:'Chair Restoration',Description:'Restore chairs',Unit:'Each','Qty Driver':'MANUAL',Rate:200},
 {__rowNumber:59,'Include Default':'No',Scope:'Civil',System:'ALL',Item:'Optional civil line',Description:'Optional line',Unit:'SQM','Qty Driver':'MANUAL',Rate:50},
 {__rowNumber:60,'Include Default':'Yes',Scope:'Equipment',System:'ALL',Item:'Other equipment',Unit:'Each','Qty Driver':'MANUAL',Rate:120},
 ];
 const requests=[],response=data=>({ok:true,status:200,text:async()=>JSON.stringify(data),json:async()=>data});
 global.fetch=jest.fn(async(url,options)=>{
  if(options?.method==='POST'){const body=JSON.parse(options.body);requests.push(body);if(body.action==='saveQuote')return response({ok:true,quote:{quoteId:body.quote.quoteId,status:'Draft'}});}
  if(url.includes('getCatalog'))return response({ok:true,data:{...catalogue,rateLibrary:rates}});
  if(url.includes('getLeadsForUser'))return response({ok:true,leads:[]});
  if(url.includes('listQuotes'))return response({ok:true,quotes:[{quoteId:'Q-HISTORY',revision:1,quoteType:'athletic',title:'Saved non-standard quote'}]});
  if(url.includes('getQuote'))return response({ok:true,quote:{payload:{quoteType:'athletic',meta:{clientName:'Historic client'},athletic:{civilWorks:'Yes',drainageWorks:'Yes',trackEquipment:'No'},items:[historical],builderState:{rows:[historical]}}}});
  return response({ok:true});
 });
 const btn=name=>[...host.querySelectorAll('button')].find(b=>b.textContent.trim()===name);
 const input=name=>document.getElementById([...host.querySelectorAll('label')].find(l=>l.textContent.trim()===name)?.htmlFor);
 const save=async()=>{await act(async()=>{btn('Save Draft').click();await tick();});return requests.filter(body=>body.action==='saveQuote').at(-1).quote.payload.items;};
 try{
  await act(async()=>{root.render(<MemoryRouter><QuotationBuilder/></MemoryRouter>);await tick();});
  await act(async()=>{btn('Saved Quotes').click();await tick();});
  await act(async()=>{document.querySelector('button[aria-label="Open for editing"]').click();await tick();await tick();});
  expect((await save()).map(r=>[r.displayItem,r.qty,r.rate])).toEqual([['Historic track',42,321]]);
  await act(async()=>btn('Add missing defaults (1)').click());
  expect((await save()).map(r=>[r.displayItem,r.qty,r.rate])).toEqual([['Historic track',42,321],['HDPE Drain Pipe',1,780]]);
  const picker=input('Add rate library items (standard / non-standard)');
  const change=(target,value)=>{Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(target,value);target.dispatchEvent(new Event('input',{bubbles:true}));};
  await act(async()=>{picker.focus();change(picker,'Chair Restoration');});
  const chair=[...document.querySelectorAll('[role="option"]')].find(e=>e.textContent.includes('Chair Restoration'));expect(chair).toBeTruthy();
  await act(async()=>chair.click());
  await act(async()=>{picker.focus();change(picker,'Optional civil line');});
  const optional=[...document.querySelectorAll('[role="option"]')].find(e=>e.textContent.includes('Optional civil line'));expect(optional).toBeTruthy();
  await act(async()=>optional.click());
  const items=await save();expect(items.map(r=>[r.displayItem,r.qty,r.rate])).toEqual([['Historic track',42,321],['HDPE Drain Pipe',1,780],['Chair Restoration',1,200],['Optional civil line',1,50]]);
  expect(items.some(r=>r.displayItem==='Other equipment')).toBe(false);
  await act(async()=>{host.querySelector('button[aria-label="Refresh quotation catalogue"]').click();await tick();await tick();});
  expect((await save()).map(r=>r.rate)).toEqual([321,780,200,50]);
 }finally{await act(async()=>root.unmount());host.remove();global.fetch=oldFetch;delete global.IS_REACT_ACT_ENVIRONMENT;}
});

test('an unchanged saved quote opens its existing PDF instead of invoking the exporter; edited quantity offers regeneration', async()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;
 const host=document.createElement('div');document.body.appendChild(host);const root=createRoot(host);
 const oldFetch=global.fetch;let stored=null;const calls=[];
 const open=jest.spyOn(window,'open').mockImplementation(()=>null);
 const response=data=>({ok:true,status:200,text:async()=>JSON.stringify(data),json:async()=>data});
 const row={category:'Football',subCategory:'Posts',itemCode:'GP',qty:3,rate:999,unit:'Pair',desc:'Historical specification'};
 global.fetch=jest.fn(async(url,options)=>{
  if(url.includes('getCatalog'))return response({ok:true,data:catalogue});
  if(url.includes('getLeadsForUser'))return response({ok:true,leads:[]});
  if(url.includes('listQuotes'))return response({ok:true,quotes:stored?[{quoteId:'Q-PDF',revision:1,quoteType:'standard',title:'Existing PDF',pdfUrl:'https://example.test/existing.pdf'}]:[]});
  if(url.includes('getQuote'))return response({ok:true,quote:{quoteId:'Q-PDF',revision:1,quoteType:'standard',title:'Existing PDF',pdfUrl:'https://example.test/existing.pdf',payload:stored}});
  if(options?.body){
   const body=JSON.parse(options.body);calls.push(body.action);
   if(body.action==='saveQuote'){stored=body.quote.payload;return response({ok:true,quote:{quoteId:'Q-PDF',revision:1}});}
  }
  return response({ok:true});
 });
 const btn=label=>[...host.querySelectorAll('button')].find(b=>b.textContent.trim()===label);
 try{
  await act(async()=>{root.render(<MemoryRouter initialEntries={[{pathname:'/quotation-builder',state:{assistantQuoteDraft:{clientName:'Existing PDF',rows:[row]}}}]}><QuotationBuilder/></MemoryRouter>);await tick();await tick();});
  await act(async()=>{btn('Save Draft').click();await tick();});
  await act(async()=>{btn('Saved Quotes').click();await tick();});
  await act(async()=>{document.querySelector('button[aria-label="Open for editing"]').click();await tick();await tick();});
  expect(btn('Open PDF')).toBeTruthy();
  expect(btn('Regenerate PDF')).toBeTruthy();
  await act(async()=>btn('Open PDF').click());
  expect(open).toHaveBeenCalledWith('https://example.test/existing.pdf','_blank','noopener,noreferrer');
  expect(calls).not.toContain('startPdfExport');
  const line=host.querySelector('section[aria-label="Quotation line 1"]');
  const label=[...line.querySelectorAll('label')].find(l=>l.textContent.trim()==='Quantity');
  await act(async()=>{const input=document.getElementById(label.htmlFor);const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set;set.call(input,'4');input.dispatchEvent(new Event('input',{bubbles:true}));});
  expect(btn('Open PDF')).toBeFalsy();
  expect(btn('Open Previous PDF')).toBeTruthy();
  expect(btn('Export PDF')).toBeTruthy();
 }finally{await act(async()=>root.unmount());host.remove();global.fetch=oldFetch;open.mockRestore();delete global.IS_REACT_ACT_ENVIRONMENT;}
});
