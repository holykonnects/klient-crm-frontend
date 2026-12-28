import { useLocation } from 'react-router-dom';
// src/components/AccountsTable.js
import { HandheldRecordClose, useHandheldRecordModal, recordMenuProps } from "./HandheldRecordModal";
import { ownershipColumns, useOwnershipHistory } from "./OwnershipActions";
import React, { useDeferredValue, useEffect, useState, useMemo, useCallback } from "react";
import {
  Box,
  Typography,
  Table,
  TableHead,
  TableRow,
  TableCell,
  TableBody,
  TextField,
  Select,
  MenuItem,
  InputLabel,
  FormControl,
  IconButton,
  Dialog,
  DialogTitle,
  DialogContent,
  Grid,
  Checkbox,
  Button,
  Popover,
  Accordion,
  AccordionSummary,
  AccordionDetails,
} from "@mui/material";

import EditIcon from "@mui/icons-material/Edit";
import ViewColumnIcon from "@mui/icons-material/ViewColumn";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import EventIcon from "@mui/icons-material/Event";

import { createTheme, ThemeProvider } from "@mui/material/styles";
import { useAuth } from "./AuthContext"; // adjust path if needed
import "@fontsource/montserrat";
import LoadingOverlay from "./LoadingOverlay"; // Adjust path if needed
import CalendarView from "./CalendarView"; // adjust path if needed
import MobileActionMenu from "./MobileActionMenu";
import { CRM_TABLE_SX, crmRowUpdatedAt, latestCrmRows } from "../utils/crmTableUtils";

const theme = createTheme({
  typography: {
    fontFamily: "Montserrat, sans-serif",
    fontSize: 10.5,
  },
});

const selectorStyle = {
  fontFamily: "Montserrat, sans-serif",
  fontSize: 8,
};

const isMobileColumn = (key = "") => {
  const normalizedKey = String(key || "").toLowerCase();
  return normalizedKey.includes("mobile") || normalizedKey.includes("phone");
};

/**
 * ✅ Memoized table grid so it doesn't re-render while typing in modal
 */
