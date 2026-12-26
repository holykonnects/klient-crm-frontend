import { sortQuotationOptions } from '../utils/quotationOptionSort';
import React, { useEffect, useState } from 'react';
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, MenuItem, Select, Tooltip, Typography } from '@mui/material';
import AddCircleOutline from '@mui/icons-material/AddCircleOutline';
import DeleteOutline from '@mui/icons-material/DeleteOutline';
import EditOutlined from '@mui/icons-material/EditOutlined';
import RestartAlt from '@mui/icons-material/RestartAlt';
import '@fontsource/montserrat/700.css';
import QuotationRichTextEditor from './QuotationRichTextEditor';
import { updateQuotationDescriptionDraft } from '../utils/quotationDescriptionDraft';
import { isExportableQuotationRow } from './athleticRateLibrary';
import { quotationGeneratedByEmail, quotationContactLine } from '../utils/quotationAuthor';
import { formatQuotationQuantity } from '../utils/quotationQuantity';
import { quotationImageDisplay } from '../utils/quotationImageDisplay';
import { quotationDrawingLayout, adjustedQuotationPrintColumns, printColumnPercentages, printPreviewModel, printMoney, printTitle, printFitFontSize, quotePaperWidth, PRINT_COLUMN_LABELS, DEFAULT_PRINT_COMPANY_LINES, QUOTATION_PRINT_FONT_PT, QUOTATION_PRINT_MIN_ATOMIC_PT } from '../utils/quotationPrintPreviewModel';
import './quotation-print-preview.css';

function displayDate(value) {
  if (!value) return '';
  const [year, month, day] = String(value).split('-');
  return year && month && day ? `${day}/${month}/${year}` : value;
}

