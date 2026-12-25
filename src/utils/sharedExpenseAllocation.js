// All currency is calculated in whole paise. Never clone the original gross
// amount into multiple sheets. The same function powers the UI and the API.
export const MAX_SHARED_SHEETS = 50;

export function toPaise(value, label = "Amount") {
  const str = String(value ?? "").trim().replace(/,/g, "");
  if (!/^\d+(?:\.\d{1,2})?$/.test(str)) throw new Error(`${label} must be a valid amount (up to two decimals).`);
  const [whole, fraction = ""] = str.split(".");
  const paise = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
  if (paise > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error(`${label} is too large.`);
  return Number(paise);
}
export const fromPaise = (paise) => {
  const n = BigInt(paise), sign = n < 0n ? "-" : "", abs = n < 0n ? -n : n;
  return sign + (abs / 100n) + "." + String(abs % 100n).padStart(2, "0");
};

// The row values are authoritative in custom mode. Allow a partial total for
// the form while it is being filled, but enforce every positive share on save.
export function customSharedExpenseTotal(allocations, { partial = false } = {}) {
  if (!Array.isArray(allocations)) throw new Error("Choose cost sheets.");
  let total = 0n;
  for (const [i, row] of allocations.entries()) {
    if (partial && String(row?.amount ?? "").trim() === "") continue;
    const amount = toPaise(row?.amount, `Amount for site ${i + 1}`);
    if (!partial && amount <= 0) throw new Error("Every site share must be positive.");
    total += BigInt(amount);
  }
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("Expense total is too large.");
  return Number(total);
}

export function equalShares(total, count) {
  if (!Number.isSafeInteger(total) || total <= 0 || !Number.isInteger(count) || count < 2 || count > MAX_SHARED_SHEETS || total < count) {
    throw new Error("Choose at least two sites and a positive total sufficient for each site.");
  }
  const base = Math.floor(total / count);
  return Array.from({ length: count }, (_, i) => base + (i < total % count ? 1 : 0));
}

export function allocateSharedExpense({ totalAmount, gstPct = 0, allocations, splitMode }) {
  const pct = toPaise(gstPct === "" ? 0 : gstPct, "GST %");
  if (pct > 10000) throw new Error("GST % must be between 0 and 100.");
  if (!Array.isArray(allocations) || allocations.length < 2 || allocations.length > MAX_SHARED_SHEETS) throw new Error("Select between 2 and 50 different cost sheets.");
  const ids = allocations.map((row) => String(row?.costSheetId ?? "").trim());
  if (ids.some((id) => !id) || new Set(ids).size !== ids.length) throw new Error("Choose different, valid cost sheets.");
  if (splitMode !== "equal" && splitMode !== "custom") throw new Error("Choose equal or custom allocation.");
  const particulars = splitMode === "custom" ? allocations.map((row, i) => {
    if (typeof row?.particular !== "string" || !row.particular.trim()) throw new Error(`Enter particulars for site ${i + 1} (${ids[i]}).`);
    return row.particular.trim();
  }) : [];
  const total = splitMode === "custom" ? customSharedExpenseTotal(allocations) : toPaise(totalAmount, "Expense total");
  if (splitMode === "custom" && String(totalAmount ?? "").trim() !== "" && toPaise(totalAmount, "Expense total") !== total) {
    throw new Error("The site amounts must add up exactly to the total.");
  }
  const shares = splitMode === "equal" ? equalShares(total, ids.length) : allocations.map((row) => toPaise(row.amount, "Site share"));
  if (shares.some((n) => n <= 0) || shares.reduce((sum, n) => sum + BigInt(n), 0n) !== BigInt(total)) {
    throw new Error("Every site share must be positive, and the shares must add up exactly to the total.");
  }
  // GST-inclusive expense: back-calculate GST once, then apportion using
  // cumulative integer rounding. Every row balances; all rows sum exactly.
  const roundRatio = (num, den) => (num + den / 2n) / den;
  const gst = roundRatio(BigInt(total) * BigInt(pct), 10000n + BigInt(pct));
  let cumulative = 0n, priorTax = 0n;
  return ids.map((costSheetId, i) => {
    const share = shares[i];
    cumulative += BigInt(share);
    const cumulativeTax = roundRatio(gst * cumulative, BigInt(total));
    const tax = Number(cumulativeTax - priorTax);
    priorTax = cumulativeTax;
    return { costSheetId, ...(splitMode === "custom" ? { particular: particulars[i] } : {}), amount: (share - tax) / 100, gstAmount: tax / 100, gstPct: pct / 100, totalAmount: share / 100 };
  });
}
