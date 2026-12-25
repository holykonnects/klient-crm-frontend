import React, { useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, Chip, CircularProgress, Drawer, Fab, IconButton, Paper, TextField, Typography } from '@mui/material';
import SportsBasketballRounded from '@mui/icons-material/SportsBasketballRounded';
import CloseOutlined from '@mui/icons-material/CloseOutlined';
import SendOutlined from '@mui/icons-material/SendOutlined';
import { useLocation, useNavigate } from 'react-router-dom';

const welcome={kind:'reply',text:'Hi! I can prepare a lead or quotation, find existing CRM records, and guide you through the next step. Nothing is saved until you review it.'};
const access=(user,key)=>String(user?.role||'').toLowerCase()==='admin'||(user?.pageAccess||[]).includes(key);
const suggested=[
  ['Add Lead','New lead','Create a lead'],
  ['Account','Find account','Find account'],
  ['Deal','Find deal','Find deal'],
  ['Quotation','Build quote','Create a quotation'],
];
export default function RidoAssistant({user}){
  const navigate=useNavigate(), location=useLocation();
  const [open,setOpen]=useState(false),[messages,setMessages]=useState([welcome]),[state,setState]=useState({}),[input,setInput]=useState(''),[busy,setBusy]=useState(false);
  const pending=useRef(false),end=useRef(null);
  const canUse=suggested.some(([permission])=>access(user,permission))||access(user,'Lead');
  useEffect(()=>{if(open)end.current?.scrollIntoView?.({block:'end',behavior:'smooth'});},[open,messages,busy]);
  async function send(value,choice){
    const message=String(value||'').trim();if((!message&&!choice)||pending.current)return;
    pending.current=true;setBusy(true);setInput('');
    setMessages(previous=>[...previous,{kind:'user',text:message||'Selected item'}]);
    try{
      const response=await fetch('/api/crm-assistant',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({message,state,choice:choice||undefined})});
      const result=await response.json();
      if(!response.ok||!result.ok)throw new Error(result.error||'Assistant unavailable.');
      setState(result.state||{});setMessages(previous=>[...previous,result]);
    }catch(error){
      setMessages(previous=>[...previous,{kind:'error',text:error.message||'Unable to load the assistant.'}]);
    }finally{pending.current=false;setBusy(false);}
  }
  function review(path,data){
    if(location.pathname===path&&(path==='/add-lead'||path==='/quotation-builder')&&
      !window.confirm('Open the assistant draft here? Unsaved changes on the current form may be replaced.'))return;
    navigate(path,{state:data});setOpen(false);
  }
  function restart(){if(pending.current)return;setMessages([welcome]);setState({});setInput('');}
  if(!canUse)return null;
  return <>
    <Fab aria-label="Rido Assistant" variant="extended" onClick={()=>setOpen(true)} color="primary"
      sx={{position:'fixed',bottom:{xs:16,md:24},right:{xs:16,md:24},zIndex:1190,bgcolor:'#2563eb',textTransform:'none',fontFamily:'Montserrat, sans-serif',fontWeight:700,minWidth:44,height:48,px:{xs:1.5,md:2},boxShadow:'0 6px 18px #1e40af33'}}>
      <SportsBasketballRounded sx={{mr:{xs:0,sm:.75},color:'#ffb457',fontSize:26}}/><Box component="span" sx={{display:{xs:'none',sm:'inline'}}}>Assistant</Box>
    </Fab>
    <Drawer anchor="right" open={open} onClose={()=>setOpen(false)}
      PaperProps={{sx:{width:{xs:'100vw',sm:440},maxWidth:'100%',display:'flex',flexDirection:'column',fontFamily:'Montserrat,sans-serif',bgcolor:'#f4f7fb'}}}>
      <Box sx={{px:2,py:1.5,display:'flex',alignItems:'center',gap:1,bgcolor:'#fff',borderBottom:'1px solid #dbe3ef'}}>
        <SportsBasketballRounded sx={{color:'#e67e22',fontSize:28}}/><Box sx={{flex:1,minWidth:0}}><Typography fontWeight={800}>Rido Assistant</Typography><Typography variant="caption" color="text.secondary">Internal pilot · {user?.username}</Typography></Box>
        <Button size="small" disabled={busy} onClick={restart}>New chat</Button>
        <IconButton aria-label="Close assistant" onClick={()=>setOpen(false)}><CloseOutlined/></IconButton>
      </Box>
      <Box sx={{p:1.5,overflowY:'auto',flex:'1 1 0',display:'flex',flexDirection:'column',gap:1.25}} aria-live="polite">
        {messages.map((message,index)=><Box key={index} sx={{display:'flex',justifyContent:message.kind==='user'?'flex-end':'flex-start'}}>
          <Paper elevation={0} sx={{border:message.kind==='user'?0:'1px solid #e2e8f0',bgcolor:message.kind==='user'?'#2563eb':'white',color:message.kind==='user'?'white':'#172033',p:1.25,borderRadius:2,maxWidth:message.kind==='user'?'90%':'100%',minWidth:0}}>
            <Typography variant="body2" sx={{lineHeight:1.55,whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{message.text}</Typography>
            {message.kind==='records'&&<Box sx={{display:'grid',gap:.75,mt:1}}>
              {message.records?.length===0&&<Typography variant="caption" color="text.secondary">No matching records you can access.</Typography>}
              {message.records?.map((record,i)=><Box key={record.id||i} sx={{border:'1px solid #dbe3ef',borderRadius:1.25,p:1}}>
                <Typography fontWeight={700} variant="body2">{record.label}</Typography><Typography variant="caption" display="block">{[record.id,record.status].filter(Boolean).join(' · ')}</Typography>
                <Button size="small" onClick={()=>review(record.route,{assistantRecordQuery:record.id||record.query})}>Open in CRM</Button>
              </Box>)}
            </Box>}
            {message.kind==='quoteChoices'&&index===messages.length-1&&<Box sx={{display:'grid',gap:.75,mt:1}}>{message.choices?.map(option=><Button key={option.id} size="small" variant="outlined" disabled={busy}
              sx={{textAlign:'left',justifyContent:'flex-start',whiteSpace:'normal'}} onClick={()=>send(option.label,option.id)}>{option.label} · {typeof option.rate==='number'?'₹'+option.rate.toLocaleString('en-IN'):option.rate}</Button>)}</Box>}
            {['leadDraft','quoteDraft'].includes(message.kind)&&<Box sx={{mt:1,display:'grid',gap:.75}}>
              <Box sx={{border:'1px solid #dbe3ef',borderRadius:1.25,p:1,bgcolor:'#f8fafc'}}>
                {message.fields?.map(([label,value],i)=><Box key={i} sx={{py:.45,borderBottom:i===message.fields.length-1?0:'1px solid #e2e8f0'}}>
                  <Typography variant="caption" color="text.secondary" display="block">{label}</Typography><Typography variant="body2" fontWeight={650} sx={{overflowWrap:'anywhere'}}>{value}</Typography>
                </Box>)}
                {message.kind==='quoteDraft'&&<>
                  <Typography variant="caption" color="text.secondary" display="block">Known line subtotal, before GST</Typography>
                  <Typography fontWeight={800}>₹{Number(message.subtotal||0).toLocaleString('en-IN')}</Typography>
                  {message.incomplete&&<Alert severity="warning" sx={{mt:1}}>Review missing units or prices before exporting.</Alert>}
                </>}
              </Box>
              {message.duplicates?.possible&&<Alert severity="warning">Possible duplicate. Check the existing lead before saving.{message.duplicates.ownMatches?.map(row=>' '+row.label+(row.id?' ('+row.id+')':'')).join(', ')}</Alert>}
              {index===messages.length-1&&<Button variant="contained" disabled={busy||message.kind==='quoteDraft'&&!message.draft.rows?.length}
                onClick={()=>message.kind==='leadDraft'?review('/add-lead',{assistantLeadDraft:message.draft}):review('/quotation-builder',{assistantQuoteDraft:message.draft})}>
                {message.kind==='leadDraft'?'Review lead':'Review quotation'}
              </Button>}
              <Typography variant="caption" color="text.secondary">Not saved yet.</Typography>
            </Box>}
          </Paper>
        </Box>)}
        {messages.length===1&&<Box sx={{display:'flex',gap:.75,flexWrap:'wrap'}}>{suggested.filter(([permission])=>access(user,permission)).map(([,label,command])=><Chip key={label} label={label} clickable onClick={()=>send(command)} />)}</Box>}
        {busy&&<Box sx={{display:'flex',alignItems:'center',gap:1}}><CircularProgress size={18}/><Typography variant="caption" color="text.secondary">Checking Rido…</Typography></Box>}
        <div ref={end}/>
      </Box>
      <Box component="form" onSubmit={event=>{event.preventDefault();send(input);}} sx={{display:'flex',gap:1,p:1.25,bgcolor:'#fff',borderTop:'1px solid #e2e8f0',alignItems:'center'}}>
        <TextField fullWidth size="small" placeholder="Ask Rido…" inputProps={{maxLength:1500,'aria-label':'Message Rido Assistant'}} value={input} onChange={e=>setInput(e.target.value)} disabled={busy}/>
        <IconButton type="submit" aria-label="Send message" color="primary" disabled={busy||!input.trim()}><SendOutlined/></IconButton>
      </Box>
    </Drawer>
  </>;
}
