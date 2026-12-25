// Rido Assistant's initial internal pilot. It prepares reviewable drafts and
// searches existing CRM records. It never posts a record or sends communications.
import { inspectLeadMobile, leadRecordKey } from '../../src/utils/leadMobile.js';
import { latestCrmRows } from '../../src/utils/crmTableUtils.js';
import { quotationCatalogOptions, applyQuotationCatalogItem } from '../../src/utils/quotationCatalogPicker.js';

const clean = v => String(v ?? '').trim();
const lower = v => clean(v).toLowerCase();
const limit = (v, max = 200) => clean(v).slice(0, max);
const page = { leads: 'Lead', accounts: 'Account', deals: 'Deal', orders: 'Order' };
const route = { leads: '/view-leads', accounts: '/view-accounts', deals: '/view-deals', orders: '/view-orders' };
const allowedDraftKeys = ['Company','First Name','Last Name','Mobile Number','Email ID','City','Requirement','Description'];
const bad = (message,status=400) => Object.assign(new Error(message),{status});

export function assistantCan(actor, permission) {
  return lower(actor?.role) === 'admin' || (actor?.pageAccess || []).some(field => lower(field) === lower(permission));
}
export function assistantActorAllowed(actor, permission) {
  if (!actor?.username || !assistantCan(actor,permission)) throw bad('Your CRM login does not have access to this action.',403);
}
export function assistantVisible(actor,type,row) {
  if (!assistantCan(actor,page[type])) return false;
  if (lower(actor.role)==='admin') return true;
  // Effective owner from the existing ownership-projected record, not an old alias.
  const ownerFields = type==='leads' ? ['Lead Owner'] : type==='accounts' ? ['Account Owner','Lead Owner','Owner'] :
    type==='orders' ? ['Order Owner','Account Owner','Lead Owner','Owner'] : ['Deal Owner','Account Owner','Lead Owner','Owner'];
  const owner = ownerFields.map(k=>clean(row[k])).find(Boolean);
  return !!owner && lower(owner)===lower(actor.username);
}
function uniqueRows(type, rows) {
  const key = type === 'leads' ? leadRecordKey : row => clean(row[type==='accounts'?'Account ID':type==='deals'?'Deal ID':'Order ID']) || clean(row._ownershipRecord);
  return latestCrmRows(rows, key, ['Updated At','Lead Updated Time','Account Updated Time','Deal Updated Time']);
}
function extractLead(text, previous={}) {
  const draft=Object.fromEntries(allowedDraftKeys.map(key=>[key,limit(previous[key])]));
  const msg=clean(text);
  function capture(regex) { return clean(msg.match(regex)?.[1]); }
  const explicitCompany=capture(/(?:company|organisation|organization|school)\s*[:=]\s*([^;,.\n]+)/i);
  const company=capture(/(?:create|add|new|register|capture)\s+(?:a\s+|new\s+)?lead\s*(?:for|of)\s+([^;,.\n]+?)(?=\s+(?:in|with|contact|who|needs?|requires?)\b|[;,.\n]|$)/i);
  if(explicitCompany||company) draft.Company=limit(explicitCompany||company);
  const city=capture(/(?:city|location)\s*[:=]\s*([^;,.\n]+)/i)
    || capture(/(?:lead\s+(?:for|of)\s+[^;,.\n]+),\s*([^;,.\n]+?)(?=[;,.\n]|$)/i)
    || capture(/(?:lead\s+(?:for|of)\s+[^;,.\n]+?)\s+in\s+([^;,.\n]+)/i);
  if(city) draft.City=limit(city);
  const contact=capture(/(?:contact(?:\s+person)?|first name)\s*(?:is\s+|[:=]\s*)([^;,.\n]+?)(?=\s+and\s+(?:mobile|phone)|[;,.\n]|$)/i);
  if(contact){const [first,...rest]=contact.split(/\s+/);draft['First Name']=limit(first);draft['Last Name']=limit(rest.join(' '));}
  const mobile=capture(/(?:mobile|phone|contact number)\s*(?:number\s*)?(?:is\s+|[:=]\s*)?(\+?\d[\d\s()-]{8,16}\d)/i);
  if(mobile) draft['Mobile Number']=mobile;
  else if(/(?:mobile|phone)[^;,.\n]{0,30}(?:unavailable|not available|unknown|pending|don't have|not yet)/i.test(msg)) draft['Mobile Number']='';
  const email=msg.match(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i)?.[0];
  if(email) draft['Email ID']=limit(email);
  const requirement=capture(/(?:requirement\s*[:=]|(?:they|we)\s+(?:need|require|want)|needs?|requires?)\s+([^;.\n]+)/i);
  if(requirement) draft.Requirement=limit(requirement);
  return draft;
}

export function assistantDuplicateLead(draft,rows,actor){
  const current=uniqueRows('leads',rows);
  const phone=inspectLeadMobile(draft['Mobile Number']);
  const name=lower(draft.Company);
  const email=lower(draft['Email ID']);
  const matches=current.filter(row => (name && lower(row.Company)===name) ||
    (email && lower(row['Email ID'])===email) ||
    (phone.kind==='valid'&&inspectLeadMobile(row['Mobile Number']).number===phone.number));
  return { possible:matches.length>0,
    ownMatches:matches.filter(row=>assistantVisible(actor,'leads',row)).slice(0,4).map(row=>({id:clean(row['Lead ID']),label:clean(row.Company)||[row['First Name'],row['Last Name']].filter(Boolean).join(' ')})) };
}
function leadSummary(draft,actor,duplicates){
  const result={...draft,'Lead Owner':actor.username,'Lead Status':'Not Contacted'};
  return {kind:'leadDraft',text:duplicates.possible?'Possible existing lead. Verify before creating another.':'Lead draft is ready. Review it in the existing Add Lead form before saving.',
    draft:result,duplicates,state:{task:'lead',draft},fields:[['Company',draft.Company],['Contact',[draft['First Name'],draft['Last Name']].filter(Boolean).join(' ')],['City',draft.City],['Mobile',draft['Mobile Number']||'Pending'],['Email',draft['Email ID']],['Requirement',draft.Requirement],['Owner',actor.username],['Status','Not Contacted']].filter(([,v])=>v)};
}
export function assistantSearch(actor,type,query,rows){
  assistantActorAllowed(actor,page[type]);
  const q=lower(query);
  if(!q||q.length<2) return [];
  const tokens=q.split(/\s+/).filter(Boolean);
  return uniqueRows(type,rows).filter(row=>assistantVisible(actor,type,row)).filter(row=>{
    const text=[row.Company,row['First Name'],row['Last Name'],row['Deal Name'],row['Lead ID'],row['Account ID'],row['Deal ID'],row['Order ID']].map(lower).join(' ');
    return tokens.every(token=>text.includes(token));
  }).slice(0,8).map(row=>({id:clean(row[type==='leads'?'Lead ID':type==='accounts'?'Account ID':type==='deals'?'Deal ID':'Order ID']),
    label:clean(row['Deal Name']||row.Company)||[row['First Name'],row['Last Name']].filter(Boolean).join(' '),
    status:clean(row['Lead Status']||row['Deal Stage']||row['Order Status']),route:route[type],query:clean(row.Company||row['Deal Name'])}));
}
function normalizedToken(v){return lower(v).replace(/[^a-z0-9]/g,'');}
const plural = v=>v.length>4 ? v.replace(/s$/,'') : v;
export function findAssistantQuoteItems(catalog,query) {
  const parts=lower(query).split(/[^a-z0-9]+/).filter(Boolean).map(plural);
  if(!parts.length) return [];
  const options=quotationCatalogOptions(catalog);
  const basketPost=parts.includes('basketball')&&parts.some(t=>['post','pole','hoop'].includes(t));
  const qualifier=parts.find(t=>['fixed','movable','portable','inground','roof','wall'].includes(t));
  const scored=options.flatMap(option=>{
    const text=[option.category,option.subCategory,option.code,option.title].join(' ');
    const terms=lower(text).split(/[^a-z0-9]+/).map(plural);
    const name=normalizedToken(text);
    const alias=basketPost&&lower(option.category)==='basketball'&&/integrated assembly|basketball system|basketball hoop|pole/i.test(option.subCategory)
      &&(!qualifier||lower(option.subCategory).includes(qualifier));
    if(!alias&&!parts.every(t=>terms.includes(t)||name.includes(t)||(t==='flooring'&&terms.includes('floor'))))return [];
    const exact=normalizedToken(query)===normalizedToken(option.code)||normalizedToken(query)===normalizedToken(option.subCategory)||normalizedToken(query)===normalizedToken(option.title);
    return [{option,score:exact?3:parts.every(t=>terms.includes(t))?2:1}];
  }).sort((a,b)=>b.score-a.score);
  // Provide varied subcategories before additional codes of the same type.
  const first=[],rest=[],seen=new Set();
  for(const entry of scored){const key=entry.option.category+' / '+entry.option.subCategory;if(seen.has(key))rest.push(entry);else{seen.add(key);first.push(entry);}}
  return [...first,...rest].slice(0,8).map(({option})=>({id:option.id,label:option.category+' / '+option.subCategory+' / '+option.code,
    rate:option.item.rateMissing?'Not set':option.item.rate,unit:option.item.unit||'Set unit',imageUrl:option.item.imageUrl||''}));
}
function quoteRequest(msg){
 const rest=clean(msg.replace(/^.*?(?:create|build|prepare|new|make)\s+(?:a\s+)?(?:quotation|quote)\s*/i,''));
 const m=rest.match(/^for\s+(.+?)(?:\s*[:.]\s*|\s+with\s+|\s+for\s+)(.+)$/i);
 if(m)return {client:limit(m[1]),query:limit(m[2])};
 const only=rest.match(/^for\s+(.+)$/i);
 if(only)return {client:limit(only[1]),query:''};
 return {client:'',query:limit(rest)};
}
function quoteLine(value){
 const m=clean(value).match(/^(\d+(?:\.\d+)?)\s+(?:x\s+|nos?\.?\s+|pairs?\s+|sqm\s+|sq\.?\s*m\s+|metres?\s+|units?\s+)?(.+)$/i);
 return {query:limit(m?m[2]:value),qty:m?Number(m[1]):null};
}
function validQty(v){return Number.isFinite(Number(v))&&Number(v)>0&&Number(v)<=1e8;}
function safeQuoteState(previous={}){
 return {task:'quote',client:limit(previous.client),lines:Array.isArray(previous.lines)?previous.lines.slice(0,30).filter(l=>validQty(l.qty)&&typeof l.id==='string').map(l=>({id:limit(l.id,500),qty:Number(l.qty)})):[],
   pendingQuery:limit(previous.pendingQuery),pendingQty:validQty(previous.pendingQty)?Number(previous.pendingQty):null,
   pendingId:limit(previous.pendingId,500),queue:Array.isArray(previous.queue)?previous.queue.slice(0,15).map(v=>limit(v)).filter(Boolean):[],waiting:limit(previous.waiting,30)};
}
function reviewQuote(state,catalog){
 const options=new Map(quotationCatalogOptions(catalog).map(o=>[o.id,o]));
 const rows=state.lines.flatMap(line=>{
   const option=options.get(line.id);
   if(!option)return [];
   const row=applyQuotationCatalogItem({qty:line.qty,freight:'',installation:''},option);
   return [{...row,qty:line.qty,rate:option.item.rateMissing?'':row.rate}];
 });
 const unavailable=rows.length!==state.lines.length;
 return {kind:'quoteDraft',state:{...state,waiting:'review'},text:unavailable?'A catalogue item has changed. Review the remaining items.':'Quotation draft ready. Rates and photos come from Equipment BD. Review in Build Quote before saving.',
   draft:{clientName:state.client,rows},fields:rows.map(row=>[row.subCategory+' · '+row.itemCode, row.qty+' '+(row.unit||'(unit pending)')+' × '+(row.rate===''?'Rate pending':'₹'+Number(row.rate).toLocaleString('en-IN'))]),subtotal:rows.reduce((sum,row)=>sum+Number(row.qty)*(Number(row.rate)||0),0),incomplete:unavailable||rows.some(r=>!r.unit||r.rate==='')};
}
function beginQuoteLine(state,catalog,value){
 const {query,qty}=quoteLine(value);
 if(!query)return {...state,waiting:'items'};
 return {...state,pendingQuery:query,pendingQty:qty,pendingId:'',waiting:'choose',choices:findAssistantQuoteItems(catalog,query)};
}
function continueQuote(state,catalog){
 if(state.queue.length){
  const [first,...rest]=state.queue;
  return quotePickResponse(beginQuoteLine({...state,queue:rest},catalog,first),catalog);
 }
 return reviewQuote(state,catalog);
}
function quotePickResponse(state,catalog){
 const choices=state.choices||findAssistantQuoteItems(catalog,state.pendingQuery);
 delete state.choices;
 if(!choices.length)return {kind:'reply',text:'No catalogue match. Try the sport, equipment name or item code.',state:{...state,waiting:'items'}};
 if(choices.length===1){
  const id=choices[0].id;
  if(validQty(state.pendingQty)) return continueQuote({...state,lines:[...state.lines,{id,qty:state.pendingQty}],pendingId:'',pendingQuery:'',pendingQty:null},catalog);
  return {kind:'reply',text:'How many '+choices[0].label+' do you need?',state:{...state,pendingId:id,waiting:'qty'}};
 }
 return {kind:'quoteChoices',text:'Which catalogue item do you mean?',choices,state:{...state,waiting:'choose'}};
}
export async function runCrmAssistant({message='',state={},choice},actor,{readRows,readCatalog}){
 const msg=limit(message,1500), text=lower(msg);
 if(/^(cancel|start over|reset|clear)$/i.test(text))return {kind:'reply',text:'Started a new conversation. What would you like to do?',state:{}};
 // Explicit new tasks always replace the current conversation.
 const leadIntent=/\b(?:create|add|new|register|capture)\b[^.]{0,25}\blead\b/i.test(msg);
 const quoteIntent=/\b(?:create|build|prepare|new|make)\b[^.]{0,25}\b(?:quote|quotation)\b/i.test(msg);
 const lookup=msg.match(/^(?:find|search(?:\s+for)?|lookup|show|check)\s+(?:an?\s+)?(leads?|accounts?|deals?|orders?)\s*(.*)$/i);
 const accountIntent=/\b(?:create|convert|new|add)\b[^.]{0,35}\baccount\b/i.test(msg);
 const dealIntent=/\b(?:create|new|add)\b[^.]{0,35}\bdeal\b/i.test(msg);
 if(lookup){
   const type=lower(lookup[1]).replace(/s$/,'')+'s';
   assistantActorAllowed(actor,page[type]);
   const query=limit(lookup[2]);
   if(!query)return {kind:'reply',text:'What company, name or ID should I look for?',state:{task:'lookup',type}};
   return {kind:'records',text:'Matching records you can access:',records:assistantSearch(actor,type,query,await readRows(type)),state:{task:'lookup',type}};
 }
 if(accountIntent&&!leadIntent){
  assistantActorAllowed(actor,'Account');
  const query=limit(msg.match(/\baccount\s+for\s+(.+)/i)?.[1]);
  if(query&&assistantCan(actor,'Lead'))return {kind:'records',text:'Accounts are created by qualifying the existing lead. Open a matching lead and confirm its valid mobile and contact first.',records:assistantSearch(actor,'leads',query,await readRows('leads')),state:{task:'lookup',type:'leads'}};
  return {kind:'reply',text:'Rido creates accounts by qualifying the existing lead. First find the lead and confirm its valid mobile and contact. Search using “Find lead [company]”.',state:{}};
 }
 if(dealIntent&&!quoteIntent){
  assistantActorAllowed(actor,'Deal');
  const query=limit(msg.match(/\bdeal\s+for\s+(.+)/i)?.[1]);
  if(query&&assistantCan(actor,'Account'))return {kind:'records',text:'Select the existing account, then use Create Deal for that account.',records:assistantSearch(actor,'accounts',query,await readRows('accounts')),state:{task:'lookup',type:'accounts'}};
  return {kind:'reply',text:'Deals must be linked to an existing account. Search using “Find account [company]”, then use Create Deal on that account.',state:{}};
 }
 if(leadIntent||(!quoteIntent&&state.task==='lead')){
  assistantActorAllowed(actor,'Add Lead');
  const draft=extractLead(msg,leadIntent?{}:state.draft);
  if(!leadIntent && state.waiting==='company'&&!draft.Company&&!draft['First Name']&&msg)draft.Company=limit(msg);
  if(!leadIntent && state.waiting==='mobile'){
   if(/^(blank|skip|pending|unavailable|not available)$/i.test(text))draft['Mobile Number']='';
   else if(msg)draft['Mobile Number']=msg;
  }
  if(!draft.Company&&!draft['First Name']&&!draft['Email ID']&&inspectLeadMobile(draft['Mobile Number']).kind!=='valid'){
   return {kind:'reply',text:'Who is this lead for? Enter the company or contact name.',state:{task:'lead',waiting:'company',draft}};
  }
  const mobile=inspectLeadMobile(draft['Mobile Number']);
  if(mobile.kind==='invalid')return {kind:'reply',text:mobile.message+' You can type “skip” to leave it pending.',state:{task:'lead',waiting:'mobile',draft}};
  draft['Mobile Number']=mobile.number;
  const duplicates=assistantDuplicateLead(draft,await readRows('leads'),actor);
  return leadSummary(draft,actor,duplicates);
 }
 if(quoteIntent||state.task==='quote'){
   assistantActorAllowed(actor,'Quotation');
   const catalog=await readCatalog();
   let next=safeQuoteState(quoteIntent?{}:state);
   if(quoteIntent){
     const request=quoteRequest(msg);
     next.client=request.client;
     next.queue=request.query?request.query.split(/\s+and\s+|;\s*/i).map(v=>limit(v)).filter(Boolean):[];
     if(!next.client)return {kind:'reply',text:'Who is the quotation for? Enter the customer or company name.',state:{...next,waiting:'client'}};
     if(!next.queue.length)return {kind:'reply',text:'What equipment and quantity? For example, 2 basketball posts.',state:{...next,waiting:'items'}};
     return continueQuote(next,catalog);
   }
   if(next.waiting==='client'){
     next.client=limit(msg);
     if(!next.client)return {kind:'reply',text:'Enter the customer or company name.',state:next};
     if(next.queue.length)return continueQuote(next,catalog);
     return {kind:'reply',text:'What equipment and quantity?',state:{...next,waiting:'items'}};
   }
   if(next.waiting==='choose'&&choice){
     const allowed=findAssistantQuoteItems(catalog,next.pendingQuery).find(o=>o.id===choice);
     if(!allowed) return quotePickResponse(next,catalog);
     if(validQty(next.pendingQty))return continueQuote({...next,lines:[...next.lines,{id:allowed.id,qty:next.pendingQty}],pendingQuery:'',pendingId:'',pendingQty:null},catalog);
     return {kind:'reply',text:'What quantity?',state:{...next,pendingId:allowed.id,waiting:'qty'}};
   }
   if(next.waiting==='choose'&&!choice&&msg){
     const refined=limit(next.pendingQuery+' '+msg);
     return quotePickResponse({...next,pendingQuery:refined,waiting:'choose'},catalog);
   }
   if(next.waiting==='qty'){
     const qty=Number(msg);
     if(!validQty(qty))return {kind:'reply',text:'Enter a positive quantity.',state:next};
     if(!quotationCatalogOptions(catalog).some(o=>o.id===next.pendingId))return {kind:'reply',text:'This item has changed. Search for it again.',state:{...next,waiting:'items'}};
     return continueQuote({...next,lines:[...next.lines,{id:next.pendingId,qty}],pendingId:'',pendingQuery:'',pendingQty:null},catalog);
   }
   if(/^(review|done|preview)$/i.test(text))return reviewQuote(next,catalog);
   return quotePickResponse(beginQuoteLine(next,catalog,msg.replace(/^add\s+/i,'')),catalog);
 }
 if(state.task==='lookup'&&Object.hasOwn(page,state.type)){
   return {kind:'records',text:'Matching records you can access:',records:assistantSearch(actor,state.type,msg,await readRows(state.type)),state};
 }
 return {kind:'reply',text:'Try “Create lead for ABC School, Pune”, “Find account ABC School”, or “Create quote for ABC School: 2 basketball posts”.',state:{}};
}
