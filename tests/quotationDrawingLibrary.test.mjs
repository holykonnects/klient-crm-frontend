import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createSignedToken, verifySignedToken } from '../api/_lib/sessionAuth.js';
import { uploadStandardQuotationDrawing, listQuotationDrawings, verifiedQuotationDrawing } from '../api/_lib/quotationDrawingLibrary.js';
import { populateNewTemplate, startQuotationPdfExport, prepareQuotationPdfExport, finishQuotationPdfExport, waitForQuotationImages } from '../api/_lib/quotationPdfExport.js';
import { quotationDrawingLayout, adjustedQuotationPrintColumns } from '../src/utils/quotationPrintPreviewModel.js';
const id='sampleDrawingFileId000000000001',folder='sampleQuotationFolder0000000001';
const session={sub:'reviewer'},secret='drawing-regression-only';
const sign=payload=>createSignedToken(payload,{secret}),verify=token=>verifySignedToken(token,{secret});
const data=fs.readFileSync('public/assets/rido-sports-logo.png');
const png={name:'standard-layout.png',type:'image/png',base64:data.toString('base64')};
const columns=[40,100,140,360,40,45,80,80];
async function selected() {
 return uploadStandardQuotationDrawing(png,session,{folder,sign,upload:async(file,f,prefix)=>{
  assert.equal(f,folder);assert.equal(prefix,'QUOTATION DRAWING');assert.equal(file.name,png.name);return {id};
 }});
}
test('standard drawing gets a stable signed reference and is reusable from only the drawing library',async()=>{
 const drawing=await selected();
 assert.equal(verifiedQuotationDrawing(drawing,verify).fileId,id);
 assert.throws(()=>verifiedQuotationDrawing({...drawing,imageUrl:'https://drive.google.com/file/d/otherFileId1234567890123456789/view'},verify),/Select the drawing again/);
 assert.throws(()=>verifiedQuotationDrawing({...drawing,drawingToken:'forged'},verify),/Select the drawing again/);
 let calls=0;
 const drawings=await listQuotationDrawings(session,{folder,subjects:[''],sign,list:async opts=>{
  assert.match(opts.q,/QUOTATION DRAWING/);assert.match(opts.q,new RegExp(folder));calls++;
  if(calls===1)return {nextPageToken:'p2',files:[{id,name:'QUOTATION DRAWING - standard-layout.png',mimeType:'image/png'},{id:'unrelatedFile12345678901234567890',name:'QUOTATION IMAGE - other.png',mimeType:'image/png'}]};
  assert.equal(opts.pageToken,'p2');return {files:[{id:'sampleDrawingFileId000000000002',name:'QUOTATION DRAWING - layout2.jpg',mimeType:'image/jpeg'}]};
 }});
 assert.equal(drawings.length,2);assert.equal(calls,2);assert.equal(drawings[0].imageUrl,drawing.imageUrl);
});
test('drawing is fitted proportionately, before the original header, with no change to existing quote when absent',async()=>{
 const before=process.env.CRM_SESSION_SECRET;process.env.CRM_SESSION_SECRET=secret;
 try {
 const drawing=await selected(),calls=[];
 const read=async(url,opts)=>{if(opts?.body)calls.push(JSON.parse(opts.body));if(url.includes('includeGridData'))return {sheets:[{properties:{sheetId:1,title:'New Template'},data:[{columnMetadata:columns.map(pixelSize=>({pixelSize}))}]}]};if(url.includes('/values/'))return {values:[]};return {};};
 const base={meta:{layout:'portrait',quotationTitle:'Example'},items:[{itemCode:'POST',qty:4,rate:1200,description:'Sample item'}],pricing:{}};
 const baseline=await populateNewTemplate('mock',{},base,[],read);
 assert.equal(baseline.drawingRows,0);assert.equal(baseline.extraRows,0);
 const normalCalls=structuredClone(calls);calls.length=0;
 const payload={...base,meta:{...base.meta,drawing}},size={width:1600,height:800};
 const result=await populateNewTemplate('mock',{},payload,[],read,size);
 assert.equal(result.drawingRows,1);assert.equal(result.extraRows,1);
 assert.deepEqual(calls.slice(0,-1),normalCalls);
 const ops=calls.at(-1).requests;
 assert.deepEqual(ops[0].insertDimension.range,{sheetId:1,dimension:'ROWS',startIndex:16,endIndex:17});
 assert.deepEqual(ops[1].mergeCells.range,{sheetId:1,startRowIndex:16,endRowIndex:17,startColumnIndex:4,endColumnIndex:12});
 const fit=quotationDrawingLayout(size,adjustedQuotationPrintColumns(columns),'portrait');
 assert.equal(ops[2].updateDimensionProperties.properties.pixelSize,fit.rowHeight);assert.ok(Math.abs(fit.width/fit.height-2)<.015);
 assert.match(ops[3].updateCells.rows[0].values[0].userEnteredValue.formulaValue,new RegExp(',4,'+fit.height+','+fit.width+'\\)$'));
 assert.deepEqual(calls.flatMap(x=>x.requests||[]).filter(op=>op.updateDimensionProperties?.range.dimension==='COLUMNS').map(op=>[op.updateDimensionProperties.range.startIndex,op.updateDimensionProperties.properties.pixelSize]),[[5,102],[7,362]]);
 }finally{if(before===undefined)delete process.env.CRM_SESSION_SECRET;else process.env.CRM_SESSION_SECRET=before;}
});
test('actual export stage waits for drawing and shifted photo rows, blocks a broken drawing',async()=>{
 const before=process.env.CRM_SESSION_SECRET;process.env.CRM_SESSION_SECRET=secret;
 try{
 const drawing=await selected(),payload={meta:{layout:'portrait',drawing},items:[{imageUrl:'https://example.test/photo.png',itemCode:'A',qty:3,rate:90}]},calls=[];
 const started=await startQuotationPdfExport(payload,'review',{validate:async()=>[{width:1,height:1}],downloadDrawing:async()=>({body:data,contentType:'image/png'}),copy:async()=>({copy:{id:'sampleCopy'},auth:{}})});
 const prepared=await prepareQuotationPdfExport(payload,started.exportToken,'review',{populate:async(id,auth,pl,dims,read,size)=>{assert.ok(size.width>0);return {sheetId:1,imageRowIndices:[0],extraRows:1,drawingRows:1};}});
 const output=await finishQuotationPdfExport(payload,prepared.exportToken,'review',{wait:async(id,auth,pl,options)=>{assert.equal(options.drawingRows,1);await waitForQuotationImages(id,auth,pl,{...options,sleep:async()=>{},read:async url=>{calls.push(decodeURIComponent(url));return {sheets:[{data:[{rowData:[{values:[{userEnteredValue:{formulaValue:'=IMAGE("sample")'}}]}]}]}]};}});},render:async(id,sheet,auth,layout,extraRows)=>{assert.equal(extraRows,1);return Buffer.from('%PDF');},upload:async()=>({id:'pdf',webViewLink:'https://example.test/pdf'})});
 assert.equal(output.ok,true);assert.ok(calls.some(url=>url.includes('G19:G19')));assert.ok(calls.some(url=>url.includes('E17')));
 await assert.rejects(waitForQuotationImages('mock',{},payload,{attempts:2,drawingRows:1,sleep:async()=>{},read:async()=>({sheets:[{data:[{rowData:[{values:[{formattedValue:'#REF!'}]}]}]}]})}),/drawing could not load/);
 }finally{if(before===undefined)delete process.env.CRM_SESSION_SECRET;else process.env.CRM_SESSION_SECRET=before;}
});
