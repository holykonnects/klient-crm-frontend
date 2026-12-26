import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import test from "node:test";
import { parseQuotationAdminTable } from "../api/_lib/quotationAdmin.js";
import quotationHandler from "../api/_handlers/quotations.js";
import { SHEETS } from "../api/_lib/crmConfig.js";

test("quotation administration detects headers below blank leading rows", () => {
  const parsed = parseQuotationAdminTable([
    [],
    ["Equipment", "Flooring"],
    ["Equipment term one", "Flooring term one"],
    ["Equipment term two", "Flooring term two"],
  ]);

  assert.equal(parsed.headerRow, 2);
  assert.deepEqual(parsed.headers, ["Equipment", "Flooring"]);
  assert.deepEqual(parsed.rows, [
    { __rowNumber: 3, Equipment: "Equipment term one", Flooring: "Flooring term one" },
    { __rowNumber: 4, Equipment: "Equipment term two", Flooring: "Flooring term two" },
  ]);
});

test("quotation administration preserves row one headers for existing tables", () => {
  const parsed = parseQuotationAdminTable([
    ["Item", "Rate"],
    ["Track", 250],
  ]);

  assert.equal(parsed.headerRow, 1);
  assert.deepEqual(parsed.rows, [{ __rowNumber: 2, Item: "Track", Rate: 250 }]);
});

test("admin retries another configured editor, reports denied identities, and never retries a lost append response", async () => {
  const originalFetch = globalThis.fetch;
  const originalEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const originalKey = process.env.GOOGLE_PRIVATE_KEY;
  const originalSubject = process.env.GOOGLE_SHEETS_DELEGATED_USER_EMAIL;
  const originalDriveSubject = process.env.GOOGLE_DRIVE_DELEGATED_USER_EMAIL;
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const delegatedUser = "quotation-editor@example.com";
  process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL = "service@example.com";
  process.env.GOOGLE_PRIVATE_KEY = privateKey.export({ type: "pkcs8", format: "pem" });
  process.env.GOOGLE_SHEETS_DELEGATED_USER_EMAIL = "blocked-editor@example.com";
  process.env.GOOGLE_DRIVE_DELEGATED_USER_EMAIL = delegatedUser;

  const writes = [];
  let denyEquipment = false;
  let loseAppendResponse = false;
  const jsonResponse = (body, status = 200) => new Response(JSON.stringify(body), {
    status, headers: { "Content-Type": "application/json" },
  });
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input);
    if (url.hostname === "oauth2.googleapis.com") {
      const assertion = new URLSearchParams(init.body).get("assertion");
      const claim = JSON.parse(Buffer.from(assertion.split(".")[1], "base64url").toString());
      return jsonResponse({ access_token: claim.sub || "service", expires_in: 3600 });
    }
    const spreadsheetId = url.pathname.match(/\/spreadsheets\/([^/]+)/)?.[1];
    const sheetName = spreadsheetId === SHEETS.validation.spreadsheetId ? "CRM Login" : "Equipment BD";
    if (sheetName === "Equipment BD" && (denyEquipment || init.headers.Authorization !== `Bearer ${delegatedUser}`)) {
      return jsonResponse({ error: { message: "The caller does not have permission" } }, 403);
    }
    if (url.pathname.endsWith(`/spreadsheets/${spreadsheetId}`)) {
      return jsonResponse({ sheets: [{ properties: { title: sheetName } }] });
    }
    if (init.method === "PUT" || init.method === "POST") {
      writes.push({ method: init.method, auth: init.headers.Authorization, body: JSON.parse(init.body) });
      if (init.method === "POST" && loseAppendResponse) throw new TypeError("Network connection was lost");
      if (init.headers.Authorization !== `Bearer ${delegatedUser}`) {
        return jsonResponse({ error: { message: "The caller does not have permission" } }, 403);
      }
      return jsonResponse(init.method === "POST" ? { updates: { updatedRange: "'Equipment BD'!A3:D3" } } : {});
    }
    return jsonResponse({ values: sheetName === "CRM Login"
      ? [["Login Username", "Role"], ["admin", "Admin"]]
      : [["Court", "SubCategory", "Item", "concat"], ["Basketball", "Equipment", "Ball", "Basketball : Equipment : Ball"]] });
  };

  const request = async (row) => {
    let status = 200;
    let response;
    await quotationHandler({ method: "POST", body: { action: "saveAdminRow", table: "equipment", user: "admin", row } }, {
      status(code) { status = code; return this; },
      json(body) { response = body; return this; },
    });
    assert.equal(status, 200, response?.error);
    return response;
  };

  try {
    assert.equal((await request({ __rowNumber: 2, Court: "Football", Item: "Goal" })).created, false);
    assert.equal((await request({ Court: "Tennis", Item: "Net" })).created, true);
    assert.equal(writes.length, 5);
    assert.ok(writes.every((write) => write.auth === `Bearer ${delegatedUser}`));
    assert.match(writes.at(-1).body.values[0][0], /^=A3&/);

    denyEquipment = true;
    let deniedResponse;
    await quotationHandler({ method: "GET", query: { action: "getAdminTable", table: "equipment", user: "admin" } }, {
      status() { return this; }, json(body) { deniedResponse = body; },
    });
    assert.match(deniedResponse.error, /blocked-editor@example.com: The caller does not have permission/);
    assert.match(deniedResponse.error, /quotation-editor@example.com: The caller does not have permission/);
    assert.match(deniedResponse.error, /service account service@example.com: The caller does not have permission/);

    denyEquipment = false;
    loseAppendResponse = true;
    await assert.rejects(request({ Court: "Football", Item: "Goal" }), /Network connection was lost/);
    assert.equal(writes.filter((write) => write.method === "POST").length, 2);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalEmail === undefined) delete process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
    else process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL = originalEmail;
    if (originalKey === undefined) delete process.env.GOOGLE_PRIVATE_KEY;
    else process.env.GOOGLE_PRIVATE_KEY = originalKey;
    if (originalSubject === undefined) delete process.env.GOOGLE_SHEETS_DELEGATED_USER_EMAIL;
    else process.env.GOOGLE_SHEETS_DELEGATED_USER_EMAIL = originalSubject;
    if (originalDriveSubject === undefined) delete process.env.GOOGLE_DRIVE_DELEGATED_USER_EMAIL;
    else process.env.GOOGLE_DRIVE_DELEGATED_USER_EMAIL = originalDriveSubject;
  }
});

