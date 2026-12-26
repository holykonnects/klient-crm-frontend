import test from 'node:test';
import assert from 'node:assert/strict';
import { printPreviewModel, adjustedQuotationPrintColumns, printColumnPercentages, printImageUrl, printTitle, quotePaperWidth } from '../src/utils/quotationPrintPreviewModel.js';
import { templateItems, templateCommercials } from '../api/_lib/quotationPdfExport.js';
import { getQuotationPrintTemplate } from '../api/_lib/quotationPrintTemplate.js';
import quotationHandler from '../api/_handlers/quotations.js';

test('live print grid combines only the original image and description widths',()=>{
 const widths=[40,100,140,360,40,45,80,80], p=printColumnPercentages(widths);
 assert.equal(p.length,7);
 assert.deepEqual(adjustedQuotationPrintColumns(widths),[40,102,140,362,40,45,80,80]);
 assert.deepEqual(widths,[40,100,140,360,40,45,80,80]);
 assert.equal(p[2],502/889*100);
 assert.ok(Math.abs(p.reduce((a,b)=>a+b,0)-100)<1e-9);
 assert.equal(quotePaperWidth('portrait'),794);
 assert.equal(quotePaperWidth('landscape'),1123);
});
test('live preview matches the native printed labels, quantities and charges',()=>{
 const payload={items:[
   {category:'Basketball',subCategory:'Back Board',itemCode:'BB30',displayItem:'BB30',qty:1,rate:155800,itemType:'Equipment',descOverride:'Backboard',imageUrl:'https://example.test/backboard.png'},
   {itemCode:'CIVIL',qty:3,rate:200,itemType:'Non Equipment',description:'Civil'},
 ],pricing:{freightAmount:'Extra: 2500',installationAmount:'Included',equipmentGstPct:18,nonEquipmentGstPct:18,freightInstallGstPct:18,equipmentDiscountPct:5,nonEquipmentDiscountPct:0}};
 const model=printPreviewModel({rows:payload.items,pricing:payload.pricing});
 assert.equal(model.items.length,2);
 assert.equal(model.items[0].itemLabel,'BB30');
 assert.equal(model.items[0].previewImage,'https://example.test/backboard.png');
 assert.equal(model.items[1].previewImage,'');
 assert.deepEqual(model.summary[1],templateCommercials(templateItems(payload),payload.pricing,'freight'));
 assert.deepEqual(model.summary[2],templateCommercials(templateItems(payload),payload.pricing,'installation'));
 assert.equal(model.summary[0].value,156400);
 assert.equal(model.summary[4].value,7790);
 assert.equal(model.grand,Math.ceil((156400-7790+2500)*1.18));
});
test('project sets flatten and use factor quantities and PDF roundup',()=>{
 const sets=[{title:'Set A',baseQuantity:2,items:[{item:'Post',qtyMode:'factor',factor:3,rate:101.1,freight:'Extra: 10'}]}];
 const model=printPreviewModel({sets,gstPct:18});
 assert.equal(model.items.length,1);
 assert.equal(model.items[0].qty,6);
 assert.equal(model.items[0].itemLabel,'Post');
 assert.equal(model.grand,Math.ceil((6*101.1+10)*1.18));
});
test('signed URLs and public URLs are not mistaken for Drive IDs',()=>{
 assert.equal(printImageUrl('https://example.test/assets/abcdefghijklmnoabcdefghijklmnop.png'),'https://example.test/assets/abcdefghijklmnoabcdefghijklmnop.png');
 const id='123456789012345678901234567890';
 assert.match(printImageUrl('https://drive.google.com/file/d/'+id+'/view'),new RegExp('id='+id));
 assert.equal(printImageUrl('#REF!'),'');
 assert.equal(printImageUrl('javascript:alert(1)'),'');
 assert.equal(printTitle({quotationNo:'24/12'}),'24-12');
});
test('template metadata reads bounded header, geometry and signed-in footer only',async()=>{
 const result=await getQuotationPrintTemplate(async url=>{
   const params=new URL(url).searchParams;
   assert.deepEqual(params.getAll('ranges'),["'New Template'!E3:E8","'New Template'!E18:L18","'New Template'!F100"]);
   return {sheets:[{properties:{title:'New Template'},data:[
     {startRow:2,startColumn:4,rowData:[{values:[{formattedValue:'Company'}]}]},
     {startRow:17,startColumn:4,columnMetadata:[{pixelSize:40},{pixelSize:70}]},
     {startRow:99,startColumn:5,rowData:[{values:[{formattedValue:'Warm Regards'}]}]},
   ]}]};
 });
 assert.deepEqual(result,{companyLines:['Company'],columnWidths:[40,70],signoffTemplate:'Warm Regards'});
});

test('print-template metadata denies unsigned sessions before reading customer-facing bank text',async()=>{
 let status,body;
 await quotationHandler({method:'GET',query:{action:'getPrintTemplate'},headers:{}},{
   status(code){status=code;return this;},json(value){body=value;return this;},
 });
 assert.equal(status,401);
 assert.equal(body.ok,false);
 assert.equal(body.data,undefined);
});

test('signed catalogue and uploaded photos use the private preview endpoint, removed photos stay removed',()=>{
 const imageUrl='https://drive.google.com/file/d/123456789012345678901234567890/view';
 const imagePreviewUrl='/api/quotations?action=previewUploadedImage&token=mock-token';
 const items=[{itemCode:'SIGNED',imageUrl,imagePreviewUrl,qty:1,rate:100},{itemCode:'REMOVED',imageUrl,imagePreviewUrl,imageRemoved:true,qty:1,rate:100}];
 const model=printPreviewModel({rows:items});
 assert.equal(model.items[0].previewImage,imagePreviewUrl);
 assert.equal(model.items[1].previewImage,'');
 assert.equal(printPreviewModel({sets:[{items:[{item:'Project item',imageUrl,imagePreviewUrl,qty:1,rate:100}]}]}).items[0].previewImage,imagePreviewUrl);
});
