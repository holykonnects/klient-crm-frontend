import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import handler from "../api/_handlers/ownership.js";
import { SHEETS } from "../api/_lib/crmConfig.js";
import { fillLinkedContacts, transferDetails } from "../api/_lib/ownershipHandoff.js";
import { createSessionToken } from "../api/_lib/sessionAuth.js";
import { ownerPortfolio, ownershipChain, ownershipRecordKey, portfolioOwners, projectOwnership, selectedOwnershipTransfer, transferFingerprint } from "../api/_lib/ownership.js";

const oldOwner = "Existing Owner";
const newOwner = "New Owner";

function fixture() {
  return {
    leads: [
      { "Lead ID": "L-1", "Lead Owner": oldOwner, Company: "Same name", "First Name": "Customer Contact", "Mobile Number": "9000000000", "Email ID": "customer@example.com" },
      { "Lead ID": "L-2", "Lead Owner": "Other", Company: "Same name", "Mobile Number": "9000000001" },
    ],
    accounts: [
      { "Lead ID": "L-1", "Account ID": "A-1", "Lead Owner": oldOwner, Company: "Same name", "Mobile Number": "+91 9000000000" },
      { "Lead ID": "L-2", "Account ID": "A-2", "Lead Owner": "Other", Company: "Same name", "Mobile Number": "9000000001" },
    ],
    deals: [
      { "Deal Name": "Older deal", Timestamp: "19/08/2026", "Order ID": "O-1", "Account Owner": oldOwner, Company: "Same name", "Mobile Number": "9000000000" },
      { "Deal Name": "New deal", "Deal ID": "D-2", "Account ID": "A-1", "Account Owner": oldOwner },
      { "Deal Name": "Different customer's deal", "Deal ID": "D-3", "Account ID": "A-2", "Account Owner": "Other" },
    ],
    orders: [
      { "Order ID": "O-1", "Account Owner": oldOwner, Company: "Same name", "Mobile Number": "9000000000" },
      { "Order ID": "O-2", "Deal ID": "D-2", "Account Owner": "Former order owner" },
      { "Order ID": "O-3", "Deal ID": "D-3", "Account Owner": "Other" },
    ],
  };
}
const reference = (data, type, index = 0) => ownershipRecordKey(type, data[type][index]);

test("all four entry points resolve the same customer chain, including legacy deals and orders", () => {
  const data = fixture();
  const chain = ownershipChain(data, [], "leads", reference(data, "leads"));
  assert.deepEqual(chain.changes.map(({ type }) => type), ["accounts", "deals", "deals", "leads", "orders", "orders"]);
  for (const type of ["accounts", "deals", "orders"]) {
    assert.equal(transferFingerprint([ownershipChain(data, [], type, reference(data, type))]), transferFingerprint([chain]));
  }
  assert.equal(chain.changes.find((row) => row.label === "O-2").owner, "Former order owner");
  const event = { id: "r1", customer: chain.customer, customerIds: chain.customerIds, to: { username: newOwner }, records: chain.changes };
  assert.equal(projectOwnership("orders", data.orders, [event])[0]["Account Owner"], newOwner);
  assert.equal(projectOwnership("orders", data.orders, [event])[2]["Account Owner"], "Other");

  const futureDeal = { "Deal ID": "D-4", "Account ID": "A-1", "Account Owner": oldOwner };
  assert.equal(projectOwnership("deals", [futureDeal], [event])[0]["Account Owner"], newOwner);
  const futureOrder = { "Order ID": "O-4", "Deal ID": "D-2", "Account Owner": oldOwner };
  assert.equal(projectOwnership("orders", [futureOrder], [event])[0]["Account Owner"], newOwner);
  assert.equal(data.orders[0]["Account Owner"], oldOwner);
});

