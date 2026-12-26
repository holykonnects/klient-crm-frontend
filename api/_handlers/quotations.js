import { SHEETS } from "../_lib/crmConfig.js";
import { appendValues, appendedRowNumber, buildRow, columnName, getSheetsAuthSubjects, getValues, resolveSheetTitle, rowsToObjects, updateCell, updateValues } from "../_lib/googleSheets.js";
import { buildQuotationSetWorkbook } from "../_lib/quotationSetExport.js";
import { exportQuotationToDrive, startQuotationPdfExport, prepareQuotationPdfExport, finishQuotationPdfExport } from "../_lib/quotationPdfExport.js";
import { readQuotationExportReceipt } from "../_lib/quotationExportReceipt.js";
import { resolveQuotationContactPayload } from "../../src/utils/quotationLeadOptions.js";
import { getSavedQuote, listSavedQuotes, saveQuoteRevision } from "../_lib/quotationRegister.js";
import { parseQuotationAdminTable } from "../_lib/quotationAdmin.js";
import { buildTermsCatalog } from "../_lib/quotationTerms.js";
import { resolveLeadOwnerIdentity } from "../_lib/leadSourceIdentity.js";
import { quotationImageReference, resolveQuotationImages, downloadQuotationImage } from "../_lib/quotationImages.js";
import { footballCatalogueKey, footballCatalogueRates, footballRateIssues } from "../../src/utils/footballRateCatalogue.js";
import { fieldEventIssues } from "../../src/components/fieldEventPackages.js";
import { requireSession, verifySignedToken } from "../_lib/sessionAuth.js";
import { uploadQuotationImage, attachQuotationCatalogPreviews } from "../_lib/quotationImageUpload.js";
import { getQuotationPrintTemplate } from "../_lib/quotationPrintTemplate.js";
import { listQuotationDrawings, uploadStandardQuotationDrawing, verifiedQuotationDrawing } from "../_lib/quotationDrawingLibrary.js";

export const QUOTATION_ENGINE_VERSION = "quotation-v1";
const SHEETS_SCOPE = "https://www.googleapis.com/auth/spreadsheets";
const ADMIN_TABLES = {
  equipment: { book: "standard", sheetNames: ["Equipment BD"], readOnly: ["concat"] },
  terms: { book: "standard", sheetNames: ["tc"], readOnly: [] },
  rates: { book: "athletic", sheetNames: ["Rate Library"], readOnly: [] },
  presets: { book: "athletic", sheetNames: ["Presets"], readOnly: [] },
  lists: { book: "athletic", sheetNames: ["Lists"], readOnly: [] },
};

function clean(value) {
  return String(value ?? "").trim();
}

function normalizeHeader(value) {
  return clean(value).toLowerCase().replace(/[^a-z0-9]/g, "");
}

function pick(row, names) {
  for (const name of names) {
    if (row[name] != null && clean(row[name])) return row[name];
  }
  const normalized = Object.fromEntries(Object.keys(row).map((key) => [normalizeHeader(key), key]));
  for (const name of names) {
    const key = normalized[normalizeHeader(name)];
    if (key && clean(row[key])) return row[key];
  }
  return "";
}

function canUseQuotation(user, rows) {
  const username = clean(user).toLowerCase();
  if (!username) return false;
  const row = rows.find((r) => clean(r["Login Username"]).toLowerCase() === username);
  if (!row) return false;
  if (clean(row.Role).toLowerCase() === "admin") return true;
  return clean(row["Page Access"]).split(",").map((x) => clean(x).toLowerCase()).includes("quotation");
}

function isAdmin(user, rows) {
  const username = clean(user).toLowerCase();
  return rows.some((row) => clean(row["Login Username"]).toLowerCase() === username && clean(row.Role).toLowerCase() === "admin");
}

function isRegisterUnavailable(error) {
  return /Quotation Register is not writable/i.test(error?.message || "");
}

