import { DRIVE_FOLDERS, SHEETS } from "./crmConfig.js";
import {
  driveCopyFile, getDriveAuthSubjects, googleFetch, uploadDriveFileDetails,
} from "./googleSheets.js";
import { createSignedToken } from "./sessionAuth.js";
import { QUOTATION_CURRENCY_FORMAT } from "./quotationCurrency.js";
import { downloadQuotationImage, quotationImageReference } from "./quotationImages.js";
import { quotationChargeAmount, quotationCommercialLabel, quotationCommercialSummary, quotationPrintableCommercial } from "../../src/utils/quotationCommercials.js";
import { quotationOutputRows } from "../../src/utils/quotationOutput.js";
import { quotationSignoffText } from "./quotationSignoff.js";
import { renderQuotationPrint, printMoney } from "./quotationPrintLayout.js";
import { createQuotationExportReceipt, readQuotationExportReceipt } from "./quotationExportReceipt.js";

const BLUE = "#163f76";
const LIGHT_BLUE = "#dce9f8";
const BORDER = "#b8c4d4";
const TEXT = "#172033";

function clean(value) { return String(value ?? "").trim(); }
function number(value) {
  const parsed = Number(clean(value).replace(/[,₹%\s]/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
}
function money(value) { return `Rs. ${number(value).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`; }
function plainText(value) {
  return clean(value)
    .replace(/<\s*br\s*\/?>/gi, "\n").replace(/<\s*li\b[^>]*>/gi, "- ")
    .replace(/<\/(?:p|div|li)>/gi, "\n").replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">").replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
    .replace(/\n{3,}/g, "\n\n").trim();
}
function safeFileName(value) {
  return (clean(value) || "Quotation").replace(/[\\/:*?"<>|]/g, "-").replace(/\s+/g, " ");
}
function decodeHtml(value) {
  return String(value ?? "").replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">").replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'");
}
export function quotationLineDescription(item = {}) {
  return plainText(item.descHtml || item.descOverride || item.description || item.desc);
}
export async function buildQuotationPdf(payload = {}, { details, download } = {}) {
  const items = templateItems(payload);
  const pricing = templatePricing(payload);
  const calculatedDetails = details || { totals: calculatePrintableTotals(items, pricing) };
  return renderQuotationPrint({ payload, items, details: calculatedDetails, richCell: templateRichCell, download });
}

export async function buildLegacyQuotationPdfToDrive(payload = {}) {
  const pdf = await buildQuotationPdf(payload);
  const meta = payload.meta || {};
  const fileName = `${safeFileName(meta.quotationTitle || meta.quotationNo || meta.clientName)}.pdf`;
  const uploaded = await uploadDriveFileDetails({ name: fileName, label: fileName, type: "application/pdf", base64: pdf.toString("base64") }, DRIVE_FOLDERS.quotationExports, "QUOTATION");
  return { ok: true, pdfFileId: uploaded.id, pdfFileName: fileName, pdfUrl: uploaded.webViewLink, workingCopyUrl: "" };
}

const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive";
const SHEETS_SCOPE = "https://www.googleapis.com/auth/spreadsheets";
const TEMPLATE_SHEET = "New Template";
const ITEMS_START_ROW = 18;
const ITEMS_END_ROW = 70;

function templateRange(a1) { return `'${TEMPLATE_SHEET}'!${a1}`; }
function templatePercent(value) {
  const numeric = number(value);
  return numeric > 1 ? numeric / 100 : numeric;
}
function templateDate(value) {
  const [year, month, day] = clean(value).split("-");
  return year && month && day ? `${day}/${month}/${year}` : clean(value);
}
function publicAppUrl() {
  const configured = clean(
    process.env.PUBLIC_APP_URL || (process.env.VERCEL_ENV === "preview" ? process.env.VERCEL_URL : "") || process.env.VERCEL_PROJECT_PRODUCTION_URL || "https://crm.klientkonnect.com",
  ).replace(/\/+$/g, "");
  return /^https?:\/\//i.test(configured) ? configured : `https://${configured}`;
}
function quotationImageProxyUrl(fileId) {
  if (!fileId) return "";
  const token = createSignedToken({ type: "quotation-image", fileId });
  return `${publicAppUrl()}/api/quotation-image?token=${encodeURIComponent(token)}`;
}
function templateImageFormula(value, options = {}) {
  const reference = quotationImageReference(value);
  if (!reference) return "";
  const source = reference.fileId ? (options.proxyUrl || quotationImageProxyUrl(reference.fileId)) : reference.url;
  if (!source || /(?:^|\/)drive\.google\.com(?:\/|$)/i.test(source)) return "";
  return `=IMAGE("${source.replace(/"/g, '""')}",1)`;
}
function templateItems(payload) {
  if (payload.quoteType !== "project-set") return quotationOutputRows(payload.items || [], payload.pricing);
  return (payload.setQuotation?.sets || []).flatMap((set) => (set.items || []).map((item) => ({
    category: clean(set.title), subCategory: "Project BOQ", itemCode: clean(item.item),
    displayItem: clean(item.item), descOverride: clean(item.description), descHtml: item.descHtml,
    freight: item.freight, installation: item.installation, unit: item.unit,
    qty: item.qty, rate: item.rate, itemType: "Equipment", imageUrl: item.imageUrl,
  })));
}
function templatePricing(payload) {
  if (payload.quoteType !== "project-set") return payload.pricing || {};
  const gst = payload.setQuotation?.gstPct || 0;
  return {
    freightAmount: "", installationAmount: "", equipmentDiscountPct: 0, nonEquipmentDiscountPct: 0,
    equipmentGstPct: gst, nonEquipmentGstPct: gst, freightInstallGstPct: gst,
  };
}

function templateCommercials(items, pricing, field) {
  const summary = quotationCommercialSummary(items, field);
  const globalValue = pricing[`${field}Amount`];
  return quotationPrintableCommercial(summary, quotationCommercialLabel(field === 'freight' ? 'Freight' : 'Installation', summary), globalValue);
}
function calculatePrintableTotals(items, pricing) {
  const rate = row => row.rateOverride !== undefined && row.rateOverride !== '' ? number(row.rateOverride) : number(row.rate);
  const amount = row => number(row.qty) * rate(row);
  const nonEquipment = items.filter(row => clean(row.itemType).toLowerCase()==='non equipment').reduce((sum,row)=>sum+amount(row),0);
  const equipment = items.reduce((sum,row)=>sum+amount(row),0)-nonEquipment;
  const nonDiscount = nonEquipment * templatePercent(pricing.nonEquipmentDiscountPct);
  const equipmentDiscount = equipment * templatePercent(pricing.equipmentDiscountPct);
  const nonGst = (nonEquipment-nonDiscount) * templatePercent(pricing.nonEquipmentGstPct);
  const equipmentGst = (equipment-equipmentDiscount) * templatePercent(pricing.equipmentGstPct);
  const freight = templateCommercials(items,pricing,'freight'), installation = templateCommercials(items,pricing,'installation');
  const freightCharge = quotationChargeAmount(pricing.freightAmount)+quotationCommercialSummary(items,'freight').amount;
  const installCharge = quotationChargeAmount(pricing.installationAmount)+quotationCommercialSummary(items,'installation').amount;
  const freightGst = (freightCharge+installCharge)*templatePercent(pricing.freightInstallGstPct);
  const display = value => typeof value==='number' ? printMoney(value) : value;
  const percent = value => (100*templatePercent(value))+'%';
  return [['Total Amount (Pre Tax)','',printMoney(nonEquipment+equipment)],
    [freight.label,'',display(freight.value)],[installation.label,'',display(installation.value)],
    ['Non Equipment Discount',percent(pricing.nonEquipmentDiscountPct),printMoney(nonDiscount)],
    ['Equipment Discount',percent(pricing.equipmentDiscountPct),printMoney(equipmentDiscount)],
    ['GST (Non Equipment)',percent(pricing.nonEquipmentGstPct),printMoney(nonGst)],
    ['GST (Equipment)',percent(pricing.equipmentGstPct),printMoney(equipmentGst)],
    ['GST (Freight + Installation)',percent(pricing.freightInstallGstPct),printMoney(freightGst)],
    ['Grand Total (Round off)','',printMoney(Math.ceil(equipment+nonEquipment-nonDiscount-equipmentDiscount+nonGst+equipmentGst+freightCharge+installCharge+freightGst))]];
}

function templateRichCell(html, fallback) {
  const source = clean(html) || clean(fallback).replace(/\n/g, "<br>");
  const tokens = source.match(/<[^>]+>|[^<]+/g) || [];
  const active = { bold: false, italic: false, underline: false };
  const runs = [];
  let text = "";
  const append = (value, format = active) => {
    const decoded = decodeHtml(value);
    if (!decoded) return;
    const next = { bold: Boolean(format.bold), italic: Boolean(format.italic), underline: Boolean(format.underline) };
    const previous = runs.at(-1)?.format || {};
    if (!runs.length || previous.bold !== next.bold || previous.italic !== next.italic || previous.underline !== next.underline) {
      runs.push({ startIndex: text.length, format: next });
    }
    text += decoded;
  };
  const newline = () => { if (text && !text.endsWith("\n")) append("\n"); };
  tokens.forEach((token) => {
    if (!token.startsWith("<")) return append(token);
    const tag = token.toLowerCase().replace(/[<>]/g, "").trim().split(/\s+/)[0];
    if (["br", "br/", "/p", "/div", "/li"].includes(tag)) newline();
    else if (tag === "li") { newline(); append("- "); }
    else if (["strong", "b"].includes(tag)) active.bold = true;
    else if (["/strong", "/b"].includes(tag)) active.bold = false;
    else if (["em", "i"].includes(tag)) active.italic = true;
    else if (["/em", "/i"].includes(tag)) active.italic = false;
    else if (tag === "u") active.underline = true;
    else if (tag === "/u") active.underline = false;
  });
  text = text.trim();
  return { userEnteredValue: { stringValue: text }, textFormatRuns: runs.filter((run) => run.startIndex < text.length) };
}
export const templatePrintColumnWidths = layout => layout === 'landscape'
  ? [43,150,125,415,58,72,91,98] : [34,101,83,210,44,55,88,102];

function templateDescriptionLayout(item = {}, layout='portrait') {
  const text = templateRichCell(item.descHtml,item.descOverride||item.description||item.desc).userEnteredValue.stringValue;
  const fontSize=11, columns=templatePrintColumnWidths(layout), charactersPerLine=Math.max(12,Math.floor((columns[3]-16)/7.3));
  const count = value => clean(value).split('\n').reduce((sum,line)=>sum+Math.max(1,Math.ceil(line.length/charactersPerLine)),0);
  const wrappedLines=count(text);
  const itemLines=Math.max(1,Math.ceil(clean(item.displayItem||item.libraryItem||item.itemCode).length/Math.max(8,Math.floor((columns[1]-12)/7))));
  const imageHeight=quotationImageReference(item.imageUrl)?Math.max(104,Math.min(columns[2]+24,145)):0;
  return {fontSize,height:Math.min(2000,Math.max(38,imageHeight,Math.ceil(18+Math.max(wrappedLines,itemLines)*17))),wrappedLines};
}
function templateItemRowHeight(item = {},layout='portrait') {return templateDescriptionLayout(item,layout).height;}
async function copyNewTemplate(name) {
  const errors = [];
  for (const subject of getDriveAuthSubjects()) {
    const auth = { scopes: [DRIVE_SCOPE, SHEETS_SCOPE], subject };
    try {
      const copy = await driveCopyFile(SHEETS.quotations.referenceSpreadsheetId, {
        name,
        parents: [DRIVE_FOLDERS.quotationWorkingCopies],
      }, auth);
      return { copy, auth };
    } catch (error) { errors.push(error.message || String(error)); }
  }
  throw new Error(`Editable New Template copy could not be created: ${errors.at(-1) || "Google Drive access failed"}`);
}
async function populateNewTemplate(spreadsheetId, auth, payload) {
  const metadata = await googleFetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?fields=sheets.properties(sheetId,title)`, {}, auth);
  const sheet = (metadata.sheets || []).map((entry) => entry.properties).find((entry) => entry?.title === TEMPLATE_SHEET);
  if (!sheet) throw new Error(`${TEMPLATE_SHEET} was not found in the editable quotation copy`);
  await googleFetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ requests: [{ updateSpreadsheetProperties: {
      properties: { importFunctionsExternalUrlAccessAllowed: true },
      fields: "importFunctionsExternalUrlAccessAllowed",
    } }] }),
  }, auth);
  const items = templateItems(payload);
  if (items.length > ITEMS_END_ROW - ITEMS_START_ROW + 1) throw new Error("The editable quotation template supports 53 line items. Split the quotation before export; no items were discarded.");
  if (!items.length) throw new Error("Add at least one complete quotation item before exporting");
  const meta = payload.meta || {};
  const pricing = templatePricing(payload);
  const freight = templateCommercials(items, pricing, "freight");
  const installation = templateCommercials(items, pricing, "installation");
  const data = [
    ["G11", meta.clientName], ["G12", meta.projectName || meta.clientName],
    ["E10", meta.quotationNo ? `Refrence Number:${meta.quotationNo}` : "Refrence Number:"],
    ["E9", `Dated: ${templateDate(meta.dateISO)}`], ["C14", meta.tcType || "Equipment"],
    ["G13", meta.clientBillingAddress], ["G14", meta.clientGstNumber],
    ["E16", safeFileName(meta.quotationTitle || meta.quotationNo || meta.clientName)],
    ["L71", "=SUM(L18:L70)"],
    ["E72", freight.label], ["L72", freight.value],
    ["E73", installation.label], ["L73", installation.value],
    ["K74", templatePercent(pricing.nonEquipmentDiscountPct)], ["K75", templatePercent(pricing.equipmentDiscountPct)],
    ["K76", templatePercent(pricing.nonEquipmentGstPct)], ["K77", templatePercent(pricing.equipmentGstPct)],
    ["K78", templatePercent(pricing.freightInstallGstPct)],
    ["L74", '=SUMIF($M$18:$M$70,"Non Equipment",$L$18:$L$70)*$K$74'],
    ["L75", '=SUMIF($M$18:$M$70,"Equipment",$L$18:$L$70)*$K$75'],
    ["L76", '=(SUMIF($M$18:$M$70,"Non Equipment",$L$18:$L$70)-L74)*K76'],
    ["L77", '=(SUMIF($M$18:$M$70,"Equipment",$L$18:$L$70)-L75)*K77'],
    ["L78", '=SUM(IF(ISNUMBER(L72),L72,0),IF(ISNUMBER(L73),L73,0))*K78'],
    ["L79", '=ROUNDUP(SUM(L76,L77,L71,IF(ISNUMBER(L72),L72,0),IF(ISNUMBER(L73),L73,0),L78)-L74-L75)'],
  ].map(([a1, value]) => ({ range: templateRange(a1), values: [[value ?? ""]] }));
  const footer = await googleFetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(templateRange("E100:L110"))}`, {}, auth);
  (footer.values || []).forEach((row, rowIndex) => row.forEach((value, columnIndex) => {
    const updated = quotationSignoffText(value, meta);
    if (updated !== String(value ?? "")) data.push({ range: templateRange(`${String.fromCharCode(69 + columnIndex)}${100 + rowIndex}`), values: [[updated]] });
  }));
  if (clean(meta.clientEmail)) data.push({
    range: templateRange("E8"), values: [[`Email ID: ${clean(meta.clientEmail)}`]],
  });
  items.forEach((item, index) => {
    const row = ITEMS_START_ROW + index;
    const rate = item.rateOverride !== undefined && item.rateOverride !== "" ? number(item.rateOverride) : number(item.rate);
    data.push({ range: templateRange(`B${row}:N${row}`), values: [[
      item.category || "", item.subCategory || "", item.itemCode || "", index + 1,
      item.displayItem || item.libraryItem || item.itemCode || "", templateImageFormula(item.imageUrl), "",
      item.unit || "", number(item.qty), rate, `=IF(OR(J${row}="",K${row}=""),"",J${row}*K${row})`,
      item.itemType || "Equipment", number(item.rate),
    ]] });
  });
  await googleFetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchClear`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ranges: [templateRange("B18:O70"), templateRange("E80:F99")] }),
  }, auth);
  await googleFetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchUpdate`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ valueInputOption: "USER_ENTERED", data }),
  }, auth);
  const requests = [{ updateDimensionProperties: {
    range: { sheetId: sheet.sheetId, dimension: "ROWS", startIndex: ITEMS_START_ROW - 1, endIndex: ITEMS_END_ROW },
    properties: { hiddenByUser: false }, fields: "hiddenByUser",
  } }];
  // Apply uniform readable type, matching print-width columns and real cell
  // padding on the editable working copy as well as the generated PDF.
  templatePrintColumnWidths(meta.layout).forEach((pixelSize,index)=>requests.push({updateDimensionProperties:{
    range:{sheetId:sheet.sheetId,dimension:"COLUMNS",startIndex:4+index,endIndex:5+index},
    properties:{pixelSize},fields:"pixelSize",
  }}));
  requests.push({repeatCell:{
    range:{sheetId:sheet.sheetId,startRowIndex:2,endRowIndex:110,startColumnIndex:4,endColumnIndex:12},
    cell:{userEnteredFormat:{textFormat:{fontFamily:"Arial",fontSize:11},wrapStrategy:"WRAP",verticalAlignment:"TOP",padding:{top:5,bottom:5,left:6,right:6}}},
    fields:"userEnteredFormat.textFormat.fontFamily,userEnteredFormat.textFormat.fontSize,userEnteredFormat.wrapStrategy,userEnteredFormat.verticalAlignment,userEnteredFormat.padding",
  }});
  requests.push({repeatCell:{
    range:{sheetId:sheet.sheetId,startRowIndex:ITEMS_START_ROW-1,endRowIndex:ITEMS_END_ROW,startColumnIndex:6,endColumnIndex:7},
    cell:{userEnteredFormat:{horizontalAlignment:"CENTER",verticalAlignment:"MIDDLE",padding:{top:8,bottom:8,left:8,right:8}}},
    fields:"userEnteredFormat.horizontalAlignment,userEnteredFormat.verticalAlignment,userEnteredFormat.padding",
  }});
  [freight, installation].forEach((commercial, index) => {
    const rowIndex = 71 + index;
    requests.push({ repeatCell: {
      range: { sheetId: sheet.sheetId, startRowIndex: rowIndex, endRowIndex: rowIndex + 1, startColumnIndex: 4, endColumnIndex: 12 },
      cell: { userEnteredFormat: { wrapStrategy: "WRAP", verticalAlignment: "TOP" } },
      fields: "userEnteredFormat.wrapStrategy,userEnteredFormat.verticalAlignment",
    } });
    const lines = commercial.label.split("\n").reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / 65)), 0);
    const valueLines = String(commercial.value).split("\n").reduce((sum,line)=>sum+Math.max(1,Math.ceil(line.length/12)),0);
    requests.push({ updateDimensionProperties: {
      range: { sheetId: sheet.sheetId, dimension: "ROWS", startIndex: rowIndex, endIndex: rowIndex + 1 },
      properties: { pixelSize: Math.max(30,Math.max(lines,valueLines)*17+12) }, fields: "pixelSize",
    } });
  });
  [
    [10, 11, ITEMS_START_ROW - 1, ITEMS_END_ROW],
    [11, 12, ITEMS_START_ROW - 1, 79],
    [13, 14, ITEMS_START_ROW - 1, ITEMS_END_ROW],
  ].forEach(([startColumnIndex, endColumnIndex, startRowIndex, endRowIndex]) => {
    requests.push({ repeatCell: {
      range: { sheetId: sheet.sheetId, startRowIndex, endRowIndex, startColumnIndex, endColumnIndex },
      cell: { userEnteredFormat: { numberFormat: { type: "CURRENCY", pattern: QUOTATION_CURRENCY_FORMAT } } },
      fields: "userEnteredFormat.numberFormat",
    } });
  });
  items.forEach((item, index) => {
    const rowIndex = ITEMS_START_ROW - 1 + index;
    const descriptionLayout = templateDescriptionLayout(item,meta.layout);
    const descriptionCell = templateRichCell(item.descHtml, item.descOverride || item.description || item.desc, item);
    requests.push({ updateCells: {
      range: { sheetId: sheet.sheetId, startRowIndex: rowIndex, endRowIndex: rowIndex + 1, startColumnIndex: 7, endColumnIndex: 8 },
      rows: [{ values: [{
        ...descriptionCell,
        userEnteredFormat: {
          wrapStrategy: "WRAP", verticalAlignment: "TOP",
          textFormat: { fontSize: descriptionLayout.fontSize },
        },
      }] }],
      fields: "userEnteredValue,textFormatRuns,userEnteredFormat.wrapStrategy,userEnteredFormat.verticalAlignment,userEnteredFormat.textFormat.fontSize",
    } });
    requests.push({ updateDimensionProperties: {
      range: { sheetId: sheet.sheetId, dimension: "ROWS", startIndex: rowIndex, endIndex: rowIndex + 1 },
      properties: { pixelSize: descriptionLayout.height }, fields: "pixelSize",
    } });
  });
  if (ITEMS_START_ROW + items.length <= ITEMS_END_ROW) requests.push({ updateDimensionProperties: {
    range: { sheetId: sheet.sheetId, dimension: "ROWS", startIndex: ITEMS_START_ROW - 1 + items.length, endIndex: ITEMS_END_ROW },
    properties: { hiddenByUser: true }, fields: "hiddenByUser",
  } });
  const terms = (meta.termsAndConditions || []).map((term) => clean(plainText(term)) ? term : "").filter(Boolean);
  if (terms.length > 20) throw new Error("The editable quotation template supports 20 separate terms. Combine clauses before export so no terms are discarded.");
  requests.push({ updateDimensionProperties: {
    range: { sheetId: sheet.sheetId, dimension: "ROWS", startIndex: 79, endIndex: 99 },
    properties: { hiddenByUser: false }, fields: "hiddenByUser",
  } });
  terms.forEach((term, index) => {
    const rowIndex = 79 + index;
    requests.push({ updateCells: {
      range: { sheetId: sheet.sheetId, startRowIndex: rowIndex, endRowIndex: rowIndex + 1, startColumnIndex: 4, endColumnIndex: 6 },
      rows: [{ values: [{ userEnteredValue: { numberValue: index + 1 } }, templateRichCell(term, plainText(term))] }],
      fields: "userEnteredValue,textFormatRuns",
    } });
  });
  if (terms.length < 20) requests.push({ updateDimensionProperties: {
    range: { sheetId: sheet.sheetId, dimension: "ROWS", startIndex: 79 + terms.length, endIndex: 99 },
    properties: { hiddenByUser: true }, fields: "hiddenByUser",
  } });
  await googleFetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ requests }),
  }, auth);
  return sheet.sheetId;
}
async function readQuotationPrintDetails(spreadsheetId,auth, read=googleFetch) {
  const query=new URLSearchParams({valueRenderOption:"FORMATTED_VALUE"});
  ["E3:E8","E71:L79","E100:L110"].forEach(range=>query.append("ranges",templateRange(range)));
  const result=await read(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchGet?${query}`,{},auth);
  const [heading,totals,footer]=result.valueRanges||[];
  const details={
    header:(heading?.values||[]).map(row=>clean(row[0])).filter(Boolean),
    totals:(totals?.values||[]).map(row=>[clean(row[0]),clean(row[6]),clean(row[7])]),
    footer:(footer?.values||[]).flatMap(row=>row.map(clean)).filter(Boolean),
  };
  if(!details.header.length||details.totals.length!==9||!details.totals.at(-1)?.[2]||details.totals.some(row=>row.some(value=>/^#(?:REF!|ERROR!|VALUE!|N\/A|DIV\/0!)/.test(value)))||!details.footer.length){
    throw new Error("The prepared quotation template has incomplete commercial or company details. Open the working copy and check before exporting.");
  }
  return details;
}
async function exportPrintableTemplatePdf(spreadsheetId,sheetId,auth,layout,payload) {
  const details=await readQuotationPrintDetails(spreadsheetId,auth);
  return buildQuotationPdf({...payload,meta:{...payload.meta,layout}},{details});
}

export async function waitForQuotationImages(spreadsheetId, auth, payload, { read = googleFetch, sleep = ms => new Promise(resolve => setTimeout(resolve, ms)), attempts = 6 } = {}) {
  const images = templateItems(payload).map((item, index) => ({ item, index })).filter(({ item }) => item.imageUrl);
  if (!images.length) return;
  let failures = [];
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    await sleep(1200);
    const result = await read(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?ranges=${encodeURIComponent(templateRange(`G18:G${17 + templateItems(payload).length}`))}&includeGridData=true&fields=sheets.data.rowData.values(effectiveValue,formattedValue)`, {}, auth);
    const rows = result.sheets?.[0]?.data?.[0]?.rowData || [];
    failures = images.filter(({ index }) => {
      const cell = rows[index]?.values?.[0];
      return cell?.effectiveValue?.errorValue || /^#(?:REF!|ERROR!|VALUE!|N\/A)/.test(cell?.formattedValue || '');
    });
    if (!failures.length && attempt > 0) return;
  }
  if (failures.length) throw new Error(`Quotation photographs could not load: ${failures.map(({ item, index }) => item.displayItem || item.itemCode || `item ${index + 1}`).join(', ')}. Check the image mapping and CRM image endpoint access, then retry.`);
}

