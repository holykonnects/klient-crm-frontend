import React from 'react';
import { Autocomplete, TextField } from '@mui/material';
import { filterSalesEntityOptions, salesEntityOptions } from '../utils/salesEntitySearch';

const inputSx = { fontFamily: 'Montserrat, sans-serif', fontSize: 12 };

export default function SalesEntityAutocomplete({ entityType, label, options = [], value = '', onChange }) {
  return (
    <Autocomplete
      key={entityType}
      fullWidth
      size="small"
      disabled={!entityType}
      options={salesEntityOptions(options, value)}
      value={value || null}
      onChange={(_, selected) => onChange(selected || '')}
      filterOptions={filterSalesEntityOptions}
      openOnFocus
      noOptionsText={`No matching ${entityType?.toLowerCase() || 'CRM'} records`}
      ListboxProps={{ sx: { '& .MuiAutocomplete-option': inputSx } }}
      renderInput={(params) => (
        <TextField
          {...params}
          label={label || (entityType ? `Select ${entityType}` : 'Select Account / Deal / Order')}
          placeholder="Type to search"
          inputProps={{ ...params.inputProps, style: inputSx }}
          InputLabelProps={{ ...params.InputLabelProps, sx: inputSx }}
        />
      )}
    />
  );
}