function tableSpreadsheet(definition) {
  return definition.book === "athletic"
    ? SHEETS.quotations.athleticSpreadsheetId
    : SHEETS.quotations.referenceSpreadsheetId;
}

function adminSheetAuthCandidates() {
  return getSheetsAuthSubjects().map((subject) => ({ scopes: [SHEETS_SCOPE], subject }));
}

async function readAdminSheet(spreadsheetId, definition, auth) {
  const sheetName = await resolveSheetTitle(spreadsheetId, definition.sheetNames, auth);
  const values = await getValues(spreadsheetId, sheetName, "", auth);
  return { sheetName, values };
}

function adminSheetAuthFailure(auth, error) {
  const identity = auth.subject || `service account ${process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || process.env.GOOGLE_CLIENT_EMAIL || "(not configured)"}`;
  return `${identity}: ${error?.message || "Access denied"}`;
}

function adminSheetAccessError(table, spreadsheetId, failures) {
  return new Error(`Google Sheets denied access to ${ADMIN_TABLES[table].sheetNames[0]} in spreadsheet ${spreadsheetId}. Identities tried: ${failures.join("; ")}`);
}

async function getAdminTable(table, user) {
  const definition = ADMIN_TABLES[table];
  if (!definition) throw new Error(`Unknown quotation configuration table: ${table}`);
  const loginRows = await getLoginRows();
  if (!isAdmin(user, loginRows)) { const error = new Error("Admin access is required"); error.status = 403; throw error; }
  const spreadsheetId = tableSpreadsheet(definition);
  const failures = [];
  for (const auth of adminSheetAuthCandidates()) {
    try {
      const { sheetName, values } = await readAdminSheet(spreadsheetId, definition, auth);
      const parsed = parseQuotationAdminTable(values);
      return { ok: true, table, sheetName, ...parsed, readOnly: definition.readOnly, engineVersion: QUOTATION_ENGINE_VERSION };
    } catch (error) { failures.push(adminSheetAuthFailure(auth, error)); }
  }
  throw adminSheetAccessError(table, spreadsheetId, failures);
}

