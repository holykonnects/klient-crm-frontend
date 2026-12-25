// Format the printed/visible quantity without altering the stored measurement or price calculation.
const quantityFormatter = new Intl.NumberFormat('en-US', { useGrouping: false, maximumFractionDigits: 2 });
export const QUOTATION_QUANTITY_FORMAT = '0.##';
export function formatQuotationQuantity(value) {
  if (value == null || String(value).trim() === '') return '';
  const qty = Number(String(value).replace(/,/g, ''));
  if (!Number.isFinite(qty)) return '';
  return quantityFormatter.format(qty === 0 ? 0 : qty);
}
// Numeric state is generated or restored; preserve strings while the user is typing.
export function quotationQuantityInput(value) {
  return typeof value === 'number' ? formatQuotationQuantity(value) : value;
}