test("the owner picker includes account-only, deal-only and order-only owners", () => {
  const data = fixture();
  data.accounts.push({ "Account ID": "A-3", "Account Owner": "Account only", Company: "No lead" });
  data.deals[1]["Deal Owner"] = "Deal only";
  data.orders[1]["Order Owner"] = "Order only";
  data.orders.push({ "Order ID": "O-2", "Deal ID": "D-2", "Updated At": "20/08/2026 12:00:00" });
  const available = portfolioOwners(data, []);
  assert.ok(available.includes("Account only"));
  for (const owner of ["Deal only", "Order only"]) {
    assert.ok(available.includes(owner));
    const result = ownerPortfolio(data, [], [owner]);
    assert.deepEqual(result.blockers, []);
    assert.deepEqual(result.chains[0].changes.map(({ type }) => type), ["accounts", "deals", "deals", "leads", "orders", "orders"]);
  }
  const [chain] = ownerPortfolio(data, [], ["Deal only"]).chains;
  const event = { id: "r1", customer: chain.customer, customerIds: chain.customerIds, to: { username: newOwner }, records: chain.changes };
  assert.equal(projectOwnership("deals", data.deals, [event])[1]["Deal Owner"], newOwner);
  assert.equal(projectOwnership("orders", data.orders, [event])[1]["Order Owner"], newOwner);
  const account = ownerPortfolio(data, [], ["Account only"]);
  assert.deepEqual(account.blockers, []);
  assert.deepEqual(account.chains[0].changes.map(({ type }) => type), ["accounts"]);
});

test("ambiguous legacy records block a partial transfer, and stable IDs survive a legacy migration", () => {
  const data = fixture();
  const chain = ownershipChain(data, [], "leads", reference(data, "leads"));
  const event = { id: "r1", customer: chain.customer, customerIds: chain.customerIds, to: { username: newOwner }, records: chain.changes };
  data.deals[0]["Deal ID"] = "MIGRATED";
  assert.equal(projectOwnership("deals", data.deals, [event])[0]["Account Owner"], newOwner);

  const ambiguous = fixture();
  ambiguous.accounts[1]["Mobile Number"] = "9000000000";
  assert.ok(ownerPortfolio(ambiguous, [], [oldOwner]).blockers.length > 0);
});

test("handoff details fill in a unique linked contact and keep conflicting contacts apart", () => {
  const lead = { details: transferDetails("leads", [{ "First Name": "First", "Mobile Number": "9000000000", "Email ID": "first@example.com" }]) };
  const deal = { details: transferDetails("deals", [{ "First Name": "First", "Mobile Number": "+91 9000000000", "Deal Amount": "1200" }]) };
  const order = { details: transferDetails("orders", [{ "First Name": "Other", "Mobile Number": "9000000001" }]) };
  const blank = { details: {} };
  const [, linkedDeal, separateOrder, unknownContact] = fillLinkedContacts([lead, deal, order, blank]);
  assert.equal(linkedDeal.details.email, "first@example.com");
  assert.equal(linkedDeal.details.dealAmount, "1200");
  assert.equal(separateOrder.details.email, undefined);
  assert.deepEqual(unknownContact.details, {});
  const changed = transferDetails("leads", [
    { "First Name": "Other", "Mobile Number": "9000000001" },
    { "First Name": "First", "Mobile Number": "9000000000", "Email ID": "first@example.com" },
  ]);
  assert.equal(changed.email, undefined);
  const legacy = transferDetails("leads", [{ "Mobile Number": "9.00000E+09", _handoffMobile: 9000000000, "Email ID": "xxxxx" }]);
  assert.equal(legacy.mobile, "9000000000");
  assert.equal(legacy.email, undefined);
});

test("single-record transfers do not bleed across the linked customer or future records", () => {
  for (const type of ["leads", "accounts", "deals", "orders"]) {
    const data = fixture();
    const ix = type === "deals" ? 1 : 0;
    const selected = selectedOwnershipTransfer(data, [], type, reference(data, type, ix), "record");
    assert.equal(selected.changes.length, 1);
    const event = { ...selected, id: "single", records: selected.changes, to: { username: newOwner } };
    for (const kind of ["leads", "accounts", "deals", "orders"]) {
      const projected = projectOwnership(kind, data[kind], [event]);
      for (const [i, row] of projected.entries()) {
        const key = kind === "leads" || kind === "accounts" ? "Lead Owner" : "Account Owner";
        assert.equal(row[key], kind === type && i === ix ? newOwner : data[kind][i][key]);
      }
    }
    const futureOrder = { "Order ID": "NEW", "Deal ID": "D-2", "Account ID": "A-1", "Account Owner": oldOwner };
    assert.equal(projectOwnership("orders", [futureOrder], [event])[0]["Account Owner"], oldOwner);
  }
});

