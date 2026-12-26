import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import QuotationSheetPreview from './QuotationSheetPreview';

const template = {companyLines:['DESAN INTERNATIONAL','Address','Area','City','GSTIN: sample','Email ID: sample'],columnWidths:[40,100,140,360,40,45,80,80],signoffTemplate:'Bank details from authorized template\n\nWarm Regards,\nOld author'};

test('preview uses the printed header, seven columns and merged photo above description',()=>{
 const html=renderToStaticMarkup(<QuotationSheetPreview meta={{quotationTitle:'Sample quotation',dateISO:'2026-12-25',leadSourceName:'User'}} printTemplate={template}
  rows={[{category:'Basketball',subCategory:'Back Board',itemCode:'BB30',qty:1,rate:155800,itemType:'Equipment',desc:'Back board transparent acrylic',imageUrl:'https://example.test/backboard.png'},
  {category:'Flooring',subCategory:'Floor',itemCode:'NOIMAGE',qty:2,rate:100,desc:'No image required'}]}
  pricing={{equipmentGstPct:18}} terms={['Payment before delivery']} />);
 expect(html).toContain('/assets/quotation-letterhead.webp');
 expect(html).toContain('--quote-print-font-size:12px');
 expect(html).toContain('/assets/quotation-footer.webp');
 expect(html).toContain('Item Image / Description');
 expect(html).not.toContain('Sub Category');
 expect(html).not.toContain('Notes:');
 expect(html).toMatch(/rowspan="2"/i);
 expect(html.indexOf('https://example.test/backboard.png')).toBeLessThan(html.indexOf('Back board transparent acrylic'));
 expect((html.match(/class="quote-print-photo"/g)||[]).length).toBe(1);
 expect(html).toContain('Total Amount (Pre Tax)');
 expect(html).toContain('Grand Total (Round off)');
 expect(html).toContain('Bank details from authorized template');
 expect(html).toContain('Payment before delivery');
 expect(html).not.toContain('Old author');
});

 test('letterhead always uses sales or selected lead owner, not client email or old template email',()=>{
  const render=meta=>renderToStaticMarkup(<QuotationSheetPreview meta={meta} printTemplate={template} rows={[]} pricing={{}} />);
  const detached=render({clientEmail:'customer@example.test',leadSourceEmail:'stale@example.test',leadAttached:false});
  expect(detached).toContain('Email ID: sales@ridosports.com / sales2@ridosports.com');
  expect(detached).not.toContain('Email ID: customer@example.test');
  expect(detached).not.toContain('Email ID: sample');
  const attached=render({clientEmail:'customer@example.test',leadSourceEmail:'owner@example.test',leadAttached:true,leadId:'LEAD-1'});
  expect(attached).toContain('Email ID: owner@example.test');
  expect(attached).not.toContain('Email ID: customer@example.test');
  expect(render({leadAttached:true,leadId:'LEAD-1'})).toContain('Lead owner email unavailable');
});

test('quantity cells show the screenshot examples without long floating-point tails',()=>{
  const rows=[
    {category:'Track',subCategory:'Paving',itemCode:'BM',qty:6844*.05,rate:21500,itemType:'Non Equipment',desc:'Bituminous macadam'},
    {category:'Track',subCategory:'Paving',itemCode:'BC',qty:6844*.025,rate:23200,itemType:'Non Equipment',desc:'Bituminous concrete'},
  ];
  const html=renderToStaticMarkup(<QuotationSheetPreview meta={{}} printTemplate={template} rows={rows} pricing={{}}/>);
  expect(html).toMatch(/quote-print-item-qty[^>]*>342\.2<\/td>/);
  expect(html).toMatch(/quote-print-item-qty[^>]*>171\.1<\/td>/);
  expect(html).not.toContain('342.20000000000005');
  expect(html).not.toContain('171.10000000000002');
  expect(html).toContain('₹ 73,57,300');
  expect(html).toContain('₹ 39,69,520');
});

test('optional drawing spans the seven existing print columns immediately before the header',()=>{
 const base={quotationTitle:'Drawing quotation'};
 const drawing={imageUrl:'https://example.test/drawing.png',imageName:'Track drawing',drawingToken:'sample'};
 const rows=[{category:'Basketball',subCategory:'Posts',itemCode:'GP',qty:3,rate:700,desc:'Sample item'}];
 const without=renderToStaticMarkup(<QuotationSheetPreview meta={base} printTemplate={template} rows={rows}/>);
 const withDrawing=renderToStaticMarkup(<QuotationSheetPreview meta={{...base,drawing}} printTemplate={template} rows={rows}/>);
 expect(withDrawing).toMatch(/class="quote-print-drawing"><td colSpan="7"/i);expect(withDrawing.indexOf('drawing.png')).toBeLessThan(withDrawing.indexOf('quote-print-column-head'));
 expect(withDrawing).toContain('₹ 2,100');expect(without).toContain('₹ 2,100');expect(without).not.toContain('quote-print-drawing');
});
