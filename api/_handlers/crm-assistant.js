import { SHEETS } from '../_lib/crmConfig.js';
import { getValues } from '../_lib/googleSheets.js';
import { readCrmLoginProfile } from '../_lib/loginCredentials.js';
import { requireSession } from '../_lib/sessionAuth.js';
import { getOwnershipTable } from '../_lib/ownership.js';
import { runCrmAssistant } from '../_lib/crmAssistant.js';
import { getCatalog } from './quotations.js';

const norm = v=>String(v??'').trim().toLowerCase();
export async function assistantProfile(session,{read=getValues}={}){
  // Current CRM Login headers are A username, B email, C password, D role, E page access.
  // Deliberately exclude column C; only read the identity and permission information necessary.
  const [identity,permissions]=await Promise.all([
    read(SHEETS.auth.spreadsheetId,'CRM Login','A1:B998'),
    read(SHEETS.auth.spreadsheetId,'CRM Login','D1:E998'),
  ]);
  if(norm(identity[0]?.[0])!=='login username'||norm(identity[0]?.[1])!=='email'||norm(permissions[0]?.[0])!=='role'||norm(permissions[0]?.[1])!=='page access'){
    throw Object.assign(new Error('CRM login structure changed. Ask an administrator to review assistant access.'),{status:503});
  }
  const profiles=identity.slice(1).map((row,index)=>readCrmLoginProfile({'Login Username':row[0],Email:row[1],Role:permissions[index+1]?.[0],'Page Access':permissions[index+1]?.[1]}));
  const matches=profiles.filter(p=>norm(p.username)===norm(session.sub)&&(!session.email||!p.email||norm(p.email)===norm(session.email)));
  if(matches.length!==1||!matches[0].role)throw Object.assign(new Error('Your CRM account could not be verified. Sign in again.'),{status:403});
  return matches[0];
}
export default async function handler(req,res){
 try{
   if(req.method!=='POST')return res.status(405).json({ok:false,error:'Method not allowed'});
   const session=requireSession(req);
   const actor=await assistantProfile(session);
   const body=typeof req.body==='string'?JSON.parse(req.body):req.body||{};
   if(!body.message&&!body.choice)return res.status(400).json({ok:false,error:'Enter a message.'});
   // No external model request, file upload, WhatsApp interaction or write is performed.
   let catalogPromise;
   const reply=await runCrmAssistant({message:body.message,state:body.state||{},choice:body.choice},actor,{
     readRows:getOwnershipTable,readCatalog:()=>catalogPromise||=(getCatalog().then(result=>result.data))
   });
   res.setHeader('Cache-Control','private, no-store');
   return res.status(200).json({ok:true,...reply});
 }catch(err){return res.status(err.status||500).json({ok:false,error:err.status?err.message:'The assistant could not load CRM data. Please try again.'});}
}
