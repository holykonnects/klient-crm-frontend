import React from 'react';
import { MenuItem, TextField } from '@mui/material';
export default function QuotationLinePosition({ index, count, onMove, label = 'Position', sx }) {
  return <TextField select fullWidth size="small" label={label} value={index + 1} disabled={count < 2}
    SelectProps={{ inputProps: { 'aria-label': 'Position for item ' + (index + 1) } }}
    onChange={event => onMove(index, Number(event.target.value) - 1)}
    sx={{ minWidth: 76, ...sx }}>
    {Array.from({ length: count }, (_, i) => <MenuItem key={i + 1} value={i + 1}>{i + 1}</MenuItem>)}
  </TextField>;
}
