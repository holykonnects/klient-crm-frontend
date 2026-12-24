import fs from "fs";
import path from "path";
import { DRIVE_FOLDERS, SHEETS } from "./crmConfig.js";
import {
  driveCopyFile, driveDownloadFile, getAccessToken, getDriveAuthSubjects, googleFetch, uploadDriveFileDetails,
} from "./googleSheets.js";
import { createSignedToken } from "./sessionAuth.js";
import { QUOTATION_CURRENCY_FORMAT } from "./quotationCurrency.js";
import { downloadQuotationImage, quotationImageReference } from "./quotationImages.js";
import { quotationChargeAmount, quotationCommercialLabel, quotationCommercialSummary, quotationPrintableCommercial } from "../../src/utils/quotationCommercials.js";
import { quotationOutputRows } from "../../src/utils/quotationOutput.js";
import { quotationGeneratedByEmail } from "../../src/utils/quotationAuthor.js";
import { quotationSignoffText } from "./quotationSignoff.js";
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
function driveId(value) {
  const match = clean(value).match(/[-\w]{25,}/);
  return match ? match[0] : "";
}
async function loadImage(value) {
  const url = clean(value);
  if (!url) return null;
  try {
    const id = driveId(url);
    if (id) {
      for (const subject of getDriveAuthSubjects()) {
        try { return (await driveDownloadFile(id, { scopes: ["https://www.googleapis.com/auth/drive"], subject })).body; } catch {}
      }
      return null;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const response = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    return response.ok ? Buffer.from(await response.arrayBuffer()) : null;
  } catch { return null; }
}
async function loadImages(items) {
  const urls = [...new Set(items.map((item) => clean(item.imageUrl)).filter(Boolean))];
  return new Map(await Promise.all(urls.map(async (url) => [url, await loadImage(url)])));
}
function collectItems(payload) {
  if (payload.quoteType === "project-set") {
    let serial = 0;
    return (payload.setQuotation?.sets || []).flatMap((set) => (set.items || []).map((item) => ({
      ...item, serial: ++serial, section: clean(set.title), displayItem: clean(item.item),
      descOverride: clean(item.description), qty: number(item.qty), rate: number(item.rate),
    })));
  }
  return (payload.items || []).map((item, index) => ({ ...item, serial: index + 1 }));
}

export async function buildQuotationPdf(payload = {}) {
  const { default: PDFDocument } = await import("pdfkit");
  const meta = payload.meta || {};
  const items = collectItems(payload);
  if (!items.length) throw new Error("Add at least one complete quotation item before exporting");
  const images = await loadImages(items);
  const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: 24, autoFirstPage: false, bufferPages: true });
  const chunks = [];
  const completed = new Promise((resolve, reject) => {
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  const left = 24;
  const columns = [
    ["S.No", 30], ["Item", 118], ["Image", 62], ["Description", 365],
    ["Unit", 42], ["Qty", 45], ["Unit Price", 64], ["Amount", 68],
  ];
  const tableWidth = columns.reduce((sum, column) => sum + column[1], 0);
  let y = 0;
  const cell = (text, x, top, width, height, options = {}) => {
    doc.save().rect(x, top, width, height).fillAndStroke(options.fill || "#ffffff", BORDER).restore();
    doc.fillColor(options.color || TEXT).font(options.bold ? "Helvetica-Bold" : "Helvetica").fontSize(options.size || 7.2)
      .text(clean(text) || "-", x + 4, top + 5, { width: width - 8, height: height - 8, align: options.align || "left", ellipsis: true });
  };
  const pageHeader = (continued = false) => {
    doc.addPage();
    y = 22;
    const logo = path.join(process.cwd(), "public", "assets", "rido-sports-logo.png");
    doc.rect(left, y, tableWidth, 52).stroke(BORDER);
    if (fs.existsSync(logo)) doc.image(logo, left + 4, y + 5, { fit: [115, 42] });
    doc.fillColor(TEXT).font("Helvetica-Bold").fontSize(15).text("QUOTATION", left + 145, y + 10, { width: 420, align: "center" });
    doc.font("Helvetica").fontSize(8).text(clean(meta.quotationTitle || meta.projectName || "Quotation"), left + 145, y + 31, { width: 420, align: "center" });
    doc.fontSize(7).text(`Quotation No.: ${clean(meta.quotationNo) || "-"}\nDate: ${clean(meta.dateISO) || "-"}\nPrepared By: ${quotationGeneratedByEmail(meta) || "-"}`, left + 590, y + 8, { width: 190, lineGap: 2 });
    y += 52;
    if (!continued) {
      [["Client", meta.clientName, "Project", meta.projectName], ["Client Email ID", meta.clientEmail, "GST Number", meta.clientGstNumber], ["Billing Address", meta.clientBillingAddress, "", ""]].forEach(([a, b, c, d]) => {
        cell(a, left, y, 90, 30, { fill: LIGHT_BLUE, bold: true }); cell(b, left + 90, y, 305, 30);
        cell(c, left + 395, y, 90, 30, { fill: LIGHT_BLUE, bold: true }); cell(d, left + 485, y, tableWidth - 485, 30); y += 30;
      });
    }
    let x = left;
    columns.forEach(([label, width]) => { cell(label, x, y, width, 26, { fill: BLUE, color: "#ffffff", bold: true, align: "center" }); x += width; });
    y += 26;
  };
  pageHeader();
  let subtotal = 0;
  let equipmentSubtotal = 0;
  let nonEquipmentSubtotal = 0;
  for (const item of items) {
    const rate = number(item.rateOverride !== undefined ? item.rateOverride : item.rate);
    const qty = number(item.qty);
    const amount = qty * rate;
    subtotal += amount;
    if (clean(item.itemType).toLowerCase() === "non equipment") nonEquipmentSubtotal += amount;
    else equipmentSubtotal += amount;
    const description = quotationLineDescription(item);
    doc.font("Helvetica").fontSize(7.2);
    const height = Math.max(58, Math.min(118, doc.heightOfString(description || "-", { width: 228 }) + 12));
    if (y + height > 545) pageHeader(true);
    const values = [item.serial, [item.section, item.displayItem || item.libraryItem || item.itemCode, item.category, item.subCategory].filter(Boolean).join("\n"), "", description, item.unit, qty, money(rate), money(amount)];
    let x = left;
    columns.forEach(([, width], index) => {
      cell(values[index], x, y, width, height, { align: index === 0 || index >= 4 ? "center" : "left", bold: index === 7 });
      if (index === 2 && images.get(clean(item.imageUrl))) {
        try { doc.image(images.get(clean(item.imageUrl)), x + 4, y + 4, { fit: [width - 8, height - 8], align: "center", valign: "center" }); } catch {}
      }
      x += width;
    });
    y += height;
  }
  const pricing = payload.pricing || {};
  const equipmentDiscount = equipmentSubtotal * (number(pricing.equipmentDiscountPct) / 100);
  const nonEquipmentDiscount = nonEquipmentSubtotal * (number(pricing.nonEquipmentDiscountPct) / 100);
  const discount = equipmentDiscount + nonEquipmentDiscount;
  const freight = quotationChargeAmount(pricing.freightAmount) + quotationCommercialSummary(items, 'freight').amount;
  const installation = quotationChargeAmount(pricing.installationAmount) + quotationCommercialSummary(items, 'installation').amount;
  const equipmentTaxable = Math.max(0, equipmentSubtotal - equipmentDiscount);
  const nonEquipmentTaxable = Math.max(0, nonEquipmentSubtotal - nonEquipmentDiscount);
  const taxable = equipmentTaxable + nonEquipmentTaxable;
  const gst = payload.quoteType === "project-set"
    ? (subtotal + freight + installation) * (number(payload.setQuotation?.gstPct) / 100)
    : equipmentTaxable * (number(pricing.equipmentGstPct) / 100)
    + nonEquipmentTaxable * (number(pricing.nonEquipmentGstPct) / 100)
    + (freight + installation) * (number(pricing.freightInstallGstPct) / 100);
  const totals = [["Subtotal", subtotal], ["Discount", -discount], ["Freight", templateCommercials(items, pricing, 'freight').value], ["Installation", templateCommercials(items, pricing, 'installation').value], ["GST", gst], ["Grand Total", Math.ceil(taxable + freight + installation + gst)]];
  if (y + totals.length * 22 + 55 > 570) pageHeader(true);
  const totalX = left + tableWidth - 220;
  totals.forEach(([label, value], index) => {
    const final = index === totals.length - 1;
    cell(label, totalX, y, 105, 22, { fill: final ? LIGHT_BLUE : "#ffffff", bold: final });
    cell(typeof value === 'number' ? money(value) : value, totalX + 105, y, 115, 22, { fill: final ? LIGHT_BLUE : "#ffffff", bold: final, align: "right" }); y += 22;
  });
  const terms = (meta.termsAndConditions || []).map(plainText).filter(Boolean);
  if (terms.length) {
    if (y + 50 > 570) pageHeader(true);
    doc.fillColor(BLUE).font("Helvetica-Bold").fontSize(9).text(`Terms & Conditions: ${clean(meta.tcType) || "Selected terms"}`, left, y + 10); y += 28;
    terms.forEach((term, index) => {
      const height = Math.max(18, doc.heightOfString(`${index + 1}. ${term}`, { width: tableWidth - 12 }) + 7);
      if (y + height > 570) pageHeader(true);
      doc.fillColor(TEXT).font("Helvetica").fontSize(7.5).text(`${index + 1}. ${term}`, left + 6, y + 3, { width: tableWidth - 12 }); y += height;
    });
  }
  const range = doc.bufferedPageRange();
  for (let index = range.start; index < range.start + range.count; index += 1) {
    doc.switchToPage(index);
    doc.fillColor("#64748b").font("Helvetica").fontSize(7).text(`Rido CRM quotation | Page ${index + 1} of ${range.count}`, left, 572, { width: tableWidth, align: "center" });
  }
  doc.end();
  return completed;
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
  // Google Sheets fetches IMAGE URLs anonymously, so a protected Vercel
  // preview URL cannot be used here. The signed image endpoint is served by
  // the stable public CRM domain in both production and preview exports.
  const configured = clean(process.env.QUOTATION_IMAGE_PUBLIC_URL || "https://crm.klientkonnect.com").replace(/\/+$/g, "");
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
  const size = options.fit;
  const imageMode = size && size.width > 0 && size.height > 0 ? `4,${size.height},${size.width}` : "1";
  return `=IMAGE("${source.replace(/"/g, '""')}",${imageMode})`;
}
// Image dimensions captured during the existing validation download. PNG/GIF/JPEG
// and WebP metadata, with the original IMAGE fit mode as a safe fallback.
export function quotationPhotoDimensions(body) {
  if (!Buffer.isBuffer(body)) return null;
  let width, height;
  if (body.length >= 24 && body.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) {
    width=body.readUInt32BE(16); height=body.readUInt32BE(20);
  } else if (body.length >= 10 && /^GIF8[79]a$/.test(body.toString("ascii",0,6))) {
    width=body.readUInt16LE(6); height=body.readUInt16LE(8);
  } else if (body.length >= 30 && body.toString("ascii",0,4)==="RIFF" && body.toString("ascii",8,16)==="WEBPVP8X") {
    width=1+body.readUIntLE(24,3); height=1+body.readUIntLE(27,3);
  } else if (body.length >= 4 && body[0]===255 && body[1]===216) {
    let i=2;
    while (i+4<=body.length) {
      if (body[i++]!==255) break;
      while (i<body.length && body[i]===255) i++;
      const marker=body[i++];
      if (marker===0xda || marker===0xd9 || i+2>body.length) break;
      const len=body.readUInt16BE(i);
      if (len<2 || i+len>body.length) break;
      if ([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker) && len>=7) {
        height=body.readUInt16BE(i+3); width=body.readUInt16BE(i+5); break;
      }
      i+=len;
    }
  }
  return width>0 && height>0 ? {width,height} : null;
}
export function fitTemplatePhoto(size, columnWidth, rowHeight) {
  if (!size || !Number.isFinite(columnWidth) || !Number.isFinite(rowHeight) || columnWidth<=6 || rowHeight<=4) return null;
  const scale=Math.min((columnWidth-6)/size.width,(rowHeight-4)/size.height,1);
  return {width:Math.max(1,Math.floor(size.width*scale)),height:Math.max(1,Math.floor(size.height*scale))};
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
// Preserve the original page and column geometry. Compensate for fit-to-width
// print scaling rather than reducing font size to fit long descriptions.
export function templatePrintTextSize(columnWidths = [], layout = "portrait") {
  if (columnWidths.length !== 8 || columnWidths.some(width => !Number.isFinite(width) || width <= 0)) return 10;
  const available = (layout === "landscape" ? 841.89 : 595.28) - 28.8;
  const originalWidth = columnWidths.reduce((sum, width) => sum + width, 0) * .75;
  return Math.max(10, Math.ceil(10 / Math.min(1, available / originalWidth)));
}
function templateWrappedLines(text, columnWidth, fontSize) {
  const capacity = Number.isFinite(columnWidth) && columnWidth > 12
    ? Math.max(1, Math.floor((columnWidth - 12) / (fontSize * .87)))
    : Math.max(1, Math.floor(34 * 9 / fontSize));
  return String(text || "").split("\n").reduce((total, line) => {
    let lines = 1, used = 0;
    for (const word of line.trim().split(/\s+/).filter(Boolean)) {
      let length = Array.from(word).length;
      if (used && used + 1 + length > capacity) { lines++; used = 0; }
      if (used) used++;
      while (length > capacity) { lines++; length -= capacity; }
      used += length;
    }
    return total + lines;
  }, 0) || 1;
}
function templateDescriptionLayout(item = {}, columnWidth, fontSize = 10, itemWidth) {
  const text = templateRichCell(item.descHtml, item.descOverride || item.description || item.desc).userEnteredValue.stringValue;
  const imageHeight = quotationImageReference(item.imageUrl) ? 160 : 60;
  const wrappedLines = templateWrappedLines(text, columnWidth, fontSize);
  const itemLines = templateWrappedLines(item.displayItem || item.libraryItem || item.itemCode || "", itemWidth, fontSize);
  return { fontSize, height: Math.max(60, imageHeight, Math.ceil(24 + Math.max(wrappedLines, itemLines) * fontSize * 1.7)), wrappedLines };
}
function templateItemRowHeight(item = {}) {
  return templateDescriptionLayout(item).height;
}

// Continue unusually long descriptions in the same existing item table, not in
// a new template. Only the first row carries identifiers, image, qty and price.
export function templateContinuationRows(items, columnWidths, layout) {
  const fontSize = templatePrintTextSize(columnWidths, layout);
  const itemWidth = columnWidths[1], descriptionWidth = columnWidths[3];
  const totalWidth = columnWidths.reduce((sum, width) => sum + (Number(width) || 0), 0) * .75;
  const pageWidth = (layout === "landscape" ? 841.89 : 595.28) - 28.8;
  const pageHeight = (layout === "landscape" ? 595.28 : 841.89) - 28.8;
  const scale = totalWidth > 0 ? Math.min(1, pageWidth / totalWidth) : 1;
  const maxHeight = Math.max(320, Math.min(1400, Math.floor(pageHeight / (.75 * scale) * .72)));
  const rows = [];
  const imageRowIndices = [];
  items.forEach((item, index) => {
    const rich = templateRichCell(item.descHtml, item.descOverride || item.description || item.desc);
    const text = rich.userEnteredValue.stringValue;
    let start = 0;
    let first = true;
    do {
      const rowItem = first ? item : { displayItem: "Continued" };
      const fits = end => templateDescriptionLayout({ ...rowItem, descHtml: undefined, descOverride: undefined, description: text.slice(start, end), desc: undefined }, descriptionWidth, fontSize, itemWidth).height <= maxHeight;
      let end = text.length;
      if (end > start && !fits(end)) {
        let lo = start + 1, hi = end, best = start + 1;
        while (lo <= hi) {
          const mid = Math.floor((lo + hi) / 2);
          if (fits(mid)) { best = mid; lo = mid + 1; } else hi = mid - 1;
        }
        end = best;
        const boundary = Math.max(text.lastIndexOf("\n", end - 1), text.lastIndexOf(" ", end - 1));
        if (boundary > start + Math.floor((end - start) * .7)) end = boundary + 1;
        // Do not split a UTF-16 surrogate pair.
        if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1])) end--;
        if (end <= start) end = best;
      }
      const active = rich.textFormatRuns.filter(run => run.startIndex <= start).at(-1);
      const runs = [
        ...(active ? [{ startIndex: 0, format: active.format }] : []),
        ...rich.textFormatRuns.filter(run => run.startIndex > start && run.startIndex < end).map(run => ({startIndex: run.startIndex-start, format:run.format})),
      ];
      const part = text.slice(start, end);
      const descriptionCell = { userEnteredValue: { stringValue: part }, textFormatRuns: part ? runs : [] };
      const rowLayout = templateDescriptionLayout({ ...rowItem, descHtml: undefined, descOverride: undefined, description: part, desc: undefined }, descriptionWidth, fontSize, itemWidth);
      if (first) imageRowIndices[index] = rows.length;
      rows.push({ item: rowItem, originalIndex:index, serial:index+1, continuation:!first, descriptionCell, layout:rowLayout });
      first = false;
      start = end;
    } while (start < text.length);
  });
  return { rows, imageRowIndices, fontSize };
}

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
async function populateNewTemplate(spreadsheetId, auth, payload, imageDimensions = [], read = googleFetch) {
  const geometryQuery = new URLSearchParams({ ranges: templateRange("E18:L18"), includeGridData: "true", fields: "sheets(properties(sheetId,title),data(startColumn,columnMetadata(pixelSize)))" });
  const metadata = await read(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?${geometryQuery}`, {}, auth);
  const template = (metadata.sheets || []).find((entry) => entry.properties?.title === TEMPLATE_SHEET);
  const sheet = template?.properties;
  const columnWidths = (template?.data?.[0]?.columnMetadata || []).map(column => column.pixelSize);
  const imageWidth = columnWidths[2];
  if (!sheet) throw new Error(`${TEMPLATE_SHEET} was not found in the editable quotation copy`);
  await read(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`, {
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
  const plan = templateContinuationRows(items, columnWidths, meta.layout);
  const printRows = plan.rows;
  if (printRows.length > ITEMS_END_ROW - ITEMS_START_ROW + 1) throw new Error("This quotation needs more than 53 template rows including continuation text. Split the quotation; no specification was discarded.");
  const bodyFontSize = plan.fontSize;
  const itemLayouts = printRows.map(row => row.layout);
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
  const footer = await read(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(templateRange("E100:L110"))}`, {}, auth);
  (footer.values || []).forEach((row, rowIndex) => row.forEach((value, columnIndex) => {
    const updated = quotationSignoffText(value, meta);
    if (updated !== String(value ?? "")) data.push({ range: templateRange(`${String.fromCharCode(69 + columnIndex)}${100 + rowIndex}`), values: [[updated]] });
  }));
  if (clean(meta.clientEmail)) data.push({
    range: templateRange("E8"), values: [[`Email ID: ${clean(meta.clientEmail)}`]],
  });
  printRows.forEach(({ item, originalIndex, serial, continuation, layout }, index) => {
    const row = ITEMS_START_ROW + index;
    if (continuation) {
      data.push({ range: templateRange(`B${row}:N${row}`), values: [["", "", "", "", "Continued", "", "", "", "", "", "", "", ""]] });
      return;
    }
    const rate = item.rateOverride !== undefined && item.rateOverride !== "" ? number(item.rateOverride) : number(item.rate);
    data.push({ range: templateRange(`B${row}:N${row}`), values: [[
      item.category || "", item.subCategory || "", item.itemCode || "", serial,
      item.displayItem || item.libraryItem || item.itemCode || "", templateImageFormula(item.imageUrl, { fit: fitTemplatePhoto(imageDimensions[originalIndex], imageWidth, Math.min(160, layout.height)) }), "",
      item.unit || "", number(item.qty), rate, `=IF(OR(J${row}="",K${row}=""),"",J${row}*K${row})`,
      item.itemType || "Equipment", number(item.rate),
    ]] });
  });
  await read(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchClear`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ranges: [templateRange("B18:O70"), templateRange("E80:F99")] }),
  }, auth);
  await read(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchUpdate`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ valueInputOption: "USER_ENTERED", data }),
  }, auth);
  const requests = [{ updateDimensionProperties: {
    range: { sheetId: sheet.sheetId, dimension: "ROWS", startIndex: ITEMS_START_ROW - 1, endIndex: ITEMS_END_ROW },
    properties: { hiddenByUser: false }, fields: "hiddenByUser",
  } }];
  requests.push({ repeatCell: {
    range: { sheetId: sheet.sheetId, startRowIndex: ITEMS_START_ROW - 1, endRowIndex: ITEMS_START_ROW - 1 + printRows.length, startColumnIndex: 6, endColumnIndex: 7 },
    cell: { userEnteredFormat: { horizontalAlignment: "CENTER", verticalAlignment: "MIDDLE", padding: { top: 2, bottom: 2, left: 3, right: 3 } } },
    fields: "userEnteredFormat.horizontalAlignment,userEnteredFormat.verticalAlignment,userEnteredFormat.padding",
  } });
  requests.push({ repeatCell: {
    range: { sheetId: sheet.sheetId, startRowIndex: ITEMS_START_ROW - 1, endRowIndex: ITEMS_START_ROW - 1 + printRows.length, startColumnIndex: 5, endColumnIndex: 6 },
    cell: { userEnteredFormat: { textFormat: { fontSize: bodyFontSize }, wrapStrategy: "WRAP" } },
    fields: "userEnteredFormat.textFormat.fontSize,userEnteredFormat.wrapStrategy",
  } });
  [freight, installation].forEach((commercial, index) => {
    const rowIndex = 71 + index;
    requests.push({ repeatCell: {
      range: { sheetId: sheet.sheetId, startRowIndex: rowIndex, endRowIndex: rowIndex + 1, startColumnIndex: 4, endColumnIndex: 12 },
      cell: { userEnteredFormat: { wrapStrategy: "WRAP", verticalAlignment: "MIDDLE" } },
      fields: "userEnteredFormat.wrapStrategy,userEnteredFormat.verticalAlignment",
    } });
    const lines = commercial.label.split("\n").reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / 80)), 0);
    requests.push({ updateDimensionProperties: {
      range: { sheetId: sheet.sheetId, dimension: "ROWS", startIndex: rowIndex, endIndex: rowIndex + 1 },
      properties: { pixelSize: Math.max(20, lines * 16 + 6) }, fields: "pixelSize",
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
  printRows.forEach(({ descriptionCell, layout: descriptionLayout }, index) => {
    const rowIndex = ITEMS_START_ROW - 1 + index;
    requests.push({ updateCells: {
      range: { sheetId: sheet.sheetId, startRowIndex: rowIndex, endRowIndex: rowIndex + 1, startColumnIndex: 7, endColumnIndex: 8 },
      rows: [{ values: [{
        ...descriptionCell,
        userEnteredFormat: {
          wrapStrategy: "WRAP",
          textFormat: { fontSize: descriptionLayout.fontSize },
        },
      }] }],
      fields: "userEnteredValue,textFormatRuns,userEnteredFormat.wrapStrategy,userEnteredFormat.textFormat.fontSize",
    } });
    requests.push({ updateDimensionProperties: {
      range: { sheetId: sheet.sheetId, dimension: "ROWS", startIndex: rowIndex, endIndex: rowIndex + 1 },
      properties: { pixelSize: descriptionLayout.height }, fields: "pixelSize",
    } });
  });
  if (ITEMS_START_ROW + printRows.length <= ITEMS_END_ROW) requests.push({ updateDimensionProperties: {
    range: { sheetId: sheet.sheetId, dimension: "ROWS", startIndex: ITEMS_START_ROW - 1 + printRows.length, endIndex: ITEMS_END_ROW },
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
  // Measure actual text wrapping in Sheets after applying rich formatting.
  // Retain the planned minimum so auto-fit cannot squash an image row.
  requests.push({ autoResizeDimensions: { dimensions: {
    sheetId: sheet.sheetId, dimension: "ROWS", startIndex: ITEMS_START_ROW - 1, endIndex: ITEMS_START_ROW - 1 + printRows.length,
  } } });
  await read(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ requests }),
  }, auth);
  const fitQuery = new URLSearchParams({ ranges: templateRange(`E${ITEMS_START_ROW}:E${ITEMS_START_ROW + printRows.length - 1}`), includeGridData: "true",
    fields: "sheets(properties(sheetId,title),data(startRow,rowMetadata(pixelSize)))" });
  const fitted = await read(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?${fitQuery}`, {}, auth);
  const measuredRows = fitted.sheets?.find(entry => entry.properties?.sheetId === sheet.sheetId)?.data?.[0]?.rowMetadata || [];
  const finalHeights = itemLayouts.map((planned, index) => ({ updateDimensionProperties: {
    range: { sheetId: sheet.sheetId, dimension: "ROWS", startIndex: ITEMS_START_ROW - 1 + index, endIndex: ITEMS_START_ROW + index },
    properties: { pixelSize: Math.max(planned.height, Number(measuredRows[index]?.pixelSize) || 0) }, fields: "pixelSize",
  } }));
  await read(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ requests: finalHeights }),
  }, auth);
  return { sheetId: sheet.sheetId, imageRowIndices: plan.imageRowIndices };
}
async function exportNewTemplatePdf(spreadsheetId, sheetId, auth, layout) {
  const params = new URLSearchParams({
    format: "pdf", gid: String(sheetId), range: "E2:L110", size: "A4",
    portrait: layout === "landscape" ? "false" : "true", fitw: "true",
    sheetnames: "false", printtitle: "false", pagenumbers: "true", gridlines: "false", fzr: "false",
    top_margin: "0.2", bottom_margin: "0.2", left_margin: "0.2", right_margin: "0.2",
  });
  const token = await getAccessToken(auth);
  const response = await fetch(`https://docs.google.com/spreadsheets/d/${spreadsheetId}/export?${params}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) throw new Error(`New Template PDF export failed (${response.status}): ${await response.text()}`);
  return Buffer.from(await response.arrayBuffer());
}

export async function waitForQuotationImages(spreadsheetId, auth, payload, { read = googleFetch, sleep = ms => new Promise(resolve => setTimeout(resolve, ms)), attempts = 6, imageRowIndices = [] } = {}) {
  const images = templateItems(payload).map((item, index) => ({ item, index: imageRowIndices[index] ?? index })).filter(({ item }) => item.imageUrl);
  if (!images.length) return;
  let failures = [];
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    await sleep(1200);
    const result = await read(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?ranges=${encodeURIComponent(templateRange(`G18:G${18 + Math.max(...images.map(image => image.index))}`))}&includeGridData=true&fields=sheets.data.rowData.values(effectiveValue,formattedValue)`, {}, auth);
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
  const dimensions = new Map();
  await Promise.all([...sources].map(async ([source, label]) => {
    try { const result = await download(source); dimensions.set(source, quotationPhotoDimensions(result?.body)); }
    catch (error) { throw new Error(`Image for ${label}: ${error.message || 'could not be downloaded'}`); }
  }));
  return templateItems(payload).map(item => dimensions.get(item.imageUrl) || null);
}

