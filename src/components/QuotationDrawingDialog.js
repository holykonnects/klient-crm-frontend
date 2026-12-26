import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Box, Button, ButtonBase, Dialog, DialogActions, DialogContent, DialogTitle, TextField, Typography } from '@mui/material';
import { QuotationImageUpload } from './QuotationImageDialog';
import { quotationImageDisplay } from '../utils/quotationImageDisplay';

export function QuotationDrawingField({ drawing, onSelect, onRemove }) {
  return <Box sx={{display:'flex',alignItems:'center',gap:1.5,flexWrap:'wrap',border:'1px solid #dbe3ef',borderRadius:2,p:1.5,mb:2.5,bgcolor:'#fff'}}>
    {drawing&&<Box component="img" src={quotationImageDisplay(drawing)} alt="Selected quotation drawing" sx={{width:96,height:56,objectFit:'contain',border:'1px solid #dbe3ef',borderRadius:1}}/>}
    <Box sx={{flex:'1 1 180px',minWidth:0}}><Typography fontWeight={700} variant="body2">Quotation drawing <Typography component="span" variant="caption" color="text.secondary">(optional)</Typography></Typography>
      <Typography variant="caption" color="text.secondary" sx={{overflowWrap:'anywhere'}}>{drawing?.imageName||'Choose a standard drawing to place above the item table.'}</Typography></Box>
    <Button variant="outlined" size="small" onClick={onSelect}>{drawing?'Change drawing':'Add quotation drawing'}</Button>
    {drawing&&<Button color="error" size="small" onClick={onRemove}>Remove drawing</Button>}
  </Box>;
}

export default function QuotationDrawingDialog({onApply,onClose}) {
  const [drawings,setDrawings]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[search,setSearch]=useState(''),[busy,setBusy]=useState(false),[revision,setRevision]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();let active=true;setLoading(true);setError('');
    fetch('/api/quotations?action=listQuotationDrawings',{credentials:'same-origin',cache:'no-store',signal:controller.signal})
      .then(async response=>{const body=await response.json();if(!response.ok||!body.ok)throw new Error(body.error||'Drawing library unavailable');if(active)setDrawings(body.drawings||[]);})
      .catch(err=>{if(active&&err.name!=='AbortError')setError(err.message);}).finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;controller.abort();};
  },[revision]);
  const filtered=useMemo(()=>drawings.filter(d=>String(d.imageName||'').toLowerCase().includes(search.toLowerCase())).sort((a,b)=>String(a.imageName).localeCompare(String(b.imageName))),[drawings,search]);
  return <Dialog open fullWidth maxWidth="md" onClose={()=>!busy&&onClose()} disableEscapeKeyDown={busy}>
    <DialogTitle>Standard quotation drawings</DialogTitle><DialogContent dividers sx={{display:'grid',gap:1.5}}>
      <Typography variant="body2">Select a drawing from the shared quotation library, or upload a new standard drawing for the team to reuse. The image will span the existing quotation table width.</Typography>
      <QuotationImageUpload drawing label="Upload standard drawing" disabled={busy} onBusy={setBusy} onUploaded={onApply}/>
      <Typography variant="caption" color="text.secondary">Use a clear landscape PNG or JPEG (up to 2 MB). Upload creates a reusable library entry, rather than replacing a drawing used in earlier quotations.</Typography>
      <TextField label="Find a standard drawing" size="small" fullWidth value={search} onChange={e=>setSearch(e.target.value)}/>
      {loading&&<Typography role="status" variant="body2">Loading drawings…</Typography>}
      {error&&<Alert severity="error" action={<Button onClick={()=>setRevision(r=>r+1)}>Retry</Button>}>{error}</Alert>}
      {!loading&&!error&&!filtered.length&&<Typography variant="body2" color="text.secondary">{search?'No drawings match your search.':'No standard drawings yet. Upload the first drawing.'}</Typography>}
      <Box sx={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(min(100%,170px),1fr))',gap:1}}>
        {filtered.map(d=><ButtonBase key={d.imageUrl} disabled={busy} aria-label={'Select drawing: '+d.imageName} onClick={()=>onApply(d)} sx={{display:'grid',gap:.5,textAlign:'left',p:1,border:'1px solid #dbe3ef',borderRadius:2,minWidth:0}}><Box component="img" loading="lazy" src={quotationImageDisplay(d)} alt="" sx={{width:'100%',height:100,objectFit:'contain',bgcolor:'#f8fafc'}}/><Typography variant="caption" fontWeight={700} sx={{overflowWrap:'anywhere'}}>{d.imageName}</Typography></ButtonBase>)}
      </Box>
    </DialogContent><DialogActions><Button disabled={busy} onClick={onClose}>Close</Button></DialogActions>
  </Dialog>;
}
