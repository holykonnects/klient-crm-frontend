import React from 'react';
import { Autocomplete, TextField } from '@mui/material';

export default function QuotationChargeField({ label, value, onChange, sx, disabled = false }) {
  return <Autocomplete disabled={disabled} freeSolo options={['Excluded', 'Extra', 'Included']} value={String(value ?? '')}
    inputValue={String(value ?? '')} onInputChange={(event, text) => onChange(text)}
    renderInput={params => <TextField {...params} fullWidth size="small" label={label?.split(" for item")[0]} placeholder="Included / Excluded / Value"
      inputProps={{ ...params.inputProps, 'aria-label': label }} sx={sx} />} />;
}
