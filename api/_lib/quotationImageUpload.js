import { DRIVE_FOLDERS } from './crmConfig.js';
import { uploadDriveFileDetails } from './googleSheets.js';
import { normalizeQuotationImage, quotationImageReference } from './quotationImages.js';
import { createSignedToken } from './sessionAuth.js';

export const MAX_QUOTATION_IMAGE_BYTES = 2 * 1024 * 1024;
const bad = message => Object.assign(new Error(message), { status: 400 });
export function validateQuotationImageUpload(file = {}) {
  const name = String(file.name || '').trim().replace(/[^\w. -]/g, '_').slice(0, 120);
  const ext = name.split('.').pop().toLowerCase();
  if (!['png', 'jpg', 'jpeg'].includes(ext)) throw bad('Choose a PNG or JPEG image.');
  const base64 = String(file.base64 || '');
  if (!base64 || base64.length > Math.ceil(MAX_QUOTATION_IMAGE_BYTES / 3) * 4 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(base64) || base64.length % 4 !== 0) throw bad('Choose a valid image of 2 MB or less.');
  const body = Buffer.from(base64, 'base64');
  if (!body.length || body.length > MAX_QUOTATION_IMAGE_BYTES) throw bad('Image exceeds the 2 MB limit.');
  let image;
  try { image = normalizeQuotationImage({ body }); } catch { throw bad('The file is not a valid PNG or JPEG image.'); }
  const type = ext === 'png' ? 'image/png' : 'image/jpeg';
  if (image.contentType !== type || (file.type && file.type !== type)) throw bad('Image contents and extension do not match.');
  return { name, type, base64 };
}

export async function uploadQuotationImage(file, session, { upload = uploadDriveFileDetails, sign = createSignedToken, folder = DRIVE_FOLDERS.quotationImages } = {}) {
  const validated = validateQuotationImageUpload(file);
  const saved = await upload(validated, folder, 'QUOTATION IMAGE');
  if (!/^[-\w]{25,}$/.test(String(saved.id || ''))) throw new Error('Drive did not return a valid image reference.');
  const token = sign({ type: 'quotation-upload-preview', fileId: saved.id, sub: session.sub });
  return {
    imageUrl: `https://drive.google.com/file/d/${saved.id}/view`,
    imagePreviewUrl: '/api/quotations?action=previewUploadedImage&token=' + encodeURIComponent(token),
    imageName: validated.name,
  };
}

export function attachQuotationCatalogPreviews(catalog, session, sign = createSignedToken) {
  if (!session?.sub) return catalog;
  const tokens = new Map();
  const entries = Object.fromEntries(Object.entries(catalog?.items || {}).map(([key, items]) => [key, items.map(item => {
    const ref = quotationImageReference(item.imageUrl);
    if (!ref?.fileId) return item;
    if (!tokens.has(ref.fileId)) tokens.set(ref.fileId, sign({ type: 'quotation-upload-preview', fileId: ref.fileId, sub: session.sub }));
    return { ...item, imagePreviewUrl: '/api/quotations?action=previewUploadedImage&token=' + encodeURIComponent(tokens.get(ref.fileId)) };
  })]));
  return { ...catalog, items: entries };
}
