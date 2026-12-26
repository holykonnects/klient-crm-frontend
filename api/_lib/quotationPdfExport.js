import { quotationDrawingLayout } from "../../src/utils/quotationPrintPreviewModel.js";
import { verifiedQuotationDrawing } from "./quotationDrawingLibrary.js";
import fs from "fs";
import path from "path";
import { DRIVE_FOLDERS, SHEETS } from "./crmConfig.js";
import {
  driveCopyFile, driveDownloadFile, getAccessToken, getDriveAuthSubjects, googleFetch, uploadDriveFileDetails,
} from "./googleSheets.js";
import { createSignedToken } from "./sessionAuth.js";
import { QUOTATION_CURRENCY_FORMAT } from "./quotationCurrency.js";
import { formatQuotationQuantity, QUOTATION_QUANTITY_FORMAT } from "../../src/utils/quotationQuantity.js";
import { downloadQuotationImage, quotationImageReference } from "./quotationImages.js";
import { quotationChargeAmount, quotationCommercialLabel, quotationCommercialSummary, quotationPrintableCommercial } from "../../src/utils/quotationCommercials.js";
import { quotationPercent } from "../../src/utils/quotationPercent.js";
import { quotationOutputRows } from "../../src/utils/quotationOutput.js";
import { QUOTATION_PRINT_FONT_PT, QUOTATION_PRINT_MIN_ATOMIC_PT, PRINT_COLUMN_LABELS, adjustedQuotationPrintColumns, printPreviewModel, printMoney, printFitFontSize } from "../../src/utils/quotationPrintPreviewModel.js";
import { quotationGeneratedByEmail, quotationContactLine } from "../../src/utils/quotationAuthor.js";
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
    const values = [item.serial, [item.section, item.displayItem || item.libraryItem || item.itemCode, item.category, item.subCategory].filter(Boolean).join("\n"), "", description, item.unit, formatQuotationQuantity(qty), money(rate), money(amount)];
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
  const equipmentDiscount = equipmentSubtotal * quotationPercent(pricing.equipmentDiscountPct, pricing.percentUnit);
  const nonEquipmentDiscount = nonEquipmentSubtotal * quotationPercent(pricing.nonEquipmentDiscountPct, pricing.percentUnit);
  const discount = equipmentDiscount + nonEquipmentDiscount;
  const freight = quotationChargeAmount(pricing.freightAmount) + quotationCommercialSummary(items, 'freight').amount;
  const installation = quotationChargeAmount(pricing.installationAmount) + quotationCommercialSummary(items, 'installation').amount;
  const equipmentTaxable = Math.max(0, equipmentSubtotal - equipmentDiscount);
  const nonEquipmentTaxable = Math.max(0, nonEquipmentSubtotal - nonEquipmentDiscount);
  const taxable = equipmentTaxable + nonEquipmentTaxable;
  const gst = payload.quoteType === "project-set"
    ? (subtotal + freight + installation) * (number(payload.setQuotation?.gstPct) / 100)
    : equipmentTaxable * quotationPercent(pricing.equipmentGstPct, pricing.percentUnit)
    + nonEquipmentTaxable * quotationPercent(pricing.nonEquipmentGstPct, pricing.percentUnit)
    + (freight + installation) * quotationPercent(pricing.freightInstallGstPct, pricing.percentUnit);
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
export function fitTemplatePhoto(size, columnWidth, rowHeight, maxScale = 1) {
  if (!size || !Number.isFinite(columnWidth) || !Number.isFinite(rowHeight) || columnWidth<=6 || rowHeight<=4) return null;
  const scale=Math.min((columnWidth-6)/size.width,(rowHeight-4)/size.height,maxScale);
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
    percentUnit: "points",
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
  const source = clean(html);
  if (!source) {
    const text = clean(fallback);
    return { userEnteredValue: { stringValue: text }, textFormatRuns: text ? [{ startIndex: 0, format: { bold: false, italic: false, underline: false } }] : [] };
  }
  const tokens = source.match(/<[A-Za-z/][^>]*>|[^<]+|</g) || [];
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
    if (!/^<[A-Za-z/][^>]*>$/.test(token)) return append(token);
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
  if (columnWidths.length !== 8 || columnWidths.some(width => !Number.isFinite(width) || width <= 0)) return QUOTATION_PRINT_FONT_PT;
  const available = (layout === "landscape" ? 841.89 : 595.28) - 28.8;
  const originalWidth = columnWidths.reduce((sum, width) => sum + width, 0) * .75;
  return Math.max(QUOTATION_PRINT_FONT_PT, Math.round(QUOTATION_PRINT_FONT_PT / Math.min(1, available / originalWidth)));
}
// Measured Montserrat bold glyph advances in font units/em (ASCII 32–126).
// Using the widest of ordinary and bold runs avoids excessive preallocated
// blank height while leaving a small reserve for kerning and fallback glyphs.
const MONTSERRAT_ADVANCE = [283,289,437,720,638,877,728,230,357,358,434,599,262,386,262,392,679,392,590,592,689,595,637,620,660,637,262,262,599,599,599,589,1035,766,765,724,826,671,639,771,808,328,541,740,604,955,808,844,732,844,735,638,618,788,746,1163,714,676,671,368,392,368,600,500,600,617,690,591,692,631,387,700,691,301,307,655,301,1049,691,655,690,690,431,531,435,687,598,937,595,598,543,391,309,391,599];
const templateWordWidth = value => Array.from(String(value)).reduce((sum, char) => sum + (MONTSERRAT_ADVANCE[char.codePointAt(0) - 32] ?? 850) / 1000, 0);
function templateWrappedLines(text, columnWidth, fontSize) {
  // Google Sheets font sizes are points; row/column dimensions are CSS pixels.
  // Keep a conservative reserve for bold runs, exact padding and PDF wrapping.
  const available = Number.isFinite(columnWidth) && columnWidth > 12 ? columnWidth - 12 : 34 * 9 * .87;
  const maxEm = Math.max(.5, available / (fontSize * 4 / 3 * 1.025));
  return String(text || "").split("\n").reduce((total, paragraph) => {
    let lines = 1, used = 0;
    for (const word of paragraph.trim().split(/\s+/).filter(Boolean)) {
      let length = templateWordWidth(word);
      if (used && used + .283 + length > maxEm) { lines++; used = 0; }
      if (used) used += .283;
      // Long URLs / codes may have no safe wrapping point; account for them.
      while (length > maxEm) { lines++; length -= maxEm; }
      used += length;
    }
    return total + lines;
  }, 0) || 1;
}
export function templateFitTextFont(text, width, fontSize, words = false) {
  return Math.min(fontSize, Math.max(1, Math.floor(printFitFontSize(text, width, fontSize * 4 / 3, { words }) * 3 / 4 + 1e-6)));
}
// Preserve the existing row height unless the common font and wrapped content
// require more room. Sheets cannot reliably autofit merged text cells.
export function templateTextRowHeight(cells, fontSize, minimumHeight = 0) {
  const height = Math.max(fontSize * 1.64, ...cells.map(({ value, width, fittedFontSize }) => {
    const size = fittedFontSize || fontSize;
    return templateWrappedLines(value, width, size) * size * 1.64;
  }));
  return Math.max(minimumHeight, Math.ceil(14 + height));
}
function templateDescriptionLayout(item = {}, columnWidth, fontSize = 10, itemWidth, lineHeight = 1.64, exactText) {
  const text = exactText ?? templateRichCell(item.descHtml, item.descOverride || item.description || item.desc).userEnteredValue.stringValue;
  const imageHeight = quotationImageReference(item.imageUrl) ? 160 : 60;
  const wrappedLines = templateWrappedLines(text, columnWidth, fontSize);
  const itemLines = templateWrappedLines(item.displayItem || item.libraryItem || item.itemCode || "", itemWidth, fontSize);
  return { fontSize, height: Math.max(60, imageHeight, Math.ceil(16 + Math.max(wrappedLines, itemLines) * fontSize * Math.max(1.64, lineHeight))), wrappedLines };
}
function templateItemRowHeight(item = {}) {
  return templateDescriptionLayout(item).height;
}

