import React, { useMemo } from 'react';
import { createTheme, ThemeProvider, useTheme } from '@mui/material/styles';
import '@fontsource/montserrat';

// Apply the same font to MUI components, including menus and dialogs rendered in portals.
export default function QuotationTheme({ children }) {
  const parent = useTheme();
  const theme = useMemo(() => createTheme(parent, {
    typography: { fontFamily: 'Montserrat, Arial, sans-serif' },
    components: {
      MuiButton: { styleOverrides: { root: { textTransform: 'none', fontWeight: 700 } } },
      MuiTableCell: { styleOverrides: { root: { fontFamily: 'Montserrat, Arial, sans-serif' } } },
    },
  }), [parent]);
  return <ThemeProvider theme={theme}>{children}</ThemeProvider>;
}