test("saved Football Field standard and optional rows read back into the athletic catalogue", async () => {
  const originalFetch = globalThis.fetch;
  const oldEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const oldKey = process.env.GOOGLE_PRIVATE_KEY;
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL = "test@example.com";
  process.env.GOOGLE_PRIVATE_KEY = privateKey.export({ type: "pkcs8", format: "pem" });
  const rateValues = [[], ["Include Default", "Scope", "System", "Item", "Unit", "Qty Driver", "Rate"]];
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input);
    if (url.hostname === "oauth2.googleapis.com") return json({ access_token: "mock", expires_in: 3600 });
    const id = url.pathname.match(/\/spreadsheets\/([^/]+)/)?.[1];
    const titles = id === SHEETS.validation.spreadsheetId ? ["CRM Login"] : id === SHEETS.quotations.athleticSpreadsheetId ? ["Rate Library", "Presets", "Lists"] : ["Equipment BD", "tc"];
    if (!url.pathname.includes("/values/")) return json({ sheets: titles.map(title => ({ properties: { title } })) });
    const path = decodeURIComponent(url.pathname);
    if (path.includes("'CRM Login'")) return json({ values: [["Login Username", "Role"], ["admin", "Admin"]] });
    if (path.includes("'Rate Library'")) {
      if (init.method === "POST") {
        rateValues.push(JSON.parse(init.body).values[0]);
        return json({ updates: { updatedRange: `'Rate Library'!A${rateValues.length}:G${rateValues.length}` } });
      }
      if (init.method === "PUT") {
        const n = Number(path.match(/!A(\d+):G\d+/)?.[1]);
        rateValues[n - 1] = JSON.parse(init.body).values[0];
        return json({ updatedRows: 1 });
      }
      const exact=path.match(/!A(\d+):G\d+$/);
      return json({ values: exact ? [rateValues[Number(exact[1])-1]] : rateValues });
    }
    if (path.includes("'Presets'")) return json({ values: [["Preset"], ["Track"]] });
    if (path.includes("'Lists'")) return json({ values: [["Track Systems"], ["Full PUR System"]] });
    if (path.includes("'Equipment BD'")) return json({ values: [["Court", "SubCategory", "Item"]] });
    return json({ values: [["Athletic"], ["Terms"]] });
  };
  const request = async req => {
    let status, data;
    await quotationHandler(req, { status(code) { status = code; return this; }, json(body) { data = body; return this; } });
    return { status, data };
  };
  const save = row => request({ method: "POST", body: { action: "saveAdminRow", table: "rates", user: "admin", row } });
  try {
    const standard = { "Include Default": "Yes", Scope: "Football Field", System: "ALL", Item: "Turf", Unit: "SQM", "Qty Driver": "AREA", Rate: 100 };
    const optional = { ...standard, "Include Default": "No", Item: "Fence", Unit: "RMT", "Qty Driver": "PERIMETER", Rate: 200 };
    const created=await save(standard);assert.equal(created.data.rowNumber,3);assert.equal(created.data.savedRow.Item,"Turf");assert.equal(created.data.savedRow.__rowNumber,3);
    const optionalSaved=await save(optional);assert.equal(optionalSaved.data.rowNumber,4);assert.equal(optionalSaved.data.savedRow.Item,"Fence");
    assert.equal((await save({ ...standard, __rowNumber: 3, Rate: 120 })).data.created, false);
    const admin = await request({ method: "GET", query: { action: "getAdminTable", table: "rates", user: "admin" } });
    assert.deepEqual(admin.data.rows.map(row => [row.__rowNumber, row.Item, row.Rate]), [[3, "Turf", 120], [4, "Fence", 200]]);
    const catalog = await request({ method: "GET", query: { action: "getCatalog", type: "athletic" } });
    assert.deepEqual(catalog.data.data.rateLibrary, admin.data.rows);
    const rejected = await save({ ...standard, Item: "" });
    assert.equal(rejected.status, 400);
    assert.equal(rateValues.length, 4);
  } finally {
    globalThis.fetch = originalFetch;
    if (oldEmail === undefined) delete process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL; else process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL = oldEmail;
    if (oldKey === undefined) delete process.env.GOOGLE_PRIVATE_KEY; else process.env.GOOGLE_PRIVATE_KEY = oldKey;
  }
});