// Keep photos above descriptions in the original table. Only the primary row
// carries the identifiers, image (if available), quantity and price.
export function templatePageCapacity(columnWidths, layout = "portrait") {
  const totalWidth = columnWidths.reduce((sum, width) => sum + (Number(width) || 0), 0) * .75;
  const pageWidth = (layout === "landscape" ? 841.89 : 595.28) - 28.8;
  const pageHeight = (layout === "landscape" ? 595.28 : 841.89) - 28.8;
  const scale = totalWidth > 0 ? Math.min(1, pageWidth / totalWidth) : 1;
  // Keep a small physical reserve. Each planned range prints separately, so
  // later pages cannot accidentally repeat part of a vertically merged row.
  return Math.floor((pageHeight - 18) / (.75 * scale));
}

export function templateContinuationRows(items, columnWidths, layout, imageDimensions = [], { firstPageUsed = 0 } = {}) {
  const fontSize = templatePrintTextSize(columnWidths, layout);
  const itemWidth = columnWidths[1], descriptionWidth = (columnWidths[2] || 0) + (columnWidths[3] || 0);
  const capacity = templatePageCapacity(columnWidths, layout);
  const rows = [], imageRowIndices = [];
  let used = firstPageUsed, page = 0;
  const nextPage = () => { used = 0; page++; };
  items.forEach((item, index) => {
    const rich = templateRichCell(item.descHtml, item.descOverride || item.description || item.desc);
    const text = rich.userEnteredValue.stringValue;
    const hasPhoto = Boolean(quotationImageReference(item.imageUrl));
    const fit = hasPhoto ? fitTemplatePhoto(imageDimensions[index], descriptionWidth, 220, 2) : null;
    const photoHeight = hasPhoto ? (fit ? Math.max(64, fit.height + 12) : 180) : 0;
    const layoutFor = (from, to, first) => {
      const part = text.slice(from, to), rowItem = first ? item : { displayItem: "Continued" };
      const rowLayout = templateDescriptionLayout({ ...rowItem, imageUrl: undefined, descHtml: undefined, descOverride: undefined, description: part, desc: undefined }, descriptionWidth, fontSize, itemWidth, 1.64, part);
      if (first && !hasPhoto) rowLayout.height = Math.max(rowLayout.height, templateTextRowHeight([
        {value:item.displayItem || item.libraryItem || item.itemCode, width:itemWidth},
        {value:item.unit, width:columnWidths[4]},
      ],fontSize));
      return rowLayout;
    };
    let start = 0, first = true;
    do {
      const photo = first ? photoHeight : 0;
      const whole = layoutFor(start,text.length,first);
      const remaining = capacity - used - photo;
      // Keep normal items together; long items can continue into the remaining
      // space instead of advancing an entire oversized cell to the next page.
      const minimumFragment = Math.min(whole.height, Math.max(100, Math.ceil(fontSize * 1.64 * 3 + 16)));
      if (used > 0 && ((whole.height + photo <= capacity && whole.height > remaining && whole.height < capacity * .36) || remaining < minimumFragment)) nextPage();
      const available = capacity - used - photo;
      let end = text.length;
      if (end > start && layoutFor(start,end,first).height > available) {
        let lo = start + 1, hi = end, best = start;
        while (lo <= hi) {
          const mid = Math.floor((lo + hi) / 2);
          if (layoutFor(start,mid,first).height <= available) { best = mid; lo = mid + 1; } else hi = mid - 1;
        }
        if (best <= start) {
          if (used) { nextPage(); continue; }
          throw new Error("A quotation item cannot fit within the existing print template.");
        }
        end = best;
        const boundary = Math.max(text.lastIndexOf("\n",end-1), text.lastIndexOf(" ",end-1));
        if (boundary > start + Math.floor((end-start)*.82)) end = boundary+1;
        if (end < text.length && /[\uD800-\uDBFF]/.test(text[end-1])) end--;
        if (end <= start) end = best;
      }
      if (first && hasPhoto) {
        imageRowIndices[index] = rows.length;
        rows.push({item, originalIndex:index, serial:index+1, kind:"photo",primary:true,continuation:false,layout:{fontSize,height:photoHeight},photoFit:fit,page});
        used += photoHeight;
      }
      const active = rich.textFormatRuns.filter(run => run.startIndex <= start).at(-1);
      const runs = [...(active ? [{startIndex:0,format:active.format}] : []),
        ...rich.textFormatRuns.filter(run=>run.startIndex>start&&run.startIndex<end).map(run=>({startIndex:run.startIndex-start,format:run.format}))];
      const part=text.slice(start,end);
      const rowLayout=layoutFor(start,end,first);
      rows.push({item:first?item:{displayItem:"Continued"},originalIndex:index,serial:index+1,kind:first?"details":"continuation",primary:first&&!hasPhoto,continuation:!first,descriptionCell:{userEnteredValue:{stringValue:part},textFormatRuns:part?runs:[]},layout:rowLayout,page});
      used += rowLayout.height;
      first=false;start=end;
      if(start<text.length) nextPage();
    } while(start<text.length);
  });
  return {rows,imageRowIndices,fontSize,capacity};
}

