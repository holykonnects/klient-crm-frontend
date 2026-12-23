import React from "react";
import { IconButton, useMediaQuery } from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";

export function useHandheldRecordModal() {
  return useMediaQuery("(max-width: 900px)");
}

export function HandheldRecordClose({ onClose, disabled = false }) {
  return (
    <IconButton
      className="crm-record-modal-close"
      aria-label="Close dialog"
      onClick={onClose}
      disabled={disabled}
      type="button"
      sx={{ display: "none", "@media (max-width: 900px)": { display: "inline-flex" } }}
    >
      <CloseIcon />
    </IconButton>
  );
}

export const recordMenuProps = {
  PaperProps: { className: "crm-record-modal-menu" },
};