export async function validateQuotationExportImages(payload, { download = downloadQuotationImage } = {}) {
  const sources = new Map();
  templateItems(payload).forEach((item, index) => {
    if (item.imageUrl && !sources.has(item.imageUrl)) sources.set(item.imageUrl, item.displayItem || item.libraryItem || item.itemCode || `item ${index + 1}`);
  });
  await Promise.all([...sources].map(async ([source, label]) => {
    try { await download(source); }
    catch (error) { throw new Error(`Image for ${label}: ${error.message || 'could not be downloaded'}`); }
  }));
}

export async function startQuotationPdfExport(payload = {}, user, dependencies = {}) {
  const meta = payload.meta || {};
  const baseName = safeFileName(meta.quotationTitle || meta.quotationNo || meta.clientName);
  if (templateItems(payload).length > ITEMS_END_ROW - ITEMS_START_ROW + 1) throw new Error("The editable quotation template supports 53 line items. Split the quotation before exporting.");
  if ((meta.termsAndConditions || []).filter(term=>clean(plainText(term))).length > 20) throw new Error("The template supports 20 separate terms. Combine clauses before export.");
  await (dependencies.validate || validateQuotationExportImages)(payload);
  const { copy, auth } = await (dependencies.copy || copyNewTemplate)(baseName);
  const state = { phase: 'copied', fileId: copy.id, auth, baseName,
    workingCopyUrl: copy.webViewLink || `https://docs.google.com/spreadsheets/d/${copy.id}/edit` };
  return { ok: true, payload, exportToken: createQuotationExportReceipt(state, payload, user), workingCopyUrl: state.workingCopyUrl };
}