// Keep the original template rows and merges. Build physical print ranges
// from the actual height requests, including hidden rows, header, totals,
// terms, and the merged signoff. Only safe item-block boundaries may split.
export function templatePageRanges({printRows,capacity,headerEnd,itemEndRow,extraRows,drawingRows,drawingHeight=0,originalRowHeights,requests,footerStart,footerEnd,footerMerges=[]}) {
  const height=new Map(originalRowHeights),hidden=new Set();
  for (const op of requests) {
    const d=op.updateDimensionProperties;
    if(d?.range?.dimension!=="ROWS") continue;
    for(let r=d.range.startIndex+1;r<=d.range.endIndex;r++){
      if(d.fields.includes("pixelSize"))height.set(r,d.properties.pixelSize);
      if(d.fields.includes("hiddenByUser")){if(d.properties.hiddenByUser)hidden.add(r);else hidden.delete(r);}
    }
  }
  // The drawing was inserted after all base row formatting.
  const actual=r=>r+(drawingRows&&r>=17?1:0);
  const size=r=>hidden.has(r)?0:height.get(r)||21;
  const last=110+extraRows+drawingRows;
  const blocks=[];
  for(let r=2;r<=headerEnd;r++)blocks.push({start:actual(r),end:actual(r),height:size(r)});
  if(drawingRows) blocks.splice(blocks.findIndex(b=>b.start===18),0,{start:17,end:17,height:drawingHeight});
  let previousPage=0;
  for(let i=0;i<printRows.length;i++){
    const p=printRows[i],base=ITEMS_START_ROW+i;
    let end=base,total=size(base);
    if(p.kind==="photo"){i++;end++;total+=size(end);}
    blocks.push({start:actual(base),end:actual(end),height:total,breakBefore:p.page>previousPage});
    previousPage=p.page;
  }
  // Hidden, preformatted unused rows are covered between the adjacent ranges.
  for(let r=itemEndRow+1;r<footerStart;r++)blocks.push({start:actual(r),end:actual(r),height:size(r)});
  // Preserve vertical merges in the native signoff but allow a break between
  // separate bank/signature blocks, including in landscape quotations.
  for(let r=footerStart;r<=footerEnd;){
    let end=r;
    for(let previous=-1;previous!==end;){
      previous=end;
      for(const merge of footerMerges){
        if(merge.startRowIndex+1<=end&&merge.endRowIndex>=r)end=Math.min(footerEnd,Math.max(end,merge.endRowIndex));
      }
    }
    const height=Array.from({length:end-r+1},(_,i)=>size(r+i)).reduce((a,b)=>a+b,0);
    blocks.push({start:actual(r),end:actual(end),height});
    r=end+1;
  }
  let start=2, used=0, breaks=[];
  const result=[];
  for(const block of blocks){
    if(block.height===0)continue;
    if(used && (block.breakBefore || used+block.height>capacity)){
      result.push({start,end:block.start-1,breaks});
      start=block.start;used=0;breaks=[];
    }else if(used)breaks.push(block.start);
    used+=block.height;
  }
  result.push({start,end:last,breaks});
  return result;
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
async function populateNewTemplate(spreadsheetId, auth, payload, imageDimensions = [], read = googleFetch, drawingDimensions = null) {
  const geometryQuery = new URLSearchParams({ includeGridData: "true", fields: "sheets(properties(sheetId,title),merges,data(startRow,startColumn,columnMetadata(pixelSize),rowMetadata(pixelSize),rowData(values(userEnteredValue))))" });
  ["E18:L18", "E2:L17", "E71:L110"].forEach(range => geometryQuery.append("ranges", templateRange(range)));
  const metadata = await read(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?${geometryQuery}`, {}, auth);
  const template = (metadata.sheets || []).find((entry) => entry.properties?.title === TEMPLATE_SHEET);
  const sheet = template?.properties;
  const grids = template?.data || [];
  const itemGrid = grids.find(grid => grid.startRow === ITEMS_START_ROW - 1 && grid.startColumn === 4) || grids[0];
  const measuredColumns = (itemGrid?.columnMetadata || []).map(column => column.pixelSize);
  const columnWidths = adjustedQuotationPrintColumns(measuredColumns);
  const originalRowHeights = new Map(grids.flatMap(grid => (grid.rowMetadata || []).map((row, i) =>
    [(grid.startRow || 0) + i + 1, Number(row.pixelSize) || 0])));
  if (!sheet) throw new Error(`${TEMPLATE_SHEET} was not found in the editable quotation copy`);
  await read(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ requests: [{ updateSpreadsheetProperties: {
      properties: { importFunctionsExternalUrlAccessAllowed: true },
      fields: "importFunctionsExternalUrlAccessAllowed",
    } }, ...[1,3].map(index => ({updateDimensionProperties:{
      range:{sheetId:sheet.sheetId,dimension:"COLUMNS",startIndex:4+index,endIndex:5+index},
      properties:{pixelSize:columnWidths[index]},fields:"pixelSize"
    }}))] }),
  }, auth);
  const items = templateItems(payload);
  if (items.length > ITEMS_END_ROW - ITEMS_START_ROW + 1) throw new Error("The editable quotation template supports 53 line items. Split the quotation before export; no items were discarded.");
  if (!items.length) throw new Error("Add at least one complete quotation item before exporting");
  const meta = payload.meta || {};
  const bodySize=templatePrintTextSize(columnWidths,meta.layout);
  const totalWidth=columnWidths.reduce((a,b)=>a+b,0), leftWidth=columnWidths[0]+columnWidths[1], rightWidth=totalWidth-leftWidth;
  const headerHeight=(row,cells)=>templateTextRowHeight(cells,bodySize,originalRowHeights.get(row)||0);
  const headerWidths=[columnWidths[0],columnWidths[1],columnWidths[2]+columnWidths[3],...columnWidths.slice(4)];
  const headerLabels=PRINT_COLUMN_LABELS.map((value,index)=>({value,width:headerWidths[index],
    fittedFontSize:Math.max(Math.ceil(bodySize*QUOTATION_PRINT_MIN_ATOMIC_PT/QUOTATION_PRINT_FONT_PT),templateFitTextFont(value,headerWidths[index],bodySize,true))}));
  const headerUsed=(originalRowHeights.get(2)||200)+(originalRowHeights.get(15)||21)
    +Array.from({length:8},(_,i)=>headerHeight(i+3,[{value:i+3===8?quotationContactLine(meta):i+3===10?meta.quotationNo:"",width:totalWidth}])).reduce((a,b)=>a+b,0)
    +[["To",meta.clientName],["Company Name",meta.projectName||meta.clientName],["Client Billing Address",meta.clientBillingAddress],["Client GST Number",meta.clientGstNumber]].reduce((sum,[label,value],i)=>sum+headerHeight(11+i,[{value:label,width:leftWidth},{value,width:rightWidth}]),0)
    +headerHeight(16,[{value:safeFileName(meta.quotationTitle||meta.quotationNo||meta.clientName),width:totalWidth}])+headerHeight(17,headerLabels);
  const drawingFrame=meta.drawing?quotationDrawingLayout(drawingDimensions,columnWidths,meta.layout):null;
  const plan = templateContinuationRows(items, columnWidths, meta.layout, imageDimensions,{firstPageUsed:headerUsed+(drawingFrame?.rowHeight||0)});
  const printRows = plan.rows;
  // Insert inside the table only if more physical rows are needed, so the
  // original totals, terms, signoff and footer move together without redesign.
  const extraRows = Math.max(0, printRows.length - (ITEMS_END_ROW - ITEMS_START_ROW + 1));
  const itemEndRow = ITEMS_END_ROW + extraRows;
  const shifted = row => row + (row > ITEMS_END_ROW ? extraRows : 0);
  if (extraRows) await read(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ requests: [{ insertDimension: {
      range: { sheetId: sheet.sheetId, dimension: "ROWS", startIndex: ITEMS_END_ROW - 1, endIndex: ITEMS_END_ROW - 1 + extraRows },
      inheritFromBefore: true,
    } }] }),
  }, auth);
  const bodyFontSize = plan.fontSize;
  const footerMerge = (template.merges || []).find(range => range.startRowIndex === 99 && range.startColumnIndex <= 5 && range.endColumnIndex > 5);
  const footerEnd = Math.max(100, footerMerge?.endRowIndex || 100);
  const pricing = templatePricing(payload);
  const freight = templateCommercials(items, pricing, "freight");
  const installation = templateCommercials(items, pricing, "installation");
  const data = [
    ["G11", meta.clientName], ["G12", meta.projectName || meta.clientName],
    ["E10", meta.quotationNo ? `Refrence Number:${meta.quotationNo}` : "Refrence Number:"],
    ["E9", `Dated: ${templateDate(meta.dateISO)}`], ["C14", meta.tcType || "Equipment"],
    ["G13", meta.clientBillingAddress], ["G14", meta.clientGstNumber],
    ["E16", safeFileName(meta.quotationTitle || meta.quotationNo || meta.clientName)],
    ["G17", "Item Image / Description"], ["H17", ""],
    ["L71", "=SUM(L18:L70)"],
    ["E72", freight.label], ["L72", freight.value],
    ["E73", installation.label], ["L73", installation.value],
    ["K74", quotationPercent(pricing.nonEquipmentDiscountPct, pricing.percentUnit)], ["K75", quotationPercent(pricing.equipmentDiscountPct, pricing.percentUnit)],
    ["K76", quotationPercent(pricing.nonEquipmentGstPct, pricing.percentUnit)], ["K77", quotationPercent(pricing.equipmentGstPct, pricing.percentUnit)],
    ["K78", quotationPercent(pricing.freightInstallGstPct, pricing.percentUnit)],
    ["L74", '=SUMIF($M$18:$M$70,"Non Equipment",$L$18:$L$70)*$K$74'],
    ["L75", '=SUMIF($M$18:$M$70,"Equipment",$L$18:$L$70)*$K$75'],
    ["L76", '=(SUMIF($M$18:$M$70,"Non Equipment",$L$18:$L$70)-L74)*K76'],
    ["L77", '=(SUMIF($M$18:$M$70,"Equipment",$L$18:$L$70)-L75)*K77'],
    ["L78", '=SUM(IF(ISNUMBER(L72),L72,0),IF(ISNUMBER(L73),L73,0))*K78'],
    ["L79", '=ROUNDUP(SUM(L76,L77,L71,IF(ISNUMBER(L72),L72,0),IF(ISNUMBER(L73),L73,0),L78)-L74-L75)'],
  ].map(([a1, value]) => {
    const shiftedA1 = a1.replace(/\d+$/, digits => String(shifted(Number(digits))));
    const shiftedValue = /^L(?:71|74|75|76|77|78|79)$/.test(a1) && typeof value === "string" && value.startsWith("=") && extraRows
      ? value.replace(/(\$?[A-Z]+\$?)(\d+)/g, (match, column, digits) => {
          const row = Number(digits);
          return column + (row === ITEMS_END_ROW ? itemEndRow : shifted(row));
        }) : value;
    return { range: templateRange(shiftedA1), values: [[shiftedValue ?? ""]] };
  });
  const footer = await read(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(templateRange(`E${shifted(100)}:L${shifted(110)}`))}`, {}, auth);
  (footer.values || []).forEach((row, rowIndex) => row.forEach((value, columnIndex) => {
    const updated = quotationSignoffText(value, meta);
    if (updated !== String(value ?? "")) data.push({ range: templateRange(`${String.fromCharCode(69 + columnIndex)}${shifted(100) + rowIndex}`), values: [[updated]] });
  }));
  data.push({ range: templateRange("E8"), values: [[quotationContactLine(meta)]] });
  printRows.forEach(({ item, serial, continuation, primary, kind, photoFit }, index) => {
    const row = ITEMS_START_ROW + index;
    if (!primary) {
      data.push({ range: templateRange(`B${row}:N${row}`), values: [["", "", "", "", continuation ? "Continued" : "", "", "", "", "", "", "", "", ""]] });
      return;
    }
    const rate = item.rateOverride !== undefined && item.rateOverride !== "" ? number(item.rateOverride) : number(item.rate);
    data.push({ range: templateRange(`B${row}:N${row}`), values: [[
      item.category || "", item.subCategory || "", item.itemCode || "", serial,
      item.displayItem || item.libraryItem || item.itemCode || "", kind === "photo" ? templateImageFormula(item.imageUrl, { fit: photoFit }) : "", "",
      item.unit || "", number(item.qty), rate, `=IF(OR(J${row}="",K${row}=""),"",J${row}*K${row})`,
      item.itemType || "Equipment", number(item.rate),
    ]] });
  });
  await read(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchClear`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ranges: [templateRange(`B18:O${itemEndRow}`), templateRange(`E${shifted(80)}:F${shifted(99)}`)] }),
  }, auth);
  await read(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchUpdate`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ valueInputOption: "USER_ENTERED", data }),
  }, auth);
  const requests = [{ updateDimensionProperties: {
    range: { sheetId: sheet.sheetId, dimension: "ROWS", startIndex: ITEMS_START_ROW - 1, endIndex: itemEndRow },
    properties: { hiddenByUser: false }, fields: "hiddenByUser",
  } }];
  // Use one print-scaled type size from company details through the signed footer.
  // Bold headings, borders, colors, fixed columns and letterhead/logo rows remain unchanged.
  const textFormat = { fontFamily: "Montserrat", fontSize: bodyFontSize };
  const fontRange = { sheetId: sheet.sheetId, startRowIndex: 2, endRowIndex: shifted(footerEnd), startColumnIndex: 4, endColumnIndex: 12 };
  requests.push({ repeatCell: {
    range: fontRange,
    cell: { userEnteredFormat: { textFormat, wrapStrategy: "WRAP" } },
    fields: "userEnteredFormat.textFormat.fontFamily,userEnteredFormat.textFormat.fontSize,userEnteredFormat.wrapStrategy",
  } });
  for (const [startColumnIndex, endColumnIndex] of [[4,6],[8,12]]) requests.push({ repeatCell: {
    range: { sheetId: sheet.sheetId, startRowIndex: ITEMS_START_ROW - 1, endRowIndex: ITEMS_START_ROW - 1 + printRows.length, startColumnIndex, endColumnIndex },
    cell: { userEnteredFormat: { verticalAlignment: "MIDDLE" } },
    fields: "userEnteredFormat.verticalAlignment",
  } });
  const width = (from, to) => columnWidths.slice(from, to).reduce((total, value) => total + value, 0);
  const resizeTextRow = (originalRow, cells, minimum = 0) => {
    const row = shifted(originalRow);
    const pixelSize = templateTextRowHeight(cells, bodyFontSize, Math.max(minimum, originalRowHeights.get(originalRow) || 0));
    requests.push({ updateDimensionProperties: {
      range: { sheetId: sheet.sheetId, dimension: "ROWS", startIndex: row - 1, endIndex: row },
      properties: { pixelSize }, fields: "pixelSize",
    } });
  };
  for (let row = 3; row <= 10; row++) resizeTextRow(row, [{ value: row === 8 ? quotationContactLine(meta) : row === 10 ? meta.quotationNo : "", width: width(0,8) }]);
  [
    ["To", meta.clientName], ["Company Name", meta.projectName || meta.clientName],
    ["Client Billing Address", meta.clientBillingAddress], ["Client GST Number", meta.clientGstNumber],
  ].forEach(([label, value], index) => resizeTextRow(11 + index, [
    { value: label, width: width(0,2) }, { value, width: width(2,8) },
  ]));
  resizeTextRow(16, [{ value: safeFileName(meta.quotationTitle || meta.quotationNo || meta.clientName), width: width(0,8) }]);
  // Fit short headings by complete words (never break "Quantity" mid-word),
  // and currency/quantity by the whole value. Only narrow cells that cannot
  // hold the common font are adjusted; all prose retains the common font.
  const fittedCell = (row, column, value, columnWidth, words = false, span = 1, rowSpan = 1) => {
    const fitted = templateFitTextFont(value, columnWidth, bodyFontSize, words);
    const minimum = Math.min(bodyFontSize, Math.ceil(bodyFontSize * QUOTATION_PRINT_MIN_ATOMIC_PT / QUOTATION_PRINT_FONT_PT));
    const size = Math.max(minimum, fitted);
    // Keep a readable floor; if an exceptionally large token cannot fit at
    // that size, wrap and reserve its full height rather than clipping it.
    requests.push({ repeatCell: {
      range: { sheetId: sheet.sheetId, startRowIndex: row - 1, endRowIndex: row - 1 + rowSpan, startColumnIndex: column, endColumnIndex: column + span },
      cell: { userEnteredFormat: { wrapStrategy: words || fitted < minimum ? "WRAP" : "CLIP", textFormat: { fontSize: size } } },
      fields: "userEnteredFormat.wrapStrategy,userEnteredFormat.textFormat.fontSize",
    } });
    return { value, width: columnWidth, fittedFontSize: size };
  };
  const mergedHeaderWidths = [columnWidths[0], columnWidths[1], width(2,4), ...columnWidths.slice(4)];
  const headerColumns = [4,5,6,8,9,10,11];
  resizeTextRow(17, PRINT_COLUMN_LABELS.map((value, index) => fittedCell(17, headerColumns[index], value, mergedHeaderWidths[index], true, index === 2 ? 2 : 1)));
  const summary = printPreviewModel({ rows: items, pricing: { ...pricing, certificationAmount: 0 } }).summary;
  summary.forEach((entry, index) => {
    const originalRow = 71 + index, row = shifted(originalRow);
    // The legacy Grand Total row can be unmerged even though its unused cells
    // visually form one label block. WRAP then confines the label to E alone.
    // Keep the same total/percentage columns, but join their unused label cells.
    const labelEnd = entry.pct == null ? 11 : 10;
    const intersecting = (template.merges || []).filter(r => r.startRowIndex < originalRow && r.endRowIndex > originalRow - 1 &&
      r.startColumnIndex < labelEnd && r.endColumnIndex > 4);
    const merges = intersecting.filter(r => r.startRowIndex === originalRow - 1 && r.endRowIndex === originalRow &&
      r.startColumnIndex >= 4 && r.endColumnIndex <= labelEnd);
    if (merges.length !== intersecting.length) throw new Error("The quotation total-label layout has changed. Review the template before exporting.");
    const summaryGrid = grids.find(grid => grid.startRow === 70 && grid.startColumn === 4);
    const labelCells = summaryGrid?.rowData?.[originalRow - 71]?.values || [];
    const occupied = labelCells.slice(1, labelEnd - 4).some(cell => {
      const value = cell?.userEnteredValue;
      return value && Object.values(value).some(v => v !== "");
    });
    if (occupied) throw new Error("The quotation summary label has additional populated cells. No cells were merged.");
    const exact = merges.some(r => r.startColumnIndex === 4 && r.endColumnIndex === labelEnd);
    if (!exact) {
      merges.forEach(r => requests.push({ unmergeCells: { range: { ...r, sheetId: sheet.sheetId, startRowIndex: row-1, endRowIndex: row } } }));
      requests.push({ mergeCells: { range: { sheetId: sheet.sheetId, startRowIndex: row-1, endRowIndex: row,
        startColumnIndex: 4, endColumnIndex: labelEnd }, mergeType: "MERGE_ALL" } });
    }
    const value = typeof entry.value === "number" ? printMoney(entry.value) : entry.value;
    resizeTextRow(originalRow, [
      { value: entry.label, width: width(0, labelEnd - 4) },
      ...(entry.pct == null ? [] : [fittedCell(row, 10, entry.pct, columnWidths[6])]),
      typeof entry.value === "number" ? fittedCell(row, 11, value, columnWidths[7]) : { value, width: columnWidths[7] },
    ]);
  });
  const merge = (startRowIndex, endRowIndex, startColumnIndex, endColumnIndex) => ({
    mergeCells: { range: { sheetId: sheet.sheetId, startRowIndex, endRowIndex, startColumnIndex, endColumnIndex }, mergeType: "MERGE_ALL" }
  });
  requests.push(merge(16,17,6,8));
  requests.push({ repeatCell: {
    range: { sheetId: sheet.sheetId, startRowIndex:16, endRowIndex:17, startColumnIndex:6, endColumnIndex:8 },
    cell: { userEnteredFormat:{ horizontalAlignment:"CENTER", verticalAlignment:"MIDDLE", wrapStrategy:"WRAP" } },
    fields:"userEnteredFormat.horizontalAlignment,userEnteredFormat.verticalAlignment,userEnteredFormat.wrapStrategy"
  } });
  [freight, installation].forEach((commercial, index) => {
    const rowIndex = shifted(72 + index) - 1;
    requests.push({ repeatCell: {
      range: { sheetId: sheet.sheetId, startRowIndex: rowIndex, endRowIndex: rowIndex + 1, startColumnIndex: 4, endColumnIndex: 12 },
      cell: { userEnteredFormat: { verticalAlignment: "MIDDLE" } },
      fields: "userEnteredFormat.verticalAlignment",
    } });

  });
  [
    [10, 11, ITEMS_START_ROW - 1, itemEndRow],
    [11, 12, ITEMS_START_ROW - 1, shifted(79)],
    [13, 14, ITEMS_START_ROW - 1, itemEndRow],
  ].forEach(([startColumnIndex, endColumnIndex, startRowIndex, endRowIndex]) => {
    requests.push({ repeatCell: {
      range: { sheetId: sheet.sheetId, startRowIndex, endRowIndex, startColumnIndex, endColumnIndex },
      cell: { userEnteredFormat: { numberFormat: { type: "CURRENCY", pattern: QUOTATION_CURRENCY_FORMAT } } },
      fields: "userEnteredFormat.numberFormat",
    } });
  });
  requests.push({ repeatCell: {
    range: { sheetId: sheet.sheetId, startRowIndex: ITEMS_START_ROW - 1, endRowIndex: itemEndRow, startColumnIndex: 9, endColumnIndex: 10 },
    cell: { userEnteredFormat: { numberFormat: { type: "NUMBER", pattern: QUOTATION_QUANTITY_FORMAT } } },
    fields: "userEnteredFormat.numberFormat",
  } });
  printRows.forEach(({ descriptionCell, layout: rowLayout, kind, item, primary }, index) => {
    const rowIndex = ITEMS_START_ROW - 1 + index;
    const mergedRange = { sheetId: sheet.sheetId, startRowIndex: rowIndex, endRowIndex: rowIndex + 1, startColumnIndex: 6, endColumnIndex: 8 };
    // Values always live in G, the top-left cell of the merged G:H area.
    if (kind === "photo") {
      requests.push({ repeatCell: {
        range: mergedRange,
        cell: { userEnteredFormat: { horizontalAlignment: "CENTER", verticalAlignment: "MIDDLE", padding: { top: 2, bottom: 2, left: 3, right: 3 } } },
        fields: "userEnteredFormat.horizontalAlignment,userEnteredFormat.verticalAlignment,userEnteredFormat.padding",
      } });
      for (const column of [4,5,8,9,10,11]) requests.push(merge(rowIndex,rowIndex+2,column,column+1));
    } else {
      requests.push({ updateCells: {
        range: { ...mergedRange, endColumnIndex: 7 },
        rows: [{ values: [{
          ...descriptionCell,
          userEnteredFormat: { wrapStrategy: "WRAP", horizontalAlignment: "LEFT", verticalAlignment: "TOP",
            padding: { top: 6, bottom: 6, left: 6, right: 6 }, textFormat: { fontFamily: "Montserrat", fontSize: rowLayout.fontSize } },
        }] }],
        fields: "userEnteredValue,textFormatRuns,userEnteredFormat.wrapStrategy,userEnteredFormat.horizontalAlignment,userEnteredFormat.verticalAlignment,userEnteredFormat.padding,userEnteredFormat.textFormat.fontFamily,userEnteredFormat.textFormat.fontSize",
      } });
    }
    requests.push(merge(rowIndex,rowIndex+1,6,8));
    const numericCells = [];
    if (primary) {
      const rate = number(item.rateOverride !== undefined && item.rateOverride !== "" ? item.rateOverride : item.rate);
      if (Number.isInteger(Number(formatQuotationQuantity(item.qty)))) requests.push({repeatCell:{
        range:{sheetId:sheet.sheetId,startRowIndex:rowIndex,endRowIndex:rowIndex+(kind==="photo"?2:1),startColumnIndex:9,endColumnIndex:10},
        cell:{userEnteredFormat:{numberFormat:{type:"NUMBER",pattern:"0"}}},fields:"userEnteredFormat.numberFormat"
      }});
      numericCells.push(
        fittedCell(rowIndex + 1, 5, item.displayItem || item.libraryItem || item.itemCode, columnWidths[1], true, 1, kind === "photo" ? 2 : 1),
        fittedCell(rowIndex + 1, 4, String(printRows[index].serial), columnWidths[0], false, 1, kind === "photo" ? 2 : 1),
        fittedCell(rowIndex + 1, 9, formatQuotationQuantity(item.qty), columnWidths[5], false, 1, kind === "photo" ? 2 : 1),
        fittedCell(rowIndex + 1, 10, printMoney(rate), columnWidths[6], false, 1, kind === "photo" ? 2 : 1),
        fittedCell(rowIndex + 1, 11, printMoney(number(item.qty) * rate), columnWidths[7], false, 1, kind === "photo" ? 2 : 1),
      );
    }
    // Sheets auto-fit is unreliable for merged text cells. The row plan uses
    // the combined column width, fixed legible font and conservative wrapping.
    requests.push({ updateDimensionProperties: {
      range: { sheetId: sheet.sheetId, dimension: "ROWS", startIndex: rowIndex, endIndex: rowIndex + 1 },
      properties: { pixelSize: primary && kind === "details" ? Math.max(rowLayout.height, templateTextRowHeight([
        { value: item.displayItem || item.libraryItem || item.itemCode, width: columnWidths[1] },
        { value: item.unit, width: columnWidths[4] },
        ...numericCells,
      ], bodyFontSize)) : rowLayout.height }, fields: "pixelSize",
    } });
  });
  if (ITEMS_START_ROW + printRows.length <= itemEndRow) requests.push({ updateDimensionProperties: {
    range: { sheetId: sheet.sheetId, dimension: "ROWS", startIndex: ITEMS_START_ROW - 1 + printRows.length, endIndex: itemEndRow },
    properties: { hiddenByUser: true }, fields: "hiddenByUser",
  } });
  const terms = (meta.termsAndConditions || []).map((term) => clean(plainText(term)) ? term : "").filter(Boolean);
  if (terms.length > 20) throw new Error("The editable quotation template supports 20 separate terms. Combine clauses before export so no terms are discarded.");
  requests.push({ updateDimensionProperties: {
    range: { sheetId: sheet.sheetId, dimension: "ROWS", startIndex: shifted(80) - 1, endIndex: shifted(99) },
    properties: { hiddenByUser: false }, fields: "hiddenByUser",
  } });
  terms.forEach((term, index) => {
    const rowIndex = shifted(80) - 1 + index;
    const termCell = templateRichCell(term, plainText(term));
    resizeTextRow(80 + index, [{ value: termCell.userEnteredValue.stringValue, width: width(1,8) }]);
    requests.push({ updateCells: {
      range: { sheetId: sheet.sheetId, startRowIndex: rowIndex, endRowIndex: rowIndex + 1, startColumnIndex: 4, endColumnIndex: 6 },
      rows: [{ values: [{ userEnteredValue: { numberValue: index + 1 } }, termCell] }],
      fields: "userEnteredValue,textFormatRuns",
    } });
  });
  if (terms.length < 20) requests.push({ updateDimensionProperties: {
    range: { sheetId: sheet.sheetId, dimension: "ROWS", startIndex: shifted(80) - 1 + terms.length, endIndex: shifted(99) },
    properties: { hiddenByUser: true }, fields: "hiddenByUser",
  } });
  const signoff = quotationSignoffText(footer.values?.[0]?.[1] || "", meta);
  if (signoff) {
    const spanHeight = Array.from({ length: footerEnd - 99 }, (_, i) => originalRowHeights.get(100 + i) || 0).reduce((sum, h) => sum + h, 0);
    const required = templateTextRowHeight([{ value: signoff, width: width(1,8) }], bodyFontSize);
    if (required > spanHeight) resizeTextRow(100, [], (originalRowHeights.get(100) || 0) + required - spanHeight);
  }
  await read(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ requests }),
  }, auth);
  let drawingRows=0;
  if(meta.drawing) {
    const drawing=verifiedQuotationDrawing(meta.drawing);
    const frame=quotationDrawingLayout(drawingDimensions,columnWidths,meta.layout);
    if(!frame) throw new Error("The selected quotation drawing could not be sized. Re-upload a valid PNG or JPEG.");
    // Insert AFTER building the original layout. Sheets moves the header,
    // item rows, merges and all existing formulas together automatically.
    const rowIndex=ITEMS_START_ROW-2;
    const range={sheetId:sheet.sheetId,startRowIndex:rowIndex,endRowIndex:rowIndex+1,startColumnIndex:4,endColumnIndex:12};
    const drawingRequests=[
      {insertDimension:{range:{sheetId:sheet.sheetId,dimension:"ROWS",startIndex:rowIndex,endIndex:rowIndex+1},inheritFromBefore:false}},
      {mergeCells:{range,mergeType:"MERGE_ALL"}},
      {updateDimensionProperties:{range:{sheetId:sheet.sheetId,dimension:"ROWS",startIndex:rowIndex,endIndex:rowIndex+1},properties:{pixelSize:frame.rowHeight,hiddenByUser:false},fields:"pixelSize,hiddenByUser"}},
      {updateCells:{range:{...range,endColumnIndex:5},rows:[{values:[{userEnteredValue:{formulaValue:templateImageFormula(drawing.imageUrl,{fit:frame})},userEnteredFormat:{backgroundColor:{red:1,green:1,blue:1},horizontalAlignment:"CENTER",verticalAlignment:"MIDDLE",padding:{top:8,bottom:8,left:8,right:8},wrapStrategy:"CLIP"}}]}],fields:"userEnteredValue,userEnteredFormat.backgroundColor,userEnteredFormat.horizontalAlignment,userEnteredFormat.verticalAlignment,userEnteredFormat.padding,userEnteredFormat.wrapStrategy"}}
    ];
    await read(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({requests:drawingRequests})},auth);
    drawingRows=1;
  }
  const shiftedOriginalHeights=new Map([...originalRowHeights].map(([row,height])=>[shifted(row),height]));
  if(!shiftedOriginalHeights.has(2))shiftedOriginalHeights.set(2,200);
  const pageRanges=templatePageRanges({printRows,capacity:plan.capacity,headerEnd:17,itemEndRow,extraRows,drawingRows,drawingHeight:drawingFrame?.rowHeight||0,originalRowHeights:shiftedOriginalHeights,requests,footerStart:shifted(100),footerEnd:shifted(110),footerMerges:(template.merges||[]).filter(m=>m.startRowIndex>=99&&m.startColumnIndex<12&&m.endColumnIndex>4).map(m=>({...m,startRowIndex:m.startRowIndex+extraRows,endRowIndex:m.endRowIndex+extraRows}))});
  return { sheetId: sheet.sheetId, imageRowIndices: plan.imageRowIndices, extraRows:extraRows+drawingRows, drawingRows, pageRanges };

}
export async function assembleNativeQuotationPages(pageRanges, renderRange) {
  const {PDFDocument}=await import("pdf-lib");
  const combined=await PDFDocument.create();
  const render=async range=>{
    const part=await PDFDocument.load(await renderRange(range));
    if(part.getPageCount()===1)return [part];
    // Sheets may round a page boundary differently depending on actual fonts.
    // Split only between independent native blocks, never through a merged
    // photo/details item, and reject rather than send a clipped quotation.
    const cuts=(range.breaks||[]).filter(r=>r>range.start&&r<=range.end);
    if(!cuts.length)throw new Error("A quotation block exceeds a printable page. Please shorten the item title or divide its specification.");
    const midpoint=cuts.at(-1);
    const first={start:range.start,end:midpoint-1,breaks:cuts.filter(c=>c<midpoint)};
    const second={start:midpoint,end:range.end,breaks:cuts.filter(c=>c>midpoint)};
    return [...await render(first),...await render(second)];
  };
  // Google applies an export-specific throttle. Never dispatch overlapping
  // ranges: a single quotation should not produce a burst of export requests.
  for(const range of pageRanges){
    for(const part of await render(range)){
      const [page]=await combined.copyPages(part,[0]);combined.addPage(page);
    }
  }
  return Buffer.from(await combined.save());
}

