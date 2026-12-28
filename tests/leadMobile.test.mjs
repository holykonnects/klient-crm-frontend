import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectLeadMobile, needsLeadMobileValidation, validateLeadMobile, leadRecordKey, leadMobileCounts } from '../src/utils/leadMobile.js';
import { prepareLeadSave } from '../api/_lib/leadIdentity.js';
import { getLeadSaveMessage } from '../src/utils/leadTransferStatus.js';
import { generateKeyPairSync } from 'node:crypto';
import handler from '../api/_handlers/leads.js';
import { SHEETS } from '../api/_lib/crmConfig.js';
import { UPDATE_AUDIT_HEADERS } from '../api/_lib/updateAudit.js';

const headers = ['Lead ID', 'First Name', 'Company', 'Mobile Number', 'Lead Status', 'Lead Owner', 'Timestamp'];
const rows = [headers,
  ['L-1', 'Person A', 'Company A', '9821345678', 'New', 'Owner A', '20/12/2026 10:00:00'],
  ['L-2', 'Person B', 'Company B', '', 'New', 'Owner B', '20/12/2026 10:01:00'],
  ['L-3', 'Legacy', 'Company C', '9999999999', 'Qualified', 'Owner C', '20/12/2026 10:02:00'],
  ['L-4', 'Older', 'Company D', '9821345678', 'New', 'Owner D', '20/12/2026 10:03:00'],
  ['L-4', 'Older', 'Company D', '9765432819', 'New', 'Owner D', '21/12/2026 10:03:00'],
];
test('mobile pending is a genuine blank and capture is allowed', () => {
  const result = prepareLeadSave(rows, { 'First Name': 'New Person', 'Lead Status': 'New', 'Mobile Number': '', leadMutation: 'create' });
  assert.equal(result.data['Mobile Number'], '');
  assert.equal(result.id, '');
  assert.equal(result.previous, null);
});
test('optional mobile accepts formatted Indian numbers but never truncates garbage', () => {
  for (const input of ['9821345678', '+91 98213-45678', '919821345678', '09821345678']) {
    assert.equal(inspectLeadMobile(input).number, '9821345678');
    assert.equal(inspectLeadMobile(input).kind, 'valid');
  }
  for (const input of ['+44 9821345678', 'abc9821345678', '9821345678123', '0000000000', '9999999999', '9876543210', '6789012345', '1234567890']) {
    assert.equal(inspectLeadMobile(input).kind, 'invalid', input);
  }
});
test('new placeholder or malformed mobile is rejected; capture can leave it blank', () => {
  assert.throws(() => prepareLeadSave(rows, { 'Company': 'New', 'Mobile Number': '9999999999' }), /placeholder/);
  assert.throws(() => prepareLeadSave(rows, { 'Company': 'New', 'Mobile Number': '123' }), /valid/);
});
test('two distinct leads can have the same mobile without reusing ID or owner', () => {
  const result = prepareLeadSave(rows, { 'Company': 'Different Company', 'Mobile Number': '+91 9821345678', 'Lead Owner': 'New Owner', leadMutation: 'create' });
  assert.equal(result.id, '');
  assert.equal(result.previous, null);
  assert.equal(result.data['Lead Owner'], 'New Owner');
  assert.match(result.mobileWarning, /another lead/);
});
test('updating missing-mobile lead preserves its own permanent ID and owner context', () => {
  const result = prepareLeadSave(rows, { 'Lead ID': 'L-2', 'Mobile Number': '9821345678', leadMutation: 'update' });
  assert.equal(result.id, 'L-2');
  assert.equal(result.previous['Lead Owner'], 'Owner B');
  assert.equal(result.data.Company, 'Company B');
  assert.match(result.mobileWarning, /another lead/);
});
test('number changed in historical snapshot does not create a false duplicate', () => {
  const result = prepareLeadSave(rows, { 'Lead ID': 'L-1', 'Mobile Number': '9821345678', leadMutation: 'update' });
  assert.equal(result.mobileWarning, '');
});
test('server rejects missing, placeholder and duplicate mobile on qualification but not lack of confirmation', () => {
  for (const [number, error] of [['', /required/], ['9999999999', /placeholder/], ['9821345678', /unique mobile/]]) {
    assert.throws(() => prepareLeadSave(rows, { 'Lead ID': 'L-2', 'Mobile Number': number, 'Lead Status': 'Qualified' }), error);
  }
});
test('qualified valid unique lead keeps identity without a contact-confirmation checkbox', () => {
  for (const confirmed of [undefined, false, true, 'true']) {
    const result = prepareLeadSave(rows, { 'Lead ID': 'L-2', 'Mobile Number': '9843206715', 'Lead Status': 'Qualified', mobileContactConfirmed: confirmed, leadMutation: 'update' });
    assert.equal(result.data['Lead ID'], 'L-2');
    assert.equal(result.data['Mobile Number'], '9843206715');
    assert.equal(result.data['Lead Status'], 'Qualified');
    assert.equal('mobileContactConfirmed' in result.data, false);
    assert.equal('leadMutation' in result.data, false);
  }
});
test('same lead does not conflict with its own normalized mobile; old qualified duplicate remains editable', () => {
  const previous = { 'Lead Status': 'Qualified', 'Mobile Number': '9821345678' };
  const row = { 'Lead Status': 'Qualified', 'Mobile Number': '+91 9821345678' };
  assert.equal(needsLeadMobileValidation(row, previous), false);
  assert.equal(validateLeadMobile(row, previous).error, '');
  assert.equal(needsLeadMobileValidation({ ...row, 'Mobile Number': '9765432819' }, previous), true);
  const own = prepareLeadSave(rows, { 'Lead ID': 'L-1', 'Mobile Number': '9821345678', 'Lead Status': 'Qualified' });
  assert.equal(own.mobileWarning, '');
});
test('legacy qualified invalid numbers remain editable and are flagged, not converted', () => {
  const result = prepareLeadSave(rows, { 'Lead ID': 'L-3', Company: 'Corrected spelling', leadMutation: 'update' });
  assert.equal(result.legacyPending, true);
  assert.equal(result.data['Mobile Number'], '9999999999');
  assert.match(result.mobileWarning, /needs correction/);
  assert.equal(getLeadSaveMessage({ qualifiedTransfer: { reason: 'mobile_pending' } }, 'Qualified').confirmed, false);
});
test('unknown, rounded or missing edit ID cannot silently attach to another lead', () => {
  for (const payload of [
    { 'Lead ID': 'unknown', 'Mobile Number': '9821345678', leadMutation: 'update' },
    { 'Lead ID': '1.23e+16', leadMutation: 'update' },
    { 'Mobile Number': '9821345678', leadMutation: 'update' },
    { 'Lead ID': 'L-1', leadMutation: 'create' },
  ]) assert.throws(() => prepareLeadSave(rows, payload), /lead|Lead ID/i);
});
test('legacy records sharing phone are separate and visible; blank record not captured', () => {
  const a = { Company: 'A', 'Mobile Number': '9821345678' };
  const b = { Company: 'B', 'Mobile Number': '9821345678' };
  assert.notEqual(leadRecordKey(a), leadRecordKey(b));
  assert.equal(leadMobileCounts([a,b]).get('9821345678'), 2);
  assert.throws(() => prepareLeadSave(rows, { 'Lead Owner': 'Owner', 'Mobile Number': '' }), /identify the lead/);
});

