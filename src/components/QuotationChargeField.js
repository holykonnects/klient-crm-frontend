import React from 'react';
import { Autocomplete, TextField } from '@mui/material';

export default function QuotationChargeField({ label, value, onChange, sx, disabled = false }) {
  return <Autocomplete disabled={disabled} freeSolo options={['Excluded', 'Extra', 'Included']} value={String(value ?? '')}
    inputValue={String(value ?? '')} onInputChange={(event, text, reason) => { if (reason !== "reset") onChange(text); }} onChange={(_, selected) => onChange(String(selected ?? ''))}
    renderInput={params => <TextField {...params} fullWidth size="small" placeholder="Choose or type amount / terms"
      inputProps={{ ...params.inputProps, 'aria-label': label }} sx={sx} />} />;
}
