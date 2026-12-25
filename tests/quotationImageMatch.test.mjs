import test from 'node:test';
import assert from 'node:assert/strict';
import { quotationCatalogOptions, applyQuotationCatalogItem } from '../src/utils/quotationCatalogPicker.js';
import { autoQuotationImage, distinctQuotationPhotos, matchQuotationImage } from '../src/utils/quotationImageMatch.js';
import { buildAthleticDefaultRows, reconcileAthleticRows } from '../src/components/athleticRateLibrary.js';
import { attachQuotationCatalogPreviews } from '../api/_lib/quotationImageUpload.js';
const drive='https://drive.google.com/file/d/1obzLMUEVUyb2n7t1yv_PU6K4Ak4_bE_X/view';
const catalog={items:{
 'Football|||Goal Post':[{code:'GP', rate:700, imageUrl:drive, imagePreviewUrl:'/api/quotations?action=previewUploadedImage&token=test'}],
 'Track & Field|||GSB':[{code:'100mm',imageUrl:'https://example.com/gsb.png'}, {code:'150mm',imageUrl:'https://example.com/gsb.png'}],
 'Track & Field|||Sub Grade':[{code:'SG',imageUrl:'https://example.com/subgrade.png'}],
 'Track & Field|||Concrete':[{code:'PCC:1:3:6',imageUrl:'https://example.com/a.png'},{code:'PCC:1:4:8',imageUrl:'https://example.com/b.png'}]
}};
test('catalogue selection immediately carries the matching photograph and its authenticated preview',()=>{
 const options=quotationCatalogOptions(catalog), goal=options.find(o=>o.category==='Football');
 const item=applyQuotationCatalogItem({qty:3},goal);
 assert.equal(item.imageUrl,drive);
 assert.equal(item.imagePreviewUrl,goal.item.imagePreviewUrl);
 assert.equal(item.qty,3);
});
test('grouped rate variants with a common image match automatically; ambiguous images are not guessed',()=>{
 const options=quotationCatalogOptions(catalog);
 assert.equal(autoQuotationImage({libraryItem:'GSB',scope:'Civil'},options,{athletic:true}).imageUrl,'https://example.com/gsb.png');
 assert.equal(autoQuotationImage({libraryItem:'Sub-grade Preparation',scope:'Civil'},options,{athletic:true}).imageUrl,'https://example.com/subgrade.png');
 assert.equal(matchQuotationImage({libraryItem:'Concrete',scope:'Civil'},options,{athletic:true}),null);
 assert.equal(matchQuotationImage({libraryItem:'GSB',imageRemoved:true},options,{athletic:true}),null);
 assert.equal(distinctQuotationPhotos(options.filter(x=>x.subCategory==='GSB')).length,1);
});
test('auto BOQ images leave the rate library values and deliberate removals unchanged',()=>{
 const rate=[{'Include Default':'Yes',Item:'GSB',Scope:'Civil',System:'ALL',Rate:125,Unit:'CUM','Qty Driver':'MANUAL','Thickness/Factor':8}];
 const rows=buildAthleticDefaultRows(rate,{civilWorks:'Yes'}, {}, catalog);
 assert.equal(rows[0].imageUrl,'https://example.com/gsb.png');
 assert.equal(rows[0].rate,125);
 assert.equal(rows[0].qty,8);
 const cleared={...rows[0],imageUrl:'',imageRemoved:true,imageMappingEdited:true};
 assert.equal(reconcileAthleticRows([cleared],rows)[0].imageUrl,'');
});
test('signed catalogue previews are limited to existing Drive references and a signed-in user',()=>{
 const input={items:{'Football|||Goal Post':[{code:'GP',imageUrl:drive},{code:'GP2',imageUrl:drive}], 'Track|||GSB':[{code:'G',imageUrl:'https://example.com/x.png'}]}};
 let signed=0;
 const result=attachQuotationCatalogPreviews(input,{sub:'tester'},payload=>{signed++;assert.equal(payload.sub,'tester');assert.equal(payload.type,'quotation-upload-preview'); return 'token';});
 assert.equal(signed,1);
 assert.equal(result.items['Football|||Goal Post'][1].imagePreviewUrl,'/api/quotations?action=previewUploadedImage&token=token');
 assert.equal(result.items['Track|||GSB'][0].imagePreviewUrl,undefined);
 assert.equal(attachQuotationCatalogPreviews(input,{}),input);
});
