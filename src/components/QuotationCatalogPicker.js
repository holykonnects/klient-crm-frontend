import React, { useState } from 'react';
import { Autocomplete, Box, TextField, Typography } from '@mui/material';
import { filterQuotationCatalogOptions, quotationCatalogKey } from '../utils/quotationCatalogPicker';

// Shared across all quotation kinds. Selecting a result identifies the complete
// Equipment BD record, including category and subcategory, rather than just a code.
export default function QuotationCatalogPicker({ options, row, onSelect, label = 'Search Equipment BD', disabled, add = false, sx, imageOnly = false }) {
  const [search, setSearch] = useState('');
  const available = imageOnly ? options.filter(option => Boolean(option.item.imageUrl)) : options;
  const id = quotationCatalogKey(row?.category, row?.subCategory, row?.itemCode);
  const found = available.find(option => option.id === id);
  const savedOnly = !add && row?.itemCode && !found;
  const value = add ? null : found || (savedOnly ? { id, code: row.itemCode, label: row.itemCode, category: row.category || '', subCategory: row.subCategory || '', item: {} } : null);
  return <Autocomplete fullWidth size="small" autoHighlight openOnFocus clearOnBlur
    disabled={disabled} options={savedOnly ? [value, ...available] : available} value={value} {...(add ? { inputValue: search, onInputChange: (_, next, reason) => setSearch(reason === 'reset' ? '' : next) } : {})}
    filterOptions={(choices, state) => filterQuotationCatalogOptions(choices, state.inputValue)}
    getOptionLabel={option => option.label + ' — ' + option.category + ' / ' + option.subCategory}
    isOptionEqualToValue={(option, current) => option.id === current.id}
    disableClearable={!add && Boolean(value)}
    onChange={(_, selected) => { if (selected) { onSelect(selected); if (add) setSearch(''); } }}
    renderOption={(props, option) => {
      const { key, ...rest } = props;
      return <Box component="li" key={option.id} {...rest} sx={{ display: 'block !important', py: 1, minHeight: 44 }}>
        <Typography fontWeight={700} sx={{ fontSize: '0.84rem', overflowWrap: 'anywhere' }}>{option.label}</Typography>
        <Typography color="text.secondary" variant="caption" sx={{ overflowWrap: 'anywhere' }}>{option.category} / {option.subCategory}</Typography>
      </Box>;
    }}
    noOptionsText="No matching Equipment BD items"
    renderInput={params => <TextField {...params} label={label} placeholder="Type a name, code or sport" helperText={savedOnly ? "Saved item is not in the current catalogue" : undefined} sx={sx} />} />;
}
