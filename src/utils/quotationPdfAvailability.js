import { printPreviewModel } from './quotationPrintPreviewModel.js';
import { quotationContactLine, quotationGeneratedByEmail } from './quotationAuthor.js';

const text = value => String(value ?? '').trim();
export function quotationPdfSignature(payload = {}) {
  const meta=payload.meta||{}, projects=payload.quoteType==='project-set';
  const model=printPreviewModel({
    quoteType:payload.quoteType, rows:payload.items||[], pricing:payload.pricing||{},
    ...(projects?{sets:payload.setQuotation?.sets||[],gstPct:payload.setQuotation?.gstPct}:{}),
  });
  // Only information actually printed or associated with the output matters;
  // view controls, catalogue flags and timestamps must not trigger exports.
  return JSON.stringify({
    type:payload.quoteType||'standard',
    meta:[meta.quotationTitle,meta.quotationNo,meta.dateISO,meta.clientName,meta.projectName||meta.clientName,meta.clientBillingAddress,meta.clientGstNumber,meta.layout||'portrait',meta.tcType||'Equipment'].map(text),
    contact:quotationContactLine(meta),author:[text(meta.leadSourceName)||'Team Rido',quotationGeneratedByEmail(meta)],
    attachment:[text(payload.attach?.leadId),text(payload.attach?.leadDisplay)],
    terms:(meta.termsAndConditions||[]).map(text),
    drawing:text(meta.drawing?.fileId||meta.drawing?.imageUrl),
    items:model.items.map(row=>[text(row.itemLabel),text(row.descHtml||row.description),text(row.unit),row.qty,row.rate,text(row.itemType||'Equipment'),row.imageRemoved?'':text(row.imageUrl)]),
    summary:model.summary.map(row=>[row.label,row.pct??null,row.value]),
  });
}

export function sameQuotationPdf(a,b){
  if(!a||!b)return false;
  return quotationPdfSignature(a)===quotationPdfSignature(b);
}