export function quotationRetryAfterMs(value, now=Date.now()){
  const raw=String(value||"").trim();
  const seconds=Number(raw);
  if(raw && Number.isFinite(seconds)&&seconds>=0)return Math.ceil(seconds*1000);
  const date=Date.parse(raw);
  return Number.isFinite(date)?Math.max(0,date-now):0;
}

export function createThrottledQuotationRenderer({fetcher=fetch,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms)),spacingMs=2200,maxInlineWaitMs=8000}={}){
  let requested=false;
  return async (url,token)=>{
    if(requested)await sleep(spacingMs);
    requested=true;
    let response=await fetcher(url,{headers:{Authorization:`Bearer ${token}`}});
    for(let attempt=0;[429,503].includes(response.status)&&attempt<2;attempt++){
      const delay=Math.max(3000*2**attempt,quotationRetryAfterMs(response.headers?.get?.("Retry-After")));
      if(delay>maxInlineWaitMs)break;
      await sleep(delay);
      response=await fetcher(url,{headers:{Authorization:`Bearer ${token}`}});
    }
    if([429,503].includes(response.status)){
      // This failure occurs before any PDF upload. The caller may resume the
      // signed prepared copy safely, but must not retry an ambiguous upload.
      const wait=Math.max(30000,quotationRetryAfterMs(response.headers?.get?.("Retry-After")));
      throw Object.assign(new Error("Google is temporarily limiting PDF exports. Your prepared working quote is saved. Retry the PDF after the cooldown; no new working copy is needed."),{status:429,code:"QUOTE_PDF_RATE_LIMITED",retryAfterMs:wait});
    }
    if(!response.ok)throw new Error(`New Template PDF export failed (${response.status})`);
    return Buffer.from(await response.arrayBuffer());
  };
}

