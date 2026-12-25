import { sortQuotationOptions } from '../utils/quotationOptionSort';
import { quotationQuantityInput } from '../utils/quotationQuantity';
import React, { useState, useMemo } from 'react';
import {
  Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControl,
  IconButton, InputLabel, MenuItem, Select, TextField, Tooltip, Typography, Collapse,
} from '@mui/material';
import AddCircleOutline from '@mui/icons-material/AddCircleOutline';
import ContentCopy from '@mui/icons-material/ContentCopy';
import DeleteOutline from '@mui/icons-material/DeleteOutline';
import DownloadOutlined from '@mui/icons-material/DownloadOutlined';
import EditOutlined from '@mui/icons-material/EditOutlined';
import ImageSearchOutlined from '@mui/icons-material/ImageSearchOutlined';
import MoreHorizOutlined from '@mui/icons-material/MoreHorizOutlined';
import { autoQuotationImage } from '../utils/quotationImageMatch';
import QuotationRichTextEditor from './QuotationRichTextEditor';
import { updateQuotationDescriptionDraft } from '../utils/quotationDescriptionDraft';
import QuotationChargeField from './QuotationChargeField';
import {
  emptyQuotationSet, emptySetItem, itemQuantity, quotationSetTemplates,
  setQuoteTotals, setSubtotal, setsFromTemplate,
} from './quotationSets';
import { moveQuotationRowTo } from '../utils/quotationRowOrder';
import QuotationLinePosition from './QuotationLinePosition';
import QuotationImageDialog from './QuotationImageDialog';
import { quotationCatalogOptions } from '../utils/quotationCatalogPicker';
import { quotationImageDisplay } from '../utils/quotationImageDisplay';

const cellInputSx = {
  '& .MuiInputBase-root': { borderRadius: 1, bgcolor: '#fff', fontSize: '0.78rem' },
  '& .MuiInputBase-input': { py: 1, fontSize: '0.78rem' },
};