const AccountsGrid = React.memo(function AccountsGrid({
  rows,
  visibleColumns,
  sortConfig,
  onSort,
  onOpenDeal,
  ownershipActions,
  onOpenMeeting,
}) {
  return (
    <Table size="small" sx={CRM_TABLE_SX}>
      <TableHead>
        <TableRow style={{ backgroundColor: "#6495ED" }}>
          {visibleColumns.map((header) => (
            <TableCell
              key={header}
              onClick={() => onSort(header)}
              style={{ color: "white", cursor: "pointer", fontWeight: "bold" }}
            >
              {header}{" "}
              {sortConfig.key === header
                ? sortConfig.direction === "asc"
                  ? "↑"
                  : "↓"
                : ""}
            </TableCell>
          ))}
          <TableCell style={{ color: "white", fontWeight: "bold" }}>
            Actions
          </TableCell>
        </TableRow>
      </TableHead>

      <TableBody>
        {rows.map((acc, index) => (
          <TableRow key={index}>
            {visibleColumns.map((col, i) => (
              <TableCell key={i}>
                {isMobileColumn(col) ? (
                  <MobileActionMenu mobile={acc[col]} />
                ) : (
                  acc[col]
                )}
              </TableCell>
            ))}

            <TableCell>
              {ownershipActions(acc)}
              <IconButton onClick={() => onOpenDeal(acc)}>
                <EditIcon />
              </IconButton>
              <IconButton onClick={() => onOpenMeeting(acc, "Account")}>
                <EventIcon />
              </IconButton>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
});

/**
 * ✅ Deal modal with LOCAL state → typing won't re-render the table
 */
const DealModal = React.memo(function DealModal({
  open,
  row,
  validationData,
  onClose,
  onSubmit,
  submittingDeal,
}) {
  const handheld = useHandheldRecordModal();
  const [form, setForm] = React.useState({});

  // init form whenever a new row opens the modal
  React.useEffect(() => {
    if (!row) return;

    const now = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    const timestamp = `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${String(
      now.getFullYear()
    ).slice(-2)} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(
      now.getSeconds()
    )}`;

    const accountOwner = row["Lead Owner"] || row["Account Owner"] || "";

    setForm({
      ...row,
      "Account Owner": accountOwner,
      "Account ID": row["Account ID"] || row["Lead ID"] || "",
      Timestamp: timestamp,
    });
  }, [row]);

  const handleFieldChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const sections = React.useMemo(
    () => [
      {
        title: "Deal Details",
        fields: [
          "Deal Name",
          "Type",
          "Deal Amount",
          "Next Step",
          "Product Required",
          "Remarks",
          "Stage",
        ],
      },
      {
        title: "Customer Details",
        fields: [
          "Timestamp",
          "Account Owner",
          "First Name",
          "Last Name",
          "Company",
          "Mobile Number",
          "Email ID",
          "Fax",
          "Website",
          "Lead Source",
          "Lead Status",
          "Industry",
          "Number of Employees",
          "Annual Revenue",
          "Social Media",
          "Description",
        ],
      },
      {
        title: "Address Details",
        fields: [
          "Street",
          "City",
          "State",
          "Country",
          "PinCode",
          "Additional Description",
          "Account ID",
        ],
      },
      {
        title: "Customer Banking Details",
        fields: [
          "GST Number",
          "Bank Account Number",
          "IFSC Code",
          "Bank Name",
          "Bank Account Name",
          "Banking Remarks",
        ],
      },
    ],
    []
  );

  return (
    <Dialog
      className="crm-record-modal"
      open={open}
      onClose={submittingDeal ? null : onClose}
      maxWidth="md"
      fullWidth
    >
      <DialogTitle sx={{ fontFamily: "Montserrat, sans-serif", fontWeight: 600 }}>
        Create Deal
        <HandheldRecordClose onClose={onClose} disabled={submittingDeal} />
      </DialogTitle>

      <DialogContent dividers className="crm-record-modal-with-footer">
        <div className="crm-record-modal-fields">
        {sections.map((section) => (
          <Accordion key={section.title} defaultExpanded={!handheld || section.title === "Deal Details"}>
            <AccordionSummary
              expandIcon={<ExpandMoreIcon />}
              sx={{
                backgroundColor: "#f0f4ff",
                fontFamily: "Montserrat, sans-serif",
                fontWeight: "bold",
              }}
            >
              <Typography sx={{ fontFamily: "Montserrat, sans-serif", fontWeight: 600 }}>
                {section.title}
              </Typography>
            </AccordionSummary>

            <AccordionDetails>
              <Grid container spacing={2}>
                {section.fields.map((field) => (
                  <Grid item xs={6} className="crm-record-modal-field" key={field}>
                    {field === "Account ID" ? (
                      <TextField fullWidth label={field} name={field} value={form[field] || ""} InputProps={{ readOnly: true }} size="small" />
                    ) : field === "Account Owner" ? (
                      <TextField
                        fullWidth
                        label={field}
                        name={field}
                        value={form["Account Owner"] || form["Lead Owner"] || ""}
                        InputProps={{ readOnly: true }}
                        size="small"
                      />
                    ) : validationData[field] ? (
                      <FormControl fullWidth size="small">
                        <InputLabel>{field}</InputLabel>
                        <Select
                          label={field}
                          MenuProps={recordMenuProps}
                          name={field}
                          value={form[field] || ""}
                          onChange={handleFieldChange}
                        >
                          {validationData[field].map((opt, idx) => (
                            <MenuItem key={idx} value={opt}>
                              {opt}
                            </MenuItem>
                          ))}
                        </Select>
                      </FormControl>
                    ) : (
                      <TextField
                        fullWidth
                        label={field}
                        name={field}
                        value={form[field] || ""}
                        onChange={handleFieldChange}
                        size="small"
                      />
                    )}
                  </Grid>
                ))}
              </Grid>
            </AccordionDetails>
          </Accordion>
        ))}
        </div>

        <Box className="crm-record-modal-footer" mt={2} display="flex" justifyContent="flex-end" gap={1}>
          <Button variant="outlined" onClick={onClose} disabled={submittingDeal}>
            Cancel
          </Button>

          <Button
            variant="contained"
            sx={{ backgroundColor: "#6495ED" }}
            onClick={() => onSubmit(form)}
            disabled={submittingDeal}
          >
            {submittingDeal ? "Submitting..." : "Submit Deal"}
          </Button>
        </Box>
      </DialogContent>
    </Dialog>
  );
});

function AccountsTable() {
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);

  const [searchTerm, setSearchTerm] = useState("");
  const assistantLocation = useLocation();
  useEffect(() => { if (assistantLocation.state?.assistantRecordQuery) setSearchTerm(String(assistantLocation.state.assistantRecordQuery)); }, [assistantLocation.key, assistantLocation.state]);
  const deferredSearchTerm = useDeferredValue(searchTerm);
  const [filterSource, setFilterSource] = useState("");
  const [filterOwner, setFilterOwner] = useState("");

  const [validationData, setValidationData] = useState({});
  const [sortConfig, setSortConfig] = useState({ key: "Timestamp", direction: "desc" });

  const [anchorEl, setAnchorEl] = useState(null);
  const [visibleColumns, setVisibleColumns] = useState([]);

  const [createDealRow, setCreateDealRow] = useState(null);
  const [submittingDeal, setSubmittingDeal] = useState(false);

  const [selectedEntryRow, setSelectedEntryRow] = useState(null);
  const [showCalendarModal, setShowCalendarModal] = useState(false);
  const [entryType, setEntryType] = useState("");

  const { user } = useAuth();
  const username = user?.username;
  const role = user?.role;

  const [ownershipRefresh, setOwnershipRefresh] = useState(0);
  const dataUrl =
    "/api/accounts";
  const validationUrl =
    "/api/deals?action=validation";
  const submitUrl =
    "/api/deals";

  useEffect(() => {
    fetch(dataUrl)
      .then((res) => res.json())
      .then((data) => {
        let filtered = data;

        if (role === "End User") {
          filtered = data.filter(
            (acc) =>
              acc["Account Owner"] === username ||
              acc["Lead Owner"] === username ||
              acc["Owner"] === username
          );
        }

        const latestAccounts = latestCrmRows(
          filtered,
          account => account["Account ID"] || account["Lead ID"] || account["Mobile Number"],
          ["Account Updated Time"]
        );
        setAccounts(latestAccounts);

        setVisibleColumns(
          JSON.parse(localStorage.getItem(`visibleColumns-v2-${username}-accounts`)) ||
            ['Account ID', 'Company', 'First Name', 'Mobile Number', 'Account Owner', 'Lead Source'].filter((key) => Object.keys(latestAccounts[0] || {}).includes(key))
        );

        setLoading(false);
      })
      .catch(() => setLoading(false));

    fetch(validationUrl)
      .then((res) => res.json())
      .then(setValidationData)
      .catch(() => {});
  }, [username, role, ownershipRefresh]);

  const ownership = useOwnershipHistory("accounts", () => setOwnershipRefresh((n) => n + 1));

  const handleSort = useCallback(
    (key) => {
      const direction =
        sortConfig.key === key && sortConfig.direction === "asc" ? "desc" : "asc";
      setSortConfig({ key, direction });
    },
    [sortConfig]
  );

  const handleColumnToggle = (col) => {
    setVisibleColumns((prev) => {
      const updated = prev.includes(col)
        ? prev.filter((c) => c !== col)
        : [...prev, col];
      localStorage.setItem(
        `visibleColumns-v2-${username}-accounts`,
        JSON.stringify(updated)
      );
      return updated;
    });
  };

  const handleSelectAll = () => {
    const all = ownershipColumns(accounts[0] || {});
    setVisibleColumns(all);
    localStorage.setItem(`visibleColumns-v2-${username}-accounts`, JSON.stringify(all));
  };

  const handleDeselectAll = () => {
    setVisibleColumns([]);
    localStorage.setItem(`visibleColumns-v2-${username}-accounts`, JSON.stringify([]));
  };

  const filteredAccounts = useMemo(() => {
    return [...accounts]
      .sort((a, b) => {
        if (sortConfig.key === "Timestamp") {
          const difference = crmRowUpdatedAt(a, ["Account Updated Time"]) - crmRowUpdatedAt(b, ["Account Updated Time"]);
          return sortConfig.direction === "asc" ? difference : -difference;
        }
        if (!sortConfig.key) return 0;
        const aVal = a[sortConfig.key] || "";
        const bVal = b[sortConfig.key] || "";
        return sortConfig.direction === "asc"
          ? String(aVal).localeCompare(String(bVal))
          : String(bVal).localeCompare(String(aVal));
      })
      .filter((acc) => {
        try {
          return (
            ["First Name", "Last Name", "Company", "Mobile Number"].some((field) =>
              String(acc[field] || "").toLowerCase().includes(deferredSearchTerm.toLowerCase())
            ) &&
            (!filterSource || acc["Lead Source"] === filterSource) &&
            (!filterOwner || acc["Lead Owner"] === filterOwner)
          );
        } catch {
          return false;
        }
      });
  }, [accounts, sortConfig, deferredSearchTerm, filterSource, filterOwner]);

  const openDealModal = useCallback((acc) => {
    setCreateDealRow(acc);
  }, []);

  const handleSubmitDeal = useCallback(
    async (form) => {
      if (submittingDeal) return;
      if (!String(form["Account ID"] || form["Lead ID"] || "").trim()) {
        alert("This account has no saved Account ID or Lead ID. Ask an administrator to restore its identity before creating the deal.");
        return;
      }
      setSubmittingDeal(true);

      const payload = {
        ...form,
        "Account Owner": form["Account Owner"] || form["Lead Owner"] || "",
        "Lead Owner": form["Lead Owner"] || form["Account Owner"] || "",
        Timestamp: form["Timestamp"],
        updatedByName: user?.username || user?.email || "",
        updatedByEmail: user?.email || user?.username || "",
      };

      try {
        const res = await fetch(submitUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "createDeal", data: payload }),
        });
        const result = await res.json().catch(() => null);
        if (!res.ok || !result?.ok || !result?.dealId) {
          alert(result?.error
            ? `Deal submission: ${result.error}${res.status >= 500 ? " Refresh Deals and check whether it was saved before retrying." : ""}`
            : "Deal submission not confirmed. Refresh Deals and check whether it was saved before retrying.");
          return;
        }
        alert(result.notificationWarning || "✅ Deal submitted successfully");
        setCreateDealRow(null);
      } catch {
        alert("Deal submission not confirmed. Refresh Deals and check whether it was saved before retrying.");
      } finally {
        setSubmittingDeal(false);
      }
    },
    [submittingDeal, submitUrl, user?.username, user?.email]
  );

  const handleOpenMeetingFromRow = useCallback((row, type) => {
    setSelectedEntryRow(row);
    setEntryType(type);
    setShowCalendarModal(true);
  }, []);

  return (
    <ThemeProvider theme={theme}>
      {ownership.dialog}
      {loading && <LoadingOverlay />}

      <Box padding={4}>
        <Box className="crm-page-header" display="flex" alignItems="center" justifyContent="space-between" mb={2}>
          <img className="crm-primary-logo" src="/assets/rido-sports-logo.png" alt="Rido Sports" />
          <Typography variant="h5" fontWeight="bold">
            Accounts Records
          </Typography>
        </Box>

        <Box className="crm-filter-bar" display="flex" gap={2} mb={2} flexWrap="wrap" alignItems="center">
          <Box className="crm-search-tools">
            <TextField
              label="Search all account fields"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              size="small"
              sx={{ minWidth: 200 }}
            />
            <IconButton onClick={(e) => setAnchorEl(e.currentTarget)} aria-label="Choose columns">
              <ViewColumnIcon />
            </IconButton>
          </Box>

          <FormControl size="small" sx={{ minWidth: 160 }}>
            <InputLabel>Lead Source</InputLabel>
            <Select
              value={filterSource}
              label="Lead Source"
              onChange={(e) => setFilterSource(e.target.value)}
            >
              <MenuItem value="">All</MenuItem>
              {(validationData["Lead Source"] || []).map((opt) => (
                <MenuItem key={opt} value={opt}>
                  {opt}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <FormControl size="small" sx={{ minWidth: 160 }}>
            <InputLabel>Account Owner</InputLabel>
            <Select
              value={filterOwner}
              label="Account Owner"
              onChange={(e) => setFilterOwner(e.target.value)}
            >
              <MenuItem value="">All</MenuItem>
              {(validationData["Account Owner"] || []).map((opt) => (
                <MenuItem key={opt} value={opt}>
                  {opt}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <Popover
            open={Boolean(anchorEl)}
            anchorEl={anchorEl}
            onClose={() => setAnchorEl(null)}
          >
            <Box p={2} sx={selectorStyle}>
              <Button size="small" onClick={handleSelectAll}>
                Select All
              </Button>
              <Button size="small" onClick={handleDeselectAll}>
                Deselect All
              </Button>

              {ownershipColumns(accounts[0] || {}).map((col) => (
                <Box key={col}>
                  <Checkbox
                    size="small"
                    checked={visibleColumns.includes(col)}
                    onChange={() => handleColumnToggle(col)}
                  />{" "}
                  {col}
                </Box>
              ))}
            </Box>
          </Popover>
        </Box>

        <Box className="crm-table-shell">
        <AccountsGrid
          rows={filteredAccounts}
          visibleColumns={visibleColumns}
          sortConfig={sortConfig}
          onSort={handleSort}
          onOpenDeal={openDealModal}
          ownershipActions={ownership.actions}
          onOpenMeeting={handleOpenMeetingFromRow}
        />
        </Box>

        <DealModal
          open={!!createDealRow}
          row={createDealRow}
          validationData={validationData}
          onClose={() => setCreateDealRow(null)}
          onSubmit={handleSubmitDeal}
          submittingDeal={submittingDeal}
        />

        {showCalendarModal && (
          <CalendarView
            open={showCalendarModal}
            onClose={() => setShowCalendarModal(false)}
            entryType={entryType}
            selectedEntryRow={selectedEntryRow}
            mode="existing"
          />
        )}
      </Box>
    </ThemeProvider>
  );
}

export default AccountsTable;