async function readBackRateRow(spreadsheetId,sheetName,headers,rowNumber,auth,expected = {}) {
  if(!rowNumber)return null;
  try {
    const values=await getValues(spreadsheetId,sheetName,`A${rowNumber}:${columnName(headers.length)}${rowNumber}`,auth);
    if(!values[0]||!values[0].some(value=>clean(value)))return null;
    const row={...Object.fromEntries(headers.map((header,index)=>[header,values[0][index]??""])),__rowNumber:rowNumber};
    const identity=["Item","Scope","System","Include Default"];
    if(identity.some(k=>expected[k]!=null && clean(row[k]).toLowerCase()!==clean(expected[k]).toLowerCase()))return null;
    return clean(row.Item)?row:null;
  } catch {return null;}
}
async function saveAdminRow(table, user, submitted) {
  const definition = ADMIN_TABLES[table];
  if (!definition) throw new Error(`Unknown quotation configuration table: ${table}`);
  const loginRows = await getLoginRows();
  if (!isAdmin(user, loginRows)) { const error = new Error("Admin access is required"); error.status = 403; throw error; }
  const spreadsheetId = tableSpreadsheet(definition);
  const rowNumber = Number(submitted.__rowNumber) || 0;
  if (table === "rates") {
    if (!clean(submitted.Item) || !clean(submitted.Scope) || !["yes", "no"].includes(clean(submitted["Include Default"]).toLowerCase())) {
      const error = new Error("Select Include Default (Yes or No), Scope, and enter an Item name.");
      error.status = 400;
      throw error;
    }
    submitted = { ...submitted, Item: clean(submitted.Item), System: clean(submitted.System) || "ALL", "Qty Driver": clean(submitted["Qty Driver"]) || "MANUAL" };
  }
  const failures = [];
  let saved;
  for (const auth of adminSheetAuthCandidates()) {
    let sheetName;
    let headers;
    let editableHeaders;
    let mutationStarted = false;
    try {
      const sheet = await readAdminSheet(spreadsheetId, definition, auth);
      sheetName = sheet.sheetName;
      const parsed = parseQuotationAdminTable(sheet.values);
      headers = parsed.headers;
      if (table === "rates" && footballCatalogueKey(submitted)) {
        const matches = parsed.rows.filter(row => footballCatalogueKey(row) === footballCatalogueKey(submitted) && row.__rowNumber !== rowNumber);
        if (matches.length) { const error = new Error("Football item is already mapped in the rate library. Refresh and edit the existing row."); error.status = 409; throw error; }
      }
      if (!headers.length) throw new Error(`No headers were found in quotation configuration sheet: ${sheetName}`);
      editableHeaders = headers.filter((header) => header && !definition.readOnly.includes(header));
      if (rowNumber >= 2 && table === "rates") {
        mutationStarted = true;
        await updateValues(spreadsheetId, sheetName, rowNumber, buildRow(headers, submitted, { timestampFields: [] }), auth);
        const savedRow=await readBackRateRow(spreadsheetId,sheetName,headers,rowNumber,auth,submitted);
        return { ok: true, created: false, rowNumber, savedRow, engineVersion: QUOTATION_ENGINE_VERSION };
      }
      if (rowNumber >= 2) {
        const firstHeader = editableHeaders[0];
        mutationStarted = Boolean(firstHeader);
        if (firstHeader) await updateCell(spreadsheetId, sheetName, rowNumber, headers.indexOf(firstHeader) + 1, submitted[firstHeader] ?? "", auth);
        saved = { auth, sheetName, headers, editableHeaders };
      } else {
        mutationStarted = true;
        const appended = await appendValues(spreadsheetId, sheetName, buildRow(headers, submitted, { timestampFields: [] }), auth);
        saved = { auth, sheetName, headers, createdRow: appendedRowNumber(appended) };
      }
      break;
    } catch (error) {
      // A lost write response must not cause another append under a different identity.
      if (error.status || (mutationStarted && ![401, 403].includes(error.googleStatus))) throw error;
      failures.push(adminSheetAuthFailure(auth, error));
    }
  }
  if (!saved) throw adminSheetAccessError(table, spreadsheetId, failures);

  if (rowNumber >= 2) {
    await Promise.all(saved.editableHeaders.slice(1).map((header) =>
      updateCell(spreadsheetId, saved.sheetName, rowNumber, saved.headers.indexOf(header) + 1, submitted[header] ?? "", saved.auth)
    ));
    return { ok: true, created: false, rowNumber, engineVersion: QUOTATION_ENGINE_VERSION };
  }

  const { createdRow, headers, sheetName, auth } = saved;
  if (table === "equipment" && createdRow && headers.includes("concat")) {
    const concatColumn = headers.indexOf("concat") + 1;
    await updateCell(spreadsheetId, sheetName, createdRow, concatColumn, `=A${createdRow}&" : "&B${createdRow}&" : "&C${createdRow}`, auth);
  }
  const savedRow=table==="rates"?await readBackRateRow(spreadsheetId,sheetName,headers,createdRow,auth,submitted):undefined;
  return { ok: true, created: true, rowNumber: createdRow, savedRow, engineVersion: QUOTATION_ENGINE_VERSION };
}