test("a newer record event overrides a prior chain event, and a later chain transfer overrides the record", () => {
  const data = fixture();
  const key = reference(data, "deals", 1);
  const first = selectedOwnershipTransfer(data, [], "deals", key, "chain");
  const whole = { ...first, id: "whole", records: first.changes, to: { username: "First owner" } };
  const second = selectedOwnershipTransfer(data, [whole], "deals", key, "record");
  assert.equal(second.revision, "whole");
  const single = { ...second, id: "single", records: second.changes, to: { username: newOwner } };
  const newer = [whole, single];
  assert.equal(projectOwnership("deals", data.deals, newer)[1]["Account Owner"], newOwner);
  assert.equal(projectOwnership("accounts", data.accounts, newer)[0]["Lead Owner"], "First owner");
  assert.equal(projectOwnership("orders", data.orders, newer)[1]["Account Owner"], "First owner");
  const futureOrder = { "Order ID": "NEW", "Deal ID": "D-2", "Account Owner": oldOwner };
  assert.equal(projectOwnership("orders", [futureOrder], newer)[0]["Account Owner"], "First owner");
  const third = selectedOwnershipTransfer(data, newer, "deals", key, "chain");
  assert.equal(third.revision, "single");
  const all = { ...third, id: "all", records: third.changes, to: { username: "Final owner" } };
  assert.equal(projectOwnership("deals", data.deals, [...newer, all])[1]["Account Owner"], "Final owner");
});

test("single scope rejects an ambiguous customer and legacy deal without a stable Deal ID", () => {
  const data = fixture();
  assert.throws(() => selectedOwnershipTransfer(data, [], "deals", reference(data, "deals"), "record"), /unique Deal ID/);
  data.deals[1]["Lead ID"] = "L-2";
  assert.throws(() => selectedOwnershipTransfer(data, [], "deals", reference(data, "deals", 1), "record"), /uniquely identified/);
});

