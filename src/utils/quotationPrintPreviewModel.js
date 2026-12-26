import { quotationPercent } from './quotationPercent.js';
import { quotationOutputRows } from './quotationOutput.js';
import { quotationImageDisplay } from './quotationImageDisplay.js';
import { quotationContactLine } from './quotationAuthor.js';
import { quotationCommercialSummary, quotationPrintableCommercial } from './quotationCommercials.js';

// New Template prints E:L. Only G and H are combined; all other proportions
// follow the actual template. Fallback values are used before the metadata loads.
export const QUOTATION_PRINT_FONT_PT = 9;
export const QUOTATION_PRINT_MIN_ATOMIC_PT = 7;
export const DEFAULT_PRINT_COLUMNS = [47, 100, 250, 332, 69, 67, 90, 112];
export const PRINT_COLUMN_LABELS = ['S.No', 'Item', 'Item Image / Description', 'Unit', 'Quantity', 'Unit Price', 'Total Amount'];
export const DEFAULT_PRINT_COMPANY_LINES = [
  'DESAN INTERNATIONAL', 'F3 First Floor Manish Chambers', 'LSC Pkt-B',
  'Mayur Vihar- II, Delhi-110091', 'GSTIN: 07AENPB8424N1Z4', quotationContactLine(),
];