async function setRateDefault(user, selection = {}) {
  if (!isAdmin(user, await getLoginRows())) {
    const error = new Error("Admin access is required"); error.status = 403; throw error;
  }
  if (typeof selection.checked !== "boolean") {
    const error = new Error("Select or clear the default tick."); error.status = 400; throw error;
  }
  const value = selection.checked ? "Yes" : "No";
  const definition = ADMIN_TABLES.rates;
  const spreadsheetId = tableSpreadsheet(definition);
  let candidate;
  if (!selection.rowNumber && selection.catalogKey) {
    candidate = footballCatalogueRates((await getCatalog()).data).find(row => row.__catalogKey === selection.catalogKey);
    if (!candidate) { const error = new Error("Football item is no longer available in Equipment BD. Refresh the library."); error.status = 400; throw error; }
  }
  const failures = [];
  for (const auth of adminSheetAuthCandidates()) {
    let mutationStarted = false;
    try {
      const { sheetName, values } = await readAdminSheet(spreadsheetId, definition, auth);
      const { headers, rows } = parseQuotationAdminTable(values);
      const column = headers.indexOf("Include Default") + 1;
      if (!column) throw new Error("Include Default column is missing.");
      let row;
      if (selection.catalogKey) {
        const matches = rows.filter(entry => footballCatalogueKey(entry) === selection.catalogKey);
        if (matches.length > 1) { const error = new Error("Duplicate football rate mappings. Resolve them before setting defaults."); error.status = 409; throw error; }
        row = matches[0];
      } else {
        row = rows.find(entry => entry.__rowNumber === Number(selection.rowNumber));
        if (!row || clean(row.Item) !== clean(selection.item) || clean(row.Scope) !== clean(selection.scope) || clean(row.System) !== clean(selection.system)) {
          const error = new Error("Rate row changed. Refresh and try again."); error.status = 409; throw error;
        }
      }
      if (row) {
        mutationStarted = true;
        await updateCell(spreadsheetId, sheetName, row.__rowNumber, column, value, auth);
        const savedRow=await readBackRateRow(spreadsheetId,sheetName,headers,row.__rowNumber,auth,{...row,"Include Default":value});
        return { ok: true, rowNumber: row.__rowNumber, checked: selection.checked,savedRow };
      }
      if (!candidate) { const error = new Error("Rate row changed. Refresh and try again."); error.status = 409; throw error; }
      if (!selection.checked) return { ok: true, checked: false };
      for (const name of ["Category", "Sub Category", "Item Code", "Item", "Scope", "System", "Qty Driver", "Rate", "Unit", "Thickness/Factor", "Source/Comment", "Description"]) {
        if (!headers.includes(name)) throw new Error("Rate Library is missing column " + name);
      }
      mutationStarted = true;
      const result = await appendValues(spreadsheetId, sheetName, buildRow(headers, { ...candidate, "Include Default": value }, { timestampFields: [] }), auth);
      const rowNumber=appendedRowNumber(result);
      const savedRow=await readBackRateRow(spreadsheetId,sheetName,headers,rowNumber,auth,{...candidate,"Include Default":value});
      return { ok: true, rowNumber, checked: selection.checked,savedRow };
    } catch (error) {
      if (error.status || (mutationStarted && ![401, 403].includes(error.googleStatus))) throw error;
      failures.push(adminSheetAuthFailure(auth, error));
    }
  }
  throw adminSheetAccessError("rates", spreadsheetId, failures);
}

async function getLoginRows() {
  let lastError;
  for (const auth of adminSheetAuthCandidates()) {
    try {
      const sheetName = await resolveSheetTitle(SHEETS.validation.spreadsheetId, ["CRM Login"], auth);
      return rowsToObjects(await getValues(SHEETS.validation.spreadsheetId, sheetName, "", auth));
    } catch (error) { lastError = error; }
  }
  throw lastError;
}