test("the API requires a signed preview, refuses stale previews and records one transfer with history", async (t) => {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const env = {
    CRM_SESSION_SECRET: "test-ownership-session",
    ENABLE_OPERATIONAL_EMAILS: "true",
    GMAIL_SENDER_EMAIL: "crm@example.com",
    GOOGLE_SERVICE_ACCOUNT_EMAIL: "test@example.com",
    GOOGLE_PRIVATE_KEY: privateKey.export({ format: "pem", type: "pkcs8" }),
  };
  const old = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]));
  Object.assign(process.env, env);
  t.after(() => Object.entries(old).forEach(([key, value]) => {
    if (value == null) delete process.env[key];
    else process.env[key] = value;
  }));

  const data = fixture();
  // The source owns only the Lead on the second chain, so the remaining rungs must move with it.
  data.leads[1]["Lead Owner"] = oldOwner;
  const types = ["leads", "accounts", "deals", "orders"];
  const byId = new Map(types.map((type) => [SHEETS[type].spreadsheetId, type]));
  const login = [
    ["Login Email", "Login Username", "Page Access", "Status"],
    ["manager@example.com", "Manager", "Lead, Ownership Transfer , Deal"],
    ["new@example.com", newOwner, ""],
    ["old@example.com", oldOwner, ""],
    ["holy@klientkonnect.com", "Holy", "Lead"],
    ["former@example.com", "Archived Owner", "Ownership Transfer", "Inactive"],
  ];
  let events = [];
  let commits = 0;
  const messages = [];
  let failEmail = false;
  const reservations = new Set();
  const asValues = (rows) => {
    const headers = [...new Set(rows.flatMap(Object.keys))];
    return [headers, ...rows.map((row) => headers.map((key) => row[key] ?? ""))];
  };
  t.mock.method(globalThis, "fetch", async (input, options = {}) => {
    const url = new URL(input);
    if (url.hostname === "oauth2.googleapis.com") return Response.json({ access_token: "test" });
    if (url.hostname === "gmail.googleapis.com") {
      if (failEmail) return Response.json({ error: { message: "Email unavailable" } }, { status: 503 });
      messages.push(Buffer.from(JSON.parse(options.body).raw, "base64url").toString());
      assert.ok(commits > 0);
      return Response.json({ id: "test-email" });
    }
    const id = url.pathname.split("/")[3];
    if (id.endsWith(":batchUpdate")) {
      const batch = JSON.parse(options.body).requests;
      const pending = batch.filter((entry) => entry.addNamedRange).map((entry) => entry.addNamedRange.namedRange.namedRangeId);
      assert.equal(pending.length, batch.find((entry) => entry.appendCells).appendCells.rows.length);
      if (pending.some((reservation) => reservations.has(reservation))) {
        return Response.json({ error: { message: "Duplicate reservation" } }, { status: 400 });
      }
      pending.forEach((reservation) => reservations.add(reservation));
      const rows = batch.find((entry) => entry.appendCells).appendCells.rows;
      events.push(...rows.map(({ values }) => values.map((value) => value.userEnteredValue.stringValue)));
      commits++;
      return Response.json({});
    }
    if (url.pathname.includes("/values/")) {
      if (decodeURIComponent(url.pathname).includes("CRM Ownership Transfers")) return Response.json({ values: [["Ownership Transfer"], ...events] });
      return Response.json({ values: id === SHEETS.auth.spreadsheetId ? login : asValues(data[byId.get(id)]) });
    }
    const type = byId.get(id) || "auth";
    const sheets = [{ properties: { title: SHEETS[type].sheetNames[0], sheetId: 1 } }];
    if (type === "accounts" && events.length) sheets.push({ properties: { title: "CRM Ownership Transfers", sheetId: 2 } });
    return Response.json({ sheets });
  });

  function user(email, username, role = "End User") { return { email, username, role }; }
  const admin = user("manager@example.com", "Manager", "Admin");
  const previousAllowlistUser = user("holy@klientkonnect.com", "Holy", "Admin");
  const recipient = user("new@example.com", newOwner);
  const former = user("old@example.com", oldOwner);
  async function call(actor, { method = "POST", body, query = {} } = {}) {
    let result;
    const response = {
      setHeader() {},
      status(status) { return { json(data) { result = { status, data }; } }; },
    };
    const headers = actor ? { cookie: `kk_session=${createSessionToken(actor)}` } : {};
    await handler({ method, body, query, headers }, response);
    return result;
  }
  const selection = { type: "leads", recordKey: reference(data, "leads") };
  const preview = { action: "preview", source: oldOwner, recipient: recipient.email };
  assert.equal((await call(null, { body: preview })).status, 401);
  assert.equal((await call(former, { body: preview })).status, 403);
  const capability = { method: "GET", query: { action: "capabilities" } };
  assert.equal((await call(admin, capability)).data.canTransfer, true);
  assert.equal((await call(previousAllowlistUser, capability)).data.canTransfer, false);
  assert.equal((await call(previousAllowlistUser, { body: { action: "options" } })).status, 403);
  login[3][2] = "  OWNERSHIP TRANSFER  ";
  assert.equal((await call(former, capability)).data.canTransfer, true);
  login[3][2] = "";
  assert.equal((await call(former, capability)).data.canTransfer, false);
  assert.equal((await call(admin, { body: { action: "confirm", ...selection } })).status, 409);

  data.deals[1]["Deal Owner"] = "former@example.com";
  data.orders[1]["Order Owner"] = "Archived Owner";
  const options = await call(admin, { body: { action: "options" } });
  assert.ok(options.data.sources.includes(oldOwner));
  assert.ok(options.data.sources.includes("Archived Owner"));
  assert.ok(!options.data.sources.includes("former@example.com"));
  assert.ok(!options.data.users.some((profile) => profile.email === "former@example.com"));
  const archived = user("former@example.com", "Archived Owner");
  assert.equal((await call(archived, capability)).data.canTransfer, false);
  const archivedSource = await call(admin, { body: { ...preview, source: "Archived Owner" } });
  assert.deepEqual(archivedSource.data.customers.map(({ records }) => records.length), [6]);
  assert.equal((await call(admin, { body: { ...preview, recipient: archived.email } })).status, 400);
  data.orders.push({ "Order ID": "UNLINKED", "Account Owner": oldOwner });
  const blocked = await call(admin, { body: preview });
  assert.equal(blocked.data.token, null);
  assert.equal(blocked.data.blockers.length, 1);
  assert.deepEqual(blocked.data.blockers[0].sourceRows, [data.orders.length + 1]);
  assert.match(blocked.data.blockers[0].reason, /No matching Lead or Account/);
  data.orders.pop();
  const first = await call(admin, { body: preview });
  assert.equal(first.status, 200);
  assert.deepEqual(first.data.customers.map(({ records }) => records.length), [6, 4]);
  assert.equal(commits, 0);
  data.orders.push({ "Order ID": "O-new", "Deal ID": "D-2", "Account Owner": oldOwner });
  assert.equal((await call(admin, { body: { action: "confirm", token: first.data.token } })).status, 409);
  assert.equal(commits, 0);

  const fresh = await call(admin, { body: preview });
  const confirm = { action: "confirm", token: fresh.data.token };
  login[1][2] = "Lead, Deal";
  assert.equal((await call(admin, { body: confirm })).status, 403);
  assert.equal(commits, 0);
  login[1][2] = "Lead, Ownership Transfer, Deal";
  const confirmations = await Promise.all([call(admin, { body: confirm }), call(admin, { body: confirm })]);
  assert.deepEqual(confirmations.map((result) => result.status).sort(), [200, 409]);
  const saved = confirmations.find((result) => result.status === 200).data;
  assert.equal(saved.ok, true);
  assert.equal(saved.customers, 2);
  assert.equal(saved.count, 11);
  assert.equal(saved.delivery, "sent");
  assert.equal(saved.attachment.csv.trim().split("\r\n").length, 12);
  assert.match(saved.attachment.csv, /O-new/);
  assert.match(saved.attachment.csv, /"Contact name","Mobile number","Email address"/);
  assert.match(saved.attachment.csv, /customer@example\.com/);
  assert.equal(messages.length, 1);
  assert.match(messages[0], /To: new@example.com/);
  assert.doesNotMatch(messages[0], /(?:^|\r\n)(?:Cc|Bcc):/);
  assert.ok(messages[0].includes(`Content-Disposition: attachment; filename="${saved.attachment.filename}"`));
  assert.equal((await call(admin, { body: confirm })).status, 409);
  assert.equal(commits, 1);
  assert.equal(events.length, 2);
  assert.equal(JSON.parse(events[0].join("")).batchId, JSON.parse(events[1].join("")).batchId);
  const query = { action: "history", ...selection };
  const trail = await call(recipient, { method: "GET", query });
  assert.equal(trail.data.owner, newOwner);
  assert.equal(trail.data.entries[0].from, oldOwner);
  assert.equal(trail.data.entries[0].actor, "Manager");
  assert.equal((await call(former, { method: "GET", query })).status, 403);

  failEmail = true;
  const reverse = await call(admin, { body: { action: "preview", source: newOwner, recipient: former.email } });
  const stillSaved = await call(admin, { body: { action: "confirm", token: reverse.data.token } });
  assert.equal(stillSaved.status, 200);
  assert.equal(stillSaved.data.delivery, "failed");
  assert.match(stillSaved.data.attachment.csv, /O-new/);
  assert.equal(commits, 2);
  assert.equal(messages.length, 1);

  // The second chain is now back with the original owner. Preview a full chain and
  // single record concurrently; confirming the single record invalidates the chain preview.
  const recordPreview = { action: "preview", scope: "record", recordType: "deals", recordKey: reference(data, "deals", 1), recipient: recipient.email };
  assert.equal((await call(former, { body: recordPreview })).status, 403);
  const chainPreview = await call(admin, { body: { ...recordPreview, scope: "chain" } });
  const individual = await call(admin, { body: recordPreview });
  assert.ok(individual.data.token);
  assert.equal(individual.data.customers[0].records.length, 1);
  assert.equal(individual.data.customers[0].records[0].reference, "D-2");
  const singleSaved = await call(admin, { body: { action: "confirm", token: individual.data.token, scope: "chain" } });
  assert.equal(singleSaved.data.count, 1);
  assert.equal((await call(admin, { body: { action: "confirm", token: individual.data.token } })).status, 409);
  assert.equal((await call(admin, { body: { action: "confirm", token: chainPreview.data.token } })).status, 409);
  const savedEvents = events.map((event) => JSON.parse(event.join("")));
  assert.equal(projectOwnership("deals", data.deals, savedEvents)[1]["Account Owner"], newOwner);
  assert.equal(projectOwnership("accounts", data.accounts, savedEvents)[0]["Lead Owner"], oldOwner);
  assert.equal(projectOwnership("orders", data.orders, savedEvents)[1]["Account Owner"], oldOwner);
  const verifiedChain = await call(admin, { body: { ...recordPreview, scope: "chain" } });
  const linkedSaved = await call(admin, { body: { action: "confirm", token: verifiedChain.data.token } });
  assert.equal(linkedSaved.data.count, 7);
  assert.equal(projectOwnership("accounts", data.accounts, events.map((event) => JSON.parse(event.join(""))))[0]["Lead Owner"], newOwner);
});
