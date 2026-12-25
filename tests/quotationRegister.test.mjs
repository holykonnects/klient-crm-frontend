import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { getSheetsAuthSubjects } from '../api/_lib/googleSheets.js';

const source = await readFile(new URL('../api/_lib/quotationRegister.js', import.meta.url), 'utf8');
const handlerSource = await readFile(new URL('../api/_handlers/quotations.js', import.meta.url), 'utf8');

test('quotation register freezes its header through valid addSheet grid properties', () => {
  assert.match(source, /properties:\s*\{\s*title:\s*sheetName,\s*gridProperties:\s*\{\s*frozenRowCount:\s*1\s*\}/);
  assert.doesNotMatch(source, /properties:\s*\{\s*title:\s*sheetName,\s*frozenRowCount:/);
});

test('quotation register carries delegated Sheets authorization through reads and writes', () => {
  assert.match(source, /getSheetsAuthSubjects\(\)/);
  assert.match(source, /getValues\(register\.spreadsheetId, register\.sheetName, "", register\.auth\)/);
  assert.match(source, /appendValues\(spreadsheetId, sheetName,[\s\S]*auth\)/);
});

test('quotation register can reuse the configured Drive delegated identity', () => {
  assert.deepEqual(getSheetsAuthSubjects({ GOOGLE_DRIVE_DELEGATED_USER_EMAIL: 'crm@ridosports.com' }), ['crm@ridosports.com', '']);
});

test('Sheets tries every configured delegated editor and removes repeated identities', () => {
  assert.deepEqual(getSheetsAuthSubjects({
    GOOGLE_SHEETS_DELEGATED_USER_EMAIL: ' blocked@example.com ',
    GOOGLE_DELEGATED_USER_EMAIL: 'editor@example.com',
    GOOGLE_DRIVE_DELEGATED_USER_EMAIL: 'EDITOR@example.com',
    GMAIL_SENDER_EMAIL: 'sender@example.com',
  }), ['blocked@example.com', 'editor@example.com', 'sender@example.com', '']);
});

test('an unavailable quotation register returns a non-500 browser fallback response', () => {
  assert.match(handlerSource, /res\.status\(200\)\.json\(\{ ok: false, registerUnavailable: true/);
});

test('register index omits compressed payloads and preserves actual sheet rows and metadata', async () => {
  const { quotationRegisterIndex } = await import('../api/_lib/quotationRegister.js');
  const left = [['Quote ID','Revision','Status','Quote Type','Quotation No','Title','Client Name','Project Name','Owner'],
    ['Q-1',1,'Draft','standard','','First','','','user'], [], ['Q-1',2,'Exported','athletic','N-1','Second','','','user']];
  const right = [['PDF URL','Working Copy URL','Created At','Updated At','Updated By','Updated By Email','Engine Version'],
    [], [], ['pdf','sheet','created','updated','User','','quotation-v1']];
  const rows = quotationRegisterIndex(left, right);
  assert.equal(rows[2].__sheetRow, 4);
  assert.equal(rows[2]['Quote ID'], 'Q-1');
  assert.equal(rows[2].Revision, 2);
  assert.equal(rows[2]['PDF URL'], 'pdf');
  assert.equal(rows[2].Payload, '');
  assert.throws(() => quotationRegisterIndex([['unexpected']], right), /headers/);
});

test('saved quote API lists only summaries, retrieves selected compressed revision and enforces owner visibility', async (t) => {
  const { generateKeyPairSync } = await import('node:crypto');
  const { gzipSync } = await import('node:zlib');
  const { SHEETS } = await import('../api/_lib/crmConfig.js');
  const { listSavedQuotes, getSavedQuote } = await import('../api/_lib/quotationRegister.js');
  const names = ['GOOGLE_SERVICE_ACCOUNT_EMAIL','GOOGLE_PRIVATE_KEY'];
  const oldEnv = Object.fromEntries(names.map(k=>[k,process.env[k]]));
  process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL = 'test@example.invalid';
  process.env.GOOGLE_PRIVATE_KEY = generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({format:'pem',type:'pkcs8'});
  t.after(()=>{for(const key of names) {if(oldEnv[key]===undefined)delete process.env[key];else process.env[key]=oldEnv[key];}});
  const left = [['Quote ID','Revision','Status','Quote Type','Quotation No','Title','Client Name','Project Name','Owner'],
    ['Q-1',1,'Draft','standard','','First','','','employee'], ['Q-2',1,'Draft','standard','','Other','','','another'],
    ['Q-1',2,'Exported','standard','','Second','','','employee']];
  const right = [['PDF URL','Working Copy URL','Created At','Updated At','Updated By','Updated By Email','Engine Version'],[],[],['pdf']];
  const payload={quoteType:'standard',meta:{clientName:'Example'},builderState:{rows:[{qty:42,rate:9}]}};
  const packed='gz:'+gzipSync(JSON.stringify(payload)).toString('base64');
  const calls=[];
  const response=data=>({ok:true,status:200,text:async()=>JSON.stringify(data),json:async()=>data});
  t.mock.method(globalThis,'fetch',async raw=>{
    const u=new URL(raw);calls.push(u);
    if(u.hostname==='oauth2.googleapis.com')return response({access_token:'fake',expires_in:3600});
    if(u.searchParams.has('fields'))return response({sheets:[{properties:{title:u.pathname.includes(SHEETS.validation.spreadsheetId)?'CRM Login':'Quotation Register'}}]});
    if(u.pathname.endsWith('values:batchGet')){
      assert.deepEqual(u.searchParams.getAll('ranges'),["'Quotation Register'!A:I","'Quotation Register'!K:Q"]);
      return response({valueRanges:[{values:left},{values:right}]});
    }
    const range=decodeURIComponent(u.pathname.split('/values/')[1]||'');
    if(range==="'CRM Login'")return response({values:[['Login Username','Role','Page Access'],['employee','Sales','Quotation']]});
    if(range==="'Quotation Register'!1:1")return response({values:[[...left[0],'Payload',...right[0]]]});
    if(range==="'Quotation Register'!A4:J4")return response({values:[[...left[3],packed]]});
    throw Error('Unexpected read '+range);
  });
  const list=await listSavedQuotes('employee');
  assert.deepEqual(list.quotes.map(q=>[q.quoteId,q.revision]),[['Q-1',2]]);
  assert.equal(calls.some(u=>decodeURIComponent(u.pathname).includes('A4:J4')),false);
  const quote=await getSavedQuote('employee','Q-1',2);
  assert.deepEqual(quote.quote.payload,payload);
  await assert.rejects(()=>getSavedQuote('employee','Q-2',1),{status:404});
});
