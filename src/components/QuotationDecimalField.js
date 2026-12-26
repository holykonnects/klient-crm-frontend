import React, { useRef, useState } from 'react';
import { TextField } from '@mui/material';

const identity = value => value ?? '';
const decimal = value => String(value ?? '').replace(/[₹,\s]/g, '');
const partial = value => /^\d*(?:\.\d*)?$/.test(value);
const complete = value => value !== '' && value !== '.' && partial(value) && Number.isFinite(Number(value));

// Text + decimal keypad avoids native numeric steppers and Safari clearing
// transient tokens. The local draft may be empty or end in a decimal point;
// only numeric values are sent to the calculator while typing.
export default function QuotationDecimalField({ value, onValueChange, formatValue = identity, inputProps, ...props }) {
  const [draft, setDraft] = useState(null);
  const dirty = useRef(false);
  const shown = draft === null ? String(formatValue(value) ?? '') : draft;
  return <TextField {...props} type="text" value={shown}
    inputProps={{ ...inputProps, inputMode:'decimal', autoComplete:'off', style:{ fontVariantNumeric:'tabular-nums', ...inputProps?.style } }}
    onFocus={() => { dirty.current=false; setDraft(String(formatValue(value) ?? '')); }}
    onChange={event => {
      const next=decimal(event.target.value);
      if (!partial(next)) return;
      dirty.current=true; setDraft(next);
      if (complete(next)) onValueChange?.(next);
    }}
    onBlur={() => {
      if (dirty.current) {
        // Preserve prior value for an incomplete decimal; a deliberately
        // cleared price reverts to catalogue only after leaving the field.
        if (draft === '') onValueChange?.('');
        else if (complete(draft)) onValueChange?.(Number(draft));
      }
      dirty.current=false; setDraft(null);
    }} />;
}