export async function getCatalog() {
  const sheetName = await resolveSheetTitle(
    SHEETS.quotations.referenceSpreadsheetId,
    SHEETS.quotations.equipmentSheetNames
  );
  const values = await getValues(SHEETS.quotations.referenceSpreadsheetId, sheetName);
  const rows = rowsToObjects(values);

  const categories = new Set();
  const subMap = {};
  const items = {};

  rows.forEach((row) => {
    const category = clean(pick(row, ["Court", "Category", "Cat"]));
    const subCategory = clean(pick(row, ["SubCategory", "Sub Category", "Sub-Category", "Sub"]));
    const itemCode = clean(pick(row, ["Item", "ItemCode", "Item Code", "Code"]));
    if (!category || !subCategory || !itemCode) return;

    categories.add(category);
    if (!subMap[category]) subMap[category] = new Set();
    subMap[category].add(subCategory);

    const key = `${category}|||${subCategory}`;
    if (!items[key]) items[key] = [];
    const rawRate = clean(pick(row, ["Unit Price", "Rate"])).replace(/[,\s₹]/g, "");
    items[key].push({
      code: itemCode,
      name: clean(pick(row, ["Item Definition", "Item Name", "Name"])) || itemCode,
      unit: clean(pick(row, ["Unit"])),
      rate: Number(rawRate) || 0,
      rateMissing: rawRate === "" || !Number.isFinite(Number(rawRate)) || Number(rawRate) < 0,
      desc: clean(pick(row, ["Description", "Item Definition"])),
      imageUrl: clean(pick(row, ["Images", "ImageURL", "Image URL"])),
      itemType: category === "Flooring" ? "Non Equipment" : "Equipment",
    });
  });

  const terms = await getTermsCatalog();
  return {
    ok: true,
    data: {
      categories: [...categories],
      subcategories: Object.fromEntries(Object.entries(subMap).map(([key, set]) => [key, [...set]])),
      items,
      ...terms,
    },
  };
}

async function getAthleticCatalog() {
  const spreadsheetId = SHEETS.quotations.athleticSpreadsheetId;
  const presetsSheet = await resolveSheetTitle(spreadsheetId, ["Presets"]);
  const listsSheet = await resolveSheetTitle(spreadsheetId, ["Lists"]);
  const ratesSheet = await resolveSheetTitle(spreadsheetId, ["Rate Library"]);
  const presets = rowsToObjects(await getValues(spreadsheetId, presetsSheet))
    .filter((row) => clean(row.Preset));
  const rateLibrary = parseQuotationAdminTable(await getValues(spreadsheetId, ratesSheet)).rows
    .filter((row) => clean(row.Item));
  const listValues = await getValues(spreadsheetId, listsSheet);
  const [headers = [], ...rows] = listValues;
  const lists = Object.fromEntries(headers.map((header, columnIndex) => [
    clean(header),
    [...new Set(rows.map((row) => clean(row[columnIndex])).filter(Boolean))],
  ]).filter(([header]) => header));
  const equipmentCatalog = await getCatalog();
  return {
    ok: true,
    data: {
      ...equipmentCatalog.data,
      presets,
      lists,
      rateLibrary,
    },
  };
}

async function getTermsCatalog() {
  try {
    const sheetName = await resolveSheetTitle(SHEETS.quotations.referenceSpreadsheetId, SHEETS.quotations.termsSheetNames);
    const values = await getValues(SHEETS.quotations.referenceSpreadsheetId, sheetName, "A1:Z200");
    const result = buildTermsCatalog(values);
    return result.tcOptions.length ? result : { tcOptions: ["Equipment", "Flooring", "Athletic"], tcTerms: {} };
  } catch {
    return { tcOptions: ["Equipment", "Flooring", "Athletic"], tcTerms: {} };
  }
}

