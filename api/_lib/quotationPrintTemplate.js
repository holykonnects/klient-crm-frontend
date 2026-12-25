import { SHEETS } from './crmConfig.js';
import { googleFetch } from './googleSheets.js';

// Read only the company header, printed column geometry, and footer text.
// Never send a whole reference worksheet, its catalogue, or financial details
// through the unauthenticated catalogue endpoint.
export async function getQuotationPrintTemplate(read = googleFetch) {
  const spreadsheetId = SHEETS.quotations.referenceSpreadsheetId;
  const params = new URLSearchParams({
    includeGridData: 'true',
    fields: 'sheets(properties(title),data(startRow,startColumn,columnMetadata(pixelSize),rowData(values(formattedValue))))',
  });
  ["'New Template'!E3:E8", "'New Template'!E18:L18", "'New Template'!F100"].forEach(range => params.append('ranges', range));
  const result = await read(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?${params}`);
  const data = result.sheets?.find(sheet => sheet.properties?.title === 'New Template')?.data || [];
  const header = data.find(grid => grid.startRow === 2 && grid.startColumn === 4);
  const itemGrid = data.find(grid => grid.startRow === 17 && grid.startColumn === 4);
  const footer = data.find(grid => grid.startRow === 99 && grid.startColumn === 5);
  if (!header || !itemGrid || !footer) throw new Error('Quotation print template could not be read');
  return {
    companyLines: (header.rowData || []).map(row => row.values?.[0]?.formattedValue || ''),
    columnWidths: (itemGrid.columnMetadata || []).map(column => column.pixelSize),
    signoffTemplate: footer.rowData?.[0]?.values?.[0]?.formattedValue || '',
  };
}
