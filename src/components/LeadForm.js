import React, { useEffect, useState } from 'react';
import {
  Box, Typography, TextField, Button, Grid, MenuItem,
  createTheme, ThemeProvider, Paper, Select, InputLabel, FormControl,
  Alert, Checkbox, FormControlLabel
} from '@mui/material';
import LoadingOverlay from './LoadingOverlay'; // Adjust path if needed
import { useAuth } from './AuthContext';
import { useLocation } from 'react-router-dom';
import { getLeadSaveMessage } from '../utils/leadTransferStatus';
import { inspectLeadMobile, isLeadMobileField as isMobileField, isQualifiedLead, validateLeadMobile, leadMobileDuplicate, leadRecordKey } from '../utils/leadMobile';
import { latestCrmRows } from '../utils/crmTableUtils';

const theme = createTheme({
  typography: {
    fontFamily: 'Montserrat, sans-serif',
    fontSize: 9
  }
});

function LeadForm() {
  const { user } = useAuth();
  const location = useLocation();
  const assistantLead = location.state?.assistantLeadDraft;
  const [fields, setFields] = useState([]);
  const [dropdownOptions, setDropdownOptions] = useState({});
  const [formValues, setFormValues] = useState({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [existingLeads, setExistingLeads] = useState([]);
  const [contactConfirmed, setContactConfirmed] = useState(false);

  const formSubmitUrl = '/api/leads';
  const dropdownUrl = '/api/leads?action=validation';

  useEffect(() => {
    const fetchFields = async () => {
      try {
        const response = await fetch(formSubmitUrl);
        const data = await response.json();
        if (!response.ok) throw new Error(data?.error || `Leads failed with status ${response.status}`);
        if (!Array.isArray(data)) throw new Error(data?.error || 'Leads did not return a row array');
        const fieldNames = Object.keys(data[0] || {}).filter(field => !['Lead ID', '_ownershipRecord'].includes(field));
        setExistingLeads(latestCrmRows(data, leadRecordKey, ['Lead Updated Time']));
        setLoadError('');
        setFields(fieldNames);
        initializeForm(fieldNames);
      } catch (error) {
        console.error('Error fetching fields:', error);
        setLoadError(error.message || 'Error fetching fields');
        setLoading(false);
      }
    };

    const fetchDropdowns = async () => {
      try {
        const response = await fetch(dropdownUrl);
        const data = await response.json();
        if (!response.ok) throw new Error(data?.error || `Validation failed with status ${response.status}`);
        const dropdowns = {};
        for (let field in data) {
          if (data[field].length > 0) {
            dropdowns[field] = data[field];
          }
        }
        setDropdownOptions(dropdowns);
      } catch (error) {
        console.error('Error fetching dropdown options:', error);
      }
    };

    const initializeForm = (fieldNames) => {
      const initialForm = {};
      fieldNames.forEach(field => {
        initialForm[field] = '';
      });
      if (assistantLead) {
        const allowed = ['Company','First Name','Last Name','Mobile Number','Email ID','City','Requirement','Description','Lead Status'];
        allowed.forEach(key => { if (fieldNames.includes(key) && typeof assistantLead[key] === 'string') initialForm[key] = assistantLead[key]; });
        if (fieldNames.includes('Lead Owner')) initialForm['Lead Owner'] = user?.username || '';
      }
      setFormValues(initialForm);
      setLoading(false);
    };

    fetchFields();
    fetchDropdowns();
  }, [location.key, assistantLead, user?.username]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    if (isMobileField(name) || name === 'Lead Status') setContactConfirmed(false);
    setFormValues(prev => ({
      ...prev,
      [name]: value
    }));
  };

 const handleSubmit = async (e) => {
  e.preventDefault();
  if (submitting) return; // prevent double submits
  setSubmitting(true);

  const isBlank = (v) => v == null || String(v).trim() === '';

  // Trim everything first
  const trimmedValues = Object.fromEntries(
    Object.entries(formValues).map(([k, v]) => [k, isBlank(v) ? '' : String(v).trim()])
  );

  // 1) Block completely empty submissions (ignores "Timestamp" if present)
  const keysExclTimestamp = Object.keys(trimmedValues).filter(
    (k) => k.toLowerCase() !== 'timestamp'
  );
  const isCompletelyBlank = keysExclTimestamp.every((k) => isBlank(trimmedValues[k]));
  if (isCompletelyBlank) {
    alert('⚠️ Cannot submit a blank form. Please fill in the required fields.');
    setSubmitting(false);
    return;
  }

  // 2) Require Lead Owner (match header from sheet if it varies)
  const leadOwnerKey =
    fields.find((h) => String(h).trim().toLowerCase() === 'lead owner') || 'Lead Owner';
  const leadOwnerVal = trimmedValues[leadOwnerKey];
  if (isBlank(leadOwnerVal)) {
    alert('⚠️ Lead Owner is required.');
    setSubmitting(false);
    return;
  }

  const validation = validateLeadMobile(trimmedValues, null, contactConfirmed);
  if (validation.error) {
    alert(validation.error);
    setSubmitting(false);
    return;
  }
  if (fields.some(isMobileField)) trimmedValues['Mobile Number'] = validation.mobile.number;

  // 3) Build payload after validation
  const now = new Date();
  const timestamp = now.toLocaleString('en-GB', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
  });

  const payload = {
    ...trimmedValues,
    leadMutation: 'create',
    mobileContactConfirmed: contactConfirmed,
    Timestamp: timestamp,
    updatedByName: user?.username || user?.email || '',
    updatedByEmail: user?.email || user?.username || ''
  };

  try {
    const res = await fetch(formSubmitUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result?.error || 'Lead submission failed.');

    const saveStatus = getLeadSaveMessage(result, payload['Lead Status'], 'submitted');
    alert(`${saveStatus.confirmed ? '✅' : '⚠️'} ${saveStatus.message}${result.mobileWarning ? '\n' + result.mobileWarning : ''}`);
    setExistingLeads(prev => [{ ...payload, 'Lead ID': result.leadId, 'Mobile Number': result.mobileNumber }, ...prev]);
    setContactConfirmed(false);
    // Reset the form
    const reset = {};
    Object.keys(formValues).forEach((k) => (reset[k] = ''));
    setFormValues(reset);
  } catch (error) {
    console.error('❌ Error submitting lead:', error);
    alert(error.message || 'Submission failed. Please try again.');
  } finally {
    setSubmitting(false);
  }
};


  const qualifying = isQualifiedLead(formValues['Lead Status']);
  const mobile = inspectLeadMobile(formValues['Mobile Number']);
  const duplicateMobile = leadMobileDuplicate(existingLeads, formValues['Mobile Number']);

  if (loading) {
    return <LoadingOverlay />;
  }

  return (
    <ThemeProvider theme={theme}>
      <Paper
        elevation={3}
        sx={{
          width: '100%',
          maxWidth: 900,
          margin: { xs: 0, sm: '1rem auto', md: '2rem auto' },
          padding: { xs: 2, sm: 3, md: 4 },
          borderRadius: { xs: 2, md: 3 }
        }}
      >
        {/* Klient Konnect Logo */}
        <Box display="flex" justifyContent="center" mb={{ xs: 2, md: 3 }}>
          <img className="crm-primary-logo" src="/assets/rido-sports-logo.png" alt="Rido Sports" />
        </Box>

        <Typography
          variant="h5"
          fontWeight="bold"
          color="#6495ED"
          mb={{ xs: 2, md: 3 }}
          textAlign="center"
          sx={{ fontSize: { xs: 24, sm: 28 }, lineHeight: 1.2 }}
        >
          Add New Lead
        </Typography>

        {assistantLead && <Alert severity="info" sx={{ mb: 2 }}>Rido Assistant draft. Check the details and submit when ready. It has not been saved.</Alert>}
        {loadError && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {loadError}
          </Alert>
        )}

        <Box component="form" onSubmit={handleSubmit}>
          <Grid container spacing={2}>
            {fields.map((field, index) => (
              <Grid item xs={12} sm={6} key={index}>
                {dropdownOptions[field] && !isMobileField(field) ? (
                  <FormControl fullWidth size="small">
                    <InputLabel>{field}</InputLabel>
                    <Select
                      label={field}
                      name={field}
                      value={formValues[field]}
                      onChange={handleChange}
                    >
                      {dropdownOptions[field].map((option, idx) => (
                        <MenuItem key={idx} value={option}>{option}</MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                ) : (
                  <TextField
                    fullWidth
                    label={field}
                    name={field}
                    value={formValues[field]}
                    onChange={handleChange}
                    size="small"
                    type={isMobileField(field) ? 'tel' : 'text'}
                    required={isMobileField(field) && qualifying}
                    error={isMobileField(field) && mobile.kind === 'invalid'}
                    helperText={isMobileField(field) ? (mobile.kind === 'invalid' ? mobile.message : duplicateMobile ? 'Also listed on another lead. Check the contact.' : qualifying ? 'Required to qualify.' : 'Optional until qualification.') : ''}
                    inputProps={isMobileField(field) ? {
                      inputMode: 'tel', autoComplete: 'tel'
                    } : undefined}
                  />
                )}
              </Grid>
            ))}
          </Grid>

          {qualifying && mobile.kind === 'valid' && (
            <FormControlLabel sx={{ mt: 2 }} control={<Checkbox checked={contactConfirmed} onChange={e => setContactConfirmed(e.target.checked)} />} label="I have contacted this lead on this mobile number." />
          )}
          <Box mt={3} display="flex" justifyContent={{ xs: 'stretch', sm: 'flex-end' }}>
            <Button
              type="submit"
              variant="contained"
              fullWidth={false}
              sx={{ backgroundColor: '#6495ED', width: { xs: '100%', sm: 'auto' } }}
              disabled={submitting}
            >
              {submitting ? 'Submitting...' : 'Submit Lead'}
            </Button>
          </Box>
        </Box>
      </Paper>
    </ThemeProvider>
  );
}

export default LeadForm;