async function exportNewTemplatePdf(spreadsheetId, sheetId, auth, layout, extraRows = 0, pageRanges = []) {
  const token = await getAccessToken(auth);
  const throttled=createThrottledQuotationRenderer();
  const renderRange=async range=>{
    const params = new URLSearchParams({
      format:"pdf",gid:String(sheetId),range: range ? `E${range.start}:L${range.end}` : `E2:L${110 + extraRows}`, size: "A4",
      portrait: layout === "landscape" ? "false" : "true", fitw: "true",
      sheetnames:"false",printtitle:"false",pagenumbers:range?"false":"true",gridlines:"false",fzr:"false",
      top_margin: "0.2", bottom_margin: "0.2", left_margin: "0.2", right_margin: "0.2",
    });
    const url=`https://docs.google.com/spreadsheets/d/${spreadsheetId}/export?${params}`;
    return throttled(url,token);
  };
  return pageRanges.length?assembleNativeQuotationPages(pageRanges,renderRange):renderRange(null);
}

export async function waitForQuotationImages(spreadsheetId, auth, payload, { read = googleFetch, sleep = ms => new Promise(resolve => setTimeout(resolve, ms)), attempts = 6, imageRowIndices = [], drawingRows = 0 } = {}) {
  const images = templateItems(payload).map((item, index) => ({ item, index: imageRowIndices[index] ?? index })).filter(({ item }) => item.imageUrl);
  if (!images.length && !drawingRows) return;
  let failures = [], drawingFailed=false;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    await sleep(1200);
    const itemStart=ITEMS_START_ROW+drawingRows;
    const result = images.length ? await read(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?ranges=${encodeURIComponent(templateRange(`G${itemStart}:G${itemStart+Math.max(...images.map(image=>image.index))}`))}&includeGridData=true&fields=sheets.data.rowData.values(effectiveValue,formattedValue)`, {}, auth) : {};
    const rows = result.sheets?.[0]?.data?.[0]?.rowData || [];
    if(drawingRows) {
      const dr=await read(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?ranges=${encodeURIComponent(templateRange("E17"))}&includeGridData=true&fields=sheets.data.rowData.values(userEnteredValue,effectiveValue,formattedValue)`,{},auth);
      const drawingCell=dr.sheets?.[0]?.data?.[0]?.rowData?.[0]?.values?.[0];
      drawingFailed=!drawingCell?.userEnteredValue?.formulaValue || Boolean(drawingCell?.effectiveValue?.errorValue) || /^#(?:REF!|ERROR!|VALUE!|N\/A)/.test(drawingCell?.formattedValue||"");
    }
    failures = images.filter(({ index }) => {
      const cell = rows[index]?.values?.[0];
      return cell?.effectiveValue?.errorValue || /^#(?:REF!|ERROR!|VALUE!|N\/A)/.test(cell?.formattedValue || '');
    });
    if (!failures.length && !drawingFailed && attempt > 0) return;
  }
  if(drawingFailed) throw new Error("The quotation drawing could not load. Select a valid standard drawing and retry.");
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
  let drawingDimensions=null;
  if(meta.drawing) {
    const drawing=verifiedQuotationDrawing(meta.drawing);
    const downloaded=await (dependencies.downloadDrawing||downloadQuotationImage)(drawing.imageUrl);
    drawingDimensions=quotationPhotoDimensions(downloaded.body);
    if(!drawingDimensions||!['image/png','image/jpeg'].includes(downloaded.contentType)) throw new Error("Quotation drawing must be a valid PNG or JPEG.");
  }
  const { copy, auth } = await (dependencies.copy || copyNewTemplate)(baseName);
  const state = { phase: 'copied', fileId: copy.id, auth, baseName, imageDimensions: Array.isArray(validatedDimensions) ? validatedDimensions : [], drawingDimensions,
    workingCopyUrl: copy.webViewLink || `https://docs.google.com/spreadsheets/d/${copy.id}/edit` };
  return { ok: true, payload, exportToken: createQuotationExportReceipt(state, payload, user), workingCopyUrl: state.workingCopyUrl };
}

