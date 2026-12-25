import React from 'react';
import { Autocomplete, Box, TextField } from '@mui/material';
import { isQuotationChargeAmount } from '../utils/quotationCommercials';

export default function QuotationChargeField({ label, value, onChange, sx, disabled = false, allItems = false }) {
  const text = String(value ?? '');
  const explicitExtra = /^Extra:\s*\d*(?:\.\d{0,2})?$/i.test(text);
  const numeric = isQuotationChargeAmount(text);
  const extra = explicitExtra || numeric || /^Extra$/i.test(text.trim());
  const treatment = extra ? 'Extra' : text;
  const amount = explicitExtra ? text.replace(/^Extra:\s*/i, '') : numeric ? text.replace(/^(?:₹|INR|Rs\.?)\s*/i, '').replace(/,/g, '') : '';
  return <Box sx={{ display: 'grid', gap: 0.75, minWidth: 0 }}>
    <Autocomplete disabled={disabled} freeSolo options={['Excluded', 'Extra', 'Included']} value={treatment}
      inputValue={treatment} onInputChange={(_, input, reason) => { if (reason === 'input' || reason === 'clear') onChange(input); }}
      onChange={(_, selected) => onChange(String(selected ?? ''))}
      renderInput={params => <TextField {...params} fullWidth size="small" label={label?.split(" for item")[0]} placeholder="Choose or type terms"
        inputProps={{ ...params.inputProps, 'aria-label': label }} sx={sx} />} />
    {extra && <TextField fullWidth size="small" disabled={disabled} label={allItems ? 'Total charge (₹)' : 'Extra amount (₹)'}
      value={amount} inputProps={{ inputMode: 'decimal', 'aria-label': label + ' amount (₹)' }}
      onChange={event => {
        const input = event.target.value.replace(/,/g, '');
        if (/^\d*(?:\.\d{0,2})?$/.test(input)) onChange(input ? 'Extra: ' + input : 'Extra');
      }}
      helperText={allItems ? 'Added once to quotation total' : undefined} sx={sx} />}
  </Box>;
}
