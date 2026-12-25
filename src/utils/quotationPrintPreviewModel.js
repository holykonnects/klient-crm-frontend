import { quotationOutputRows } from './quotationOutput.js';
import { quotationImageDisplay } from './quotationImageDisplay.js';
import { quotationCommercialSummary, quotationPrintableCommercial } from './quotationCommercials.js';

// New Template prints E:L. Only G and H are combined; all other proportions
// follow the actual template. Fallback values are used before the metadata loads.
export const QUOTATION_PRINT_FONT_PT = 9;
export const DEFAULT_PRINT_COLUMNS = [47, 100, 250, 332, 69, 67, 90, 112];
export const PRINT_COLUMN_LABELS = ['S.No', 'Item', 'Item Image / Description', 'Unit', 'Quantity', 'Unit Price', 'Total Amount'];
export const DEFAULT_PRINT_COMPANY_LINES = [
  'DESAN INTERNATIONAL', 'F3 First Floor Manish Chambers', 'LSC Pkt-B',
  'Mayur Vihar- II, Delhi-110091', 'GSTIN: 07AENPB8424N1Z4', 'Email ID: nisha@ridosports.com',
];

export const quotePaperWidth = layout => layout === 'landscape' ? 1123 : 794;
export function printColumnPercentages(columnWidths = []) {
  const w = columnWidths.length === 8 && columnWidths.every(v => Number.isFinite(v) && v > 0)
    ? columnWidths : DEFAULT_PRINT_COLUMNS;
  const sum = w.reduce((a,b) => a+b, 0);
  return [w[0], w[1], w[2]+w[3], ...w.slice(4)].map(v => v/sum*100);
}

const clean = value => String(value ?? '').trim();
export function printNumber(value) {
  const amount = Number(clean(value).replace(/[,₹%\s]/g, ''));
  return Number.isFinite(amount) ? amount : 0;
}
const percent = value => { const n = printNumber(value); return n > 1 ? n / 100 : n; };
export const printPercentLabel = value => `${Number((percent(value)*100).toFixed(2))}%`;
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
  const nonEquipmentDiscount = nonEquipment * percent(quotePricing.nonEquipmentDiscountPct);
  const equipmentDiscount = equipment * percent(quotePricing.equipmentDiscountPct);
  const nonEquipmentGst = (nonEquipment - nonEquipmentDiscount) * percent(quotePricing.nonEquipmentGstPct);
  const equipmentGst = (equipment - equipmentDiscount) * percent(quotePricing.equipmentGstPct);
  const freightGst = freightInstall * percent(quotePricing.freightInstallGstPct);
  const grand = Math.ceil(subTotal + freightInstall + nonEquipmentGst + equipmentGst + freightGst - nonEquipmentDiscount - equipmentDiscount);
  return {
    items, grand, summary: [
      { label: 'Total Amount (Pre Tax)', value: subTotal, subtotal: true },
      freight, installation,
      { label: 'Non Equipment Discount %', pct: printPercentLabel(quotePricing.nonEquipmentDiscountPct), value: nonEquipmentDiscount },
      { label: 'Equipment Discount %', pct: printPercentLabel(quotePricing.equipmentDiscountPct), value: equipmentDiscount },
      { label: 'GST (Non Equipment) @', pct: printPercentLabel(quotePricing.nonEquipmentGstPct), value: nonEquipmentGst },
      { label: 'GST (Equipment) @', pct: printPercentLabel(quotePricing.equipmentGstPct), value: equipmentGst },
      { label: 'GST (Freight)', pct: printPercentLabel(quotePricing.freightInstallGstPct), value: freightGst },
      { label: 'Grand Total (Round off)', value: grand, grand: true },
    ],
  };
}