export async function prepareQuotationPdfExport(payload, token, user, dependencies = {}) {
  const state = readQuotationExportReceipt(token, payload, user, 'copied');
  const prepared = await (dependencies.populate || populateNewTemplate)(state.fileId, state.auth, payload, state.imageDimensions || [], undefined, state.drawingDimensions || null);
  const sheetId = typeof prepared === "number" ? prepared : prepared.sheetId;
  return { ok: true, exportToken: createQuotationExportReceipt({ ...state, phase: 'prepared', sheetId, imageRowIndices: prepared.imageRowIndices || [], extraRows: prepared.extraRows || 0, drawingRows: prepared.drawingRows || 0, pageRanges:prepared.pageRanges || [] }, payload, user), workingCopyUrl: state.workingCopyUrl };
}

export async function finishQuotationPdfExport(payload, token, user, dependencies = {}) {
  const state = readQuotationExportReceipt(token, payload, user, 'prepared');
  await (dependencies.wait || waitForQuotationImages)(state.fileId, state.auth, payload, { imageRowIndices: state.imageRowIndices || [], drawingRows: state.drawingRows || 0 });
  const pdf = await (dependencies.render || exportNewTemplatePdf)(state.fileId, state.sheetId, state.auth, payload.meta?.layout || 'portrait', state.extraRows || 0,state.pageRanges || []);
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