export async function startQuotationPdfExport(payload = {}, user, dependencies = {}) {
  const meta = payload.meta || {};
  const baseName = safeFileName(meta.quotationTitle || meta.quotationNo || meta.clientName);
  if (templateItems(payload).length > ITEMS_END_ROW - ITEMS_START_ROW + 1) throw new Error("The editable quotation template supports 53 line items. Split the quotation before exporting.");
  if ((meta.termsAndConditions || []).filter(term=>clean(plainText(term))).length > 20) throw new Error("The template supports 20 separate terms. Combine clauses before export.");
  const validatedDimensions = await (dependencies.validate || validateQuotationExportImages)(payload);
  const { copy, auth } = await (dependencies.copy || copyNewTemplate)(baseName);
  const state = { phase: 'copied', fileId: copy.id, auth, baseName, imageDimensions: Array.isArray(validatedDimensions) ? validatedDimensions : [],
    workingCopyUrl: copy.webViewLink || `https://docs.google.com/spreadsheets/d/${copy.id}/edit` };
  return { ok: true, payload, exportToken: createQuotationExportReceipt(state, payload, user), workingCopyUrl: state.workingCopyUrl };
}

export async function prepareQuotationPdfExport(payload, token, user, dependencies = {}) {
  const state = readQuotationExportReceipt(token, payload, user, 'copied');
  const prepared = await (dependencies.populate || populateNewTemplate)(state.fileId, state.auth, payload, state.imageDimensions || []);
  const sheetId = typeof prepared === "number" ? prepared : prepared.sheetId;
  return { ok: true, exportToken: createQuotationExportReceipt({ ...state, phase: 'prepared', sheetId, imageRowIndices: prepared.imageRowIndices || [] }, payload, user), workingCopyUrl: state.workingCopyUrl };
}

export async function finishQuotationPdfExport(payload, token, user, dependencies = {}) {
  const state = readQuotationExportReceipt(token, payload, user, 'prepared');
  await (dependencies.wait || waitForQuotationImages)(state.fileId, state.auth, payload, { imageRowIndices: state.imageRowIndices || [] });
  const pdf = await (dependencies.render || exportNewTemplatePdf)(state.fileId, state.sheetId, state.auth, payload.meta?.layout || 'portrait');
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

export { populateNewTemplate, templateCommercials, templateDescriptionLayout, templateImageFormula, templateItemRowHeight, templateItems, templateRichCell };
