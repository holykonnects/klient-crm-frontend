import { inheritOwnership, recordOwner, setRecordOwner } from "./ownership.js";
import { DRIVE_FOLDERS } from "./crmConfig.js";
import {
  appendValues,
  appendedRowNumber,
  buildRow,
  formatTimestamp,
  getValues,
  optionsFromValues,
  resolveSheetTitle,
  rowsToObjects,
  updateValues,
  updateCell,
  updateColumnCells,
  uploadDriveFile,
} from "./googleSheets.js";
import {
  notifyAccountSubmitted,
  notifyDealSubmitted,
  notifyLeadWorkflow,
  notifyOrderSubmitted,
  notifySalesTrackerSubmitted,
} from "./operationalEmails.js";
import { ensureUpdateAuditHeaders, UPDATE_AUDIT_HEADERS, withUpdateAudit } from "./updateAudit.js";

import { dealConflict, newDealId, resolveDeal } from "./dealIdentity.js";
import { prepareLeadSave } from "./leadIdentity.js";
import { inspectLeadMobile, isQualifiedLead, leadRecordKey } from "../../src/utils/leadMobile.js";
import { latestCrmRows } from "../../src/utils/crmTableUtils.js";

const FILE_FIELDS = ["Attach Purchase Order", "Attach Drawing", "Attach BOQ", "Proforma Invoice"];
export const MAX_ORDER_ATTACHMENT_BYTES = 2 * 1024 * 1024;
export const MAX_ORDER_ATTACHMENTS_TOTAL_BYTES = 3 * 1024 * 1024;
const LEAD_TRANSFER_FIELDS = [
  "Lead Owner",
  "First Name",
  "Last Name",
  "Company",
  "Mobile Number",
  "Email ID",
  "Fax",
  "Website",
  "Lead Source",
  "Lead Status",
  "Industry",
  "Number of Employees",
  "Annual Revenue",
  "Social Media",
  "Description",
  "Street",
  "City",
  "State",
  "Country",
  "PinCode",
  "Additional Description",
  "Lead ID",
  "Prefilled Link",
];
const SALES_TRACKER_ENTITY_FIELDS = ["Field", "Field Selection", "Notification Status"];

