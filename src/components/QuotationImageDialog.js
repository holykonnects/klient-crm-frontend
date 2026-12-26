import React, { useState, useRef, useMemo } from 'react';
import { Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Typography, TextField, MenuItem, ButtonBase, IconButton, Tooltip } from '@mui/material';
import CloudUploadOutlined from '@mui/icons-material/CloudUploadOutlined';
import CloseOutlined from '@mui/icons-material/CloseOutlined';
import ImageNotSupportedOutlined from '@mui/icons-material/ImageNotSupportedOutlined';
import { quotationImageCategoryHint, distinctQuotationPhotos } from '../utils/quotationImageMatch';
import { filterQuotationCatalogOptions } from '../utils/quotationCatalogPicker';
import { sortQuotationOptions } from '../utils/quotationOptionSort';
import { quotationImageDisplay } from '../utils/quotationImageDisplay';

const MAX_IMAGE = 2 * 1024 * 1024;
function readFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(new Error('Unable to read the selected image.'));
    reader.readAsDataURL(file);
  });
}

export function QuotationImageUpload({ onUploaded, onBusy, disabled, label = 'Upload image', drawing = false }) {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function upload(file) {
    if (!file || busy || disabled) return;
    setError('');
    if (!/\.(png|jpe?g)$/i.test(file.name) || file.size > MAX_IMAGE || file.size === 0) {
      setError('Choose a PNG or JPEG image up to 2 MB.'); return;
    }
    setBusy(true); onBusy?.(true);
    try {
      const base64 = await readFile(file);
      const response = await fetch('/api/quotations', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: drawing ? 'uploadQuotationDrawing' : 'uploadImage', file: { name: file.name, type: file.type, base64 } }),
      });
      const result = await response.json();
      if (!response.ok || !result.ok || !result.imageUrl || (drawing&&!result.drawingToken)) throw new Error(result.error || 'Image upload failed.');
      onUploaded({ imageUrl: result.imageUrl, imagePreviewUrl: result.imagePreviewUrl, imageName: result.imageName, imageRemoved: false, ...(drawing ? {drawingToken:result.drawingToken} : {}) });
    } catch (err) { setError(err.message || 'Image upload failed.'); }
    finally { setBusy(false); onBusy?.(false); if (input.current) input.current.value = ''; }
  }
  return <Box sx={{ minWidth: 0 }}>
    <input ref={input} hidden type="file" accept="image/png,image/jpeg,.png,.jpg,.jpeg" aria-label={drawing?"Choose a standard quotation drawing file":"Choose a quotation image file"} onChange={event => upload(event.target.files?.[0])} />
    <Button disabled={busy || disabled} startIcon={busy ? <CircularProgress size={16} /> : <CloudUploadOutlined />} variant="outlined"
      onClick={() => input.current?.click()}>{busy ? 'Uploading…' : label}</Button>
    <Typography variant="caption" display="block" color="text.secondary" sx={{ mt: .4 }}>PNG or JPEG, up to 2 MB.</Typography>
    {error && <Alert severity="error" sx={{ mt: 1 }}>{error}</Alert>}
  </Box>;
}

function GalleryPhoto({ option }) {
  const [failed, setFailed] = useState(false);
  const src = quotationImageDisplay(option.item);
  return <Box sx={{ height: { xs: 92, sm: 112 }, display: 'grid', placeItems: 'center', bgcolor: '#f7f9fc', width: '100%', borderRadius: 1 }}>
    {src && !failed ? <Box component="img" loading="lazy" src={src} alt={option.subCategory + ' ' + option.code}
      onError={() => setFailed(true)} sx={{ width: '100%', height: '100%', objectFit: 'contain', minHeight: 0 }} />
      : <Box sx={{ textAlign: 'center', color: '#64748b' }}><ImageNotSupportedOutlined fontSize="small" /><Typography variant="caption" display="block">Preview unavailable</Typography></Box>}
  </Box>;
}

