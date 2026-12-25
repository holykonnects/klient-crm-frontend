import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { templateDescriptionLayout, templatePrintTextSize, templateTextRowHeight, templateContinuationRows, templateRichCell, templateCommercials, fitTemplatePhoto, quotationPhotoDimensions, templateImageFormula, populateNewTemplate } from '../api/_lib/quotationPdfExport.js';
import { allItemsChargeValue, applyQuotationCommercialPricing, applyQuotationCommercialSettings } from '../src/utils/quotationOutput.js';
import { quotationCommercialSummary, quotationChargeAmount } from '../src/utils/quotationCommercials.js';

test('preserve the original New Template print range, margins, column widths, and no alternate renderer', () => {
 const source = fs.readFileSync('api/_lib/quotationPdfExport.js','utf8');
 assert.match(source, /range: `E2:L\$\{110 \+ extraRows\}`, size: "A4"/);
 assert.match(source, /fitw: "true"/);
 assert.match(source, /top_margin: "0.2", bottom_margin: "0.2", left_margin: "0.2", right_margin: "0.2"/);
 assert.match(source, /dependencies\.render \|\| exportNewTemplatePdf/);
 assert.doesNotMatch(source, /dimension: "COLUMNS"|renderQuotationPrint/);
 assert.match(source, /horizontalAlignment: "CENTER", verticalAlignment: "MIDDLE", padding: \{ top: 2, bottom: 2, left: 3, right: 3 \}/);
});
test('text wraps without reducing the font, while original columns remain fixed', () => {
 const short = { description:'Short description' };
 const photo = { ...short,imageUrl:'https://example.test/photo.jpg' };
 assert.equal(templateDescriptionLayout(short,360).height,60);
 assert.equal(templateDescriptionLayout(photo,360).height,160);
 assert.equal(templateDescriptionLayout(short,360).fontSize,10);
 const long = { description:'Long quotation specification '.repeat(40) };
 assert.equal(templateDescriptionLayout(long,360).fontSize,10);
 assert.ok(templateDescriptionLayout(long,360).height>380);
 const columns=[44,180,256,500,60,60,100,110];
 assert.ok(templatePrintTextSize(columns,"portrait")>templatePrintTextSize(columns,"landscape"));
 assert.ok(templatePrintTextSize(columns,"landscape")>=9);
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
  if (url.includes('includeGridData')) return {sheets:[{properties:{sheetId:580725596,title:'New Template'},data:[{columnMetadata:[40,100,140,360,40,45,80,80].map(pixelSize=>({pixelSize}))}]}]};
  if (url.includes('/values/')) return {values:[]};
  return {};
 };
 const payload={meta:{layout:'portrait',quotationTitle:'Example'},pricing:{freightAmount:'Extra: 2500'},items:[{itemCode:'EXAMPLE',qty:1,rate:100,description:'Short description',imageUrl:'https://example.test/photo.png'}]};
 await populateNewTemplate('example',{},payload,[{width:1200,height:300}],read);
 const values=calls.find(call=>call.valueInputOption==='USER_ENTERED').data;
 assert.equal(values.find(row=>row.range.endsWith('!L72')).values[0][0],2500);
 assert.match(values.find(row=>row.range.endsWith('!B18:N18')).values[0][5],/,4,123,494\)$/);
 const ops=calls.flatMap(call=>call.requests||[]);
 assert.ok(!ops.some(op=>op.updateDimensionProperties?.range.dimension==='COLUMNS'));
 const row18=ops.find(op=>op.updateDimensionProperties?.range.startIndex===17&&op.updateDimensionProperties?.range.endIndex===18&&op.updateDimensionProperties.fields==='pixelSize');
 assert.equal(row18.updateDimensionProperties.properties.pixelSize,135);
 assert.ok(ops.some(op=>op.mergeCells?.range.startRowIndex===17&&op.mergeCells.range.startColumnIndex===6&&op.mergeCells.range.endColumnIndex===8));
 assert.ok(ops.some(op=>op.mergeCells?.range.startRowIndex===18&&op.mergeCells.range.startColumnIndex===6&&op.mergeCells.range.endColumnIndex===8));
 assert.ok(ops.some(op=>op.mergeCells?.range.startRowIndex===17&&op.mergeCells.range.endRowIndex===19&&op.mergeCells.range.startColumnIndex===11));
 assert.equal(values.find(row=>row.range.endsWith('!B19:N19')).values[0][10],'');
 assert.equal(ops.find(op=>op.updateCells?.range.startRowIndex===18&&op.updateCells.range.startColumnIndex===6).updateCells.rows[0].values[0].userEnteredValue.stringValue,'Short description');
});