function safeRichHtml(value, fallback) {
  const html = String(value || '').trim();
  if (!html) return String(fallback || '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[character]));
  return html
    .replace(/<(?!\/?(?:p|br|strong|b|em|i|u|ul|ol|li)\b)[^>]*>/gi, '')
    .replace(/<(\/?(?:p|br|strong|b|em|i|u|ul|ol|li))\b[^>]*>/gi, '<$1>');
}

function richEditorValue(value) {
  const text = String(value || '');
  if (/<\/?(?:p|br|strong|b|em|i|u|ul|ol|li)\b/i.test(text)) return text;
  return text.split(/\r?\n/).map(line => `<p>${line.replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[character])) || '<br>'}</p>`).join('');
}

const cell = {
  borderRight: '1px solid #b8c4d4',
  borderBottom: '1px solid #b8c4d4',
  px: 1,
  py: 0.75,
  minHeight: 34,
  fontSize: '0.72rem',
  color: '#172033',
  overflowWrap: 'anywhere',
};

function TermsPreview({
  terms = [],
  termsType,
  termTypes = [],
  onTermsTypeChange,
  onTermChange,
  onTermAdd,
  onTermRemove,
  onTermsReset,
}) {
  const [editor, setEditor] = useState(null);
  return <Box sx={{ borderTop: '1px solid #9aa9bc' }}>
    <Box sx={{
      ...cell,
      bgcolor: '#dce9f8',
      color: '#163f76',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 1,
      flexWrap: 'wrap',
    }}>
      <Typography sx={{ fontWeight: 800, fontSize: '0.78rem' }}>Terms &amp; Conditions</Typography>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
        <Select
          size="small"
          value={termsType || ''}
          onChange={event => onTermsTypeChange?.(event.target.value)}
          aria-label="Terms and conditions type"
          sx={{ minWidth: 140, height: 32, bgcolor: '#fff', fontSize: '0.72rem' }}
        >
          {sortQuotationOptions(termTypes).map(type => <MenuItem key={type} value={type}>{type}</MenuItem>)}
        </Select>
        <Tooltip title="Restore master terms">
          <span><IconButton size="small" onClick={onTermsReset} disabled={!onTermsReset} aria-label="Restore master terms"><RestartAlt fontSize="small" /></IconButton></span>
        </Tooltip>
        <Button size="small" startIcon={<AddCircleOutline />} onClick={onTermAdd} disabled={!onTermAdd}>Add term</Button>
      </Box>
    </Box>
    {terms.map((term, index) => <Box key={index} sx={{ display: 'grid', gridTemplateColumns: '46px 1fr 42px', alignItems: 'stretch' }}>
      <Box sx={{ ...cell, textAlign: 'center', fontWeight: 700 }}>{index + 1}</Box>
      <Box sx={{ ...cell, p: 0.5 }}>
        <Box
          role="button"
          tabIndex={0}
          onClick={() => setEditor({ index, value: richEditorValue(term) })}
          onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') setEditor({ index, value: richEditorValue(term) }); }}
          sx={{
            position: 'relative', minHeight: 58, cursor: 'text', border: '1px solid #cbd5e1',
            borderRadius: 1, bgcolor: '#fff', px: 1, py: 0.75, pr: 4,
            '&:hover': { borderColor: '#64748b', bgcolor: '#fbfdff' },
          }}
        >
          <Box className="quotation-preview-rich-text" sx={{ fontSize: '0.72rem', lineHeight: 1.5, color: term ? '#172033' : '#94a3b8' }}
            dangerouslySetInnerHTML={{ __html: term ? safeRichHtml(term, term) : 'Add term text' }} />
          <Tooltip title="Edit and format term"><IconButton size="small" sx={{ position: 'absolute', top: 4, right: 4 }}><EditOutlined fontSize="small" /></IconButton></Tooltip>
        </Box>
      </Box>
      <Box sx={{ ...cell, display: 'flex', alignItems: 'center', justifyContent: 'center', px: 0.25 }}>
        <Tooltip title="Remove term">
          <span><IconButton size="small" color="error" onClick={() => onTermRemove?.(index)} disabled={!onTermRemove} aria-label={`Remove term ${index + 1}`}><DeleteOutline fontSize="small" /></IconButton></span>
        </Tooltip>
      </Box>
    </Box>)}
    {!terms.length && <Box sx={{ ...cell, py: 2, textAlign: 'center', color: '#64748b' }}>
      No {termsType || 'selected'} terms. Use Add term to create one for this quotation.
    </Box>}
    <Dialog open={Boolean(editor)} onClose={(event, reason) => { if (reason !== 'backdropClick') setEditor(null); }} maxWidth="md" fullWidth disableEscapeKeyDown>
      <DialogTitle>Format Term &amp; Condition</DialogTitle>
      <DialogContent dividers>
        {editor && <QuotationRichTextEditor value={editor.value || ''} onChange={value => setEditor(current => updateQuotationDescriptionDraft(current, value))} placeholder="Enter the term or condition" />}
      </DialogContent>
      <DialogActions>
        <Button onClick={() => setEditor(null)}>Cancel</Button>
        <Button variant="contained" onClick={() => {
          onTermChange?.(editor.index, editor.value);
          setEditor(null);
        }}>Apply</Button>
      </DialogActions>
    </Dialog>
  </Box>;
}

export const QuotationTermsPreview = TermsPreview;

function PreviewHeader({ meta, template }) {
  const company = template?.companyLines?.length === 6 ? template.companyLines : DEFAULT_PRINT_COMPANY_LINES;
  const lines = [...company];
  lines[5] = quotationContactLine(meta);
  return <>
    <tr><td colSpan={7} className="quote-print-brand"><img src="/assets/quotation-letterhead.webp" alt="Desan International — Indo-Dutch Collaboration" /></td></tr>
    {lines.map((line, i) => <tr key={i} className="quote-print-header-line"><td colSpan={7}>{line}</td></tr>)}
    <tr className="quote-print-header-line"><td colSpan={7}>Dated: {displayDate(meta.dateISO)}</td></tr>
    <tr className="quote-print-header-line"><td colSpan={7}>Refrence Number:{meta.quotationNo || ''}</td></tr>
    {[
      ['To', meta.clientName], ['Company Name', meta.projectName || meta.clientName],
      ['Client Billing Address', meta.clientBillingAddress], ['Client GST Number', meta.clientGstNumber],
    ].map(([label, value]) => <tr key={label} className="quote-print-header-line">
      <td colSpan={2}>{label}</td><td colSpan={5}>{value || ''}</td>
    </tr>)}
    <tr><td colSpan={7} className="quote-print-title">{printTitle(meta)}</td></tr>
  </>;
}

function PrintPhoto({ src, label }) {
  const [failed, setFailed] = useState(false);
  return <td className="quote-print-photo">
    {failed ? <span className="quote-print-photo-error">Image unavailable in live preview</span> :
      <img src={src} alt={label || 'Quotation item'} onError={() => setFailed(true)} />}
  </td>;
}

function PrintDrawing({drawing,template,layout,innerWidth}) {
  const [size,setSize]=useState(null),[failed,setFailed]=useState(false);
  const src=quotationImageDisplay(drawing);
  const frame=quotationDrawingLayout(size,adjustedQuotationPrintColumns(template?.columnWidths),layout);
  const scale=frame?innerWidth/frame.totalWidth:1;
  return <tr className="quote-print-drawing"><td colSpan={7} aria-label="Quotation drawing">
    {failed||!src?<span className="quote-print-photo-error">Drawing unavailable. Replace the drawing before exporting.</span>:
      <img src={src} alt={drawing.imageName||"Quotation drawing"} onLoad={event=>setSize({width:event.currentTarget.naturalWidth,height:event.currentTarget.naturalHeight})} onError={()=>setFailed(true)}
        style={frame?{width:frame.width*scale,height:frame.height*scale,margin:`${8*scale}px auto`}:{maxHeight:320,maxWidth:"100%"}}/>}
  </td></tr>;
}

function PrintItems({ items, fit }) {
  return <>
    <tr className="quote-print-column-head">{PRINT_COLUMN_LABELS.map((label, column) => <th key={label} scope="col" style={fit(label, column, true)}>{label}</th>)}</tr>
    {!items.length && <tr><td colSpan={7} className="quote-print-empty">Select an item to populate the quotation output.</td></tr>}
    {items.map((item, index) => {
      const photo = Boolean(item.previewImage);
      const span = photo ? 2 : 1;
      const details = <td className="quote-print-description quotation-preview-rich-text"
        dangerouslySetInnerHTML={{ __html: safeRichHtml(item.descHtml, item.description) }} />;
      return <React.Fragment key={`${item.itemCode || item.itemLabel}-${index}`}>
        <tr className="quote-print-item">
          <td rowSpan={span} className="quote-print-item-number quote-print-atomic" style={fit(item.serial, 0)}>{item.serial}</td>
          <td rowSpan={span} className="quote-print-item-name" style={fit(item.itemLabel, 1, true)}>{item.itemLabel}</td>
          {photo ? <PrintPhoto key={item.previewImage} src={item.previewImage} label={item.itemLabel} /> : details}
          <td rowSpan={span} className="quote-print-item-unit">{item.unit || ''}</td>
          <td rowSpan={span} className="quote-print-item-qty quote-print-atomic" style={fit(formatQuotationQuantity(item.qty), 4)}>{formatQuotationQuantity(item.qty)}</td>
          <td rowSpan={span} className="quote-print-item-money quote-print-atomic" style={fit(printMoney(item.rate), 5)}>{printMoney(item.rate)}</td>
          <td rowSpan={span} className="quote-print-item-money quote-print-atomic" style={fit(printMoney(item.amount), 6)}>{printMoney(item.amount)}</td>
        </tr>
        {photo && <tr className="quote-print-item">{details}</tr>}
      </React.Fragment>;
    })}
  </>;
}

function PrintSummary({ summary, fit }) {
  return summary.map((row, i) => <tr key={i} className={`quote-print-summary ${row.grand ? 'quote-print-grand' : ''}`}>
    <td colSpan={row.pct == null ? 6 : 5} className={`${row.subtotal ? 'quote-print-subtotal' : ''} ${row.label.startsWith('Freight') ? 'quote-print-freight' : ''}`}>{row.label}</td>
    {row.pct != null && <td className="quote-print-summary-value quote-print-atomic" style={fit(row.pct, 5)}>{row.pct}</td>}
    <td className={`quote-print-summary-value ${typeof row.value === 'number' ? 'quote-print-atomic' : ''}`}
      style={typeof row.value === 'number' ? fit(printMoney(row.value), 6) : undefined}>{typeof row.value === 'number' ? printMoney(row.value) : row.value}</td>
  </tr>);
}

function PrintFooter({ meta, template }) {
  const footer = String(template?.signoffTemplate || '');
  const match = /(?:warm|best)\s+regards\s*[,,:]?/i.exec(footer);
  const before = match ? footer.slice(0, match.index) : footer;
  const email = quotationGeneratedByEmail(meta);
  return <>
    <tr><td colSpan={7} className="quote-print-signoff">
      {before && <div>{before.trimEnd()}</div>}
      {before && <br />}
      <div>Warm Regards,<br />{meta.leadSourceName || 'Team Rido'}{email && <><br />{email}</>}</div>
    </td></tr>
    <tr><td colSpan={7} className="quote-print-brand"><img src="/assets/quotation-footer.webp" alt="Desan International and Rido Sports accreditation and contact footer" /></td></tr>
  </>;
}

function termIsPopulated(term) {
  return String(term || '').replace(/<[^>]*>/g, '').replace(/&nbsp;|&#160;/gi, ' ').trim() !== '';
}

export default function QuotationSheetPreview({
  quoteType = 'standard', meta = {}, rows = [], pricing = {}, sets, gstPct,
  terms = [], termsType, termTypes = [], onTermsTypeChange, onTermChange, onTermAdd, onTermRemove, onTermsReset,
  printTemplate,
}) {
  const [template, setTemplate] = useState(printTemplate || null);
  const [templateError, setTemplateError] = useState(false);
  const [manageTerms, setManageTerms] = useState(false);
  const [termEditor, setTermEditor] = useState(null);
  useEffect(() => {
    if (printTemplate) { setTemplate(printTemplate); setTemplateError(false); return undefined; }
    const controller = new AbortController();
    fetch('/api/quotations?action=getPrintTemplate', { credentials: 'same-origin', cache: 'no-store', signal: controller.signal })
      .then(async response => {
        const body = await response.json();
        if (!response.ok || !body.ok || !body.data) throw new Error('Print template unavailable');
        setTemplate(body.data); setTemplateError(false);
      })
      .catch(error => { if (error.name !== 'AbortError') setTemplateError(true); });
    return () => controller.abort();
  }, [printTemplate]);

  const exportable = rows.filter(row => isExportableQuotationRow(row, quoteType));
  const model = printPreviewModel({ quoteType, rows: exportable, pricing, sets, gstPct });
  const widths = printColumnPercentages(template?.columnWidths);
  const innerWidth = quotePaperWidth(meta.layout) - 38.4;
  const fit = (value, column, words = false) => {
    const fitted = printFitFontSize(value, widths[column] * innerWidth / 100, QUOTATION_PRINT_FONT_PT * 4 / 3, { words, padding: 8 });
    const minimum = QUOTATION_PRINT_MIN_ATOMIC_PT * 4 / 3;
    return { fontSize: `${Math.max(minimum, fitted)}px`, ...(fitted < minimum ? { whiteSpace: 'normal', overflowWrap: 'break-word' } : {}) };
  };
  const printedTerms = terms.map((term, index) => ({ term, index })).filter(({ term }) => termIsPopulated(term));
  const canEditTerms = Boolean(onTermChange || onTermAdd || onTermRemove || onTermsTypeChange);
  return <>
    {canEditTerms && <Box className="quote-print-controls">
      <Button size="small" onClick={() => setManageTerms(true)} startIcon={<EditOutlined fontSize="small" />}>Manage terms &amp; conditions</Button>
      {!template && !templateError && <Typography role="status" sx={{ fontSize: '0.72rem', color: '#64748b' }}>Loading original template details…</Typography>}
      {templateError && <Typography role="status" sx={{ fontSize: '0.72rem', color: '#92400e' }}>Template details unavailable; sign in again to see the complete footer.</Typography>}
    </Box>}
    <div className={`quote-print-paper ${meta.layout === 'landscape' ? 'quote-print-landscape' : ''}`} style={{ "--quote-print-font-size": `${QUOTATION_PRINT_FONT_PT * 4 / 3}px` }} aria-label="Quotation print layout preview">
      <table className="quote-print-table" aria-label="Printable quotation">
        <colgroup>{widths.map((width, index) => <col key={index} style={{ width: `${width}%` }} />)}</colgroup>
        <tbody>
          <PreviewHeader meta={meta} template={template} />
          {meta.drawing&&<PrintDrawing key={meta.drawing.imageUrl} drawing={meta.drawing} template={template} layout={meta.layout} innerWidth={innerWidth}/>}
          <PrintItems items={model.items} fit={fit} />
          <PrintSummary summary={model.summary} fit={fit} />
          {printedTerms.map(({ term, index }, serial) => <tr key={index} className="quote-print-term">
            <td>{serial + 1}</td>
            <td colSpan={6} className="quotation-preview-rich-text">
              {onTermChange ? <button className="quote-print-term-button" type="button" onClick={() => setTermEditor({ index, value: richEditorValue(term) })}
                aria-label={`Edit term ${serial + 1}`} dangerouslySetInnerHTML={{ __html: safeRichHtml(term, term) }} /> :
                <div dangerouslySetInnerHTML={{ __html: safeRichHtml(term, term) }} />}
            </td>
          </tr>)}
          <PrintFooter meta={meta} template={template} />
        </tbody>
      </table>
    </div>
    <Dialog open={manageTerms} onClose={() => setManageTerms(false)} fullWidth maxWidth="md">
      <DialogTitle>Terms &amp; Conditions</DialogTitle>
      <DialogContent dividers><TermsPreview terms={terms} termsType={termsType} termTypes={termTypes} onTermsTypeChange={onTermsTypeChange}
        onTermChange={onTermChange} onTermAdd={onTermAdd} onTermRemove={onTermRemove} onTermsReset={onTermsReset} /></DialogContent>
      <DialogActions><Button onClick={() => setManageTerms(false)}>Done</Button></DialogActions>
    </Dialog>
    <Dialog open={Boolean(termEditor)} onClose={(event, reason) => { if (reason !== 'backdropClick') setTermEditor(null); }} maxWidth="md" fullWidth disableEscapeKeyDown>
      <DialogTitle>Format Term &amp; Condition</DialogTitle>
      <DialogContent dividers>{termEditor && <QuotationRichTextEditor value={termEditor.value || ''}
        onChange={value => setTermEditor(current => updateQuotationDescriptionDraft(current, value))} placeholder="Enter the term or condition" />}</DialogContent>
      <DialogActions><Button onClick={() => setTermEditor(null)}>Cancel</Button><Button variant="contained" onClick={() => {
        onTermChange?.(termEditor.index, termEditor.value); setTermEditor(null);
      }}>Apply</Button></DialogActions>
    </Dialog>
  </>;
}