const PAGE_SIZE = 12;
export default function QuotationImageDialog({ row, catalogOptions = [], title = 'Manage item image', onApply, onClose }) {
  const [busy, setBusy] = useState(false);
  const available = useMemo(() => catalogOptions.filter(option => Boolean(quotationImageDisplay(option.item))), [catalogOptions]);
  const [sport, setSport] = useState(() => quotationImageCategoryHint(row, available, row?.source === 'rate-library'));
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const image = quotationImageDisplay(row);
  const sports = sortQuotationOptions([...new Set(available.map(option => option.category))]);
  const ordered = useMemo(() => {
    const filtered = distinctQuotationPhotos(filterQuotationCatalogOptions(available.filter(option => !sport || option.category === sport), search, Number.MAX_SAFE_INTEGER));
    // Closest explicit subcategory first; then the catalogue's existing A–Z order.
    const preferred = row?.imageSubCategory || row?.subCategory;
    return preferred && !search ? [...filtered].sort((a, b) => Number(b.subCategory === preferred) - Number(a.subCategory === preferred)) : filtered;
  }, [available, search, sport, row?.imageSubCategory, row?.subCategory]);
  const current = Math.min(page, Math.max(0, Math.ceil(ordered.length / PAGE_SIZE) - 1));
  const visible = ordered.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);
  const selectPhoto = option => onApply({ imageUrl: option.item.imageUrl, imagePreviewUrl: option.item.imagePreviewUrl || '', imageName: '', imageRemoved: false }, option);
  return <Dialog open onClose={() => !busy && onClose()} fullWidth maxWidth="md" disableEscapeKeyDown={busy}>
    <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', gap: 1, alignItems: 'center' }}>
      {title}<IconButton aria-label="Close image gallery" onClick={onClose} disabled={busy}><CloseOutlined /></IconButton>
    </DialogTitle>
    <DialogContent dividers sx={{ display: 'grid', gap: 1.5 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          {image && <Box component="img" src={image} alt="Current quotation item" sx={{ height: 58, width: 70, objectFit: 'contain', bgcolor: '#f7f9fc', borderRadius: 1 }} />}
          <Typography variant="subtitle2">{image ? 'Current photo' : 'Choose a photo'}</Typography>
          {image && <Button size="small" color="error" disabled={busy} onClick={() => onApply({ imageUrl: '', imagePreviewUrl: '', imageName: '', imageRemoved: true })}>Remove image</Button>}
        </Box>
        <QuotationImageUpload disabled={busy} onBusy={setBusy} onUploaded={patch => onApply(patch)} label="Upload Photo" />
      </Box>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'minmax(0, 1fr) 190px' }, gap: 1 }}>
        <TextField fullWidth size="small" label="Find a photo" placeholder="Search name, sport or code" value={search} onChange={event => { setSearch(event.target.value); setPage(0); }} />
        <TextField select size="small" label="Sport" value={sport} onChange={event => { setSport(event.target.value); setPage(0); }}>
          <MenuItem value="">All sports</MenuItem>{sports.map(s => <MenuItem key={s} value={s}>{s}</MenuItem>)}
        </TextField>
      </Box>
      <Typography variant="caption" color="text.secondary">{ordered.length ? 'Tap a photo to use it in this row.' : 'No photos found. Try All sports or upload a photo.'}</Typography>
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 126px), 1fr))', gap: 1 }}>
        {visible.map(option => <Tooltip key={option.id} title={option.category + ' / ' + option.subCategory + ' / ' + option.codes.join(', ')} placement="top">
          <ButtonBase aria-label={`Use photo: ${option.category} / ${option.subCategory} / ${option.code}`} disabled={busy} onClick={() => selectPhoto(option)}
            sx={{ display: 'grid', alignContent: 'start', justifyItems: 'stretch', textAlign: 'left', border: '1px solid #dbe3ef', borderRadius: 1.5, p: .75, minWidth: 0, '&:hover, &:focus-visible': { borderColor: '#2563eb', bgcolor: '#eff6ff' } }}>
            <GalleryPhoto option={option} />
            <Typography variant="caption" fontWeight={700} sx={{ mt: .5, overflowWrap: 'anywhere', lineHeight: 1.2 }}>{option.subCategory}</Typography>
            <Typography variant="caption" color="text.secondary" sx={{ overflowWrap: 'anywhere', lineHeight: 1.2 }}>{option.codes?.length > 1 ? `${option.codes.length} variants` : option.code}</Typography>
          </ButtonBase>
        </Tooltip>)}
      </Box>
      {ordered.length > PAGE_SIZE && <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Button size="small" disabled={current === 0} onClick={() => setPage(current - 1)}>Previous</Button>
        <Typography variant="caption">{current * PAGE_SIZE + 1}–{Math.min(ordered.length, (current + 1) * PAGE_SIZE)} of {ordered.length}</Typography>
        <Button size="small" disabled={(current + 1) * PAGE_SIZE >= ordered.length} onClick={() => setPage(current + 1)}>Next</Button>
      </Box>}
    </DialogContent>
    <DialogActions><Button onClick={onClose} disabled={busy}>Close</Button></DialogActions>
  </Dialog>;
}