test('very long rich specification continues within the same table, with original quantity and photo on first row only',async()=>{
 const columns=[44,180,256,500,60,60,100,110];
 const html='<p><strong>'+('Long specification of materials and dimensions. '.repeat(70))+'</strong></p><p>END OF SPECIFICATION</p>';
 const items=[{itemCode:'LONG',qty:2,rate:100,descHtml:html,imageUrl:'https://example.test/a.png'},{itemCode:'SHORT',qty:1,rate:100,description:'Short',imageUrl:'https://example.test/b.png'}];
 const plan=templateContinuationRows(items,columns,'portrait',[{width:100,height:100},{width:100,height:100}]);
 const first=plan.rows.filter(row=>row.originalIndex===0);
 assert.ok(first.length>2);
 assert.equal(first.filter(row=>row.descriptionCell).map(row=>row.descriptionCell.userEnteredValue.stringValue).join(''),templateRichCell(html,'').userEnteredValue.stringValue);
 assert.ok(first.every(row=>row.layout.fontSize===plan.fontSize));
 assert.ok(first.slice(1).every(row=>!row.primary));
 assert.ok(first.filter(row=>row.continuation).every(row=>!row.item.imageUrl&&!row.item.qty));
 assert.equal(plan.imageRowIndices[1],first.length);
 const calls=[];
 const read=async(url,opts)=>{
   if(opts?.body) calls.push(JSON.parse(opts.body));
   if(url.includes('columnMetadata')) return {sheets:[{properties:{sheetId:580725596,title:'New Template'},data:[{columnMetadata:columns.map(pixelSize=>({pixelSize}))}]}]};
   if(url.includes('rowMetadata')) return {sheets:[{properties:{sheetId:580725596,title:'New Template'},data:[{rowMetadata:plan.rows.map(()=>({pixelSize:200}))}]}]};
   if(url.includes('/values/')) return {values:[]};
   return {};
 };
 const result=await populateNewTemplate('test',{}, {meta:{layout:'portrait'},pricing:{freightAmount:2500},items},[{width:100,height:100},{width:100,height:100}],read);
 const itemRows=calls.find(batch=>batch.valueInputOption==='USER_ENTERED').data.filter(row=>/!B\d+:N\d+$/.test(row.range));
 assert.equal(itemRows.filter(row=>row.values[0][3]!== '').length,2);
 assert.ok(itemRows.filter(row=>row.values[0][3]==='').every(row=>row.values[0].slice(7).every(value=>value==='')));
 assert.deepEqual(result.imageRowIndices,plan.imageRowIndices);
});

test('photo rows never reduce original 53-item capacity; shifted totals and terms remain correct',async()=>{
 const columns=[44,180,256,500,60,60,100,110];
 const items=Array.from({length:53},(_,i)=>({itemCode:'ITEM-'+i,qty:2,rate:100,description:'Specification '+i,imageUrl:'https://example.test/a.png'}));
 const img=items.map(()=>({width:250,height:140}));
 const calls=[];
 const read=async(url,opts)=>{
   if(opts?.body) calls.push(JSON.parse(opts.body));
   if(url.includes('columnMetadata')) return {sheets:[{properties:{sheetId:580725596,title:'New Template'},data:[{columnMetadata:columns.map(pixelSize=>({pixelSize}))}]}]};
   if(url.includes('/values/')) return {values:[]};
   return {};
 };
 const result=await populateNewTemplate('test',{}, {meta:{layout:'portrait',termsAndConditions:['Sample term']},pricing:{freightAmount:'Extra: 2500'},items},img,read);
 assert.equal(result.extraRows,53);
 assert.deepEqual(result.imageRowIndices,items.map((_,i)=>i*2));
 const ops=calls.flatMap(call=>call.requests||[]);
 assert.equal(ops.find(op=>op.insertDimension).insertDimension.range.startIndex,69);
 assert.equal(ops.find(op=>op.insertDimension).insertDimension.range.endIndex,122);
 const rows=calls.find(batch=>batch.valueInputOption==='USER_ENTERED').data;
 const itemRows=rows.filter(row=>/!B\d+:N\d+$/.test(row.range));
 assert.equal(itemRows.length,106);
 assert.equal(itemRows.filter(row=>row.values[0][3]!=='').length,53);
 assert.equal(itemRows.filter(row=>String(row.values[0][5]).startsWith('=IMAGE')).length,53);
 assert.equal(rows.find(row=>row.range.endsWith('!L124')).values[0][0],'=SUM(L18:L123)');
 assert.equal(rows.find(row=>row.range.endsWith('!L125')).values[0][0],2500);
 assert.match(rows.find(row=>row.range.endsWith('!L127')).values[0][0],/\$M\$18:\$M\$123/);
 assert.ok(ops.some(op=>op.updateCells?.range.startRowIndex===132&&op.updateCells.range.startColumnIndex===4));
 assert.ok(!ops.some(op=>op.updateDimensionProperties?.range.dimension==='COLUMNS'));
});
test('no-photo item uses one combined detail row, not an empty photo area',()=>{
 const plan=templateContinuationRows([{itemCode:'A',description:'Short',qty:1},{itemCode:'B',description:'Also short',qty:1,imageUrl:'https://example.test/photo.png'}],[40,100,140,360,40,45,80,80],'portrait');
 assert.deepEqual(plan.rows.map(row=>[row.kind,row.primary]),[['details',true],['photo',true],['details',false]]);
 assert.equal(plan.imageRowIndices[1],1);
});

