import React, { useState, useRef } from 'react';
import { Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from '@mui/material';
import CloudUploadOutlined from '@mui/icons-material/CloudUploadOutlined';
import QuotationCatalogPicker from './QuotationCatalogPicker';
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

export function QuotationImageUpload({ onUploaded, onBusy, disabled, label = 'Upload image' }) {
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
        body: JSON.stringify({ action: 'uploadImage', file: { name: file.name, type: file.type, base64 } }),
      });
      const result = await response.json();
      if (!response.ok || !result.ok || !result.imageUrl) throw new Error(result.error || 'Image upload failed.');
      onUploaded({ imageUrl: result.imageUrl, imagePreviewUrl: result.imagePreviewUrl, imageName: result.imageName, imageRemoved: false });
    } catch (err) { setError(err.message || 'Image upload failed.'); }
    finally { setBusy(false); onBusy?.(false); if (input.current) input.current.value = ''; }
  }
  return <Box sx={{ minWidth: 0 }}>
    <input ref={input} hidden type="file" accept="image/png,image/jpeg,.png,.jpg,.jpeg" aria-label="Choose a quotation image file" onChange={event => upload(event.target.files?.[0])} />
    <Button disabled={busy || disabled} startIcon={busy ? <CircularProgress size={16} /> : <CloudUploadOutlined />} variant="outlined"
      onClick={() => input.current?.click()}>{busy ? 'Uploading…' : label}</Button>
    <Typography variant="caption" display="block" color="text.secondary" sx={{ mt: .4 }}>PNG or JPEG, up to 2 MB.</Typography>
    {error && <Alert severity="error" sx={{ mt: 1 }}>{error}</Alert>}
  </Box>;
}

export default function QuotationImageDialog({ row, catalogOptions = [], title = 'Manage item image', onApply, onClose, children }) {
  const [busy, setBusy] = useState(false);
  const [chosen, setChosen] = useState(null);
  const image = quotationImageDisplay(row);
  return <Dialog open onClose={() => !busy && onClose()} fullWidth maxWidth="sm" disableEscapeKeyDown={busy}>
    <DialogTitle>{title}</DialogTitle>
    <DialogContent dividers sx={{ display: 'grid', gap: 2 }}>
      {image ? <Box component="img" src={image} alt="Current quotation item" sx={{ height: 150, width: '100%', objectFit: 'contain', bgcolor: '#f7f9fc', borderRadius: 1 }} /> : <Typography color="text.secondary" variant="body2">No image attached.</Typography>}
      {children}
      <QuotationImageUpload disabled={busy} onBusy={setBusy} onUploaded={patch => onApply(patch)} label="Choose image from device" />
      <Box sx={{ pt: 1.5, borderTop: '1px solid #e2e8f0' }}>
        <Typography variant="subtitle2" sx={{ mb: 1 }}>Or reuse an Equipment BD image</Typography>
        <QuotationCatalogPicker options={catalogOptions} row={chosen ? { category: chosen.category, subCategory: chosen.subCategory, itemCode: chosen.code } : null}
          disabled={busy} imageOnly label="Search image by equipment name or code" onSelect={setChosen} />
        {chosen?.item.imageUrl && <Box component="img" src={quotationImageDisplay({ imageUrl: chosen.item.imageUrl })} alt={chosen.label} sx={{ mt: 1, width: '100%', height: 100, objectFit: 'contain' }} />}
      </Box>
    </DialogContent>
    <DialogActions sx={{ flexWrap: 'wrap' }}>
      <Button onClick={onClose} disabled={busy}>Cancel</Button>
      <Button color="error" disabled={busy || !image} onClick={() => onApply({ imageUrl: '', imagePreviewUrl: '', imageName: '', imageRemoved: true })}>Remove image</Button>
      <Button variant="contained" disabled={busy || !chosen} onClick={() => onApply({ imageUrl: chosen.item.imageUrl, imagePreviewUrl: '', imageName: '', imageRemoved: false }, chosen)}>Use selected image</Button>
    </DialogActions>
  </Dialog>;
}
