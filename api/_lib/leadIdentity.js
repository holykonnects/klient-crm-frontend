import { rowsToObjects } from './googleSheets.js';
import { latestCrmRows } from '../../src/utils/crmTableUtils.js';
import { leadRecordKey, leadMobileDuplicate, validateLeadMobile, needsLeadMobileValidation, isQualifiedLead } from '../../src/utils/leadMobile.js';

const clean = (value) => String(value ?? '').trim();
const conflict = (message, status = 409) => Object.assign(new Error(message), { status });

export function prepareLeadSave(values, payload = {}) {
  const headers = values[0] || [];
  if (!headers.includes('Lead ID') || !headers.includes('Mobile Number')) {
    throw conflict('The lead sheet is missing required identity columns. Please ask an administrator to check it.');
  }
  const rows = latestCrmRows(rowsToObjects(values), leadRecordKey, ['Lead Updated Time']);
  const id = clean(payload['Lead ID']);
  if (id && (/^[\d.]+e[+-]?\d+$/i.test(id) || (typeof payload['Lead ID'] === 'number' && !Number.isSafeInteger(payload['Lead ID'])))) {
    throw conflict('This Lead ID is rounded. Ask an administrator to restore the original ID before editing.');
  }
  if (payload.leadMutation === 'update' && !id) throw conflict('This older lead has no Lead ID. Ask an administrator to restore its ID before editing.');
  if (payload.leadMutation === 'create' && id) throw conflict('A new lead must receive a new Lead ID.');
  const previous = id ? rows.find(row => clean(row['Lead ID']) === id) : null;
  if (id && !previous) throw conflict('The original lead could not be found. Refresh the Leads table before editing.');
  const data = { ...(previous || {}), ...payload };
  const validation = validateLeadMobile(data, previous);
  if (validation.error) throw conflict(validation.error, 400);
  if (!id && !["First Name", "Last Name", "Company", "Email ID"].some(key => clean(data[key])) && validation.mobile.kind !== "valid") {
    throw conflict("Enter a name, company, email or valid mobile number to identify the lead.", 400);
  }
  const duplicate = leadMobileDuplicate(rows, data['Mobile Number'], id);
  if (duplicate && needsLeadMobileValidation(data, previous)) {
    throw conflict('This mobile number belongs to another lead. Enter a unique mobile number to qualify.', 409);
  }
  const duplicatePending = duplicate && isQualifiedLead(data['Lead Status']);
  const mobileWarning = duplicate
    ? 'This mobile number is also listed on another lead. Check that the contact is correct; records remain separate.'
    : validation.mobile.kind === 'invalid' ? 'The existing mobile number needs correction.' : '';
  if (validation.mobile.kind === 'valid' || validation.mobile.kind === 'pending') data['Mobile Number'] = validation.mobile.number;
  delete data.leadMutation;
  delete data.mobileContactConfirmed;
  return { data, previous, id, mobileWarning, legacyPending: validation.legacyPending, duplicatePending };
}