test('all prose uses the same scaled Montserrat point size; only narrow headings and atomic numbers fit', async()=>{
 const columns=[44,180,256,500,60,60,100,110];
 const calls=[];
 const read=async(url,options)=>{
  if(options?.body) calls.push(JSON.parse(options.body));
  if(url.includes('columnMetadata')) return {sheets:[{properties:{sheetId:7,title:'New Template'},merges:[{startRowIndex:99,endRowIndex:101,startColumnIndex:5,endColumnIndex:12}],data:[
   {startRow:17,startColumn:4,columnMetadata:columns.map(pixelSize=>({pixelSize}))},
   {startRow:2,startColumn:4,rowMetadata:Array.from({length:15},()=>({pixelSize:20}))},
   {startRow:70,startColumn:4,rowMetadata:Array.from({length:40},()=>({pixelSize:24}))},
  ]}]};
  if(url.includes('/values/')) return {values:[['','Synthetic bank details\nWarm Regards,\nPrevious author']]};
  return {};
 };
 const payload={meta:{layout:'portrait',clientBillingAddress:'Long address for a client '.repeat(14),termsAndConditions:['Term with wrapped text '.repeat(14)]},pricing:{freightAmount:'Extra: 2500'},
  items:[{itemCode:'EXAMPLE',unit:'Nos',qty:1,rate:1000000,description:'A line item with legible text'}]};
 await populateNewTemplate('qa',{},payload,[],read);
 const ops=calls.flatMap(call=>call.requests||[]);
 const font=templatePrintTextSize(columns,'portrait');
 const formatted=ops.filter(op=>op.repeatCell?.cell.userEnteredFormat?.textFormat?.fontSize || op.updateCells?.rows?.[0]?.values?.[0]?.userEnteredFormat?.textFormat?.fontSize);
 assert.ok(formatted.length>=2);
 const fitted = formatted.filter(op=>op.repeatCell?.fields==='userEnteredFormat.wrapStrategy,userEnteredFormat.textFormat.fontSize');
 assert.ok(fitted.some(op=>op.repeatCell.cell.userEnteredFormat.textFormat.fontSize<font));
 assert.ok(fitted.every(op=>op.repeatCell.cell.userEnteredFormat.textFormat.fontSize<=font));
 assert.ok(formatted.filter(op=>!fitted.includes(op)).every(op=>(op.repeatCell?.cell.userEnteredFormat.textFormat?.fontSize ?? op.updateCells.rows[0].values[0].userEnteredFormat.textFormat.fontSize)===font));
 const uniform=ops.find(op=>op.repeatCell?.range.startRowIndex===2&&op.repeatCell.range.endRowIndex===101);
 assert.equal(uniform.repeatCell.cell.userEnteredFormat.textFormat.fontFamily,'Montserrat');
 assert.ok(!ops.some(op=>op.updateDimensionProperties?.range.dimension==='COLUMNS'));
 const heightFor=row=>ops.filter(op=>op.updateDimensionProperties?.range.startIndex===row-1&&op.updateDimensionProperties.fields==='pixelSize').at(-1)?.updateDimensionProperties.properties.pixelSize;
 assert.ok(heightFor(13)>heightFor(11)); // address expands; short metadata remains compact
 assert.ok(heightFor(80)>24); // terms grow, not shrink
 assert.ok(heightFor(100)>24); // merged signoff expands only if required
 assert.ok(!heightFor(2)); // letterhead unchanged
 assert.equal(templateTextRowHeight([{value:'short',width:400}],font,100),100);
});

