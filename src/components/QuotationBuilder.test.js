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