const amountNumber = (value) => {
  const parsed = Number(String(value ?? "").replace(/[₹,\s]/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
};

export function applyAmountUpdate(data, previous, field) {
  const update = data?.amountUpdate;
  if (!update) return data;
  if (update.field !== field || !["keep", "add"].includes(update.mode)) {
    throw new Error(`Invalid ${field} update choice`);
  }
  if (!previous) throw new Error(`Cannot update ${field} without an existing record`);
  if (update.mode === "keep") {
    data[field] = previous[field] ?? "";
    return data;
  }
  const addition = amountNumber(update.addition);
  if (addition <= 0) throw new Error(`${field} addition must be greater than zero`);
  data[field] = amountNumber(previous[field]) + addition;
  return data;
}

export function assertValidAttachment(field, value) {
  if (typeof value === "string" && value.startsWith("FILE_TOO_LARGE:")) {
    throw new Error(`${field} was not uploaded because the selected file is too large`);
  }
  if (value && typeof value === "object" && !value.base64) {
    throw new Error(`${field} is missing its file content`);
  }
  if (value && typeof value === "object" && Buffer.byteLength(value.base64, "base64") > MAX_ORDER_ATTACHMENT_BYTES) {
    throw new Error(`${field} exceeds the 2 MB attachment limit`);
  }
}

export function assertValidAttachmentBatch(data) {
  const totalBytes = FILE_FIELDS.reduce((total, field) => {
    const value = data?.[field];
    return total + (value && typeof value === "object" && value.base64
      ? Buffer.byteLength(value.base64, "base64")
      : 0);
  }, 0);
  if (totalBytes > MAX_ORDER_ATTACHMENTS_TOTAL_BYTES) {
    throw new Error("Selected order attachments exceed the 3 MB combined submission limit");
  }
}

export async function getTable(config) {
  const sheetName = await resolveSheetTitle(config.spreadsheetId, config.sheetNames);
  const values = await getValues(config.spreadsheetId, sheetName);
  return rowsToObjects(values);
}

export async function appendTableRow(config, data) {
  const sheetName = await resolveSheetTitle(config.spreadsheetId, config.sheetNames);
  const values = await getValues(config.spreadsheetId, sheetName, "1:1");
  const existingHeaders = values[0] || [];
  if (!existingHeaders.length) throw new Error(`No headers found in ${sheetName}`);
  const headers = await ensureUpdateAuditHeaders(config, sheetName, existingHeaders);
  await appendValues(config.spreadsheetId, sheetName, buildRow(headers, data || {}));
  return { ok: true };
}

export async function handleLeadPost({ leadsConfig, accountsConfig, payload }) {
  const sheetName = await resolveSheetTitle(leadsConfig.spreadsheetId, leadsConfig.sheetNames);
  const values = await getValues(leadsConfig.spreadsheetId, sheetName);
  const existingHeaders = values[0] || [];
  if (!existingHeaders.length) throw new Error(`No headers found in ${sheetName}`);
  // Validate before header writes, lead append, notifications or Account transfer.
  const prepared = prepareLeadSave(values, payload || {});
  const previousLead = prepared.previous;
  // Reject account conflicts before appending a newly qualified lead.
  if (isQualifiedLead(prepared.data["Lead Status"]) && !prepared.legacyPending && !prepared.duplicatePending) {
    const accountSheet = await resolveSheetTitle(accountsConfig.spreadsheetId, accountsConfig.sheetNames);
    const accountValues = await getValues(accountsConfig.spreadsheetId, accountSheet);
    const accountRows = latestCrmRows(rowsToObjects(accountValues), row => String(row["Lead ID"] || row["Account ID"] || leadRecordKey(row)).trim(), ["Account Updated Time"]);
    const own = prepared.id;
    const number = inspectLeadMobile(prepared.data["Mobile Number"]).number;
    if (accountRows.some(row => (!own || String(row["Lead ID"] || "").trim() !== own) && inspectLeadMobile(row["Mobile Number"]).kind === "valid" && inspectLeadMobile(row["Mobile Number"]).number === number)) {
      throw dealConflict("This mobile number belongs to another account. Enter a unique mobile number to qualify.");
    }
  }
  let data = await withUpdateAudit(prepared.data);
  const headers = await ensureUpdateAuditHeaders(leadsConfig, sheetName, existingHeaders);
  const timestamp = data.Timestamp || formatTimestamp();
  data.Timestamp = timestamp;
  const leadIdColumn = headers.indexOf("Lead ID");
  data["Lead ID"] = prepared.id || generateLeadId(timestamp, values.slice(1).map((row) => row[leadIdColumn]));
  // Keep existing links unless the mobile was corrected or no link exists.
  if (!data["Prefilled Link"] || previousLead?.["Mobile Number"] !== data["Mobile Number"]) {
    data["Prefilled Link"] = buildLeadPrefilledLink(data) || data["Prefilled Link"];
  }
  if (previousLead) data = setRecordOwner("leads", data, recordOwner("leads", previousLead));
  data = await inheritOwnership("leads", data);

  const appendResult = await appendValues(leadsConfig.spreadsheetId, sheetName, buildRow(headers, data));
  const notification = await notifySafely(() => notifyLeadWorkflow(headers, data, previousLead));
  // Notification bookkeeping must not prevent a valid lead from converting
  // after the lead itself has already been saved.
  let notificationWarning;
  try {
    await persistNotificationStatus({
      config: leadsConfig,
      sheetName,
      headers,
      appendResult,
      status: notification.notificationStatus,
    });
  } catch {
    notificationWarning = "Lead saved. Notification status could not be updated.";
  }

  // Legacy already-qualified records remain editable, but cannot create
  // a new Account with an invalid or missing contact.
  const qualifiedTransfer = prepared.legacyPending || prepared.duplicatePending
    ? { ok: true, transferred: false, reason: prepared.duplicatePending ? "mobile_duplicate" : "mobile_pending" }
    : await maybeTransferQualifiedLead({ accountsConfig, lead: data });

  return {
    ok: true,
    leadId: data["Lead ID"],
    mobileNumber: data["Mobile Number"],
    mobileWarning: prepared.mobileWarning,
    qualifiedTransfer,
    notification,
    notificationWarning,
  };
}

export async function getValidationOptions(validationConfig, sheetNames) {
  const sheetName = await resolveSheetTitle(validationConfig.spreadsheetId, sheetNames);
  const values = await getValues(validationConfig.spreadsheetId, sheetName);
  return optionsFromValues(values);
}

export async function handleDealPost({ dealsConfig, ordersConfig, payload }) {
  const action = String(payload?.action || "").trim();
  const data = await withUpdateAudit(payload?.data || payload || {});

  if (!["", "createDeal", "updateDeal", "createOrder"].includes(action)) {
    throw new Error(`Unknown deals action: ${action}`);
  }

  const { spreadsheetId } = dealsConfig;
  const sheetName = await resolveSheetTitle(spreadsheetId, dealsConfig.sheetNames);
  const values = await getValues(spreadsheetId, sheetName);
  const existingHeaders = values[0] || [];
  if (!existingHeaders.length) throw new Error(`No headers found in ${sheetName}`);
  const isNewDeal = action === "createDeal" || (!action && !data.amountUpdate);
  const original = payload?.originalDeal || (action === "createOrder" ? { ...data, "Order ID": "" } : data);
  const matched = isNewDeal ? null : resolveDeal(values, original, spreadsheetId);
  const previousDeal = matched && await inheritOwnership("deals", matched.previous, matched.source);
  const dealId = matched?.dealId || newDealId();

  if (action === "createOrder") {
    const orderId = String(data["Order ID"] ?? "").trim();
    if (!orderId) throw new Error("Missing Order ID in createOrder payload.");
    const linkedOrderId = String(previousDeal["Order ID"] ?? "").trim();
    if (linkedOrderId && linkedOrderId !== orderId) {
      throw dealConflict("An order already exists for this deal. Open it from the Orders table.");
    }

    const orderSheetName = await resolveSheetTitle(ordersConfig.spreadsheetId, ordersConfig.sheetNames);
    const orderValues = await getValues(ordersConfig.spreadsheetId, orderSheetName);
    const existingOrderHeaders = orderValues[0] || [];
    if (!existingOrderHeaders.length) throw new Error(`No headers found in ${orderSheetName}`);
    const existingOrder = findPreviousRecord(orderValues, existingOrderHeaders, { "Order ID": orderId }, [["Order ID"]]);
    if (existingOrder && linkedOrderId !== orderId && existingOrder["Deal ID"] !== dealId) {
      throw dealConflict("That Order ID is already in use. Reopen Add Order to get a new ID.");
    }

    const customerId = [previousDeal["Account ID"], previousDeal["Lead ID"], data["Account ID"], data["Lead ID"]]
      .map(value => String(value ?? "").trim()).find(Boolean);
    if (!existingOrder && !customerId) throw dealConflict("Link the deal to a saved account before creating the order.");
    const headers = await ensureSheetHeaders(dealsConfig, sheetName, existingHeaders, [...UPDATE_AUDIT_HEADERS, "Deal ID", "Account ID"]);
    await updateColumnCells(spreadsheetId, sheetName, headers.indexOf("Deal ID") + 1, matched.rowsToBackfill, dealId);
    if (linkedOrderId === orderId && existingOrder) return { ok: true, orderId, dealId };

    const orderData = setRecordOwner("orders", {
      ...data,
      "Order ID": orderId,
      "Deal ID": dealId,
      "Order Distribution ID": previousDeal["Order Distribution ID"] || data["Order Distribution ID"] || "",
      "Account ID": customerId || "",
      "Deal Name": previousDeal["Deal Name"],
      "Lead ID": previousDeal["Lead ID"] || data["Lead ID"] || "",
    }, recordOwner("deals", previousDeal));
    const uploaded = existingOrder || await withUploadedFiles(orderData, `ORD ${orderId}${orderData["Deal Name"] ? ` - ${orderData["Deal Name"]}` : ""}`);
    const orderHeaders = await ensureSheetHeaders(ordersConfig, orderSheetName, existingOrderHeaders, [...UPDATE_AUDIT_HEADERS, "Deal ID"]);
    const appendResult = existingOrder ? null : await appendValues(ordersConfig.spreadsheetId, orderSheetName, buildRow(orderHeaders, uploaded));
    if (linkedOrderId !== orderId) {
      await appendValues(spreadsheetId, sheetName, buildRow(headers, {
        ...previousDeal,
        ...clearFileFields(orderData),
        "Deal Amount": previousDeal["Deal Amount"],
      }));
    }
    if (!appendResult) return { ok: true, orderId, dealId };
    const notification = await notifySafely(() => notifyOrderSubmitted(orderHeaders, uploaded, null));
    await persistSentStatus({ config: ordersConfig, sheetName: orderSheetName, headers: orderHeaders, appendResult, notification });
    return { ok: true, orderId, dealId, notification };
  }

  let deal = {
    ...previousDeal,
    ...data,
    "Deal ID": dealId,
    "Account ID": [previousDeal?.["Account ID"], previousDeal?.["Lead ID"], data["Account ID"], data["Lead ID"]]
      .map(value => String(value ?? "").trim()).find(Boolean) || "",
  };
  if (isNewDeal && !deal["Account ID"]) throw dealConflict("Choose a saved account before creating the deal.");
  if (previousDeal) deal = setRecordOwner("deals", deal, recordOwner("deals", previousDeal));
  if (!previousDeal) deal = await inheritOwnership("deals", deal);
  const unlinkedOrder = previousDeal?.["Order ID"] && !(
    previousDeal["Deal ID"] || previousDeal["Order Distribution ID"] || previousDeal["Account ID"] || previousDeal["Lead ID"]
  );
  if (data.amountUpdate?.mode === "add" && unlinkedOrder && !String(previousDeal["Deal Amount"] ?? "").trim()) {
    throw dealConflict("The original deal amount could not be recovered for this order. Reconcile the deal and order records before adding an amount.");
  }
  applyAmountUpdate(deal, previousDeal, "Deal Amount");
  const headers = await ensureSheetHeaders(dealsConfig, sheetName, existingHeaders, [...UPDATE_AUDIT_HEADERS, "Deal ID", "Account ID"]);
  if (matched) {
    await updateColumnCells(spreadsheetId, sheetName, headers.indexOf("Deal ID") + 1, matched.rowsToBackfill, dealId);
  }
  const appendResult = await appendValues(spreadsheetId, sheetName, buildRow(headers, deal));
  const notification = await notifySafely(() => notifyDealSubmitted(headers, deal, previousDeal));
  // The deal has already been written. An audit-status write failure must not
  // cause the UI to report that the deal failed or invite a duplicate retry.
  let notificationWarning;
  try {
    await persistSentStatus({ config: dealsConfig, sheetName, headers, appendResult, notification });
  } catch {
    notificationWarning = "Deal saved. Notification status could not be updated.";
  }
  return { ok: true, dealId, notification, notificationWarning };
}

export async function handleOrderPost({ ordersConfig, payload }) {
  const action = String(payload?.action || "").trim();
  const data = await withUpdateAudit(payload?.data || payload || {});

  if (action && action !== "updateOrder") throw new Error(`Unknown orders action: ${action}`);
  const orderId = String(data["Order ID"] ?? "").trim();
  if (!orderId) throw new Error("Missing Order ID in updateOrder payload.");

  const sheetName = await resolveSheetTitle(ordersConfig.spreadsheetId, ordersConfig.sheetNames);
  const values = await getValues(ordersConfig.spreadsheetId, sheetName);
  const existingHeaders = values[0] || [];
  if (!existingHeaders.length) throw new Error(`No headers found in ${sheetName}`);
  const previousOrder = findPreviousRecord(values, existingHeaders, { "Order ID": orderId }, [["Order ID"]]);
  if (!previousOrder) throw dealConflict("This order was not found. Reopen it from the Orders table.");
  const linked = { ...data, "Order ID": orderId };
  for (const field of ["Account ID", "Deal ID"]) {
    linked[field] = String(previousOrder[field] ?? "").trim() || String(data[field] ?? "").trim();
  }
  const headers = await ensureUpdateAuditHeaders(ordersConfig, sheetName, existingHeaders);
  let uploaded = await withUploadedFiles(linked, `ORD-UPDATE ${orderId}${data["Deal Name"] ? ` - ${data["Deal Name"]}` : ""}`);
  uploaded = setRecordOwner("orders", uploaded, recordOwner("orders", previousOrder));
  uploaded = await inheritOwnership("orders", uploaded);
  applyAmountUpdate(uploaded, previousOrder, "Order Amount");
  const appendResult = await appendValues(ordersConfig.spreadsheetId, sheetName, buildRow(headers, uploaded || {}));
  const notification = await notifySafely(() => notifyOrderSubmitted(headers, uploaded, previousOrder));
  await persistSentStatus({ config: ordersConfig, sheetName, headers, appendResult, notification });
  return { ok: true, orderId, notification };
}

export async function handleSalesTrackerPost(config, payload) {
  const data = await withUpdateAudit(payload || {});
  const sheetName = await resolveSheetTitle(config.spreadsheetId, config.sheetNames);
  const values = await getValues(config.spreadsheetId, sheetName);
  const headers = await ensureSheetHeaders(config, sheetName, values[0] || [], [...SALES_TRACKER_ENTITY_FIELDS, ...UPDATE_AUDIT_HEADERS]);
  if (!headers.length) throw new Error(`No headers found in ${sheetName}`);
  const row = buildRow(headers, data);

  if (data.mode === "edit" && data.originalSNo != null) {
    const snoIndex = headers.indexOf("S.No");
    if (snoIndex >= 0) {
      for (let i = 1; i < values.length; i++) {
        if (String(values[i][snoIndex]) === String(data.originalSNo)) {
          const previousData = Object.fromEntries(headers.map((header, columnIndex) => [header, values[i][columnIndex] ?? ""]));
          data["Notification Status"] = "";
          const updatedRow = buildRow(headers, data);
          await updateValues(config.spreadsheetId, sheetName, i + 1, updatedRow);
          const notification = await notifySafely(() => notifySalesTrackerSubmitted(headers, data, previousData));
          if (notification.sent) {
            await updateCell(config.spreadsheetId, sheetName, i + 1, headers.indexOf("Notification Status") + 1, "Sent");
          }
          return { ok: true, status: "updated", notification };
        }
      }
    }
  }

  const appendResult = await appendValues(config.spreadsheetId, sheetName, row);
  const notification = await notifySafely(() => notifySalesTrackerSubmitted(headers, data));
  await persistSentStatus({ config, sheetName, headers, appendResult, notification });
  return { ok: true, status: "added", notification };
}

async function ensureSheetHeaders(config, sheetName, headers, requiredFields) {
  const next = [...(headers || [])];
  requiredFields.forEach((field) => {
    if (!next.includes(field)) next.push(field);
  });
  if (next.length !== (headers || []).length) {
    await updateValues(config.spreadsheetId, sheetName, 1, next);
  }
  return next;
}

async function notifySafely(fn) {
  try {
    return await fn();
  } catch (err) {
    return { sent: false, reason: err.message || String(err) };
  }
}

async function persistSentStatus({ config, sheetName, headers, appendResult, notification }) {
  if (!notification?.sent) return;
  return persistNotificationStatus({ config, sheetName, headers, appendResult, status: "Sent" });
}

async function persistNotificationStatus({ config, sheetName, headers, appendResult, status }) {
  const columnIndex = headers.indexOf("Notification Status");
  const rowNumber = appendedRowNumber(appendResult);
  if (!status || columnIndex < 0 || !rowNumber) return;
  await updateCell(config.spreadsheetId, sheetName, rowNumber, columnIndex + 1, status);
}

function findPreviousRecord(values, headers, data, keySets) {
  const rows = (values || []).slice(1);
  for (const keys of keySets || []) {
    if (!keys.every((key) => cleanRecordValue(data?.[key]))) continue;
    for (let index = rows.length - 1; index >= 0; index -= 1) {
      const row = rows[index] || [];
      const matches = keys.every((key) => {
        const columnIndex = headers.indexOf(key);
        return columnIndex >= 0 && cleanRecordValue(row[columnIndex]) === cleanRecordValue(data?.[key]);
      });
      if (matches) return Object.fromEntries(headers.map((header, columnIndex) => [header, row[columnIndex] ?? ""]));
    }
  }
  return null;
}

function cleanRecordValue(value) {
  return String(value ?? "").trim().toLowerCase();
}

const generatedLeadIds = new Set();
const leadIdDateFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});