export async function prepareQuotationPdfExport(payload, token, user, dependencies = {}) {
  const state = readQuotationExportReceipt(token, payload, user, 'copied');
  const sheetId = await (dependencies.populate || populateNewTemplate)(state.fileId, state.auth, payload);
  return { ok: true, exportToken: createQuotationExportReceipt({ ...state, phase: 'prepared', sheetId }, payload, user), workingCopyUrl: state.workingCopyUrl };
}

export async function finishQuotationPdfExport(payload, token, user, dependencies = {}) {
  const state = readQuotationExportReceipt(token, payload, user, 'prepared');
  await (dependencies.wait || waitForQuotationImages)(state.fileId, state.auth, payload);
  const pdf = await (dependencies.render || exportPrintableTemplatePdf)(state.fileId, state.sheetId, state.auth, payload.meta?.layout || 'portrait', payload);
  const { baseName } = state;
  const fileName = `${baseName}.pdf`;
  const uploaded = await (dependencies.upload || uploadDriveFileDetails)({ name: fileName, label: fileName, type: "application/pdf", base64: pdf.toString("base64") }, DRIVE_FOLDERS.quotationExports, "QUOTATION");
  return {
    ok: true, pdfFileId: uploaded.id, pdfFileName: fileName, pdfUrl: uploaded.webViewLink,
    workingCopyUrl: state.workingCopyUrl,
    exportToken: createQuotationExportReceipt({ ...state, phase: 'complete', pdfUrl: uploaded.webViewLink }, payload, user),
  };
}

export async function exportQuotationToDrive(payload = {}) {
  const started = await startQuotationPdfExport(payload, 'legacy');
  const prepared = await prepareQuotationPdfExport(payload, started.exportToken, 'legacy');
  return finishQuotationPdfExport(payload, prepared.exportToken, 'legacy');
}

export { populateNewTemplate, templateCommercials, templateDescriptionLayout, templateImageFormula, templateItemRowHeight, templateItems, templateRichCell, readQuotationPrintDetails, calculatePrintableTotals };
