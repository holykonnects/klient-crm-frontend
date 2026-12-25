const clean = value => String(value ?? '').trim();

export function hasQuotationAuthorOverride(meta = {}) {
  if (typeof meta.preparedByEdited === 'boolean') return meta.preparedByEdited;
  // Older drafts did not record whether this field was edited.
  return Boolean(clean(meta.preparedBy)) && clean(meta.preparedBy).toLowerCase() !== clean(meta.leadSourceEmail).toLowerCase();
}

export function quotationGeneratedByEmail(meta = {}) {
  return hasQuotationAuthorOverride(meta) ? clean(meta.preparedBy) : clean(meta.leadSourceEmail) || clean(meta.preparedBy);
}

export function refreshQuotationAuthor(meta = {}, identity = {}) {
  return {
    ...meta,
    preparedBy: hasQuotationAuthorOverride(meta) ? meta.preparedBy : clean(identity.email),
    leadSourceName: clean(identity.name),
    leadSourceEmail: clean(identity.email),
  };
}

// The letterhead is Rido's reply contact, not the client's or a manual author override.
export const QUOTATION_SALES_EMAILS = 'sales@ridosports.com / sales2@ridosports.com';
export function quotationContactEmail(meta = {}) {
  const attached = typeof meta.leadAttached === 'boolean' ? meta.leadAttached : Boolean(clean(meta.leadId));
  if (!attached) return QUOTATION_SALES_EMAILS;
  const email = clean(meta.leadSourceEmail);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : '';
}
export function quotationContactLine(meta = {}) {
  return 'Email ID: ' + (quotationContactEmail(meta) || 'Lead owner email unavailable');
}