// Conservative Montserrat glyph advances, in em. A fixed-column numeric field
// is one token, not prose: fit it as a unit instead of splitting digits.
function printGlyphWidth(character) {
  if (/\s/u.test(character)) return .30;
  // Actual Montserrat bold digit advances (Fontsource units/em), plus a
  // safety margin in printFitFontSize. Rupee glyph/fallback retains reserve.
  if (/[0-9]/u.test(character)) return [.679,.392,.590,.592,.689,.595,.637,.620,.660,.637][Number(character)];
  if (character === '₹') return .64;
  if (/[.,:;]/u.test(character)) return .28;
  if (/[iIl|!']/u.test(character)) return .37;
  if (/[MW@%&]/u.test(character)) return .95;
  if (/[A-Z]/u.test(character)) return .75;
  if (/[a-z]/u.test(character)) return .62;
  return .83;
}
export const printTextWidth = text => Array.from(String(text ?? '')).reduce((width, char) => width + printGlyphWidth(char), 0);
export function printFitFontSize(text, availableWidth, fontPx, { words = false, padding = 8 } = {}) {
  const em = words ? Math.max(0, ...String(text ?? '').split(/\s+/).map(printTextWidth)) : printTextWidth(text);
  if (!em || !Number.isFinite(availableWidth) || availableWidth <= padding) return fontPx;
  return Math.min(fontPx, Math.max(1, (availableWidth - padding) / (em * 1.06)));
}

export const quotePaperWidth = layout => layout === 'landscape' ? 1123 : 794;
// Optional drawing-only block, scaled to the actual unchanged E:L widths and
// limited to a safe portion of one A4 page. Never crop or stretch the drawing.
export function quotationDrawingLayout(size, columnWidths = DEFAULT_PRINT_COLUMNS, layout = 'portrait') {
  const widths = columnWidths.length===8 && columnWidths.every(n=>Number.isFinite(n)&&n>0) ? columnWidths : DEFAULT_PRINT_COLUMNS;
  const width=widths.reduce((a,b)=>a+b,0);
  if (!size || !(size.width>0) || !(size.height>0)) return null;
  const pageWidth=(layout==='landscape'?841.89:595.28)-28.8;
  const pageHeight=(layout==='landscape'?595.28:841.89)-28.8;
  const printScale=Math.min(1,pageWidth/(width*.75));
  const maxHeight=Math.floor(pageHeight/(.75*printScale)*.43);
  const scale=Math.min((width-16)/size.width,(maxHeight-16)/size.height,2);
  const fit={width:Math.max(1,Math.floor(size.width*scale)),height:Math.max(1,Math.floor(size.height*scale))};
  return { ...fit,rowHeight:fit.height+16,totalWidth:width };
}
// The approved template remains untouched; only the generated copy and
// its matching preview gain two pixels in Item (F) and merged Description (G:H).
export function adjustedQuotationPrintColumns(columnWidths = []) {
  const base = columnWidths.length === 8 && columnWidths.every(v => Number.isFinite(v) && v > 0)
    ? columnWidths : DEFAULT_PRINT_COLUMNS;
  return base.map((width,index) => width + ([1,3].includes(index) ? 2 : 0));
}

export function printColumnPercentages(columnWidths = []) {
  const w = adjustedQuotationPrintColumns(columnWidths);
  const sum = w.reduce((a,b) => a+b, 0);
  return [w[0], w[1], w[2]+w[3], ...w.slice(4)].map(v => v/sum*100);
}

const clean = value => String(value ?? '').trim();
export function printNumber(value) {
  const amount = Number(clean(value).replace(/[,₹%\s]/g, ''));
  return Number.isFinite(amount) ? amount : 0;
}
export const printPercentLabel = (value, unit) => `${Number((quotationPercent(value, unit)*100).toFixed(2))}%`;
export const printMoney = value => `₹ ${printNumber(value).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
export const printTitle = meta => (clean(meta.quotationTitle || meta.quotationNo || meta.clientName) || 'Quotation').replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, ' ');

export function printImageUrl(value) {
  let source = clean(value);
  const formula = source.match(/^=IMAGE\(\s*"([^"]+)"/i);
  if (formula) source = formula[1];
  if (/^[-\w]{25,}$/.test(source)) return `https://drive.google.com/thumbnail?id=${encodeURIComponent(source)}&sz=w768`;
  try {
    const url = new URL(source);
    if (!/^https?:$/.test(url.protocol)) return '';
    if (['drive.google.com','docs.google.com','drive.usercontent.google.com'].includes(url.hostname)) {
      const id = url.pathname.match(/\/d\/([-\w]+)/)?.[1] || url.searchParams.get('id');
      return /^[-\w]{25,}$/.test(id || '') ? `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w768` : '';
    }
    return url.href;
  } catch { return ''; }
}

export function printPreviewModel({ quoteType = 'standard', rows = [], pricing = {}, sets, gstPct } = {}) {
  const projects = Array.isArray(sets);
  const quotePricing = projects ? {
    percentUnit: 'points',
    freightAmount: '', installationAmount: '', equipmentDiscountPct: 0, nonEquipmentDiscountPct: 0,
    equipmentGstPct: gstPct, nonEquipmentGstPct: gstPct, freightInstallGstPct: gstPct,
  } : pricing;
  const output = projects ? sets.flatMap(set => (set.items || []).map(item => ({
    ...item, displayItem: item.item, itemType: 'Equipment',
    qty: item.qtyMode === 'factor' ? printNumber(set.baseQuantity) * printNumber(item.factor) : printNumber(item.qty),
    descOverride: item.description, rateOverride: undefined,
  }))) : quotationOutputRows(rows, quotePricing);
  const items = output.map((row, i) => {
    const qty = printNumber(row.qty);
    const rate = printNumber(row.rateOverride != null && row.rateOverride !== '' ? row.rateOverride : row.rate);
    return {
      ...row, serial: i + 1, itemLabel: row.displayItem || row.libraryItem || row.itemCode || (quoteType === 'athletic' ? 'Manual athletic item' : ''),
      description: row.descOverride || row.description || row.desc || '',
      previewImage: row.imageRemoved ? '' : (quotationImageDisplay(row) || printImageUrl(row.imageUrl)), qty, rate, amount: qty * rate,
    };
  });
  const equipment = items.filter(r => r.itemType !== 'Non Equipment').reduce((s,r) => s+r.amount,0);
  const nonEquipment = items.filter(r => r.itemType === 'Non Equipment').reduce((s,r) => s+r.amount,0);
  const subTotal = equipment + nonEquipment;
  const freight = quotationPrintableCommercial(quotationCommercialSummary(items, 'freight'), 'Freight', quotePricing.freightAmount);
  const installation = quotationPrintableCommercial(quotationCommercialSummary(items, 'installation'), 'Installation', quotePricing.installationAmount);
  const numericCharge = value => typeof value === 'number' ? value : 0;
  const freightInstall = numericCharge(freight.value) + numericCharge(installation.value);
  const nonEquipmentDiscount = nonEquipment * quotationPercent(quotePricing.nonEquipmentDiscountPct, quotePricing.percentUnit);
  const equipmentDiscount = equipment * quotationPercent(quotePricing.equipmentDiscountPct, quotePricing.percentUnit);
  const nonEquipmentGst = (nonEquipment - nonEquipmentDiscount) * quotationPercent(quotePricing.nonEquipmentGstPct, quotePricing.percentUnit);
  const equipmentGst = (equipment - equipmentDiscount) * quotationPercent(quotePricing.equipmentGstPct, quotePricing.percentUnit);
  const freightGst = freightInstall * quotationPercent(quotePricing.freightInstallGstPct, quotePricing.percentUnit);
  const grand = Math.ceil(subTotal + freightInstall + nonEquipmentGst + equipmentGst + freightGst - nonEquipmentDiscount - equipmentDiscount);
  return {
    items, grand, summary: [
      { label: 'Total Amount (Pre Tax)', value: subTotal, subtotal: true },
      freight, installation,
      { label: 'Non Equipment Discount %', pct: printPercentLabel(quotePricing.nonEquipmentDiscountPct, quotePricing.percentUnit), value: nonEquipmentDiscount },
      { label: 'Equipment Discount %', pct: printPercentLabel(quotePricing.equipmentDiscountPct, quotePricing.percentUnit), value: equipmentDiscount },
      { label: 'GST (Non Equipment) @', pct: printPercentLabel(quotePricing.nonEquipmentGstPct, quotePricing.percentUnit), value: nonEquipmentGst },
      { label: 'GST (Equipment) @', pct: printPercentLabel(quotePricing.equipmentGstPct, quotePricing.percentUnit), value: equipmentGst },
      { label: 'GST (Freight)', pct: printPercentLabel(quotePricing.freightInstallGstPct, quotePricing.percentUnit), value: freightGst },
      { label: 'Grand Total (Round off)', value: grand, grand: true },
    ],
  };
}
