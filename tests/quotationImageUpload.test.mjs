import test from 'node:test';
import assert from 'node:assert/strict';
import { uploadQuotationImage, validateQuotationImageUpload, MAX_QUOTATION_IMAGE_BYTES } from '../api/_lib/quotationImageUpload.js';
import { resolveQuotationImages } from '../api/_lib/quotationImages.js';
import { quotationImageDisplay } from '../src/utils/quotationImageDisplay.js';
import { templateImageFormula } from '../api/_lib/quotationPdfExport.js';
const id='1obzLMUEVUyb2n7t1yv_PU6K4Ak4_bE_X';
const png={ name:'goal.png', type:'image/png', base64:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aT1cAAAAASUVORK5CYII=' };
test('validated file saves to configured folder, returns canonical reference and signed private preview', async () => {
  const result = await uploadQuotationImage(png, { sub:'reviewer' }, { folder:'test-folder',
    upload:async (file, folder, prefix) => { assert.equal(folder,'test-folder'); assert.equal(file.type,'image/png'); assert.equal(prefix,'QUOTATION IMAGE'); return {id}; },
    sign:payload => { assert.deepEqual(payload,{type:'quotation-upload-preview',fileId:id,sub:'reviewer'}); return 'signed-preview'; }
  });
  assert.equal(result.imageUrl,'https://drive.google.com/file/d/'+id+'/view');
  assert.equal(quotationImageDisplay(result),'/api/quotations?action=previewUploadedImage&token=signed-preview');
  assert.equal(templateImageFormula(result.imageUrl,{proxyUrl:'https://example.com/signed-image'}),'=IMAGE("https://example.com/signed-image",1)');
});
test('rejects invalid MIME, SVG, renamed non-image and oversized attachments', () => {
  assert.throws(()=>validateQuotationImageUpload({...png,name:'drawing.svg'}),/PNG or JPEG/);
  assert.throws(()=>validateQuotationImageUpload({...png,type:'image/jpeg'}),/do not match/);
  assert.throws(()=>validateQuotationImageUpload({...png,base64:Buffer.from('<html>fake</html>').toString('base64')}),/not a valid/);
  assert.throws(()=>validateQuotationImageUpload({...png,base64:Buffer.alloc(MAX_QUOTATION_IMAGE_BYTES+1).toString('base64')}),/2 MB/);
});
test('explicit row image removal never silently reattaches the catalogue image during export', () => {
  const catalog={items:{'Football|||Posts':[{code:'GP',imageUrl:'https://example.com/goal.png'}]}};
  const row={category:'Football',subCategory:'Posts',itemCode:'GP',imageUrl:'',imageRemoved:true,qty:2,rate:5};
  const output=resolveQuotationImages({items:[row]},catalog);
  assert.equal(output.items[0].imageUrl,'');
  assert.equal(output.items[0].qty,2);
  assert.equal(output.items[0].rate,5);
});
