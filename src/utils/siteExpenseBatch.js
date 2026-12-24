import { toPaise } from "./sharedExpenseAllocation.js";

export const MAX_BATCH_ITEMS = 100;
const clean = value => String(value ?? "").trim();
const decimal = (value, label) => {
  if (!/^\d+(?:\.\d{1,4})?$/.test(clean(value))) throw new Error(`${label} must be a positive number.`);
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`${label} must be positive.`);
  return n;
};

// Canonical calculation used in both the preview and the mutation.
// Manual entry is gross (including GST); quantity × rate is net (excluding GST).
export function calculateSiteExpense(item) {
  const pct = toPaise(item.gstPct === "" || item.gstPct == null ? 0 : item.gstPct, "GST %");
  if (pct > 10000) throw new Error("GST % must be between 0 and 100.");
  let net, tax, gross, qty = "", rate = "";
  const roundRatio = (a,b) => (a+b/2n)/b;
  if (item.amountMode === "quantity") {
    qty = decimal(item.qty, "Quantity");
    const ratePaise = toPaise(item.rate, "Rate");
    if (ratePaise <= 0) throw new Error("Rate must be positive.");
    rate = ratePaise / 100;
    const [whole, fractional = ""] = clean(item.qty).split(".");
    const qtyUnits = BigInt(whole) * 10000n + BigInt(fractional.padEnd(4, "0"));
    const netPaise = roundRatio(qtyUnits * BigInt(ratePaise), 10000n);
    if (netPaise > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("Amount is too large.");
    net = Number(netPaise);
    tax = Number(roundRatio(BigInt(net) * BigInt(pct), 10000n));
    gross = net + tax;
  } else if (item.amountMode === "total") {
    gross = toPaise(item.total, "Expense total");
    tax = Number(roundRatio(BigInt(gross) * BigInt(pct), 10000n + BigInt(pct)));
    net = gross - tax;
  } else throw new Error("Choose an expense amount method.");
  if (!Number.isSafeInteger(gross) || gross <= 0) throw new Error("Enter a positive expense total.");
  return { qty, rate, amount: net / 100, gstPct: pct / 100, gstAmount: tax / 100, totalAmount: gross / 100, grossPaise: gross };
}

export function prepareSiteExpenseBatch({ person, items }) {
  if (!clean(person)) throw new Error("Enter the person / paid to.");
  if (!Array.isArray(items) || !items.length || items.length > MAX_BATCH_ITEMS) throw new Error("Add between 1 and 100 expense items.");
  return items.map((item, i) => {
    try {
      const costSheetId = clean(item.costSheetId);
      if (!costSheetId || !clean(item.head) || !clean(item.particular) || !clean(item.paymentStatus)) throw new Error("Choose the site and head, enter a particular and payment status.");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(clean(item.date)) || Number.isNaN(Date.parse(item.date)) || new Date(item.date).toISOString().slice(0,10)!==item.date) throw new Error("Enter a valid expense date.");
      if (!["Company Paid", "Pending", "Advance"].includes(item.paymentSource)) throw new Error("Choose a payment source.");
      const calc = calculateSiteExpense(item);
      let advanceAmount = "", advanceId = "";
      if (item.paymentSource === "Advance") {
        advanceId = clean(item.advanceId);
        const applied = toPaise(item.advanceAmount, "Advance used");
        if (!advanceId || !applied || applied > calc.grossPaise) throw new Error("Select the site's advance and enter a positive amount used, no more than the expense total.");
        advanceAmount = applied / 100;
      }
      return { costSheetId, row: {
        "Expense Paid To": clean(person), "Head Name": clean(item.head), Subcategory: clean(item.subcategory), "Expense Date": item.date,
        Particular: clean(item.particular), Details: clean(item.details), QTY: calc.qty, Rate: calc.rate, Amount: calc.amount,
        "GST %": calc.gstPct, "GST Amount": calc.gstAmount, "Total Amount": calc.totalAmount,
        "Payment Source": item.paymentSource, "Payment Status": clean(item.paymentStatus), "Advance ID": advanceId,
        "Advance Applied Amount": advanceAmount, "Attachment Link": clean(item.attachment), "Voucher/Invoice No": clean(item.voucher),
      }, grossPaise: calc.grossPaise };
    } catch (e) { throw new Error(`Expense item ${i+1}: ${e.message}`); }
  });
}