test('Grand Total spans empty label cells; large Indian currency and Quantity fit whole without splitting or changing totals', async () => {
 const columns=[55,118,300,398,82,81,109,132];
 const calls=[];
 const read=async (url,options)=>{
  if(options?.body) calls.push(JSON.parse(options.body));
  if(url.includes('columnMetadata')) return {sheets:[{properties:{sheetId:7,title:'New Template'},merges:[
    {sheetId:7,startRowIndex:78,endRowIndex:79,startColumnIndex:6,endColumnIndex:11},
    {sheetId:7,startRowIndex:70,endRowIndex:71,startColumnIndex:4,endColumnIndex:11},
   ],data:[{startRow:17,startColumn:4,columnMetadata:columns.map(pixelSize=>({pixelSize}))}]}]};
  if(url.includes('/values/')) return {values:[]};
  return {};
 };
 const payload={meta:{layout:'portrait'},pricing:{equipmentGstPct:18,freightAmount:'Extra: 2,500'},items:[
   {itemCode:'A',qty:1,rate:2500000,description:'Specification with < and > dimensions'},
   {itemCode:'B',qty:1,rate:28000000,description:'A very long line. '+('Tall letters and bold material requirements. '.repeat(160))+'LAST LINE MUST PRINT'},
 ]};
 await populateNewTemplate('qa',{},payload,[],read);
 const ops=calls.flatMap(call=>call.requests||[]);
 assert.ok(ops.some(op=>op.unmergeCells?.range.startRowIndex===78));
 assert.ok(ops.some(op=>op.mergeCells?.range.startRowIndex===78&&op.mergeCells.range.startColumnIndex===4&&op.mergeCells.range.endColumnIndex===11));
 assert.ok(!ops.some(op=>op.mergeCells?.range.startRowIndex===70&&op.mergeCells.range.startColumnIndex===4));
 const narrow=ops.filter(op=>op.repeatCell?.fields==='userEnteredFormat.wrapStrategy,userEnteredFormat.textFormat.fontSize');
 const qtyHeading=narrow.find(op=>op.repeatCell.range.startRowIndex===16&&op.repeatCell.range.startColumnIndex===9);
 assert.ok(qtyHeading.repeatCell.cell.userEnteredFormat.textFormat.fontSize<=templatePrintTextSize(columns,'portrait'));
 const grand=narrow.find(op=>op.repeatCell.range.startRowIndex===78&&op.repeatCell.range.startColumnIndex===11);
 assert.equal(grand.repeatCell.cell.userEnteredFormat.wrapStrategy,'CLIP');
 assert.ok(narrow.every(op=>op.repeatCell.cell.userEnteredFormat.textFormat.fontSize >= Math.ceil(templatePrintTextSize(columns,'portrait')*7/9)));
 const itemDetails=ops.filter(op=>op.updateCells?.range.startColumnIndex===6).map(op=>op.updateCells.rows[0].values[0].userEnteredValue.stringValue);
 assert.equal(itemDetails.join(''),payload.items.map(item=>item.description).join(''));
 const written=calls.find(call=>call.valueInputOption==='USER_ENTERED').data;
 assert.equal(written.find(entry=>entry.range.endsWith('!L79')).values[0][0].slice(0,9),'=ROUNDUP(');
 assert.ok(!ops.some(op=>op.updateDimensionProperties?.range.dimension==='COLUMNS'));
});

 test('original template E8 always prints Rido contact, not client or static template email',async()=>{
 for(const [meta,expected] of [
  [{clientEmail:'client@example.test'},'Email ID: sales@ridosports.com / sales2@ridosports.com'],
  [{clientEmail:'client@example.test',leadAttached:true,leadId:'LEAD-1',leadSourceEmail:'owner@example.test',preparedBy:'different@example.test',preparedByEdited:true},'Email ID: owner@example.test'],
 ]){
  const calls=[];
  const read=async(url,options)=>{
   if(options?.body)calls.push(JSON.parse(options.body));
   if(url.includes('columnMetadata'))return {sheets:[{properties:{sheetId:7,title:'New Template'},data:[{startRow:17,startColumn:4,columnMetadata:[55,118,300,398,82,81,109,132].map(pixelSize=>({pixelSize}))}]}]};
   if(url.includes('/values/'))return {values:[]};
   return {};
  };
  await populateNewTemplate('qa',{}, {meta:{...meta,layout:'portrait'},items:[{itemCode:'Sample',qty:1,rate:10,description:'Example'}],pricing:{}},[],read);
  const data=calls.find(call=>call.valueInputOption==='USER_ENTERED').data;
  assert.equal(data.find(entry=>entry.range.endsWith('!E8')).values[0][0],expected);
 }
});
