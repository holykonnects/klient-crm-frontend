import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {MemoryRouter,Routes,Route,useLocation} from 'react-router-dom';
import RidoAssistant from './RidoAssistant';

const tick=()=>new Promise(resolve=>setTimeout(resolve,20));
test('internal assistant previews lead draft and hands off to existing Add Lead route, without creating a record',async()=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;
 const host=document.createElement('div');document.body.appendChild(host);const root=createRoot(host);
 const oldFetch=global.fetch;const requests=[];
 global.fetch=jest.fn(async(url,req)=>{requests.push([url,JSON.parse(req.body)]);return {ok:true,json:async()=>({ok:true,kind:'leadDraft',text:'Lead draft ready.',draft:{Company:'Example School','Mobile Number':'','Lead Owner':'Asha'},fields:[['Company','Example School'],['Mobile','Pending']],state:{task:'lead',draft:{Company:'Example School'}}})};});
 const Destination=()=>{const x=useLocation();return <div data-testid="handoff">{x.state?.assistantLeadDraft?.Company}</div>;};
 try{
  await act(async()=>root.render(<MemoryRouter><RidoAssistant user={{username:'Asha',role:'End User',pageAccess:['Add Lead']}}/><Routes><Route path="/add-lead" element={<Destination/>}/></Routes></MemoryRouter>));
  const fab=host.querySelector('[aria-label="Rido Assistant"]');expect(fab.querySelector('[data-testid="SportsBasketballRoundedIcon"]')).toBeTruthy();await act(async()=>fab.click());
  expect(document.querySelectorAll('[data-testid="SportsBasketballRoundedIcon"]')).toHaveLength(2);
  const input=document.querySelector('input[aria-label="Message Rido Assistant"]');expect(input).toBeTruthy();
  await act(async()=>{
    const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set;
    set.call(input,'Create a lead for Example School');
    input.dispatchEvent(new Event('input',{bubbles:true}));
  });
  await act(async()=>{document.querySelector('button[aria-label="Send message"]').click();await tick();});
  expect(document.body.textContent).toContain('Not saved yet.');
  const review=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Review lead');
  await act(async()=>review.click());
  expect(host.querySelector('[data-testid="handoff"]').textContent).toBe('Example School');
  expect(requests).toHaveLength(1);
  expect(requests[0][0]).toBe('/api/crm-assistant');
 }finally{await act(async()=>root.unmount());host.remove();global.fetch=oldFetch;delete global.IS_REACT_ACT_ENVIRONMENT;}
});
