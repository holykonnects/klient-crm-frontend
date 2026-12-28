import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import handler from '../api/_handlers/deals.js';
import { SHEETS } from '../api/_lib/crmConfig.js';
import { UPDATE_AUDIT_HEADERS } from '../api/_lib/updateAudit.js';

test('actual Deal POST accepts Account ID or Lead ID; rejects an unlinked deal and confirms saved deal despite notification status failure', async t => {
  const {privateKey} = generateKeyPairSync('rsa', {modulusLength:2048});
  const env = {GOOGLE_SERVICE_ACCOUNT_EMAIL:'fixture@example.test', GOOGLE_PRIVATE_KEY:privateKey.export({format:'pem',type:'pkcs8'}), ENABLE_OPERATIONAL_EMAILS:'true', GMAIL_SENDER_EMAIL:'fixture@example.test', OPERATIONAL_EMAIL_CC:'fixture-cc@example.test'};
  const old = Object.fromEntries(Object.keys(env).map(k => [k,process.env[k]]));
  Object.assign(process.env,env);
  t.after(() => Object.entries(old).forEach(([k,v]) => v == null ? delete process.env[k] : process.env[k]=v));
  const headers=['Deal ID','Account ID','Lead ID','Deal Name','Account Owner','Lead Owner','Deal Amount','Notification Status',...UPDATE_AUDIT_HEADERS];
  const dealRows=[headers];
  let mail=0, statusAttempt=0;
  t.mock.method(globalThis,'fetch', async (input, options={}) => {
    const url=new URL(input);
    if(url.hostname==='oauth2.googleapis.com') return Response.json({access_token:'fake-token'});
    if(url.hostname==='gmail.googleapis.com') {mail++;return Response.json({id:'fixture-mail'});}
    assert.equal(url.hostname,'sheets.googleapis.com');
    const id=url.pathname.split('/')[3];
    const key=Object.keys(SHEETS).find(k => SHEETS[k].spreadsheetId===id);
    assert.ok(key);
    if(!url.pathname.includes('/values/')) {
      const sheetNames = id===SHEETS.auth.spreadsheetId ? [...SHEETS.auth.sheetNames,...SHEETS.validation.leadSheetNames] : SHEETS[key].sheetNames;
      return Response.json({sheets:sheetNames.map((title,i)=>({properties:{title,sheetId:i+1}}))});
    }
    if(id===SHEETS.deals.spreadsheetId) {
      if(options.method==='POST') {
        const row=JSON.parse(options.body).values[0].map(v => typeof v==='string' && v.startsWith("'") ? v.slice(1) : v);
        dealRows.push(row);
        return Response.json({updates:{updatedRange:'Deals!A'+dealRows.length+':M'+dealRows.length}});
      }
      if(options.method==='PUT') {
        statusAttempt++;return Response.json({error:{message:'synthetic quota failure'}},{status:429});
      }
      assert.ok(!options.method || options.method==='GET');
      return Response.json({values:dealRows});
    }
    if(id===SHEETS.validation.spreadsheetId && decodeURIComponent(url.pathname).includes('Validation Tables')) return Response.json({values:[['Owner','','','','Email'],['Fixture Owner','','','','fixture-owner@example.test']]});
    if(id===SHEETS.auth.spreadsheetId) return Response.json({values:[['Login Email','Login Username','Role'],['fixture@example.test','Fixture Owner','Admin']]});
    assert.equal(id,SHEETS.accounts.spreadsheetId);
    return Response.json({values:[]});
  });
  async function post(data) {
    let result;
    await handler({method:'POST',query:{},body:{action:'createDeal',data:{'Deal Name':'Synthetic deal','Account Owner':'Fixture Owner','Deal Amount':5000, updatedByEmail:'fixture@example.test', ...data}}}, {status:code=>({json:body=>{result={code,body}}})});
    return result;
  }
  const missing=await post({});
  assert.equal(missing.code,409,missing.body.error);
  assert.match(missing.body.error,/saved account/);
  assert.equal(dealRows.length,1);
  for(const data of [{'Account ID':'A-1'},{'Lead ID':'L-1'}]){
    const result=await post(data);
    assert.equal(result.code,200,result.body.error);
    assert.match(result.body.dealId,/^DEAL-/);
    assert.equal(dealRows.at(-1)[headers.indexOf('Account ID')],data['Account ID']||data['Lead ID']);
    assert.match(result.body.notificationWarning || JSON.stringify(result.body.notification),/Deal saved/);
  }
  assert.equal(dealRows.length,3);
  assert.equal(mail,2);
  assert.ok(statusAttempt>=2);
});
