// Shared by the Add/Edit Lead screens and the server. Pattern checks are
// deliberately conservative: a plausible number is not proof of contact.
const clean = (value) => String(value ?? '').trim();
export const isQualifiedLead = (status) => clean(status).toLowerCase() === 'qualified';
export const isLeadMobileField = (field) => clean(field).toLowerCase() === 'mobile number';

export function inspectLeadMobile(value) {
  const raw = clean(value);
  if (!raw) return { kind: 'pending', number: '', message: 'Mobile pending' };
  if (!/^\+?[\d\s()-]+$/.test(raw)) {
    return { kind: 'invalid', number: '', message: 'Enter a valid 10-digit mobile number, or leave it blank until available.' };
  }
  let number = raw.replace(/\D/g, '');
  if (number.length === 12 && number.startsWith('91')) number = number.slice(2);
  else if (number.length === 11 && number.startsWith('0') && !raw.startsWith('+')) number = number.slice(1);
  else if (raw.startsWith('+')) return { kind: 'invalid', number: '', message: 'Enter an Indian mobile number with optional +91.' };
  if (!/^[6-9]\d{9}$/.test(number)) {
    return { kind: 'invalid', number, message: 'Enter a valid 10-digit mobile number starting with 6, 7, 8 or 9.' };
  }
  // Reject all-identical digits and full ascending/descending sequences,
  // including sequences that wrap at zero. Do not reject shorter patterns.
  const ascending = [...number].every((digit, i) => !i || Number(digit) === (Number(number[i - 1]) + 1) % 10);
  const descending = [...number].every((digit, i) => !i || Number(digit) === (Number(number[i - 1]) + 9) % 10);
  if (/^(\d)\1{9}$/.test(number) || ascending || descending) {
    return { kind: 'invalid', number, message: 'This looks like a placeholder number. Enter the actual mobile number or leave it blank for now.' };
  }
  return { kind: 'valid', number, message: '' };
}

export function leadRecordKey(row = {}) {
  const id = clean(row['Lead ID']);
  // Legacy rows without IDs remain visible, without grouping by mobile alone.
  const parts = ['Timestamp', 'First Name', 'Last Name', 'Company', 'Email ID', 'Mobile Number', 'Lead Owner'].map(key => clean(row[key]));
  return id || (parts.some(Boolean) ? 'legacy:' + JSON.stringify(parts) : '');
}

export function needsLeadContactConfirmation(row, previous) {
  if (!isQualifiedLead(row?.['Lead Status'])) return false;
  if (!previous || !isQualifiedLead(previous['Lead Status'])) return true;
  const before = inspectLeadMobile(previous['Mobile Number']);
  const after = inspectLeadMobile(row['Mobile Number']);
  return before.kind !== after.kind || (after.kind === 'valid' ? before.number !== after.number : clean(previous['Mobile Number']) !== clean(row['Mobile Number']));
}

export function validateLeadMobile(row, previous = null, contactConfirmed = false) {
  const mobile = inspectLeadMobile(row?.['Mobile Number']);
  const unchanged = !!previous && clean(row?.['Mobile Number']) === clean(previous['Mobile Number']);
  const qualifying = needsLeadContactConfirmation(row, previous);
  if (qualifying && mobile.kind !== 'valid') {
    return { mobile, error: mobile.kind === 'pending' ? 'A mobile number is required to qualify this lead.' : mobile.message + ' A valid number is required to qualify.' };
  }
  if (mobile.kind === 'invalid' && !unchanged) return { mobile, error: mobile.message };
  if (qualifying && contactConfirmed !== true) return { mobile, error: 'Confirm that you have contacted the lead on this mobile number.' };
  return { mobile, error: '', legacyPending: !!previous && isQualifiedLead(row?.['Lead Status']) && mobile.kind !== 'valid' };
}

export function leadMobileCounts(rows = []) {
  const identities = new Map();
  // Rows are supplied newest first, with one row per identity, by callers.
  for (const row of rows) {
    const key = leadRecordKey(row);
    if (key && !identities.has(key)) identities.set(key, inspectLeadMobile(row['Mobile Number']));
  }
  const counts = new Map();
  for (const mobile of identities.values()) {
    if (mobile.kind === 'valid') counts.set(mobile.number, (counts.get(mobile.number) || 0) + 1);
  }
  return counts;
}

export function leadMobileDuplicate(rows, value, ownId = '') {
  const mobile = inspectLeadMobile(value);
  if (mobile.kind !== 'valid') return false;
  return rows.some(row => (!ownId || clean(row['Lead ID']) !== clean(ownId)) &&
    inspectLeadMobile(row['Mobile Number']).kind === 'valid' &&
    inspectLeadMobile(row['Mobile Number']).number === mobile.number);
}
