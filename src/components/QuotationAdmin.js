import { sortQuotationOptions } from '../utils/quotationOptionSort';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert, Box, Button, Checkbox, CircularProgress, Dialog, DialogActions, DialogContent,
  DialogTitle, FormControl, InputLabel, MenuItem, Paper, Select, Table, TableBody,
  TableCell, TableContainer, TableHead, TablePagination, TableRow, TextField, Typography
} from '@mui/material';
import AddCircleOutline from '@mui/icons-material/AddCircleOutline';
import EditOutlined from '@mui/icons-material/EditOutlined';
import { QuotationImageUpload } from './QuotationImageDialog';
import { quotationImageDisplay } from '../utils/quotationImageDisplay';
import QuotationTheme from './QuotationTheme';
import { mergeFootballCatalogueRates, footballCatalogueKey, isFootballRateScope, orderFootballRateRows } from '../utils/footballRateCatalogue';

const API = '/api/quotations';
const TABLES = [
  { key: 'equipment', label: 'Equipment BD', description: 'Standard quotation courts, items, prices, descriptions and images' },
  { key: 'terms', label: 'Terms & Conditions', description: 'Equipment, flooring and athletic clause sets' },
  { key: 'rates', label: 'Athletic Rate Library', description: 'Scopes, systems, quantity drivers, factors and rates' },
  { key: 'presets', label: 'Athletic Presets', description: 'Benchmark geometry and surface areas' },
  { key: 'lists', label: 'Dropdown Lists', description: 'Athletic systems, methods, units and controlled values' },
];

async function jsonRequest(url, init) {
  const response = await fetch(url, { cache: 'no-store', ...init });
  const data = await response.json();
  if (!response.ok || data.ok === false) throw new Error(data.error || `Request failed (${response.status})`);
  return data;
}

const text = value => String(value ?? '');

const defaultChecked = row => ['yes', 'true', '1', 'enabled', 'include'].includes(text(row?.['Include Default']).trim().toLowerCase());

const wideHeader = header => /description|notes|comment|equipment|flooring|source/i.test(header);

const adminTableScrollSx = {
  width: '100%',
  maxWidth: '100%',
  maxHeight: { xs: '58vh', md: '62vh' },
  overflowX: 'auto !important',
  overflowY: 'auto !important',
  overscrollBehavior: 'contain',
  scrollbarGutter: 'stable',
  WebkitOverflowScrolling: 'touch',
  scrollbarWidth: 'auto',
  scrollbarColor: '#94a3b8 #eef2f7',
  '&::-webkit-scrollbar': { width: 12, height: 12 },
  '&::-webkit-scrollbar-track': { backgroundColor: '#eef2f7' },
  '&::-webkit-scrollbar-thumb': {
    backgroundColor: '#94a3b8',
    border: '3px solid #eef2f7',
    borderRadius: 8,
  },
};

export default function QuotationAdmin(props) { return <QuotationTheme><QuotationAdminContent {...props} /></QuotationTheme>; }

