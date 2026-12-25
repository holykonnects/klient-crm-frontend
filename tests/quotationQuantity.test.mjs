import test from 'node:test';
import assert from 'node:assert/strict';
import { formatQuotationQuantity, quotationQuantityInput, QUOTATION_QUANTITY_FORMAT } from '../src/utils/quotationQuantity.js';
import { printPreviewModel } from '../src/utils/quotationPrintPreviewModel.js';
import { populateNewTemplate } from '../api/_lib/quotationPdfExport.js';

test('quotation quantities omit floating-point tails and show at most two decimal places', () => {
  assert.equal(formatQuotationQuantity(6844 * .05), '342.2');
  assert.equal(formatQuotationQuantity(6844 * .025), '171.1');
  assert.equal(formatQuotationQuantity(342.205), '342.21');
  assert.equal(formatQuotationQuantity(6844), '6844');
  assert.equal(formatQuotationQuantity(0), '0');
  assert.equal(formatQuotationQuantity(''), '');
  assert.equal(quotationQuantityInput(6844 * .05), '342.2');
  assert.equal(quotationQuantityInput('342.205'), '342.205'); // keep manual editing intact
});

test('two-decimal formatting does not modify recorded quantities, line values or whole-rupee grand total', () => {
  const rows = [
    { itemCode:'B-M',qty:6844*.05,rate:21500,itemType:'Non Equipment' },
    { itemCode:'B-C',qty:6844*.025,rate:23200,itemType:'Non Equipment' },
    { itemCode:'PRECISION',qty:2.12345,rate:19,itemType:'Non Equipment' },
  ];
  const model=printPreviewModel({rows,pricing:{nonEquipmentGstPct:18}});
  assert.equal(model.items[0].qty,rows[0].qty);
  assert.equal(model.items[1].qty,rows[1].qty);
  assert.equal(model.items[2].amount,rows[2].qty*rows[2].rate);
  assert.equal(model.grand,Math.ceil(rows.reduce((sum,r)=>sum+r.qty*r.rate,0)*1.18));
});

test('native sheet format caps J quantity cells at two decimals and retains numeric formulas', async () => {
  const calls=[];
  const read=async(url,options)=>{
    if(options?.body) calls.push(JSON.parse(options.body));
    if(url.includes('columnMetadata'))return {sheets:[{properties:{sheetId:7,title:'New Template'},data:[{startRow:17,startColumn:4,columnMetadata:[55,118,300,398,82,81,109,132].map(pixelSize=>({pixelSize}))}]}]};
    if(url.includes('/values/'))return {values:[]};
    return {};
  };
  await populateNewTemplate('qa',{}, {meta:{layout:'portrait'},items:[{itemCode:'BM',qty:6844*.05,rate:21500,description:'Bituminous macadam'}],pricing:{}},[],read);
  const data=calls.find(call=>call.valueInputOption==='USER_ENTERED').data;
  const row=data.find(entry=>entry.range.endsWith('!B18:N18')).values[0];
  assert.equal(row[8],6844*.05); // J remains numeric
  assert.match(row[10],/J18\*K18/);
  const op=calls.flatMap(call=>call.requests||[]).find(op=>op.repeatCell?.range.startColumnIndex===9&&op.repeatCell.cell.userEnteredFormat?.numberFormat?.type==='NUMBER');
  assert.equal(op.repeatCell.cell.userEnteredFormat.numberFormat.pattern,QUOTATION_QUANTITY_FORMAT);
  assert.equal(op.repeatCell.range.endColumnIndex,10);
});
