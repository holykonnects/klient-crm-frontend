import React, { useState, useMemo, useRef, useImperativeHandle, forwardRef } from "react";
import { Accordion, AccordionSummary, AccordionDetails, Alert, Autocomplete, Box, Button, Chip, Collapse, Divider, FormControl, Grid, IconButton, InputLabel, MenuItem, Paper, Select, TextField, Typography } from "@mui/material";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import AddIcon from "@mui/icons-material/Add";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import { calculateSiteExpense, prepareSiteExpenseBatch, MAX_BATCH_ITEMS } from "../utils/siteExpenseBatch";

const inr = n => Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 });
const dateToday = () => new Intl.DateTimeFormat("en-CA", {timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
let sequence = 0;
const blank = (site = "", paymentStatus = "") => ({ key: ++sequence, costSheetId: site, date: dateToday(), head: "", subcategory: "", particular: "", details: "", amountMode: "total", total: "", qty: "", rate: "", gstPct: "", paymentStatus, paymentSource:"Company Paid", advanceId:"", advanceAmount:"", voucher:"", attachment:"", more:false });
const amountInput = { inputMode: "decimal" };

const MultiSiteExpenseForm = forwardRef(function MultiSiteExpenseForm({ options, validation, onSave, busy }, ref) {
  const eligible = useMemo(()=>options.filter(o=>String(o.row?.Status||"").trim().toLowerCase()!=="archived"),[options]);
  const people = useMemo(()=>[...new Set(eligible.map(o=>String(o.row?.Owner||"").trim()).filter(Boolean))].sort(),[eligible]);
  const defaultStatus = (validation.paymentStatus || []).find(s=>s.toLowerCase()==="pending") || "";
  const [person,setPerson] = useState("");
  const [items,setItems] = useState(()=>[blank("",defaultStatus)]);
  const [expanded,setExpanded] = useState(items[0].key);
  const [advances,setAdvances] = useState({});
  const [error,setError] = useState("");
  const [unconfirmed,setUnconfirmed] = useState(false);
  const saving = useRef(false), requestId = useRef(null);
  const locked = busy || unconfirmed;
  const lookup = id=>eligible.find(opt=>opt.id===id);
  const label = id=>lookup(id)?.row?.["Linked Entity Name"] || id || "Choose a cost sheet";
  const totals = useMemo(()=>{
    const groups = new Map(); let total=0; let valid=0;
    for(const entry of items){
      let value; try { value=calculateSiteExpense(entry); } catch { continue; }
      total+=value.grossPaise; valid++;
      if(entry.costSheetId) groups.set(entry.costSheetId,(groups.get(entry.costSheetId)||0)+value.grossPaise);
    }
    return { total:total/100, valid, groups };
  },[items]);

  async function fetchAdvances(id){
    if(!id) return;
    setAdvances(p=>({...p,[id]:{loading:true,rows:[]}}));
    try{
      const params=new URLSearchParams({action:"getAdvancesForCostSheet",costSheetId:id});
      const response=await fetch("/api/costing?"+params.toString());
      const rows=await response.json();
      if(!response.ok||!Array.isArray(rows)) throw new Error("Could not load advances.");
      setAdvances(p=>({...p,[id]:{loading:false,rows}}));
    }catch(e){setAdvances(p=>({...p,[id]:{loading:false,rows:[],error:e.message||"Could not load advances."}}));}
  }
  function change(key,field,value){
    const existing=items.find(row=>row.key===key);
    const selectedSite=field==="costSheetId"?value:existing?.costSheetId;
    const source=field==="paymentSource"?value:existing?.paymentSource;
    if((field==="costSheetId"||field==="paymentSource")&&source==="Advance"&&selectedSite)fetchAdvances(selectedSite);
    setItems(p=>p.map(row=>{
      if(row.key!==key)return row;
      const changed={...row,[field]:value};
      if(field==="head")changed.subcategory="";
      if(field==="costSheetId"||field==="paymentSource"){
        changed.advanceId="";changed.advanceAmount="";
      }
      return changed;
    }));
    setError("");
  }
  function addEntry(site=""){
    if(items.length>=MAX_BATCH_ITEMS)return;
    const newItem=blank(site,defaultStatus);
    setItems(p=>[...p,newItem]);setExpanded(newItem.key);setError("");
  }
  function removeEntry(key){
    if(items.length===1)return;
    setItems(p=>p.filter(i=>i.key!==key));
    if(expanded===key)setExpanded(false);
    setError("");
  }
  async function submit(){
    if(locked||saving.current)return;
    try{prepareSiteExpenseBatch({person,items});}
    catch(e){
      setError(e.message);
      const n=e.message.match(/^Expense item (\d+):/);
      if(n)setExpanded(items[Number(n[1])-1]?.key);
      return;
    }
    if(items.some(i=>!lookup(i.costSheetId))){setError("Each item must have a valid, active cost sheet.");return;}
    if(!requestId.current)requestId.current=globalThis.crypto.randomUUID();
    saving.current=true;setError("");
    try{
      const cleanItems=items.map(({key,more,...row})=>row);
      await onSave({person,items:cleanItems,requestId:requestId.current});
    }catch(e){
      setError(e.message||"Unable to save the expense batch.");
      if(/could not be confirmed|refresh and check/i.test(e.message||""))setUnconfirmed(true);
    }finally{saving.current=false;}
  }
  useImperativeHandle(ref,()=>({submit,addEntry}));
  const text=(item,field,labelText,props={})=><TextField fullWidth size="small" label={labelText} value={item[field]} onChange={e=>change(item.key,field,e.target.value)} disabled={locked} {...props}/>;
  const select=(item,field,labelText,values)=><FormControl fullWidth size="small" disabled={locked}><InputLabel id={`site-${item.key}-${field}`}>{labelText}</InputLabel><Select labelId={`site-${item.key}-${field}`} label={labelText} value={item[field]} onChange={e=>change(item.key,field,e.target.value)}>{values.map(v=><MenuItem value={v} key={v}>{v}</MenuItem>)}</Select></FormControl>;
  return <Box sx={{ display:"grid",gap:1.5,minWidth:0 }}>
    <Typography variant="body2" color="text.secondary">Record expenses for one person across multiple sites. Add separate line items for different costs, even on the same site.</Typography>
    <Paper variant="outlined" sx={{p:1.5,borderRadius:2}}>
      <Autocomplete freeSolo options={people} inputValue={person} onInputChange={(_,v)=>{setPerson(v);setError("");}} disabled={locked} renderInput={params=><TextField {...params} label="Person / paid to" size="small" required/>}/>
      <Box sx={{ display:"grid",gridTemplateColumns:"1fr auto",alignItems:"center",gap:1,mt:1.5 }}>
        <Box><Typography variant="caption" color="text.secondary">Batch total</Typography><Typography variant="h6" fontWeight={900}>₹ {inr(totals.total)}</Typography></Box>
        <Chip label={`${items.length} item(s) · ${totals.groups.size} site(s)`} size="small"/>
      </Box>
    </Paper>
    {error && <Alert severity="error" role="alert">{error}</Alert>}
    <Typography fontWeight={800}>Expense entries</Typography>
    {items.map((item,idx)=>{
      let calc;try{calc=calculateSiteExpense(item);}catch{}
      const adv=advances[item.costSheetId];
      return <Accordion key={item.key} expanded={expanded===item.key} onChange={(_,open)=>setExpanded(open?item.key:false)} disableGutters variant="outlined" sx={{borderRadius:"8px !important",overflow:"hidden","&:before":{display:"none"}}}>
        <AccordionSummary expandIcon={<ExpandMoreIcon/>} sx={{minHeight:64,"& .MuiAccordionSummary-content":{minWidth:0,my:1}}}>
          <Box sx={{display:"grid",gridTemplateColumns:"minmax(0,1fr) auto",alignItems:"center",gap:1,width:"100%",minWidth:0}}>
            <Box sx={{minWidth:0}}><Typography fontWeight={800} variant="body2" sx={{overflowWrap:"anywhere"}}>{idx+1}. {label(item.costSheetId)}</Typography><Typography variant="caption" color="text.secondary" sx={{overflowWrap:"anywhere"}}>{item.particular || "New expense item"}</Typography></Box>
            <Typography fontWeight={800} variant="body2" sx={{whiteSpace:"nowrap"}}>{calc?`₹ ${inr(calc.totalAmount)}`:"—"}</Typography>
          </Box>
        </AccordionSummary>
        <AccordionDetails sx={{p:{xs:1.25,sm:2}}}>
          <Grid container spacing={1.5}>
            <Grid item xs={12}><Autocomplete size="small" options={eligible} value={lookup(item.costSheetId)||null} isOptionEqualToValue={(a,b)=>a.id===b.id} getOptionLabel={o=>o.row?.["Linked Entity Name"]?(o.row["Linked Entity Name"]+" · "+o.id):o.id} filterOptions={(opts,{inputValue})=>opts.filter(opt=>(opt.label+" "+(opt.row?.["Client Name"]||"")).toLowerCase().includes(inputValue.toLowerCase())).slice(0,100)} disabled={locked} onChange={(_,v)=>change(item.key,"costSheetId",v?.id||"")} renderInput={params=><TextField {...params} label="Cost sheet / site" required/>}/></Grid>
            <Grid item xs={12} sm={6}>{select(item,"head","Head Name",validation.heads||[])}</Grid>
            <Grid item xs={12} sm={6}>{select(item,"subcategory","Subcategory",validation.subcategories?.[item.head]||[])}</Grid>
            <Grid item xs={12}>{text(item,"particular","Particular",{required:true,placeholder:"e.g. Local travel"})}</Grid>
            <Grid item xs={12} sm={6}>{text(item,"date","Expense date",{type:"date",InputLabelProps:{shrink:true},required:true})}</Grid>
            <Grid item xs={12} sm={6}>{select(item,"paymentStatus","Payment status",validation.paymentStatus||[])}</Grid>
            <Grid item xs={12} sm={6}>{select(item,"paymentSource","Payment source",["Company Paid","Pending","Advance"])}</Grid>
            <Grid item xs={12} sm={6}><FormControl fullWidth size="small" disabled={locked}><InputLabel id={`site-${item.key}-amountMode`}>Amount method</InputLabel><Select labelId={`site-${item.key}-amountMode`} label="Amount method" value={item.amountMode} onChange={e=>change(item.key,"amountMode",e.target.value)}><MenuItem value="total">Enter total expense</MenuItem><MenuItem value="quantity">Quantity × rate</MenuItem></Select></FormControl></Grid>
            {item.amountMode==="quantity"?<>
              <Grid item xs={6}>{text(item,"qty","Quantity",{inputProps:amountInput})}</Grid>
              <Grid item xs={6}>{text(item,"rate","Rate excl. GST (₹)",{inputProps:amountInput})}</Grid>
            </>:<Grid item xs={12} sm={6}>{text(item,"total","Expense total incl. GST (₹)",{required:true,inputProps:amountInput})}</Grid>}
            <Grid item xs={12} sm={6}>{text(item,"gstPct","GST %",{placeholder:"0",inputProps:amountInput})}</Grid>
            {calc&&<Grid item xs={12}><Typography variant="caption" color="text.secondary">Net ₹ {inr(calc.amount)} · GST ₹ {inr(calc.gstAmount)} · Total ₹ {inr(calc.totalAmount)}</Typography></Grid>}
            {item.paymentSource==="Advance"&&<>
              <Grid item xs={12}><FormControl size="small" fullWidth disabled={locked||!item.costSheetId||adv?.loading}><InputLabel id={`site-${item.key}-advanceId`}>Existing site advance</InputLabel><Select labelId={`site-${item.key}-advanceId`} label="Existing site advance" value={item.advanceId} onChange={e=>change(item.key,"advanceId",e.target.value)}>{(adv?.rows||[]).map(a=><MenuItem key={a["Advance ID"]} value={a["Advance ID"]}>{a["Advance Paid To"]} · ₹ {inr(Number(a["Balance Available"]||0))} available · {a["Advance ID"]}</MenuItem>)}</Select></FormControl></Grid>
              <Grid item xs={12}>{text(item,"advanceAmount","Advance used (₹)",{inputProps:amountInput})}</Grid>
              <Grid item xs={12}><Typography variant="caption" color="text.secondary">{adv?.error||(!adv?.rows?.length?"No advances found for this site. Record advances in Single cost sheet mode.":"Only advances belonging to this cost sheet are available.")}</Typography><Button size="small" disabled={!item.costSheetId||locked} onClick={()=>fetchAdvances(item.costSheetId)}>Refresh</Button></Grid>
            </>}
            <Grid item xs={12}><Button size="small" onClick={()=>change(item.key,"more",!item.more)} sx={{textTransform:"none"}} aria-expanded={item.more}>{item.more?"Hide additional details":"Add notes, invoice or attachment"}</Button><Collapse in={item.more}><Grid container spacing={1.5} sx={{pt:1}}><Grid item xs={12}>{text(item,"details","Details",{multiline:true,minRows:2})}</Grid><Grid item xs={12} sm={6}>{text(item,"voucher","Voucher/Invoice No")}</Grid><Grid item xs={12} sm={6}>{text(item,"attachment","Attachment Link")}</Grid></Grid></Collapse></Grid>
          </Grid>
          <Box sx={{display:"flex",justifyContent:"space-between",alignItems:"center",mt:1}}><Button size="small" startIcon={<AddIcon/>} disabled={locked||!item.costSheetId||items.length>=MAX_BATCH_ITEMS} onClick={()=>addEntry(item.costSheetId)} sx={{textTransform:"none"}}>Add another at this site</Button><IconButton aria-label={`Remove expense item ${idx+1}`} disabled={locked||items.length===1} onClick={()=>removeEntry(item.key)} color="error"><DeleteOutlineIcon/></IconButton></Box>
        </AccordionDetails>
      </Accordion>;
    })}
    <Box sx={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:1}}>
      <Button variant="outlined" startIcon={<AddIcon/>} disabled={locked||items.length>=MAX_BATCH_ITEMS} onClick={()=>addEntry()} sx={{textTransform:"none",minHeight:44}}>Add expense item</Button>
      <Button variant="outlined" startIcon={<AddIcon/>} disabled={locked||!items.at(-1)?.costSheetId||items.length>=MAX_BATCH_ITEMS} onClick={()=>addEntry(items.at(-1)?.costSheetId||"")} sx={{textTransform:"none",minHeight:44}}>Add to last site</Button>
    </Box>
    {totals.groups.size>0&&<Paper variant="outlined" sx={{p:1.5,borderRadius:2}}><Typography fontWeight={800}>Cost sheet totals</Typography><Divider sx={{my:1}}/>{[...totals.groups].map(([id,paise])=><Box key={id} sx={{display:"grid",gridTemplateColumns:"minmax(0,1fr) auto",gap:1,py:.5}}><Typography variant="body2" sx={{overflowWrap:"anywhere"}}>{label(id)}</Typography><Typography variant="body2" fontWeight={700}>₹ {inr(paise/100)}</Typography></Box>)}<Divider sx={{my:1}}/><Box sx={{display:"flex",justifyContent:"space-between"}}><Typography fontWeight={800}>Batch total</Typography><Typography fontWeight={900}>₹ {inr(totals.total)}</Typography></Box></Paper>}
  </Box>;
});
export default MultiSiteExpenseForm;
