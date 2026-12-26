import { sortQuotationOptions } from '../utils/quotationOptionSort';
// src/components/QuotationBuilder.js
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Autocomplete, Box, Grid, Typography, Button, TextField, IconButton,
  MenuItem, Select, FormControl, InputLabel, Paper, Alert, CircularProgress,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Tooltip,
  Dialog, DialogActions, DialogContent, DialogTitle, Switch, FormControlLabel, Collapse
} from '@mui/material';
import AddCircleOutline from '@mui/icons-material/AddCircleOutline';
import DeleteOutline from '@mui/icons-material/DeleteOutline';
import PictureInPictureAlt from '@mui/icons-material/PictureInPictureAlt';
import MoreHorizOutlined from '@mui/icons-material/MoreHorizOutlined';
import ExpandMore from '@mui/icons-material/ExpandMore';
import ExpandLess from '@mui/icons-material/ExpandLess';
import FolderOpen from '@mui/icons-material/FolderOpen';
import SaveOutlined from '@mui/icons-material/SaveOutlined';
import DownloadOutlined from '@mui/icons-material/DownloadOutlined';
import EditOutlined from '@mui/icons-material/EditOutlined';
import ZoomIn from '@mui/icons-material/ZoomIn';
import ZoomOut from '@mui/icons-material/ZoomOut';
import RestartAlt from '@mui/icons-material/RestartAlt';
import RefreshIcon from '@mui/icons-material/Refresh';
import CalculateOutlined from '@mui/icons-material/CalculateOutlined';
import MenuBookOutlined from '@mui/icons-material/MenuBookOutlined';
import '@fontsource/montserrat';
import { useAuth } from './AuthContext';
import { useLocation } from 'react-router-dom';
import QuotationAdmin from './QuotationAdmin';
import QuotationCatalogPicker from './QuotationCatalogPicker';
import QuotationTheme from './QuotationTheme';
import QuotationImageDialog from './QuotationImageDialog';
import QuotationDecimalField from './QuotationDecimalField';
import QuotationDrawingDialog, { QuotationDrawingField } from './QuotationDrawingDialog';
import { quotationImageDisplay } from '../utils/quotationImageDisplay';
import { autoQuotationImage } from '../utils/quotationImageMatch';
import QuotationLinePosition from './QuotationLinePosition';
import { quotationCatalogKey, quotationCatalogOptions, applyQuotationCatalogItem, isBlankQuotationLine } from '../utils/quotationCatalogPicker';
import QuotationRichTextEditor from './QuotationRichTextEditor';
import QuotationSheetPreview from './QuotationSheetPreview';
import QuotationSetBuilder from './QuotationSetBuilder';
import QuotationDraftsDialog from './QuotationDraftsDialog';
import AthleticVolumeCalculator from './AthleticVolumeCalculator';
import AthleticUnitField from './AthleticUnitField';
import QuotationSpecificationReference from './QuotationSpecificationReference';
import AthleticItemContext from './AthleticItemContext';
import AthleticLayoutPreview from './AthleticLayoutPreview';
import { athleticTableColumns } from '../utils/athleticTableLayout';
import './quotation-builder.css';
import AthleticFieldEventBuilder from './AthleticFieldEventBuilder';
import { buildFieldEventRows, fieldEventIssues, isFieldEventRate } from './fieldEventPackages';
import { mergeFootballCatalogueRates, footballRateIssues } from '../utils/footballRateCatalogue';
import { updateQuotationDescriptionDraft } from '../utils/quotationDescriptionDraft';
import { athleticSpecificationDetails } from './athleticSpecificationReference';
import { itemQuantity, normalizeSets, setQuoteTotals } from './quotationSets';
import { athleticDrainPerimeter, athleticRateSelectionOptions, missingAthleticDefaults, reconcileSelectedAthleticRows, athleticRateKey, athleticRowContext, footballGeometry, recalculateSavedFootballGeometry, reconcileFootballRows, isFootballLayerRow, footballLayerDepthInput, updateFootballLayerDepth, isFootballFieldScope, buildAthleticDefaultRows, isExportableQuotationRow, reconcileAthleticRows } from './athleticRateLibrary';
import { filterQuotationLeads, normalizeQuotationLead, quotationMetaForLead, quotationLeadKey, findQuotationLead } from '../utils/quotationLeadOptions';
import { moveQuotationRowTo } from '../utils/quotationRowOrder';
import QuotationChargeField from './QuotationChargeField';
import { quotationChargeAmount, quotationCommercialSummary } from '../utils/quotationCommercials';
import { allItemsChargeValue, applyQuotationCommercialPricing, applyQuotationCommercialSettings, quotationOutputRows } from '../utils/quotationOutput';
import { applyAthleticVolume, athleticCalculationLabel, updateAthleticCalculation } from './athleticRateLibrary';
import { readQuotationResponse, runQuotationPdfExport, fetchQuotationCatalogue } from '../utils/quotationRequest';
import { quotationPdfSignature } from '../utils/quotationPdfAvailability';
import { refreshQuotationAuthor, quotationContactEmail } from '../utils/quotationAuthor';
import { quotePaperWidth } from '../utils/quotationPrintPreviewModel';
import { quotationQuantityInput } from '../utils/quotationQuantity';
import { quotationPercent, quotationPercentFields } from '../utils/quotationPercent';

const QUOTATION_API_URL = '/api/quotations';
const QUOTATION_ENGINE_VERSION = 'quotation-v1';
const fieldSx = {
  '& .MuiInputBase-root': { borderRadius: 1.5, backgroundColor: '#fff', minHeight: 42 },
  '& .MuiInputBase-input': { fontFamily: 'Montserrat, sans-serif', fontSize: '0.88rem' },
  '& .MuiInputLabel-root': { fontFamily: 'Montserrat, sans-serif' }
};
const selectSx = { fontFamily: 'Montserrat, sans-serif', fontSize: '0.88rem', borderRadius: 1.5, backgroundColor: '#fff', minHeight: 42 };
const panelSx = {
  p: 2,
  border: '1px solid #dbe3ef',
  borderRadius: 2,
  boxShadow: '0 8px 22px rgba(15, 23, 42, 0.05)'
};
const sectionTitleSx = {
  fontFamily: 'Montserrat, sans-serif',
  fontSize: '0.78rem',
  fontWeight: 700,
  color: '#475569',
  textTransform: 'uppercase',
  letterSpacing: 0,
  mb: 1.5
};
const TC_FALLBACK_OPTIONS = ['Equipment', 'Flooring', 'Athletic'];
const DEFAULT_TERMS_BY_QUOTE_TYPE = {
  standard: 'Equipment',
  athletic: 'Athletic',
  'project-set': 'Equipment',
};
const ITEM_TYPE_OPTIONS = ['Equipment', 'Non Equipment'];
const GST_RATE_OPTIONS = [0, 5, 12, 18, 28];

const emptyRow = {
  category: '', subCategory: '', itemCode: '',
  qty: 1, rateOverride: '',
  unit: '', rate: '', desc: '', descHtml: '', imageUrl: '', itemType: 'Equipment',
  freight: '', installation: ''
};

const INITIAL_QUOTE_META = {
    clientName: '', clientEmail: '', projectName: '', quotationNo: '',
    dateISO: new Date().toISOString().slice(0, 10),
    preparedBy: '', notes: '', layout: 'portrait',
    leadSourceName: '', leadSourceEmail: '', leadAttached: false,
    quotationTitle: '', clientBillingAddress: '', clientGstNumber: '',
    tcType: 'Equipment', drawing: null
  };
const INITIAL_QUOTE_PRICING = {
    percentUnit: 'points',
    freightAmount: '',
    installationAmount: '',
    nonEquipmentDiscountPct: 0,
    equipmentDiscountPct: 0,
    nonEquipmentGstPct: 18,
    equipmentGstPct: 18,
    freightInstallGstPct: 18
  };
const INITIAL_ATHLETIC = {
    percentUnit: 'points',
    preset: '400m - 8 lane benchmark', surfaceSystem: 'Full PUR System',
    areaMethod: 'Preset benchmark area', civilWorks: 'Yes', drainageWorks: 'Yes',
    trackEquipment: 'No', footballField: 'No', footballLength: '', footballBreadth: '', footballArea: '', footballPerimeter: '', optionalRateKeys: [], installation: 'Inclusive', lengthPerimeter: '', breadth: '',
    laneWidth: 1.22, laneQuantity: '', manualArea: '', quotedSurfaceArea: '', drainPerimeter: '',
    gstPct: 18, discountPct: 0, freightAmount: 0, certificationAmount: 0,
    validityDays: 30, paymentTerms: '50% advance; balance as agreed'
  };

