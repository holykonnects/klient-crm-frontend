import test from 'node:test';
import assert from 'node:assert/strict';
import { startQuotationPdfExport, prepareQuotationPdfExport, finishQuotationPdfExport } from '../api/_lib/quotationPdfExport.js';
import { createQuotationExportReceipt, readQuotationExportReceipt } from '../api/_lib/quotationExportReceipt.js';
import { readQuotationResponse, runQuotationPdfExport } from '../src/utils/quotationRequest.js';

test('PDF stages reuse one working copy and preserve the New Template flow', async () => {
  const previous = process.env.CRM_SESSION_SECRET;
  process.env.CRM_SESSION_SECRET = 'stage-test-secret';
  try {
    const payload = { meta: { quotationTitle: 'Athletic review' }, items: [{ qty: 1, rate: 100 }] };
    const calls = [];
    const started = await startQuotationPdfExport(payload, 'review', {
      validate: async () => calls.push('images'),
      copy: async () => { calls.push('copy'); return { copy: { id: 'copy1', webViewLink: 'https://example.test/working' }, auth: { subject: 'editor@example.test' } }; },
    });
    assert.deepEqual(calls, ['images', 'copy']);
    const prepared = await prepareQuotationPdfExport(payload, started.exportToken, 'review', {
      populate: async (id, auth, value) => { assert.equal(id, 'copy1'); assert.equal(auth.subject, 'editor@example.test'); assert.deepEqual(value, payload); calls.push('populate'); return 123; },
    });
    const output = await finishQuotationPdfExport(payload, prepared.exportToken, 'review', {
      wait: async id => { assert.equal(id, 'copy1'); calls.push('wait'); },
      render: async (id, sheetId) => { assert.equal(id, 'copy1'); assert.equal(sheetId, 123); calls.push('render'); return Buffer.from('%PDF'); },
      upload: async file => { assert.equal(file.base64, Buffer.from('%PDF').toString('base64')); calls.push('upload'); return { id: 'pdf1', webViewLink: 'https://example.test/quote.pdf' }; },
    });
    assert.deepEqual(calls, ['images', 'copy', 'populate', 'wait', 'render', 'upload']);
    assert.equal(output.workingCopyUrl, started.workingCopyUrl);
    const completed = readQuotationExportReceipt(output.exportToken, payload, 'review', 'complete');
    assert.equal(completed.pdfUrl, output.pdfUrl);
    await assert.rejects(prepareQuotationPdfExport(payload, started.exportToken, 'different-user'), /invalid/);
    await assert.rejects(prepareQuotationPdfExport({ ...payload, items: [] }, started.exportToken, 'review'), /invalid/);
    await assert.rejects(finishQuotationPdfExport(payload, started.exportToken, 'review'), /invalid/);
  } finally {
    if (previous === undefined) delete process.env.CRM_SESSION_SECRET;
    else process.env.CRM_SESSION_SECRET = previous;
  }
});

test('stage receipts expire and cannot authorize a different working copy', () => {
  const payload = { items: [] };
  const options = { secret: 'receipt-secret', now: 1000 };
  const token = createQuotationExportReceipt({ phase: 'copied', fileId: 'copy1' }, payload, 'review', options);
  assert.equal(readQuotationExportReceipt(token, payload, 'review', 'copied', options).fileId, 'copy1');
  assert.throws(() => readQuotationExportReceipt(`${token}changed`, payload, 'review', 'copied', options), /Invalid signed token/);
  assert.throws(() => readQuotationExportReceipt(token, payload, 'review', 'copied', { ...options, now: 1802000 }), /expired/);
});

test('browser runs separate requests and does not retry an uncertain upload', async () => {
  const calls = [];
  const canonical = { items: [], meta: { leadSourceName: 'Resolved owner' } };
  await assert.rejects(runQuotationPdfExport({}, 'review', async body => {
    calls.push(body.action);
    if (body.action === 'startPdfExport') return { ok: true, payload: canonical, exportToken: 'start' };
    assert.deepEqual(body.payload, canonical);
    if (body.action === 'preparePdfExport') return { ok: true, exportToken: 'prepared' };
    throw new Error('Upload timed out');
  }), /Upload timed out/);
  assert.deepEqual(calls, ['startPdfExport', 'preparePdfExport', 'finishPdfExport']);
});