export function generateLeadId(timestamp, existingIds = [], now = new Date()) {
  const text = String(timestamp || "").trim();
  const indian = text.match(/^(\d{2})\/(\d{2})\/(\d{4}),?\s+(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?$/);
  let date = now;
  if (indian) {
    const [, dd, mm, yyyy, hh, min, ss, ms] = indian;
    const milliseconds = ms == null ? now.getUTCMilliseconds() : Number(ms.padEnd(3, "0"));
    date = new Date(Date.UTC(Number(yyyy), Number(mm) - 1, Number(dd), Number(hh), Number(min), Number(ss), milliseconds) - 330 * 60 * 1000);
  } else if (timestamp instanceof Date || /^\d{4}-\d{2}-\d{2}T/.test(text)) {
    const parsed = new Date(timestamp);
    if (Number.isFinite(parsed.getTime())) date = parsed;
  }
  const occupied = new Set(existingIds.map((id) => String(id ?? "").trim()));
  let id;
  do {
    const parts = Object.fromEntries(leadIdDateFormat.formatToParts(date).map((part) => [part.type, part.value]));
    id = [parts.year, parts.month, parts.day, parts.hour, parts.minute, parts.second,
      String(date.getUTCMilliseconds()).padStart(3, "0")].join("");
    date = new Date(date.getTime() + 1);
  } while (occupied.has(id) || generatedLeadIds.has(id));
  generatedLeadIds.add(id);
  if (generatedLeadIds.size > 10000) generatedLeadIds.delete(generatedLeadIds.values().next().value);
  return id;
}

function buildLeadPrefilledLink(data) {
  const base = process.env.LEAD_UPDATE_FORM_URL || "";
  if (!base) return "";
  const entries = {
    "entry.382320733": data["Lead Owner"] || data["First Name"],
    "entry.97376243": data["First Name"],
    "entry.461328421": data["Last Name"],
    "entry.595395094": data.Company,
    "entry.159263935": data["Mobile Number"],
    "entry.288566598": data["Email ID"],
    "entry.1830695020": data.Fax,
    "entry.1638620245": data.Website,
    "entry.1083761663": data["Lead Source"],
    "entry.396867408": data["Lead Status"],
    "entry.1376066188": data.Industry,
    "entry.43979889": data["Number of Employees"],
    "entry.1989724413": data["Annual Revenue"],
    "entry.1019765555": data["Social Media"],
    "entry.1922882768": data.Description,
    "entry.2064231740": data.Street,
    "entry.1963491498": data.City,
    "entry.1998507869": data.State,
    "entry.1748437282": data.Country,
    "entry.369502378": data.PinCode,
    "entry.1066602877": data["Additional Description"],
    "entry.832822168": data["Lead ID"],
  };
  const url = new URL(base);
  Object.entries(entries).forEach(([key, value]) => {
    if (value != null && value !== "") url.searchParams.set(key, value);
  });
  return url.toString();
}

async function maybeTransferQualifiedLead({ accountsConfig, lead }) {
  if (String(lead["Lead Status"] || "").trim().toLowerCase() !== "qualified") {
    return { ok: true, transferred: false, reason: "not_qualified" };
  }

  const sheetName = await resolveSheetTitle(accountsConfig.spreadsheetId, accountsConfig.sheetNames);
  const values = await getValues(accountsConfig.spreadsheetId, sheetName);
  const existingHeaders = values[0] || [];
  if (!existingHeaders.length) throw new Error(`No headers found in ${sheetName}`);
  const headers = await ensureUpdateAuditHeaders(accountsConfig, sheetName, existingHeaders);

  const leadId = String(lead["Lead ID"] || "").trim();
  if (!leadId) throw dealConflict("Save the lead with a Lead ID before qualifying it into an account.");
  const leadIdIndex = headers.indexOf("Lead ID");
  if (leadIdIndex >= 0) {
    const exists = values.slice(1).some((row) => String(row[leadIdIndex] || "").trim() === leadId);
    if (exists) return { ok: true, transferred: false, reason: "already_exists" };
  }
  const number = inspectLeadMobile(lead["Mobile Number"]);
  const latestAccounts = latestCrmRows(rowsToObjects(values), row => String(row["Lead ID"] || row["Account ID"] || leadRecordKey(row)).trim(), ["Account Updated Time"]);
  if (number.kind !== "valid" || latestAccounts.some(row => {
    const mobile = inspectLeadMobile(row["Mobile Number"]);
    return mobile.kind === "valid" && mobile.number === number.number;
  })) return { ok: true, transferred: false, reason: number.kind === "valid" ? "mobile_duplicate" : "mobile_pending" };

  const accountData = {};
  LEAD_TRANSFER_FIELDS.forEach((field) => {
    accountData[field] = lead[field] || "";
  });
  accountData["Lead ID"] = leadId;
  accountData.Timestamp = formatTimestamp();
  accountData["Account Owner"] = lead["Lead Owner"] || lead["Account Owner"] || "";
  accountData.updatedByName = lead.updatedByName || "";
  accountData.updatedByEmail = lead.updatedByEmail || "";
  accountData.updatedByRole = lead.updatedByRole || "";
  UPDATE_AUDIT_HEADERS.forEach((header) => {
    accountData[header] = lead[header] || "";
  });

  const appendResult = await appendValues(accountsConfig.spreadsheetId, sheetName, buildRow(headers, accountData));
  const notification = await notifySafely(() => notifyAccountSubmitted(headers, accountData));
  await persistSentStatus({ config: accountsConfig, sheetName, headers, appendResult, notification });
  return { ok: true, transferred: true, notification };
}

async function withUploadedFiles(data, prefix) {
  const next = { ...(data || {}) };
  assertValidAttachmentBatch(next);
  for (const field of FILE_FIELDS) {
    const value = next[field];
    assertValidAttachment(field, value);
    if (value && typeof value === "object") {
      const folderId = value.folderId || DRIVE_FOLDERS.attachments[field] || DRIVE_FOLDERS.defaultUpload;
      const driveUrl = await uploadDriveFile(value, folderId, prefix);
      if (!driveUrl) throw new Error(`${field} did not return a Drive link`);
      next[field] = driveUrl;
    }
  }
  return next;
}

function clearFileFields(data) {
  const next = { ...(data || {}) };
  FILE_FIELDS.forEach((field) => {
    next[field] = "";
  });
  return next;
}
