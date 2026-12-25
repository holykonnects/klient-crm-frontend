import { refreshQuotationAuthor, quotationContactEmail } from './quotationAuthor.js';

const clean = value => String(value ?? '').trim();

export function normalizeQuotationLead(option) {
  if (option && typeof option === 'object') {
    const contactName = clean(option.contactName || [option.firstName, option.lastName].filter(Boolean).join(' '));
    const company = clean(option.company);
    const mobile = clean(option.mobile);
    const display = clean(option.display || option.value)
      || [company, contactName, mobile].filter(Boolean).join(' | ');
    return {
      ...option,
      value: clean(option.value) || display,
      display,
      company,
      contactName,
      mobile,
      email: clean(option.email),
      billingAddress: clean(option.billingAddress),
      gstNumber: clean(option.gstNumber),
      leadId: clean(option.leadId),
      leadSourceName: clean(option.leadSourceName),
      leadSourceEmail: clean(option.leadSourceEmail),
    };
  }

  const display = clean(option);
  const [company = '', contactName = '', mobile = ''] = display.split('|').map(clean);
  return { value: display, display, company, contactName, mobile, email: '', billingAddress: '', gstNumber: '', leadId: '', leadSourceName: '', leadSourceEmail: '' };
}

export function filterQuotationLeads(options = [], inputValue = '', limit = 100) {
  const terms = clean(inputValue).toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return options.slice(0, limit);
  return options.filter(option => {
    const lead = normalizeQuotationLead(option);
    const searchable = [lead.company, lead.contactName, lead.mobile, lead.email, lead.leadId, lead.billingAddress, lead.leadSourceName, lead.leadSourceEmail]
      .join(' ')
      .toLowerCase();
    return terms.every(term => searchable.includes(term));
  }).slice(0, limit);
}

export function quotationMetaForLead(option, currentMeta = {}) {
  const lead = normalizeQuotationLead(option);
  if (!lead.value) return currentMeta;
  return {
    ...refreshQuotationAuthor(currentMeta, { name: lead.leadSourceName, email: lead.leadSourceEmail }),
    leadId: lead.leadId,
    leadAttached: true,
    clientName: lead.company || lead.contactName || currentMeta.clientName,
    clientEmail: lead.email,
    clientBillingAddress: currentMeta.clientBillingAddress || lead.billingAddress,
    clientGstNumber: currentMeta.clientGstNumber || lead.gstNumber,
  };
}

// A stable Lead ID wins; a legacy display is accepted only if unique.
export function quotationLeadKey(option) {
  const lead = normalizeQuotationLead(option);
  return lead.leadId ? 'id:' + lead.leadId : 'display:' + lead.value;
}
export function findQuotationLead(options = [], leadId, display) {
  const id = clean(leadId);
  const legacy = clean(display);
  const matches = options.filter(option => {
    const lead = normalizeQuotationLead(option);
    return id ? lead.leadId === id : Boolean(legacy) && lead.value === legacy;
  });
  return matches.length === 1 ? normalizeQuotationLead(matches[0]) : null;
}

// Server export must refresh contact details from the current, authorized lead list.
export function resolveQuotationContactPayload(payload = {}, leads = []) {
  const attach = payload.attach || {};
  const id = clean(attach.leadId || payload.meta?.leadId);
  const display = clean(attach.leadDisplay);
  if (!display && !clean(attach.leadId)) return {
    ...payload, attach: null,
    meta: { ...refreshQuotationAuthor(payload.meta), leadId: '', leadAttached: false },
  };
  const selected = findQuotationLead(leads, id, display);
  if (!selected) throw Object.assign(new Error('The attached lead is missing, ambiguous, or no longer accessible. Re-select it before exporting.'), { status: 409 });
  const meta = { ...refreshQuotationAuthor(payload.meta, { name: selected.leadSourceName, email: selected.leadSourceEmail }), leadId: selected.leadId, leadAttached: true };
  if (!quotationContactEmail(meta)) throw Object.assign(new Error('The selected lead owner has no verified email in CRM Login. Correct the lead owner before exporting, or detach the lead to use the sales contact addresses.'), { status: 422 });
  return { ...payload, meta, attach: { ...attach, leadId: selected.leadId, leadDisplay: selected.display } };
}
