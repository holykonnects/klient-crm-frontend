import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import QuotationImageDialog from './QuotationImageDialog';
import { quotationCatalogOptions } from '../utils/quotationCatalogPicker';
test('gallery starts in the selected sport, groups repeated photos and applies the thumbnail in one click', async () => {
  global.IS_REACT_ACT_ENVIRONMENT=true;
  const host=document.createElement('div'); document.body.appendChild(host); const root=createRoot(host);
  const choose=jest.fn();
  const options=quotationCatalogOptions({items:{
    'Football|||Goal Post':[{code:'GP',imageUrl:'https://example.com/goal.png'},{code:'GP2',imageUrl:'https://example.com/goal.png'}],
    'Basketball|||Posts':[{code:'BB',imageUrl:'https://example.com/bb.png'}],
  }});
  try {
    await act(async()=>root.render(<QuotationImageDialog row={{category:'Football',subCategory:'Goal Post'}} catalogOptions={options} onApply={choose} onClose={()=>{}}/>));
    const buttons=[...document.querySelectorAll('button[aria-label^="Use photo:"]')];
    expect(buttons).toHaveLength(1);
    expect(buttons[0].textContent).toContain('2 variants');
    expect(buttons[0].getAttribute('aria-label')).toContain('Football');
    expect(document.body.textContent).not.toContain('Use selected image');
    await act(async()=>buttons[0].click());
    expect(choose).toHaveBeenCalledWith(expect.objectContaining({imageUrl:'https://example.com/goal.png',imageRemoved:false}),expect.objectContaining({category:'Football',subCategory:'Goal Post'}));
  } finally {await act(async()=>root.unmount()); host.remove(); delete global.IS_REACT_ACT_ENVIRONMENT;}
});