test('lead-link failure does not discard an already exported PDF', async () => {
  const canonical = { attach: { leadDisplay: 'Client' } };
  const result = await runQuotationPdfExport({}, 'review', async body => {
    if (body.action === 'startPdfExport') return { ok: true, payload: canonical, exportToken: 'start' };
    if (body.action === 'preparePdfExport') return { ok: true, exportToken: 'prepared' };
    if (body.action === 'finishPdfExport') return { ok: true, pdfUrl: 'https://example.test/quote.pdf', exportToken: 'done' };
    throw new Error('Lead link unavailable');
  });
  assert.equal(result.pdfUrl, 'https://example.test/quote.pdf');
  assert.match(result.linkWarning, /PDF was created/);
});

test('504 and non-JSON platform errors produce actionable messages', async () => {
  await assert.rejects(readQuotationResponse(new Response('FUNCTION_INVOCATION_TIMEOUT', { status: 504 })), /server time limit/);
  await assert.rejects(readQuotationResponse(new Response('<html>Bad gateway</html>', { status: 502 })), /unexpected response \(HTTP 502\)/);
  const response = await readQuotationResponse(new Response(JSON.stringify({ ok: false, error: 'Image access denied' }), { status: 500 }));
  assert.equal(response.error, 'Image access denied');
});

test('paced native renderer honors Retry-After and returns actionable quota errors before upload',async()=>{
 const {createThrottledQuotationRenderer,quotationRetryAfterMs}=await import('../api/_lib/quotationPdfExport.js');
 assert.equal(quotationRetryAfterMs("4"),4000);
 assert.equal(quotationRetryAfterMs("Thu, 01 Jan 1970 00:00:05 GMT",1000),4000);
 const calls=[],sleeps=[];
 const response=(status,header)=>({status,ok:status===200,headers:{get:()=>header},arrayBuffer:async()=>Buffer.from('%PDF')});
 const sequence=[response(429,"5"),response(200),response(200),response(429,"40")];
 const render=createThrottledQuotationRenderer({fetcher:async url=>{calls.push(url);return sequence.shift();},sleep:async ms=>sleeps.push(ms)});
 assert.equal((await render('first','t')).toString(),'%PDF');
 assert.equal((await render('second','t')).toString(),'%PDF');
 await assert.rejects(render('third','t'),e=>e.status===429&&e.code==='QUOTE_PDF_RATE_LIMITED'&&e.retryAfterMs===40000);
 assert.deepEqual(calls,['first','first','second','third']);
 assert.deepEqual(sleeps,[5000,2200,2200]);
});

test('429 keeps the prepared copy and a retry skips both copying and populating',async()=>{
 const calls=[],prepared={items:[],meta:{quotationTitle:'Test'}};
 let checkpoint;
 const request=async body=>{
  calls.push(body.action);
  if(body.action==='startPdfExport')return {ok:true,payload:prepared,exportToken:'start'};
  if(body.action==='preparePdfExport')return {ok:true,exportToken:'prepared',workingCopyUrl:'https://example.test/work'};
  if(calls.filter(c=>c==='finishPdfExport').length===1)return {ok:false,error:'Google quota',code:'QUOTE_PDF_RATE_LIMITED',retryAfterMs:30000};
  assert.equal(body.exportToken,'prepared');return {ok:true,pdfUrl:'https://example.test/pdf',exportToken:'finished'};
 };
 await assert.rejects(runQuotationPdfExport({},'review',request,()=>{},{onRateLimited:value=>checkpoint=value}),/Google quota/);
 assert.equal(checkpoint.workingCopyUrl,'https://example.test/work');
 const result=await runQuotationPdfExport({},'review',request,()=>{},{resume:checkpoint});
 assert.equal(result.pdfUrl,'https://example.test/pdf');
 assert.deepEqual(calls,['startPdfExport','preparePdfExport','finishPdfExport','finishPdfExport']);
});

test('PDF availability distinguishes printed content from builder-only edit state', async()=>{
 const {quotationPdfSignature,sameQuotationPdf}=await import('../src/utils/quotationPdfAvailability.js');
 const base={quoteType:'athletic',quoteId:'Q1',meta:{quotationTitle:'Track',layout:'portrait'},items:[{displayItem:'Full PUR',qty:5737,rate:6900,descHtml:'<p>Specification</p>',unit:'SQM'}],pricing:{equipmentGstPct:18},builderState:{rows:[]}};
 assert.equal(sameQuotationPdf(base,{...base,builderState:{rows:[{expanded:true}]},engineVersion:'another'}),true);
 for(const update of [{...base,items:[{...base.items[0],qty:5738}]},{...base,items:[{...base.items[0],descHtml:'<p>Changed</p>'}]},{...base,meta:{...base.meta,layout:'landscape'}},{...base,meta:{...base.meta,drawing:{imageUrl:'https://example.test/drawing.png'}}}]){
  assert.notEqual(quotationPdfSignature(base),quotationPdfSignature(update));
 }
});