// helpers
function isHttpUrl(s) { if (!s) return false; const t = String(s).trim(); return /^https?:\/\/\S+$/i.test(t); }
function safeOpen(url) { const t = String(url || '').trim(); if (!isHttpUrl(t)) return false; window.open(t, '_blank', 'noopener,noreferrer'); return true; }
function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name || 'Quotation.xlsx';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
async function fetchJSON(url, init) {
  return readQuotationResponse(await fetch(url, init));
}
function toNumber(value) {
  if (value === '' || value === null || value === undefined) return 0;
  const cleaned = String(value).replace(/[₹,%\s,]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}
function money(value) {
  return toNumber(value).toLocaleString('en-IN', { maximumFractionDigits: 0 });
}
function escapeHtml(value) {
  return String(value || '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[character]));
}
function plainTextToHtml(value) {
  return String(value || '').split(/\r?\n/).map(line => `<p>${escapeHtml(line) || '<br>'}</p>`).join('');
}
function htmlToPlainText(value) {
  const node = document.createElement('div');
  node.innerHTML = String(value || '');
  return (node.innerText || node.textContent || '').trim();
}

function calculateItemTotals(rows, pricing) {
  let equipment = 0;
  let nonEquipment = 0;
  quotationOutputRows(rows, pricing).forEach(row => {
    const lineTotal = toNumber(row.qty) * toNumber(row.rateOverride != null && row.rateOverride !== '' ? row.rateOverride : row.rate);
    if (row.itemType === 'Non Equipment') nonEquipment += lineTotal;
    else equipment += lineTotal;
  });
  const freight = quotationChargeAmount(pricing.freightAmount) + quotationCommercialSummary(rows, 'freight').amount;
  const installation = quotationChargeAmount(pricing.installationAmount) + quotationCommercialSummary(rows, 'installation').amount;
  const equipmentDiscount = equipment * quotationPercent(pricing.equipmentDiscountPct, pricing.percentUnit);
  const nonEquipmentDiscount = nonEquipment * quotationPercent(pricing.nonEquipmentDiscountPct, pricing.percentUnit);
  const equipmentTaxable = Math.max(equipment - equipmentDiscount, 0);
  const nonEquipmentTaxable = Math.max(nonEquipment - nonEquipmentDiscount, 0);
  const freightInstall = freight + installation;
  const equipmentGst = equipmentTaxable * quotationPercent(pricing.equipmentGstPct, pricing.percentUnit);
  const nonEquipmentGst = nonEquipmentTaxable * quotationPercent(pricing.nonEquipmentGstPct, pricing.percentUnit);
  const freightInstallGst = freightInstall * quotationPercent(pricing.freightInstallGstPct, pricing.percentUnit);
  const grandRaw = equipmentTaxable + nonEquipmentTaxable + freightInstall + equipmentGst + nonEquipmentGst + freightInstallGst;
  return {
    equipment, nonEquipment, subTotal: equipment + nonEquipment, freight, installation,
    equipmentDiscount, nonEquipmentDiscount, equipmentGst, nonEquipmentGst, freightInstallGst,
    grand: Math.ceil(grandRaw),
  };
}

function CompactPreviewFrame({ children, layout = 'portrait' }) {
  const [zoom, setZoom] = useState(null);
  const [viewportWidth, setViewportWidth] = useState(0);
  const viewport = useRef(null);
  const paperWidth = quotePaperWidth(layout);
  useEffect(() => {
    const node = viewport.current;
    if (!node) return undefined;
    const measure = () => setViewportWidth(node.clientWidth);
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(measure);
      observer.observe(node);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
  const fit = viewportWidth ? Math.max(0.2, Math.min(1, (viewportWidth - 36) / paperWidth)) : 0.72;
  const actualZoom = zoom ?? fit;
  const changeZoom = delta => setZoom(current => Math.min(1.5, Math.max(0.2, Number(((current ?? fit) + delta).toFixed(2)))));
  return <Paper sx={{ ...panelSx, mb: 2.5, p: 0, overflow: 'hidden' }}>
    <Box sx={{ px: 2, py: 1.25, borderBottom: '1px solid #dbe3ef', bgcolor: '#f8fafc', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap' }}>
      <Box>
        <Typography sx={{ ...sectionTitleSx, mb: 0 }}>Quote Output Preview</Typography>
        <Typography sx={{ mt: 0.35, fontSize: '0.7rem', color: '#64748b' }}>Live A4 print layout. Final page breaks are calculated when the PDF is generated.</Typography>
      </Box>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
        <Tooltip title="Zoom out"><span><IconButton size="small" disabled={actualZoom <= 0.2} onClick={() => changeZoom(-0.1)}><ZoomOut fontSize="small" /></IconButton></span></Tooltip>
        <Tooltip title="Fit to width"><Button size="small" onClick={() => setZoom(null)} sx={{ minWidth: 58 }}>{Math.round(actualZoom * 100)}%</Button></Tooltip>
        <Tooltip title="Zoom in"><span><IconButton size="small" disabled={actualZoom >= 1.5} onClick={() => changeZoom(0.1)}><ZoomIn fontSize="small" /></IconButton></span></Tooltip>
      </Box>
    </Box>
    <Box ref={viewport} sx={{ height: { xs: 500, md: 640 }, overflow: 'auto', bgcolor: '#e9eef5', p: { xs: 1, md: 2 }, scrollbarGutter: 'stable' }}>
      <Box sx={{ width: 'max-content', minWidth: '100%' }}>
        <Box sx={{ zoom: String(actualZoom), width: paperWidth, mx: 'auto' }}>{children}</Box>
      </Box>
    </Box>
  </Paper>;
}

export default function QuotationBuilder() { return <QuotationTheme><QuotationBuilderContent /></QuotationTheme>; }

function QuotationBuilderContent() {
  const { user } = useAuth();
  const location = useLocation();
  const openedAssistantDraft = useRef(null);

  const [quoteType, setQuoteType] = useState('standard');
  const [catalog, setCatalog] = useState(null);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState('');
  const [catalogRevision, setCatalogRevision] = useState(0);
  const loadedCatalogType = useRef(null);
  const [standardRows, setStandardRows] = useState([]);
  const [athleticRows, setAthleticRows] = useState([]);
  const [commercialSettings, setCommercialSettings] = useState({});
  const [athleticCommercialSettings, setAthleticCommercialSettings] = useState({
    freight: { mode: 'all', value: 'Included' }, installation: { mode: 'all', value: 'Included' },
  });
  const [calculationEditor, setCalculationEditor] = useState(null);
  const [volumeCalculatorOpen, setVolumeCalculatorOpen] = useState(false);
  const [specificationReferenceOpen, setSpecificationReferenceOpen] = useState(false);
  const [excludedAthleticLibraryKeys, setExcludedAthleticLibraryKeys] = useState([]);
  const [manageAthleticDefaults, setManageAthleticDefaults] = useState(true);
  const savedFootballGeometryRef = useRef(null);
  const [meta, setMeta] = useState({ ...INITIAL_QUOTE_META });
  const [pricing, setPricing] = useState({ ...INITIAL_QUOTE_PRICING });
  const [exporting, setExporting] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [draftFeedback, setDraftFeedback] = useState(null);
  const [exportStage, setExportStage] = useState('');
  const [lastExport, setLastExport] = useState(null);
  const pendingPdfExportRef=useRef(null);
  const [pendingPdfExport,setPendingPdfExport]=useState(null);
  const [adminOpen, setAdminOpen] = useState(false);
  const [summaryExpanded, setSummaryExpanded] = useState(false);
  const [athletic, setAthletic] = useState({ ...INITIAL_ATHLETIC });
  const [quotationSets, setQuotationSets] = useState([]);
  const [setGstPct, setSetGstPct] = useState(18);
  const [savedDrafts, setSavedDrafts] = useState([]);
  const [draftsOpen, setDraftsOpen] = useState(false);
  const [draftListLoading, setDraftListLoading] = useState(false);
  const [draftListError, setDraftListError] = useState('');
  const [draftOpenError, setDraftOpenError] = useState('');
  const [draftListRevision, setDraftListRevision] = useState(0);
  const [openingDraftId, setOpeningDraftId] = useState('');
  const openingDraftRef = useRef(false);
  const [activeQuoteId, setActiveQuoteId] = useState('');
  const [descriptionEditor, setDescriptionEditor] = useState(null);
  const [imageSelector, setImageSelector] = useState(null);
  const [drawingPickerOpen,setDrawingPickerOpen]=useState(false);
  const [termsByType, setTermsByType] = useState({});
  const [detailedTable, setDetailedTable] = useState(false);
  const [quoteOptionsOpen, setQuoteOptionsOpen] = useState(false);
  const [expandedLine, setExpandedLine] = useState(null);
  const [moreQuoteDetails, setMoreQuoteDetails] = useState(false);
  const [pricingExpanded, setPricingExpanded] = useState(false);
  const [layoutExpanded, setLayoutExpanded] = useState(false);
  const quoteDetailsRef = useRef(null);
  const itemsRef = useRef(null);
  const previewRef = useRef(null);
  const catalogOptions = useMemo(() => quotationCatalogOptions(catalog), [catalog]);
  const catalogOptionMap = useMemo(() => new Map(catalogOptions.map(option => [option.id, option])), [catalogOptions]);

  useEffect(() => {
    if (!catalogOptions.length) return;
    setStandardRows(current => {
      const next = current.map(row => autoQuotationImage(row, catalogOptions));
      return next.some((row, index) => row !== current[index]) ? next : current;
    });
  }, [catalogOptions]);

  useEffect(() => {
    const draft = location.state?.assistantQuoteDraft;
    if (!draft || openedAssistantDraft.current === location.key) return;
    if (quoteType !== 'standard') { setQuoteType('standard'); return; }
    if (catalogLoading || !catalog || loadedCatalogType.current !== 'standard') return;
    openedAssistantDraft.current = location.key;
    const requested = Array.isArray(draft.rows) ? draft.rows.slice(0, 52) : [];
    const prepared = requested.flatMap(row => {
      const option = catalogOptionMap.get(quotationCatalogKey(row.category, row.subCategory, row.itemCode));
      const qty = Number(row.qty);
      if (!option || !Number.isFinite(qty) || qty <= 0) return [];
      const selected = applyQuotationCatalogItem({ ...emptyRow, qty }, option);
      return [{ ...selected, qty, rate: option.item.rateMissing ? '' : selected.rate, descHtml: plainTextToHtml(selected.desc) }];
    });
    setStandardRows(prepared);
    setMeta(current => ({ ...current, clientName: String(draft.clientName || '').slice(0, 200), projectName: '', quotationTitle: '', quotationNo: '', clientEmail: '', clientBillingAddress: '', clientGstNumber: '', leadId: '', leadSourceName: '', leadSourceEmail: '', leadAttached: false, preparedBy: '', preparedByEdited: false, notes: '', tcType: 'Equipment', drawing: null }));
    setAttachLead('');setActiveQuoteId('');setLastExport(null);pendingPdfExportRef.current=null;setPendingPdfExport(null);setTermsByType({});setCommercialSettings({});
    setPricing({ ...INITIAL_QUOTE_PRICING });
    setDraftFeedback({severity:prepared.length===requested.length&&prepared.every(r=>r.rate!==''&&r.unit)?'info':'warning',
      text:prepared.length===requested.length?'Assistant draft. Review catalogue items, rate and unit before saving. Not saved or linked to a lead yet.':'Some selected items are no longer in Equipment BD. Review the remaining draft before saving.'});
  }, [location.key, location.state, quoteType, catalog, catalogLoading, catalogOptionMap]);

  const [leadOptions, setLeadOptions] = useState([]);
  const [attachLead, setAttachLead] = useState('');
  const [leadLookupError, setLeadLookupError] = useState('');
  const [leadLookupLoading, setLeadLookupLoading] = useState(false);

  const activeCommercialSettings = quoteType === 'athletic' ? athleticCommercialSettings : commercialSettings;
  const setActiveCommercialSettings = quoteType === 'athletic' ? setAthleticCommercialSettings : setCommercialSettings;
  const showFreightColumn = activeCommercialSettings.freight?.enabled !== false && activeCommercialSettings.freight?.mode !== 'all';
  const showInstallationColumn = activeCommercialSettings.installation?.enabled !== false && activeCommercialSettings.installation?.mode !== 'all';
  const athleticColumns = athleticTableColumns({ freight: showFreightColumn, installation: showInstallationColumn });
  const athleticTableMinWidth = athleticColumns.reduce((sum, column) => sum + column.width, 0);
  const rows = useMemo(() => applyQuotationCommercialSettings(quoteType === 'athletic' ? athleticRows : standardRows,
    quoteType === 'athletic' ? athleticCommercialSettings : commercialSettings), [quoteType, athleticRows, standardRows, commercialSettings, athleticCommercialSettings]);
  const setRows = updater => {
    const setter = quoteType === 'athletic' ? setAthleticRows : setStandardRows;
    setter(current => typeof updater === 'function' ? updater(current) : updater);
  };

  const canUseQuotation =
    user?.role === 'Admin' ||
    (Array.isArray(user?.pageAccess) && user.pageAccess.includes('Quotation'));

  // Returning from Administration (or explicitly refreshing) must reload
  // Equipment BD and the athletic rate library without resetting the quote.
  // Keep last successful data on same-type refresh and ignore stale requests.
  useEffect(() => {
    if (adminOpen) return undefined;
    const controller = new AbortController();
    let active = true;
    setCatalogLoading(true);
    setCatalogError('');
    if (loadedCatalogType.current !== quoteType) setCatalog(null);
    fetchQuotationCatalogue(QUOTATION_API_URL, quoteType, { signal: controller.signal })
      .then(data => {
        if (!active) return;
        loadedCatalogType.current = quoteType;
        setCatalog(data);
      })
      .catch(err => {
        if (!active || err.name === 'AbortError') return;
        console.error(err);
        setCatalogError(err.message || 'Quotation catalogue could not be loaded');
      })
      .finally(() => { if (active) setCatalogLoading(false); });
    return () => {
      active = false;
      controller.abort();
    };
  }, [quoteType, adminOpen, catalogRevision]);

  // Load leads
  useEffect(() => {
    if (!user?.username) return;
    (async () => {
      setLeadLookupLoading(true);
      const j = await fetchJSON(`${QUOTATION_API_URL}?action=getLeadsForUser&user=${encodeURIComponent(user.username)}`);
      if (j.ok && (Array.isArray(j.leads) || Array.isArray(j.entries))) {
        setLeadOptions((j.leads || j.entries || []).map(normalizeQuotationLead));
        setLeadLookupError('');
      } else {
        setLeadOptions([]);
        setLeadLookupError(j.error || 'Lead lookup unavailable');
      }
    })().catch(err => {
      setLeadOptions([]);
      setLeadLookupError(err.message || 'Lead lookup unavailable');
    }).finally(() => setLeadLookupLoading(false));
  }, [user?.username]);

  const selectedLead = useMemo(() => {
    if (!attachLead) return null;
    return findQuotationLead(leadOptions, meta.leadId, attachLead) || normalizeQuotationLead({ value: attachLead, leadId: meta.leadId });
  }, [attachLead, leadOptions, meta.leadId]);

  const handleLeadSelection = (lead) => {
    const selected = lead ? normalizeQuotationLead(lead) : null;
    setAttachLead(selected?.value || '');
    if (selected) setMeta(current => quotationMetaForLead(selected, current));
    else setMeta(current => ({ ...refreshQuotationAuthor(current), leadId: '', leadAttached: false }));
  };

  useEffect(() => {
    if (!attachLead || leadLookupLoading || leadLookupError) return;
    const lead = findQuotationLead(leadOptions, meta.leadId, attachLead);
    if (lead) setMeta(current => ({ ...refreshQuotationAuthor(current, { name: lead.leadSourceName, email: lead.leadSourceEmail }), leadId: lead.leadId, leadAttached: true }));
    else setMeta(current => ({ ...refreshQuotationAuthor(current), leadAttached: true }));
  }, [attachLead, meta.leadId, leadOptions, leadLookupLoading, leadLookupError]);

  useEffect(() => {
    if (!draftsOpen || !user?.username) return undefined;
    const controller = new AbortController();
    let active = true;
    setDraftListLoading(true);
    setDraftListError('');
    const localDrafts = () => {
      try {
        const value = JSON.parse(localStorage.getItem(`rido-quotation-drafts:${user.username}`) || '[]');
        return Array.isArray(value) ? value.filter(draft => draft.payload) : [];
      } catch { return []; }
    };
    fetchJSON(`${QUOTATION_API_URL}?action=listQuotes&user=${encodeURIComponent(user.username)}`, { cache: 'no-store', signal: controller.signal })
      .then(result => {
        if (!result.ok || !Array.isArray(result.quotes)) throw new Error(result.error || 'Saved quotes could not be loaded');
        if (!active) return;
        const remoteIds = new Set(result.quotes.map(draft => draft.quoteId));
        setSavedDrafts([...localDrafts().filter(draft => !remoteIds.has(draft.quoteId)), ...result.quotes]);
      })
      .catch(error => {
        if (!active) return;
        setDraftListError(error.message || 'Saved quotes could not be loaded');
        const fallback = localDrafts();
        setSavedDrafts(current => [...fallback, ...current.filter(draft => !fallback.some(local => local.quoteId === draft.quoteId))]);
      })
      .finally(() => { if (active) setDraftListLoading(false); });
    return () => { active = false; controller.abort(); };
  }, [draftsOpen, draftListRevision, user?.username]);

  const standardPricing = useMemo(() => applyQuotationCommercialPricing(pricing, commercialSettings), [pricing, commercialSettings]);
  const totals = useMemo(() => calculateItemTotals(rows.filter(row => isExportableQuotationRow(row, quoteType)), standardPricing), [rows, standardPricing, quoteType]);
  const athleticRawPricing = useMemo(() => ({
    percentUnit: athletic.percentUnit,
    freightAmount: athletic.freightAmount,
    installationAmount: athletic.installationAmount ?? '',
    certificationAmount: athletic.certificationAmount,
    nonEquipmentDiscountPct: athletic.discountPct,
    equipmentDiscountPct: athletic.discountPct,
    nonEquipmentGstPct: athletic.gstPct,
    equipmentGstPct: athletic.gstPct,
    freightInstallGstPct: athletic.gstPct,
  }), [athletic]);
  const athleticPricing = useMemo(() => applyQuotationCommercialPricing(athleticRawPricing, athleticCommercialSettings), [athleticRawPricing, athleticCommercialSettings]);
  const athleticTotals = useMemo(() => calculateItemTotals(rows.filter(row => isExportableQuotationRow(row, quoteType)), athleticPricing), [rows, athleticPricing, quoteType]);
  const projectSetTotals = useMemo(() => setQuoteTotals(quotationSets, setGstPct), [quotationSets, setGstPct]);

  const subCatsFor = (cat) => sortQuotationOptions(catalog?.subcategories?.[cat] || []);
  const tcOptions = sortQuotationOptions(catalog?.tcOptions?.length ? catalog.tcOptions : TC_FALLBACK_OPTIONS);
  const sourceTerms = catalog?.tcTerms?.[meta.tcType] || [];
  const selectedTerms = Object.prototype.hasOwnProperty.call(termsByType, meta.tcType)
    ? termsByType[meta.tcType]
    : sourceTerms;

  const updateSelectedTerms = (updater) => {
    setTermsByType(current => {
      const base = Object.prototype.hasOwnProperty.call(current, meta.tcType)
        ? current[meta.tcType]
        : sourceTerms;
      const next = typeof updater === 'function' ? updater([...base]) : updater;
      return { ...current, [meta.tcType]: next };
    });
  };

  const changeTerm = (index, value) => updateSelectedTerms(terms => terms.map((term, termIndex) => termIndex === index ? value : term));
  const addTerm = () => updateSelectedTerms(terms => [...terms, '']);
  const removeTerm = (index) => updateSelectedTerms(terms => terms.filter((_, termIndex) => termIndex !== index));
  const resetTerms = () => setTermsByType(current => {
    const next = { ...current };
    delete next[meta.tcType];
    return next;
  });

  const handleQuoteTypeChange = (nextQuoteType) => {
    setExpandedLine(null);
    setQuoteOptionsOpen(false);
    setQuoteType(nextQuoteType);
    if (nextQuoteType === 'athletic' && !activeQuoteId) setManageAthleticDefaults(true);
    setMeta(current => ({
      ...current,
      tcType: DEFAULT_TERMS_BY_QUOTE_TYPE[nextQuoteType] || current.tcType || 'Equipment',
    }));
  };

  const handleAthleticPreset = (preset) => {
    const record = (catalog?.presets || []).find(row => String(row.Preset || '').trim() === preset);
    const customMethod = preset === 'Manual surveyed area'
      ? 'Manual surveyed area'
      : preset === 'Rectangular/custom facility'
        ? 'Length × breadth'
        : preset === 'Custom geometry'
          ? 'Perimeter × lane width × lanes'
          : 'Preset benchmark area';
    const usable = (value) => toNumber(value) || '';
    setAthletic(current => ({
      ...current,
      preset,
      areaMethod: customMethod,
      quotedSurfaceArea: '',
      diagramStraightLength: '',
      diagramInnerRadius: '',
      lengthPerimeter: record ? usable(record['Track Length']) : current.lengthPerimeter,
      laneQuantity: record ? usable(record.Lanes) : current.laneQuantity,
      laneWidth: record ? (toNumber(record['Lane Width']) || 1.22) : current.laneWidth,
      drainPerimeter: record ? usable(record['Drain Perimeter']) : current.drainPerimeter,
      manualArea: preset === 'Manual surveyed area' ? current.manualArea : '',
      breadth: preset === 'Rectangular/custom facility' ? current.breadth : '',
    }));
  };

  const athleticArea = useMemo(() => {
    const preset = (catalog?.presets || []).find(row => String(row.Preset || '').trim() === athletic.preset);
    if (athletic.areaMethod === 'Preset benchmark area') return toNumber(preset?.['Benchmark Surface Area']);
    if (athletic.areaMethod === 'Manual surveyed area') return toNumber(athletic.manualArea);
    if (athletic.areaMethod === 'Length × breadth') return toNumber(athletic.lengthPerimeter) * toNumber(athletic.breadth);
    return toNumber(athletic.lengthPerimeter) * toNumber(athletic.laneWidth) * toNumber(athletic.laneQuantity);
  }, [athletic, catalog]);

  const quotedSurfaceArea = athletic.quotedSurfaceArea === '' || athletic.quotedSurfaceArea === undefined
    ? athleticArea
    : toNumber(athletic.quotedSurfaceArea);
  const effectiveDrainPerimeter = useMemo(
    () => athleticDrainPerimeter(athletic, catalog?.presets || []),
    [athletic, catalog?.presets]
  );

  const baseRateLibrary = useMemo(() => mergeFootballCatalogueRates((catalog?.rateLibrary || []).filter(row => isFootballFieldScope(row.Scope) || !isFieldEventRate(row)), catalog || {}), [catalog]);
  const optionalRates = useMemo(() => athleticRateSelectionOptions(baseRateLibrary, athletic, athleticRows), [baseRateLibrary, athletic, athleticRows]);
  const football = useMemo(() => footballGeometry(athletic), [athletic]);
  const footballDefaultCount = useMemo(() => baseRateLibrary.filter(row => isFootballFieldScope(row.Scope) && ['yes', 'true', '1', 'enabled', 'include'].includes(String(row['Include Default']).trim().toLowerCase())).length, [baseRateLibrary]);
  const athleticContext = useMemo(() => ({ area: quotedSurfaceArea, perimeter: effectiveDrainPerimeter, footballArea: football.area, footballPerimeter: football.perimeter }), [quotedSurfaceArea, effectiveDrainPerimeter, football.area, football.perimeter]);
  const generatedAthleticDefaults = useMemo(() => [...buildAthleticDefaultRows(
    baseRateLibrary,
    athletic,
    athleticContext,
    catalog || {}
  ), ...buildFieldEventRows(athletic.fieldEvents || {}, catalog?.rateLibrary || [], catalog || {})], [athletic, catalog, baseRateLibrary, athleticContext]);
  // Saved revisions are price snapshots: catalogue updates can become
  // available without overwriting the original lines, quantities or prices.
  const availableMissingDefaults = useMemo(() => missingAthleticDefaults(athleticRows,
    buildAthleticDefaultRows(baseRateLibrary,{...athletic,optionalRateKeys:[]},athleticContext,catalog || {}),excludedAthleticLibraryKeys),
    [athleticRows,baseRateLibrary,athletic,athleticContext,catalog,excludedAthleticLibraryKeys]);
  const missingSelectedRates = useMemo(()=>missingAthleticDefaults(athleticRows,
    generatedAthleticDefaults.filter(row=>(athletic.optionalRateKeys||[]).includes(row.libraryKey)),excludedAthleticLibraryKeys),
    [athleticRows,generatedAthleticDefaults,athletic.optionalRateKeys,excludedAthleticLibraryKeys]);
  const addMissingDefaults = () => {
    if(catalogLoading||catalogError)return;
    setAthleticRows(current=>[...current,...missingAthleticDefaults(current,availableMissingDefaults,excludedAthleticLibraryKeys)]);
  };
  const restoreMissingSelectedRates = () => {
    if(catalogLoading||catalogError)return;
    setAthleticRows(current=>[...current,...missingAthleticDefaults(current,missingSelectedRates,excludedAthleticLibraryKeys)]);
  };
  const eventIssues = quoteType === 'athletic' ? fieldEventIssues(athletic.fieldEvents || {}, athleticRows) : [];
  const footballIssues = quoteType === 'athletic' ? footballRateIssues(athleticRows) : [];

  useEffect(() => {
    if (quoteType !== 'athletic' || !manageAthleticDefaults || !catalog?.rateLibrary || catalogLoading || catalogError) return;
    setAthleticRows(current => reconcileAthleticRows(current, generatedAthleticDefaults, excludedAthleticLibraryKeys, athleticContext));
  }, [catalog?.rateLibrary, excludedAthleticLibraryKeys, generatedAthleticDefaults, manageAthleticDefaults, quoteType, athleticContext, catalogLoading, catalogError]);

  // A saved quotation is a price snapshot. A geometry edit is not a request
  // to apply today's catalogue. Skip the initial load of a saved revision.
  useEffect(() => {
    const next = { area: football.area, perimeter: football.perimeter };
    const previous = savedFootballGeometryRef.current;
    savedFootballGeometryRef.current = next;
    if (quoteType !== 'athletic' || manageAthleticDefaults || athletic.footballField !== 'Yes' || !previous ||
      (previous.area === next.area && previous.perimeter === next.perimeter)) return;
    setAthleticRows(current => recalculateSavedFootballGeometry(current, { footballArea: next.area, footballPerimeter: next.perimeter }));
  }, [quoteType, manageAthleticDefaults, athletic.footballField, football.area, football.perimeter]);

  const applyFootballDefaults = () => {
    if (catalogLoading || catalogError || !catalog?.rateLibrary) return;
    const nextConfig = { ...athletic, footballField: 'Yes' };
    const nextExcluded = excludedAthleticLibraryKeys.filter(key => !baseRateLibrary.some((row, index) => isFootballFieldScope(row.Scope) && athleticRateKey(row, index) === key));
    setExcludedAthleticLibraryKeys(nextExcluded);
    setAthletic(nextConfig);
    if (!manageAthleticDefaults) {
      const generated = buildAthleticDefaultRows(baseRateLibrary, nextConfig, athleticContext, catalog);
      setAthleticRows(current => reconcileFootballRows(current, generated, nextExcluded, athleticContext));
    }
  };

  const removeFootballDefaults = () => {
    setAthletic(current => ({ ...current, footballField: 'No' }));
    if (!manageAthleticDefaults) setAthleticRows(current => reconcileFootballRows(current, [], [], athleticContext));
  };

  const handleRowChange = (i, field, value) => {
    setRows(prev => {
      const next = [...prev];
      const row = { ...next[i], [field]: value };
      const libraryRow = row.source === 'rate-library';

      if (field === 'category') {
        row.subCategory = ''; row.itemCode = '';
        row.imageUrl = ''; row.imagePreviewUrl = ''; row.imageName = ''; row.imageRemoved = false;
        if (!libraryRow) {
          row.unit = ''; row.rate = ''; row.rateOverride = '';
          row.desc = ''; row.descHtml = '';
        }
      }
      if (field === 'subCategory') {
        row.itemCode = '';
        row.imageUrl = ''; row.imagePreviewUrl = ''; row.imageName = ''; row.imageRemoved = false;
        if (!libraryRow) {
          row.unit = ''; row.rate = ''; row.rateOverride = '';
          row.desc = ''; row.descHtml = '';
        }
      }
      if (field === 'itemCode' && catalog) {
        const key = `${row.category}|||${row.subCategory}`;
        const pool = (catalog.items && catalog.items[key]) || [];
        const found = pool.find(p => p.code === value);
        if (found) {
          if (!libraryRow) {
            row.unit = found.unit || '';
            row.rate = toNumber(found.rate);
            row.itemType = found.itemType || row.itemType || 'Equipment';
            row.desc = (found.desc && String(found.desc).trim())
              ? found.desc
              : `${row.category} : ${row.subCategory} : ${value}`;
            row.descHtml = plainTextToHtml(row.desc);
          }
          row.imageUrl = found.imageUrl || ''; row.imagePreviewUrl = found.imagePreviewUrl || ''; row.imageCategory = row.category; row.imageSubCategory = row.subCategory; row.imageItemCode = value; row.imageName = ''; row.imageRemoved = false;
        } else if (!libraryRow) {
          row.unit = ''; row.rate = ''; row.desc = ''; row.descHtml = ''; row.imageUrl = ''; row.imagePreviewUrl = ''; row.imageName = ''; row.imageRemoved = false;
        }
      }

      if (field === 'qty' && (libraryRow || quoteType === 'athletic')) row.qtyEdited = true;
      if (field === 'unit' && libraryRow) row.unitEdited = true;
      if (field === 'descHtml') {
        row.desc = htmlToPlainText(value);
        if (libraryRow) row.descEdited = true;
      }

      next[i] = row;
      return next;
    });
  };

  const chooseCatalogLine = (index, option) => setRows(prev => prev.map((row, i) => {
    if (i !== index) return row;
    const chosen = applyQuotationCatalogItem(row, option);
    return chosen === row ? row : { ...chosen, descHtml: plainTextToHtml(chosen.desc) };
  }));
  const quickAddItem = option => setRows(prev => {
    const blank = prev.findIndex(isBlankQuotationLine);
    const row = applyQuotationCatalogItem({ ...emptyRow }, option);
    row.descHtml = plainTextToHtml(row.desc);
    return blank < 0 ? [...prev, row] : prev.map((old, i) => i === blank ? row : old);
  });
  const footballLayerField = (row, index) => quoteType === 'athletic' && isFootballLayerRow(row) ? <TextField
    fullWidth size="small" type="number" label="Layer thickness (mm)" value={footballLayerDepthInput(row)}
    inputProps={{ min: 0, step: 'any', 'aria-label': `Layer thickness for ${row.libraryItem || `item ${index + 1}`} (mm)` }}
    helperText={row.qtyEdited ? 'Measured quantity in use' : 'Area × depth; or enter measured volume above.'}
    onChange={event => { const depth = event.target.value; setAthleticRows(current => current.map((item, i) => i === index ? updateFootballLayerDepth(item, depth, athleticContext) : item)); }} sx={{ ...fieldSx, mt: 0.75 }} /> : null;
  const addRow = () => setRows(prev => [...prev, { ...emptyRow }]);
  const moveRowTo = (fromIndex, toIndex) => { setExpandedLine(null); setRows(prev => moveQuotationRowTo(prev, fromIndex, toIndex)); };
  const removeRow = (i) => {
    const removed = rows[i];
    if (!removed) return;
    setExpandedLine(null);
    if (removed.libraryKey) setExcludedAthleticLibraryKeys(current => [...new Set([...current, removed.libraryKey])]);
    setRows(prev => {
      const remaining = prev.filter((_, index) => index !== i);
      return remaining;
    });
  };

  const restoreAthleticDefaults = () => {
    setExcludedAthleticLibraryKeys([]);
    setManageAthleticDefaults(true);
    setAthleticRows(current => reconcileAthleticRows(current, generatedAthleticDefaults, [], athleticContext));
  };

  const openAthleticImageSelector = rowIndex => setImageSelector({ rowIndex });
  const applyRowImage = (patch, option) => {
    setRows(current => current.map((row, index) => {
      if (index !== imageSelector.rowIndex) return row;
      return { ...row, ...patch, imageMappingEdited: true, imageAutoMatched: false,
        imageCategory: option?.category || '', imageSubCategory: option?.subCategory || '', imageItemCode: option?.code || '' };
    }));
    setImageSelector(null);
  };

  const buildPayload = () => ({
    quoteType,
    quoteId: activeQuoteId || undefined,
    engineVersion: QUOTATION_ENGINE_VERSION,
    meta: { ...meta, leadAttached: Boolean(attachLead), termsAndConditions: selectedTerms.filter(term => htmlToPlainText(term)) },
    pricing: quoteType === 'athletic' ? athleticPricing : standardPricing,
    athletic: quoteType === 'athletic' ? athletic : undefined,
    setQuotation: quoteType === 'project-set' ? {
      gstPct: toNumber(setGstPct),
      sets: quotationSets.map(set => ({
        ...set,
        baseQuantity: toNumber(set.baseQuantity),
        items: (set.items || []).map(item => ({
          ...item,
          qty: itemQuantity(set, item),
          rate: toNumber(item.rate),
          factor: toNumber(item.factor),
        }))
      }))
    } : undefined,
    items: rows
      .filter(r => (quoteType === 'standard' || quoteType === 'athletic') && isExportableQuotationRow(r, quoteType))
      .map(r => ({
        category: r.category,
        subCategory: r.subCategory,
        itemCode: r.itemCode,
        displayItem: r.libraryItem || r.itemCode || (quoteType === 'athletic' ? 'Manual athletic item' : ''),
        source: r.source || 'manual',
        fieldEventId: r.fieldEventId,
        fieldEventRateMissing: r.fieldEventRateMissing,
        footballCatalogueItem: r.footballCatalogueItem,
        footballCatalogueMissing: r.footballCatalogueMissing,
        footballRateMissing: r.footballRateMissing,
        libraryKey: r.libraryKey,
        libraryUnit: r.libraryUnit,
        qtyDriver: r.qtyDriver || '',
        qtyEdited: Boolean(r.qtyEdited),
        calculationEdited: Boolean(r.calculationEdited),
        scope: r.scope,
        factor: toNumber(r.factor),
        qty: toNumber(r.qty),
        unit: r.unit || '',
        itemType: r.itemType || 'Equipment',
        rate: toNumber(r.rate),
        rateOverride: r.rateOverride != null && r.rateOverride !== '' ? toNumber(r.rateOverride) : undefined,
        descOverride: (r.desc && String(r.desc).trim()) ? r.desc : undefined,
        descHtml: r.descHtml || undefined,
        imageUrl: r.imageUrl || undefined,
        imageRemoved: r.imageRemoved === true,
        freight: r.freight || '',
        installation: r.installation || ''
      })),
    attach: attachLead ? { leadDisplay: attachLead, leadId: meta.leadId || '' } : null,
    builderState: { rawPricing: pricing, rows: quoteType === 'athletic' ? athleticRows : standardRows, commercialSettings, athleticCommercialSettings, attachLead, termsByType, excludedAthleticLibraryKeys },
  });

  const persistDrafts = (next) => {
    try {
      const key = `rido-quotation-drafts:${user.username}`;
      let existing = [];
      try {
        const previous = JSON.parse(localStorage.getItem(key) || '[]');
        if (Array.isArray(previous)) existing = previous;
      } catch { /* a malformed cache cannot block this local save */ }
      const merged = [...next, ...existing.filter(draft => !next.some(record => record.quoteId === draft.quoteId))];
      localStorage.setItem(key, JSON.stringify(merged));
      setSavedDrafts(merged);
      return true;
    } catch (error) {
      console.error('Save quotation draft error:', error);
      alert('The draft could not be saved in this browser. The saved quote register is not active yet.');
      return false;
    }
  };

  const saveDraft = async ({ status = 'Draft', pdfUrl = '', workingCopyUrl = '', quoteId: requestedQuoteId = '' } = {}) => {
    const quoteId = requestedQuoteId || activeQuoteId || `Q-${Date.now().toString(36).toUpperCase()}`;
    const payload = buildPayload();
    payload.quoteId = quoteId;
    const record = {
      quoteId,
      updatedAt: new Date().toLocaleString('en-IN'),
      quoteType,
      quotationNo: meta.quotationNo,
      title: meta.quotationTitle,
      clientName: meta.clientName,
      projectName: meta.projectName,
      status,
      pdfUrl:pdfUrl || (lastExport?.signature===quotationPdfSignature(payload)?lastExport.url||'':''),
      workingCopyUrl:workingCopyUrl || (lastExport?.signature===quotationPdfSignature(payload)?lastExport.workingCopyUrl||'':''),
      payload,
    };
    try {
      const result = await fetchJSON(QUOTATION_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'saveQuote',
          user: user?.username || '',
          quote: { quoteId, status, pdfUrl, workingCopyUrl, payload },
        })
      });
      if (!result.ok) {
        const error = new Error(result.error || 'Quote could not be saved');
        error.registerUnavailable = Boolean(result.registerUnavailable);
        throw error;
      }
      const saved = { ...result.quote, payload };
      if(saved.pdfUrl&&isHttpUrl(saved.pdfUrl))setLastExport(current=>({...current,url:saved.pdfUrl,workingCopyUrl:saved.workingCopyUrl||current?.workingCopyUrl,name:saved.title||current?.name,signature:quotationPdfSignature(payload)}));
      setSavedDrafts(current => [saved, ...current.filter(draft => draft.quoteId !== saved.quoteId)]);
      setActiveQuoteId(saved.quoteId);
      return saved;
    } catch (error) {
      if (!error.registerUnavailable) console.error('Shared quotation register save error:', error);
      const next = [record, ...savedDrafts.filter(draft => draft.quoteId !== quoteId)];
      const localSaved = persistDrafts(next);
      if (localSaved) setActiveQuoteId(quoteId);
      return { ...record, localOnly: true, localSaved };
    }
  };

  const saveDraftFromToolbar = async () => {
    if (savingDraft) return;
    setSavingDraft(true); setDraftFeedback(null);
    try {
      const result = await saveDraft();
      if (result.localOnly && !result.localSaved) setDraftFeedback({ severity: 'error', text: 'Draft could not be saved. Your current edits are still on screen.' });
      else if (result.localOnly) setDraftFeedback({ severity: 'warning', text: 'Draft saved in this browser only. Shared quotation register is unavailable.' });
      else setDraftFeedback({ severity: 'success', text: 'Draft saved to the quotation register.' });
    } catch (error) { setDraftFeedback({ severity: 'error', text: error.message || 'Unable to save quote.' }); }
    finally { setSavingDraft(false); }
  };

  const openDraft = async (record, duplicate = false) => {
    if (openingDraftRef.current) return;
    openingDraftRef.current = true;
    setOpeningDraftId(record.quoteId);
    setDraftOpenError('');
    try {
      let payload = record.payload;
      let loadedRecord=record;
      if (!payload) {
        const result = await fetchJSON(`${QUOTATION_API_URL}?action=getQuote&user=${encodeURIComponent(user?.username || '')}&quoteId=${encodeURIComponent(record.quoteId)}&revision=${encodeURIComponent(record.revision || '')}`, { cache: 'no-store' });
        if (!result.ok) throw new Error(result.error || 'Saved quote could not be opened');
        payload = result.quote?.payload;
        loadedRecord={...record,...result.quote};
      }
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('The selected quotation did not contain saved details.');
      const draftMeta = payload.meta || {};
      const draftQuoteType = payload.quoteType || record.quoteType || 'standard';
      if (!['standard', 'athletic', 'project-set'].includes(draftQuoteType)) throw new Error('Unknown saved quotation type.');
      // Older revisions may only contain exported items, not the additional UI state.
      const savedRows = payload.builderState?.rows;
      const exportRows = payload.items;
      if (draftQuoteType !== 'project-set' && !Array.isArray(savedRows) && !Array.isArray(exportRows)) throw new Error('The saved quotation has no item data.');
      if (draftQuoteType === 'project-set' && !Array.isArray(payload.setQuotation?.sets)) throw new Error('The saved quotation has no project sets.');
      const sourceRows = Array.isArray(savedRows) && (savedRows.length || !exportRows?.length)
        ? savedRows : (exportRows || []).map(item => ({ ...emptyRow, ...item, libraryItem: item.source === 'rate-library' ? item.displayItem : item.libraryItem, desc: item.descOverride ?? item.desc ?? '', descHtml: item.descHtml || plainTextToHtml(item.descOverride ?? item.desc ?? ''), itemCode: item.itemCode || (item.source !== 'rate-library' ? item.displayItem : '') }));
      const draftRows = (sourceRows || []).map(row => autoQuotationImage(row, catalogOptions, { athletic: draftQuoteType === 'athletic' }));
      const draftSets = normalizeSets(payload.setQuotation?.sets || []);
      // Do not change any existing quote until the selected revision is validated.
      setQuoteType(draftQuoteType);
      setExpandedLine(null);
      setQuoteOptionsOpen(false);
      const draftAttach = payload.builderState?.attachLead || payload.attach?.leadDisplay || '';
      setMeta({ ...INITIAL_QUOTE_META, ...draftMeta, leadId: draftAttach ? (payload.attach?.leadId || draftMeta.leadId || '') : '', leadAttached: Boolean(draftAttach) });
      setPricing({ ...INITIAL_QUOTE_PRICING, ...quotationPercentFields(payload.builderState?.rawPricing || payload.pricing || {}, ['equipmentDiscountPct','nonEquipmentDiscountPct','equipmentGstPct','nonEquipmentGstPct','freightInstallGstPct']) });
      setAthletic({ ...INITIAL_ATHLETIC, ...quotationPercentFields(payload.athletic || {}, ['gstPct','discountPct']) });
      setCommercialSettings(payload.builderState?.commercialSettings || {});
      setAthleticCommercialSettings(payload.builderState?.athleticCommercialSettings || {});
      setQuotationSets(draftSets);
      setSetGstPct(payload.setQuotation?.gstPct ?? 18);
      setStandardRows(draftQuoteType === 'athletic' ? [] : draftRows);
      setAthleticRows(draftQuoteType === 'athletic' ? draftRows : []);
      setExcludedAthleticLibraryKeys(payload.builderState?.excludedAthleticLibraryKeys || []);
      // Opening a saved revision must retain its actual rows, quantities and rates.
      // The existing Reload defaults button remains available when the user wants current library data.
      setManageAthleticDefaults(draftQuoteType !== 'athletic');
      savedFootballGeometryRef.current = footballGeometry({ ...INITIAL_ATHLETIC, ...(payload.athletic || {}) });
      setAttachLead(draftAttach);
      if (payload.builderState?.termsByType) {
        setTermsByType(payload.builderState.termsByType);
      } else if (Array.isArray(draftMeta.termsAndConditions)) {
        setTermsByType({ [draftMeta.tcType || 'Equipment']: draftMeta.termsAndConditions });
      } else {
        setTermsByType({});
      }
      setActiveQuoteId(duplicate ? '' : record.quoteId);
      if (duplicate) setMeta(current => ({ ...current, quotationNo: '', quotationTitle: current.quotationTitle ? `${current.quotationTitle} copy` : '' }));
      pendingPdfExportRef.current=null;setPendingPdfExport(null);
      setLastExport(!duplicate && (loadedRecord.pdfUrl || loadedRecord.previousPdfUrl || loadedRecord.workingCopyUrl) ? {
        url: loadedRecord.pdfUrl || loadedRecord.previousPdfUrl || '', workingCopyUrl: loadedRecord.workingCopyUrl || '', name: loadedRecord.title || '',
        signature:loadedRecord.pdfUrl?quotationPdfSignature(payload):null
      } : null);
      setDraftFeedback({ severity: 'success', text: duplicate ? 'Saved quotation copied into a new unsaved draft.' : `Saved quotation opened${record.revision ? ' (v' + record.revision + ')' : ''}.` });
      setDraftsOpen(false);
    } catch (error) {
      console.error(error);
      setDraftOpenError(error.message || 'Saved quote could not be opened. Please try again.');
    } finally {
      openingDraftRef.current = false;
      setOpeningDraftId('');
    }
  };

  const exportSetExcel = async () => {
    if (!quotationSets.some(set => (set.items || []).length)) {
      alert('Add at least one project set before exporting.');
      return;
    }
    setExporting(true);
    try {
      const quoteId = activeQuoteId || `Q-${Date.now().toString(36).toUpperCase()}`;
      const payload = buildPayload();
      payload.quoteId = quoteId;
      const response = await fetch(QUOTATION_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'exportSetWorkbook', user: user?.username || '', payload })
      });
      if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error.error || `Export failed with status ${response.status}`);
      }
      const disposition = response.headers.get('content-disposition') || '';
      const match = disposition.match(/filename="?([^";]+)"?/i);
      downloadBlob(await response.blob(), match?.[1] || `${meta.quotationTitle || 'Project BOQ Quotation'}.xlsx`);
      await saveDraft({ status: 'Exported Excel', quoteId });
    } catch (error) {
      console.error(error);
      alert(error.message || 'Excel export failed.');
    } finally {
      setExporting(false);
      setExportStage('');
    }
  };

  const currentPdfSignature=quotationPdfSignature(buildPayload());
  const matchingPdf=Boolean(lastExport && isHttpUrl(lastExport.url) && lastExport.signature===currentPdfSignature);
  const resumablePdf=Boolean(pendingPdfExport && pendingPdfExport.signature===currentPdfSignature && pendingPdfExport.quoteId===activeQuoteId);
  const exportPdf = async () => {
    if (!canUseQuotation) { alert('You do not have access to Quotation Builder.'); return; }
    if (eventIssues.length || footballIssues.length) { alert([...eventIssues, ...footballIssues].join('\n')); return; }
    if (quoteType === 'project-set' && !quotationSets.some(set => (set.items || []).length)) {
      alert('Add at least one project set before exporting.');
      return;
    }
    setExporting(true);
    try {
      const payload = buildPayload();
      if ((quoteType === 'standard' || quoteType === 'athletic') && !payload.items.length) {
        alert('Add at least one complete quotation item before exporting.');
        return;
      }
      let exportQuoteId = payload.quoteId;
      if (!exportQuoteId) {
        const saved = await saveDraft({ status: 'Draft' });
        exportQuoteId = saved?.quoteId;
        if (!exportQuoteId) throw new Error('The quotation could not be assigned a Quote ID before export');
        payload.quoteId = exportQuoteId;
      }

      const signature=quotationPdfSignature(payload);
      const pending=pendingPdfExportRef.current;
      const resume=pending?.signature===signature&&pending?.quoteId===exportQuoteId&&pending?.expiresAt>Date.now()?pending:null;
      if(resume&&resume.retryAt>Date.now()){
        alert(`Google is cooling down. Retry PDF in ${Math.ceil((resume.retryAt-Date.now())/1000)} seconds. The prepared quote is saved.`);
        return;
      }
      pendingPdfExportRef.current=null;setPendingPdfExport(null);
      const j = await runQuotationPdfExport(payload, user?.username || '', body => fetchJSON(QUOTATION_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }), setExportStage,{
        resume,
        onPrepared:checkpoint=>setLastExport(current=>({...current,workingCopyUrl:checkpoint.workingCopyUrl||current?.workingCopyUrl})),
        onRateLimited:checkpoint=>{
          const saved={...checkpoint,signature,quoteId:exportQuoteId,expiresAt:resume?.expiresAt||Date.now()+25*60*1000};
          pendingPdfExportRef.current=saved;setPendingPdfExport(saved);
        }
      });

      if (!j.ok) { alert(j.error || 'Export failed'); return; }
      const url = String(j.pdfUrl || '').trim();
      if (!isHttpUrl(url)) {
        console.warn('Invalid pdfUrl from backend:', j.pdfUrl);
        alert('Exported, but the PDF link looked invalid. Check the Drive folder or the Lead’s “Quotation Link”.');
        return;
      }
      safeOpen(url);
      setLastExport({ url, name: j.pdfFileName, workingCopyUrl: j.workingCopyUrl, signature });
      pendingPdfExportRef.current=null;setPendingPdfExport(null);
      await saveDraft({ status: 'Exported', pdfUrl: url, workingCopyUrl: j.workingCopyUrl, quoteId: exportQuoteId });
      if (j.linkWarning) alert(j.linkWarning);
    } catch (e) {
      console.error(e);
      alert(e.message || 'Export failed. Your draft is still saved.');
    } finally {
      setExporting(false);
      setExportStage('');
    }
  };

  if (adminOpen && user?.role === 'Admin') {
    return <QuotationAdmin user={user} onClose={() => setAdminOpen(false)} />;
  }

  if (!canUseQuotation) {
    return (
      <Box sx={{ p: 3, fontFamily: 'Montserrat, sans-serif' }}>
        <Typography variant="h6" fontWeight={600}>You don’t have access to Quotation Builder.</Typography>
        <Typography variant="body2">Please contact your admin.</Typography>
      </Box>
    );
  }

  return (
    <Box sx={{ minHeight: '100vh', p: { xs: 1.5, md: 3 }, bgcolor: '#f6f8fb', fontFamily: 'Montserrat, sans-serif' }}>
      <Box sx={{
        mb: 2.5,
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: { xs: 'flex-start', md: 'center' },
        gap: 2,
        flexDirection: { xs: 'column', md: 'row' }
      }}>
        <Box>
          <Typography variant="h5" sx={{ fontFamily: 'Montserrat, sans-serif', fontWeight: 800, color: '#0f172a' }}>
            Build Quote
          </Typography>
          <Typography variant="body2" sx={{ color: '#64748b', mt: 0.5 }}>
            {quoteType === 'athletic'
              ? 'Configuration-driven athletic track estimate and automatic BOQ'
              : quoteType === 'project-set'
                ? `${quotationSets.length} project sets with ${quotationSets.reduce((sum, set) => sum + (set.items || []).length, 0)} editable line items`
              : `${rows.filter(r => r.category && r.subCategory && r.itemCode).length} line items ready for export`}
          </Typography>
        </Box>
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          {user?.role === 'Admin' && <Button variant="outlined" onClick={() => setAdminOpen(true)} sx={{ borderRadius: 1.5 }}>Manage Quote Data</Button>}
          <Tooltip title="Reload Equipment BD and quote configuration without clearing the draft">
            <span><IconButton aria-label="Refresh quotation catalogue" disabled={catalogLoading} onClick={() => setCatalogRevision(value => value + 1)} sx={{ border: '1px solid #cbd5e1', borderRadius: 1.5 }}><RefreshIcon /></IconButton></span>
          </Tooltip>
          <Tooltip title="Open saved quotation revisions"><Button variant="outlined" startIcon={<FolderOpen />} onClick={() => { setDraftOpenError(''); setDraftsOpen(true); }} sx={{ borderRadius: 1.5 }}>Saved Quotes</Button></Tooltip>
          <Tooltip title="Save a new quotation revision"><Button variant="outlined" startIcon={<SaveOutlined />} onClick={saveDraftFromToolbar} disabled={savingDraft || exporting} sx={{ borderRadius: 1.5 }}>{savingDraft ? 'Saving…' : 'Save Draft'}</Button></Tooltip>
          <FormControl size="small" sx={{ minWidth: 230, ...fieldSx }}>
            <InputLabel>Quotation Type</InputLabel>
            <Select value={quoteType} label="Quotation Type" onChange={e => handleQuoteTypeChange(e.target.value)} sx={selectSx}>
              <MenuItem value="athletic">Athletic Track / Automatic BOQ</MenuItem>
              <MenuItem value="project-set">Project BOQ / Multiple Sets</MenuItem>
              <MenuItem value="standard">Standard Sports / Equipment</MenuItem>
            </Select>
          </FormControl>
          {lastExport && isHttpUrl(lastExport.url) && !matchingPdf && (
            <Button variant="outlined" onClick={() => safeOpen(lastExport.url)} sx={{ borderRadius: 1.5 }}>
              Open Previous PDF
            </Button>
          )}
          {matchingPdf && (
            <Button variant="outlined" onClick={exportPdf} disabled={exporting || savingDraft} sx={{borderRadius:1.5}}>
              {resumablePdf?'Retry PDF':'Regenerate PDF'}
            </Button>
          )}
          {lastExport && isHttpUrl(lastExport.workingCopyUrl) && (
            <Button variant="outlined" onClick={() => safeOpen(lastExport.workingCopyUrl)} sx={{ borderRadius: 1.5 }}>
              Open Working Quote
            </Button>
          )}
          {quoteType === 'project-set' && (
            <Button variant="outlined" startIcon={<DownloadOutlined />} onClick={exportSetExcel} disabled={exporting}
              sx={{ borderRadius: 1.5 }}>
              Export Excel
            </Button>
          )}
          <Button variant="contained" onClick={matchingPdf?()=>safeOpen(lastExport.url):exportPdf} disabled={exporting || savingDraft}
            sx={{ borderRadius: 1.5, px: 2.5, bgcolor: '#2563eb', '&:hover': { bgcolor: '#1d4ed8' } }}>
            {exporting ? exportStage || 'Exporting...' : matchingPdf ? 'Open PDF' : resumablePdf ? 'Retry PDF' : 'Export PDF'}
          </Button>
        </Box>
      </Box>

      {draftFeedback && <Alert severity={draftFeedback.severity} onClose={() => setDraftFeedback(null)} sx={{ mb: 1.5 }}>{draftFeedback.text}</Alert>}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mb: 1.5 }}>
        {[['1. Quote details', quoteDetailsRef], ['2. Items', itemsRef], ['3. Preview', previewRef]].map(([label, ref]) =>
          <Button key={label} size="small" variant="outlined" onClick={() => ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>{label}</Button>)}
      </Box>
      <Paper sx={{ ...panelSx, p: 0, mb: 2.5, overflow: 'hidden' }}>
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2, px: 2, py: 1.25 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: 1.5, md: 3 }, flexWrap: 'wrap', minWidth: 0 }}>
            <Typography sx={{ ...sectionTitleSx, mb: 0 }}>Quote Summary</Typography>
            {quoteType === 'standard' ? <>
              <Typography sx={{ fontSize: '0.82rem', color: '#64748b' }}>Subtotal <strong style={{ color: '#0f172a' }}>₹{money(totals.subTotal)}</strong></Typography>
              <Typography sx={{ fontSize: '0.82rem', color: '#64748b' }}>GST <strong style={{ color: '#0f172a' }}>₹{money(totals.equipmentGst + totals.nonEquipmentGst + totals.freightInstallGst)}</strong></Typography>
              <Box sx={{ px: 1.5, py: 0.7, bgcolor: '#0f172a', color: '#fff', borderRadius: 1.25 }}><Typography sx={{ fontSize: '0.82rem', fontWeight: 800 }}>Grand Total ₹{money(totals.grand)}</Typography></Box>
            </> : quoteType === 'project-set' ? <>
              <Typography sx={{ fontSize: '0.82rem', color: '#64748b' }}>Subtotal <strong style={{ color: '#0f172a' }}>₹{money(projectSetTotals.subtotal)}</strong></Typography>
              <Typography sx={{ fontSize: '0.82rem', color: '#64748b' }}>GST <strong style={{ color: '#0f172a' }}>₹{money(projectSetTotals.gst)}</strong></Typography>
              <Box sx={{ px: 1.5, py: 0.7, bgcolor: '#0f172a', color: '#fff', borderRadius: 1.25 }}><Typography sx={{ fontSize: '0.82rem', fontWeight: 800 }}>Grand Total ₹{money(projectSetTotals.grand)}</Typography></Box>
            </> : <>
              <Typography sx={{ fontSize: '0.82rem', color: '#64748b' }}>{athletic.preset}</Typography>
              <Typography sx={{ fontSize: '0.82rem', color: '#64748b' }}>Quoted Area <strong style={{ color: '#0f172a' }}>{quotedSurfaceArea ? `${quotedSurfaceArea.toLocaleString('en-IN', { maximumFractionDigits: 2 })} sqm` : 'Waiting for dimensions'}</strong></Typography>
              <Box sx={{ px: 1.5, py: 0.7, bgcolor: '#0f172a', color: '#fff', borderRadius: 1.25 }}><Typography sx={{ fontSize: '0.82rem', fontWeight: 800 }}>Grand Total ₹{money(athleticTotals.grand)}</Typography></Box>
            </>}
          </Box>
          <Button size="small" endIcon={summaryExpanded ? <ExpandLess /> : <ExpandMore />} onClick={() => setSummaryExpanded(value => !value)} sx={{ whiteSpace: 'nowrap' }}>
            {summaryExpanded ? 'Hide details' : 'View details'}
          </Button>
        </Box>
        {summaryExpanded && <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4, minmax(0, 1fr))' }, gap: 0, borderTop: '1px solid #e2e8f0', bgcolor: '#f8fafc' }}>
          {(quoteType === 'standard' ? [
            ['Equipment', `₹${money(totals.equipment)}`], ['Non Equipment', `₹${money(totals.nonEquipment)}`],
            ['Discounts', `-₹${money(totals.equipmentDiscount + totals.nonEquipmentDiscount)}`],
            ['Freight + Installation', `₹${money(totals.freight + totals.installation)}`]
          ] : quoteType === 'project-set' ? [
            ['Sets', quotationSets.length],
            ['Items', quotationSets.reduce((sum, set) => sum + (set.items || []).length, 0)],
            ['GST', `${setGstPct || 0}%`],
            ['Grand Total', `₹${money(projectSetTotals.grand)}`]
          ] : [
            ['Surface System', athletic.surfaceSystem], ['Area Method', athletic.areaMethod],
            ['Civil / Drainage', `${athletic.civilWorks} / ${athletic.drainageWorks}`],
            ['GST / Discount', `${athletic.gstPct || 0}% / ${athletic.discountPct || 0}%`]
          ]).map(([label, value]) => <Box key={label} sx={{ px: 2, py: 1.25, borderRight: '1px solid #e2e8f0' }}>
            <Typography sx={{ fontSize: '0.68rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 700 }}>{label}</Typography>
            <Typography sx={{ mt: 0.25, fontSize: '0.86rem', fontWeight: 800, color: '#0f172a' }}>{value}</Typography>
          </Box>)}
        </Box>}
      </Paper>

      <Grid container spacing={2.5} alignItems="flex-start">
        <Grid item xs={12}>
          <Paper ref={quoteDetailsRef} sx={{ ...panelSx, mb: 2.5, scrollMarginTop: 16 }}>
            <Typography sx={sectionTitleSx}>Quote Details</Typography>
            <Grid container spacing={1.5}>
              <Grid item xs={12} md={6}>
                <TextField fullWidth size="small" label="Quote Title / File Name" value={meta.quotationTitle}
                  onChange={e => setMeta(m => ({ ...m, quotationTitle: e.target.value }))} sx={fieldSx} />
              </Grid>
              <Grid item xs={12} md={6}>
                <Autocomplete
                  fullWidth
                  autoHighlight
                  openOnFocus
                  options={sortQuotationOptions(leadOptions, option => normalizeQuotationLead(option).company || normalizeQuotationLead(option).contactName || normalizeQuotationLead(option).display)}
                  value={selectedLead}
                  loading={leadLookupLoading}
                  filterOptions={(options, state) => filterQuotationLeads(options, state.inputValue)}
                  getOptionLabel={option => normalizeQuotationLead(option).display}
                  isOptionEqualToValue={(option, value) => quotationLeadKey(option) === quotationLeadKey(value)}
                  onChange={(event, value) => handleLeadSelection(value)}
                  noOptionsText={leadLookupError || 'No matching leads'}
                  loadingText="Loading leads..."
                  renderOption={(props, option) => {
                    const lead = normalizeQuotationLead(option);
                    const { key, ...optionProps } = props;
                    return <Box component="li" key={quotationLeadKey(lead) + ':' + (leadOptions.indexOf(option) >= 0 ? leadOptions.indexOf(option) : key)} {...optionProps} sx={{ display: 'block !important', py: 1 }}>
                      <Typography sx={{ fontSize: '0.82rem', fontWeight: 700, color: '#1e293b' }}>{lead.company || lead.contactName}</Typography>
                      <Typography sx={{ mt: 0.2, fontSize: '0.7rem', color: '#64748b' }}>
                        {[lead.contactName !== lead.company ? lead.contactName : '', lead.mobile, lead.leadId, lead.leadSourceName].filter(Boolean).join(' | ')}
                      </Typography>
                    </Box>;
                  }}
                  renderInput={params => <TextField {...params} size="small" label="Attach to Lead" error={Boolean(leadLookupError)} helperText={leadLookupError || 'Search company, contact, mobile, email or Lead ID'} sx={fieldSx} />}
                />
              </Grid>
              <Grid item xs={12}>
                <Typography variant="caption" color={attachLead && !quotationContactEmail(meta) ? 'error' : 'text.secondary'}>
                  Quotation email: {quotationContactEmail(meta) || 'Lead owner email unavailable. Verify the lead owner in CRM Login or select a different lead.'}
                </Typography>
              </Grid>
              <Grid item xs={12} md={6}>
                <TextField fullWidth size="small" label="Client Name" value={meta.clientName}
                  onChange={e => setMeta(m => ({ ...m, clientName: e.target.value }))} sx={fieldSx} />
              </Grid>
              <Grid item xs={12} md={6}>
                <TextField fullWidth size="small" label="Project Name" value={meta.projectName}
                  onChange={e => setMeta(m => ({ ...m, projectName: e.target.value }))} sx={fieldSx} />
              </Grid>
              <Grid item xs={12}>
                <Button size="small" endIcon={moreQuoteDetails ? <ExpandLess /> : <ExpandMore />} onClick={() => setMoreQuoteDetails(value => !value)} aria-expanded={moreQuoteDetails}>{moreQuoteDetails ? 'Hide additional details' : 'Additional details, terms and PDF layout'}</Button>
              </Grid>
              <Grid item xs={12} sx={{ pt: moreQuoteDetails ? undefined : '0 !important' }}>
                <Collapse in={moreQuoteDetails}>
                  <Grid container spacing={1.5} sx={{ pt: 0.5 }}>
              <Grid item xs={12} md={6}>
                <TextField fullWidth size="small" type="email" label="Client Email ID" value={meta.clientEmail}
                  onChange={e => setMeta(m => ({ ...m, clientEmail: e.target.value }))} sx={fieldSx} />
              </Grid>
              <Grid item xs={12} md={6}>
                <TextField fullWidth size="small" label="Quotation No." value={meta.quotationNo}
                  onChange={e => setMeta(m => ({ ...m, quotationNo: e.target.value }))} sx={fieldSx} />
              </Grid>
              <Grid item xs={12} md={6}>
                <TextField fullWidth size="small" type="date" label="Date" InputLabelProps={{ shrink: true }}
                  value={meta.dateISO} onChange={e => setMeta(m => ({ ...m, dateISO: e.target.value }))} sx={fieldSx} />
              </Grid>
              <Grid item xs={12} md={6}>
                <TextField fullWidth size="small" type="email" label="Quotation Generated By" value={meta.preparedBy}
                  onChange={e => setMeta(m => ({ ...m, preparedBy: e.target.value, preparedByEdited: true }))} sx={fieldSx} />
              </Grid>
              <Grid item xs={12} md={6}>
                <FormControl fullWidth size="small" sx={fieldSx}>
                  <InputLabel>Terms Type</InputLabel>
                  <Select value={meta.tcType} label="Terms Type" onChange={e => setMeta(m => ({ ...m, tcType: e.target.value }))} sx={selectSx}>
                    {tcOptions.map(t => <MenuItem key={t} value={t}>{t}</MenuItem>)}
                  </Select>
                </FormControl>
                <Typography sx={{ mt: 0.5, px: 0.5, fontSize: '0.68rem', color: selectedTerms.length ? '#64748b' : '#b45309' }}>
                  {selectedTerms.length ? `${selectedTerms.length} ${meta.tcType} terms loaded` : `No ${meta.tcType} terms were found`}
                </Typography>
              </Grid>
              <Grid item xs={12} md={6}>
                <TextField fullWidth size="small" label="Client GST Number" value={meta.clientGstNumber}
                  onChange={e => setMeta(m => ({ ...m, clientGstNumber: e.target.value }))} sx={fieldSx} />
              </Grid>
              <Grid item xs={12} md={6}>
                <FormControl fullWidth size="small" sx={fieldSx}>
                  <InputLabel>PDF Layout</InputLabel>
                  <Select value={meta.layout} label="PDF Layout" onChange={e => setMeta(m => ({ ...m, layout: e.target.value }))} sx={selectSx}>
                    <MenuItem value="landscape">Landscape</MenuItem>
                    <MenuItem value="portrait">Portrait</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
              <Grid item xs={12} md={6}>
                <TextField fullWidth size="small" label="Client Billing Address" value={meta.clientBillingAddress}
                  onChange={e => setMeta(m => ({ ...m, clientBillingAddress: e.target.value }))} sx={fieldSx} />
              </Grid>
              <Grid item xs={12} md={6}>
                <TextField fullWidth size="small" label="Notes" value={meta.notes}
                  onChange={e => setMeta(m => ({ ...m, notes: e.target.value }))} sx={fieldSx} />
              </Grid>
                  </Grid>
                </Collapse>
              </Grid>
            </Grid>
          </Paper>

          <QuotationDrawingField drawing={meta.drawing} onSelect={()=>setDrawingPickerOpen(true)} onRemove={()=>setMeta(current=>({...current,drawing:null}))}/>
          {quoteType === 'standard' && <Paper sx={{ ...panelSx, mb: 2.5 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}><Typography sx={{ ...sectionTitleSx, mb: 0 }}>Pricing Controls</Typography><Button size="small" endIcon={pricingExpanded ? <ExpandLess /> : <ExpandMore />} onClick={() => setPricingExpanded(value => !value)} aria-expanded={pricingExpanded}>{pricingExpanded ? 'Hide pricing' : 'Edit freight, discounts and GST'}</Button></Box>
            <Collapse in={pricingExpanded}><Grid container spacing={1.5} sx={{ mt: 0.5 }}>
              {commercialSettings.freight?.enabled !== false && commercialSettings.freight?.mode !== 'all' && <Grid item xs={12} md={6}>
                <TextField fullWidth size="small" multiline minRows={2} label="Additional freight — amount or conditions" value={pricing.freightAmount}
                  placeholder="Example: Transportation to client’s scope, or ₹ 2,500"
                  helperText="Only a standalone numeric amount is charged." onChange={e => setPricing(p => ({ ...p, freightAmount: e.target.value }))} sx={fieldSx} />
              </Grid>}
              {commercialSettings.installation?.enabled !== false && commercialSettings.installation?.mode !== 'all' && <Grid item xs={12} md={6}>
                <TextField fullWidth size="small" multiline minRows={2} label="Additional installation — amount or conditions" value={pricing.installationAmount}
                  placeholder="Example: Included, or ₹ 2,500" helperText="Only a standalone numeric amount is charged."
                  onChange={e => setPricing(p => ({ ...p, installationAmount: e.target.value }))} sx={fieldSx} />
              </Grid>}
              <Grid item xs={6} md={12 / 7}>
                <TextField fullWidth size="small" type="number" label="Equipment Discount %" value={pricing.equipmentDiscountPct}
                  onChange={e => setPricing(p => ({ ...p, equipmentDiscountPct: e.target.value }))} sx={fieldSx} />
              </Grid>
              <Grid item xs={6} md={12 / 7}>
                <TextField fullWidth size="small" type="number" label="Non Equipment Discount %" value={pricing.nonEquipmentDiscountPct}
                  onChange={e => setPricing(p => ({ ...p, nonEquipmentDiscountPct: e.target.value }))} sx={fieldSx} />
              </Grid>
              {[
                ['equipmentGstPct', 'GST Equipment'],
                ['nonEquipmentGstPct', 'GST Non Equipment'],
                ['freightInstallGstPct', 'GST Freight + Installation']
              ].map(([key, label]) => (
                <Grid item xs={6} md={12 / 7} key={key}>
                  <FormControl fullWidth size="small" sx={fieldSx}>
                    <InputLabel>{label}</InputLabel>
                    <Select value={pricing[key]} label={label}
                      onChange={e => setPricing(p => ({ ...p, [key]: e.target.value }))}
                      sx={selectSx}>
                      {GST_RATE_OPTIONS.map(rate => <MenuItem key={rate} value={rate}>{rate}%</MenuItem>)}
                    </Select>
                  </FormControl>
                </Grid>
              ))}
            </Grid></Collapse>
          </Paper>}

          {quoteType === 'project-set' && <Box ref={itemsRef} sx={{ mb: 2.5, scrollMarginTop: 16 }}>
            <QuotationSetBuilder
              sets={quotationSets}
              onChange={setQuotationSets}
              gstPct={setGstPct}
              onGstChange={setSetGstPct}
              onDownloadExcel={exportSetExcel}
              catalog={catalog}
            />
          </Box>}

          {quoteType === 'project-set' && <Box ref={previewRef} sx={{ scrollMarginTop: 16 }}><CompactPreviewFrame layout={meta.layout}>
              <QuotationSheetPreview
                meta={meta}
                sets={quotationSets}
                gstPct={setGstPct}
                terms={selectedTerms}
                termsType={meta.tcType}
                termTypes={tcOptions}
                onTermsTypeChange={value => setMeta(current => ({ ...current, tcType: value }))}
                onTermChange={changeTerm}
                onTermAdd={addTerm}
                onTermRemove={removeTerm}
                onTermsReset={resetTerms}
              />
          </CompactPreviewFrame></Box>}

          {quoteType === 'athletic' && (
            <Paper sx={{ ...panelSx, mb: 2.5 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap', mb: 1.5 }}>
                <Typography sx={{ ...sectionTitleSx, mb: 0 }}>Athletic Track Configuration</Typography>
              </Box>
              <Grid container spacing={1.5}>
                {[
                  ['surfaceSystem', 'Surface System', catalog?.lists?.['Track Systems'] || []],
                  ['areaMethod', 'Area Calculation Method', catalog?.lists?.['Area Calculation Methods'] || []],
                  ['civilWorks', 'Civil Base Works', catalog?.lists?.['Yes / No'] || ['Yes', 'No']],
                  ['drainageWorks', 'Drainage Works', catalog?.lists?.['Yes / No'] || ['Yes', 'No']],
                  ['trackEquipment', 'Track Equipment', catalog?.lists?.['Yes / No'] || ['Yes', 'No']],
                  ['installation', 'Installation', catalog?.lists?.Installation || ['Inclusive', 'Extra']],
                ].map(([key, label, options]) => (
                  <Grid item xs={12} md={6} key={key}>
                    <FormControl fullWidth size="medium" sx={fieldSx}>
                      <InputLabel>{label}</InputLabel>
                      <Select value={athletic[key]} label={label} onChange={e => setAthletic(a => ({ ...a, [key]: e.target.value }))} sx={selectSx}>
                        {sortQuotationOptions(options).map(value => <MenuItem key={value} value={value}>{value}</MenuItem>)}
                      </Select>
                    </FormControl>
                  </Grid>
                ))}
                <Grid item xs={12} md={6} sx={{ order: -1 }}>
                  <FormControl fullWidth size="medium" sx={fieldSx}>
                    <InputLabel>Preset / Benchmark</InputLabel>
                    <Select value={athletic.preset} label="Preset / Benchmark" onChange={e => handleAthleticPreset(e.target.value)} sx={selectSx}>
                      {sortQuotationOptions(catalog?.lists?.['Preset / Benchmark'] || []).map(value => <MenuItem key={value} value={value}>{value}</MenuItem>)}
                    </Select>
                  </FormControl>
                </Grid>
                {[
                  ['lengthPerimeter', 'Length / Perimeter (m)'], ['breadth', 'Breadth (m)'],
                  ['laneWidth', 'Lane Width (m)'], ['laneQuantity', 'Lane Quantity'],
                  ['manualArea', 'Manual Surveyed Area (sqm)'],
                  ['gstPct', 'GST %'], ['discountPct', 'Discount %'],
                  ['freightAmount', 'Freight / Mobilisation'], ['installationAmount', 'Installation Charge'], ['certificationAmount', 'Line Marking / Class II Certification'],
                  ['validityDays', 'Validity (days)'],
                ].filter(([key]) => !['freightAmount', 'installationAmount'].includes(key) || (athleticCommercialSettings[key.replace('Amount', '')]?.mode !== 'all' && athleticCommercialSettings[key.replace('Amount', '')]?.enabled !== false)).map(([key, label]) => (
                  <Grid item xs={12} md={6} key={key}>
                    <TextField fullWidth size="medium" type={['freightAmount', 'installationAmount'].includes(key) ? "text" : "number"} label={label} value={athletic[key]}
                      multiline={['freightAmount', 'installationAmount'].includes(key)} helperText={['freightAmount', 'installationAmount'].includes(key) ? "Enter an amount or written condition; only numeric amounts are charged." : undefined}
                      onChange={e => setAthletic(a => ({ ...a, [key]: e.target.value }))} sx={fieldSx} />
                  </Grid>
                ))}
                <Grid item xs={12} md={6}>
                  <TextField fullWidth size="medium" type="number" label="Drain / Edge Perimeter (rmt)" value={athletic.drainPerimeter === '' || athletic.drainPerimeter === undefined ? effectiveDrainPerimeter || '' : athletic.drainPerimeter}
                    onChange={e => setAthletic(current => ({ ...current, drainPerimeter: e.target.value }))}
                    helperText={athletic.drainPerimeter === '' || athletic.drainPerimeter === undefined ? 'Auto-populated from the selected preset. Edit to override.' : 'Manual override. Clear to restore the preset perimeter.'}
                    inputProps={{ min: 0, step: 'any' }} sx={fieldSx} />
                </Grid>
                <Grid item xs={12} md={6}>
                  <TextField fullWidth size="medium" type="number" label="Calculated / Quoted Surface Area (sqm)" value={athletic.quotedSurfaceArea === '' || athletic.quotedSurfaceArea === undefined ? athleticArea || '' : athletic.quotedSurfaceArea}
                    onChange={e => setAthletic(current => ({ ...current, quotedSurfaceArea: e.target.value }))}
                    helperText={athletic.quotedSurfaceArea === '' || athletic.quotedSurfaceArea === undefined ? 'Auto-populated from the selected preset. Edit to override.' : `Manual override. Clear to restore calculated area${athleticArea ? ` (${athleticArea.toLocaleString('en-IN', { maximumFractionDigits: 2 })} sqm)` : ''}.`}
                    inputProps={{ min: 0, step: 'any' }} sx={fieldSx} />
                </Grid>
                <Grid item xs={12}>
                  <Box sx={{ border: '1px solid #dbe3ef', borderRadius: 2, p: 1.5 }}>
                    <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 1 }}>
                      <FormControlLabel control={<Switch checked={athletic.footballField === 'Yes'} disabled={athletic.footballField !== 'Yes' && (catalogLoading || Boolean(catalogError))} onChange={(_, checked) => {
                        if (checked) applyFootballDefaults();
                        else removeFootballDefaults();
                      }} />} label="Include Football Field Items" />
                      <Typography variant="body2" color="text.secondary">{footballDefaultCount} defaults in Athletic Rate Library</Typography>
                      {athletic.footballField === 'Yes' && <Button size="small" disabled={catalogLoading || Boolean(catalogError)} onClick={applyFootballDefaults}>Apply football defaults</Button>}
                    </Box>
                    {athletic.footballField === 'Yes' && <Grid container spacing={1.5} sx={{ mt: .5 }}>
                      {[[ 'footballLength', 'Football length (m)' ], ['footballBreadth', 'Football breadth (m)'], ['footballArea', 'Football area (sqm)'], ['footballPerimeter', 'Football perimeter / drain length (m)']].map(([key, label]) => {
                        const automatic = key === 'footballArea' ? football.area : key === 'footballPerimeter' ? football.perimeter : '';
                        return <Grid item xs={12} sm={6} key={key}><TextField fullWidth size="medium" type="number" label={label} value={athletic[key] ?? ''}
                          placeholder={automatic > 0 ? String(automatic) : undefined} inputProps={{ min: 0, step: 'any' }}
                          helperText={key === 'footballArea' || key === 'footballPerimeter' ? (automatic > 0 ? `Effective: ${quotationQuantityInput(automatic)}. Leave blank to calculate from length and breadth.` : 'Enter surveyed value or fill length and breadth.') : undefined}
                          onChange={event => setAthletic(current => ({ ...current, [key]: event.target.value }))} sx={fieldSx}/></Grid>;
                      })}
                    </Grid>}
                  </Box>
                </Grid>
                <Grid item xs={12}>
                  <TextField fullWidth size="medium" label="Payment Terms" value={athletic.paymentTerms}
                    onChange={e => setAthletic(a => ({ ...a, paymentTerms: e.target.value }))} sx={fieldSx} />
                </Grid>
              </Grid>
            </Paper>
          )}

          {quoteType === 'athletic' && <Paper sx={{ ...panelSx, mb: 2 }}>
            <Button size="small" endIcon={layoutExpanded ? <ExpandLess /> : <ExpandMore />} onClick={() => setLayoutExpanded(value => !value)} aria-expanded={layoutExpanded}>{layoutExpanded ? 'Hide track drawing' : 'View / edit track geometry drawing'}</Button>
            <Collapse in={layoutExpanded}><AthleticLayoutPreview config={athletic} presets={catalog?.presets || []} quotedArea={quotedSurfaceArea} onChange={patch => setAthletic(current => ({ ...current, ...patch }))} /></Collapse>
          </Paper>}
          {quoteType === 'athletic' && <AthleticFieldEventBuilder selections={athletic.fieldEvents || {}} issues={eventIssues} catalog={catalog || {}}
            onChange={fieldEvents => {
              setExcludedAthleticLibraryKeys(current => current.filter(key => !key.startsWith('field-event:')));
              setAthletic(current => ({ ...current, fieldEvents }));
            }} />}
          {(quoteType === 'standard' || quoteType === 'athletic') && <Paper ref={itemsRef} sx={{ ...panelSx, p: 0, overflow: 'hidden', mb: 2.5, scrollMarginTop: 16 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.5, gap: 1 }}>
              <Box sx={{ px: 2, pt: 2 }}>
                <Typography sx={{ ...sectionTitleSx, mb: 0 }}>{quoteType === 'athletic' ? 'Athletic Quotation Items' : 'Quotation Items'}</Typography>
                <Typography sx={{ mt: 0.5, fontSize: '0.75rem', color: '#64748b' }}>
                  {quoteType === 'athletic'
                    ? manageAthleticDefaults ? `${rows.filter(row => row.source === 'rate-library').length} enabled defaults from the Athletic Rate Library. Rates and calculations follow Administration; quotation overrides stay local.` : 'Saved rates and quantities retained. Add missing defaults or choose individual library items without repricing existing lines.'
                    : 'Dropdowns and item details are supplied by Equipment BD.'}
                </Typography>
              </Box>
              <Button size="small" endIcon={quoteOptionsOpen ? <ExpandLess /> : <ExpandMore />} onClick={() => setQuoteOptionsOpen(value => !value)} aria-expanded={quoteOptionsOpen} sx={{ mr: 2, mt: 2, whiteSpace: 'nowrap' }}>Options</Button>
            </Box>
            {quoteType === 'athletic' && !manageAthleticDefaults && !catalogLoading && !catalogError && availableMissingDefaults.length>0 && <Box sx={{px:2,pb:1.5}}>
              <Alert severity="info" action={<Button color="inherit" size="small" onClick={addMissingDefaults}>Add missing defaults ({availableMissingDefaults.length})</Button>}>New applicable defaults are available. Existing quote items and rates will stay unchanged.</Alert>
            </Box>}
            {quoteType==='athletic'&&!manageAthleticDefaults&&!catalogLoading&&!catalogError&&missingSelectedRates.length>0&&<Box sx={{px:2,pb:1.5}}>
              <Alert severity="warning" action={<Button color="inherit" size="small" onClick={restoreMissingSelectedRates}>Restore selected items ({missingSelectedRates.length})</Button>}>These selected rates were missing from the saved quotation. Restore them from the current library for your review.</Alert>
            </Box>}
            <Collapse in={quoteOptionsOpen}>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1, mx: 2, mb: 1.5, p: 1, bgcolor: '#f8fafc', borderRadius: 1.5 }}>
                {quoteType === 'athletic' && <Button size="small" startIcon={<MenuBookOutlined />} onClick={() => setSpecificationReferenceOpen(true)}>Specification Reference</Button>}
                {quoteType === 'athletic' && <Button size="small" startIcon={<RestartAlt />} onClick={restoreAthleticDefaults} disabled={catalogLoading||Boolean(catalogError)}>Reload defaults and current rates</Button>}
                <FormControlLabel sx={{ ml: 0, mr: 0 }} control={<Switch size="small" checked={detailedTable} onChange={event => setDetailedTable(event.target.checked)} />} label="Detailed table" />
                <Button size="small" startIcon={<AddCircleOutline />} onClick={addRow}>Blank line</Button>
              </Box>
            </Collapse>
            <Box sx={{ px: 2, pb: 2 }}>
              <QuotationCatalogPicker options={catalogOptions} onSelect={quickAddItem} add disabled={catalogLoading}
                label="Quick add item from Equipment BD" sx={fieldSx} />

            </Box>
            {quoteType === 'athletic' && athletic.footballField === 'Yes' && !catalogLoading && !catalogError && !baseRateLibrary.some(row => isFootballFieldScope(row.Scope)) &&
              <Alert severity="info" sx={{ mx: 2, mb: 2 }}>No Football Field rates have been configured. Add them in the Athletic Rate Library.</Alert>}
            {quoteType === 'athletic' && footballIssues.length > 0 && <Alert severity="warning" sx={{ mx: 2, mb: 2 }}>
              Football items need review before export: {footballIssues.join(' ')}
            </Alert>}
            {quoteType === 'athletic' && optionalRates.length > 0 && <Box sx={{ px: 2, pb: 2 }}>
              <Autocomplete multiple disableCloseOnSelect size="small" disabled={catalogLoading||Boolean(catalogError)} options={sortQuotationOptions(optionalRates, option => `${option.scope} — ${option.label}`)}
                value={optionalRates.filter(option => (athletic.optionalRateKeys || []).includes(option.key) && !excludedAthleticLibraryKeys.includes(option.key))}
                isOptionEqualToValue={(option, value) => option.key === value.key}
                getOptionLabel={option => `${option.scope} — ${option.label}${option.standard ? " (standard)" : ""}`}
                onChange={(_, selected) => {
                  const keys = selected.map(option => option.key);
                  const nextKeys = [...new Set([...(athletic.optionalRateKeys || []).filter(key => !optionalRates.some(option => option.key === key)), ...keys])];
                  const nextConfig = { ...athletic, optionalRateKeys: nextKeys };
                  setExcludedAthleticLibraryKeys(current => current.filter(key => !keys.includes(key)));
                  setAthletic(nextConfig);
                  if (!manageAthleticDefaults && catalog?.rateLibrary) {
                    // An explicit selection applies across the entire Athletic
                    // library, not just football. Preserve every other saved row.
                    const visibleKeys=new Set(optionalRates.map(option=>option.key));
                    const removed=(athletic.optionalRateKeys||[]).filter(key=>visibleKeys.has(key)&&!keys.includes(key));
                    const generated=buildAthleticDefaultRows(baseRateLibrary,nextConfig,athleticContext,catalog);
                    setAthleticRows(current=>reconcileSelectedAthleticRows(current,generated,removed,keys));
                  }
                }}
                renderInput={params => <TextField {...params} label="Add rate library items (standard / non-standard)" placeholder="Search individual items" helperText="Select individual rates without enabling every item in their scope. Football requires football field selection." />} />
            </Box>}
            {catalogLoading && <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 2, pb: 2 }}><CircularProgress size={16} /><Typography variant="body2">Loading Equipment BD…</Typography></Box>}
            {catalogError && <Alert severity="error" sx={{ mx: 2, mb: 2 }}>{catalogError}</Alert>}
            <Collapse in={quoteOptionsOpen}>            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 2, px: 2, pb: 2 }}>
              {['freight', 'installation'].map(field => {
                const setting = activeCommercialSettings[field] || {};
                const label = field === 'freight' ? 'Freight' : 'Installation';
                const update = patch => setActiveCommercialSettings(current => ({ ...current, [field]: { ...current[field], ...patch } }));
                const chargeKey = field + 'Amount';
                const previousGlobal = quoteType === 'athletic' ? athletic[chargeKey] : pricing[chargeKey];
                const clearPreviousGlobal = () => quoteType === 'athletic' ? setAthletic(current => ({ ...current, [chargeKey]: '' })) : setPricing(current => ({ ...current, [chargeKey]: '' }));
                return <Box key={field} sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                  <FormControlLabel label={label} control={<Switch checked={setting.enabled !== false} onChange={event => update({ enabled: event.target.checked })} />} />
                  <TextField select size="small" label={`${label} mode`} value={setting.mode || 'per-item'} disabled={setting.enabled === false} onChange={event => update({ mode: event.target.value })} sx={{ minWidth: 150 }}>
                    <MenuItem value="all">All items</MenuItem><MenuItem value="per-item">Per item</MenuItem>
                  </TextField>
                  {setting.mode === 'all' && <Box sx={{ minWidth: 180, flex: 1 }}><QuotationChargeField label={`${label} for all items`} allItems disabled={setting.enabled === false} value={allItemsChargeValue(setting, previousGlobal)} onChange={value => { update({ totalValue: value }); clearPreviousGlobal(); }} sx={fieldSx} /></Box>}
                </Box>;
              })}
            </Box>
