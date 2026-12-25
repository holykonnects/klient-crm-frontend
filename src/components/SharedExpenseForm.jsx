import React, { useMemo, useState, useRef, useImperativeHandle, forwardRef } from "react";
import { Alert, Autocomplete, Box, Button, Checkbox, Chip, Collapse, Divider, FormControl, Grid, InputLabel, MenuItem, Paper, Select, TextField, Typography } from "@mui/material";
import { allocateSharedExpense, customSharedExpenseTotal, fromPaise, MAX_SHARED_SHEETS } from "../utils/sharedExpenseAllocation";

const money = (n) => Number(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const initial = () => ({ "Expense Paid To": "", "Expense Date": today(), Particular: "", Details: "", "Head Name": "", Subcategory: "", "Total Amount": "", "GST %": "", "Payment Source": "Company Paid", "Payment Status": "", "Voucher/Invoice No": "", "Attachment Link": "" });
const fieldStyle = { "& .MuiInputBase-input": { fontSize: { xs: 16, sm: 14 } } };

const SharedExpenseForm = forwardRef(function SharedExpenseForm({ options, validation, onSave, busy }, ref) {
  const [expense, setExpense] = useState(initial);
  const [selected, setSelected] = useState([]);
  const [splitMode, setSplitMode] = useState("equal");
  const [custom, setCustom] = useState({});
  const [error, setError] = useState("");
  const [moreDetails, setMoreDetails] = useState(false);
  const requestId = useRef(null);
  const saving = useRef(false);
  const [submittedUnconfirmed, setSubmittedUnconfirmed] = useState(false);
  const eligible = useMemo(() => options.filter((opt) => String(opt.row?.Status ?? "").trim().toLowerCase() !== "archived"), [options]);
  const people = useMemo(() => [...new Set(eligible.map((opt) => String(opt.row?.Owner || "").trim()).filter(Boolean))].sort(), [eligible]);
  const set = (key, value) => {
    setExpense((current) => ({ ...current, [key]: value, ...(key === "Head Name" ? { Subcategory: "" } : {}) }));
    setError("");
  };
  const allocations = useMemo(() => selected.map((opt) => ({ costSheetId: opt.id, amount: custom[opt.id]?.amount ?? "", particular: custom[opt.id]?.particular ?? "" })), [selected, custom]);
  const customTotal = useMemo(() => {
    try { return fromPaise(customSharedExpenseTotal(allocations, { partial: true })); }
    catch { return null; }
  }, [allocations]);
  const setRow = (id, key, value) => {
    setCustom(current => ({ ...current, [id]: { ...current[id], [key]: value } }));
    setError("");
  };
  const summary = useMemo(() => {
    try {
      const rows = allocateSharedExpense({ totalAmount: splitMode === "custom" ? customTotal ?? "" : expense["Total Amount"], gstPct: expense["GST %"], allocations, splitMode });
      return { rows, problem: "" };
    } catch (e) { return { rows: [], problem: e.message }; }
  }, [expense, allocations, splitMode, customTotal]);
  const changeSplit = (mode) => {
    setSplitMode(mode);
    setError("");
  };
  const submit = async () => {
    if (saving.current || busy || submittedUnconfirmed) return;
    if (!expense["Expense Paid To"].trim() || (splitMode === "equal" && !expense.Particular.trim()) || !expense["Head Name"] || !expense["Payment Status"] || !expense["Expense Date"]) {
      setError(splitMode === "equal" ? "Enter the person, particular, head, date and payment status." : "Enter the person, head, date and payment status.");
      return;
    }
    if (summary.problem) { setError(summary.problem); return; }
    if (!requestId.current) requestId.current = globalThis.crypto.randomUUID();
    saving.current = true;
    setError("");
    try {
      await onSave({ expense: splitMode === "custom" ? { ...expense, Particular: "", "Total Amount": customTotal } : expense, allocations: splitMode === "custom" ? allocations : allocations.map(({ costSheetId }) => ({ costSheetId })), splitMode, requestId: requestId.current });
    } catch (e) {
      setError(e.message || "Unable to save the shared expense.");
      if (/could not be confirmed|refresh and check/i.test(e.message || "")) setSubmittedUnconfirmed(true);
    } finally { saving.current = false; }
  };
  useImperativeHandle(ref, () => ({ submit }));
  const locked = busy || submittedUnconfirmed;
  const text = (key, props = {}) => (
    <TextField label={key} value={expense[key]} onChange={(e) => set(key, e.target.value)} fullWidth size="small" disabled={locked} sx={fieldStyle} {...props} />
  );
  const select = (key, values) => (
    <FormControl size="small" fullWidth disabled={locked} sx={fieldStyle}>
      <InputLabel id={`shared-expense-${key.replace(/ /g,"-")}-label`}>{key}</InputLabel>
      <Select labelId={`shared-expense-${key.replace(/ /g,"-")}-label`} label={key} value={expense[key]} onChange={(e) => set(key, e.target.value)}>{values.map((value) => <MenuItem key={value} value={value}>{value}</MenuItem>)}</Select>
    </FormControl>
  );
  return (
    <Box sx={{ display: "grid", gap: 1.5, minWidth: 0 }}>
      <Typography variant="body2" sx={{ color: "text.secondary" }}>Record expenses for one person across their sites. Equal split shares one particular and total; custom split uses individual particulars and amounts on each cost sheet. Ownership does not change.</Typography>
      <Paper variant="outlined" sx={{ borderRadius: 2, p: { xs: 1.5, sm: 2 } }}>
        <Typography sx={{ fontWeight: 800, mb: 1.5 }}>1. Expense details</Typography>
        <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 1, mb: 1.5 }}>
          <Button variant={splitMode === "equal" ? "contained" : "outlined"} disabled={locked} onClick={() => changeSplit("equal")} sx={{ textTransform: "none" }}>Equal split</Button>
          <Button variant={splitMode === "custom" ? "contained" : "outlined"} disabled={locked} onClick={() => changeSplit("custom")} sx={{ textTransform: "none" }}>Custom split</Button>
        </Box>
        <Grid container spacing={1.5}>
          <Grid item xs={12} sm={6}>
            <Autocomplete freeSolo options={people} inputValue={expense["Expense Paid To"]} onInputChange={(_, value) => set("Expense Paid To", value)} disabled={locked}
              renderInput={(params) => <TextField {...params} label="Person / paid to" size="small" required sx={fieldStyle} />} />
          </Grid>
          <Grid item xs={12} sm={6}>{text("Expense Date", { type: "date", required: true, InputLabelProps: { shrink: true } })}</Grid>
          <Grid item xs={12} sm={6}>{select("Head Name", validation.heads || [])}</Grid>
          <Grid item xs={12} sm={6}>{select("Subcategory", validation.subcategories?.[expense["Head Name"]] || [])}</Grid>
          {splitMode === "equal" ? <>
            <Grid item xs={12}>{text("Particular", { required: true, placeholder: "e.g. Site supervisor travel" })}</Grid>
            <Grid item xs={12} sm={7}>{text("Total Amount", { required: true, label: "Total expense incl. GST (₹)", inputProps: { inputMode: "decimal" } })}</Grid>
          </> : <Grid item xs={12} sm={7}><Paper variant="outlined" sx={{ px: 1.5, py: 0.9 }}><Typography variant="caption" color="text.secondary">Total expense incl. GST · calculated from rows</Typography><Typography fontWeight={800} aria-live="polite" data-testid="custom-expense-total">{customTotal === null ? "Check row amounts" : "₹ " + money(customTotal)}</Typography></Paper></Grid>}
          <Grid item xs={12} sm={5}>{text("GST %", { inputProps: { inputMode: "decimal" }, placeholder: "0" })}</Grid>
          <Grid item xs={12} sm={6}>{select("Payment Status", validation.paymentStatus || [])}</Grid>
          <Grid item xs={12} sm={6}>{select("Payment Source", ["Company Paid", "Pending"])}</Grid>
          <Grid item xs={12}><Typography variant="caption" color="text.secondary">For existing site-specific advances, use the single cost sheet mode.</Typography></Grid>
          <Grid item xs={12}>
            <Button size="small" onClick={() => setMoreDetails(v => !v)} aria-expanded={moreDetails} sx={{ textTransform: "none" }}>{moreDetails ? "Hide additional details" : "Add notes, invoice or attachment"}</Button>
            <Collapse in={moreDetails}><Grid container spacing={1.5} sx={{ pt: 1 }}>
              <Grid item xs={12}>{text("Details", { multiline: true, minRows: 2 })}</Grid>
              <Grid item xs={12} sm={6}>{text("Voucher/Invoice No")}</Grid>
              <Grid item xs={12} sm={6}>{text("Attachment Link")}</Grid>
            </Grid></Collapse>
          </Grid>
        </Grid>
      </Paper>
      <Paper variant="outlined" sx={{ borderRadius: 2, p: { xs: 1.5, sm: 2 } }}>
        <Typography sx={{ fontWeight: 800, mb: 1.5 }}>2. Select sites / cost sheets</Typography>
        <Autocomplete
          multiple disableCloseOnSelect options={eligible} value={selected} disabled={locked}
          isOptionEqualToValue={(a,b) => a.id === b.id}
          getOptionLabel={(opt) => opt.label || opt.id}
          filterOptions={(opts, { inputValue }) => opts.filter(opt => (opt.label + " " + (opt.row?.["Client Name"] ?? "")).toLowerCase().includes(inputValue.toLowerCase())).slice(0, 100)}
          onChange={(_, values) => { if (values.length <= MAX_SHARED_SHEETS) { setSelected(values); setError(""); } }}
          renderOption={(props, opt, { selected: checked }) => <li {...props} key={opt.id}><Checkbox checked={checked} size="small" sx={{ mr: 1 }} /><Box sx={{ minWidth: 0 }}><Typography variant="body2" fontWeight={700} sx={{ overflowWrap: "anywhere" }}>{opt.row?.["Linked Entity Name"] || opt.id}</Typography><Typography variant="caption" sx={{ overflowWrap: "anywhere" }}>{opt.row?.Owner} · {opt.id}</Typography></Box></li>}
          renderTags={(values, getTagProps) => values.map((opt, index) => <Chip {...getTagProps({ index })} key={opt.id} size="small" label={opt.row?.["Linked Entity Name"] || opt.id} sx={{ maxWidth: "100%" }} />)}
          renderInput={(params) => <TextField {...params} label="Search sites by name, owner or ID" size="small" sx={fieldStyle} />}
        />
        <Typography variant="caption" color="text.secondary">{selected.length} sites selected · minimum 2</Typography>
        <Divider sx={{ my: 1.5 }} />
        <Typography sx={{ fontWeight: 800, mb: 1 }}>{splitMode === "custom" ? "3. Enter particulars and amount for each cost sheet" : "3. Allocate the expense"}</Typography>
        {splitMode === "custom" && <Typography variant="caption" color="text.secondary">Each row is recorded separately. Enter its own particulars and GST-inclusive amount.</Typography>}
        {selected.map((opt, idx) => {
          const preview = summary.rows[idx];
          return (
            <Box key={opt.id} sx={{ py: 1.25, borderBottom: "1px solid #eee", display: "grid", gridTemplateColumns: splitMode === "custom" ? { xs: "minmax(0, 1fr)", sm: "minmax(0, 1fr) minmax(0, 1.3fr) minmax(110px, 0.7fr)" } : "minmax(0, 1fr) minmax(100px, 38%)", alignItems: "center", gap: 1 }}>
              <Box sx={{ minWidth: 0 }}><Typography fontWeight={700} variant="body2" sx={{ overflowWrap: "anywhere" }}>{opt.row?.["Linked Entity Name"] || opt.id}</Typography><Typography variant="caption" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>{opt.id}</Typography></Box>
              {splitMode === "custom" ? <>
                <TextField size="small" fullWidth required label="Particulars" value={custom[opt.id]?.particular ?? ""} disabled={locked} onChange={(e) => setRow(opt.id, "particular", e.target.value)} inputProps={{ "aria-label": `Particulars for ${opt.id}` }} multiline maxRows={3} sx={fieldStyle} />
                <TextField size="small" fullWidth required label="Amount (₹)" value={custom[opt.id]?.amount ?? ""} disabled={locked} onChange={(e) => setRow(opt.id, "amount", e.target.value)} inputProps={{ "aria-label": `Amount for ${opt.id}`, inputMode: "decimal" }} sx={fieldStyle} />
              </> : <Typography align="right" fontWeight={800}>{preview ? `₹ ${money(preview.totalAmount)}` : "—"}</Typography>}
            </Box>
          );
        })}
        {splitMode === "custom" && <Typography sx={{ mt: 1, fontWeight: 800 }} aria-live="polite">{customTotal === null ? "Check row amounts" : `Total: ₹ ${money(customTotal)}`}</Typography>}
        {summary.rows.length > 0 && (
          <Alert severity="success" sx={{ mt: 1.5 }}>Allocated ₹ {money(summary.rows.reduce((sum, row) => sum + row.totalAmount, 0))} across {summary.rows.length} sites. GST is apportioned without duplicating the expense.</Alert>
        )}
        {error && <Alert severity="error" sx={{ mt: 1.5 }}>{error}</Alert>}
      </Paper>
    </Box>
  );
});
export default SharedExpenseForm;
