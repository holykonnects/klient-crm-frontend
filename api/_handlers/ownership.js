import { SHEETS } from "../_lib/crmConfig.js";
import { getValues, resolveSheetTitle, rowsToObjects } from "../_lib/googleSheets.js";
import {
  loadOwnershipData, normalize, ownerPortfolio, ownershipChain, ownershipError, portfolioOwners, readOwnershipLedger, saveOwnershipTransfer, selectedOwnershipTransfer, transferFingerprint,
} from "../_lib/ownership.js";
import { ownershipReceipt, sendOwnershipReceipt } from "../_lib/ownershipReceipt.js";
import { readCrmLoginProfile } from "../_lib/loginCredentials.js";
import { createSignedToken, requireSession, verifySignedToken } from "../_lib/sessionAuth.js";

const transferAccess = "ownership transfer";
const tokenType = "crm-ownership-bulk-preview";

async function crmUsers() {
  const { spreadsheetId, sheetNames } = SHEETS.auth;
  const tab = await resolveSheetTitle(spreadsheetId, sheetNames);
  const rows = rowsToObjects(await getValues(spreadsheetId, tab));
  const users = rows.map((row) => {
    const { email, username, pageAccess } = readCrmLoginProfile(row);
    return {
      email: normalize(email), username, pageAccess,
      disabled: ["inactive", "disabled", "archived", "removed"].includes(normalize(row.Status || row["Account Status"])) ||
        ["no", "false", "0"].includes(normalize(row.Active)),
    };
  });
  return users.filter((user) => user.email && user.username &&
    users.filter((entry) => entry.email === user.email || normalize(entry.username) === normalize(user.username)).length === 1
  );
}

function previewToken(value) {
  try {
    const token = verifySignedToken(value);
    if (token.type !== tokenType) throw new Error("Wrong token type");
    return token;
  } catch {
    throw ownershipError("This preview has expired or is invalid. Review the transfer again.");
  }
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  try {
    const session = requireSession(req);
    const capabilities = req.method === "GET" && req.query.action === "capabilities";
    const history = req.method === "GET" && req.query.action === "history";
    if (!capabilities && !history && req.method !== "POST") return res.status(405).json({ error: "Method Not Allowed" });

    const directory = history ? [] : await crmUsers();
    const profile = directory.find((user) => user.email === normalize(session.email));
    const canTransfer = Boolean(profile && !profile.disabled &&
      profile.pageAccess.some((access) => normalize(access) === transferAccess));
    if (capabilities) return res.status(200).json({ canTransfer });
    if (!history && !canTransfer) throw ownershipError("You do not have permission to transfer ownership.", 403);

    const body = history ? req.query : (typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {});
    if (!history && !["options", "preview", "confirm"].includes(body.action)) throw ownershipError("Unknown ownership action.", 400);
    const token = body.action === "confirm" ? previewToken(body.token) : null;
    if (token && token.actor !== normalize(session.email)) throw ownershipError("This preview belongs to another CRM user.", 403);
    const includeHandoffContacts = !history && body.action !== "options";
    const [data, ledger] = await Promise.all([loadOwnershipData({ includeHandoffContacts }), readOwnershipLedger()]);

    if (history) {
      const { type, recordKey } = body;
      const chain = ownershipChain(data, ledger.events, type, recordKey);
      const identities = [session.sub, session.email].map(normalize).filter(Boolean);
      const canRead = ["admin", "administrator"].includes(normalize(session.role)) ||
        (normalize(chain.selected.owner) && identities.includes(normalize(chain.selected.owner)));
      if (!canRead) throw ownershipError("You do not have permission to view this ownership history.", 403);
      const entries = chain.history.flatMap((event) => event.records
        .filter((record) => record.type === type && record.keys.some((key) => chain.selected.keys.includes(key)))
        .map((record) => ({ id: event.id, from: record.owner, to: event.to.username, actor: event.actor.username, at: event.at })));
      return res.status(200).json({ owner: chain.selected.owner, entries: entries.reverse() });
    }

    const users = directory.filter((user) => !user.disabled).map(({ email, username }) => ({ email, username }));
    const actor = { email: profile.email, username: profile.username };
    if (body.action === "options") {
      const sources = portfolioOwners(data, ledger.events).map((owner) => {
        const matched = directory.find((user) => [user.email, normalize(user.username)].includes(normalize(owner)));
        return matched?.username || owner;
      });
      return res.status(200).json({ sources: [...new Set(sources)].sort((a, b) => a.localeCompare(b)), users });
    }

    const recipient = users.find((user) => user.email === normalize(token?.recipient || body.recipient));
    if (!recipient) throw ownershipError("Choose a uniquely identified active CRM user.", 400);
    const scope = token ? (token.scope || "portfolio") : (body.scope || "portfolio");
    if (!["portfolio", "record", "chain"].includes(scope)) throw ownershipError("Unknown transfer scope.", 400);
    const selectedType = token ? token.recordType : body.recordType;
    const recordKey = token ? token.recordKey : body.recordKey;
    const source = normalize(token?.source || body.source);
    const sourceUser = directory.find((user) => [user.email, normalize(user.username)].includes(source));
    const sourceOwners = sourceUser ? [sourceUser.email, sourceUser.username] : [source];
    const isRecipient = (owner) => [recipient.email, normalize(recipient.username)].includes(normalize(owner));
    let chains, blockers;
    if (scope === "portfolio") {
      if (sourceOwners.some(isRecipient)) throw ownershipError("Choose a different new owner.", 400);
      ({ chains, blockers } = ownerPortfolio(data, ledger.events, sourceOwners));
    } else {
      const chain = selectedOwnershipTransfer(data, ledger.events, selectedType, recordKey, scope);
      if (chain.changes.every((record) => isRecipient(record.owner))) throw ownershipError("The selected records already belong to this owner.", token ? 409 : 400);
      chains = [chain];
      blockers = [];
    }
    if (!chains.length && !blockers.length) throw ownershipError("This owner has no remaining linked records to transfer.");
    const fingerprint = transferFingerprint(chains);
    if (token) {
      if (blockers.length || fingerprint !== token.fingerprint) {
        throw ownershipError("The linked records or owners changed. Review a fresh preview.");
      }
      const events = await saveOwnershipTransfer(ledger, chains, recipient, actor);
      const attachment = ownershipReceipt(events);
      const delivery = await sendOwnershipReceipt(events, attachment);
      return res.status(200).json({
        ok: true, customers: events.length, count: events.reduce((sum, event) => sum + event.records.length, 0),
        attachment, delivery,
      });
    }
    const confirmation = blockers.length ? null : createSignedToken({
      type: tokenType, actor: actor.email, recipient: recipient.email, source, fingerprint, scope, recordType: selectedType, recordKey,
      exp: Math.floor(Date.now() / 1000) + 600,
    });
    return res.status(200).json({
      token: confirmation, source: scope === "portfolio" ? (sourceUser?.username || body.source) : undefined, scope, recipient: recipient.username, blockers,
      customers: chains.map(({ customer, label, changes }) => ({
        customer, label,
        records: changes.map(({ type, label: name, reference, owner }) => ({ type, label: name, reference, owner })),
      })),
    });
  } catch (error) {
    return res.status(error.status || 500).json({ error: error.status ? error.message : "Ownership information is temporarily unavailable." });
  }
}
