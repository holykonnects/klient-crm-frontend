// Retain saved/legacy labels even while current CRM records are loading.
export function salesEntityOptions(options, selected) {
  return selected && !options.includes(selected) ? [selected, ...options] : options;
}

// Match terms anywhere in the existing ID/name/company label.
export function filterSalesEntityOptions(options, { inputValue = '' } = {}) {
  const terms = inputValue.toLowerCase().trim().split(/\s+/).filter(Boolean);
  return options.filter(option => terms.every(term => option.toLowerCase().includes(term)));
}