async function getLeadsForUser(user, suppliedLoginRows) {
  const loginRows = suppliedLoginRows || await getLoginRows();
  if (!canUseQuotation(user, loginRows)) throw new Error("Unauthorized: no access to Quotation");
  const role = clean(loginRows.find((r) => clean(r["Login Username"]).toLowerCase() === clean(user).toLowerCase())?.Role);
  const isAdmin = role.toLowerCase() === "admin";

  const sheetName = await resolveSheetTitle(SHEETS.leads.spreadsheetId, SHEETS.leads.sheetNames);
  const leads = rowsToObjects(await getValues(SHEETS.leads.spreadsheetId, sheetName));
  const leadOptions = leads
    .filter((lead) => isAdmin || clean(lead["Lead Owner"]).toLowerCase() === clean(user).toLowerCase())
    .map((lead) => {
      const contactName = `${clean(lead["First Name"])} ${clean(lead["Last Name"])}`.trim();
      const company = clean(lead.Company);
      const mobile = clean(lead["Mobile Number"]);
      const display = [company, contactName, mobile].filter(Boolean).join(" | ");
      const sourceIdentity = resolveLeadOwnerIdentity(lead["Lead Owner"], loginRows);
      return {
        value: display,
        display,
        leadId: clean(lead["Lead ID"]),
        company,
        contactName,
        mobile,
        email: clean(lead["Email ID"]),
        billingAddress: [lead.Street, lead.City, lead.State, lead.Country, lead.PinCode].map(clean).filter(Boolean).join(", "),
        gstNumber: clean(pick(lead, ["GST Number", "GSTIN", "GST No.", "Client GST Number"])),
        leadSourceName: sourceIdentity.name,
        leadSourceEmail: sourceIdentity.email,
      };
    })
    .filter((lead) => lead.value);

  // Distinct lead IDs can have identical company/contact/mobile details. Do not collapse them.
  const availableLeads = leadOptions.sort((a, b) => a.display.localeCompare(b.display));

  return { ok: true, entries: availableLeads.map((lead) => lead.value), leads: availableLeads };
}

async function attachQuotationToLead(payload, pdfUrl) {
  const leadId = clean(payload?.attach?.leadId || payload?.meta?.leadId);
  const leadDisplay = clean(payload?.attach?.leadDisplay);
  if ((!leadDisplay && !leadId) || !pdfUrl) return;
  const sheetName = await resolveSheetTitle(SHEETS.leads.spreadsheetId, SHEETS.leads.sheetNames);
  const values = await getValues(SHEETS.leads.spreadsheetId, sheetName);
  const headers = values[0] || [];
  const column = name => headers.findIndex(header => normalizeHeader(header) === name);
  const idColumn = column("leadid"), companyColumn = column("company"), mobileColumn = column("mobilenumber");
  const firstColumn = column("firstname"), lastColumn = column("lastname"), linkColumn = column("quotationlink");
  if (linkColumn < 0) throw new Error("Quotation Link column is missing.");
  const matches = values.slice(1).map((row, index) => ({ row, index })).filter(({ row }) => {
    if (leadId) return idColumn >= 0 && clean(row[idColumn]) === leadId;
    const contact = [row[firstColumn], row[lastColumn]].map(clean).filter(Boolean).join(" ");
    return [row[companyColumn], contact, row[mobileColumn]].map(clean).filter(Boolean).join(" | ") === leadDisplay;
  });
  if (matches.length !== 1) throw new Error("The attached lead could not be identified uniquely. The quotation link has not been updated.");
  await updateCell(SHEETS.leads.spreadsheetId, sheetName, matches[0].index + 2, linkColumn + 1, pdfUrl);
}

async function prepareQuotationExport(payload = {}, user, loginRows) {
  if(payload.meta?.drawing) verifiedQuotationDrawing(payload.meta.drawing);
  if (payload.quoteType === 'athletic') {
    const issues = footballRateIssues(payload.items || []);
    if (issues.length) throw new Error('Football items need review: ' + issues.join(' '));
  }
  if (payload.quoteType === 'athletic' && payload.athletic?.fieldEvents) {
    const issues = fieldEventIssues(payload.athletic.fieldEvents, payload.items || []);
    if (issues.length) throw new Error(`Field-event export needs review: ${issues.join(' ')}`);
  }
  const attached = Boolean(payload.attach?.leadDisplay || payload.attach?.leadId);
  payload = resolveQuotationContactPayload(payload, attached ? (await getLeadsForUser(user, loginRows)).leads || [] : []);
  const items = payload.quoteType === "project-set"
    ? (payload.setQuotation?.sets || []).flatMap((set) => set.items || []) : payload.items || [];
  const needsCatalog = items.some((item) => item.imageRemoved !== true && !quotationImageReference(item.imageUrl) && (
    payload.quoteType === "project-set"
      ? item.imageCategory && item.imageSubCategory && item.imageItemCode
      : item.category && item.subCategory && item.itemCode
  ));
  const catalog = needsCatalog ? (await getCatalog()).data : {};
  return resolveQuotationImages(payload, catalog);
}

