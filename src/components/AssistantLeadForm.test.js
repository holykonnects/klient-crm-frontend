import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {MemoryRouter} from 'react-router-dom';
import LeadForm from './LeadForm';
jest.mock('./AuthContext',()=>({useAuth:()=>({user:{username:'Asha',role:'End User',pageAccess:['Add Lead']}})}));
const tick=()=>new Promise(resolve=>setTimeout(resolve,20));
test('assistant lead handoff prefills authorised existing form with pending mobile, without POST',async()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;
 const host=document.createElement('div');document.body.appendChild(host);const root=createRoot(host);
 const oldFetch=global.fetch;
 global.fetch=jest.fn(async(url,opts)=>({ok:true,json:async()=>url.includes('validation')?{'Lead Owner':['Asha'],'Lead Status':['Not Contacted','Qualified']}:[{Company:'','First Name':'','Last Name':'','Lead Owner':'','Lead Status':'','Mobile Number':'','City':'','Requirement':'','Lead ID':''}]}));
 try{
  await act(async()=>{root.render(<MemoryRouter initialEntries={[{pathname:'/add-lead',state:{assistantLeadDraft:{Company:'Example School','First Name':'Raj','Mobile Number':'','City':'Pune','Lead Status':'Not Contacted','Lead Owner':'Other'}}}]}><LeadForm/></MemoryRouter>);await tick();await tick();});
  expect(host.querySelector('input[name=Company]').value).toBe('Example School');
  expect(host.querySelector('input[name="Mobile Number"]').value).toBe('');
  expect(host.querySelector('input[name="Lead Owner"]').value).toBe('Asha');
  expect(host.textContent).toContain('It has not been saved');
  expect(global.fetch.mock.calls.every(call=>call[1]?.method!=='POST')).toBe(true);
 }finally{await act(async()=>root.unmount());host.remove();global.fetch=oldFetch;delete global.IS_REACT_ACT_ENVIRONMENT;}
});