</Collapse>
            {quoteType === 'athletic' && !catalogLoading && !catalogError && manageAthleticDefaults
              && !generatedAthleticDefaults.some(row => String(row.scope).trim().toLowerCase() === 'surface') && (
              <Alert severity="warning" sx={{ mx: 2, mb: 2 }}>
                No enabled Surface default is configured for {athletic.surfaceSystem}. Enable the required row in Quotation Administration or add the item manually.
              </Alert>
            )}
            {!catalogLoading && !catalogError && !(catalog?.categories || []).length && (
              <Alert severity="warning" sx={{ mx: 2, mb: 2 }}>Equipment BD loaded, but no Category, Sub Category and Item Code records were found.</Alert>
            )}
            {!detailedTable ? <Box sx={{ mx: { xs: 1, sm: 2 }, mb: 2, border: '1px solid #dbe3ef', borderRadius: 2, overflow: 'hidden' }}>
              {!rows.length && <Typography color="text.secondary" variant="body2" sx={{ p: 2 }}>Search above to add your first item.</Typography>}
              {rows.map((r, i) => {
                const lineRate = toNumber(r.rateOverride != null && r.rateOverride !== '' ? r.rateOverride : r.rate);
                const specification = quoteType === 'athletic' ? athleticSpecificationDetails(r) : null;
                const chosen = catalogOptionMap.get(quotationCatalogKey(r.category, r.subCategory, r.itemCode));
                const photo = quotationImageDisplay(r);
                const expanded = expandedLine === i;
                return <Box component="section" aria-label={`Quotation line ${i + 1}`} key={r.libraryKey || `manual-${i}`}
                  sx={{ bgcolor: '#fff', borderBottom: i === rows.length - 1 ? 0 : '1px solid #dbe3ef', p: { xs: 1, sm: 1.25 }, minWidth: 0 }}>
                  <Box className="quotation-simple-line">
                    <Box sx={{ minWidth: 0, gridArea: 'item', display: 'flex', alignItems: 'flex-start', gap: .75 }}>
                      <Typography variant="caption" fontWeight={700} color="text.secondary" sx={{ minWidth: 18, mt: .3 }}>{i + 1}.</Typography>
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        {r.source === 'rate-library' || r.itemCode ? <>
                          <Typography fontWeight={700} sx={{ fontSize: '.84rem', lineHeight: 1.35, overflowWrap: 'anywhere' }}>{r.libraryItem || (chosen?.title && chosen.title !== r.itemCode ? chosen.title : r.subCategory || r.itemCode)}</Typography>
                          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', overflowWrap: 'anywhere' }}>{r.source === 'rate-library' ? r.scope : [r.category, r.itemCode].filter(Boolean).join(' · ')}</Typography>
                        </> : <QuotationCatalogPicker options={catalogOptions} row={r} label={`Item ${i + 1}`} disabled={catalogLoading} onSelect={option => chooseCatalogLine(i, option)} sx={fieldSx} />}
                      </Box>
                    </Box>
                    <Box sx={{ gridArea: 'unit', minWidth: 0 }}>
                      {quoteType === 'athletic' ? <AthleticUnitField row={athleticRows[i]} quotedArea={athleticRowContext(athleticRows[i], athleticContext).area} options={[...(catalog?.lists?.Units || catalog?.lists?.Unit || []), ...(catalog?.rateLibrary || []).map(row => row.Unit).filter(Boolean)]} sx={fieldSx} onChange={converted => setAthleticRows(current => current.map((row, index) => index === i ? converted : row))} />
                        : <TextField fullWidth size="small" label="Unit" value={r.unit || ''} onChange={e => handleRowChange(i, 'unit', e.target.value)} sx={fieldSx} />}
                    </Box>
                    <Box sx={{ gridArea: 'quantity', minWidth: 0 }}>
                      <QuotationDecimalField fullWidth size="small" label="Quantity" value={r.qty} formatValue={quotationQuantityInput} onValueChange={value => handleRowChange(i, 'qty', value)} sx={fieldSx} />
                      {footballLayerField(r, i)}
                    </Box>
                    <Box sx={{ gridArea: 'rate', minWidth: 0 }}><QuotationDecimalField fullWidth size="small" label="Unit price (₹)" value={r.rateOverride != null && r.rateOverride !== '' ? r.rateOverride : (r.rate ?? '')} onValueChange={value => handleRowChange(i, 'rateOverride', value)} sx={fieldSx} /></Box>
                    <Box sx={{ gridArea: 'amount', minWidth: 0, alignSelf: 'center' }}><Typography variant="caption" color="text.secondary">Amount</Typography><Typography sx={{ fontSize: '.85rem', fontWeight: 800, overflowWrap: 'anywhere' }}>₹{money(toNumber(r.qty) * lineRate)}</Typography></Box>
                    <Tooltip title={photo ? 'Change image' : 'Add image'}><Button aria-label={photo ? 'Change image' : 'Add image'} onClick={() => openAthleticImageSelector(i)}
                      sx={{ gridArea: 'photo', minWidth: 0, px: .5, height: 44, border: '1px solid #dbe3ef', borderRadius: 1, display: 'flex', flexDirection: 'column', lineHeight: 1, fontSize: '.65rem' }}>
                      {photo ? <Box component="img" src={photo} alt="Item image" sx={{ width: 47, height: 36, objectFit: 'contain' }} /> : <><PictureInPictureAlt fontSize="small" />Photo</>}
                    </Button></Tooltip>
                    <Tooltip title="Line details"><IconButton aria-label={`More options for item ${i + 1}`} aria-expanded={expanded} onClick={() => setExpandedLine(expanded ? null : i)} sx={{ gridArea: 'more', alignSelf: 'center' }}><MoreHorizOutlined /></IconButton></Tooltip>
                  </Box>
                  {specification?.warning && <Typography color="error" variant="caption" component="div" sx={{ mt: .5 }}>{specification.warning}</Typography>}
                  <Collapse in={expanded} unmountOnExit>
                    <Box sx={{ mt: 1, p: 1.25, bgcolor: '#f8fafc', borderRadius: 1.5, display: 'grid', gap: 1.25 }}>
                      {r.source !== 'rate-library' && r.itemCode && <QuotationCatalogPicker options={catalogOptions} row={r} label="Change item" disabled={catalogLoading} onSelect={option => chooseCatalogLine(i, option)} sx={fieldSx} />}
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                        <Typography variant="body2" sx={{ flex: '1 1 160px', overflowWrap: 'anywhere' }}>{r.desc || 'No description'}</Typography>
                        <Button size="small" startIcon={<EditOutlined />} onClick={() => setDescriptionEditor({ rowIndex: i, value: r.descHtml || plainTextToHtml(r.desc) })}>Edit description</Button>
                      </Box>
                      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 145px), 1fr))', gap: 1 }}>
                        <QuotationLinePosition index={i} count={rows.length} onMove={moveRowTo} sx={fieldSx} />
                        <TextField select size="small" label="Type" value={r.itemType || 'Equipment'} onChange={e => handleRowChange(i, 'itemType', e.target.value)} sx={fieldSx}>{ITEM_TYPE_OPTIONS.map(type => <MenuItem key={type} value={type}>{type}</MenuItem>)}</TextField>
                        {showFreightColumn && <QuotationChargeField label={`Freight for item ${i + 1}`} value={r.freight} onChange={value => handleRowChange(i, 'freight', value)} sx={fieldSx} />}
                        {showInstallationColumn && <QuotationChargeField label={`Installation for item ${i + 1}`} value={r.installation} onChange={value => handleRowChange(i, 'installation', value)} sx={fieldSx} />}
                      </Box>
                      {quoteType === 'athletic' && <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
                        <Typography variant="caption">{athleticCalculationLabel(r)}{specification && r.libraryQtyDriver === 'AREA_X_FACTOR' ? ` · Library: ${specification.referenceThickness} · Current: ${specification.currentThickness}` : ''}</Typography>
                        <Button size="small" startIcon={<CalculateOutlined />} onClick={() => setCalculationEditor({ rowIndex: i, driver: r.qtyEdited ? 'MANUAL' : r.qtyDriver || 'MANUAL', factor: r.qtyEdited || !r.qtyDriver ? r.qty : r.factor })}>Calculation</Button>
                        <Button size="small" onClick={() => setVolumeCalculatorOpen({ rowIndex: i })}>SQM → CUM</Button>
                      </Box>}
                      <Button size="small" color="error" startIcon={<DeleteOutline />} onClick={() => removeRow(i)} sx={{ justifySelf: 'end' }}>Remove line</Button>
                    </Box>
                  </Collapse>
                </Box>;
              })}
            </Box> :             <TableContainer sx={{ mx: 2, mb: 2, width: 'auto', maxHeight: 470, overflowX: 'auto', overflowY: 'auto !important', border: '1px solid #dbe3ef', borderRadius: 2, scrollbarGutter: 'stable' }}>
              <Table className={quoteType === 'athletic' ? 'athletic-quotation-items' : undefined} stickyHeader size="small" sx={{ minWidth: quoteType === 'athletic' ? athleticTableMinWidth : 1520 + (showFreightColumn ? 110 : 0) + (showInstallationColumn ? 110 : 0), tableLayout: 'fixed', '& th, & td': { px: quoteType === 'athletic' ? 0.75 : 2, overflowWrap: 'anywhere' }, '& th': { bgcolor: '#f8fafc', color: '#475569', fontWeight: 800, whiteSpace: 'nowrap' }, '& tbody td': { verticalAlign: 'top !important', py: 1 } }}>
                {quoteType === 'athletic' && <colgroup>{athleticColumns.map(column => <col key={column.key} data-column={column.key} style={{ width: column.key === 'description' ? undefined : column.width }} />)}</colgroup>}
                <TableHead><TableRow>
                  <TableCell sx={{ width: quoteType === 'athletic' ? 38 : 46 }}>S.No</TableCell><TableCell sx={{ width: quoteType === 'athletic' ? 90 : 155, whiteSpace: 'normal !important' }}>Scope / Category</TableCell>
                  <TableCell sx={{ width: quoteType === 'athletic' ? 105 : 165, whiteSpace: 'normal !important' }}>System / Sub Category</TableCell><TableCell sx={{ width: 220 }}>Item / Code</TableCell>
                  <TableCell sx={{ width: quoteType === 'athletic' ? 70 : 92 }}>Image</TableCell><TableCell sx={{ width: 390 }}>Description</TableCell>
                  {quoteType !== 'athletic' && showFreightColumn && <TableCell sx={{ width: 110 }}>Freight</TableCell>}{quoteType !== 'athletic' && showInstallationColumn && <TableCell sx={{ width: 110 }}>Installation</TableCell>}
                  <TableCell sx={{ width: 90 }}>Unit</TableCell><TableCell sx={{ width: 95 }}>Quantity</TableCell>
                  <TableCell sx={{ width: 115 }}>Unit Price</TableCell><TableCell sx={{ width: 135 }}>Total Amount</TableCell>
                  <TableCell sx={{ width: quoteType === 'athletic' ? 110 : 145 }}>Type</TableCell><TableCell sx={{ width: 112 }}>Actions</TableCell>
                  {quoteType === 'athletic' && showFreightColumn && <TableCell sx={{ width: 110 }}>Freight</TableCell>}
                  {quoteType === 'athletic' && showInstallationColumn && <TableCell sx={{ width: 110 }}>Installation</TableCell>}
                </TableRow></TableHead>
                <TableBody>
                  {rows.map((r, i) => {
                    const subcats = subCatsFor(r.category);
                    const lineRate = toNumber(r.rateOverride != null && r.rateOverride !== '' ? r.rateOverride : r.rate);
                    const lineTotal = toNumber(r.qty) * lineRate;
                    const specification = quoteType === 'athletic' ? athleticSpecificationDetails(r) : null;
                    return <TableRow key={r.libraryKey || r.fieldEventId || `manual-${i}`} hover>
                      <TableCell><QuotationLinePosition index={i} count={rows.length} onMove={moveRowTo} label="" sx={{ minWidth: 54 }} /></TableCell>
                      <TableCell>{r.source === 'rate-library'
                        ? <Box sx={{ minHeight: 42, display: 'flex', alignItems: 'center' }}><Typography sx={{ fontSize: '0.76rem', fontWeight: 700, color: '#334155' }}>{r.scope || 'Athletic'}</Typography></Box>
                        : <FormControl fullWidth size="small"><Select value={r.category} displayEmpty disabled={catalogLoading} onChange={e => handleRowChange(i, 'category', e.target.value)} sx={selectSx}><MenuItem value=""><em>Choose</em></MenuItem>{sortQuotationOptions(catalog?.categories || []).map(c => <MenuItem key={c} value={c}>{c}</MenuItem>)}</Select></FormControl>}</TableCell>
                      <TableCell>{r.source === 'rate-library'
                        ? <Box sx={{ minHeight: 42, display: 'flex', alignItems: 'center' }}><Typography sx={{ fontSize: '0.76rem', color: '#475569' }}>{r.system || 'ALL'}</Typography></Box>
                        : <FormControl fullWidth size="small"><Select value={r.subCategory} displayEmpty disabled={!r.category} onChange={e => handleRowChange(i, 'subCategory', e.target.value)} sx={selectSx}><MenuItem value=""><em>Choose</em></MenuItem>{subcats.map(s => <MenuItem key={s} value={s}>{s}</MenuItem>)}</Select></FormControl>}</TableCell>
                      <TableCell>
                        {r.source === 'rate-library'
                          ? <Box sx={{ minHeight: 42, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}><Typography sx={{ fontSize: '0.76rem', lineHeight: 1.35, fontWeight: 700, color: '#334155' }}>{r.libraryItem}</Typography>
                            {r.itemCode && <Typography sx={{ mt: 0.45, fontSize: '0.65rem', color: '#64748b' }}>Image reference: {r.itemCode}</Typography>}</Box>
                          : <QuotationCatalogPicker options={catalogOptions} row={r} onSelect={option => chooseCatalogLine(i, option)} label="Item" disabled={catalogLoading} sx={fieldSx} />}
                      </TableCell>
                      <TableCell><Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: .5 }}>
                        {quotationImageDisplay(r) && <Box component="img" src={quotationImageDisplay(r)} alt="Item image" sx={{ width: 48, height: 42, objectFit: 'contain' }} />}
                        <Tooltip title="Manage image"><IconButton aria-label={`Manage image for item ${i + 1}`} size="small" onClick={() => openAthleticImageSelector(i)}><PictureInPictureAlt fontSize="small" /></IconButton></Tooltip>
                      </Box></TableCell>
                      <TableCell>
                        <Box onClick={() => setDescriptionEditor({ rowIndex: i, value: r.descHtml || plainTextToHtml(r.desc) })} sx={{
                          position: 'relative', minHeight: 82, maxHeight: 104, overflow: 'hidden', cursor: 'text',
                          border: '1px solid #cbd5e1', borderRadius: 1.5, bgcolor: '#fff', px: 1.25, py: 1,
                          pr: 5, '&:hover': { borderColor: '#64748b', bgcolor: '#fbfdff' }
                        }}>
                          <Typography sx={{ fontSize: '0.76rem', lineHeight: 1.45, color: r.desc ? '#334155' : '#94a3b8', whiteSpace: 'pre-wrap', display: '-webkit-box', WebkitLineClamp: 5, WebkitBoxOrient: 'vertical', overflow: 'hidden', overflowWrap: 'anywhere' }}>
                            {r.desc || 'Populated from Equipment BD'}
                          </Typography>
                          <Tooltip title="Edit and format description"><IconButton size="small" sx={{ position: 'absolute', top: 6, right: 6, bgcolor: '#f8fafc' }}><EditOutlined fontSize="small" /></IconButton></Tooltip>
                        </Box>
                      </TableCell>
                      {quoteType !== 'athletic' && showFreightColumn && <TableCell><QuotationChargeField label={`Freight for item ${i + 1}`} value={r.freight} onChange={value => handleRowChange(i, 'freight', value)} sx={fieldSx} /></TableCell>}
                      {quoteType !== 'athletic' && showInstallationColumn && <TableCell><QuotationChargeField label={`Installation for item ${i + 1}`} value={r.installation} onChange={value => handleRowChange(i, 'installation', value)} sx={fieldSx} /></TableCell>}
                      <TableCell data-column="unit">{quoteType === 'athletic'
                        ? <AthleticUnitField row={athleticRows[i]} quotedArea={athleticRowContext(athleticRows[i], athleticContext).area} options={[...(catalog?.lists?.Units || catalog?.lists?.Unit || []), ...(catalog?.rateLibrary || []).map(row => row.Unit).filter(Boolean)]} sx={fieldSx} onChange={converted => setAthleticRows(current => current.map((row, index) => index === i ? converted : row))} />
                        : <TextField fullWidth size="small" value={r.unit || ''} onChange={e => handleRowChange(i, 'unit', e.target.value)} sx={fieldSx} />}</TableCell>
                      <TableCell><QuotationDecimalField fullWidth size="small" value={r.qty} formatValue={quotationQuantityInput} inputProps={{ 'aria-label': 'Quantity' }} onValueChange={value => handleRowChange(i, 'qty', value)} helperText={quoteType === 'athletic' ? athleticCalculationLabel(r) : r.qtyEdited ? 'Manual quantity' : r.qtyDriver || ''} sx={fieldSx} />
                        {footballLayerField(r, i)}
                        {specification && r.libraryQtyDriver === 'AREA_X_FACTOR' && <Typography variant="caption" component="div" sx={{ mt: 0.5, overflowWrap: 'anywhere' }}>Library: {specification.referenceThickness}<br />Current: {specification.currentThickness}</Typography>}
                        {specification?.warning && <Tooltip title={specification.warning}><Typography component="div" variant="caption" color="error" sx={{ mt: 0.5 }}>Approval required</Typography></Tooltip>}
                        {quoteType === 'athletic' && <Tooltip title="Edit quantity calculation"><IconButton size="small" aria-label={`Edit calculation for item ${i + 1}`} onClick={() => setCalculationEditor({ rowIndex: i, driver: r.qtyEdited ? 'MANUAL' : r.qtyDriver || 'MANUAL', factor: r.qtyEdited || !r.qtyDriver ? r.qty : r.factor })}><EditOutlined fontSize="small" /></IconButton></Tooltip>}
                        {quoteType === 'athletic' && <Tooltip title="SQM to CUM for this item"><IconButton size="small" aria-label={`Convert SQM to CUM for item ${i + 1}`} onClick={() => setVolumeCalculatorOpen({ rowIndex: i })}><CalculateOutlined fontSize="small" /></IconButton></Tooltip>}
                      </TableCell>
                      <TableCell><QuotationDecimalField fullWidth size="small" value={r.rateOverride != null && r.rateOverride !== '' ? r.rateOverride : (r.rate ?? '')} inputProps={{ 'aria-label': 'Unit price (₹)' }} onValueChange={value => handleRowChange(i, 'rateOverride', value)} sx={fieldSx} /></TableCell>
                      <TableCell sx={{ fontWeight: 800, whiteSpace: 'nowrap' }}><Box sx={{ minHeight: 42, display: 'flex', alignItems: 'center' }}>₹{money(lineTotal)}</Box></TableCell>
                      <TableCell><FormControl fullWidth size="small"><Select value={r.itemType || 'Equipment'} onChange={e => handleRowChange(i, 'itemType', e.target.value)} sx={selectSx}>{ITEM_TYPE_OPTIONS.map(t => <MenuItem key={t} value={t}>{t}</MenuItem>)}</Select></FormControl></TableCell>
                      <TableCell>
                        <Box sx={{ display: 'flex', alignItems: 'center' }}>
                          <Tooltip title="Remove line"><span><IconButton size="small" onClick={() => removeRow(i)}><DeleteOutline fontSize="small" /></IconButton></span></Tooltip>
                        </Box>
                      </TableCell>
                      {quoteType === 'athletic' && showFreightColumn && <TableCell><QuotationChargeField label={`Freight for item ${i + 1}`} value={r.freight} onChange={value => handleRowChange(i, 'freight', value)} sx={fieldSx} /></TableCell>}
                      {quoteType === 'athletic' && showInstallationColumn && <TableCell><QuotationChargeField label={`Installation for item ${i + 1}`} value={r.installation} onChange={value => handleRowChange(i, 'installation', value)} sx={fieldSx} /></TableCell>}
                    </TableRow>;
                  })}
                </TableBody>
              </Table>
            </TableContainer>}
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', px: 2, py: 1.5, bgcolor: '#f8fafc', borderTop: '1px solid #e2e8f0' }}>
              <Typography sx={{ fontSize: '0.78rem', color: '#64748b' }}>{quoteType === 'athletic' ? 'Athletic scope and defaults remain controlled by the Rate Library. Image references are mapped separately.' : 'Photos, description and rate follow the selected item.'}</Typography>
              <Typography sx={{ fontSize: '0.9rem', fontWeight: 800 }}>Subtotal ₹{money(quoteType === 'athletic' ? athleticTotals.subTotal : totals.subTotal)}</Typography>
            </Box>
          </Paper>}

          {(quoteType === 'standard' || quoteType === 'athletic') && <Box ref={previewRef} sx={{ scrollMarginTop: 16 }}><CompactPreviewFrame layout={meta.layout}>
            <QuotationSheetPreview
              quoteType={quoteType}
              meta={meta}
              rows={rows}
              totals={quoteType === 'athletic' ? athleticTotals : totals}
              pricing={quoteType === 'athletic' ? athleticPricing : standardPricing}
              terms={selectedTerms}
              termsType={meta.tcType}
              termTypes={tcOptions}
              onTermsTypeChange={value => setMeta(current => ({ ...current, tcType: value }))}
              onTermChange={changeTerm}
              onTermAdd={addTerm}
              onTermRemove={removeTerm}
              onTermsReset={resetTerms}
            />
          </CompactPreviewFrame></Box>}
        </Grid>
      </Grid>
      {drawingPickerOpen&&<QuotationDrawingDialog onClose={()=>setDrawingPickerOpen(false)} onApply={drawing=>{setMeta(current=>({...current,drawing}));setDrawingPickerOpen(false);}}/>}
      {specificationReferenceOpen && <QuotationSpecificationReference rows={athleticRows} onClose={() => setSpecificationReferenceOpen(false)} />}
      {volumeCalculatorOpen && quoteType === 'athletic' && <AthleticVolumeCalculator
        rows={athleticRows} rowIndex={volumeCalculatorOpen.rowIndex} quotedArea={athleticRowContext(athleticRows[volumeCalculatorOpen.rowIndex], athleticContext).area} onClose={() => setVolumeCalculatorOpen(false)}
        onApply={(rowIndex, conversion) => setAthleticRows(current => current.map((row, index) =>
          index === rowIndex ? applyAthleticVolume(row, conversion) : row))} />}
      <QuotationDraftsDialog
        open={draftsOpen}
        drafts={savedDrafts}
        loading={draftListLoading}
        listError={draftListError}
        openError={draftOpenError}
        openingDraftId={openingDraftId}
        onRefresh={() => { setDraftOpenError(''); setDraftListRevision(value => value + 1); }}
        onClose={() => { if (!openingDraftRef.current) setDraftsOpen(false); }}
        onOpen={(draft) => openDraft(draft, false)}
        onDuplicate={(draft) => openDraft(draft, true)}
      />
      <Dialog open={Boolean(calculationEditor)} onClose={(event, reason) => { if (reason !== 'backdropClick') setCalculationEditor(null); }} fullWidth maxWidth="sm" disableEscapeKeyDown>
        <DialogTitle>Quantity Calculation</DialogTitle>
        <DialogContent dividers sx={{ display: 'grid', gap: 2 }}>
          {calculationEditor && <AthleticItemContext row={athleticRows[calculationEditor.rowIndex]} quotedArea={athleticRowContext(athleticRows[calculationEditor.rowIndex], athleticContext).area} />}
          <TextField select fullWidth label="Calculation basis" value={calculationEditor?.driver || 'MANUAL'} onChange={event => setCalculationEditor(current => ({ ...current, driver: event.target.value }))}>
            {sortQuotationOptions([['AREA', 'Surface area'], ['AREA_X_FACTOR', 'Surface area × depth / factor'], ['PERIMETER', 'Drain perimeter'], ['PERIMETER_X_FACTOR', 'Drain perimeter × section / factor'], ['MANUAL', 'Manual quantity']], entry => entry[1]).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
          </TextField>
          {['AREA_X_FACTOR', 'PERIMETER_X_FACTOR', 'MANUAL'].includes(calculationEditor?.driver) && <TextField fullWidth type="number" label={calculationEditor?.driver === 'MANUAL' ? 'Quantity' : 'Depth (metres) / factor'} value={calculationEditor?.factor ?? ''} inputProps={{ min: 0, step: 'any' }} onChange={event => setCalculationEditor(current => ({ ...current, factor: event.target.value }))} />}
        </DialogContent>
        <DialogActions><Button onClick={() => setCalculationEditor(null)}>Cancel</Button><Button variant="contained" onClick={() => {
          const edit = calculationEditor;
          if (edit) setAthleticRows(current => current.map((row, index) => index === edit.rowIndex ? updateAthleticCalculation(row, edit.driver, edit.factor, athleticRowContext(row, athleticContext)) : row));
          setCalculationEditor(null);
        }}>Apply</Button></DialogActions>
      </Dialog>
      {descriptionEditor && <Dialog open onClose={(event, reason) => { if (reason !== 'backdropClick') setDescriptionEditor(null); }} maxWidth="md" fullWidth disableEscapeKeyDown>
        <DialogTitle>Format Description</DialogTitle>
        <DialogContent dividers>
          <QuotationRichTextEditor value={descriptionEditor.value || ''} onChange={value => setDescriptionEditor(current => updateQuotationDescriptionDraft(current, value))} />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDescriptionEditor(null)}>Cancel</Button>
          <Button type="button" variant="contained" onClick={() => {
            const edit = descriptionEditor;
            setDescriptionEditor(null);
            if (edit) handleRowChange(edit.rowIndex, 'descHtml', edit.value);
          }}>Apply</Button>
        </DialogActions>
      </Dialog>}
      {imageSelector && <QuotationImageDialog row={rows[imageSelector.rowIndex]} catalogOptions={catalogOptions} onApply={applyRowImage}
        onClose={() => setImageSelector(null)} title="Manage quotation item image">
        <Typography variant="caption" color="text.secondary">Only this row’s image changes. Description, quantity, unit and price remain unchanged.</Typography>
      </QuotationImageDialog>}
    </Box>
  );
}