function QuotationAdminContent({ user, onClose }) {
  const [table, setTable] = useState('equipment');
  const [data, setData] = useState({ headers: [], rows: [], readOnly: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [courtFilter, setCourtFilter] = useState('');
  const [subCategoryFilter, setSubCategoryFilter] = useState('');
  const [imageUploading, setImageUploading] = useState(false);
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(20);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [savedRowNumber, setSavedRowNumber] = useState(null);
  const [rateSection, setRateSection] = useState('All');
  const [termsType, setTermsType] = useState('Equipment');
  const [rateCatalog, setRateCatalog] = useState(null);
  const [rateCatalogError, setRateCatalogError] = useState('');
  const [scopeFilter, setScopeFilter] = useState('All');
  const [togglingDefault, setTogglingDefault] = useState(false);
  const [focusSaved, setFocusSaved] = useState(false);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const loadSequence=useRef(0);

  const load = useCallback(async (focusRow = null, pageSize = 20, catalogue = null, verifiedRow = null) => {
    const seq=++loadSequence.current;
    setLoading(true); setError('');
    try {
      const next = await jsonRequest(`${API}?action=getAdminTable&table=${encodeURIComponent(table)}&user=${encodeURIComponent(user?.username || '')}`);
      if(seq!==loadSequence.current)return;
      const hasRow=focusRow?next.rows.some(row=>Number(row.__rowNumber)===Number(focusRow)):true;
      if(!hasRow&&verifiedRow){next.rows=[...next.rows,verifiedRow].sort((a,b)=>a.__rowNumber-b.__rowNumber);}
      setData(next); setNeedsRefresh(!hasRow);
      if (focusRow) {
        setSearch(''); setCourtFilter(''); setSubCategoryFilter(''); setRateSection('All'); setScopeFilter('All');
        const nextRows = table === 'rates' ? (catalogue ? mergeFootballCatalogueRates(next.rows, catalogue) : orderFootballRateRows(next.rows)) : next.rows;
        const index = nextRows.findIndex(row => Number(row.__rowNumber) === Number(focusRow));
        setPage(index >= 0 ? Math.floor(index / pageSize) : 0);
        if (!hasRow || index < 0) {setNeedsRefresh(true);setError('The save was accepted, but the complete table reload has not confirmed the saved row. Refresh before adding it again.');}
      } else setPage(0);
    } catch (err) { if(seq===loadSequence.current){setError(err.message);setNeedsRefresh(true);} }
    finally { if(seq===loadSequence.current)setLoading(false); }
  }, [table, user?.username]);

  useEffect(() => { load();return()=>{loadSequence.current++;}; }, [load]);

  const refreshRateCatalog = useCallback(async () => {
    setRateCatalogError('');
    try {
      const result = await jsonRequest(`${API}?action=getCatalog&type=athletic`);
      setRateCatalog(result.data || null);
    } catch (error) {
      setRateCatalogError('Equipment BD could not be loaded. Refresh the library before selecting football defaults.');
    }
  }, []);
  useEffect(() => {
    if (table === 'rates') refreshRateCatalog();
  }, [table, refreshRateCatalog]);

  const rateRows = useMemo(() => table === 'rates'
    ? (rateCatalog ? mergeFootballCatalogueRates(data.rows, rateCatalog) : orderFootballRateRows(data.rows)) : data.rows, [table, data.rows, rateCatalog]);

  const termsTypes = useMemo(() => data.headers.filter(Boolean), [data.headers]);
  useEffect(() => {
    if (table === 'terms' && termsTypes.length && !termsTypes.includes(termsType)) setTermsType(termsTypes[0]);
  }, [table, termsType, termsTypes]);

  const displayHeaders = useMemo(
    () => table === 'terms' ? data.headers.filter(header => header === termsType) : table === 'equipment' ? data.headers.filter(header => header.toLowerCase() !== 'concat') : data.headers,
    [data.headers, table, termsType]
  );
  const editableHeaders = useMemo(
    () => displayHeaders.filter(header => header && !data.readOnly.includes(header)),
    [data.readOnly, displayHeaders]
  );
  const courtOptions = useMemo(() => sortQuotationOptions([...new Set(data.rows.map(row => text(row.Court).trim()).filter(Boolean))]), [data.rows]);
  const subCategoryOptions = useMemo(() => sortQuotationOptions([...new Set(data.rows.filter(row => !courtFilter || text(row.Court).trim() === courtFilter).map(row => text(row['Sub Category']).trim()).filter(Boolean))]), [data.rows, courtFilter]);
  const scopeOptions = useMemo(() => sortQuotationOptions([...new Set(rateRows.map(row => text(row.Scope).trim()).filter(Boolean))]), [rateRows]);
  const visibleRows = useMemo(() => {
    const needle = search.trim().toLowerCase();
    let rows = table === 'terms'
      ? data.rows.filter(row => text(row[termsType]).trim())
      : rateRows;
    if (table === 'equipment' && courtFilter) rows = rows.filter(row => text(row.Court).trim() === courtFilter);
    if (table === 'equipment' && subCategoryFilter) rows = rows.filter(row => text(row['Sub Category']).trim() === subCategoryFilter);
    if (table === 'rates' && scopeFilter !== 'All') rows = rows.filter(row => scopeFilter === 'Football Field' ? isFootballRateScope(row.Scope) : text(row.Scope).trim() === scopeFilter);
    if (table === 'rates' && rateSection !== 'All') rows = rows.filter(row => (defaultChecked(row) ? 'Standard' : 'Non-standard') === rateSection);
    if (!needle) return rows;
    return rows.filter(row => displayHeaders.some(header => text(row[header]).toLowerCase().includes(needle)));
  }, [data.rows, displayHeaders, search, table, termsType, rateSection, rateRows, scopeFilter, courtFilter, subCategoryFilter]);
  const currentPage = Math.min(page, Math.max(0, Math.ceil(visibleRows.length / rowsPerPage) - 1));
  const pageRows = visibleRows.slice(currentPage * rowsPerPage, currentPage * rowsPerPage + rowsPerPage);
  // Football catalogue enrichment may reorder rows after the raw sheet read.
  // Recompute where the verified row lands, even if the catalogue arrives late.
  useEffect(()=>{
    if(!focusSaved||!savedRowNumber||loading)return;
    const index=visibleRows.findIndex(row=>Number(row.__rowNumber)===Number(savedRowNumber));
    if(index>=0)setPage(Math.floor(index/rowsPerPage));
  },[focusSaved,savedRowNumber,visibleRows,rowsPerPage,loading]);

  const toggleDefault = async (row, checked) => {
    setTogglingDefault(true); setError(''); setSaveMessage(''); setFocusSaved(false);
    try {
      const result = await jsonRequest(API, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'setRateDefault', user: user?.username || '',
          selection: { rowNumber: row.__rowNumber, catalogKey: row.__catalogMissing ? '' : footballCatalogueKey(row),
            item: row.Item, scope: row.Scope, system: row.System, checked } }),
      });
      // A tick can move the row from Non-standard to Standard (or vice versa).
      // Keep search and scope, but switch the section if it would hide the
      // successfully saved row, and focus that exact row after reload.
      setSaveMessage(`${row.Item}: ${checked ? 'included by default' : 'optional'}.`);
      setSavedRowNumber(result.rowNumber || null);setFocusSaved(true);
      if(rateSection!=='All'&&rateSection!==(checked?'Standard':'Non-standard'))setRateSection('All');
      if(result.savedRow)setData(current=>({...current,rows:[...current.rows.filter(r=>Number(r.__rowNumber)!==Number(result.rowNumber)),result.savedRow].sort((a,b)=>a.__rowNumber-b.__rowNumber)}));
      try {
        const next=await jsonRequest(`${API}?action=getAdminTable&table=rates&user=${encodeURIComponent(user?.username || '')}`);
        const fresh=next.rows.find(r=>Number(r.__rowNumber)===Number(result.rowNumber));
        if(result.rowNumber&&(!fresh||defaultChecked(fresh)!==checked)){
          if(result.savedRow)next.rows=[...next.rows.filter(r=>Number(r.__rowNumber)!==Number(result.rowNumber)),result.savedRow].sort((a,b)=>a.__rowNumber-b.__rowNumber);
          setNeedsRefresh(true);setError('Default selection saved, but the table refresh has not confirmed it. Refresh before changing another item.');
        }else setNeedsRefresh(false);
        setData(next);
      } catch (error) { setNeedsRefresh(true); setError('Default selection saved, but reload failed. Refresh the library before changing another item.'); }
    } catch (error) { setError(error.message); }
    finally { setTogglingDefault(false); }
  };

  const save = async () => {
    setSaving(true); setError(''); setSaveMessage('');
    try {
      const result = await jsonRequest(API, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'saveAdminRow', table, user: user?.username || '', row: editing }),
      });
      setEditing(null);
      setSavedRowNumber(result.rowNumber || null); setFocusSaved(true);
      if(result.savedRow)setData(current=>({...current,rows:[...current.rows.filter(r=>Number(r.__rowNumber)!==Number(result.rowNumber)),result.savedRow].sort((a,b)=>a.__rowNumber-b.__rowNumber)}));
      setSaveMessage(result.rowNumber ? `Saved row ${result.rowNumber}.` : 'Saved.');
      await load(['rates', 'equipment'].includes(table) ? result.rowNumber : null, rowsPerPage, rateCatalog, result.savedRow);
    } catch (err) { setError(err.message); }
    finally { setSaving(false); }
  };

  const editorOptions = (header) => {
    if (table !== 'rates') return null;
    if (header === 'Include Default') return ['Yes', 'No'];
    if (header === 'Scope') return ['Civil', 'Drainage', 'Surface', 'Equipment', 'Installation', 'Field Events', 'Football Field'];
    if (header === 'System') return editing?.Scope === 'Football Field' ? ['ALL'] : ['ALL', ...(rateCatalog?.lists?.['Track Systems'] || [])];
    if (header === 'Qty Driver') return ['AREA', 'AREA_X_FACTOR', 'PERIMETER', 'PERIMETER_X_FACTOR', 'MANUAL'];
    if (header === 'Category') return rateCatalog?.categories || [];
    if (header === 'Sub Category') return rateCatalog?.subcategories?.[text(editing?.Category)] || [];
    if (header === 'Item Code') {
      const key = `${text(editing?.Category)}|||${text(editing?.['Sub Category'])}`;
      return (rateCatalog?.items?.[key] || []).map(item => item.code);
    }
    return null;
  };

  const updateEditorField = (header, value) => setEditing(current => {
    const next = { ...current, [header]: value };
    if (header === 'Scope' && value === 'Football Field') next.System = 'ALL';
    if (header === 'Category') {
      next['Sub Category'] = '';
      next['Item Code'] = '';
    }
    if (header === 'Sub Category') next['Item Code'] = '';
    return next;
  });

  const renderEditor = (header) => {
    if (table === 'equipment' && /^image(s|url| url)?$/i.test(header)) {
      const image = quotationImageDisplay({ imageUrl: editing?.[header], imagePreviewUrl: editing?.__imagePreviewUrl });
      return <Box key={header} sx={{ gridColumn: '1 / -1', border: '1px solid #dbe3ef', borderRadius: 2, p: 1.5 }}>
        <Typography fontWeight={700} variant="subtitle2" sx={{ mb: 1 }}>Equipment image</Typography>
        {image && <Box component="img" src={image} alt="Equipment image" sx={{ width: 120, height: 90, objectFit: 'contain', display: 'block', mb: 1 }} />}
        <QuotationImageUpload disabled={saving || imageUploading} onBusy={setImageUploading} onUploaded={patch => setEditing(current => ({ ...current, [header]: patch.imageUrl, __imagePreviewUrl: patch.imagePreviewUrl }))} label={image ? 'Replace image' : 'Attach image'} />
        {image && <Button size="small" color="error" disabled={saving || imageUploading} onClick={() => setEditing(current => ({ ...current, [header]: '', __imagePreviewUrl: '' }))}>Remove image</Button>}
      </Box>;
    }
    const linked = Boolean(footballCatalogueKey(editing)) && !editing?.__catalogMissing;
    if (linked && ['Category', 'Sub Category', 'Item Code', 'Scope', 'System', 'Rate', 'Description', 'Source/Comment'].includes(header)) return <TextField
      key={header} disabled label={header} value={text(editing?.[header])} helperText={header === 'Rate' ? 'Maintained in Equipment BD' : undefined} fullWidth />;
    const options = editorOptions(header);
    if (options) return <FormControl key={header} fullWidth>
      <InputLabel>{header}</InputLabel>
      <Select label={header} value={text(editing?.[header])} onChange={event => updateEditorField(header, event.target.value)}>
        <MenuItem value=""><em>None</em></MenuItem>
        {sortQuotationOptions([...new Set([text(editing?.[header]), ...options].filter(Boolean))]).map(option => <MenuItem key={option} value={option}>{option}</MenuItem>)}
      </Select>
    </FormControl>;
    return <TextField key={header} label={header} value={text(editing?.[header])} onChange={event => updateEditorField(header, event.target.value)} multiline={/description|notes|comment|terms|equipment|flooring/i.test(header)} minRows={/description|notes|comment|terms|equipment|flooring/i.test(header) ? 3 : 1} fullWidth />;
  };

  return <Box className="quotation-admin" sx={{ fontFamily: 'Montserrat, Arial, sans-serif', minHeight: '100vh', width: '100%', minWidth: 0, bgcolor: '#f6f8fb', p: { xs: 1.5, md: 3 } }}>
    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2, mb: 2 }}>
      <Box><Typography variant="h5" fontWeight={800}>Quotation Administration</Typography>
        <Typography variant="body2" color="text.secondary">Manage the source data used by every quotation type.</Typography></Box>
      <Button variant="outlined" disabled={togglingDefault || saving} onClick={onClose}>Back to Builder</Button>
    </Box>

    <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mb: 2 }}>
      {TABLES.map(item => <Button key={item.key} variant={table === item.key ? 'contained' : 'outlined'} disabled={saving || togglingDefault} onClick={() => { if(item.key===table)return;loadSequence.current++;setLoading(true);setData({headers:[],rows:[],readOnly:[]});setFocusSaved(false);setTable(item.key); setSearch(''); setCourtFilter(''); setSubCategoryFilter(''); setRateSection('All'); setScopeFilter('All'); setSaveMessage(''); setSavedRowNumber(null); }}>{item.label}</Button>)}
    </Box>

    <Paper sx={{ width: '100%', minWidth: 0, border: '1px solid #dbe3ef', overflow: 'hidden' }}>
      <Box sx={{ p: 2, display: 'flex', justifyContent: 'space-between', alignItems: { xs: 'stretch', sm: 'center' }, flexDirection: { xs: 'column', sm: 'row' }, gap: 1.5 }}>
        <Box><Typography fontWeight={800}>{TABLES.find(item => item.key === table)?.label}</Typography>
          <Typography variant="caption" color="text.secondary">{TABLES.find(item => item.key === table)?.description}</Typography></Box>
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          {table === 'terms' && <FormControl size="small" sx={{ minWidth: 160, bgcolor: '#fff' }}>
            <InputLabel>Terms Type</InputLabel>
            <Select value={termsType} label="Terms Type" onChange={e => { setTermsType(e.target.value); setPage(0); }}>
              {sortQuotationOptions(termsTypes).map(type => <MenuItem key={type} value={type}>{type}</MenuItem>)}
            </Select>
          </FormControl>}
          {table === 'rates' && <TextField select size="small" label="Scope" value={scopeFilter} sx={{ minWidth: 150 }} onChange={event => { setFocusSaved(false); setScopeFilter(event.target.value); setPage(0); }}>
            {['All', ...scopeOptions.filter(scope => scope !== 'All')].map(scope => <MenuItem key={scope} value={scope}>{scope}</MenuItem>)}
          </TextField>}
          {table === 'rates' && <TextField select size="small" label="Rate section"  value={rateSection} sx={{ minWidth: 170 }} onChange={event => { setFocusSaved(false); setRateSection(event.target.value); setPage(0); }}>
            {['All', 'Non-standard', 'Standard'].map(section => <MenuItem key={section} value={section}>{section}</MenuItem>)}
          </TextField>}
          {table === 'equipment' && <>
            <TextField select size="small" label="Court / Sport" value={courtFilter} sx={{ minWidth: 165 }} onChange={event => { setCourtFilter(event.target.value); setSubCategoryFilter(''); setPage(0); }}>
              <MenuItem value="">All courts</MenuItem>{courtOptions.map(court => <MenuItem key={court} value={court}>{court}</MenuItem>)}
            </TextField>
            <TextField select size="small" label="Sub Category" value={subCategoryFilter} sx={{ minWidth: 165 }} onChange={event => { setSubCategoryFilter(event.target.value); setPage(0); }}>
              <MenuItem value="">All sub categories</MenuItem>{subCategoryOptions.map(sub => <MenuItem key={sub} value={sub}>{sub}</MenuItem>)}
            </TextField>
          </>}
          <TextField size="small" label="Search" value={search} onChange={e => { setFocusSaved(false); setSearch(e.target.value); setPage(0); }} />
          {table === 'rates' && <Button variant="outlined" disabled={loading || togglingDefault} onClick={() => { load(savedRowNumber, rowsPerPage, rateCatalog); refreshRateCatalog(); }}>Refresh</Button>}
          <Button variant="contained" startIcon={<AddCircleOutline />} disabled={loading || togglingDefault || needsRefresh || !editableHeaders.length} onClick={() => { setError(''); setEditing(Object.fromEntries(editableHeaders.map(header => [header, table === 'rates' ? ({ 'Include Default': rateSection === 'Non-standard' ? 'No' : 'Yes', System: 'ALL', 'Qty Driver': 'MANUAL' }[header] || '') : '']))); }}>Add Row</Button></Box>
      </Box>
      {togglingDefault && <Typography variant="caption" sx={{ display: 'block', mx: 2, mb: 1 }} role="status">Saving selection…</Typography>}
      {saveMessage && <Alert severity="success" sx={{ mx: 2, mb: 2 }}>{saveMessage}</Alert>}
      {table === 'rates' && <Typography variant="caption" sx={{ display: 'block', mx: 2, mb: 1 }}>Tick a row to include it by default when its scope applies. Unticked items are optional. Football items are linked directly to Equipment BD.</Typography>}
      {table === 'rates' && rateCatalogError && <Alert severity="warning" sx={{ mx: 2, mb: 2 }}>{rateCatalogError}</Alert>}
      {error && <Alert severity="error" sx={{ mx: 2, mb: 2 }}>{error}</Alert>}
      {loading ? <Box sx={{ p: 5, textAlign: 'center' }}><CircularProgress size={26} /></Box> : <>
        <TableContainer className="quotation-admin-table-scroll" sx={adminTableScrollSx}><Table className="quotation-admin-table" stickyHeader size="small" sx={{ width: 'max-content', minWidth: '100%', tableLayout: 'auto' }}>
          <TableHead><TableRow>{table === 'equipment' && <TableCell sx={{ position: 'sticky', left: 0, zIndex: 6, minWidth: 86, bgcolor: '#eef4ff' }}>Edit</TableCell>}{displayHeaders.map(header => <TableCell key={header} sx={{ minWidth: wideHeader(header) ? 420 : 140, fontWeight: 800, bgcolor: '#eef4ff', ...(table === 'rates' && header === 'Include Default' ? { position: 'sticky', left: 0, zIndex: 5, minWidth: 80 } : {}) }}>{table === 'rates' && header === 'Include Default' ? 'Default' : header}</TableCell>)}{table !== 'equipment' && <TableCell sx={{ minWidth: 100, bgcolor: '#eef4ff' }} />}</TableRow></TableHead>
          <TableBody>{pageRows.map(row => <TableRow key={row.__rowNumber || row.__catalogKey} hover selected={Number(row.__rowNumber) === savedRowNumber} ref={focusSaved && Number(row.__rowNumber) === savedRowNumber ? el => { if (el) el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); } : undefined}>
            {table === 'equipment' && <TableCell sx={{ position: 'sticky', left: 0, zIndex: 2, minWidth: 86, bgcolor: '#fff' }}><Button size="small" startIcon={<EditOutlined />} onClick={() => { setError(''); setEditing({ ...row }); }}>Edit</Button></TableCell>}
            {displayHeaders.map(header => <TableCell key={header} sx={{ minWidth: wideHeader(header) ? 420 : 140, maxWidth: 720, whiteSpace: 'normal', overflowWrap: 'anywhere', lineHeight: 1.45, ...(table === 'rates' && header === 'Include Default' ? { position: 'sticky', left: 0, zIndex: 2, minWidth: 80, bgcolor: '#fff' } : {}) }}>{table === 'rates' && header === 'Include Default' ? <Checkbox size="small" checked={defaultChecked(row)}
              disabled={togglingDefault || saving || needsRefresh || (Boolean(row.__catalogMissing) && !defaultChecked(row))}
              inputProps={{ 'aria-label': `Include ${row.Item} by default` }}
              onChange={event => toggleDefault(row, event.target.checked)} />
              : header === 'Item' && row.__catalogMissing ? <Box>{text(row.Item)}<Typography color="error" variant="caption" display="block">Resolve Equipment BD mapping</Typography></Box>
              : header === 'Rate' && row.__catalogKey && text(row.Rate) === '' ? 'Price not set'
              : header === 'Unit' && row.__catalogKey && !text(row.Unit) ? 'Set unit'
              : table === 'equipment' && /^image(s|url| url)?$/i.test(header)
                ? quotationImageDisplay({ imageUrl: row[header] }) ? <Box component="img" src={quotationImageDisplay({ imageUrl: row[header] })} alt="Equipment image" sx={{ width: 64, height: 48, objectFit: 'contain' }} /> : 'No image'
              : table === 'equipment' && wideHeader(header)
                ? <Box title={text(row[header])} sx={{ display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{text(row[header])}</Box>
              : text(row[header])}</TableCell>)}
            {table !== 'equipment' && <TableCell sx={{ minWidth: 100 }}><Button size="small" disabled={togglingDefault || saving || needsRefresh} startIcon={<EditOutlined />} onClick={() => { setError(''); setEditing({ ...row, ...(row.__catalogMissing ? { Rate: row.__savedRate ?? row.Rate } : {}) }); }}>Edit</Button></TableCell>}
          </TableRow>)}</TableBody>
        </Table></TableContainer>
        <TablePagination component="div" count={visibleRows.length} page={currentPage} onPageChange={(_, value) => {setFocusSaved(false);setPage(value);}} rowsPerPage={rowsPerPage} onRowsPerPageChange={e => { setFocusSaved(false);setRowsPerPage(Number(e.target.value)); setPage(0); }} rowsPerPageOptions={[10, 20, 50]} />
      </>}
    </Paper>

    <Dialog open={Boolean(editing)} onClose={() => !saving && !imageUploading && setEditing(null)} fullWidth maxWidth="md">
      <DialogTitle>{editing?.__rowNumber ? `Edit ${TABLES.find(item => item.key === table)?.label}` : `Add ${TABLES.find(item => item.key === table)?.label} row`}</DialogTitle>
      <DialogContent dividers sx={{ maxHeight: '70vh', overflowY: 'auto' }}>{error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}<Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 2, pt: 1 }}>
        {editableHeaders.map(renderEditor)}
      </Box></DialogContent>
      <DialogActions><Button onClick={() => setEditing(null)} disabled={saving || imageUploading}>Cancel</Button><Button variant="contained" onClick={save} disabled={saving || imageUploading}>{saving ? 'Saving…' : 'Save'}</Button></DialogActions>
    </Dialog>
  </Box>;
}