function money(value) {
  return (Number(value) || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
}

function stripHtml(value) {
  if (!value) return '';
  const node = document.createElement('div');
  node.innerHTML = value;
  return (node.innerText || node.textContent || '').trim();
}

export default function QuotationSetBuilder({ sets, onChange, gstPct, onGstChange, onDownloadExcel, catalog }) {
  const [templateId, setTemplateId] = useState('');
  const [editor, setEditor] = useState(null);
  const [imageSelector, setImageSelector] = useState(null);
  const [expandedItem, setExpandedItem] = useState(null);
  const totals = setQuoteTotals(sets, gstPct);
  const catalogOptions = useMemo(() => quotationCatalogOptions(catalog), [catalog]);

  const updateSet = (setIndex, changes) => {
    onChange(sets.map((set, index) => index === setIndex ? { ...set, ...changes } : set));
  };

  const updateItem = (setIndex, itemIndex, changes) => {
    updateSet(setIndex, {
      items: sets[setIndex].items.map((item, index) => index === itemIndex ? { ...item, ...changes } : item),
    });
  };

  const moveItem = (setIndex, itemIndex, position) => {
    updateSet(setIndex, { items: moveQuotationRowTo(sets[setIndex].items, itemIndex, position) });
  };

  const applyTemplate = () => {
    const next = setsFromTemplate(templateId).map(set => ({ ...set, items: set.items.map(item => autoQuotationImage(item, catalogOptions)) }));
    if (next.length) onChange([...sets, ...next]);
    setTemplateId('');
  };

  const removeSet = (setIndex) => onChange(sets.filter((_, index) => index !== setIndex));
  const duplicateSet = (setIndex) => {
    const clone = JSON.parse(JSON.stringify(sets[setIndex]));
    clone.id = `${clone.id || 'set'}-copy-${Date.now()}`;
    clone.title = `${clone.title} copy`;
    clone.items = clone.items.map((item, index) => ({ ...item, id: `${clone.id}-item-${index}` }));
    const next = [...sets];
    next.splice(setIndex + 1, 0, clone);
    onChange(next);
  };

  const applyImage = (patch, option) => {
    const selected = option?.item;
    updateItem(imageSelector.setIndex, imageSelector.itemIndex, {
      imageUrl: selected?.imageUrl || '',
      imageCategory: option?.category || '', imageSubCategory: option?.subCategory || '', imageItemCode: option?.code || '',
      ...patch, imageMappingEdited: true, imageAutoMatched: false,
    });
    setImageSelector(null);
  };

  return (
    <Box sx={{ border: '1px solid #dbe3ef', borderRadius: 2, overflow: 'hidden', bgcolor: '#fff' }}>
      <Box sx={{ px: 2, py: 1.5, display: 'flex', gap: 1.25, alignItems: 'center', flexWrap: 'wrap', bgcolor: '#f8fafc', borderBottom: '1px solid #dbe3ef' }}>
        <Box sx={{ mr: 'auto' }}>
          <Typography sx={{ fontSize: '0.78rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase' }}>Project BOQ Sets</Typography>
          <Typography sx={{ fontSize: '0.72rem', color: '#64748b', mt: 0.25 }}>Use a workbook set, then adjust every quantity, factor, description and rate.</Typography>
        </Box>
        <FormControl size="small" sx={{ minWidth: { xs: '100%', sm: 245 }, bgcolor: '#fff' }}>
          <InputLabel>Standard set</InputLabel>
          <Select value={templateId} label="Standard set" onChange={(event) => setTemplateId(event.target.value)}>
            {sortQuotationOptions(quotationSetTemplates, template => template.name).map((template) => <MenuItem key={template.id} value={template.id}>{template.name}</MenuItem>)}
          </Select>
        </FormControl>
        <Button variant="outlined" disabled={!templateId} onClick={applyTemplate}>Add Standard Set</Button>
        <Button startIcon={<AddCircleOutline />} onClick={() => onChange([...sets, emptyQuotationSet()])}>Add Blank Set</Button>
        <Button startIcon={<DownloadOutlined />} disabled={!sets.length} onClick={onDownloadExcel}>Download Excel</Button>
      </Box>

      {!sets.length && <Box sx={{ p: 3, textAlign: 'center', color: '#64748b' }}>Add a standard or blank set to begin.</Box>}

      <Box sx={{ minWidth: 0 }}>
      {sets.map((set, setIndex) => (
        <Box key={set.id || setIndex} sx={{ borderBottom: '1px solid #cbd5e1', '&:last-of-type': { borderBottom: 0 } }}>
          <Box sx={{ px: 2, py: 1.25, display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'minmax(260px, 1fr) 170px auto auto' }, gap: 1, alignItems: 'center', bgcolor: '#eef4fb' }}>
            <TextField size="small" label="Set name" value={set.title} onChange={(event) => updateSet(setIndex, { title: event.target.value })} sx={cellInputSx} />
            <TextField size="small" type="number" label="Set base quantity" value={set.baseQuantity} inputProps={{ min: 0, step: 'any' }} onChange={(event) => updateSet(setIndex, { baseQuantity: event.target.value })} sx={cellInputSx} />
            <Typography sx={{ fontSize: '0.8rem', fontWeight: 800, textAlign: { md: 'right' }, whiteSpace: 'nowrap' }}>Subtotal ₹{money(setSubtotal(set))}</Typography>
            <Box sx={{ display: 'flex' }}>
              <Tooltip title="Duplicate set"><IconButton size="small" onClick={() => duplicateSet(setIndex)}><ContentCopy fontSize="small" /></IconButton></Tooltip>
              <Tooltip title="Remove set"><IconButton size="small" onClick={() => removeSet(setIndex)}><DeleteOutline fontSize="small" /></IconButton></Tooltip>
            </Box>
          </Box>
          <Box sx={{ mx: 1.5, my: 1.25, border: '1px solid #dbe3ef', borderRadius: 2, overflow: 'hidden' }}>
            {(set.items || []).map((item, itemIndex) => {
              const quantity = itemQuantity(set, item);
              const photo = quotationImageDisplay(item);
              const key = item.id || `${setIndex}:${itemIndex}`;
              const expanded = expandedItem === key;
              return <Box component="section" aria-label={`Quotation line ${itemIndex + 1}`} key={key} sx={{ borderBottom: itemIndex === set.items.length - 1 ? 0 : '1px solid #dbe3ef', p: 1.25, minWidth: 0 }}>
                <Box className="quotation-simple-line">
                  <Box sx={{ gridArea: 'item', minWidth: 0, display: 'flex', gap: .75, alignItems: 'center' }}>
                    <Typography variant="caption" fontWeight={700} color="text.secondary">{itemIndex + 1}.</Typography>
                    <TextField fullWidth size="small" label="Item" value={item.item}
                      onChange={event => updateItem(setIndex, itemIndex, { item: event.target.value, ...(item.imageAutoMatched ? { imageUrl: '', imagePreviewUrl: '', imageAutoMatched: false } : {}) })}
                      onBlur={event => { const next = autoQuotationImage({ ...item, item: event.target.value }, catalogOptions); if (next.imageUrl && next.imageUrl !== item.imageUrl) updateItem(setIndex, itemIndex, next); }} sx={cellInputSx} />
                  </Box>
                  <Box sx={{ gridArea: 'unit', minWidth: 0 }}><TextField fullWidth size="small" label="Unit" value={item.unit} onChange={event => updateItem(setIndex, itemIndex, { unit: event.target.value })} sx={cellInputSx} /></Box>
                  <Box sx={{ gridArea: 'quantity', minWidth: 0 }}><TextField fullWidth size="small" label="Quantity" type="number" value={quotationQuantityInput(item.qtyMode === 'factor' ? quantity : item.qty)} disabled={item.qtyMode === 'factor'} inputProps={{ min: 0, step: 'any' }} onChange={event => updateItem(setIndex, itemIndex, { qty: event.target.value })} sx={cellInputSx} /></Box>
                  <Box sx={{ gridArea: 'rate', minWidth: 0 }}><TextField fullWidth size="small" label="Unit price (₹)" type="number" value={item.rate} inputProps={{ min: 0, step: 'any' }} onChange={event => updateItem(setIndex, itemIndex, { rate: event.target.value })} sx={cellInputSx} /></Box>
                  <Box sx={{ gridArea: 'amount', minWidth: 0 }}><Typography variant="caption" color="text.secondary">Amount</Typography><Typography sx={{ fontSize: '.85rem', fontWeight: 800, overflowWrap: 'anywhere' }}>₹{money(quantity * (Number(item.rate) || 0))}</Typography></Box>
                  <Tooltip title={photo ? 'Change image' : 'Add image'}><Button aria-label={photo ? 'Change image' : 'Add image'} onClick={() => setImageSelector({ setIndex, itemIndex })} sx={{ gridArea: 'photo', minWidth: 0, height: 44, px: .5, border: '1px solid #dbe3ef', display: 'flex', flexDirection: 'column', lineHeight: 1, fontSize: '.65rem' }}>
                    {photo ? <Box component="img" src={photo} alt="Item image" sx={{ width: 47, height: 36, objectFit: 'contain' }} /> : <><ImageSearchOutlined fontSize="small" />Photo</>}
                  </Button></Tooltip>
                  <Tooltip title="Line details"><IconButton aria-label={`More options for item ${itemIndex + 1}`} aria-expanded={expanded} onClick={() => setExpandedItem(expanded ? null : key)} sx={{ gridArea: 'more', alignSelf: 'center' }}><MoreHorizOutlined /></IconButton></Tooltip>
                </Box>
                <Collapse in={expanded} unmountOnExit>
                  <Box sx={{ mt: 1, p: 1.25, bgcolor: '#f8fafc', borderRadius: 1.5, display: 'grid', gap: 1 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                      <Typography variant="body2" sx={{ flex: '1 1 160px', overflowWrap: 'anywhere' }}>{item.description || 'No description'}</Typography>
                      <Button size="small" startIcon={<EditOutlined />} onClick={() => setEditor({ setIndex, itemIndex, value: item.descHtml || item.description })}>Edit description</Button>
                    </Box>
                    <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 130px), 1fr))', gap: 1 }}>
                      <QuotationLinePosition index={itemIndex} count={set.items.length} onMove={(from, to) => { setExpandedItem(null); moveItem(setIndex, from, to); }} />
                      <TextField select size="small" label="Quantity mode" value={item.qtyMode || 'manual'} onChange={event => updateItem(setIndex, itemIndex, { qtyMode: event.target.value })} sx={cellInputSx}><MenuItem value="factor">Base × factor</MenuItem><MenuItem value="manual">Manual</MenuItem></TextField>
                      {item.qtyMode === 'factor' && <TextField size="small" label="Factor" type="number" value={item.factor} inputProps={{ step: 'any' }} onChange={event => updateItem(setIndex, itemIndex, { factor: event.target.value })} sx={cellInputSx} />}
                      <QuotationChargeField label={`Freight for item ${itemIndex + 1}`} value={item.freight} onChange={value => updateItem(setIndex, itemIndex, { freight: value })} sx={cellInputSx} />
                      <QuotationChargeField label={`Installation for item ${itemIndex + 1}`} value={item.installation} onChange={value => updateItem(setIndex, itemIndex, { installation: value })} sx={cellInputSx} />
                    </Box>
                    <Button size="small" color="error" startIcon={<DeleteOutline />} sx={{ justifySelf: 'end' }} onClick={() => { setExpandedItem(null); updateSet(setIndex, { items: set.items.filter((_, index) => index !== itemIndex) }); }}>Remove line</Button>
                  </Box>
                </Collapse>
              </Box>;
            })}
          </Box>
          <Box sx={{ px: 2, py: 1, display: 'flex', justifyContent: 'space-between', bgcolor: '#fbfdff' }}>
            <Button size="small" startIcon={<AddCircleOutline />} onClick={() => updateSet(setIndex, { items: [...set.items, emptySetItem()] })}>Add Line</Button>
            <Typography sx={{ fontSize: '0.76rem', color: '#64748b' }}>{set.items.length} items</Typography>
          </Box>
        </Box>
      ))}
      </Box>

      <Box sx={{ px: 2, py: 1.5, display: 'flex', justifyContent: 'flex-end', gap: 2, alignItems: 'center', bgcolor: '#f8fafc', borderTop: '1px solid #dbe3ef' }}>
        <Typography sx={{ fontSize: '0.82rem' }}>Subtotal <strong>₹{money(totals.subtotal)}</strong></Typography>
        <TextField size="small" type="number" label="GST %" value={gstPct} inputProps={{ min: 0, step: 'any' }} onChange={(event) => onGstChange(event.target.value)} sx={{ width: 105, ...cellInputSx }} />
        <Typography sx={{ px: 1.5, py: 0.8, bgcolor: '#0f172a', color: '#fff', borderRadius: 1, fontSize: '0.82rem', fontWeight: 800 }}>Grand Total ₹{money(totals.grand)}</Typography>
      </Box>

      <Dialog open={Boolean(editor)} onClose={(event, reason) => { if (reason !== 'backdropClick') setEditor(null); }} maxWidth="md" fullWidth disableEscapeKeyDown>
        <DialogTitle>Format Description</DialogTitle>
        <DialogContent dividers>{editor && <QuotationRichTextEditor value={editor.value || ''} onChange={(value) => setEditor((current) => updateQuotationDescriptionDraft(current, value))} />}</DialogContent>
        <DialogActions>
          <Button onClick={() => setEditor(null)}>Cancel</Button>
          <Button type="button" variant="contained" onClick={() => {
            const edit = editor;
            setEditor(null);
            if (edit) updateItem(edit.setIndex, edit.itemIndex, { descHtml: edit.value, description: stripHtml(edit.value) });
          }}>Apply</Button>
        </DialogActions>
      </Dialog>
      {imageSelector && <QuotationImageDialog title="Choose Standard Set Item Image" row={sets[imageSelector.setIndex]?.items[imageSelector.itemIndex]}
        catalogOptions={catalogOptions} onApply={applyImage} onClose={() => setImageSelector(null)}>
        <Typography variant="caption" color="text.secondary">This changes only the image reference. The set item, description, quantity calculation, unit and rate remain unchanged.</Typography>
      </QuotationImageDialog>}
    </Box>
  );
}
