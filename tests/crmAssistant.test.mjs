import test from 'node:test';
import assert from 'node:assert/strict';
import { runCrmAssistant, assistantSearch, findAssistantQuoteItems } from '../api/_lib/crmAssistant.js';
import { assistantProfile } from '../api/_handlers/crm-assistant.js';
const actor={username:'Asha',role:'End User',pageAccess:['Add Lead','Lead','Quotation','Account','Deal']};
const rows={
 leads:[{'Lead ID':'L-1',Company:'Example School','Lead Owner':'Asha','Lead Status':'Not Contacted'},{'Lead ID':'L-2',Company:'Other School','Lead Owner':'Other','Lead Status':'Contacted'}],
 accounts:[{'Account ID':'A-1',Company:'Example School','Account Owner':'Asha'},{'Account ID':'A-2',Company:'Other School','Account Owner':'Other'}],
 deals:[{'Deal ID':'D-1',Company:'Example School','Deal Name':'Court','Deal Owner':'Other','Account Owner':'Asha'}]
};
const catalog={items:{
 'Basketball|||Fixed Integrated Assembly':[{code:'P1',name:'Fixed basketball pole',unit:'Pair',rate:100,imageUrl:'https://example.com/post.png'}],
 'Basketball|||Movable Integrated Assembly':[{code:'P2',name:'Movable basketball pole',unit:'Pair',rate:200,imageUrl:'https://example.com/movable.png'}],
 'Floor|||Acrylic':[{code:'F1',name:'Acrylic flooring',unit:'SQM',rate:5}]
}};
const deps={readRows:async type=>rows[type]||[],readCatalog:async()=>catalog};
test('verified login identity uses current role and never reads password column',async()=>{
 const reads=[];
 const profile=await assistantProfile({sub:'asha',email:'a@example.com'},{read:async(_id,_tab,range)=>{reads.push(range);return range.startsWith('A')?[['Login Username','Email'],['Asha','a@example.com']]:[['Role','Page Access'],['End User','Add Lead,Quotation']];}});
 assert.equal(profile.username,'Asha');assert.equal(profile.role,'End User');assert.deepEqual(reads,['A1:B998','D1:E998']);
 await assert.rejects(assistantProfile({sub:'other',email:'b@example.com'},{read:async(_id,_tab,range)=>range.startsWith('A')?[['Login Username','Email'],['Asha','a@example.com']]:[['Role','Page Access'],['Admin','Quotation']]}),/verified/);
});
test('phone-pending lead draft reads only required data and cannot qualify or override owner',async()=>{
 const result=await runCrmAssistant({message:"Create a lead for ABC School, Pune. They need a basketball court. Contact person is Raj. Mobile number isn't available yet."},actor,deps);
 assert.equal(result.kind,'leadDraft');assert.equal(result.draft.Company,'ABC School');assert.equal(result.draft.City,'Pune');assert.equal(result.draft['First Name'],'Raj');assert.equal(result.draft['Mobile Number'],'');assert.equal(result.draft.Requirement,'a basketball court');assert.equal(result.draft['Lead Owner'],'Asha');assert.equal(result.draft['Lead Status'],'Not Contacted');
 const invalid=await runCrmAssistant({message:'Create lead for ABC, mobile: 9999999999'},actor,deps);
 assert.equal(invalid.state.waiting,'mobile');
 const skip=await runCrmAssistant({message:'skip',state:invalid.state},actor,deps);
 assert.equal(skip.draft['Mobile Number'],'');
});
test('server-side lookup respects page access and effective ownership',async()=>{
 const result=await runCrmAssistant({message:'Find account School'},actor,deps);
 assert.deepEqual(result.records.map(r=>r.id),['A-1']);
 assert.deepEqual(assistantSearch(actor,'deals','Court',rows.deals),[]);
 await assert.rejects(runCrmAssistant({message:'Find account School'},{...actor,pageAccess:['Quotation']},deps),/does not have access/);
 const duplicates=await runCrmAssistant({message:'Create lead for Other School'},actor,deps);
 assert.equal(duplicates.duplicates.possible,true);assert.deepEqual(duplicates.duplicates.ownMatches,[]);
});
test('basketball post uses catalogue choices; selecting one auto-fills rate and photo, then flooring quantity',async()=>{
 const first=await runCrmAssistant({message:'Create a quotation for ABC School: 2 basketball posts and 420 sqm acrylic flooring'},actor,deps);
 assert.equal(first.kind,'quoteChoices');
 assert.equal(first.choices.length,2);
 const id=first.choices.find(x=>x.label.includes('P1')).id;
 const draft=await runCrmAssistant({message:'Fixed choice',choice:id,state:first.state},actor,deps);
 assert.equal(draft.kind,'quoteDraft');assert.equal(draft.draft.clientName,'ABC School');
 assert.equal(draft.draft.rows.length,2); assert.equal(draft.draft.rows[0].qty,2);assert.equal(draft.draft.rows[0].rate,100);assert.equal(draft.draft.rows[0].imageUrl,'https://example.com/post.png');assert.equal(draft.draft.rows[1].qty,420);assert.equal(draft.subtotal,2300);
});
test('quote, lead and record flow are blocked without their page permission',async()=>{
 await assert.rejects(runCrmAssistant({message:'Create lead for ABC'},{...actor,pageAccess:['Quotation']},deps),/access/);
 await assert.rejects(runCrmAssistant({message:'Create quote for ABC: 2 posts'},{...actor,pageAccess:['Add Lead']},deps),/access/);
});
