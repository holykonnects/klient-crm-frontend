import React, { useCallback, useEffect, useState } from "react";
import {
  Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton,
  List, ListItem, ListItemText, Typography, MenuItem, TextField, Stack,
} from "@mui/material";
import SwapHorizIcon from "@mui/icons-material/SwapHoriz";
import ManageHistoryIcon from "@mui/icons-material/ManageHistory";

export const ownershipColumns = (row = {}) => Object.keys(row || {}).filter((field) => field !== "_ownershipRecord");

export async function ownershipRequest(path, body, signal) {
  const response = await fetch(`/api/ownership${path}`, body ? {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal,
  } : { signal });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(response.status === 401 ? "Sign in again to use ownership tools." : data.error || "Ownership information is unavailable.");
  return data;
}

function OwnershipHistoryDialog({ type, recordKey, onClose }) {
  const [history, setHistory] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ action: "history", type, recordKey });
    ownershipRequest(`?${query}`, null, controller.signal)
      .then(setHistory)
      .catch((err) => {
        if (err.name !== "AbortError") setError(err.message);
      });
    return () => controller.abort();
  }, [type, recordKey]);

  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Ownership history</DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error">{error}</Alert>}
        {!error && !history && <Typography role="status">Loading…</Typography>}
        {history && (
          <>
            <Typography><strong>Current owner</strong> {history.owner || "Unassigned"}</Typography>
            {history.entries.length ? (
              <List>
                {history.entries.map((entry) => (
                  <ListItem key={entry.id} disableGutters>
                    <ListItemText
                      primary={`${entry.from || "Unassigned"} → ${entry.to}`}
                      secondary={`${entry.actor} · ${new Date(entry.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST`}
                    />
                  </ListItem>
                ))}
              </List>
            ) : <Typography sx={{ mt: 2 }}>No ownership transfers have been recorded for this record.</Typography>}
          </>
        )}
      </DialogContent>
      <DialogActions><Button onClick={onClose}>Close</Button></DialogActions>
    </Dialog>
  );
}

const typeLabels = { leads: "Lead", accounts: "Account", deals: "Deal", orders: "Order" };

function RecordTransferDialog({ type, row, onClose, onTransferred }) {
  const [users, setUsers] = useState([]);
  const [scope, setScope] = useState("record");
  const [recipient, setRecipient] = useState("");
  const [preview, setPreview] = useState(null);
  const [receipt, setReceipt] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    ownershipRequest("", { action: "options" }, controller.signal)
      .then((data) => setUsers(data.users))
      .catch((err) => { if (err.name !== "AbortError") setError(err.message); });
    return () => controller.abort();
  }, []);

  async function submit() {
    if (busy || !recipient || receipt || (preview && !preview.token)) return;
    setBusy(true);
    setError("");
    try {
      if (!preview) {
        setPreview(await ownershipRequest("", { action: "preview", scope, recordType: type, recordKey: row._ownershipRecord, recipient }));
      } else {
        const result = await ownershipRequest("", { action: "confirm", token: preview.token });
        setReceipt(result);
        setPreview(null);
        onTransferred?.();
      }
    } catch (err) {
      setError(err.message);
      setPreview(null);
    } finally { setBusy(false); }
  }
  const label = row["Deal Name"] || row["Order ID"] || row.Company || [row["First Name"], row["Last Name"]].filter(Boolean).join(" ") || row["Lead ID"] || row["Account ID"];
  return (
    <Dialog open onClose={busy ? undefined : onClose} fullWidth maxWidth="sm">
      <DialogTitle>Transfer {typeLabels[type]} ownership</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          <Typography>{label}</Typography>
          {error && <Alert severity="error">{error}</Alert>}
          {receipt ? (
            <>
              <Alert severity="success">Transferred {receipt.count} {receipt.count === 1 ? "record" : "records"}. {receipt.delivery === "sent" ? "Transfer list emailed to the new owner." : "Ownership saved; email delivery was not confirmed."}</Alert>
              {receipt.attachment && <Button onClick={() => {
                const href = URL.createObjectURL(new Blob([receipt.attachment.csv], { type: "text/csv;charset=utf-8" }));
                const link = document.createElement("a");
                link.href = href; link.download = receipt.attachment.filename;
                document.body.appendChild(link); link.click(); link.remove();
                setTimeout(() => URL.revokeObjectURL(href), 1000);
              }}>Download transfer list</Button>}
            </>
          ) : preview ? (
            <>
              <Typography fontWeight="bold">New owner: {preview.recipient}</Typography>
              <Typography>{preview.scope === "record" ? "Only this record will move." : "All listed linked records will move."}</Typography>
              <List dense>{preview.customers.flatMap((customer) => customer.records.map((record, i) => (
                <ListItem key={i} disableGutters><ListItemText primary={typeLabels[record.type] + " · " + (record.label || record.reference)} secondary={(record.reference || "") + " · " + (record.owner || "Unassigned") + " → " + preview.recipient} /></ListItem>
              )))}</List>
            </>
          ) : (
            <>
              <TextField size="small" select label="Transfer scope" value={scope} disabled={busy} onChange={(e) => setScope(e.target.value)}>
                <MenuItem value="record">This {typeLabels[type].toLowerCase()} only</MenuItem>
                <MenuItem value="chain">Entire linked customer chain</MenuItem>
              </TextField>
              <TextField size="small" select label="New owner" value={recipient} disabled={busy || !users.length} onChange={(e) => setRecipient(e.target.value)}>
                {users.map((user) => <MenuItem key={user.email} value={user.email}>{user.username} · {user.email}</MenuItem>)}
              </TextField>
              <Typography color="text.secondary">{scope === "record" ? "Other leads, accounts, deals and orders retain their current owners." : "All linked leads, accounts, deals and orders will be listed for review."}</Typography>
            </>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>{receipt ? "Close" : "Cancel"}</Button>
        {preview && <Button onClick={() => setPreview(null)} disabled={busy}>Back</Button>}
        {!receipt && <Button variant="contained" disabled={busy || !recipient || Boolean(preview && !preview.token)} onClick={submit}>{busy ? "Working…" : preview ? "Confirm transfer" : "Review transfer"}</Button>}
      </DialogActions>
    </Dialog>
  );
}

export function useOwnershipHistory(type, onTransferred) {
  const [recordKey, setRecordKey] = useState("");
  const [transferRow, setTransferRow] = useState(null);
  const [canTransfer, setCanTransfer] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    ownershipRequest("?action=capabilities", null, controller.signal)
      .then((data) => setCanTransfer(Boolean(data.canTransfer)))
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const actions = useCallback((row) => row._ownershipRecord && (
    <>
      <IconButton size="small" title="Ownership history" aria-label="Ownership history"
        onClick={() => setRecordKey(row._ownershipRecord)}>
        <ManageHistoryIcon fontSize="small" />
      </IconButton>
      {canTransfer && <IconButton size="small" title="Transfer owner" aria-label="Transfer owner" onClick={() => setTransferRow(row)}>
        <SwapHorizIcon fontSize="small" />
      </IconButton>}
    </>
  ), [canTransfer]);

  const dialog = <>
    {recordKey && <OwnershipHistoryDialog type={type} recordKey={recordKey} onClose={() => setRecordKey("")} />}
    {transferRow && <RecordTransferDialog type={type} row={transferRow} onClose={() => setTransferRow(null)} onTransferred={onTransferred} />}
  </>;
  return { actions, dialog };
}