export default async function handler(req, res) {
  try {
    if (req.method === "GET") {
      const action = clean(req.query.action);
      if (action === "previewUploadedImage") {
        const session = requireSession(req);
        const token = verifySignedToken(req.query.token);
        if (token.type !== 'quotation-upload-preview' || !/^[-\w]{25,}$/.test(String(token.fileId || '')) ||
          (session.sub !== token.sub && !canUseQuotation(session.sub, await getLoginRows()))) {
          return res.status(403).json({ ok: false, error: 'Image access denied' });
        }
        const image = await downloadQuotationImage(token.fileId);
        res.setHeader('Content-Type', image.contentType);
        res.setHeader('Cache-Control', 'private, max-age=300');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        return res.status(200).end(image.body);
      }
      if (action === "listQuotationDrawings") {
        const session=requireSession(req);
        if (!canUseQuotation(session.sub,await getLoginRows())) return res.status(403).json({ok:false,error:'Quotation access required'});
        res.setHeader('Cache-Control','private, no-store');
        return res.status(200).json({ok:true,drawings:await listQuotationDrawings(session)});
      }
      if (action === "getPrintTemplate") {
        const session = requireSession(req);
        if (!canUseQuotation(session.sub, await getLoginRows())) throw Object.assign(new Error("Unauthorized: no access to Quotation"), { status: 403 });
        res.setHeader("Cache-Control", "private, no-store");
        return res.status(200).json({ ok: true, data: await getQuotationPrintTemplate() });
      }
      if (action === "getCatalog") {
        res.setHeader?.("Cache-Control","private, no-store, max-age=0");
        const result = req.query.type === "athletic" ? await getAthleticCatalog() : await getCatalog();
        // Old browser sessions still receive the catalogue; signed previews require a current quotation session.
        try {
          const session = requireSession(req);
          if (canUseQuotation(session.sub, await getLoginRows())) {
            res.setHeader('Cache-Control', 'private, no-store');
            return res.status(200).json({ ...result, data: attachQuotationCatalogPreviews(result.data, session) });
          }
        } catch (error) { console.warn('Catalogue image previews unavailable', error.message); }
        return res.status(200).json(result);
      }
      if (action === "getLeadsForUser") return res.status(200).json(await getLeadsForUser(req.query.user));
      if (action === "listQuotes") {
        res.setHeader("Cache-Control", "private, no-store");
        try { return res.status(200).json(await listSavedQuotes(req.query.user)); }
        catch (error) {
          if (isRegisterUnavailable(error)) return res.status(200).json({ ok: false, registerUnavailable: true, error: error.message });
          throw error;
        }
      }
      if (action === "getQuote") {
        res.setHeader("Cache-Control", "private, no-store");
        try { return res.status(200).json(await getSavedQuote(req.query.user, req.query.quoteId, req.query.revision)); }
        catch (error) {
          if (isRegisterUnavailable(error)) return res.status(200).json({ ok: false, registerUnavailable: true, error: error.message });
          throw error;
        }
      }
      if (action === "getAdminTable") {res.setHeader?.("Cache-Control","private, no-store, max-age=0");return res.status(200).json(await getAdminTable(clean(req.query.table), req.query.user));}
      return res.status(400).json({ ok: false, error: "Invalid action" });
    }
    if (req.method === "POST") {
      const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
      if (body.action === "uploadQuotationDrawing") {
        const session=requireSession(req);
        if (!canUseQuotation(session.sub,await getLoginRows())) return res.status(403).json({ok:false,error:'Quotation access required'});
        return res.status(200).json({ok:true,...await uploadStandardQuotationDrawing(body.file,session)});
      }
      if (body.action === "uploadImage") {
        const session = requireSession(req);
        if (!canUseQuotation(session.sub, await getLoginRows())) return res.status(403).json({ ok: false, error: 'Quotation access required' });
        return res.status(200).json({ ok: true, ...(await uploadQuotationImage(body.file, session)) });
      }
      if (body.action === "setRateDefault") return res.status(200).json(await setRateDefault(body.user, body.selection));
      if (body.action === "saveAdminRow") return res.status(200).json(await saveAdminRow(clean(body.table), body.user, body.row || {}));
      if (body.action === "saveQuote") {
        try { return res.status(200).json(await saveQuoteRevision(body.user, body.quote || {}, QUOTATION_ENGINE_VERSION)); }
        catch (error) {
          if (isRegisterUnavailable(error)) return res.status(200).json({ ok: false, registerUnavailable: true, error: error.message });
          throw error;
        }
      }
      if (["startPdfExport", "preparePdfExport", "finishPdfExport", "linkExportedPdf"].includes(body.action)) {
        const startedAt = Date.now();
        const loginRows = await getLoginRows();
        if (!canUseQuotation(body.user, loginRows)) { const error = new Error("Unauthorized: no access to Quotation"); error.status = 403; throw error; }
        try {
          if (body.action === "startPdfExport") {
            const payload = await prepareQuotationExport(body.payload || {}, body.user, loginRows);
            return res.status(200).json(await startQuotationPdfExport(payload, body.user));
          }
          if (body.action === "preparePdfExport") return res.status(200).json(await prepareQuotationPdfExport(body.payload || {}, body.exportToken, body.user));
          if (body.action === "linkExportedPdf") {
            const state = readQuotationExportReceipt(body.exportToken, body.payload || {}, body.user, 'complete');
            await attachQuotationToLead(body.payload || {}, state.pdfUrl);
            return res.status(200).json({ ok: true });
          }
          return res.status(200).json(await finishQuotationPdfExport(body.payload || {}, body.exportToken, body.user));
        } finally { console.info("Quotation PDF stage", { action: body.action, durationMs: Date.now() - startedAt }); }
      }
      if (body.action === "exportPdf") {
        const loginRows = await getLoginRows();
        if (!canUseQuotation(body.user, loginRows)) { const error = new Error("Unauthorized: no access to Quotation"); error.status = 403; throw error; }
        const payload = await prepareQuotationExport(body.payload || {}, body.user);
        const output = await exportQuotationToDrive(payload);
        await attachQuotationToLead(payload, output.pdfUrl).catch((error) => console.warn("Quotation lead link update failed", error));
        return res.status(200).json(output);
      }
      if (body.action === "exportSetWorkbook") {
        const loginRows = await getLoginRows();
        if (!canUseQuotation(body.user, loginRows)) { const error = new Error("Unauthorized: no access to Quotation"); error.status = 403; throw error; }
        const payload = await prepareQuotationExport(body.payload || {}, body.user);
        const output = await buildQuotationSetWorkbook(payload);
        res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        res.setHeader("Content-Disposition", `attachment; filename="${output.fileName.replace(/"/g, "")}"`);
        return res.status(200).send(output.buffer);
      }
      return res.status(400).json({ ok: false, error: "Invalid action" });
    }
    return res.status(405).json({ ok: false, error: "Method Not Allowed" });
  } catch (err) {
    if(err.code==="QUOTE_PDF_RATE_LIMITED"){
      res.setHeader?.("Retry-After",String(Math.ceil(err.retryAfterMs/1000)));
      return res.status(429).json({ok:false,error:err.message,code:err.code,retryAfterMs:err.retryAfterMs});
    }
    return res.status(err.status || 500).json({ ok: false, error: err.message || String(err) });
  }
}