test('actual POST entrypoint rejects invalid qualification before any write and transfers only the saved Lead ID', async (t) => {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const env = {
    GOOGLE_SERVICE_ACCOUNT_EMAIL: 'test@example.test',
    GOOGLE_PRIVATE_KEY: privateKey.export({ format: 'pem', type: 'pkcs8' }),
    ENABLE_OPERATIONAL_EMAILS: 'false',
    LEAD_UPDATE_FORM_URL: '',
  };
  const old = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]));
  Object.assign(process.env, env);
  t.after(() => Object.entries(old).forEach(([key, value]) => value == null ? delete process.env[key] : process.env[key] = value));
  const leadRows = [ [...headers, ...UPDATE_AUDIT_HEADERS], ...rows.slice(1).map(r => [...r]) ];
  const accountRows = [[...headers, 'Account Owner', ...UPDATE_AUDIT_HEADERS], ['ACCOUNT-OTHER', 'Other', 'Other Company', '9851274038', 'Qualified', 'Other Owner', '23/12/2026 10:01:00']];
  const login = [['Login Email', 'Login Username', 'Role'], ['test@example.test', 'Test Owner', 'Admin']];
  const writes = [];
  t.mock.method(globalThis, 'fetch', async (input, options = {}) => {
    const url = new URL(input);
    if (url.hostname === 'oauth2.googleapis.com') return Response.json({access_token: 'mock-token'});
    assert.equal(url.hostname, 'sheets.googleapis.com', 'test must never call external services');
    const id = url.pathname.split('/')[3];
    const kind = id === SHEETS.leads.spreadsheetId ? 'leads' : id === SHEETS.accounts.spreadsheetId ? 'accounts' : id === SHEETS.auth.spreadsheetId ? 'auth' : '';
    assert.ok(kind, 'only fixture sheets are permitted');
    const table = kind === 'leads' ? leadRows : kind === 'accounts' ? accountRows : login;
    if (!url.pathname.includes('/values/')) {
      return Response.json({sheets: [{properties: {title: SHEETS[kind].sheetNames[0], sheetId: 1}}]});
    }
    if (options.method === 'POST') {
      const appended = JSON.parse(options.body).values.map(row => row.map(value => typeof value === 'string' && value.startsWith("'") ? value.slice(1) : value));
      table.push(...appended);
      writes.push({kind, appended});
      return Response.json({updates: {updatedRange: 'Fixture!A' + table.length + ':M' + table.length}});
    }
    assert.ok(!options.method || options.method === 'GET', 'unexpected mutation');
    return Response.json({values: table});
  });
  async function post(body) {
    let result;
    await handler({method: 'POST', query: {}, body: {...body, updatedByEmail: 'test@example.test'}},
      {status: code => ({json: data => {result = {code, data};}})});
    return result;
  }
  for (const body of [
    {'Lead ID': 'L-2', 'Lead Status': 'Qualified', 'Mobile Number': '', mobileContactConfirmed: true},
    {'Lead ID': 'L-2', 'Lead Status': 'Qualified', 'Mobile Number': '9999999999', mobileContactConfirmed: true},
  ]) assert.equal((await post(body)).code, 400);
  for (const number of ['+91 9821345678', '9851274038']) {
    const conflict = await post({'Lead ID': 'L-2', 'Lead Status': 'Qualified', 'Mobile Number': number});
    assert.equal(conflict.code, 409);
    assert.match(conflict.data.error, /unique mobile/);
  }
  assert.equal(writes.length, 0);
  const fresh = await post({'Company': 'New site', 'Lead Owner': 'Test Owner', 'Lead Status': 'New', 'Mobile Number': '', leadMutation: 'create'});
  assert.equal(fresh.code, 200, fresh.data.error);
  assert.ok(fresh.data.leadId);
  assert.equal(writes.at(-1).kind, 'leads');
  const shared = await post({'Company': 'Shared contact', 'Lead Owner': 'Test Owner', 'Lead Status': 'New', 'Mobile Number': '9821345678', leadMutation: 'create'});
  assert.equal(shared.code, 200, shared.data.error);
  assert.notEqual(shared.data.leadId, fresh.data.leadId);
  assert.notEqual(shared.data.leadId, 'L-1');
  assert.match(shared.data.mobileWarning, /another lead/);
  assert.equal(writes.at(-1).appended[0][headers.indexOf('Lead Owner')], 'Test Owner');
  const qualified = await post({'Lead ID': fresh.data.leadId, 'Lead Status': 'Qualified', 'Mobile Number': '+91 9843206715', leadMutation: 'update'});
  assert.equal(qualified.code, 200, qualified.data.error);
  assert.equal(qualified.data.leadId, fresh.data.leadId);
  assert.equal(qualified.data.qualifiedTransfer.transferred, true);
  assert.equal(accountRows.length, 3);
  assert.equal(accountRows[2][headers.indexOf('Lead ID')], fresh.data.leadId);
  assert.equal(accountRows[2][headers.indexOf('Mobile Number')], '9843206715');
  assert.equal(accountRows[2][headers.indexOf('Lead Owner')], 'Test Owner');
  const repeat = await post({'Lead ID': fresh.data.leadId, 'Lead Status': 'Qualified', 'Mobile Number': '9843206715', leadMutation: 'update'});
  assert.equal(repeat.code, 200, repeat.data.error);
  assert.equal(repeat.data.qualifiedTransfer.reason, 'already_exists');
  assert.equal(accountRows.length, 3);
});
