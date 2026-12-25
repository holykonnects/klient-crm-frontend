export function quotationImageDisplay(row = {}) {
  const preview = String(row.imagePreviewUrl || '');
  if (row.imageRemoved) return '';
  if (preview.startsWith('/api/quotations?action=previewUploadedImage&token=')) return preview;
  const value = String(row.imageUrl || '').trim();
  if (!value) return '';
  const formula = value.match(/^=IMAGE\(\s*"([^"]+)"/i);
  const source = formula ? formula[1] : value;
  let id = /^[-\w]{25,}$/.test(source) ? source : '';
  try {
    const url = new URL(source);
    if (['drive.google.com', 'docs.google.com', 'drive.usercontent.google.com'].includes(url.hostname)) id = url.pathname.match(/\/d\/([-\w]+)/)?.[1] || url.searchParams.get('id') || '';
    if (!/^https?:$/.test(url.protocol)) return '';
  } catch { if (!id) return ''; }
  return id ? 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(id) + '&sz=w640' : source;
}
