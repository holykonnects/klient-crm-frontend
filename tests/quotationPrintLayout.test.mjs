import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { templateDescriptionLayout, templateCommercials, fitTemplatePhoto, quotationPhotoDimensions, templateImageFormula, populateNewTemplate } from '../api/_lib/quotationPdfExport.js';
import { allItemsChargeValue, applyQuotationCommercialPricing, applyQuotationCommercialSettings } from '../src/utils/quotationOutput.js';
import { quotationCommercialSummary, quotationChargeAmount } from '../src/utils/quotationCommercials.js';

test('preserve the original New Template print range, margins, column widths, and no alternate renderer', () => {
 const source = fs.readFileSync('api/_lib/quotationPdfExport.js','utf8');
 assert.match(source, /range: "E2:L110", size: "A4"/);
 assert.match(source, /fitw: "true"/);
 assert.match(source, /top_margin: "0.2", bottom_margin: "0.2", left_margin: "0.2", right_margin: "0.2"/);
 assert.match(source, /dependencies\.render \|\| exportNewTemplatePdf/);
 assert.doesNotMatch(source, /dimension: "COLUMNS"|renderQuotationPrint/);
 assert.match(source, /horizontalAlignment: "CENTER", verticalAlignment: "MIDDLE", padding: \{ top: 2, bottom: 2, left: 3, right: 3 \}/);
});
test('larger font fits within the exact original dynamic row heights', () => {
 const short = { description:'Short description' };
 const photo = { ...short,imageUrl:'https://example.test/photo.jpg' };
 assert.equal(templateDescriptionLayout(short,360).height,60);
 assert.equal(templateDescriptionLayout(photo,360).height,160);
 assert.equal(templateDescriptionLayout(short,360).fontSize,10);
 const long = { description:'Long quotation specification '.repeat(40) };
 assert.equal(templateDescriptionLayout(long,360).height,templateDescriptionLayout(long).height);
 assert.ok(templateDescriptionLayout(long,360).height<=380);
});
test('all-items extra freight is added once, not charged for every row', () => {
 const original = [{freight:'400'},{freight:'500'},{freight:'600'}];
 const settings = {freight:{mode:'all',totalValue:'Extra: 2500'}};
 const pricing = applyQuotationCommercialPricing({freightAmount:'999'},settings);
 const rows = applyQuotationCommercialSettings(original,settings);
 assert.equal(quotationChargeAmount(pricing.freightAmount),2500);
 assert.equal(quotationCommercialSummary(rows,'freight').amount,0);
 assert.equal(templateCommercials(rows,pricing,'freight').value,2500);
 assert.equal(templateCommercials([...rows, ...applyQuotationCommercialSettings([{}],settings)],pricing,'freight').value,2500);
 for (const term of ['Included','Excluded','Freight at actuals']) {
   const s={freight:{mode:'all',totalValue:term}};
   assert.equal(templateCommercials(applyQuotationCommercialSettings(original,s),applyQuotationCommercialPricing({freightAmount:'999'},s),'freight').value,term);
 }
 assert.equal(templateCommercials(original,{},'freight').value,1500);
 assert.equal(allItemsChargeValue({mode:'all',value:'Included'},'1250'),'1250');
 assert.equal(quotationChargeAmount('Extra: 1250.50'),1250.5);
 assert.equal(quotationChargeAmount('Extra: freight at actuals 1250'),0);
});

test('images preserve aspect and fit inside unchanged original cell bounds',()=>{
 const logo=fs.readFileSync('public/assets/rido-sports-logo.png');
 const dimensions=quotationPhotoDimensions(logo);
 assert.ok(dimensions.width>0 && dimensions.height>0);
 for (const image of [{width:1200,height:300},{width:300,height:1200},{width:80,height:80}]) {
  const fit=fitTemplatePhoto(image, 140, 160);
  assert.ok(fit.width<=134 && fit.height<=156);
  assert.ok(Math.abs(fit.height-fit.width*image.height/image.width)<=4);
  assert.match(templateImageFormula('https://example.test/photo.png',{fit}),new RegExp(',4,'+fit.height+','+fit.width+'\\)$'));
 }
});
test('actual template population keeps original geometry and writes a single numeric freight amount',async()=>{
 const calls=[];
 const read=async (url,options)=>{
  if (options?.body) calls.push(JSON.parse(options.body));
  if (url.includes('includeGridData')) return {sheets:[{properties:{sheetId:580725596,title:'New Template'},data:[{columnMetadata:[{pixelSize:140},{pixelSize:360}]}]}]};
  if (url.includes('/values/')) return {values:[]};
  return {};
 };
 const payload={meta:{layout:'portrait',quotationTitle:'Example'},pricing:{freightAmount:'Extra: 2500'},items:[{itemCode:'EXAMPLE',qty:1,rate:100,description:'Short description',imageUrl:'https://example.test/photo.png'}]};
 await populateNewTemplate('example',{},payload,[{width:1200,height:300}],read);
 const values=calls.find(call=>call.valueInputOption==='USER_ENTERED').data;
 assert.equal(values.find(row=>row.range.endsWith('!L72')).values[0][0],2500);
 assert.match(values.find(row=>row.range.endsWith('!B18:N18')).values[0][5],/,4,33,134\)$/);
 const ops=calls.flatMap(call=>call.requests||[]);
 assert.ok(!ops.some(op=>op.updateDimensionProperties?.range.dimension==='COLUMNS'));
 const row18=ops.find(op=>op.updateDimensionProperties?.range.startIndex===17&&op.updateDimensionProperties?.range.endIndex===18&&op.updateDimensionProperties.fields==='pixelSize');
 assert.equal(row18.updateDimensionProperties.properties.pixelSize,160);
});
