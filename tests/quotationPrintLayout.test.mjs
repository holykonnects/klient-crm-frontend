import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { quotationImageBox, quotationPrintColumns, PRINT_MARGIN, renderQuotationPrint } from '../api/_lib/quotationPrintLayout.js';
import { buildQuotationPdf, templateRichCell, calculatePrintableTotals, templateItems, readQuotationPrintDetails, templateDescriptionLayout, templatePrintColumnWidths } from '../api/_lib/quotationPdfExport.js';
const logo=fs.readFileSync('public/assets/rido-sports-logo.png');
const img='https://example.test/mock-post.png';
const p={quoteType:'standard',meta:{quotationNo:'DEMO-01',quotationTitle:'BASKETBALL COURT - PRINT REVIEW',projectName:'Fictional site',clientName:'Example School',layout:'portrait',dateISO:'2026-12-24',clientBillingAddress:'Fictional billing address',termsAndConditions:['<p><strong>Site access:</strong> Client will arrange access and storage.</p>','Payment after approved milestones.']},pricing:{freightAmount:'INR 2500',equipmentGstPct:18,nonEquipmentGstPct:18,freightInstallGstPct:18},items:[
  {displayItem:'Basketball post',itemCode:'BP-1',qty:2,unit:'Nos',rate:10000,itemType:'Equipment',description:'Supply and installation of a reviewed basketball assembly. Includes the specified components.',imageUrl:img,freight:'Transportation vehicle shall be provided by the client.'},
  {displayItem:'Surface installation',qty:420,rate:300,unit:'SQM',itemType:'Non Equipment',descHtml:'<p><strong>Surface specification</strong> — '+('Provide surface preparation, approved material and application in accordance with the project specifications. '.repeat(70))+' FINAL DESCRIPTION MARKER.</p>'}
]};
test('A4 columns stay within both margins and photo fit preserves aspect ratio',()=>{
  for(const [width,landscape] of [[595.28,false],[841.89,true]]){
    const cols=quotationPrintColumns(width,landscape);
    assert.equal(cols.length,8);
    assert.ok(Math.abs(cols.reduce((s,c)=>s+c.width,0)-(width-PRINT_MARGIN*2))<0.001);
    for(const [w,h] of [[1200,200],[200,1200],[800,800]]){
      const box=quotationImageBox(w,h,cols[2].width,125,6);
      assert.ok(Math.abs(box.width/box.height-w/h)<1e-8);
      assert.ok(box.x>=6-1e-8&&box.y>=6-1e-8);
      assert.ok(box.x+box.width<=cols[2].width-6+1e-8);
      assert.ok(box.y+box.height<=125-6+1e-8);
    }
  }
  assert.equal(templateDescriptionLayout({description:'Long description '.repeat(200)}).fontSize,11);
  assert.ok(templatePrintColumnWidths('landscape')[3]>templatePrintColumnWidths('portrait')[3]);
});
test('mixed freight numeric charges are taxed exactly once and wording stays on its own line',()=>{
  const rows=templateItems(p);const totals=calculatePrintableTotals(rows,p.pricing);
  assert.match(totals[1][0],/Transportation vehicle/);
  assert.equal(totals[1][2],'INR 2,500.00');
  assert.equal(totals[8][2],'INR 175,230.00'.replace('175,230','1,75,230'));
});
test('snapshot preserves actual company details, formatted totals, and the prepared signoff',async()=>{
  const result=await readQuotationPrintDetails('sheet-id',{},async()=>({valueRanges:[{values:[['COMPANY'],['GST']]},{values:Array.from({length:9},(_,i)=>[i===8?'Grand Total':'Label','','','','','','18%','₹ 1,000'])},{values:[['Existing signature and bank information']]}]}));
  assert.deepEqual(result.header,['COMPANY','GST']);
  assert.equal(result.totals.at(-1)[2],'₹ 1,000');
  assert.deepEqual(result.footer,['Existing signature and bank information']);
  await assert.rejects(readQuotationPrintDetails('sheet',{},async()=>({valueRanges:[]})),/incomplete/);
});
test('portrait and landscape paginate long descriptions and render real image bytes rather than silently dropping',async()=>{
  for(const layout of ['portrait','landscape']){
    const payload={...p,meta:{...p.meta,layout}};
    const pdf=await buildQuotationPdf(payload,{download:async()=>({body:logo,contentType:'image/png'})});
    assert.equal(pdf.subarray(0,4).toString(),'%PDF');
    const count=pdf.toString('latin1').match(/\/Type \/Page\b/g)?.length;
    assert.ok(count>=2);
  }
  await assert.rejects(buildQuotationPdf(p,{download:async()=>({body:Buffer.from('bad')})}),/Cannot print photo/);
});

test('a short quotation produces one page, not a separate blank footer page',async()=>{
  const payload={...p,meta:{...p.meta,termsAndConditions:[],clientBillingAddress:'',layout:'portrait'},items:[{displayItem:'Goal post',qty:1,rate:1000,unit:'Nos',description:'Standard item.'}]};
  const pdf=await buildQuotationPdf(payload);
  assert.equal((pdf.toString('latin1').match(/\/Type \/Page\b/g)||[]).length,1);
});
