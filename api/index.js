import accounts from "./_handlers/accounts.js";
import costing from "./_handlers/costing.js";
import crmAssistant from "./_handlers/crm-assistant.js";
import deals from "./_handlers/deals.js";
import email from "./_handlers/email.js";
import gas from "./_handlers/gas.js";
import inventory from "./_handlers/inventory.js";
import leads from "./_handlers/leads.js";
import login from "./_handlers/login.js";
import nomenclature from "./_handlers/nomenclature.js";
import orderAttachments from "./_handlers/order-attachments.js";
import orderInvoices from "./_handlers/order-invoices.js";
import orders from "./_handlers/orders.js";
import ownership from "./_handlers/ownership.js";
import projects from "./_handlers/projects.js";
import quotationImage from "./_handlers/quotation-image.js";
import quotations from "./_handlers/quotations.js";
import salesTracker from "./_handlers/sales-tracker.js";
import tenders from "./_handlers/tenders.js";

export const config = {
  maxDuration: 60,
};

const handlers = {
  accounts,
  costing,
  "crm-assistant": crmAssistant,
  deals,
  email,
  gas,
  inventory,
  leads,
  login,
  nomenclature,
  "order-attachments": orderAttachments,
  "order-invoices": orderInvoices,
  orders,
  ownership,
  projects,
  "quotation-image": quotationImage,
  quotations,
  "sales-tracker": salesTracker,
  tenders,
};

export default async function handler(req, res) {
  const routeValue = Array.isArray(req.query.route) ? req.query.route[0] : req.query.route;
  const route = String(routeValue || "").replace(/^\/+|\/+$/g, "");
  const routeHandler = handlers[route];

  if (!routeHandler) {
    return res.status(404).json({ ok: false, error: `Unknown API route: ${route || "(empty)"}` });
  }

  return routeHandler(req, res);
}
