import React, { useMemo, useState } from 'react';
import {
  Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Table,
  TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Tooltip,
} from '@mui/material';
import ContentCopy from '@mui/icons-material/ContentCopy';
import EditOutlined from '@mui/icons-material/EditOutlined';
import OpenInNew from '@mui/icons-material/OpenInNew';

function safeOpen(url) {
  if (/^https?:\/\//i.test(String(url || ''))) window.open(url, '_blank', 'noopener,noreferrer');
}

export default function QuotationDraftsDialog({ open, drafts, loading, listError, openError, openingDraftId, onRefresh, onClose, onOpen, onDuplicate }) {
  const [search, setSearch] = useState('');
  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return !term ? drafts : drafts.filter((draft) => [draft.title, draft.quotationNo, draft.clientName, draft.projectName]
      .some((value) => String(value || '').toLowerCase().includes(term)));
  }, [drafts, search]);

  return (
    <Dialog open={open} onClose={openingDraftId ? undefined : onClose} maxWidth="lg" fullWidth>
      <DialogTitle>My Saved Quotes</DialogTitle>
      <DialogContent dividers sx={{ p: 0 }}>
        <TextField fullWidth size="small" label="Search quotation number, client or project" value={search} onChange={(event) => setSearch(event.target.value)} sx={{ m: 2, width: 'calc(100% - 32px)' }} />
        {loading && <Box role="status" sx={{ p: 2, display: 'flex', alignItems: 'center', gap: 1 }}><CircularProgress size={18} /> Loading saved quotations…</Box>}
        {listError && <Alert severity="warning" sx={{ mx: 2, mb: 1 }} action={<Button onClick={onRefresh} disabled={loading || Boolean(openingDraftId)}>Retry</Button>}>{listError}. Existing local or previously loaded records are shown if available.</Alert>}
        {openError && <Alert severity="error" sx={{ mx: 2, mb: 1 }}>{openError} Your current quote has not been changed. Select the quotation again to retry.</Alert>}
        {openingDraftId && <Box role="status" sx={{ p: 2, display: 'flex', alignItems: 'center', gap: 1 }}><CircularProgress size={18} /> Opening saved quotation…</Box>}
        <TableContainer sx={{ maxHeight: 480 }}>
          <Table stickyHeader size="small" sx={{ minWidth: 980, '& th': { fontSize: '0.72rem', fontWeight: 800 }, '& td': { fontSize: '0.76rem' } }}>
            <TableHead><TableRow><TableCell>Updated</TableCell><TableCell>Quotation No.</TableCell><TableCell>Title</TableCell><TableCell>Client</TableCell><TableCell>Project</TableCell><TableCell>Status</TableCell><TableCell>Revision</TableCell><TableCell>Updated By</TableCell><TableCell align="right">Actions</TableCell></TableRow></TableHead>
            <TableBody>{!loading && !listError && !filtered.length && <TableRow><TableCell colSpan={9} align="center" sx={{ py: 3 }}>{search ? 'No quotations match your search.' : 'No saved quotations found.'}</TableCell></TableRow>}{filtered.map((draft) => <TableRow key={draft.quoteId} hover>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>{draft.updatedAt}</TableCell><TableCell>{draft.quotationNo || '-'}</TableCell>
              <TableCell>{draft.title || '-'}</TableCell><TableCell>{draft.clientName || '-'}</TableCell>
              <TableCell>{draft.projectName || '-'}</TableCell><TableCell>{draft.status || 'Draft'}{draft.pdfUrl ? ' · PDF available' : draft.previousPdfUrl ? ' · Previous PDF' : ''}</TableCell>
              <TableCell>{draft.revision ? `v${draft.revision}` : '-'}</TableCell><TableCell>{draft.updatedBy || draft.owner || '-'}</TableCell>
              <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                <Tooltip title="Open for editing"><IconButton aria-label="Open for editing" disabled={loading || Boolean(openingDraftId)} size="small" onClick={() => onOpen(draft)}><EditOutlined fontSize="small" /></IconButton></Tooltip>
                <Tooltip title="Duplicate"><IconButton aria-label="Duplicate" disabled={loading || Boolean(openingDraftId)} size="small" onClick={() => onDuplicate(draft)}><ContentCopy fontSize="small" /></IconButton></Tooltip>
                {(draft.pdfUrl || draft.previousPdfUrl) && <Tooltip title={draft.pdfUrl?"Open PDF":`Open previous PDF (v${draft.previousPdfRevision||'?'})`}><IconButton aria-label={draft.pdfUrl?"Open PDF":"Open previous PDF"} size="small" onClick={() => safeOpen(draft.pdfUrl||draft.previousPdfUrl)}><OpenInNew fontSize="small" /></IconButton></Tooltip>}
                {draft.workingCopyUrl && <Tooltip title="Open editable quote"><IconButton size="small" onClick={() => safeOpen(draft.workingCopyUrl)}><OpenInNew fontSize="small" /></IconButton></Tooltip>}
              </TableCell>
            </TableRow>)}</TableBody>
          </Table>
        </TableContainer>
      </DialogContent>
      <DialogActions><Button onClick={onRefresh} disabled={loading || Boolean(openingDraftId)}>Refresh</Button><Button onClick={onClose} disabled={Boolean(openingDraftId)}>Close</Button></DialogActions>
    </Dialog>
  );
}
