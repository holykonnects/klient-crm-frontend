import { DRIVE_FOLDERS } from './crmConfig.js';
import { driveListFiles, getDriveAuthSubjects, uploadDriveFileDetails } from './googleSheets.js';
import { validateQuotationImageUpload } from './quotationImageUpload.js';
import { quotationImageReference } from './quotationImages.js';
import { createSignedToken, verifySignedToken } from './sessionAuth.js';

export const QUOTATION_DRAWING_PREFIX = 'QUOTATION DRAWING';
const scope = 'https://www.googleapis.com/auth/drive';
const validId = value => /^[-\w]{25,}$/.test(String(value || ''));
const validName = value => String(value || '').startsWith(QUOTATION_DRAWING_PREFIX + ' - ');
const error = message => Object.assign(new Error(message), { status:400 });

function drawingRecord(id, name, session, sign) {
  if (!validId(id) || !name || !session?.sub) throw error('Invalid quotation drawing reference.');
  return {
    imageUrl:`https://drive.google.com/file/d/${id}/view`, imageName:name,
    imagePreviewUrl:'/api/quotations?action=previewUploadedImage&token='+encodeURIComponent(sign({type:'quotation-upload-preview',fileId:id,sub:session.sub})),
    drawingToken:sign({type:'quotation-standard-drawing',fileId:id,name}),
  };
}

export function verifiedQuotationDrawing(drawing, verify = verifySignedToken) {
  if (!drawing) return null;
  const ref = quotationImageReference(drawing.imageUrl);
  try {
    const claim=verify(drawing.drawingToken);
    if (!ref?.fileId || claim.type!=='quotation-standard-drawing'||claim.fileId!==ref.fileId||claim.name!==drawing.imageName||!validId(claim.fileId)) throw new Error();
    return { fileId:claim.fileId, imageUrl:ref.url, imageName:claim.name };
  } catch { throw error('Select the drawing again from the quotation drawing library.'); }
}

export async function uploadStandardQuotationDrawing(file, session, { upload=uploadDriveFileDetails, sign=createSignedToken, folder=DRIVE_FOLDERS.quotationImages }={}) {
  const validated=validateQuotationImageUpload(file);
  const saved=await upload(validated,folder,QUOTATION_DRAWING_PREFIX);
  return drawingRecord(saved.id,validated.name,session,sign);
}

export async function listQuotationDrawings(session,{ list=driveListFiles, sign=createSignedToken, folder=DRIVE_FOLDERS.quotationImages, subjects=getDriveAuthSubjects() }={}) {
  if(!validId(folder)) throw error('Quotation drawing storage is not configured.');
  const q=`'${folder}' in parents and trashed = false and name contains '${QUOTATION_DRAWING_PREFIX} - ' and (mimeType = 'image/png' or mimeType = 'image/jpeg')`;
  let last;
  for(const subject of subjects) {
    try {
      const drawings=[]; let pageToken; const seenPages=new Set();
      do {
        if(pageToken){if(seenPages.has(pageToken))throw new Error('Drawing list returned a repeated page.');seenPages.add(pageToken);}
        const page=await list({q,pageSize:100,orderBy:'name',fields:'nextPageToken,files(id,name,mimeType)',pageToken},{scopes:[scope],subject});
        for(const file of page.files||[]) if(validId(file.id)&&validName(file.name)&&['image/png','image/jpeg'].includes(file.mimeType)) {
          drawings.push(drawingRecord(file.id,file.name.slice((QUOTATION_DRAWING_PREFIX+' - ').length),session,sign));
        }
        pageToken=page.nextPageToken;
      } while(pageToken && seenPages.size<100);
      if(pageToken)throw new Error('Drawing library is too large to load safely.');
      return drawings;
    } catch(e) {last=e;}
  }
  throw new Error('Standard drawing library could not be loaded: '+(last?.message||'Drive unavailable'));
}