test("inline default tick creates one mapped Football BD rate and edits only the default cell thereafter", async () => {
  const originalFetch = globalThis.fetch;
  const oldEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL, oldKey = process.env.GOOGLE_PRIVATE_KEY;
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL = "test@example.com";
  process.env.GOOGLE_PRIVATE_KEY = privateKey.export({ type: "pkcs8", format: "pem" });
  const headers = ["Include Default", "Scope", "System", "Item", "Description", "Unit", "Qty Driver", "Thickness/Factor", "Rate", "Source/Comment", "Category", "Sub Category", "Item Code"];
  const rates = [headers, ["No", "Civil", "ALL", "GSB", "Base", "CUM", "AREA_X_FACTOR", .1, 3500]];
  const writes = [];
  const json = value => new Response(JSON.stringify(value), { headers: { "Content-Type": "application/json" } });
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input), path = decodeURIComponent(url.pathname);
    if (url.hostname === "oauth2.googleapis.com") return json({ access_token: "mock", expires_in: 3600 });
    const id = url.pathname.match(/\/spreadsheets\/([^/]+)/)?.[1];
    const titles = id === SHEETS.validation.spreadsheetId ? ["CRM Login"] : id === SHEETS.quotations.athleticSpreadsheetId ? ["Rate Library", "Presets", "Lists"] : ["Equipment BD", "tc"];
    if (!path.includes("/values/")) return json({ sheets: titles.map(title => ({ properties: { title } })) });
    if (path.includes("'CRM Login'")) return json({ values: [["Login Username", "Role"], ["admin", "Admin"]] });
    if (path.includes("'Rate Library'")) {
      if (init.method === "POST") {
        const values = JSON.parse(init.body).values[0];
        writes.push(["append", values]); rates.push(values);
        return json({ updates: { updatedRange: `'Rate Library'!A${rates.length}:M${rates.length}` } });
      }
      if (init.method === "PUT") {
        const n = Number(path.match(/!A(\d+)/)?.[1]), val = JSON.parse(init.body).values[0][0];
        writes.push(["cell", n, val]); rates[n - 1][0] = val;
        return json({ updatedRows: 1 });
      }
      return json({ values: rates });
    }
    if (path.includes("'Equipment BD'")) return json({ values: [["Court", "Sub Category", "Item", "Unit Price", "Description"], ["Football", "Goal Post", "GP", "₹167,300.00", "Goal Post description"]] });
    return json({ values: [["Athletic"], ["Terms"]] });
  };
  const call = async selection => {
    let status, data;
    await quotationHandler({ method: "POST", body: { action: "setRateDefault", user: "admin", selection } }, { status(code) { status = code; return this; }, json(body) { data = body; return this; } });
    assert.equal(status, 200, data.error); return data;
  };
  try {
    const key = 'football-bd:' + JSON.stringify(['Football', 'Goal Post', 'GP']);
    const created = await call({ catalogKey: key, checked: true });
    assert.equal(created.rowNumber, 3);
    assert.deepEqual(rates[2].slice(0, 9), ['Yes', 'Football Field', 'ALL', 'Goal Post', 'Goal Post description', '', 'MANUAL', 1, 167300]);
    await call({ catalogKey: key, rowNumber: 3, checked: false });
    assert.equal(rates[2][0], 'No');
    await call({ catalogKey: key, checked: true });
    assert.equal(rates.length, 3);
    await call({ rowNumber: 2, item: 'GSB', scope: 'Civil', system: 'ALL', checked: true });
    assert.deepEqual(rates[1], ["Yes", "Civil", "ALL", "GSB", "Base", "CUM", "AREA_X_FACTOR", .1, 3500]);
    assert.deepEqual(writes.slice(1), [['cell', 3, 'No'], ['cell', 3, 'Yes'], ['cell', 2, 'Yes']]);
  } finally {
    globalThis.fetch = originalFetch;
    if (oldEmail === undefined) delete process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL; else process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL = oldEmail;
    if (oldKey === undefined) delete process.env.GOOGLE_PRIVATE_KEY; else process.env.GOOGLE_PRIVATE_KEY = oldKey;
  }
});
